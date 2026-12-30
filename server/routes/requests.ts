import { Router, Request, Response } from 'express';
import { pool } from '../db';
import { requireAuth, requireRoles } from '../auth';

const router = Router();
router.use(requireAuth);

function parseJsonSafe(val: any, fallback: any = null) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch {
      return fallback;
    }
  }
  return val;
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function toNullableDateStr(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val.toISOString();
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  }
  return null;
}

function toNullableText(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const str = String(val);
  return str.trim() === '' ? null : str;
}

function formatDateOnlyFromRow(val: unknown): string | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return undefined;
    const yyyy = val.getFullYear();
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const dd = String(val.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  const str = String(val).trim();
  if (!str) return undefined;
  const isoDateMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return isoDateMatch ? isoDateMatch[1] : str;
}

async function allocateNextRequestCode(): Promise<string> {
  await pool.query('CREATE SEQUENCE IF NOT EXISTS purchase_request_code_seq START 1');
  for (let attempt = 0; attempt < 20; attempt++) {
    const seqRes = await pool.query("SELECT nextval('purchase_request_code_seq') AS next_num");
    const nextNum = parseInt(String(seqRes.rows[0].next_num), 10);
    const candidate = `S${String(nextNum).padStart(5, '0')}`;
    const existsRes = await pool.query('SELECT 1 FROM purchase_requests WHERE code = $1 LIMIT 1', [candidate]);
    if (existsRes.rows.length === 0) {
      return candidate;
    }
  }
  // Fallback extremo sincronizando a sequência com o MAX atual
  const maxRes = await pool.query(`
    SELECT COALESCE(
      MAX(CAST(SUBSTRING(code FROM '^S([0-9]+)$') AS BIGINT)),
      0
    ) AS max_num
    FROM purchase_requests
    WHERE code ~ '^S[0-9]+$'
  `);
  const nextNum = parseInt(String(maxRes.rows[0]?.max_num || '0'), 10) + 1;
  await pool.query("SELECT setval('purchase_request_code_seq', $1, true)", [nextNum]);
  return `S${String(nextNum).padStart(5, '0')}`;
}

// Mapeador de linha do banco para formato TypeScript frontend
function mapRowToRequest(row: any) {
  const parsedQuotes = parseJsonSafe(row.quotes, []);
  const quotesList = Array.isArray(parsedQuotes) ? parsedQuotes : [];
  const winningQuote = quotesList.find((q: any) => q && q.selected) || quotesList[0];

  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    reason: row.reason,
    linkUrl: row.link_url,
    quantity: Number(row.quantity),
    unit: row.unit,
    priority: row.priority,
    items: parseJsonSafe(row.items, []),
    requesterId: row.requester_id,
    requesterName: row.requester_name,
    sector: row.sector,
    project: row.project || undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    managerApprovalStatus: row.manager_approval_status,
    managerApprovedAt: row.manager_approved_at ? new Date(row.manager_approved_at).toISOString() : undefined,
    managerApprovedBy: row.manager_approved_by || undefined,
    managerNotes: row.manager_notes || undefined,
    approvals: parseJsonSafe(row.approvals, undefined),
    purchaseStatus: row.purchase_status,
    purchaseOrderNumber: row.purchase_order_number || undefined,
    supplier: row.supplier || undefined,
    unitPrice: row.unit_price !== null && row.unit_price !== undefined ? Number(row.unit_price) : undefined,
    totalPrice: row.total_price !== null && row.total_price !== undefined ? Number(row.total_price) : undefined,
    shippingCost: row.shipping_cost !== null && row.shipping_cost !== undefined ? Number(row.shipping_cost) : undefined,
    paymentMethod: row.payment_method || winningQuote?.paymentMethod || undefined,
    paymentTerms: row.payment_terms || undefined,
    deliveryDeadline: row.delivery_deadline || undefined,
    purchaseDate: formatDateOnlyFromRow(row.purchase_date),
    expectedDeliveryDate: formatDateOnlyFromRow(row.expected_delivery_date),
    purchasedBy: row.purchased_by || undefined,
    purchasingNotes: row.purchasing_notes || undefined,
    quotes: quotesList,
    invoices: parseJsonSafe(row.invoices, []),
    deliveryReceiptStatus: row.delivery_receipt_status || undefined,
    deliveryReceiptNotes: row.delivery_receipt_notes || undefined,
    deliveryReceivedAt: row.delivery_received_at ? new Date(row.delivery_received_at).toISOString() : undefined,
    deliveryReceivedBy: row.delivery_received_by || undefined,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

// GET /api/requests
router.get('/', async (req: Request, res: Response) => {
  try {
    const { sector, requesterId, status } = req.query;
    let query = 'SELECT * FROM purchase_requests WHERE 1=1';
    const params: any[] = [];
    let paramIndex = 1;

    if (sector && sector !== 'Todos') {
      query += ` AND sector = $${paramIndex++}`;
      params.push(sector);
    }
    if (requesterId) {
      query += ` AND requester_id = $${paramIndex++}`;
      params.push(requesterId);
    }
    if (status && status !== 'todos') {
      query += ` AND purchase_status = $${paramIndex++}`;
      params.push(status);
    }

    query += ' ORDER BY created_at DESC';
    const result = await pool.query(query, params);
    res.json(result.rows.map(mapRowToRequest));
  } catch (error: any) {
    console.error('Erro ao buscar solicitações:', error);
    res.status(500).json({ error: 'Erro interno ao buscar solicitações.' });
  }
});

// GET /api/requests/:id
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM purchase_requests WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Solicitação não encontrada' });
    }
    res.json(mapRowToRequest(result.rows[0]));
  } catch (error: any) {
    console.error('Erro ao buscar solicitação por ID:', error);
    res.status(500).json({ error: 'Erro interno ao buscar solicitação.' });
  }
});

