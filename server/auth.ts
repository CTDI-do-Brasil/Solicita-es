import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { pool } from './db';

export const SESSION_COOKIE_NAME = 'nexus_session';
const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 horas (cookie de sessão expira ao fechar o navegador)
const SCRYPT_PREFIX = 'scrypt$';

export type AuthUserRole = 'colaborador' | 'gestor' | 'compras' | 'aprovador' | 'master';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: AuthUserRole;
  sector: string;
  allowedSectors: string[];
  position: string;
  avatarUrl?: string;
  allowedProjects: string[];
  isApprover: boolean;
  approverLevel?: string;
  createdAt: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

const DEFAULT_PROJECTS_ALL = [
  'Cielo',
  'Claro',
  'VIVO',
  'TIM',
  'Alloha',
  'Manutenção/Engenharia',
];

export function parseAllowedProjectsSafe(val: unknown, role?: string): string[] {
  if (role && role !== 'colaborador') return [...DEFAULT_PROJECTS_ALL];
  if (!val) return ['Manutenção/Engenharia'];
  if (Array.isArray(val)) {
    const clean = val.map(v => String(v).trim()).filter(Boolean);
    return clean.length > 0 ? clean : ['Manutenção/Engenharia'];
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return ['Manutenção/Engenharia'];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const clean = parsed.map(v => String(v).trim()).filter(Boolean);
        return clean.length > 0 ? clean : ['Manutenção/Engenharia'];
      }
    } catch {
      const clean = trimmed
        .replace(/^\{|\}$/g, '')
        .split(',')
        .map(s => s.replace(/^"|"$/g, '').trim())
        .filter(Boolean);
      return clean.length > 0 ? clean : ['Manutenção/Engenharia'];
    }
  }
  return ['Manutenção/Engenharia'];
}

const DEDICATED_OPERATION_SECTORS = new Set(['CSP Pinheiros', 'CSP Manaus', 'IH Manaus']);

export function parseAllowedSectorsSafe(val: unknown, primarySector: string): string[] {
  const base = typeof primarySector === 'string' && primarySector.trim() ? primarySector.trim() : 'Produção';
  const result: string[] = [base];
  const pushUnique = (item: unknown) => {
    const s = String(item || '').trim();
    if (s && !result.includes(s)) result.push(s);
  };

  if (Array.isArray(val)) {
    val.forEach(pushUnique);
  } else if (typeof val === 'string' && val.trim()) {
    const trimmed = val.trim();
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        parsed.forEach(pushUnique);
      } else {
        pushUnique(parsed);
      }
    } catch {
      trimmed
        .replace(/^\{|\}$/g, '')
        .split(',')
        .map(s => s.replace(/^"|"$/g, '').trim())
        .filter(Boolean)
        .forEach(pushUnique);
    }
  }
  return result;
}

