import { Router, Request, Response } from 'express';
import { pool } from '../db';
import { requireAuth, requireRoles } from '../auth';

const router = Router();
router.use(requireAuth);

const VALID_APPROVERS = ['Fernando', 'Fabio', 'Sergio', 'Eduardo', 'Luiz'] as const;
const DEFAULT_CHAIN: ApproverName[] = ['Fernando', 'Eduardo', 'Luiz'];
const SAMSUNG_PINHEIROS_CHAIN: ApproverName[] = ['Fabio', 'Sergio', 'Eduardo', 'Luiz'];
type ApproverName = (typeof VALID_APPROVERS)[number];

interface ApproverAbsenceInfo {
  absent: boolean;
  reason?: string;
  updatedAt?: string;
  updatedBy?: string;
}

type ApproverAbsenceConfig = Record<ApproverName, ApproverAbsenceInfo>;

function buildDefaultConfig(): ApproverAbsenceConfig {
  return {
    Fernando: { absent: false },
    Fabio: { absent: false },
    Sergio: { absent: false },
    Eduardo: { absent: false },
    Luiz: { absent: false },
  };
}

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS approver_settings (
      approver_name VARCHAR(50) PRIMARY KEY,
      is_absent BOOLEAN NOT NULL DEFAULT false,
      reason TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by VARCHAR(255)
    );
  `);
}

// GET /api/approver-settings
router.get('/', async (_req: Request, res: Response) => {
  try {
    await ensureTable();
    const result = await pool.query('SELECT * FROM approver_settings');
    const config = buildDefaultConfig();

    for (const row of result.rows) {
      const name = row.approver_name as ApproverName;
      if (VALID_APPROVERS.includes(name)) {
        config[name] = {
          absent: Boolean(row.is_absent),
          reason: row.reason || undefined,
          updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
          updatedBy: row.updated_by || undefined,
        };
      }
    }

    res.json(config);
  } catch (error: any) {
    console.error('Erro ao buscar configuração de ausência dos aprovadores:', error);
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/approver-settings
router.put('/', requireRoles('master'), async (req: Request, res: Response) => {
  try {
    await ensureTable();
    const body = req.body || {};
    const nextConfig = buildDefaultConfig();

    for (const name of VALID_APPROVERS) {
      const item = body[name];
      nextConfig[name] = {
        absent: Boolean(item?.absent),
        reason: item?.absent && item?.reason ? String(item.reason).trim() : undefined,
        updatedAt: item?.updatedAt || new Date().toISOString(),
        updatedBy: item?.updatedBy ? String(item.updatedBy) : 'Desenvolvedor Master',
      };
    }

    const activeDefaultCount = DEFAULT_CHAIN.filter(name => !nextConfig[name].absent).length;
    const activePinheirosCount = SAMSUNG_PINHEIROS_CHAIN.filter(name => !nextConfig[name].absent).length;
    if (activeDefaultCount === 0 || activePinheirosCount === 0) {
      return res.status(400).json({
        error: 'Pelo menos 1 aprovador deve permanecer ativo em cada esteira de aprovação.',
      });
    }

    for (const name of VALID_APPROVERS) {
      const cfg = nextConfig[name];
      await pool.query(
        `INSERT INTO approver_settings (approver_name, is_absent, reason, updated_at, updated_by)
         VALUES ($1, $2, $3, NOW(), $4)
         ON CONFLICT (approver_name) DO UPDATE SET
           is_absent = EXCLUDED.is_absent,
           reason = EXCLUDED.reason,
           updated_at = NOW(),
           updated_by = EXCLUDED.updated_by`,
        [name, cfg.absent, cfg.reason || null, cfg.updatedBy || 'Desenvolvedor Master']
      );
    }

    res.json(nextConfig);
  } catch (error: any) {
    console.error('Erro ao salvar configuração de ausência dos aprovadores:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