// POST /api/requests
router.post('/', async (req: Request, res: Response) => {
  try {
    const data = req.body || {};
    const id = data.id || `req-${Date.now()}`;

    // Código autoritativo gerado via SEQUENCE atômica do PostgreSQL (elimina colisões em concorrência/exclusões)
    const code = await allocateNextRequestCode();

    // Preserva requester_id sem permitir criação de usuários fantasmas de simulação ou escalação de privilégio
    const safeRequesterId: string | null = data.requesterId || null;
    const isSimulatedRequester =
      typeof safeRequesterId === 'string' &&
      (safeRequesterId.startsWith('sim-') || safeRequesterId.endsWith('-test'));

    if (safeRequesterId && !isSimulatedRequester) {
      try {
        const uCheck = await pool.query('SELECT id FROM users WHERE id = $1', [safeRequesterId]);
        if (uCheck.rows.length === 0 && data.requesterName) {
          await pool.query(
            `INSERT INTO users (id, name, email, role, sector, position)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (id) DO NOTHING`,
            [
              safeRequesterId,
              data.requesterName,
              data.requesterEmail || `${safeRequesterId}@ctdibrasil.com.br`,
              'colaborador',
              data.sector || 'TI',
              data.position || 'Colaborador Solicitante',
            ]
          );
        }
      } catch {
        // Mantém safeRequesterId com o ID original enviado pelo solicitante
      }
    }

    const query = `
      INSERT INTO purchase_requests (
        id, code, title, description, reason, link_url, quantity, unit, priority,
        requester_id, requester_name, sector, project, created_at,
        manager_approval_status, manager_approved_at, manager_approved_by, manager_notes,
        purchase_status, purchase_order_number, supplier, unit_price, total_price, shipping_cost,
        payment_method, payment_terms, delivery_deadline, purchase_date, expected_delivery_date, purchased_by,
        purchasing_notes, items, quotes, invoices, approvals,
        delivery_receipt_status, delivery_receipt_notes, delivery_received_at, delivery_received_by,
        updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, $14,
        $15, $16, $17, $18,
        $19, $20, $21, $22, $23, $24,
        $25, $26, $27, $28, $29, $30,
        $31, $32, $33, $34, $35,
        $36, $37, $38, $39,
        $40
      ) RETURNING *;
    `;

    const now = new Date();
    const parsedQty = toNullableNumber(data.quantity);
    const reqSector = data.sector || '';
    const isDedicatedOp =
      reqSector === 'CSP Pinheiros' || reqSector === 'CSP Manaus' || reqSector === 'IH Manaus';
    const resolvedProject = isDedicatedOp ? reqSector : toNullableText(data.project);
    const values = [
      id,
      code,
      data.title || '',
      data.description || '',
      data.reason || '',
      data.linkUrl || '',
      parsedQty !== null && parsedQty > 0 ? parsedQty : 1,
      data.unit || 'un',
      data.priority || 'media',
      safeRequesterId,
      data.requesterName || '',
      reqSector,
      resolvedProject,
      toNullableDateStr(data.createdAt) || now,
      data.managerApprovalStatus || 'pendente',
      toNullableDateStr(data.managerApprovedAt),
      toNullableText(data.managerApprovedBy),
      toNullableText(data.managerNotes),
      data.purchaseStatus || 'aguardando_aprovacao_gestor',
      toNullableText(data.purchaseOrderNumber),
      toNullableText(data.supplier),
      toNullableNumber(data.unitPrice),
      toNullableNumber(data.totalPrice),
      toNullableNumber(data.shippingCost),
      toNullableText(data.paymentMethod),
      toNullableText(data.paymentTerms),
      toNullableText(data.deliveryDeadline),
      toNullableDateStr(data.purchaseDate),
      toNullableDateStr(data.expectedDeliveryDate),
      toNullableText(data.purchasedBy),
      toNullableText(data.purchasingNotes),
      JSON.stringify(Array.isArray(data.items) ? data.items : []),
      JSON.stringify(Array.isArray(data.quotes) ? data.quotes : []),
      JSON.stringify(Array.isArray(data.invoices) ? data.invoices : []),
      data.approvals ? JSON.stringify(data.approvals) : null,
      toNullableText(data.deliveryReceiptStatus),
      toNullableText(data.deliveryReceiptNotes),
      toNullableDateStr(data.deliveryReceivedAt),
      toNullableText(data.deliveryReceivedBy),
      now,
    ];

    const result = await pool.query(query, values);
    const createdReq = mapRowToRequest(result.rows[0]);

    res.status(201).json(createdReq);
  } catch (error: any) {
    console.error('Erro ao criar solicitação:', error);
    res.status(500).json({ error: 'Erro interno ao criar solicitação.' });
  }
});

