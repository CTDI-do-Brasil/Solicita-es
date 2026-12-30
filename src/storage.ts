import { User, UserRole, PurchaseRequest, SectorType, ALL_SECTORS, isDedicatedOperationSector, isCspApprovalSector, CSP_APPROVAL_SECTORS, ProjectType, ProjectItem, ProjectColorKey, DEFAULT_PROJECTS, ALL_PROJECTS, PurchaseOrderStatus, PurchaseApprovals, AppVersionRelease, VersionReviewer, ApproverName, APPROVAL_CHAIN, CSP_APPROVAL_CHAIN, ALL_APPROVERS, getApprovalChainForSector, ApproverAbsenceConfig, ApproverStepState, ProductQuote, RequestItem, InvoiceAttachment } from './types';
import { INITIAL_USERS, INITIAL_REQUESTS, MASTER_USER, DEMO_USERS, DEMO_REQUESTS } from './mockData';
import { api } from './services/api';
import { isLocalEnvironment, hasFirstActiveApproverDecided, syncProjectColorRegistry, pickAutoProjectColor, getApprovalChainForRequest, getApproverStepKey, getApproverDisplayName, getApproverStepState } from './utils';

const USERS_STORAGE_KEY = 'compras_app_users_v2';
const USERS_CLEARED_KEY = 'compras_app_users_cleared_v1';
const REQUESTS_STORAGE_KEY = 'compras_app_requests_v3';
const REQUESTS_CLEARED_KEY = 'compras_app_requests_cleared_v1';
const CURRENT_USER_KEY = 'compras_app_current_user_v2';
const VERSIONS_STORAGE_KEY = 'compras_app_versions_v2';
const APPROVER_ABSENCE_KEY = 'compras_app_approver_absence_v1';
const PROJECTS_STORAGE_KEY = 'compras_app_projects_v1';
const pendingUpdatingRequestIds = new Set<string>();

const getDefaultApproverAbsenceConfig = (): ApproverAbsenceConfig => ({
  Fernando: { absent: false },
  Sergio: { absent: false },
  Eduardo: { absent: false },
  Luiz: { absent: false },
});

function buildFreshApprovalsObject(
  sector: SectorType | string | undefined,
  sentByLabel: string,
  now: string,
  prevHistory?: PurchaseApprovals['history']
): { approvals: PurchaseApprovals; chain: ApproverName[] } {
  const chain = [...getApprovalChainForSector(sector)];
  const approvals: PurchaseApprovals = {
    currentApprover: chain[0] || 'Fernando',
    chain,
    sentToApproversAt: now,
    sentByPurchasingUser: sentByLabel,
    history: [...(prevHistory || [])],
    eduardo: { status: 'bloqueado' },
    luiz: { status: 'bloqueado' },
  };
  for (const stepName of chain) {
    approvals[getApproverStepKey(stepName)] = { status: 'bloqueado' };
  }
  return { approvals, chain };
}

function applyAutoSkipAndAdvance(
  approvals: PurchaseApprovals,
  startIndex: number,
  absenceConfig: ApproverAbsenceConfig,
  now: string,
  actedByLabel?: string,
  explicitChain?: ApproverName[]
): { completed: boolean } {
  const chain = explicitChain && explicitChain.length > 0
    ? explicitChain
    : getApprovalChainForRequest({ approvals });
  const history = approvals.history ? [...approvals.history] : [];

  for (let i = startIndex; i < chain.length; i++) {
    const apName = chain[i];
    const key = getApproverStepKey(apName);
    const info = absenceConfig[apName];

    if (info?.absent) {
      const skipReason = info.reason?.trim()
        ? `Ausente (${info.reason.trim()}) — etapa pulada automaticamente.`
        : 'Aprovador ausente — etapa pulada automaticamente.';
      const skippedState: ApproverStepState = {
        status: 'pulado',
        approvedAt: now,
        approvedBy: actedByLabel || info.updatedBy || 'Modo Ausência Automático (DEV)',
        notes: skipReason,
      };
      approvals[key] = skippedState;
      history.push({
        step: apName,
        action: 'pulado',
        by: actedByLabel || info.updatedBy || 'Sistema (Modo Ausência DEV)',
        at: now,
        notes: skipReason,
      });
    } else {
      approvals[key] = { status: 'pendente' };
      approvals.currentApprover = apName;
      for (let j = i + 1; j < chain.length; j++) {
        const laterKey = getApproverStepKey(chain[j]);
        if (approvals[laterKey]?.status !== 'aprovado' && approvals[laterKey]?.status !== 'pulado') {
          approvals[laterKey] = { status: 'bloqueado' };
        }
      }
      approvals.history = history;
      return { completed: false };
    }
  }

  approvals.currentApprover = 'concluido';
  approvals.history = history;
  return { completed: true };
}

// Rastreia mutações em andamento para evitar que o polling de sincronização sobrescreva ou que o auto-reload interrompa gravações HTTP
const pendingDeletedUserIds = new Set<string>();
const pendingDeletedProjectIds = new Set<string>();
const pendingDeletedRequestIds = new Set<string>();
const pendingCreatingRequestIds = new Set<string>();
const inFlightMutations = new Set<Promise<unknown>>();

function trackMutation<T>(promise: Promise<T>): Promise<T> {
  inFlightMutations.add(promise);
  promise.finally(() => {
    inFlightMutations.delete(promise);
  });
  return promise;
}

function readStoredProjects(): ProjectItem[] {
  try {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(PROJECTS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          syncProjectColorRegistry(parsed);
          return parsed;
        }
      }
    }
  } catch {
    // fallback to defaults
  }
  const defaults = DEFAULT_PROJECTS.map(p => ({ ...p }));
  syncProjectColorRegistry(defaults);
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(defaults));
    }
  } catch {}
  return defaults;
}

// Limpeza de caches legados com dados de simulação
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('compras_app_users_v1');
    localStorage.removeItem('compras_app_requests_v1');
    localStorage.removeItem('compras_app_requests_v2');
    localStorage.removeItem('compras_app_current_user_v1');
  } catch {}
}

export const INITIAL_REVIEWERS: VersionReviewer[] = [
  {
    id: 'rev-qa-01',
    name: 'Renata Vasconcelos',
    email: 'renata.revisao@empresa.com',
    role: 'revisor',
    position: 'Revisora de Governança & QA Lead',
    sector: 'TI',
  },
  {
    id: 'rev-qa-02',
    name: 'Thiago Mendonça',
    email: 'thiago.revisao@empresa.com',
    role: 'revisor',
    position: 'Revisor de Compliance & Homologação',
    sector: 'Administrativo',
  }
];

export const INITIAL_VERSIONS: AppVersionRelease[] = [
  {
    id: 'ver-1.5.0',
    version: 'v1.5.0',
    title: 'Release 1.5 - Remoção de Carta Retorno e Alerta de Solicitação em Atraso (+48h)',
    description: 'Substituição da função de Carta Retorno por sistema automatizado de monitoramento de SLA que exibe "Solicitação em atraso" após 48 horas do recebimento.',
    changelog: [
      'Remoção completa da antiga função de Carta Retorno e seus modais do sistema',
      'Exibição automática da mensagem de "Solicitação em atraso" após 48 horas do recebimento em Compras',
      'Aba e filtro prioritário de Solicitações em Atraso (+48h) na Central de Compras',
      'Padronização da nomenclatura para "Compra Realizada"',
      'Restrição de avisos aos Gestores, mantendo a visão dos colaboradores limpa e objetiva'
    ],
    createdAt: '2026-09-15T08:00:00Z',
    createdBy: 'Desenvolvedor Master (dev@empresa.com)',
    status: 'divulgado',
    approvedByReviewerId: 'rev-qa-01',
    approvedByReviewerName: 'Renata Vasconcelos (Revisora QA Lead)',
    approvedAt: '2026-09-15T08:05:00Z',
  },
  {
    id: 'ver-1.3.0',
    version: 'v1.3.0',
    title: 'Release 1.3 - Gestão de Alertas & Menu Lateral',
    description: 'Aprimoramento de alertas de compras e migração do menu para barra lateral com alertas de solicitações aguardando aprovação.',
    changelog: [
      'Painel de Alerta Urgente e filtro prioritário para Compras',
      'Menu do Setor transladado para a barra lateral com indicador visual de status',
      'Alerta sonoro/visual com botão de aprovação rápida para gestores de setor',
      'Controle e governança de releases de software com aprovação por revisores'
    ],
    createdAt: '2026-09-15T06:40:00Z',
    createdBy: 'Desenvolvedor Master (dev@empresa.com)',
    status: 'divulgado',
  },
  {
    id: 'ver-1.2.0',
    version: 'v1.2.0',
    title: 'Release 1.2 - Isolamento de Setores & Visualização de Gastos Mensais',
    description: 'Isolamento estrito entre departamentos, gráfico de gastos mensais e painel do comprador.',
    changelog: [
      'Garantia de isolamento estrito de dados entre os 9 setores',
      'Controle gerencial de aprovação por gestor de departamento',
      'Visualizador de faturamento consolidado por Compras'
    ],
    createdAt: '2026-08-30T10:00:00Z',
    createdBy: 'Desenvolvedor Master',
    status: 'divulgado',
    approvedByReviewerId: 'rev-qa-01',
    approvedByReviewerName: 'Renata Vasconcelos (Revisora QA Lead)',
    approvedAt: '2026-08-31T14:20:00Z',
    reviewerNotes: 'Homologação concluída com sucesso em todos os 9 setores.',
    publishedAt: '2026-09-01T08:00:00Z',
    publishedBy: 'Desenvolvedor Master',
  }
];

export function normalizeAllowedSectors(raw: any, primarySector: SectorType): SectorType[] {
  const result: SectorType[] = [primarySector];
  const pushUnique = (item: unknown) => {
    const s = String(item || '').trim() as SectorType;
    if (s && !result.includes(s)) result.push(s);
  };
  if (Array.isArray(raw)) {
    raw.forEach(pushUnique);
  } else if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          parsed.forEach(pushUnique);
          return result;
        }
      } catch {}
    }
    trimmed
      .replace(/[{}"]/g, '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(pushUnique);
  }
  return result;
}

export function normalizeAllowedProjects(raw: any, role?: string, sector?: string, allowedSectors?: SectorType[]): ProjectType[] {
  // Operações dedicadas (CSP Pinheiros / CSP Manaus / IH Manaus) ficam travadas apenas se o usuário atuar exclusivamente nela
  const sectors = sector ? normalizeAllowedSectors(allowedSectors, sector as SectorType) : [];
  if (sector && sectors.length === 1 && isDedicatedOperationSector(sector)) {
    return [sector];
  }

  if (Array.isArray(raw)) {
    const valid = raw.filter(Boolean).map(p => String(p).trim()) as ProjectType[];
    if (valid.length > 0) return valid;
  } else if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(Boolean).map(p => String(p).trim()) as ProjectType[];
          if (valid.length > 0) return valid;
        }
      } catch {}
    }
    const parts = trimmed
      .replace(/[{}"]/g, '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean) as ProjectType[];
    if (parts.length > 0) return parts;
  }

  // Fallback default
  const activeProjects = readStoredProjects().filter(p => p.active).map(p => p.name);
  const fallbackList = activeProjects.length > 0 ? activeProjects : [...ALL_PROJECTS];
  const defaultSingle = fallbackList.includes('Manutenção/Engenharia')
    ? 'Manutenção/Engenharia'
    : fallbackList[0];
  return role === 'colaborador' ? [defaultSingle] : [...fallbackList];
}

/**
 * Regra de envio direto para Compras (sem aprovação do gestor do setor):
 * - Gestores de qualquer setor (role === 'gestor')
 * - Aprovadores - Fernando, Eduardo e Luiz (role === 'aprovador' ou isApprover === true)
 * - Usuários do Departamento de TI (sector === 'TI')
 * Colaboradores dos demais setores passam obrigatoriamente pela aprovação do gestor antes de seguir para Compras.
 * A cadeia de aprovadores (Fernando → Eduardo → Luiz) após a cotação continua valendo normalmente.
 */
export function canSendDirectToPurchasing(user?: User | null, targetSector?: SectorType): boolean {
  if (!user) return false;
  const effectiveSector = targetSector || user.sector;
  return (
    effectiveSector === 'TI' ||
    user.role === 'gestor' ||
    user.role === 'aprovador' ||
    Boolean(user.isApprover)
  );
}

/**
 * Regra de confirmação de recebimento de materiais (Parcial ou Recebido Completo):
 * - Permitido somente para o próprio solicitante da requisição
 * - Disponível após a compra ser realizada (compra_realizada, em_transito, pedido_em_atraso ou entrega_parcial)
 */