export function mapSafeUserRow(row: any): AuthUser {
  const allowedSectors = parseAllowedSectorsSafe(row.allowed_sectors, row.sector);
  const onlyDedicatedSingle =
    allowedSectors.length === 1 && DEDICATED_OPERATION_SECTORS.has(allowedSectors[0]);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as AuthUserRole,
    sector: row.sector,
    allowedSectors,
    position: row.position || '',
    avatarUrl: row.avatar_url || undefined,
    allowedProjects: onlyDedicatedSingle
      ? [row.sector]
      : parseAllowedProjectsSafe(row.allowed_projects, row.role),
    isApprover: Boolean(row.is_approver) || row.role === 'aprovador',
    approverLevel: row.approver_level || undefined,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

// ============================================================================
// Hash de senhas com Node.js crypto.scrypt (sem dependências nativas externas)
// ============================================================================

export function isPasswordHashed(stored?: string | null): boolean {
  return typeof stored === 'string' && stored.startsWith(SCRYPT_PREFIX) && stored.split('$').length === 3;
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    // Executa comparação dummy para evitar vazamento de tempo por tamanho
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPassword(plain: string, stored?: string | null): boolean {
  if (typeof plain !== 'string' || plain.length === 0) return false;
  const effectiveStored = stored && stored.length > 0 ? stored : '123456';

  if (isPasswordHashed(effectiveStored)) {
    const [, salt, hashHex] = effectiveStored.split('$');
    if (!salt || !hashHex) return false;
    try {
      const derived = crypto.scryptSync(plain, salt, 64);
      const expected = Buffer.from(hashHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  // Compatibilidade temporária para senhas legadas em texto puro antes da migração
  return timingSafeStringEqual(plain, effectiveStored);
}

// ============================================================================
// Segredo de assinatura da sessão (env AUTH_SECRET ou persistido no Postgres)
// ============================================================================

let cachedAuthSecret: string | null = null;

export async function getAuthSecret(): Promise<string> {
  if (cachedAuthSecret) return cachedAuthSecret;

  const envSecret = (process.env.AUTH_SECRET || process.env.JWT_SECRET || '').trim();
  if (envSecret.length >= 16) {
    cachedAuthSecret = envSecret;
    return cachedAuthSecret;
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_secrets (
        secret_key VARCHAR(100) PRIMARY KEY,
        secret_value TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existing = await pool.query(
      'SELECT secret_value FROM app_secrets WHERE secret_key = $1 LIMIT 1',
      ['session_hmac_secret']
    );
    if (existing.rows.length > 0 && existing.rows[0].secret_value) {
      cachedAuthSecret = String(existing.rows[0].secret_value);
      return cachedAuthSecret;
    }

    const generated = crypto.randomBytes(48).toString('hex');
    const inserted = await pool.query(
      `INSERT INTO app_secrets (secret_key, secret_value)
       VALUES ($1, $2)
       ON CONFLICT (secret_key) DO UPDATE SET secret_key = app_secrets.secret_key
       RETURNING secret_value`,
      ['session_hmac_secret', generated]
    );
    cachedAuthSecret = String(inserted.rows[0]?.secret_value || generated);
    return cachedAuthSecret;
  } catch (err: any) {
    console.warn('[Auth] Banco indisponível para carregar segredo persistente; usando segredo efêmero em memória:', err?.message);
    cachedAuthSecret = crypto.randomBytes(48).toString('hex');
    return cachedAuthSecret;
  }
}

interface SessionPayload {
  sub: string;
  role: string;
  iat: number;
  exp: number;
}

export async function createSessionToken(user: Pick<AuthUser, 'id' | 'role'>): Promise<string> {
  const secret = await getAuthSecret();
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: user.id,
    role: user.role,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const secret = await getAuthSecret();
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeStringEqual(signature, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp < nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  // Sem Max-Age / Expires: cookie de sessão, descartado automaticamente ao fechar o navegador
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
  ];
  if (isRequestHttps(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isRequestHttps(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

// ============================================================================
// Middlewares Express de Autenticação e RBAC
// ============================================================================

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Sessão não autenticada. Faça login para continuar.' });
      return;
    }

    const payload = await verifySessionToken(token);
    if (!payload) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Sessão expirada ou inválida. Faça login novamente.' });
      return;
    }

    const userRes = await pool.query(
      `SELECT id, name, email, role, sector, allowed_sectors, position, avatar_url, allowed_projects, is_approver, approver_level, created_at
       FROM users WHERE id = $1 LIMIT 1`,
      [payload.sub]
    );

    if (userRes.rows.length === 0) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Usuário não encontrado ou removido. Faça login novamente.' });
      return;
    }

    req.authUser = mapSafeUserRow(userRes.rows[0]);
    next();
  } catch (err: any) {
    console.error('[Auth] Erro ao validar sessão:', err?.message);
    res.status(500).json({ error: 'Erro interno ao validar autenticação.' });
  }
}

export function requireRoles(...allowedRoles: AuthUserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Sessão não autenticada.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Você não tem permissão para executar esta operação.' });
      return;
    }
    next();
  };
}