// PUT /api/requests/:id (atualização dinâmica por presença de chave — permite limpar campos e preserva valor 0)
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = req.body || {};
    const now = new Date();

    const has = (key: string) => Object.prototype.hasOwnProperty.call(data, key);
    const setClauses: string[] = [];
    const values: any[] = [];

    const addField = (column: string, value: any) => {
      values.push(value);
      setClauses.push(`${column} = $${values.length}`);
    };

    if (has('title') && data.title !== undefined) addField('title', String(data.title));
    if (has('description') && data.description !== undefined) addField('description', String(data.description));
    if (has('reason') && data.reason !== undefined) addField('reason', String(data.reason));
    if (has('linkUrl') && data.linkUrl !== undefined) addField('link_url', String(data.linkUrl ?? ''));
    if (has('quantity') && data.quantity !== undefined) {
      const q = toNullableNumber(data.quantity);
      if (q !== null && q > 0) addField('quantity', q);
    }
    if (has('unit') && data.unit !== undefined) addField('unit', String(data.unit));
    if (has('priority') && data.priority !== undefined) addField('priority', String(data.priority));
    if (has('managerApprovalStatus') && data.managerApprovalStatus !== undefined) {
      addField('manager_approval_status', String(data.managerApprovalStatus));
    }
    if (has('managerApprovedAt')) addField('manager_approved_at', toNullableDateStr(data.managerApprovedAt));
    if (has('managerApprovedBy')) addField('manager_approved_by', toNullableText(data.managerApprovedBy));
    if (has('managerNotes')) addField('manager_notes', toNullableText(data.managerNotes));
    if (has('purchaseStatus') && data.purchaseStatus !== undefined) {
      addField('purchase_status', String(data.purchaseStatus));
    }
    if (has('purchaseOrderNumber')) addField('purchase_order_number', toNullableText(data.purchaseOrderNumber));
    if (has('supplier')) addField('supplier', toNullableText(data.supplier));
    if (has('unitPrice')) addField('unit_price', toNullableNumber(data.unitPrice));
    if (has('totalPrice')) addField('total_price', toNullableNumber(data.totalPrice));
    if (has('shippingCost')) addField('shipping_cost', toNullableNumber(data.shippingCost));
    if (has('paymentMethod')) addField('payment_method', toNullableText(data.paymentMethod));
    if (has('paymentTerms')) addField('payment_terms', toNullableText(data.paymentTerms));
    if (has('deliveryDeadline')) addField('delivery_deadline', toNullableText(data.deliveryDeadline));
    if (has('purchaseDate')) addField('purchase_date', toNullableDateStr(data.purchaseDate));
    if (has('expectedDeliveryDate')) addField('expected_delivery_date', toNullableDateStr(data.expectedDeliveryDate));
    if (has('purchasedBy')) addField('purchased_by', toNullableText(data.purchasedBy));
    if (has('purchasingNotes')) addField('purchasing_notes', toNullableText(data.purchasingNotes));
    if (has('items') && data.items !== undefined) {
      addField('items', JSON.stringify(Array.isArray(data.items) ? data.items : []));
    }
    if (has('quotes') && data.quotes !== undefined) {
      addField('quotes', JSON.stringify(Array.isArray(data.quotes) ? data.quotes : []));
    }
    if (has('approvals')) {
      addField('approvals', data.approvals ? JSON.stringify(data.approvals) : null);
    }
    if (has('project')) addField('project', toNullableText(data.project));
    if (has('invoices') && data.invoices !== undefined) {
      addField('invoices', JSON.stringify(Array.isArray(data.invoices) ? data.invoices : []));
    }
    if (has('deliveryReceiptStatus')) addField('delivery_receipt_status', toNullableText(data.deliveryReceiptStatus));
    if (has('deliveryReceiptNotes')) addField('delivery_receipt_notes', toNullableText(data.deliveryReceiptNotes));
    if (has('deliveryReceivedAt')) addField('delivery_received_at', toNullableDateStr(data.deliveryReceivedAt));
    if (has('deliveryReceivedBy')) addField('delivery_received_by', toNullableText(data.deliveryReceivedBy));

    addField('updated_at', now);
    values.push(id);

    const query = `
      UPDATE purchase_requests
      SET ${setClauses.join(', ')}
      WHERE id = $${values.length}
      RETURNING *;
    `;

    const result = await pool.query(query, values);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Solicitação não encontrada' });
    }
    const updatedReq = mapRowToRequest(result.rows[0]);

    res.json(updatedReq);
  } catch (error: any) {
    console.error('Erro ao atualizar solicitação:', error);
    res.status(500).json({ error: 'Erro interno ao atualizar solicitação.' });
  }
});

