import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import authRouter from './routes/auth';
import requestsRouter from './routes/requests';
import usersRouter from './routes/users';
import versionsRouter from './routes/versions';
import invoicesRouter from './routes/invoices';
import approversRouter from './routes/approvers';
import projectsRouter from './routes/projects';
import { testConnection } from './db';
import { runAutoMigrations } from './migrate';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.set('trust proxy', 1);

const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);
const appUrlOrigin = (() => {
  try {
    return process.env.APP_URL ? new URL(process.env.APP_URL).origin : '';
  } catch {
    return '';
  }
})();

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use((req, res, next) => {
  const reqHost = (req.headers.host || '').toLowerCase();
  const corsMiddleware = cors({
    credentials: true,
    origin: (origin, callback) => {
      // Requisições same-origin / server-to-server sem header Origin
      if (!origin) return callback(null, true);
      try {
        const originUrl = new URL(origin);
        const isLocalOrigin =
          originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1';
        const matchesHost = reqHost && originUrl.host.toLowerCase() === reqHost;
        const matchesConfigured =
          configuredOrigins.includes(origin) || (appUrlOrigin && origin === appUrlOrigin);

        if (matchesHost || matchesConfigured || isLocalOrigin) {
          return callback(null, true);
        }
      } catch {
        // Origem inválida
      }
      return callback(null, false);
    },
  });
  return corsMiddleware(req, res, next);
});

app.use(express.json({ limit: '10mb' }));

// Health Check
app.get('/api/health', async (_req, res) => {
  const dbConnected = await testConnection();
  res.json({
    status: 'ok',
    database: dbConnected ? 'connected' : 'disconnected',
    smtp: 'disabled',
    serverTime: new Date().toISOString(),
  });
});

// Envio de e-mails desativado no sistema
app.get('/api/mail/status', (_req, res) => {
  res.json({
    configured: false,
    ok: false,
    message: 'Envio de e-mails desativado no sistema.',
  });
});

app.post(['/api/mail/test', '/api/mail/test-full-flow', '/api/mail/test-step'], (_req, res) => {
  res.status(410).json({
    success: false,
    disabled: true,
    error: 'Envio de e-mails desativado no sistema.',
  });
});

// Rotas de API
app.use('/api/auth', authRouter);
app.use('/api/requests', requestsRouter);
app.use('/api/users', usersRouter);
app.use('/api/versions', versionsRouter);
app.use('/api/approver-settings', approversRouter);
app.use('/api/projects', projectsRouter);
app.use('/api', invoicesRouter);

// Servir frontend compilado em ambiente de produção (CapRover / Docker)
const distPath = path.resolve(__dirname, '../dist');
const serverStartupVersion = {
  buildId: `server-${new Date().toISOString()}`,
  builtAt: new Date().toISOString(),
};

function readCurrentBuildVersion(): { buildId: string; builtAt: string } {
  try {
    const versionFilePath = path.join(distPath, 'version.json');
    if (fs.existsSync(versionFilePath)) {
      const raw = fs.readFileSync(versionFilePath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.buildId === 'string' && parsed.buildId.trim()) {
        return {
          buildId: parsed.buildId,
          builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : serverStartupVersion.builtAt,
        };
      }
    }
  } catch (err) {
    console.warn('[Nexus Server] Falha ao ler dist/version.json:', err);
  }
  return serverStartupVersion;
}

function setNoCacheHeaders(res: express.Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

// Endpoint leve sem cache para detecção de novas versões pelo frontend
app.get('/api/app-version', (_req, res) => {
  setNoCacheHeaders(res);
  res.json(readCurrentBuildVersion());
});

app.use(
  express.static(distPath, {
    setHeaders: (res, filePath) => {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.endsWith('/index.html') || normalized.endsWith('/version.json')) {
        setNoCacheHeaders(res);
      } else if (normalized.includes('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  })
);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint da API não encontrado.' });
});

app.get('*', (_req, res) => {
  const indexPath = path.join(distPath, 'index.html');
  setNoCacheHeaders(res);
  res.sendFile(indexPath, (err) => {
    if (err) {
      res.status(404).send('Nexus API Server is running. Frontend build not found.');
    }
  });
});

app.listen(PORT, async () => {
  console.log(`[Nexus Server] Servidor backend rodando na porta ${PORT}`);
  console.log(`[Nexus Server] Endpoint de Saúde: http://localhost:${PORT}/api/health`);
  
  // Tentar migração automática em segundo plano
  runAutoMigrations().catch((err) => {
    console.warn('[Nexus Server] Aviso ao verificar banco:', err.message);
  });
});

export default app;
