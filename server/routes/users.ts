import { Router, Request, Response } from 'express';
import { pool } from '../db';
import {
  hashPassword,
  mapSafeUserRow,
  parseAllowedSectorsSafe,
  requireAuth,
  requireRoles,
  verifyPassword,
} from '../auth';

const router = Router();

// Todas as rotas de usuários exigem sessão autenticada
router.use(requireAuth);

function canManageSectorCollaborators(role: string): boolean {
  return role === 'master' || role === 'gestor' || role === 'aprovador';
}

// GET /api/users (NUNCA retorna o campo password)
router.get('/', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, role, sector, allowed_sectors, position, avatar_url, allowed_projects, is_approver, approver_level, created_at
       FROM users ORDER BY name ASC`
    );
    res.json(result.rows.map(mapSafeUserRow));
  } catch (error: any) {
    console.error('Erro ao buscar usuários:', error);
    res.status(500).json({ error: 'Erro interno ao buscar usuários.' });
  }
});

// POST /api/users
router.post('/', async (req: Request, res: Response) => {
  try {
    const authUser = req.authUser!;
    if (!canManageSectorCollaborators(authUser.role)) {
      return res.status(403).json({ error: 'Você não tem permissão para cadastrar usuários.' });
    }

    const data = req.body || {};
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    if (!name || !email) {
      return res.status(400).json({ error: 'Nome e e-mail são obrigatórios.' });
    }

    const isMaster = authUser.role === 'master';
    const role = isMaster ? (data.role || 'colaborador') : 'colaborador';
    const sector = isMaster ? (data.sector || authUser.sector) : authUser.sector;
    const isApprover = isMaster ? (role === 'aprovador' ? true : Boolean(data.isApprover)) : false;
    const approverLevel = isMaster && isApprover && data.approverLevel ? String(data.approverLevel) : null;

    if (!isMaster && data.role && data.role !== 'colaborador') {
      return res.status(403).json({ error: 'Gestores podem cadastrar apenas colaboradores do próprio setor.' });
    }

    // Impede sobrescrever silenciosamente conta existente com o mesmo e-mail
    const existingByEmail = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email]
    );
    if (existingByEmail.rows.length > 0) {
      return res.status(409).json({ error: 'Este e-mail já está cadastrado no sistema.' });
    }

    const id = typeof data.id === 'string' && data.id.trim() ? data.id.trim() : `user-${Date.now()}`;
    const now = new Date();
    const normalizedSectors = isMaster
      ? parseAllowedSectorsSafe(data.allowedSectors, sector)
      : [sector];
    const allowedSectorsJson = JSON.stringify(normalizedSectors);
    const onlyDedicatedSingle =
      normalizedSectors.length === 1 &&
      (normalizedSectors[0] === 'CSP Pinheiros' ||
        normalizedSectors[0] === 'CSP Manaus' ||
        normalizedSectors[0] === 'IH Manaus');
    const allowedProjects = onlyDedicatedSingle
      ? JSON.stringify([sector])
      : data.allowedProjects !== undefined
        ? (Array.isArray(data.allowedProjects) ? JSON.stringify(data.allowedProjects) : String(data.allowedProjects))
        : JSON.stringify(['Manutenção/Engenharia']);

    const rawPassword = typeof data.password === 'string' && data.password.trim().length >= 4
      ? data.password.trim()
      : '123456';
    const hashedPassword = hashPassword(rawPassword);

    const query = `
      INSERT INTO users (id, name, email, role, sector, allowed_sectors, position, avatar_url, password, allowed_projects, is_approver, approver_level, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING id, name, email, role, sector, allowed_sectors, position, avatar_url, allowed_projects, is_approver, approver_level, created_at;
    `;

    const values = [
      id,
      name,
      email,
      role,
      sector,
      allowedSectorsJson,
      data.position ?? '',
      data.avatarUrl || null,
      hashedPassword,
      allowedProjects,
      isApprover,
      approverLevel,
      data.createdAt || now,
    ];

    const result = await pool.query(query, values);
    res.status(201).json(mapSafeUserRow(result.rows[0]));
  } catch (error: any) {
    console.error('Erro ao criar usuário:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Já existe um usuário com este identificador ou e-mail.' });
    }
    res.status(500).json({ error: 'Erro interno ao criar usuário.' });
  }
});

// PUT /api/users/:id/password
router.put('/:id/password', async (req: Request, res: Response) => {
  try {
    const authUser = req.authUser!;
    const { id } = req.params;
    const rawCurrent = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
    const rawNew = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

    if (!rawNew || rawNew.length < 4) {
      return res.status(400).json({ error: 'A nova senha deve possuir no mínimo 4 caracteres.' });
    }

    const userResult = await pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    const targetUser = userResult.rows[0];
    const isSelf = authUser.id === targetUser.id;

    if (isSelf) {
      // Troca da própria senha SEMPRE exige senha atual válida (sem backdoor 'dev'/'master')
      if (!rawCurrent) {
        return res.status(400).json({ error: 'Informe sua senha atual para alterá-la.' });
      }
      if (!verifyPassword(rawCurrent, targetUser.password)) {
        return res.status(400).json({ error: 'A senha atual informada está incorreta.' });
      }
    } else if (authUser.role === 'master') {
      // Master pode redefinir senha de qualquer usuário
    } else if (authUser.role === 'gestor' || authUser.role === 'aprovador') {
      // Gestor/Aprovador só pode redefinir senha de colaboradores do próprio setor
      if (targetUser.role !== 'colaborador' || targetUser.sector !== authUser.sector) {
        return res.status(403).json({
          error: 'Você só tem permissão para redefinir a senha de colaboradores do seu próprio setor.',
        });
      }
    } else {
      return res.status(403).json({ error: 'Você não tem permissão para alterar a senha de outro usuário.' });
    }

    const hashed = hashPassword(rawNew);
    const updated = await pool.query(
      `UPDATE users SET password = $1 WHERE id = $2
       RETURNING id, name, email, role, sector, allowed_sectors, position, avatar_url, allowed_projects, is_approver, approver_level, created_at`,
      [hashed, id]
    );

    res.json({
      success: true,
      message: 'Senha alterada com sucesso.',
      user: mapSafeUserRow(updated.rows[0]),
    });
  } catch (error: any) {
    console.error('Erro ao alterar senha do usuário:', error);
    res.status(500).json({ error: 'Erro interno ao alterar senha.' });
  }
});

// PUT /api/users/:id
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const authUser = req.authUser!;
    const { id } = req.params;
    const data = req.body || {};

    const targetRes = await pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    if (targetRes.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }
    const targetUser = targetRes.rows[0];
    const isMaster = authUser.role === 'master';

    if (!isMaster) {
      // Gestor/Aprovador só pode editar colaboradores do seu próprio setor (projetos/nome/cargo)
      const isSectorMgr = authUser.role === 'gestor' || authUser.role === 'aprovador';
      if (!isSectorMgr || targetUser.role !== 'colaborador' || targetUser.sector !== authUser.sector) {
        return res.status(403).json({ error: 'Você não tem permissão para editar este usuário.' });
      }
    }

    // Impede o último master de rebaixar a si mesmo
    if (isMaster && targetUser.role === 'master' && data.role && data.role !== 'master') {
      const mastersCountRes = await pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'master'");
      if ((mastersCountRes.rows[0]?.cnt ?? 0) <= 1) {
        return res.status(400).json({ error: 'Não é permitido remover o perfil Master do último administrador.' });
      }
    }

    const nextEmail = isMaster && typeof data.email === 'string' && data.email.trim()
      ? data.email.trim().toLowerCase()
      : null;
    if (nextEmail && nextEmail !== String(targetUser.email || '').toLowerCase()) {
      const dup = await pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2 LIMIT 1', [
        nextEmail,
        id,
      ]);
      if (dup.rows.length > 0) {
        return res.status(409).json({ error: 'Este e-mail já está em uso por outro usuário.' });
      }
    }

    const nextRole = isMaster ? (data.role || null) : null;
    const nextSector = isMaster ? (data.sector || null) : null;
    const effectiveSector = nextSector || targetUser.sector;
    const nextAllowedSectorsList = isMaster
      ? (data.allowedSectors !== undefined || nextSector !== null
          ? parseAllowedSectorsSafe(
              data.allowedSectors !== undefined ? data.allowedSectors : targetUser.allowed_sectors,
              effectiveSector
            )
          : null)
      : null;
    const effectiveSectorsForProjectCheck =
      nextAllowedSectorsList || parseAllowedSectorsSafe(targetUser.allowed_sectors, effectiveSector);
    const onlyDedicatedSingle =
      effectiveSectorsForProjectCheck.length === 1 &&
      (effectiveSectorsForProjectCheck[0] === 'CSP Pinheiros' ||
        effectiveSectorsForProjectCheck[0] === 'CSP Manaus' ||
        effectiveSectorsForProjectCheck[0] === 'IH Manaus');

    const allowedSectorsJson = nextAllowedSectorsList ? JSON.stringify(nextAllowedSectorsList) : null;
    const allowedProjects = onlyDedicatedSingle
      ? JSON.stringify([effectiveSector])
      : data.allowedProjects !== undefined
        ? (Array.isArray(data.allowedProjects) ? JSON.stringify(data.allowedProjects) : String(data.allowedProjects))
        : null;
    const isApprover = isMaster
      ? (data.isApprover !== undefined
          ? (data.role === 'aprovador' ? true : Boolean(data.isApprover))
          : (data.role === 'aprovador' ? true : null))
      : null;
    const hasApproverLevel = isMaster && (Object.prototype.hasOwnProperty.call(data, 'approverLevel') || data.isApprover === false);
    const approverLevel = isMaster
      ? (data.isApprover === false && data.role !== 'aprovador' ? null : (data.approverLevel || null))
      : null;
    const hashedPassword =
      isMaster && typeof data.password === 'string' && data.password.trim().length >= 4
        ? hashPassword(data.password.trim())
        : null;

    const query = `
      UPDATE users SET
        name = COALESCE($1, name),
        email = COALESCE($2, email),
        role = COALESCE($3, role),
        sector = COALESCE($4, sector),
        allowed_sectors = COALESCE($5, allowed_sectors),
        position = COALESCE($6, position),
        avatar_url = COALESCE($7, avatar_url),
        password = COALESCE($8, password),
        allowed_projects = COALESCE($9, allowed_projects),
        is_approver = COALESCE($10, is_approver),
        approver_level = CASE WHEN $11::boolean THEN $12 ELSE approver_level END
      WHERE id = $13
      RETURNING id, name, email, role, sector, allowed_sectors, position, avatar_url, allowed_projects, is_approver, approver_level, created_at;
    `;

    const values = [
      typeof data.name === 'string' && data.name.trim() ? data.name.trim() : null,
      nextEmail,
      nextRole,
      nextSector,
      allowedSectorsJson,
      data.position !== undefined ? String(data.position) : null,
      data.avatarUrl !== undefined ? (data.avatarUrl || null) : null,
      hashedPassword,
      allowedProjects,
      isApprover,
      hasApproverLevel,
      approverLevel,
      id,
    ];
    const result = await pool.query(query, values);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    res.json(mapSafeUserRow(result.rows[0]));
  } catch (error: any) {
    console.error('Erro ao atualizar usuário:', error);
    res.status(500).json({ error: 'Erro interno ao atualizar usuário.' });
  }
});

// DELETE /api/users/:id (somente Master)
router.delete('/:id', requireRoles('master'), async (req: Request, res: Response) => {
  try {
    const authUser = req.authUser!;
    const { id } = req.params;
    const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';

    const targetRes = await pool.query(
      'SELECT id, role FROM users WHERE id = $1 OR ($2 <> \'\' AND LOWER(email) = $2) LIMIT 1',
      [id, email]
    );
    if (targetRes.rows.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }
    const target = targetRes.rows[0];
    if (target.id === authUser.id) {
      return res.status(400).json({ error: 'Você não pode excluir o próprio usuário logado.' });
    }
    if (target.role === 'master') {
      const mastersCountRes = await pool.query("SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'master'");
      if ((mastersCountRes.rows[0]?.cnt ?? 0) <= 1) {
        return res.status(400).json({ error: 'Não é permitido excluir o último administrador Master.' });
      }
    }

    await pool.query('DELETE FROM users WHERE id = $1', [target.id]);
    res.json({ success: true, message: 'Usuário removido.' });
  } catch (error: any) {
    console.error('Erro ao remover usuário:', error);
    res.status(500).json({ error: 'Erro interno ao remover usuário.' });
  }
});

export default router;