// DELETE /api/requests/all ou DELETE /api/requests (Limpar todas as solicitações - somente Master)
router.delete('/all', requireRoles('master'), async (_req: Request, res: Response) => {
  try {
    await pool.query('DELETE FROM system_logs');
    await pool.query('DELETE FROM purchase_requests');
    res.json({ success: true, message: 'Todas as solicitações foram excluídas com sucesso' });
  } catch (error: any) {
    console.error('Erro ao excluir todas as solicitações:', error);
    res.status(500).json({ error: 'Erro interno ao excluir solicitações.' });
  }
});

router.delete('/', requireRoles('master'), async (_req: Request, res: Response) => {
  try {
    await pool.query('DELETE FROM system_logs');
    await pool.query('DELETE FROM purchase_requests');
    res.json({ success: true, message: 'Todas as solicitações foram excluídas com sucesso' });
  } catch (error: any) {
    console.error('Erro ao excluir todas as solicitações:', error);
    res.status(500).json({ error: 'Erro interno ao excluir solicitações.' });
  }
});

// DELETE /api/requests/:id (somente Master)
router.delete('/:id', requireRoles('master'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await pool.query('DELETE FROM purchase_requests WHERE id = $1', [id]);
    res.json({ success: true, message: 'Solicitação excluída' });
  } catch (error: any) {
    console.error('Erro ao excluir solicitação:', error);
    res.status(500).json({ error: 'Erro interno ao excluir solicitação.' });
  }
});

export default router;
