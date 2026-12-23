import { Router, Request, Response } from 'express';
import { pool } from '../db';
import { requireAuth, requireRoles } from '../auth';

const router = Router();
router.use(requireAuth);

export const VALID_PROJECT_COLORS = [
  'sky',
  'red',
  'purple',
  'blue',
  'amber',
  'emerald',
  'indigo',
  'teal',
  'rose',
  'orange',
  'pink',
  'cyan',
  'slate',
] as const;

export type ProjectColorKey = (typeof VALID_PROJECT_COLORS)[number];

export const DEFAULT_PROJECT_SEEDS: Array<{ id: string; name: string; color: ProjectColorKey }> = [
  { id: 'proj-cielo', name: 'Cielo', color: 'sky' },
  { id: 'proj-claro', name: 'Claro', color: 'red' },
  { id: 'proj-vivo', name: 'VIVO', color: 'purple' },
  { id: 'proj-tim', name: 'TIM', color: 'blue' },
  { id: 'proj-alloha', name: 'Alloha', color: 'amber' },
  { id: 'proj-manut-eng', name: 'Manutenção/Engenharia', color: 'emerald' },
];

const AUTO_COLOR_ROTATION: ProjectColorKey[] = [
  'indigo',
  'teal',
  'rose',
  'orange',
  'cyan',
  'pink',
  'sky',
  'purple',
  'emerald',
  'amber',
  'blue',
  'red',
];

function mapRowToProject(row: any) {
  return {
    id: row.id,
    name: row.name,
    color: (VALID_PROJECT_COLORS.includes(row.color) ? row.color : 'indigo') as ProjectColorKey,
    active: Boolean(row.active),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    createdBy: row.created_by || undefined,
  };
}

async function ensureTableAndSeed() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS projects (
      id VARCHAR(100) PRIMARY KEY,
      name VARCHAR(120) NOT NULL UNIQUE,
      color VARCHAR(30) NOT NULL DEFAULT 'indigo',
      active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by VARCHAR(255)
    );
    CREATE TABLE IF NOT EXISTS app_migrations (
      id VARCHAR(100) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const seeded = await pool.query(
    "SELECT id FROM app_migrations WHERE id = 'seed_default_projects_v1'"
  );
  if (seeded.rows.length === 0) {
    for (const item of DEFAULT_PROJECT_SEEDS) {
      await pool.query(
        `INSERT INTO projects (id, name, color, active, created_by)
         VALUES ($1, $2, $3, true, 'Sistema')
         ON CONFLICT (name) DO NOTHING`,
        [item.id, item.name, item.color]
      );
    }
    await pool.query(
      "INSERT INTO app_migrations (id) VALUES ('seed_default_projects_v1') ON CONFLICT (id) DO NOTHING"
    );
  }
}

function pickNextAutoColor(existingColors: string[]): ProjectColorKey {
  for (const color of AUTO_COLOR_ROTATION) {
    if (!existingColors.includes(color)) {
      return color;
    }
  }
  return AUTO_COLOR_ROTATION[existingColors.length % AUTO_COLOR_ROTATION.length];
}