const normalizePersonNameForMatch = (name?: string | null): string =>
  (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*\((sim\.?\s*solicitante|simulado|colaborador de teste[^)]*)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export function canRegisterDeliveryReceipt(req?: PurchaseRequest | null, user?: User | null): boolean {
  if (!user || !req) return false;
  const isDeliverableStatus =
    req.purchaseStatus === 'compra_realizada' ||
    req.purchaseStatus === 'em_transito' ||
    req.purchaseStatus === 'pedido_em_atraso' ||
    req.purchaseStatus === 'entrega_parcial';
  if (!isDeliverableStatus) return false;

  const matchesId = Boolean(req.requesterId && user.id && req.requesterId === user.id);
  const reqNormName = normalizePersonNameForMatch(req.requesterName);
  const userNormName = normalizePersonNameForMatch(user.name);
  const matchesName = Boolean(reqNormName && userNormName && reqNormName === userNormName);
  return matchesId || matchesName;
}

export const storage = {
  getProjects(): ProjectItem[] {
    return readStoredProjects();
  },

  getActiveProjects(): ProjectItem[] {
    return readStoredProjects().filter(p => p.active);
  },

  getActiveProjectNames(): ProjectType[] {
    const active = readStoredProjects().filter(p => p.active).map(p => p.name);
    return active.length > 0 ? active : [...ALL_PROJECTS];
  },

  getAllProjectNames(): ProjectType[] {
    const known = new Set<string>();
    for (const p of readStoredProjects()) {
      if (p?.name) known.add(p.name);
    }
    for (const r of this.getAllRequests()) {
      if (r?.project) known.add(r.project);
    }
    return known.size > 0 ? Array.from(known) : [...ALL_PROJECTS];
  },

  saveProjects(projects: ProjectItem[]) {
    try {
      const cleaned = (projects || []).filter(p => p && p.name);
      syncProjectColorRegistry(cleaned);
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(cleaned));
      window.dispatchEvent(new Event('storage-projects-updated'));
    } catch (e) {
      console.error('Failed to save projects', e);
    }
  },

  async createProject(
    name: string,
    color?: ProjectColorKey | 'auto',
    actor?: User
  ): Promise<{ ok: boolean; project?: ProjectItem; error?: string }> {
    const trimmed = name.trim();
    if (!trimmed) {
      return { ok: false, error: 'Informe o nome do projeto / operação.' };
    }
    if (trimmed.length > 100) {
      return { ok: false, error: 'O nome deve ter no máximo 100 caracteres.' };
    }

    const current = this.getProjects();
    const duplicate = current.find(p => p.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (duplicate) {
      return {
        ok: false,
        error: `Já existe um projeto / operação cadastrado como "${duplicate.name}".`,
      };
    }

    const chosenColor: ProjectColorKey =
      !color || color === 'auto'
        ? pickAutoProjectColor(current.map(p => p.color))
        : color;

    const newProject: ProjectItem = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      color: chosenColor,
      active: true,
      createdAt: new Date().toISOString(),
      createdBy: actor?.name || 'Desenvolvedor Master',
    };

    const nextList = [...current, newProject];
    this.saveProjects(nextList);

    const apiRes = await api.createProject(newProject);
    if (apiRes.ok && apiRes.project) {
      const synced = this.getProjects().map(p => (p.id === newProject.id ? apiRes.project! : p));
      this.saveProjects(synced);
      return { ok: true, project: apiRes.project };
    }
    if (apiRes.error) {
      // Rollback em caso de rejeição explícita do servidor (ex.: duplicado no banco)
      this.saveProjects(current);
      return { ok: false, error: apiRes.error };
    }

    // Modo offline/local: mantém criado localmente
    return { ok: true, project: newProject };
  },

  async updateProject(
    projectId: string,
    updates: Partial<Pick<ProjectItem, 'name' | 'color' | 'active'>>
  ): Promise<{ ok: boolean; project?: ProjectItem; error?: string }> {
    const current = this.getProjects();
    const idx = current.findIndex(p => p.id === projectId);
    if (idx === -1) {
      return { ok: false, error: 'Projeto / operação não encontrado.' };
    }

    const target = current[idx];
    const nextName =
      typeof updates.name === 'string' && updates.name.trim()
        ? updates.name.trim()
        : target.name;

    if (nextName.length > 100) {
      return { ok: false, error: 'O nome deve ter no máximo 100 caracteres.' };
    }

    if (nextName.toLowerCase() !== target.name.toLowerCase()) {
      const duplicate = current.find(
        p => p.id !== projectId && p.name.trim().toLowerCase() === nextName.toLowerCase()
      );
      if (duplicate) {
        return {
          ok: false,
          error: `Já existe um projeto / operação cadastrado como "${duplicate.name}".`,
        };
      }
    }

    const nextActive = typeof updates.active === 'boolean' ? updates.active : target.active;
    if (target.active && !nextActive) {
      const activeCount = current.filter(p => p.active).length;
      if (activeCount <= 1) {
        return {
          ok: false,
          error: 'Pelo menos 1 projeto / operação deve permanecer ativo no sistema.',
        };
      }
    }

    const updatedItem: ProjectItem = {
      ...target,
      name: nextName,
      color: updates.color || target.color,
      active: nextActive,
    };

    const nextList = [...current];
    nextList[idx] = updatedItem;
    this.saveProjects(nextList);

    // Se renomeou, atualizar cache local de solicitações e usuários para manter consistência imediata
    let prevReqsSnapshot: PurchaseRequest[] | null = null;
    let prevUsersSnapshot: User[] | null = null;

    if (nextName !== target.name) {
      const allReqs = this.getAllRequests();
      prevReqsSnapshot = allReqs;
      let reqChanged = false;
      const updatedReqs = allReqs.map(r => {
        if (r.project === target.name) {
          reqChanged = true;
          return { ...r, project: nextName };
        }
        return r;
      });
      if (reqChanged) {
        this.saveRequests(updatedReqs);
      }

      const allUsers = this.getUsers();
      prevUsersSnapshot = allUsers;
      let usersChanged = false;
      const updatedUsers = allUsers.map(u => {
        if (Array.isArray(u.allowedProjects) && u.allowedProjects.includes(target.name)) {
          usersChanged = true;
          return {
            ...u,
            allowedProjects: u.allowedProjects.map(p => (p === target.name ? nextName : p)),
          };
        }
        return u;
      });
      if (usersChanged) {
        this.saveUsers(updatedUsers);
      }
    }

    const apiRes = await trackMutation(
      api.updateProject(projectId, {
        name: updatedItem.name,
        color: updatedItem.color,
        active: updatedItem.active,
      })
    );
    if (apiRes.error) {
      this.saveProjects(current);
      if (prevReqsSnapshot) this.saveRequests(prevReqsSnapshot);
      if (prevUsersSnapshot) this.saveUsers(prevUsersSnapshot);
      return { ok: false, error: apiRes.error };
    }
    if (apiRes.ok && apiRes.project) {
      const synced = this.getProjects().map(p => (p.id === projectId ? apiRes.project! : p));
      this.saveProjects(synced);
      return { ok: true, project: apiRes.project };
    }

    return { ok: true, project: updatedItem };
  },

  async deleteProject(projectId: string): Promise<{ ok: boolean; error?: string }> {
    const current = this.getProjects();
    const target = current.find(p => p.id === projectId);
    if (!target) {
      return { ok: false, error: 'Projeto / operação não encontrado.' };
    }

    if (target.active) {
      const activeCount = current.filter(p => p.active).length;
      if (activeCount <= 1) {
        return {
          ok: false,
          error: 'Pelo menos 1 projeto / operação deve permanecer ativo no sistema.',
        };
      }
    }

    const linkedRequestsCount = this.getAllRequests().filter(r => r.project === target.name).length;
    if (linkedRequestsCount > 0) {
      return {
        ok: false,
        error: `Este projeto possui ${linkedRequestsCount} solicitação(ões) vinculada(s). Use a opção "Desativar" para ocultá-lo de novas solicitações sem perder o histórico.`,
      };
    }

    pendingDeletedProjectIds.add(projectId);
    const nextList = current.filter(p => p.id !== projectId);
    this.saveProjects(nextList);

    try {
      const apiRes = await api.deleteProject(projectId);
      if (apiRes.error) {
        this.saveProjects(current);
        return { ok: false, error: apiRes.error };
      }
      return { ok: true };
    } finally {
      pendingDeletedProjectIds.delete(projectId);
    }
  },

  getUsers(): User[] {
    const wasCleared = (() => {
      try {
        return localStorage.getItem(USERS_CLEARED_KEY) === '1';
      } catch {
        return false;
      }
    })();

    try {
      const stored = localStorage.getItem(USERS_STORAGE_KEY);
      if (stored) {
        const users: User[] = JSON.parse(stored);
        
        // Em ambiente local, se só houver o usuário master ou lista vazia e não tiver sido limpo manualmente, preenche com usuários de demonstração
        if (isLocalEnvironment() && users.length <= 1 && !wasCleared) {
          const demoUsers = DEMO_USERS.map(u => ({
            ...u,
            password: u.password || '123456',
            allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role, u.sector)
          }));
          localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(demoUsers));
          return demoUsers;
        }

        // Ensure master dev user is always present
        let needsSave = false;
        if (!users.some(u => u && (u.role === 'master' || u.id === 'user-master-dev'))) {
          users.unshift(MASTER_USER);
          needsSave = true;
        }

        // Ensure all users have robust allowedProjects and never expose stored plaintext passwords in localStorage
        users.forEach(u => {
          if (!u) return;
          if ('password' in u && u.password !== undefined) {
            delete u.password;
            needsSave = true;
          }
          const normalized = normalizeAllowedProjects(u.allowedProjects, u.role, u.sector);
          if (JSON.stringify(normalized) !== JSON.stringify(u.allowedProjects)) {
            u.allowedProjects = normalized;
            needsSave = true;
          }
        });

        if (needsSave) {
          localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
        }
        return users;
      }
    } catch (e) {
      console.error('Failed to load users from localStorage', e);
    }
    const sourceUsers = isLocalEnvironment() && !wasCleared ? DEMO_USERS : INITIAL_USERS;
    const defaultUsers = sourceUsers.map(u => {
      const { password: _omitted, ...safeUser } = u;
      return {
        ...safeUser,
        allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role, u.sector),
      };
    });
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(defaultUsers));
    } catch {}
    return defaultUsers;
  },

  saveUsers(users: User[]) {
    try {
      const normalizedUsers = (users || []).filter(Boolean).map(u => {
        const { password: _omitted, ...safeUser } = u;
        return {
          ...safeUser,
          allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role, u.sector),
        };
      });
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(normalizedUsers));
      window.dispatchEvent(new Event('storage-users-updated'));
    } catch (e) {
      console.error('Failed to save users', e);
    }
  },

  getCurrentUser(): User | null {
    try {
      // Remove qualquer resquício antigo de localStorage para garantir sessão exclusiva por aba
      if (localStorage.getItem(CURRENT_USER_KEY)) {
        localStorage.removeItem(CURRENT_USER_KEY);
      }
      const stored = sessionStorage.getItem(CURRENT_USER_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && 'password' in parsed) {
          delete parsed.password;
        }
        return parsed;
      }
    } catch (e) {
      console.error('Failed to load current user', e);
    }
    return null;
  },

  setCurrentUser(user: User | null) {
    try {
      // Nunca persistir sessão em localStorage (evita auto-login ao reabrir aba/navegador)
      localStorage.removeItem(CURRENT_USER_KEY);
      if (user) {
        const { password: _omitted, ...safeUser } = user;
        sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(safeUser));
      } else {
        sessionStorage.removeItem(CURRENT_USER_KEY);
      }
      window.dispatchEvent(new Event('storage-auth-updated'));
    } catch (e) {
      console.error('Failed to set current user', e);
    }
  },

  getAllRequests(): PurchaseRequest[] {
    try {
      const wasCleared = localStorage.getItem(REQUESTS_CLEARED_KEY) === '1';
      const stored = localStorage.getItem(REQUESTS_STORAGE_KEY);
      if (stored) {
        const requests: PurchaseRequest[] = JSON.parse(stored);
        
        // Em ambiente local, se a lista estiver vazia e não tiver sido limpa manualmente, carrega exemplos
        if (isLocalEnvironment() && requests.length === 0 && !wasCleared) {
          localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(DEMO_REQUESTS));
          return DEMO_REQUESTS;
        }

        // Se estiver em ambiente local e não tiver sido limpa manualmente, garante exemplo pendente de Manutenção
        if (isLocalEnvironment() && requests.length > 0 && !wasCleared) {
          const hasPendingManut = requests.some(r => r.sector === 'Manutenção' && r.managerApprovalStatus === 'pendente');
          if (!hasPendingManut && !requests.some(r => r.id === 'req-007-manut-pendente')) {
            const manutPendingDemo = DEMO_REQUESTS.find(r => r.id === 'req-007-manut-pendente');
            if (manutPendingDemo) {
              requests.unshift(manutPendingDemo);
              localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(requests));
            }
          }
        }

        let updated = false;
        const migrated = requests.map(r => {
          let next = r;
          const match = typeof r.code === 'string' ? r.code.match(/^SOL-\d{4}-(\d+)$/i) : null;
          if (match) {
            updated = true;
            next = {
              ...next,
              code: `S${match[1].padStart(5, '0')}`,
            };
          }
          if (next.approvals === null) {
            updated = true;
            const { approvals: _removed, ...rest } = next;
            next = rest as PurchaseRequest;
          }
          return next;
        });
        if (updated) {
          localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(migrated));
          return migrated;
        }
        
        return requests;
      }
    } catch (e) {
      console.error('Failed to load requests from localStorage', e);
    }
    const fallbackRequests = isLocalEnvironment() ? DEMO_REQUESTS : INITIAL_REQUESTS;
    localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(fallbackRequests));
    return fallbackRequests;
  },

  getRequestById(id: string): PurchaseRequest | undefined {
    return this.getAllRequests().find(r => r.id === id);
  },

  saveRequests(requests: PurchaseRequest[]) {
    try {
      localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(requests));
      window.dispatchEvent(new Event('storage-requests-updated'));
    } catch (e) {
      console.error('Failed to save requests', e);
    }
  },

  // ISOLATION: A sector cannot see requests from other sectors, but Compras, Master and Aprovadores see all
  getRequestsForUser(user: User): PurchaseRequest[] {
    const all = this.getAllRequests();
    if (user.role === 'compras' || user.sector === 'Compras' || user.role === 'master' || user.role === 'aprovador' || user.isApprover) {
      return all;
    }
    const allowedSectors = normalizeAllowedSectors(user.allowedSectors, user.sector);
    return all.filter(r => allowedSectors.includes(r.sector));
  },

  createRequest(
    data: Omit<PurchaseRequest, 'id' | 'code' | 'createdAt' | 'updatedAt' | 'managerApprovalStatus' | 'purchaseStatus'>,
    currentUser: User
  ): PurchaseRequest {
    const all = this.getAllRequests();
    
    // Extract highest sequence number from existing codes formatted as S\d+
    let nextNum = 1;
    const numbers = all
      .map(r => {
        const match = typeof r?.code === 'string' ? r.code.match(/^S(\d+)$/i) : null;
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter(n => !isNaN(n) && n > 0);

    if (numbers.length > 0) {
      nextNum = Math.max(...numbers) + 1;
    }
    const code = `S${String(nextNum).padStart(5, '0')}`;
    
    // Envio direto para Compras: gestores, aprovadores (Fernando, Eduardo, Luiz) e Departamento de TI (pula apenas a aprovação do gestor do setor).
    // Colaboradores dos demais setores passam obrigatoriamente pela aprovação do gestor antes de ir para Compras.
    const isDirect = canSendDirectToPurchasing(currentUser, data.sector);
    const isApproverUser = currentUser.role === 'aprovador' || Boolean(currentUser.isApprover);
    const directLabel = currentUser.role === 'gestor'
      ? 'Próprio Gestor'
      : isApproverUser
        ? 'Aprovador - envio direto'
        : 'Setor TI - envio direto';
    const directNotes = currentUser.role === 'gestor'
      ? 'Solicitação aprovada diretamente pelo gestor da área.'
      : isApproverUser
        ? 'Solicitação enviada diretamente a Compras por aprovador.'
        : 'Solicitação do setor de TI enviada diretamente a Compras.';

    const resolvedProject = isDedicatedOperationSector(data.sector) ? data.sector : data.project;

    const newRequest: PurchaseRequest = {
      ...data,
      project: resolvedProject,
      id: `req-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      code,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      managerApprovalStatus: isDirect ? 'aprovado' : 'pendente',
      managerApprovedAt: isDirect ? new Date().toISOString() : undefined,
      managerApprovedBy: isDirect ? `${currentUser.name} (${directLabel})` : undefined,
      managerNotes: isDirect ? directNotes : undefined,
      purchaseStatus: isDirect ? 'recebido_em_compras' : 'aguardando_aprovacao_gestor',
    };

    const updated = [newRequest, ...all];
    this.saveRequests(updated);
    pendingCreatingRequestIds.add(newRequest.id);
    trackMutation(
      api
        .createRequestWithStatus(newRequest)
        .then(res => {
          if (res.ok && res.data) {
            const latest = this.getAllRequests();
            const idx = latest.findIndex(r => r.id === newRequest.id);
            if (idx !== -1) {
              latest[idx] = res.data;
              this.saveRequests(latest);
            }
          }
        })
        .finally(() => {
          pendingCreatingRequestIds.delete(newRequest.id);
        })
    );
    return newRequest;
  },

  async createRequestAsync(
    data: Omit<PurchaseRequest, 'id' | 'code' | 'createdAt' | 'updatedAt' | 'managerApprovalStatus' | 'purchaseStatus'>,
    currentUser: User
  ): Promise<{ ok: boolean; request?: PurchaseRequest; error?: string }> {
    const all = this.getAllRequests();
    let nextNum = 1;
    const numbers = all
      .map(r => {
        const match = typeof r?.code === 'string' ? r.code.match(/^S(\d+)$/i) : null;
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter(n => !isNaN(n) && n > 0);
    if (numbers.length > 0) {
      nextNum = Math.max(...numbers) + 1;
    }
    const provisionalCode = `S${String(nextNum).padStart(5, '0')}`;

    const isDirect = canSendDirectToPurchasing(currentUser, data.sector);
    const isApproverUser = currentUser.role === 'aprovador' || Boolean(currentUser.isApprover);
    const directLabel = currentUser.role === 'gestor'
      ? 'Próprio Gestor'
      : isApproverUser
        ? 'Aprovador - envio direto'
        : 'Setor TI - envio direto';
    const directNotes = currentUser.role === 'gestor'
      ? 'Solicitação aprovada diretamente pelo gestor da área.'
      : isApproverUser
        ? 'Solicitação enviada diretamente a Compras por aprovador.'
        : 'Solicitação do setor de TI enviada diretamente a Compras.';

    const now = new Date().toISOString();
    const resolvedProject = isDedicatedOperationSector(data.sector) ? data.sector : data.project;
    const provisionalRequest: PurchaseRequest = {
      ...data,
      project: resolvedProject,
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: provisionalCode,
      createdAt: now,
      updatedAt: now,
      managerApprovalStatus: isDirect ? 'aprovado' : 'pendente',
      managerApprovedAt: isDirect ? now : undefined,
      managerApprovedBy: isDirect ? `${currentUser.name} (${directLabel})` : undefined,
      managerNotes: isDirect ? directNotes : undefined,
      purchaseStatus: isDirect ? 'recebido_em_compras' : 'aguardando_aprovacao_gestor',
    };

    pendingCreatingRequestIds.add(provisionalRequest.id);
    try {
      const apiRes = await trackMutation(api.createRequestWithStatus(provisionalRequest));
      if (apiRes.ok && apiRes.data) {
        const latest = this.getAllRequests().filter(r => r.id !== apiRes.data!.id);
        this.saveRequests([apiRes.data, ...latest]);
        return { ok: true, request: apiRes.data };
      }

      if (apiRes.networkError && isLocalEnvironment()) {
        const latest = this.getAllRequests();
        this.saveRequests([provisionalRequest, ...latest]);
        return { ok: true, request: provisionalRequest };
      }

      return {
        ok: false,
        error: apiRes.error || 'Não foi possível salvar a solicitação no servidor. Tente novamente.',
      };
    } finally {
      pendingCreatingRequestIds.delete(provisionalRequest.id);
    }
  },

  approveRequestByManager(requestId: string, manager: User, notes?: string): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const isAuthorizedRole =
      manager.role === 'master' ||
      manager.role === 'gestor' ||
      manager.role === 'aprovador' ||
      Boolean(manager.isApprover);
    if (!isAuthorizedRole) return false;
    const managerSectors = normalizeAllowedSectors(manager.allowedSectors, manager.sector);
    if (manager.role !== 'master' && !managerSectors.includes(all[index].sector)) {
      return false;
    }
    if (all[index].managerApprovalStatus !== 'pendente') {
      return false;
    }

    all[index] = {
      ...all[index],
      managerApprovalStatus: 'aprovado',
      managerApprovedAt: new Date().toISOString(),
      managerApprovedBy: manager.role === 'master' 
        ? `${manager.name} (Acesso Master)` 
        : manager.role === 'aprovador'
          ? `${manager.name} (Diretor e Gestor de ${all[index].sector})`
          : `${manager.name} (Gestor de ${all[index].sector})`,
      managerNotes: notes || 'Solicitação aprovada para cotação e compra.',
      purchaseStatus: 'recebido_em_compras',
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    trackMutation(api.updateRequest(all[index]).catch(() => null));
    return true;
  },

  rejectRequestByManager(requestId: string, manager: User, notes: string): boolean {
    if (!notes || !notes.trim()) {
      return false; // Motivo da reprovação é estritamente obrigatório
    }

    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const isAuthorizedRole =
      manager.role === 'master' ||
      manager.role === 'gestor' ||
      manager.role === 'aprovador' ||
      Boolean(manager.isApprover);
    if (!isAuthorizedRole) return false;
    const managerSectors = normalizeAllowedSectors(manager.allowedSectors, manager.sector);
    if (manager.role !== 'master' && !managerSectors.includes(all[index].sector)) {
      return false;
    }
    if (all[index].managerApprovalStatus !== 'pendente') {
      return false;
    }

    all[index] = {
      ...all[index],
      managerApprovalStatus: 'reprovado',
      managerApprovedAt: new Date().toISOString(),
      managerApprovedBy: manager.role === 'master' 
        ? `${manager.name} (Acesso Master)` 
        : manager.role === 'aprovador'
          ? `${manager.name} (Diretor e Gestor de ${all[index].sector})`
          : `${manager.name} (Gestor de ${all[index].sector})`,
      managerNotes: notes.trim(),
      purchaseStatus: 'cancelado',
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    trackMutation(api.updateRequest(all[index]).catch(() => null));
    return true;
  },

  updatePurchasingDetails(
    requestId: string,
    buyer: User,
    data: {
      status: PurchaseOrderStatus;
      project?: ProjectType;
      purchaseOrderNumber?: string;
      supplier?: string;
      unitPrice?: number;
      totalPrice?: number;
      shippingCost?: number;
      paymentMethod?: string;
      paymentTerms?: string;
      deliveryDeadline?: string;
      purchaseDate?: string;
      expectedDeliveryDate?: string;
      purchasingNotes?: string;
      quotes?: ProductQuote[];
      items?: RequestItem[];
      invoices?: InvoiceAttachment[];
    }
  ): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const currentApprovals = all[index].approvals;
    let newApprovals = currentApprovals;
    let effectiveStatus = data.status;
    let effectivePoNumber = data.purchaseOrderNumber || all[index].purchaseOrderNumber;

    const shouldStartFreshApproval =
      data.status === 'em_aprovacao' &&
      (!currentApprovals ||
        currentApprovals.currentApprover === 'reprovado' ||
        currentApprovals.currentApprover === 'concluido' ||
        all[index].purchaseStatus !== 'em_aprovacao');

    if (shouldStartFreshApproval) {
      const now = new Date().toISOString();
      const absenceConfig = this.getApproverAbsenceConfig();
      const { approvals: candidateApprovals, chain } = buildFreshApprovalsObject(
        all[index].sector,
        `${buyer.name} (Compras)`,
        now,
        currentApprovals?.history
      );

      const { completed } = applyAutoSkipAndAdvance(candidateApprovals, 0, absenceConfig, now, undefined, chain);
      if (completed) {
        effectiveStatus = 'pedido_emitido';
        if (!effectivePoNumber) {
          effectivePoNumber = `OC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
        }
      } else if (candidateApprovals.currentApprover !== 'concluido' && candidateApprovals.currentApprover !== 'reprovado') {
        const curLabel = getApproverDisplayName(
          candidateApprovals.currentApprover,
          isCspApprovalSector(all[index].sector)
        );
        candidateApprovals.history = [
          ...(candidateApprovals.history || []),
          {
            step: candidateApprovals.currentApprover,
            action: 'pendente' as any,
            by: `${buyer.name} (Compras)`,
            at: now,
            notes: `Pedido de compra formalizado por Compras e enviado para ${curLabel}.`
          }
        ];
      }
      newApprovals = candidateApprovals;
    }

    all[index] = {
      ...all[index],
      purchaseStatus: effectiveStatus,
      project: data.project !== undefined ? data.project : all[index].project,
      purchaseOrderNumber: effectivePoNumber,
      supplier: data.supplier !== undefined ? data.supplier : all[index].supplier,
      unitPrice: data.unitPrice !== undefined ? data.unitPrice : all[index].unitPrice,
      totalPrice: data.totalPrice !== undefined ? data.totalPrice : all[index].totalPrice,
      shippingCost: data.shippingCost !== undefined ? data.shippingCost : all[index].shippingCost,
      paymentMethod: data.paymentMethod !== undefined ? data.paymentMethod : all[index].paymentMethod,
      paymentTerms: data.paymentTerms !== undefined ? data.paymentTerms : all[index].paymentTerms,
      deliveryDeadline: data.deliveryDeadline !== undefined ? data.deliveryDeadline : all[index].deliveryDeadline,
      purchaseDate: data.purchaseDate || all[index].purchaseDate,
      expectedDeliveryDate: data.expectedDeliveryDate || all[index].expectedDeliveryDate,
      purchasedBy: `${buyer.name} (Compras)`,
      purchasingNotes: data.purchasingNotes !== undefined ? data.purchasingNotes : all[index].purchasingNotes,
      quotes: data.quotes !== undefined ? data.quotes : all[index].quotes,
      items: data.items !== undefined ? data.items : all[index].items,
      invoices: data.invoices !== undefined ? data.invoices : all[index].invoices,
      approvals: newApprovals,
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    pendingUpdatingRequestIds.add(requestId);
    api.updateRequest(all[index])
      .catch(() => {})
      .finally(() => {
        pendingUpdatingRequestIds.delete(requestId);
      });
    return true;
  },

  async updatePurchasingDetailsAsync(
    requestId: string,
    buyer: User,
    data: {
      status: PurchaseOrderStatus;
      project?: ProjectType;
      purchaseOrderNumber?: string;
      supplier?: string;
      unitPrice?: number;
      totalPrice?: number;
      shippingCost?: number;
      paymentMethod?: string;
      paymentTerms?: string;
      deliveryDeadline?: string;
      purchaseDate?: string;
      expectedDeliveryDate?: string;
      purchasingNotes?: string;
      quotes?: ProductQuote[];
      items?: RequestItem[];
      invoices?: InvoiceAttachment[];
    }
  ): Promise<{ ok: boolean; error?: string }> {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return { ok: false, error: 'Solicitação não encontrada.' };

    const currentApprovals = all[index].approvals;
    let newApprovals = currentApprovals;
    let effectiveStatus = data.status;
    let effectivePoNumber = data.purchaseOrderNumber || all[index].purchaseOrderNumber;

    const shouldStartFreshApproval =
      data.status === 'em_aprovacao' &&
      (!currentApprovals ||
        currentApprovals.currentApprover === 'reprovado' ||
        currentApprovals.currentApprover === 'concluido' ||
        all[index].purchaseStatus !== 'em_aprovacao');

    if (shouldStartFreshApproval) {
      const now = new Date().toISOString();
      const absenceConfig = this.getApproverAbsenceConfig();
      const { approvals: candidateApprovals, chain } = buildFreshApprovalsObject(
        all[index].sector,
        `${buyer.name} (Compras)`,
        now,
        currentApprovals?.history
      );

      const { completed } = applyAutoSkipAndAdvance(candidateApprovals, 0, absenceConfig, now, undefined, chain);
      if (completed) {
        effectiveStatus = 'pedido_emitido';
        if (!effectivePoNumber) {
          effectivePoNumber = `OC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
        }
      } else if (candidateApprovals.currentApprover !== 'concluido' && candidateApprovals.currentApprover !== 'reprovado') {
        const curLabel = getApproverDisplayName(
          candidateApprovals.currentApprover,
          isCspApprovalSector(all[index].sector)
        );
        candidateApprovals.history = [
          ...(candidateApprovals.history || []),
          {
            step: candidateApprovals.currentApprover,
            action: 'pendente' as any,
            by: `${buyer.name} (Compras)`,
            at: now,
            notes: `Pedido de compra formalizado por Compras e enviado para ${curLabel}.`
          }
        ];
      }
      newApprovals = candidateApprovals;
    }

    const updatedRecord: PurchaseRequest = {
      ...all[index],
      purchaseStatus: effectiveStatus,
      project: data.project !== undefined ? data.project : all[index].project,
      purchaseOrderNumber: effectivePoNumber,
      supplier: data.supplier !== undefined ? data.supplier : all[index].supplier,
      unitPrice: data.unitPrice !== undefined ? data.unitPrice : all[index].unitPrice,
      totalPrice: data.totalPrice !== undefined ? data.totalPrice : all[index].totalPrice,
      shippingCost: data.shippingCost !== undefined ? data.shippingCost : all[index].shippingCost,
      paymentMethod: data.paymentMethod !== undefined ? data.paymentMethod : all[index].paymentMethod,
      paymentTerms: data.paymentTerms !== undefined ? data.paymentTerms : all[index].paymentTerms,
      deliveryDeadline: data.deliveryDeadline !== undefined ? data.deliveryDeadline : all[index].deliveryDeadline,
      purchaseDate: data.purchaseDate || all[index].purchaseDate,
      expectedDeliveryDate: data.expectedDeliveryDate || all[index].expectedDeliveryDate,
      purchasedBy: `${buyer.name} (Compras)`,
      purchasingNotes: data.purchasingNotes !== undefined ? data.purchasingNotes : all[index].purchasingNotes,
      quotes: data.quotes !== undefined ? data.quotes : all[index].quotes,
      items: data.items !== undefined ? data.items : all[index].items,
      invoices: data.invoices !== undefined ? data.invoices : all[index].invoices,
      approvals: newApprovals,
      updatedAt: new Date().toISOString(),
    };

    all[index] = updatedRecord;
    this.saveRequests(all);

    pendingUpdatingRequestIds.add(requestId);
    try {
      const apiRes = await trackMutation(api.updateRequestWithStatus(updatedRecord));
      if (apiRes.ok && apiRes.data) {
        const latestAll = this.getAllRequests();
        const latestIdx = latestAll.findIndex(r => r.id === requestId);
        if (latestIdx !== -1) {
          latestAll[latestIdx] = apiRes.data;
          this.saveRequests(latestAll);
        }
        return { ok: true };
      }
      if (!apiRes.ok) {
        if (apiRes.networkError && isLocalEnvironment()) {
          return { ok: true };
        }
        return {
          ok: false,
          error: apiRes.error || 'Não foi possível confirmar o salvamento no servidor. Tente novamente.',
        };
      }
      return { ok: true };
    } finally {
      pendingUpdatingRequestIds.delete(requestId);
    }
  },

  registerDeliveryReceipt(
    requestId: string,
    requester: User,
    receiptType: 'parcial' | 'completo',
    notes?: string,
    receivedItemIds?: string[]
  ): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const req = all[index];
    if (!canRegisterDeliveryReceipt(req, requester)) {
      return false;
    }

    const now = new Date().toISOString();
    const trimmedNotes = notes !== undefined ? notes.trim() : '';

    const receivedSet = receivedItemIds ? new Set(receivedItemIds) : null;
    const updatedItems =
      req.items && req.items.length > 0
        ? req.items.map((it, idx) => {
            const key = it.id || `idx-${idx}`;
            if (receiptType === 'completo') {
              return {
                ...it,
                received: true,
                receivedAt: it.receivedAt || now,
              };
            }
            if (receivedSet) {
              const isReceived = receivedSet.has(key);
              return {
                ...it,
                received: isReceived,
                receivedAt: isReceived ? it.receivedAt || now : undefined,
              };
            }
            return it;
          })
        : req.items;

    all[index] = {
      ...req,
      items: updatedItems,
      purchaseStatus: receiptType === 'completo' ? 'entregue' : 'entrega_parcial',
      deliveryReceiptStatus: receiptType,
      deliveryReceiptNotes: trimmedNotes || req.deliveryReceiptNotes || undefined,
      deliveryReceivedAt: now,
      deliveryReceivedBy: requester.name,
      updatedAt: now,
    };

    this.saveRequests(all);
    pendingUpdatingRequestIds.add(requestId);
    trackMutation(
      api.updateRequest(all[index])
        .catch(() => null)
        .finally(() => {
          pendingUpdatingRequestIds.delete(requestId);
        })
    );
    return true;
  },

  addInvoicesToRequest(requestId: string, newInvoices: InvoiceAttachment[]): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const current = all[index].invoices || [];
    all[index] = {
      ...all[index],
      invoices: [...current, ...newInvoices],
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  removeInvoiceFromRequest(requestId: string, invoiceId: string): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const current = all[index].invoices || [];
    all[index] = {
      ...all[index],
      invoices: current.filter(inv => inv.id !== invoiceId),
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  selectWinningQuote(requestId: string, quoteId: string, user: User, itemId?: string): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const req = all[index];
    // Bloqueia troca de cotação após compra já realizada/entregue/cancelada
    if (
      req.purchaseStatus === 'compra_realizada' ||
      req.purchaseStatus === 'em_transito' ||
      req.purchaseStatus === 'entrega_parcial' ||
      req.purchaseStatus === 'entregue' ||
      req.purchaseStatus === 'cancelado'
    ) {
      return false;
    }

    // Regra de alçada: após a aprovação do 1º aprovador ativo, a escolha do orçamento fica travada
    if (
      hasFirstActiveApproverDecided(req.approvals, req.sector) &&
      req.purchaseStatus !== 'reprovado_aprovadores' &&
      req.purchaseStatus !== 'em_cotacao'
    ) {
      return false;
    }
    let updatedQuotes = req.quotes ? [...req.quotes] : [];
    let updatedItems = req.items ? [...req.items] : undefined;

    let chosenQuote: ProductQuote | undefined;

    // Se temos itens com cotações
    if (updatedItems && updatedItems.length > 0 && updatedItems.some(it => it.quotes && it.quotes.length > 0)) {
      updatedItems = updatedItems.map(it => {
        if (itemId && it.id !== itemId) return it;
        if (!it.quotes) return it;
        const matching = it.quotes.find(q => q.id === quoteId);
        if (matching) {
          chosenQuote = matching;
          return {
            ...it,
            quotes: it.quotes.map(q => ({
              ...q,
              selected: q.id === quoteId
            }))
          };
        }
        return it;
      });

      if (!chosenQuote) {
        return false;
      }

      // Recalcular totais consolidados dos itens selecionados (sem duplicar textos iguais)
      const allSelectedQuotes = updatedItems.flatMap(it => it.quotes?.filter(q => q.selected) || []);
      const newTotalPrice =
        Math.round(allSelectedQuotes.reduce((acc, q) => acc + (q.totalPrice || 0), 0) * 100) / 100;
      const newShippingCost =
        Math.round(allSelectedQuotes.reduce((acc, q) => acc + (q.shippingCost || 0), 0) * 100) / 100;
      const uniqueJoin = (values: Array<string | undefined>, sep: string) =>
        Array.from(new Set(values.map(v => v?.trim()).filter((v): v is string => Boolean(v)))).join(sep);

      const newSupplier = uniqueJoin(allSelectedQuotes.map(q => q.supplier), ', ') || req.supplier;
      const newPaymentMethod = uniqueJoin(allSelectedQuotes.map(q => q.paymentMethod), ' | ') || req.paymentMethod;
      const newPaymentTerms = uniqueJoin(allSelectedQuotes.map(q => q.paymentTerms), ' | ') || req.paymentTerms;
      const newDeliveryDeadline = uniqueJoin(allSelectedQuotes.map(q => q.deliveryDeadline), ' | ') || req.deliveryDeadline;
      const newUnitPrice = allSelectedQuotes.length === 1 ? allSelectedQuotes[0].unitPrice : undefined;
      const syncedQuotes = updatedItems.flatMap(it => it.quotes || []);

      all[index] = {
        ...req,
        items: updatedItems,
        quotes: syncedQuotes,
        totalPrice: newTotalPrice > 0 ? newTotalPrice : req.totalPrice,
        unitPrice: newUnitPrice,
        shippingCost: newShippingCost,
        supplier: newSupplier,
        paymentMethod: newPaymentMethod,
        paymentTerms: newPaymentTerms,
        deliveryDeadline: newDeliveryDeadline,
        purchasingNotes: req.purchasingNotes
          ? `${req.purchasingNotes}\n[${new Date().toLocaleDateString('pt-BR')}]: Cotação de "${newSupplier}" selecionada por ${user.name}.`
          : `Cotação de "${newSupplier}" selecionada por ${user.name}.`,
        updatedAt: new Date().toISOString()
      };
    } else if (updatedQuotes && updatedQuotes.length > 0) {
      // Cotações a nível de requisição
      updatedQuotes = updatedQuotes.map(q => {
        const isMatch = q.id === quoteId;
        if (isMatch) chosenQuote = q;
        return {
          ...q,
          selected: isMatch
        };
      });

      if (chosenQuote) {
        all[index] = {
          ...req,
          quotes: updatedQuotes,
          totalPrice: chosenQuote.totalPrice,
          unitPrice: chosenQuote.unitPrice,
          shippingCost: chosenQuote.shippingCost || 0,
          supplier: chosenQuote.supplier || req.supplier,
          paymentMethod: chosenQuote.paymentMethod || req.paymentMethod,
          paymentTerms: chosenQuote.paymentTerms || req.paymentTerms,
          deliveryDeadline: chosenQuote.deliveryDeadline || req.deliveryDeadline,
          purchasingNotes: req.purchasingNotes
            ? `${req.purchasingNotes}\n[${new Date().toLocaleDateString('pt-BR')}]: Cotação de "${chosenQuote.supplier}" selecionada por ${user.name}.`
            : `Cotação de "${chosenQuote.supplier}" selecionada por ${user.name}.`,
          updatedAt: new Date().toISOString()
        };
      }
    }

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  sendToApprovers(requestId: string, purchasingUser: User): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const req = all[index];
    const now = new Date().toISOString();
    const absenceConfig = this.getApproverAbsenceConfig();
    const { approvals: nextApprovals, chain } = buildFreshApprovalsObject(
      req.sector,
      `${purchasingUser.name} (Compras)`,
      now,
      req.approvals?.history
    );

    const { completed } = applyAutoSkipAndAdvance(nextApprovals, 0, absenceConfig, now, undefined, chain);
    if (!completed && nextApprovals.currentApprover !== 'concluido' && nextApprovals.currentApprover !== 'reprovado') {
      const curLabel = getApproverDisplayName(
        nextApprovals.currentApprover,
        isCspApprovalSector(req.sector)
      );
      nextApprovals.history = [
        ...(nextApprovals.history || []),
        {
          step: nextApprovals.currentApprover,
          action: 'pendente' as any,
          by: `${purchasingUser.name} (Compras)`,
          at: now,
          notes: `Pedido de compra enviado para a alçada de aprovação (iniciando em ${curLabel}).`
        }
      ];
    }

    all[index] = {
      ...req,
      purchaseStatus: completed ? 'pedido_emitido' : 'em_aprovacao',
      purchaseOrderNumber: completed
        ? (req.purchaseOrderNumber || `OC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`)
        : req.purchaseOrderNumber,
      approvals: nextApprovals,
      updatedAt: now,
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  approveByApprover(requestId: string, approverName: ApproverName, user: User, notes?: string): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const req = all[index];
    if (!req.approvals || req.purchaseStatus !== 'em_aprovacao') return false;

    const chain = getApprovalChainForRequest(req);
    const approverIdx = chain.indexOf(approverName);
    if (approverIdx === -1) return false;

    const now = new Date().toISOString();
    const current = req.approvals.currentApprover;

    // Check if it is indeed this approver's turn (or user is Master)
    if (user.role !== 'master' && current !== approverName) {
      return false;
    }

    const ap: PurchaseApprovals = { ...req.approvals, chain };
    const history = ap.history ? [...ap.history] : [];
    const absenceConfig = this.getApproverAbsenceConfig();

    // Verifica etapas anteriores na esteira
    if (approverIdx > 0 && user.role !== 'master') {
      const prevStep = chain[approverIdx - 1];
      const prevState = getApproverStepState(ap, prevStep);
      const prevResolved = prevState?.status === 'aprovado' || prevState?.status === 'pulado';
      if (!prevResolved) {
        return false;
      }
    }

    const stepNumber = approverIdx + 1;
    const isFinalStep = approverIdx === chain.length - 1;
    const isCspOp = isCspApprovalSector(req.sector);
    const displayName = getApproverDisplayName(approverName, isCspOp);
    const stepKey = getApproverStepKey(approverName);

    ap[stepKey] = {
      status: 'aprovado',
      approvedAt: now,
      approvedBy: `${user.name} (${stepNumber}º Aprovador)`,
      notes:
        notes ||
        (isFinalStep
          ? `Aprovação final concedida pelo ${stepNumber}º Aprovador (${displayName}).`
          : `Aprovado pelo ${stepNumber}º Aprovador (${displayName}).`),
    };
    history.push({
      step: approverName,
      action: 'aprovado',
      by: user.name,
      at: now,
      notes:
        notes ||
        (isFinalStep
          ? 'Aprovação final concedida.'
          : `Aprovado pelo ${stepNumber}º Aprovador.`),
    });

    ap.history = history;
    const { completed } = applyAutoSkipAndAdvance(ap, approverIdx + 1, absenceConfig, now, undefined, chain);

    let nextPurchaseStatus = req.purchaseStatus;
    let nextPurchaseOrderNumber = req.purchaseOrderNumber;

    if (completed) {
      // Aprovação concluída (incluindo etapas puladas por ausência): avança automaticamente para Pedido de Compra Emitido (Compras)
      nextPurchaseStatus = 'pedido_emitido';
      if (!nextPurchaseOrderNumber) {
        nextPurchaseOrderNumber = `OC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      }
    }

    all[index] = {
      ...req,
      approvals: ap,
      purchaseStatus: nextPurchaseStatus,
      purchaseOrderNumber: nextPurchaseOrderNumber,
      updatedAt: now,
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  getApproverAbsenceConfig(): ApproverAbsenceConfig {
    const defaults = getDefaultApproverAbsenceConfig();
    try {
      const raw = localStorage.getItem(APPROVER_ABSENCE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          Fernando: { ...defaults.Fernando, ...(parsed?.Fernando || {}), absent: Boolean(parsed?.Fernando?.absent) },
          Sergio: { ...defaults.Sergio, ...(parsed?.Sergio || {}), absent: Boolean(parsed?.Sergio?.absent) },
          Eduardo: { ...defaults.Eduardo, ...(parsed?.Eduardo || {}), absent: Boolean(parsed?.Eduardo?.absent) },
          Luiz: { ...defaults.Luiz, ...(parsed?.Luiz || {}), absent: Boolean(parsed?.Luiz?.absent) },
        };
      }
    } catch (e) {
      console.error('Failed to load approver absence config', e);
    }
    return defaults;
  },

  saveApproverAbsenceConfig(config: ApproverAbsenceConfig, syncRemote: boolean = true) {
    try {
      localStorage.setItem(APPROVER_ABSENCE_KEY, JSON.stringify(config));
      window.dispatchEvent(new Event('storage-approver-settings-updated'));
      if (syncRemote) {
        api.saveApproverSettings(config).catch(() => {});
      }
    } catch (e) {
      console.error('Failed to save approver absence config', e);
    }
  },

  /**
   * Exclusivo DEV (Master): ativa ou desativa o modo ausência automático de um aprovador.
   * Ao ativar ausência, pedidos já parados na fila desse aprovador avançam automaticamente.
   */
  setApproverAbsence(
    approverName: ApproverName,
    absent: boolean,
    devUser: User,
    reason?: string
  ): { ok: boolean; error?: string; advancedCount: number } {
    if (devUser.role !== 'master') {
      return { ok: false, error: 'Apenas o Desenvolvedor Master pode alterar a ausência de aprovadores.', advancedCount: 0 };
    }

    const current = this.getApproverAbsenceConfig();
    const now = new Date().toISOString();

    const nextConfig: ApproverAbsenceConfig = {
      ...current,
      [approverName]: {
        absent,
        reason: absent ? (reason?.trim() || 'Ausência temporária') : undefined,
        updatedAt: now,
        updatedBy: devUser.name,
      },
    };

    const activeDefaultCount = APPROVAL_CHAIN.filter(name => !nextConfig[name].absent).length;
    const activeCspCount = CSP_APPROVAL_CHAIN.filter(name => !nextConfig[name].absent).length;
    if (activeDefaultCount === 0 || activeCspCount === 0) {
      return {
        ok: false,
        error: 'Pelo menos 1 aprovador deve permanecer ativo em cada esteira de aprovação.',
        advancedCount: 0,
      };
    }

    this.saveApproverAbsenceConfig(nextConfig, true);

    // Se marcou como ausente, avança automaticamente pedidos que já estavam parados na fila deste aprovador
    let advancedCount = 0;
    if (absent) {
      const all = this.getAllRequests();
      const updatedRequestsToSync: PurchaseRequest[] = [];

      for (let i = 0; i < all.length; i++) {
        const req = all[i];
        if (
          req.purchaseStatus === 'em_aprovacao' &&
          req.approvals &&
          req.approvals.currentApprover === approverName
        ) {
          const reqChain = getApprovalChainForRequest(req);
          const approverIdx = reqChain.indexOf(approverName);
          if (approverIdx === -1) continue;

          const ap: PurchaseApprovals = {
            ...req.approvals,
            chain: reqChain,
            history: req.approvals.history ? [...req.approvals.history] : [],
          };

          let { completed } = applyAutoSkipAndAdvance(
            ap,
            approverIdx,
            nextConfig,
            now,
            `${devUser.name} (Ausência DEV)`,
            reqChain
          );

          // Só conclui automaticamente se já houve pelo menos 1 aprovação real anterior;
          // caso contrário, reinicia a busca a partir do 1º da esteira para redirecionar a um aprovador ativo (evita deadlock)
          const hasAnyRealApproval = reqChain.some(
            stepName => getApproverStepState(ap, stepName)?.status === 'aprovado'
          );

          if (completed && !hasAnyRealApproval) {
            const restarted = applyAutoSkipAndAdvance(
              ap,
              0,
              nextConfig,
              now,
              `${devUser.name} (Ausência DEV - redirecionado)`,
              reqChain
            );
            completed = restarted.completed;
            if (completed) {
              continue;
            }
          }

          all[i] = {
            ...req,
            approvals: ap,
            purchaseStatus: completed ? 'pedido_emitido' : 'em_aprovacao',
            purchaseOrderNumber: completed
              ? (req.purchaseOrderNumber || `OC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`)
              : req.purchaseOrderNumber,
            updatedAt: now,
          };
          updatedRequestsToSync.push(all[i]);
          advancedCount++;
        }
      }

      if (advancedCount > 0) {
        this.saveRequests(all);
        updatedRequestsToSync.forEach(r => {
          api.updateRequest(r).catch(() => {});
        });
      }
    }

    return { ok: true, advancedCount };
  },

  rejectByApprover(requestId: string, approverName: ApproverName, user: User, notes: string): boolean {
    if (!notes || !notes.trim()) {
      return false;
    }

    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const req = all[index];
    if (!req.approvals || req.purchaseStatus !== 'em_aprovacao') return false;
    if (user.role !== 'master' && req.approvals.currentApprover !== approverName) {
      return false;
    }

    const chain = getApprovalChainForRequest(req);
    const approverIdx = chain.indexOf(approverName);
    const stepNumber = approverIdx >= 0 ? approverIdx + 1 : 1;

    const now = new Date().toISOString();
    const ap: PurchaseApprovals = { ...req.approvals, chain };
    const history = ap.history ? [...ap.history] : [];

    ap[getApproverStepKey(approverName)] = {
      status: 'reprovado',
      approvedAt: now,
      approvedBy: `${user.name} (${stepNumber}º Aprovador)`,
      notes: notes.trim(),
    };

    ap.currentApprover = 'reprovado';
    history.push({
      step: approverName,
      action: 'reprovado',
      by: user.name,
      at: now,
      notes: notes.trim(),
    });

    ap.history = history;
    all[index] = {
      ...req,
      approvals: ap,
      purchaseStatus: 'reprovado_aprovadores',
      updatedAt: now,
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  createUserByManager(manager: User, userData: { 
    name: string; 
    email: string; 
    position: string; 
    password?: string;
    allowedProjects?: ProjectType[];
  }): User {
    const allUsers = this.getUsers();
    const targetSector = manager?.sector || 'Produção';
    const newUser: User = {
      id: `user-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: userData.name,
      email: userData.email,
      role: 'colaborador',
      sector: targetSector, // Strictly within the manager's sector
      position: userData.position || 'Colaborador do Setor',
      password: userData.password?.trim() || '123456',
      allowedProjects: normalizeAllowedProjects(userData.allowedProjects, 'colaborador', targetSector),
      createdAt: new Date().toISOString(),
    };

    const updated = [...allUsers.filter(u => u.id !== newUser.id), newUser];
    this.saveUsers(updated);
    api.saveUser(newUser).catch(() => {});
    return newUser;
  },

  updateUserPassword(userId: string, newPassword: string): boolean {
    const cleanPass = newPassword.trim();
    if (cleanPass.length < 4) return false;

    const allUsers = this.getUsers();
    const index = allUsers.findIndex(u => u.id === userId);
    if (index === -1) return false;

    api.updateUserPassword(userId, cleanPass).catch(() => {});
    return true;
  },

  // MASTER DEVELOPER PRIVILEGED OPERATIONS
  createMasterUser(data: { 
    name: string; 
    email: string; 
    role: UserRole; 
    sector: SectorType; 
    allowedSectors?: SectorType[];
    position: string; 
    password?: string;
    allowedProjects?: ProjectType[];
    isApprover?: boolean;
    approverLevel?: ApproverName;
  }): User {
    const allUsers = this.getUsers();
    const isApprover = data.role === 'aprovador' ? true : Boolean(data.isApprover);
    const normalizedSectors = normalizeAllowedSectors(data.allowedSectors, data.sector);
    const newUser: User = {
      id: `user-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: data.name,
      email: data.email,
      role: data.role,
      sector: data.sector,
      allowedSectors: normalizedSectors,
      position: data.position || 'Colaborador',
      password: data.password?.trim() || '123456',
      allowedProjects: normalizeAllowedProjects(data.allowedProjects, data.role, data.sector, normalizedSectors),
      isApprover,
      approverLevel: isApprover && data.approverLevel ? data.approverLevel : undefined,
      createdAt: new Date().toISOString(),
    };

    const updated = [...allUsers.filter(u => u.id !== newUser.id), newUser];
    this.saveUsers(updated);
    api.saveUser(newUser).catch(() => {});
    return newUser;
  },

  updateUser(userId: string, data: Partial<User>): boolean {
    const allUsers = this.getUsers();
    const index = allUsers.findIndex(u => u.id === userId);
    if (index === -1) return false;

    const updatedData = { ...data };
    const nextRole = updatedData.role || allUsers[index].role;
    const nextSector = updatedData.sector || allUsers[index].sector;
    const nextAllowedSectors = normalizeAllowedSectors(
      updatedData.allowedSectors !== undefined ? updatedData.allowedSectors : allUsers[index].allowedSectors,
      nextSector
    );
    updatedData.allowedSectors = nextAllowedSectors;

    if (nextAllowedSectors.length === 1 && isDedicatedOperationSector(nextSector)) {
      updatedData.allowedProjects = [nextSector];
    } else if (updatedData.allowedProjects !== undefined) {
      updatedData.allowedProjects = normalizeAllowedProjects(
        updatedData.allowedProjects,
        nextRole,
        nextSector,
        nextAllowedSectors
      );
    }
    if (nextRole === 'aprovador') {
      updatedData.isApprover = true;
    } else if (updatedData.isApprover === false) {
      updatedData.approverLevel = undefined;
    }

    allUsers[index] = {
      ...allUsers[index],
      ...updatedData,
    };

    this.saveUsers(allUsers);

    // Keep currentUser synchronized if the edited user is currently logged in
    const current = this.getCurrentUser();
    if (current && current.id === userId) {
      this.setCurrentUser({ ...current, ...allUsers[index] });
    }

    api.updateUser(allUsers[index]).catch(() => {});
    return true;
  },

  async deleteUser(userId: string): Promise<boolean> {
    const allUsers = this.getUsers();
    const targetUser = allUsers.find(u => u.id === userId);
    const updated = allUsers.filter(u => u.id !== userId);
    if (updated.length === allUsers.length) return false;

    pendingDeletedUserIds.add(userId);
    try {
      localStorage.setItem(USERS_CLEARED_KEY, '1');
    } catch {}
    this.saveUsers(updated);

    try {
      await api.deleteUser(userId, targetUser?.email);
    } catch {
      // Mantém a exclusão local mesmo em modo offline
    } finally {
      pendingDeletedUserIds.delete(userId);
    }
    return true;
  },

  deleteRequest(requestId: string): boolean {
    const allRequests = this.getAllRequests();
    const updated = allRequests.filter(r => r.id !== requestId);
    if (updated.length === allRequests.length) return false;

    pendingDeletedRequestIds.add(requestId);
    try {
      localStorage.setItem(REQUESTS_CLEARED_KEY, '1');
    } catch {}
    this.saveRequests(updated);
    trackMutation(
      api
        .deleteRequest(requestId)
        .catch(() => false)
        .finally(() => {
          pendingDeletedRequestIds.delete(requestId);
        })
    );
    return true;
  },

  async clearRequestsBySector(sector: SectorType): Promise<number> {
    try {
      const allRequests = this.getAllRequests();
      const toDelete = allRequests.filter(r => r.sector === sector);
      if (toDelete.length === 0) return 0;

      const remaining = allRequests.filter(r => r.sector !== sector);
      try {
        localStorage.setItem(REQUESTS_CLEARED_KEY, '1');
      } catch {}
      this.saveRequests(remaining);
      await Promise.all(toDelete.map(r => api.deleteRequest(r.id).catch(() => false)));
      return toDelete.length;
    } catch (e) {
      console.error(`Falha ao limpar solicitações do setor ${sector}:`, e);
      return 0;
    }
  },

  async clearAllRequests(): Promise<boolean> {
    try {
      try {
        localStorage.setItem(REQUESTS_CLEARED_KEY, '1');
      } catch {}
      this.saveRequests([]);
      await api.clearAllRequests();
      return true;
    } catch (e) {
      console.error('Falha ao limpar todas as solicitações:', e);
      return false;
    }
  },

  updateRequest(requestId: string, data: Partial<PurchaseRequest>): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    all[index] = {
      ...all[index],
      ...data,
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  // Version Control & Governance
  getVersions(): AppVersionRelease[] {
    try {
      const stored = localStorage.getItem(VERSIONS_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.error('Failed to load versions from storage', e);
    }
    try {
      localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(INITIAL_VERSIONS));
    } catch {}
    return INITIAL_VERSIONS;
  },

  saveVersions(versions: AppVersionRelease[]) {
    try {
      localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(versions));
      window.dispatchEvent(new Event('storage-versions-updated'));
    } catch (e) {
      console.error('Failed to save versions', e);
    }
  },

  getReviewers(): VersionReviewer[] {
    return INITIAL_REVIEWERS;
  },

  approveVersionByReviewer(
    versionId: string, 
    reviewer: VersionReviewer, 
    notes?: string
  ): boolean {
    const versions = this.getVersions();
    const index = versions.findIndex(v => v.id === versionId);
    if (index === -1) return false;

    versions[index] = {
      ...versions[index],
      status: 'aprovado',
      approvedByReviewerId: reviewer.id,
      approvedByReviewerName: `${reviewer.name} (${reviewer.position})`,
      approvedAt: new Date().toISOString(),
      reviewerNotes: notes || 'Aprovado pelo comitê de revisão técnica e governança.',
    };

    this.saveVersions(versions);
    trackMutation(api.saveVersion(versions[index]).catch(() => null));
    return true;
  },

  publishVersion(versionId: string, publisherName: string = 'Desenvolvedor Master'): boolean {
    const versions = this.getVersions();
    const index = versions.findIndex(v => v.id === versionId);
    if (index === -1) return false;

    // Only approved versions can be published/divulgadas
    if (versions[index].status !== 'aprovado') {
      return false;
    }

    versions[index] = {
      ...versions[index],
      status: 'divulgado',
      publishedAt: new Date().toISOString(),
      publishedBy: publisherName,
    };

    this.saveVersions(versions);
    trackMutation(api.saveVersion(versions[index]).catch(() => null));
    return true;
  },

  createVersion(versionData: {
    version: string;
    title: string;
    description: string;
    changelog: string[];
    createdBy: string;
  }): AppVersionRelease {
    const versions = this.getVersions();
    const newVersion: AppVersionRelease = {
      id: `ver-${Date.now()}`,
      version: versionData.version,
      title: versionData.title,
      description: versionData.description,
      changelog: versionData.changelog,
      createdAt: new Date().toISOString(),
      createdBy: versionData.createdBy,
      status: 'em_revisao',
    };

    versions.unshift(newVersion);
    this.saveVersions(versions);
    trackMutation(api.saveVersion(newVersion).catch(() => null));
    return newVersion;
  },

  createPendingTestRequest(sector: SectorType = 'Manutenção'): PurchaseRequest {
    const all = this.getAllRequests();
    let nextNum = 1;
    const numbers = all
      .map(r => {
        const match = typeof r?.code === 'string' ? r.code.match(/^S(\d+)$/i) : null;
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter(n => !isNaN(n) && n > 0);

    if (numbers.length > 0) {
      nextNum = Math.max(...numbers) + 1;
    }
    const code = `S${String(nextNum).padStart(5, '0')}`;
    const now = new Date().toISOString();
    const ts = Date.now();
    const existingInSectorCount = all.filter(r => r.sector === sector).length;

    interface SampleItemDef {
      name: string;
      description: string;
      quantity: number;
      unit: string;
      linkUrl: string;
      baseUnitPrice: number;
      shippingCost: number;
      suppliers: [string, string, string];
    }

    interface SampleTemplate {
      title: string;
      desc: string;
      reason: string;
      requester: string;
      priority: 'baixa' | 'media' | 'alta' | 'urgente';
      project: ProjectType;
      items: SampleItemDef[];
    }

    const sampleCatalog: Record<string, SampleTemplate[]> = {
      'Produção': [
        {
          title: 'Lote de Sensores Fotoelétricos Industriais 24V',
          desc: 'Sensores reflexivos industriais para detecção de passagem de peças na esteira da linha 3.',
          reason: 'Substituição de sensores com desgaste e intermitência de sinal na esteira principal.',
          requester: 'João Pedro Neves',
          priority: 'alta',
          project: 'Cielo',
          items: [
            {
              name: 'Sensor Fotoelétrico 24V PNP Omron E3Z',
              description: 'Sensor óptico reflexivo industrial com alcance de 2 metros e cabo 2m',
              quantity: 6,
              unit: 'peças',
              linkUrl: 'https://www.mercadolivre.com.br/sensor-fotoeletrico-industrial-24v-pnp',
              baseUnitPrice: 285.0,
              shippingCost: 45.0,
              suppliers: ['Automação Industrial Paulista Ltda', 'Elétrica & Sensores Brasil', 'TechControl Distribuidora'],
            },
          ],
        },
        {
          title: 'Kit Ferramentas Pneumáticas e Mangueiras Espirais para Linha 1',
          desc: 'Parafusadeiras pneumáticas de precisão e mangueiras reforçadas de PU para bancada de montagem.',
          reason: 'Expansão dos postos de montagem e padronização de torque na linha 1.',
          requester: 'João Pedro Neves',
          priority: 'media',
          project: 'Claro',
          items: [
            {
              name: 'Parafusadeira Pneumática Industrial 1/4"',
              description: 'Torque ajustável com reversão rápida para montagem em série',
              quantity: 3,
              unit: 'unidades',
              linkUrl: 'https://www.lojadomecanico.com.br/parafusadeira-pneumatica-industrial',
              baseUnitPrice: 640.0,
              shippingCost: 60.0,
              suppliers: ['Loja do Mecânico Corporativo', 'Ferramentas Sul Industrial', 'PneumaTech Suprimentos'],
            },
            {
              name: 'Mangueira Espiral PU 8mm x 10m com Engate Rápido',
              description: 'Mangueira de poliuretano de alta pressão com conectores metálicos',
              quantity: 6,
              unit: 'unidades',
              linkUrl: 'https://www.lojadomecanico.com.br/mangueira-espiral-pu-engate-rapido',
              baseUnitPrice: 78.5,
              shippingCost: 25.0,
              suppliers: ['Loja do Mecânico Corporativo', 'Ferramentas Sul Industrial', 'PneumaTech Suprimentos'],
            },
          ],
        },
      ],
      'Financeiro': [
        {
          title: 'Licenças Anuais Software de Conciliação Bancária & BI Financeiro',
          desc: 'Pacote de licenças para automação de conciliação de extratos OFX e relatórios gerenciais de fluxo de caixa.',
          reason: 'Redução de retrabalho manual no fechamento contábil mensal e auditoria financeira.',
          requester: 'Larissa Mendes',
          priority: 'alta',
          project: 'Manutenção/Engenharia',
          items: [
            {
              name: 'Licença Anual Módulo Conciliação Bancária OFX',
              description: 'Assinatura corporativa anual com integração multi-bancos e suporte dedicado',
              quantity: 3,
              unit: 'licenças',
              linkUrl: 'https://www.totvs.com/sistemas-de-gestao/financeiro/',
              baseUnitPrice: 1450.0,
              shippingCost: 0,
              suppliers: ['FinTech Soluções Corporativas Ltda', 'ERP Cloud Brasil S.A.', 'Controller Soft Sistemas'],
            },
          ],
        },
        {
          title: 'Monitores Ultrawide 29" e Calculadoras Financeiras HP 12C Gold',
          desc: 'Equipamentos de apoio para análise de planilhas de tesouraria, contas a pagar e controladoria.',
          reason: 'Melhoria de produtividade nas rotinas de conciliação e apuração financeira.',
          requester: 'Larissa Mendes',
          priority: 'media',
          project: 'VIVO',
          items: [
            {
              name: 'Monitor LG UltraWide 29" IPS Full HD',
              description: 'Tela 21:9 com ajuste de inclinação e entrada HDMI/DisplayPort',
              quantity: 2,
              unit: 'unidades',
              linkUrl: 'https://www.kabum.com.br/produto/monitor-lg-ultrawide-29-ips',
              baseUnitPrice: 1290.0,
              shippingCost: 55.0,
              suppliers: ['KaBuM! Empresas', 'Dell & Periféricos Corporativos', 'Kalunga B2B'],
            },
            {
              name: 'Calculadora Financeira HP 12C Gold',
              description: 'Calculadora financeira oficial com estojo protetor',
              quantity: 3,
              unit: 'unidades',
              linkUrl: 'https://www.kalunga.com.br/prod/calculadora-financeira-hp-12c-gold',
              baseUnitPrice: 420.0,
              shippingCost: 20.0,
              suppliers: ['Kalunga B2B', 'KaBuM! Empresas', 'OfficeMax Suprimentos'],
            },
          ],
        },
      ],
      'Fiscal': [
        {
          title: 'Certificados Digitais e-CNPJ A1 + Token A3 para Emissão Fiscal',
          desc: 'Renovação anual de certificados digitais ICP-Brasil para emissão de NF-e, NFS-e e obrigações SPED.',
          reason: 'Vencimento próximo dos certificados atuais com risco de paralisação do faturamento.',
          requester: 'Mariana Duarte Ramos',
          priority: 'urgente',
          project: 'Manutenção/Engenharia',
          items: [
            {
              name: 'Certificado Digital e-CNPJ A1 (Validade 12 meses)',
              description: 'Emissão ICP-Brasil com validação por videoconferência e instalação assistida',
              quantity: 2,
              unit: 'certificados',
              linkUrl: 'https://serasa.certificadodigital.com.br/ecnpj/a1/',
              baseUnitPrice: 315.0,
              shippingCost: 0,
              suppliers: ['Serasa Experian Certificação', 'Certisign Autoridade Certificadora', 'Soluti Certificação Digital'],
            },
            {
              name: 'Token Criptográfico USB e-CPF A3',
              description: 'Dispositivo USB homologado ICP-Brasil para procurações na Receita Federal',
              quantity: 2,
              unit: 'unidades',
              linkUrl: 'https://www.certisign.com.br/certificado-digital/ecpf/a3',
              baseUnitPrice: 245.0,
              shippingCost: 28.0,
              suppliers: ['Certisign Autoridade Certificadora', 'Serasa Experian Certificação', 'Soluti Certificação Digital'],
            },
          ],
        },
      ],
      'RH': [
        {
          title: 'Kits de Onboarding e Crachás de Identificação Corporativa',
          desc: 'Mochilas personalizadas, garrafas térmicas e insumos para impressão de crachás de novos colaboradores.',
          reason: 'Integração da nova turma de técnicos e analistas prevista para este mês.',
          requester: 'Beatriz Lima',
          priority: 'media',
          project: 'TIM',
          items: [
            {
              name: 'Kit Boas-Vindas Corporativo (Mochila + Garrafa + Caderno)',
              description: 'Kit completo personalizado com gravação da marca corporativa',
              quantity: 20,
              unit: 'kits',
              linkUrl: 'https://www.kalunga.com.br/busca/kit-corporativo-onboarding',
              baseUnitPrice: 138.0,
              shippingCost: 75.0,
              suppliers: ['Premium Brindes Corporativos', 'BrindeTech Personalizados', 'Kalunga B2B'],
            },
            {
              name: 'Cartões PVC Branco CR80 + Cordão Personalizado',
              description: 'Pacote com 100 cartões PVC para impressora térmica de crachás',
              quantity: 2,
              unit: 'pacotes',
              linkUrl: 'https://www.mercadolivre.com.br/cartao-pvc-cr80-cracha-100-unidades',
              baseUnitPrice: 185.0,
              shippingCost: 30.0,
              suppliers: ['IDCard Soluções em Acesso', 'Premium Brindes Corporativos', 'Kalunga B2B'],
            },
          ],
        },
      ],
      'EHS': [
        {
          title: 'Lote de EPIs: Luvas Antiestáticas ESD, Óculos e Abafadores 3M',
          desc: 'Reposição de equipamentos de proteção individual com Certificado de Aprovação (CA) vigente.',
          reason: 'Cumprimento obrigatório da NR-06 e reposição do estoque de segurança das linhas operacionais.',
          requester: 'Camila Rocha',
          priority: 'alta',
          project: 'Alloha',
          items: [
            {
              name: 'Protetor Auditivo tipo Concha 3M Peltor 23dB',
              description: 'Abafador circum-auricular com haste acolchoada e CA válido',
              quantity: 25,
              unit: 'unidades',
              linkUrl: 'https://www.3m.com.br/3M/pt_BR/p/c/epi/protecao-auditiva/',
              baseUnitPrice: 64.0,
              shippingCost: 48.0,
              suppliers: ['EPI Seguro Industrial Ltda', 'Segurança Total Distribuidora', '3M Parceiro Autorizado'],
            },
            {
              name: 'Óculos de Proteção Incolor Antiembaçante',
              description: 'Lente em policarbonato com tratamento antirrisco e proteção UV',
              quantity: 40,
              unit: 'unidades',
              linkUrl: 'https://www.3m.com.br/3M/pt_BR/p/c/epi/protecao-ocular/',
              baseUnitPrice: 19.5,
              shippingCost: 22.0,
              suppliers: ['EPI Seguro Industrial Ltda', 'Segurança Total Distribuidora', 'ProtegeMax EPIs'],
            },
          ],
        },
      ],
      'Manutenção': [
        {
          title: 'Kit de Chaves Isoladas VDE 1000V e Multímetro Fluke 179 True-RMS',
          desc: 'Conjunto de chaves de fenda e phillips com isolamento 1000V conforme norma NR-10 e multímetro digital True-RMS com calibração RBC.',
          reason: 'Substituição das ferramentas elétricas manuais desgastadas e atendimento obrigatório às normas de segurança NR-10.',
          requester: 'Felipe Santana',
          priority: 'alta',
          project: 'Manutenção/Engenharia',
          items: [
            {
              name: 'Multímetro Digital Fluke 179 True-RMS',
              description: 'Multímetro com pontas de prova, termopar e certificado de calibração',
              quantity: 2,
              unit: 'unidades',
              linkUrl: 'https://www.fluke.com/pt-br/produto/teste-eletrico/multimetros-digitais/fluke-179',
              baseUnitPrice: 2450.0,
              shippingCost: 65.0,
              suppliers: ['Instrutemp Instrumentação Ltda', 'Fluke Distribuidora Oficial', 'Loja do Mecânico Corporativo'],
            },
            {
              name: 'Jogo de Chaves Isoladas VDE 1000V Gedore',
              description: 'Fenda e Phillips isoladas até 1000V conforme norma NR-10',
              quantity: 2,
              unit: 'jogos',
              linkUrl: 'https://www.lojadomecanico.com.br/jogo-chaves-isoladas-1000v-gedore',
              baseUnitPrice: 389.0,
              shippingCost: 30.0,
              suppliers: ['Loja do Mecânico Corporativo', 'Gedore Industrial Distribuidora', 'Ferramentas Brasil B2B'],
            },
          ],
        },
      ],
      'Engenharia': [
        {
          title: 'Estação de Retrabalho SMD Digital e Microscópio Trinocular',
          desc: 'Equipamentos de bancada de precisão para diagnóstico e retrabalho de placas eletrônicas de alta densidade.',
          reason: 'Aumento de capacidade técnica do laboratório de engenharia de testes.',
          requester: 'Patrícia Albuquerque',
          priority: 'alta',
          project: 'Manutenção/Engenharia',
          items: [
            {
              name: 'Estação de Solda e Retrabalho SMD Digital Hikari',
              description: 'Controle digital de temperatura e fluxo de ar com proteção ESD',
              quantity: 2,
              unit: 'unidades',
              linkUrl: 'https://www.usinainfo.com.br/estacao-de-solda-e-retrabalho',
              baseUnitPrice: 1390.0,
              shippingCost: 70.0,
              suppliers: ['Usinainfo Eletrônica Ltda', 'Farnell NewTech Brasil', 'LabEquip Engenharia'],
            },
            {
              name: 'Microscópio Estéreo Trinocular 7x-45x com Iluminador LED',
              description: 'Base articulada com suporte para câmera HDMI de inspeção',
              quantity: 1,
              unit: 'unidade',
              linkUrl: 'https://www.mercadolivre.com.br/microscopio-trinocular-bancada-eletronica',
              baseUnitPrice: 2680.0,
              shippingCost: 95.0,
              suppliers: ['LabEquip Engenharia', 'Usinainfo Eletrônica Ltda', 'OpticTech Instrumentos'],
            },
          ],
        },
      ],
      'TI': [
        {
          title: 'Cabos Patch Cord Cat6 2.5m e Switch Gigabit 24 Portas Gerenciável',
          desc: 'Pacote com 50 patch cords Cat6 certificados e switch rack 1U gerenciável para expansão da sala técnica.',
          reason: 'Reestruturação de cabeamento e aumento de pontos de rede para novas bancadas.',
          requester: 'Guilherme Santos',
          priority: 'alta',
          project: 'Cielo',
          items: [
            {
              name: 'Patch Cord Furukawa Cat6 2.5m Azul',
              description: 'Cabo de rede certificado 100% cobre com capa protetora',
              quantity: 50,
              unit: 'unidades',
              linkUrl: 'https://www.kabum.com.br/busca/patch-cord-furukawa-cat6-2-5m',
              baseUnitPrice: 24.9,
              shippingCost: 35.0,
              suppliers: ['TecnoSupply Distribuidora Ltda', 'KaBuM! Empresas', 'NetworkPro Infraestrutura'],
            },
            {
              name: 'Switch Gigabit 24 Portas PoE Gerenciável',
              description: 'Switch rack 19" 1U com suporte VLAN, QoS e 4 portas SFP',
              quantity: 1,
              unit: 'unidade',
              linkUrl: 'https://www.kabum.com.br/busca/switch-24-portas-gigabit-poe-gerenciavel',
              baseUnitPrice: 2690.0,
              shippingCost: 50.0,
              suppliers: ['TecnoSupply Distribuidora Ltda', 'NetworkPro Infraestrutura', 'Cisco & Redes Brasil'],
            },
          ],
        },
      ],
      'Administrativo': [
        {
          title: 'Caixas de Papel A4 Chamex e Toners Originais para Impressoras',
          desc: 'Reposição mensal de suprimentos de escritório e impressão para departamentos administrativos.',
          reason: 'Nível mínimo de estoque atingido no almoxarifado administrativo.',
          requester: 'Helena Matos',
          priority: 'media',
          project: 'Manutenção/Engenharia',
          items: [
            {
              name: 'Papel Sulfite A4 75g Chamex (Caixa com 10 resmas)',
              description: 'Papel alcalino branco 500 folhas por resma (5.000 folhas por caixa)',
              quantity: 10,
              unit: 'caixas',
              linkUrl: 'https://www.kalunga.com.br/prod/papel-sulfite-a4-75g-chamex-caixa-10-resmas',
              baseUnitPrice: 249.0,
              shippingCost: 60.0,
              suppliers: ['Kalunga B2B', 'Papelaria Central Corporativa', 'OfficeMax Suprimentos'],
            },
            {
              name: 'Cartucho de Toner Preto Alto Rendimento Original',
              description: 'Rendimento estimado de 8.000 páginas para multifuncional laser',
              quantity: 4,
              unit: 'unidades',
              linkUrl: 'https://www.kalunga.com.br/busca/toner-original-alto-rendimento',
              baseUnitPrice: 395.0,
              shippingCost: 25.0,
              suppliers: ['Kalunga B2B', 'PrintSupply Distribuidora', 'OfficeMax Suprimentos'],
            },
          ],
        },
      ],
      'Diretor': [
        {
          title: 'Kit Videoconferência 4K Logitech Rally Bar para Sala da Diretoria',
          desc: 'Barra de vídeo all-in-one 4K com microfones beamforming e áudio cristalino para reuniões executivas.',
          reason: 'Modernização da sala de reuniões da diretoria para chamadas com clientes globais.',
          requester: 'Assessoria da Diretoria',
          priority: 'alta',
          project: 'VIVO',
          items: [
            {
              name: 'Logitech Rally Bar 4K All-in-One Videoconferência',
              description: 'Câmera PTZ motorizada 4K com enquadramento inteligente e microfones integrados',
              quantity: 1,
              unit: 'conjunto',
              linkUrl: 'https://www.logitech.com/pt-br/products/video-conferencing/room-solutions/rallybar.html',
              baseUnitPrice: 18900.0,
              shippingCost: 120.0,
              suppliers: ['AV Solutions Corporativo Ltda', 'TecnoSupply Distribuidora Ltda', 'Dell & Colaboração B2B'],
            },
          ],
        },
      ],
    };

    const sectorTemplates = sampleCatalog[sector];
    const sample: SampleTemplate = sectorTemplates
      ? sectorTemplates[existingInSectorCount % sectorTemplates.length]
      : {
          title: `Solicitação Operacional de Materiais - ${sector}`,
          desc: `Itens de reposição e suprimentos necessários para a rotina operacional do setor de ${sector}.`,
          reason: `Necessidade operacional imediata reportada pela equipe de ${sector}.`,
          requester: `Colaborador de ${sector}`,
          priority: 'alta',
          project: 'Manutenção/Engenharia',
          items: [
            {
              name: `Kit de Suprimentos Operacionais (${sector})`,
              description: `Insumos técnicos padrão para suporte às atividades do setor de ${sector}`,
              quantity: 5,
              unit: 'unidades',
              linkUrl: 'https://www.kalunga.com.br/busca/suprimentos-corporativos',
              baseUnitPrice: 320.0,
              shippingCost: 40.0,
              suppliers: ['Suprimentos Industriais Paulista', 'Kalunga B2B', 'Distribuidora Nacional Ltda'],
            },
          ],
        };

    // Na etapa inicial (Aguardando Gestor), a solicitação nasce apenas com os itens e links de referência,
    // sem valores nem cotações (que só são preenchidos por Compras para os Aprovadores Finais).
    const builtItems: RequestItem[] = sample.items.map((def, idx) => ({
      id: `it-${sector.toLowerCase().replace(/[^a-z0-9]/g, '')}-${ts}-${idx + 1}`,
      name: def.name,
      description: def.description,
      quantity: def.quantity,
      unit: def.unit,
      linkUrl: def.linkUrl,
    }));

    const totalQty = builtItems.reduce((acc, it) => acc + it.quantity, 0);

    const newRequest: PurchaseRequest = {
      id: `req-test-${ts}-${Math.random().toString(36).substr(2, 4)}`,
      code,
      title: sample.title,
      description: sample.desc,
      reason: sample.reason,
      quantity: totalQty,
      unit: builtItems.length === 1 ? builtItems[0].unit : 'itens',
      priority: sample.priority,
      linkUrl: builtItems[0]?.linkUrl || '',
      project: isDedicatedOperationSector(sector) ? sector : sample.project,
      items: builtItems,
      requesterId: `user-colab-${sector.toLowerCase()}-test`,
      requesterName: sample.requester,
      sector,
      createdAt: now,
      updatedAt: now,
      managerApprovalStatus: 'pendente',
      purchaseStatus: 'aguardando_aprovacao_gestor',
    };

    const updated = [newRequest, ...all];
    this.saveRequests(updated);
    api.createRequest(newRequest).catch(() => {});
    return newRequest;
  },

  /**
   * Modo DEV: Simula 3 cotações com valores realistas em uma solicitação já aprovada pelo gestor
   * e encaminha diretamente para a esteira de Aprovadores Finais (1º Fernando -> 2º Eduardo -> 3º Luiz).
   */
  simulateQuotesAndSendToApprovers(
    requestId: string,
    buyerName: string = 'Central de Compras (Simulação DEV)',
    targetApprover: ApproverName = 'Fernando'
  ): PurchaseRequest | null {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return null;

    const req = all[index];
    const ts = Date.now();
    const now = new Date().toISOString();

    const priceHints: Array<{ match: RegExp; unit: number; ship: number; suppliers: [string, string, string] }> = [
      { match: /sensor/i, unit: 285, ship: 45, suppliers: ['Automação Industrial Paulista Ltda', 'Elétrica & Sensores Brasil', 'TechControl Distribuidora'] },
      { match: /parafusadeira/i, unit: 640, ship: 60, suppliers: ['Loja do Mecânico Corporativo', 'Ferramentas Sul Industrial', 'PneumaTech Suprimentos'] },
      { match: /mangueira/i, unit: 78.5, ship: 25, suppliers: ['Loja do Mecânico Corporativo', 'Ferramentas Sul Industrial', 'PneumaTech Suprimentos'] },
      { match: /concilia|licen/i, unit: 1450, ship: 0, suppliers: ['FinTech Soluções Corporativas Ltda', 'ERP Cloud Brasil S.A.', 'Controller Soft Sistemas'] },
      { match: /monitor/i, unit: 1290, ship: 55, suppliers: ['KaBuM! Empresas', 'Dell & Periféricos Corporativos', 'Kalunga B2B'] },
      { match: /calculadora|hp 12c/i, unit: 420, ship: 20, suppliers: ['Kalunga B2B', 'KaBuM! Empresas', 'OfficeMax Suprimentos'] },
      { match: /certificado|e-cnpj/i, unit: 315, ship: 0, suppliers: ['Serasa Experian Certificação', 'Certisign Autoridade Certificadora', 'Soluti Certificação Digital'] },
      { match: /token|e-cpf/i, unit: 245, ship: 28, suppliers: ['Certisign Autoridade Certificadora', 'Serasa Experian Certificação', 'Soluti Certificação Digital'] },
      { match: /onboarding|boas-vindas|mochila/i, unit: 138, ship: 75, suppliers: ['Premium Brindes Corporativos', 'BrindeTech Personalizados', 'Kalunga B2B'] },
      { match: /crach|pvc/i, unit: 185, ship: 30, suppliers: ['IDCard Soluções em Acesso', 'Premium Brindes Corporativos', 'Kalunga B2B'] },
      { match: /protetor|abafador/i, unit: 64, ship: 48, suppliers: ['EPI Seguro Industrial Ltda', 'Segurança Total Distribuidora', '3M Parceiro Autorizado'] },
      { match: /óculos|oculos/i, unit: 19.5, ship: 22, suppliers: ['EPI Seguro Industrial Ltda', 'Segurança Total Distribuidora', 'ProtegeMax EPIs'] },
      { match: /mult[ií]metro|fluke/i, unit: 2450, ship: 65, suppliers: ['Instrutemp Instrumentação Ltda', 'Fluke Distribuidora Oficial', 'Loja do Mecânico Corporativo'] },
      { match: /chave|gedore|vde/i, unit: 389, ship: 30, suppliers: ['Loja do Mecânico Corporativo', 'Gedore Industrial Distribuidora', 'Ferramentas Brasil B2B'] },
      { match: /esta[cç][aã]o|solda|smd/i, unit: 1390, ship: 70, suppliers: ['Usinainfo Eletrônica Ltda', 'Farnell NewTech Brasil', 'LabEquip Engenharia'] },
      { match: /microsc[oó]pio/i, unit: 2680, ship: 95, suppliers: ['LabEquip Engenharia', 'Usinainfo Eletrônica Ltda', 'OpticTech Instrumentos'] },
      { match: /patch cord|cabo/i, unit: 24.9, ship: 35, suppliers: ['TecnoSupply Distribuidora Ltda', 'KaBuM! Empresas', 'NetworkPro Infraestrutura'] },
      { match: /switch/i, unit: 2690, ship: 50, suppliers: ['TecnoSupply Distribuidora Ltda', 'NetworkPro Infraestrutura', 'Cisco & Redes Brasil'] },
      { match: /papel|sulfite|chamex/i, unit: 249, ship: 60, suppliers: ['Kalunga B2B', 'Papelaria Central Corporativa', 'OfficeMax Suprimentos'] },
      { match: /toner/i, unit: 395, ship: 25, suppliers: ['Kalunga B2B', 'PrintSupply Distribuidora', 'OfficeMax Suprimentos'] },
      { match: /videoconfer|rally|logitech/i, unit: 18900, ship: 120, suppliers: ['AV Solutions Corporativo Ltda', 'TecnoSupply Distribuidora Ltda', 'Dell & Colaboração B2B'] },
    ];

    const sourceItems: RequestItem[] =
      req.items && req.items.length > 0
        ? req.items
        : [
            {
              id: `it-legacy-${ts}-1`,
              name: req.title,
              description: req.description,
              quantity: req.quantity || 1,
              unit: req.unit || 'unidades',
              linkUrl: req.linkUrl || 'https://www.kalunga.com.br/busca/suprimentos-corporativos',
            },
          ];

    const quotedItems: RequestItem[] = sourceItems.map((it, idx) => {
      const hint = priceHints.find(h => h.match.test(it.name) || h.match.test(it.description));
      const baseUnit = hint ? hint.unit : 320 + idx * 95;
      const baseShip = hint ? hint.ship : 45;
      const suppliers: [string, string, string] = hint
        ? hint.suppliers
        : ['Suprimentos Industriais Paulista', 'Kalunga B2B', 'Distribuidora Nacional Ltda'];

      const qty = Math.max(1, Number(it.quantity) || 1);
      const unit1 = Number(baseUnit.toFixed(2));
      const ship1 = Number(baseShip.toFixed(2));
      const total1 = Number((unit1 * qty + ship1).toFixed(2));

      const unit2 = Number((baseUnit * 1.07).toFixed(2));
      const ship2 = Number((baseShip * 0.8).toFixed(2));
      const total2 = Number((unit2 * qty + ship2).toFixed(2));

      const unit3 = Number((baseUnit * 1.14).toFixed(2));
      const ship3 = 0;
      const total3 = Number((unit3 * qty + ship3).toFixed(2));

      const itemQuotes: ProductQuote[] = [
        {
          id: `q-${ts}-${idx + 1}-1`,
          itemId: it.id,
          supplier: suppliers[0],
          unitPrice: unit1,
          shippingCost: ship1,
          totalPrice: total1,
          paymentMethod: 'Boleto faturado',
          paymentTerms: 'Boleto 30 dias',
          deliveryDeadline: '5 dias úteis',
          notes: 'Melhor custo-benefício (cotação simulada DEV).',
          selected: true,
          createdAt: now,
        },
        {
          id: `q-${ts}-${idx + 1}-2`,
          itemId: it.id,
          supplier: suppliers[1],
          unitPrice: unit2,
          shippingCost: ship2,
          totalPrice: total2,
          paymentMethod: 'PIX',
          paymentTerms: 'À vista',
          deliveryDeadline: '3 dias úteis',
          notes: 'Entrega mais rápida com valor intermediário.',
          selected: false,
          createdAt: now,
        },
        {
          id: `q-${ts}-${idx + 1}-3`,
          itemId: it.id,
          supplier: suppliers[2],
          unitPrice: unit3,
          shippingCost: ship3,
          totalPrice: total3,
          paymentMethod: 'Cartão de crédito',
          paymentTerms: '3x sem juros',
          deliveryDeadline: '7 dias úteis',
          notes: 'Frete grátis, porém preço unitário mais alto.',
          selected: false,
          createdAt: now,
        },
      ];

      return {
        ...it,
        linkUrl: it.linkUrl || req.linkUrl || 'https://www.kalunga.com.br/busca/suprimentos-corporativos',
        quotes: itemQuotes,
      };
    });

    const totalQty = quotedItems.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
    const winningQuotes = quotedItems
      .map(it => it.quotes?.find(q => q.selected) || it.quotes?.[0])
      .filter((q): q is ProductQuote => Boolean(q));

    const totalShipping = Number(
      winningQuotes.reduce((acc, q) => acc + (q.shippingCost || 0), 0).toFixed(2)
    );
    const totalPrice = Number(
      winningQuotes.reduce((acc, q) => acc + (q.totalPrice || 0), 0).toFixed(2)
    );
    const primaryWinning = winningQuotes[0];
    const aggregatedUnitPrice =
      quotedItems.length === 1 && primaryWinning
        ? primaryWinning.unitPrice
        : totalQty > 0
          ? Number(((totalPrice - totalShipping) / totalQty).toFixed(2))
          : 0;

    const chain = [...getApprovalChainForSector(req.sector)];
    const effectiveTarget: ApproverName = chain.includes(targetApprover)
      ? targetApprover
      : chain[0];
    const targetIdx = chain.indexOf(effectiveTarget);
    const isCspOp = isCspApprovalSector(req.sector);

    const { approvals } = buildFreshApprovalsObject(req.sector, buyerName, now, []);
    approvals.currentApprover = effectiveTarget;

    for (let i = 0; i < chain.length; i++) {
      const stepName = chain[i];
      const stepKey = getApproverStepKey(stepName);
      const displayName = getApproverDisplayName(stepName, isCspOp);
      if (i < targetIdx) {
        approvals[stepKey] = {
          status: 'aprovado',
          approvedAt: now,
          approvedBy: `${displayName} (${i + 1}º Aprovador • Simulação DEV)`,
          notes: `Aprovado na ${i + 1}ª etapa para teste da alçada.`,
        };
        approvals.history?.push({
          step: stepName,
          action: 'aprovado',
          by: `${displayName} (Simulação DEV)`,
          at: now,
          notes: `Aprovado na ${i + 1}ª etapa para teste da alçada.`,
        });
      } else if (i === targetIdx) {
        approvals[stepKey] = { status: 'pendente' };
      } else {
        approvals[stepKey] = { status: 'bloqueado' };
      }
    }

    const updatedReq: PurchaseRequest = {
      ...req,
      managerApprovalStatus: 'aprovado',
      managerApprovedAt: req.managerApprovedAt || now,
      managerApprovedBy: req.managerApprovedBy || `Gestor de ${req.sector} (Simulação DEV)`,
      purchaseStatus: 'em_aprovacao',
      purchaseOrderNumber: req.purchaseOrderNumber || `OC-2026-${String(Math.floor(1000 + Math.random() * 9000))}`,
      items: quotedItems,
      linkUrl: req.linkUrl || quotedItems[0]?.linkUrl || '',
      supplier: primaryWinning?.supplier,
      unitPrice: aggregatedUnitPrice,
      shippingCost: totalShipping,
      totalPrice,
      paymentMethod: primaryWinning?.paymentMethod,
      paymentTerms: primaryWinning?.paymentTerms,
      deliveryDeadline: primaryWinning?.deliveryDeadline,
      quotes: quotedItems.length === 1 ? quotedItems[0].quotes : winningQuotes,
      purchasedBy: buyerName,
      purchasingNotes: 'Cotações e valores simulados pelo Modo DEV e enviados para a Alçada de Aprovadores.',
      approvals,
      updatedAt: now,
    };

    all[index] = updatedReq;
    this.saveRequests(all);
    api.updateRequest(updatedReq).catch(() => {});
    return updatedReq;
  },

  /**
   * Modo DEV: Cria uma solicitação completa já aprovada pelo gestor, com links de referência,
   * 3 cotações simuladas e valores calculados, posicionada diretamente na vez do aprovador final escolhido.
   */
  createApproverTestRequest(
    targetApprover: ApproverName = 'Fernando',
    sector?: SectorType
  ): PurchaseRequest {
    const all = this.getAllRequests();
    const isCspOnlyApprover = targetApprover === 'Sergio';
    const standardSectors = ALL_SECTORS.filter(s => !isCspApprovalSector(s));
    const chosenSector: SectorType =
      sector ||
      (isCspOnlyApprover
        ? CSP_APPROVAL_SECTORS[all.length % CSP_APPROVAL_SECTORS.length]
        : targetApprover === 'Fernando'
          ? standardSectors[all.length % standardSectors.length] || 'Financeiro'
          : ALL_SECTORS[all.length % ALL_SECTORS.length] || 'Financeiro');

    const baseReq = this.createPendingTestRequest(chosenSector);
    const quoted = this.simulateQuotesAndSendToApprovers(
      baseReq.id,
      'Central de Compras (Simulação DEV)',
      targetApprover
    );
    return quoted || baseReq;
  },

  resetData() {
    const isLocal = isLocalEnvironment();
    const targetUsers = (isLocal ? DEMO_USERS : INITIAL_USERS).map(u => ({
      ...u,
      password: u.password || '123456',
      allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role, u.sector)
    }));
    const targetRequests = isLocal ? DEMO_REQUESTS : INITIAL_REQUESTS;
    try {
      localStorage.removeItem(REQUESTS_CLEARED_KEY);
      localStorage.removeItem(USERS_CLEARED_KEY);
    } catch {}
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(targetUsers));
    localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(targetRequests));
    localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(INITIAL_VERSIONS));
    window.dispatchEvent(new Event('storage-users-updated'));
    window.dispatchEvent(new Event('storage-requests-updated'));
    window.dispatchEvent(new Event('storage-versions-updated'));
  },

  hasPendingMutations(): boolean {
    return (
      inFlightMutations.size > 0 ||
      pendingUpdatingRequestIds.size > 0 ||
      pendingCreatingRequestIds.size > 0 ||
      pendingDeletedRequestIds.size > 0
    );
  },

  async waitForPendingMutations(timeoutMs = 5000): Promise<void> {
    if (inFlightMutations.size === 0) return;
    const allPending = Promise.allSettled(Array.from(inFlightMutations));
    const timeout = new Promise<void>(resolve => setTimeout(resolve, timeoutMs));
    await Promise.race([allPending.then(() => undefined), timeout]);
  },

  async syncWithBackend(): Promise<boolean> {
    try {
      const [remoteRequests, remoteUsers, remoteVersions, remoteApproverSettings, remoteProjects] = await Promise.all([
        api.getRequests(),
        api.getUsers(),
        api.getVersions(),
        api.getApproverSettings(),
        api.getProjects(),
      ]);

      let hasChanges = false;
      if (remoteProjects && Array.isArray(remoteProjects) && remoteProjects.length > 0) {
        const filteredRemoteProjects = remoteProjects.filter(
          p => p && !pendingDeletedProjectIds.has(p.id)
        );
        const currentProjectsRaw = localStorage.getItem(PROJECTS_STORAGE_KEY);
        const nextProjectsRaw = JSON.stringify(filteredRemoteProjects);
        if (currentProjectsRaw !== nextProjectsRaw) {
          this.saveProjects(filteredRemoteProjects);
          hasChanges = true;
        }
      }
      if (remoteApproverSettings) {
        const currentSettingsRaw = localStorage.getItem(APPROVER_ABSENCE_KEY);
        const nextSettingsRaw = JSON.stringify(remoteApproverSettings);
        if (currentSettingsRaw !== nextSettingsRaw) {
          this.saveApproverAbsenceConfig(remoteApproverSettings, false);
          hasChanges = true;
        }
      }
      if (remoteRequests !== null && Array.isArray(remoteRequests)) {
        const currentLocal = this.getAllRequests();
        const filteredRemote = remoteRequests.filter(
          r => r && !pendingDeletedRequestIds.has(r.id)
        );
        const mergedRemote =
          pendingUpdatingRequestIds.size > 0
            ? filteredRemote.map(remoteReq => {
                if (pendingUpdatingRequestIds.has(remoteReq.id)) {
                  const localVersion = currentLocal.find(l => l.id === remoteReq.id);
                  return localVersion || remoteReq;
                }
                return remoteReq;
              })
            : filteredRemote;

        const remoteIds = new Set(mergedRemote.map(r => r.id));
        const pendingLocalCreates = currentLocal.filter(
          r => pendingCreatingRequestIds.has(r.id) && !remoteIds.has(r.id)
        );
        const mergedRequests =
          pendingLocalCreates.length > 0
            ? [...pendingLocalCreates, ...mergedRemote]
            : mergedRemote;
        const currentRaw = localStorage.getItem(REQUESTS_STORAGE_KEY);
        const nextRaw = JSON.stringify(mergedRequests);
        if (mergedRequests.length === 0) {
          try {
            localStorage.setItem(REQUESTS_CLEARED_KEY, '1');
          } catch {}
        }
        if (currentRaw !== nextRaw) {
          localStorage.setItem(REQUESTS_STORAGE_KEY, nextRaw);
          window.dispatchEvent(new Event('storage-requests-updated'));
          hasChanges = true;
        }
      }
      if (remoteUsers && Array.isArray(remoteUsers) && remoteUsers.length > 0) {
        const filteredRemoteUsers = remoteUsers.filter(u => u && !pendingDeletedUserIds.has(u.id));
        if (filteredRemoteUsers.length <= 1) {
          try {
            localStorage.setItem(USERS_CLEARED_KEY, '1');
          } catch {}
        }
        const normalizedRemote = filteredRemoteUsers.map(u => {
          const { password: _omitted, ...safeUser } = u;
          return {
            ...safeUser,
            allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role, u.sector),
          };
        });
        const currentUsersRaw = localStorage.getItem(USERS_STORAGE_KEY);
        const nextUsersRaw = JSON.stringify(normalizedRemote);
        if (currentUsersRaw !== nextUsersRaw) {
          this.saveUsers(normalizedRemote);
          hasChanges = true;
        }

        // Mantém a sessão local sincronizada com alterações de papel/setor/projetos vindas do banco
        const currentLogged = this.getCurrentUser();
        if (currentLogged) {
          const updatedSelf = normalizedRemote.find(u => u.id === currentLogged.id);
          if (!updatedSelf) {
            this.setCurrentUser(null);
            hasChanges = true;
          } else if (JSON.stringify(updatedSelf) !== JSON.stringify(currentLogged)) {
            this.setCurrentUser(updatedSelf);
            hasChanges = true;
          }
        }
      }
      if (remoteVersions && Array.isArray(remoteVersions) && remoteVersions.length > 0) {
        const currentVersionsRaw = localStorage.getItem(VERSIONS_STORAGE_KEY);
        const nextVersionsRaw = JSON.stringify(remoteVersions);
        if (currentVersionsRaw !== nextVersionsRaw) {
          try {
            localStorage.setItem(VERSIONS_STORAGE_KEY, nextVersionsRaw);
          } catch {}
          window.dispatchEvent(new Event('storage-versions-updated'));
          hasChanges = true;
        }
      }

      if (hasChanges) {
        console.log('[PostgreSQL Nexus] Sincronização inicial realizada com sucesso a partir da API.');
      }
      return hasChanges;
    } catch (e) {
      console.debug('[PostgreSQL Nexus] Operando com cache local enquanto o backend inicializa:', e);
      return false;
    }
  }
};
