import { Router, Request, Response, NextFunction } from 'express';
import path from 'path';
import multer from 'multer';
import { uploadToMinio, getFromMinio, deleteFromMinio } from '../minio';
import { pool } from '../db';
import { requireAuth } from '../auth';

const router = Router();

// Whitelist estrita de formatos seguros para Notas Fiscais e comprovantes (bloqueia HTML, SVG, JS, executáveis)
const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.xml',
  '.csv',
  '.xls',
  '.xlsx',
  '.doc',
  '.docx',
]);

const ALLOWED_MIMETYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/xml',
  'text/xml',
  'text/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream', // Alguns navegadores enviam XML/PDF com octet-stream; validamos pela extensão
]);

// Apenas PDF e imagens raster seguras podem abrir inline; demais formatos sempre como attachment
const SAFE_INLINE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // Até 50MB por arquivo
    files: 10, // Até 10 arquivos por envio
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(
        new Error(
          `Formato de arquivo não permitido (${ext || 'sem extensão'}). Envie PDF, imagem (PNG/JPG/WEBP), XML, CSV ou documento Office.`
        )
      );
    }
    if (mime && !ALLOWED_MIMETYPES.has(mime)) {
      return cb(new Error(`Tipo MIME não permitido (${mime}).`));
    }
    cb(null, true);
  },
});

function canManageInvoices(req: Request): boolean {
  const u = req.authUser;
  if (!u) return false;
  return u.role === 'master' || u.role === 'compras' || u.sector === 'Compras';
}

function handleUploadMiddleware(req: Request, res: Response, next: NextFunction) {
  upload.array('files', 10)(req, res, (err: any) => {
    if (err) {
      const msg =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'Arquivo excede o tamanho máximo permitido (50 MB).'
          : err instanceof multer.MulterError && err.code === 'LIMIT_FILE_COUNT'
          ? 'Limite máximo de 10 arquivos por envio.'
          : err?.message || 'Arquivo inválido para upload.';
      return res.status(400).json({ error: msg });
    }
    next();
  });
}

// POST /api/requests/:id/invoices - Upload de múltiplos arquivos de NF
router.post(
  '/requests/:id/invoices',
  requireAuth,
  (req: Request, res: Response, next: NextFunction) => {
    if (!canManageInvoices(req)) {
      return res.status(403).json({ error: 'Apenas Compras ou Master podem anexar notas fiscais.' });
    }
    next();
  },
  handleUploadMiddleware,
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const files = req.files as Express.Multer.File[];
      const uploadedBy = req.authUser?.name || req.body.uploadedBy || 'Compras';

      if (!files || files.length === 0) {
        return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
      }

      const uploadedAttachments: any[] = [];

      for (const file of files) {
        const result = await uploadToMinio(file.buffer, file.originalname, file.mimetype, id);
        uploadedAttachments.push({
          id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: path.basename(file.originalname),
          url: result.url,
          key: result.key,
          size: result.size,
          contentType: file.mimetype,
          uploadedAt: new Date().toISOString(),
          uploadedBy,
        });
      }

      // Atualiza o banco de dados se conectado
      try {
        const currentRes = await pool.query('SELECT invoices FROM purchase_requests WHERE id = $1', [id]);
        if (currentRes.rows.length > 0) {
          let existing = currentRes.rows[0].invoices;
          if (typeof existing === 'string') {
            try { existing = JSON.parse(existing); } catch { existing = []; }
          }
          if (!Array.isArray(existing)) existing = [];
          const combined = [...existing, ...uploadedAttachments];
          await pool.query('UPDATE purchase_requests SET invoices = $1, updated_at = NOW() WHERE id = $2', [
            JSON.stringify(combined),
            id,
          ]);
        }
      } catch (dbErr: any) {
        console.warn('[DB] Aviso ao persistir anexo de NF no PostgreSQL:', dbErr.message);
      }

      res.json({
        success: true,
        invoices: uploadedAttachments,
      });
    } catch (error: any) {
      console.error('Erro no upload de nota fiscal:', error);
      res.status(500).json({ error: 'Erro ao processar upload da nota fiscal.' });
    }
  }
);

// GET /api/invoices/file - Download / visualização segura de arquivo de NF
router.get('/invoices/file', requireAuth, async (req: Request, res: Response) => {
  try {
    const rawKey = req.query.key;
    const rawName = req.query.name;
    if (typeof rawKey !== 'string' || !rawKey.trim()) {
      return res.status(400).send('Chave do arquivo não informada ou inválida.');
    }

    const { stream, buffer, contentType } = await getFromMinio(rawKey.trim());
    const filename = path.basename(
      typeof rawName === 'string' && rawName.trim() ? rawName.trim() : 'nota_fiscal'
    );
    const asciiSafeName = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');

    const normalizedMime = (contentType || '').split(';')[0].trim().toLowerCase();
    const isSafeInline = SAFE_INLINE_MIMES.has(normalizedMime);
    const finalMime = isSafeInline ? normalizedMime : 'application/octet-stream';
    const disposition = isSafeInline ? 'inline' : 'attachment';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${asciiSafeName}"; filename*=UTF-8''${encodeURIComponent(filename)}`
    );
    res.setHeader('Content-Type', finalMime);

    if (buffer) {
      return res.send(buffer);
    }

    if (stream) {
      stream.on('error', (streamErr: any) => {
        console.error('Erro durante streaming do arquivo da NF:', streamErr?.message);
        if (!res.headersSent) {
          res.status(502).send('Erro ao transferir arquivo do armazenamento.');
        } else {
          res.end();
        }
      });
      return stream.pipe(res);
    }

    res.status(404).send('Arquivo não encontrado.');
  } catch (err: any) {
    console.error('Erro ao baixar arquivo da NF:', err?.message);
    res.status(404).send('Arquivo não encontrado no armazenamento.');
  }
});

// DELETE /api/requests/:id/invoices/:invoiceId (consulta chave apenas no banco, nunca confia em req.body.key)
router.delete('/requests/:id/invoices/:invoiceId', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!canManageInvoices(req)) {
      return res.status(403).json({ error: 'Apenas Compras ou Master podem remover notas fiscais.' });
    }

    const { id, invoiceId } = req.params;
    const currentRes = await pool.query('SELECT invoices FROM purchase_requests WHERE id = $1', [id]);
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ error: 'Solicitação não encontrada.' });
    }

    let existing = currentRes.rows[0].invoices;
    if (typeof existing === 'string') {
      try { existing = JSON.parse(existing); } catch { existing = []; }
    }
    if (!Array.isArray(existing)) existing = [];

    const targetInvoice = existing.find((inv: any) => inv && inv.id === invoiceId);
    if (targetInvoice && typeof targetInvoice.key === 'string' && targetInvoice.key) {
      await deleteFromMinio(targetInvoice.key);
    }

    const filtered = existing.filter((inv: any) => inv && inv.id !== invoiceId);
    await pool.query('UPDATE purchase_requests SET invoices = $1, updated_at = NOW() WHERE id = $2', [
      JSON.stringify(filtered),
      id,
    ]);

    res.json({ success: true });
  } catch (err: any) {
    console.error('Erro ao remover nota fiscal:', err?.message);
    res.status(500).json({ error: 'Erro interno ao remover nota fiscal.' });
  }
});

export default router;