// GET /api/projects
router.get('/', async (_req: Request, res: Response) => {
  try {
    await ensureTableAndSeed();
    const result = await pool.query(
      'SELECT * FROM projects ORDER BY active DESC, created_at ASC, name ASC'
    );
    res.json(result.rows.map(mapRowToProject));
  } catch (error: any) {
    console.error('Erro ao buscar projetos/operações:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/projects
router.post('/', requireRoles('master'), async (req: Request, res: Response) => {
  try {
    await ensureTableAndSeed();
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!rawName) {
      return res.status(400).json({ error: 'Informe o nome do projeto / operação.' });
    }
    if (rawName.length > 100) {
      return res.status(400).json({ error: 'O nome deve ter no máximo 100 caracteres.' });
    }

    const dup = await pool.query(
      'SELECT id, name FROM projects WHERE LOWER(name) = LOWER($1) LIMIT 1',
      [rawName]
    );
    if (dup.rows.length > 0) {
      return res.status(409).json({ error: `Já existe um projeto/operação cadastrado como "${dup.rows[0].name}".` });
    }

    const existingResult = await pool.query('SELECT color FROM projects');
    const existingColors = existingResult.rows.map(r => r.color);

    const requestedColor = req.body?.color;
    const color: ProjectColorKey =
      requestedColor && VALID_PROJECT_COLORS.includes(requestedColor)
        ? requestedColor
        : pickNextAutoColor(existingColors);

    const id =
      typeof req.body?.id === 'string' && req.body.id.trim()
        ? req.body.id.trim()
        : `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const createdBy =
      typeof req.body?.createdBy === 'string' && req.body.createdBy.trim()
        ? req.body.createdBy.trim()
        : 'Desenvolvedor Master';

    const inserted = await pool.query(
      `INSERT INTO projects (id, name, color, active, created_at, created_by)
       VALUES ($1, $2, $3, true, NOW(), $4)
       RETURNING *`,
      [id, rawName, color, createdBy]
    );

    res.status(201).json(mapRowToProject(inserted.rows[0]));
  } catch (error: any) {
    console.error('Erro ao criar projeto/operação:', error);
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/projects/:id
router.put('/:id', requireRoles('master'), async (req: Request, res: Response) => {
  try {
    await ensureTableAndSeed();
    const { id } = req.params;

    const currentRes = await pool.query('SELECT * FROM projects WHERE id = $1', [id]);
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ error: 'Projeto / operação não encontrado.' });
    }
    const current = currentRes.rows[0];

    const nextName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim()
        : current.name;

    if (nextName.length > 100) {
      return res.status(400).json({ error: 'O nome deve ter no máximo 100 caracteres.' });
    }

    if (nextName.toLowerCase() !== String(current.name).toLowerCase()) {
      const dup = await pool.query(
        'SELECT id, name FROM projects WHERE LOWER(name) = LOWER($1) AND id <> $2 LIMIT 1',
        [nextName, id]
      );
      if (dup.rows.length > 0) {
        return res.status(409).json({ error: `Já existe um projeto/operação cadastrado como "${dup.rows[0].name}".` });
      }
    }

    const nextColor: ProjectColorKey =
      req.body?.color && VALID_PROJECT_COLORS.includes(req.body.color)
        ? req.body.color
        : current.color;

    const nextActive =
      typeof req.body?.active === 'boolean' ? req.body.active : Boolean(current.active);

    if (current.active && !nextActive) {
      const activeCountRes = await pool.query(
        'SELECT COUNT(*)::int AS cnt FROM projects WHERE active = true'
      );
      if ((activeCountRes.rows[0]?.cnt ?? 0) <= 1) {
        return res.status(400).json({
          error: 'Pelo menos 1 projeto / operação deve permanecer ativo no sistema.',
        });
      }
    }

    const client = await pool.connect();
    let updatedRow: any;
    try {
      await client.query('BEGIN');

      const updated = await client.query(
        `UPDATE projects
         SET name = $1, color = $2, active = $3
         WHERE id = $4
         RETURNING *`,
        [nextName, nextColor, nextActive, id]
      );
      updatedRow = updated.rows[0];

      // Se o nome foi alterado, manter consistência atômica em solicitações e permissões de usuários existentes
      if (nextName !== current.name) {
        await client.query(
          'UPDATE purchase_requests SET project = $1 WHERE project = $2',
          [nextName, current.name]
        );
        const usersRes = await client.query(
          'SELECT id, allowed_projects FROM users WHERE allowed_projects IS NOT NULL'
        );
        for (const uRow of usersRes.rows) {
          const rawVal = uRow.allowed_projects;
          let parsed: string[] | null = null;
          if (Array.isArray(rawVal)) {
            parsed = rawVal.map(String);
          } else if (typeof rawVal === 'string') {
            try {
              const maybeArr = JSON.parse(rawVal);
              if (Array.isArray(maybeArr)) parsed = maybeArr.map(String);
            } catch {
              const trimmed = rawVal.trim();
              if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                parsed = trimmed
                  .slice(1, -1)
                  .split(',')
                  .map(s => s.replace(/^"|"$/g, '').trim())
                  .filter(Boolean);
              }
            }
          }
          if (parsed && parsed.includes(current.name)) {
            const replaced = parsed.map(p => (p === current.name ? nextName : p));
            await client.query('UPDATE users SET allowed_projects = $1 WHERE id = $2', [
              JSON.stringify(replaced),
              uRow.id,
            ]);
          }
        }
      }

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    res.json(mapRowToProject(updatedRow));
  } catch (error: any) {
    console.error('Erro ao atualizar projeto/operação:', error);
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/projects/:id
router.delete('/:id', requireRoles('master'), async (req: Request, res: Response) => {
  try {
    await ensureTableAndSeed();
    const { id } = req.params;

    const currentRes = await pool.query('SELECT * FROM projects WHERE id = $1', [id]);
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ error: 'Projeto / operação não encontrado.' });
    }
    const current = currentRes.rows[0];

    if (current.active) {
      const activeCountRes = await pool.query(
        'SELECT COUNT(*)::int AS cnt FROM projects WHERE active = true'
      );
      if ((activeCountRes.rows[0]?.cnt ?? 0) <= 1) {
        return res.status(400).json({
          error: 'Pelo menos 1 projeto / operação deve permanecer ativo no sistema.',
        });
      }
    }

    const usageRes = await pool.query(
      'SELECT COUNT(*)::int AS cnt FROM purchase_requests WHERE project = $1',
      [current.name]
    );
    const usageCount = usageRes.rows[0]?.cnt ?? 0;
    if (usageCount > 0) {
      return res.status(409).json({
        error: `Este projeto possui ${usageCount} solicitação(ões) vinculada(s). Use a opção "Desativar" para ocultá-lo de novas solicitações sem perder o histórico.`,
      });
    }

    await pool.query('DELETE FROM projects WHERE id = $1', [id]);
    res.json({ success: true, id });
  } catch (error: any) {
    console.error('Erro ao excluir projeto/operação:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
