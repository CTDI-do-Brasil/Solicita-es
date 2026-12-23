import { Router, Request, Response } from 'express';
import { pool } from '../db';
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  isPasswordHashed,
  mapSafeUserRow,
  requireAuth,
  setSessionCookie,
  verifyPassword,
} from '../auth';

const router = Router();

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!rawEmail) {
      return res.status(400).json({ error: 'Por favor, informe seu e-mail corporativo.' });
    }
    if (!rawPassword) {
      return res.status(400).json({ error: 'Por favor, informe a senha de acesso.' });
    }

    const result = await pool.query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [rawEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    }

    const row = result.rows[0];
    const valid = verifyPassword(rawPassword, row.password);
    if (!valid) {
      return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    }

    // Migração transparente: se a senha ainda estava em texto puro no banco, atualiza para hash scrypt
    if (!isPasswordHashed(row.password)) {
      try {
        const hashed = hashPassword(rawPassword);
        await pool.query('UPDATE users SET password = $1 WHERE id = $2', [hashed, row.id]);
      } catch (upgradeErr: any) {
        console.warn('[Auth] Aviso ao atualizar hash da senha no login:', upgradeErr?.message);
      }
    }

    const safeUser = mapSafeUserRow(row);
    const token = await createSessionToken(safeUser);
    setSessionCookie(req, res, token);

    return res.json({ user: safeUser });
  } catch (err: any) {
    console.error('[Auth] Erro no login:', err?.message);
    return res.status(500).json({ error: 'Erro interno ao autenticar usuário.' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req: Request, res: Response) => {
  clearSessionCookie(req, res);
  return res.json({ success: true });
});

// GET /api/auth/me
router.get('/me', requireAuth, (req: Request, res: Response) => {
  return res.json({ user: req.authUser });
});

// POST /api/auth/verify-password (usado em confirmações sensíveis como DevPasswordConfirmModal)
router.post('/verify-password', requireAuth, async (req: Request, res: Response) => {
  try {
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!rawPassword) {
      return res.status(400).json({ valid: false, error: 'Informe sua senha de acesso.' });
    }

    const result = await pool.query('SELECT password FROM users WHERE id = $1 LIMIT 1', [req.authUser!.id]);
    if (result.rows.length === 0) {
      return res.status(401).json({ valid: false, error: 'Usuário não encontrado.' });
    }

    const valid = verifyPassword(rawPassword, result.rows[0].password);
    if (!valid) {
      return res.status(401).json({ valid: false, error: 'Senha incorreta. Informe a mesma senha usada no seu login.' });
    }

    return res.json({ valid: true });
  } catch (err: any) {
    console.error('[Auth] Erro ao verificar senha:', err?.message);
    return res.status(500).json({ valid: false, error: 'Erro ao validar senha.' });
  }
});

export default router;
