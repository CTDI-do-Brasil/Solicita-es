import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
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

app.use(cors());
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
app.use('/api/requests', requestsRouter);
app.use('/api/users', usersRouter);
app.use('/api/versions', versionsRouter);
app.use('/api/approver-settings', approversRouter);
app.use('/api/projects', projectsRouter);
app.use('/api', invoicesRouter);

// Servir frontend compilado em ambiente de produção (CapRover / Docker)
const distPath = path.resolve(__dirname, '../dist');
app.use(express.static(distPath));

app.get('*', (_req, res) => {
  const indexPath = path.join(distPath, 'index.html');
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
