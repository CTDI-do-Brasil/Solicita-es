import { User, UserRole, PurchaseRequest, SectorType, ProjectType, ALL_PROJECTS, PurchaseOrderStatus, AppVersionRelease, VersionReviewer, ApproverName, ProductQuote, RequestItem, InvoiceAttachment } from './types';
import { INITIAL_USERS, INITIAL_REQUESTS, MASTER_USER, DEMO_USERS, DEMO_REQUESTS } from './mockData';
import { api } from './services/api';
import { isLocalEnvironment } from './utils';

const USERS_STORAGE_KEY = 'compras_app_users_v2';
const REQUESTS_STORAGE_KEY = 'compras_app_requests_v3';
const CURRENT_USER_KEY = 'compras_app_current_user_v2';
const VERSIONS_STORAGE_KEY = 'compras_app_versions_v2';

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

export function normalizeAllowedProjects(raw: any, role?: string): ProjectType[] {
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
  return role === 'colaborador' ? ['Manutenção/Engenharia'] : [...ALL_PROJECTS];
}

/**
 * Regra de envio direto para Compras (sem aprovação do gestor do setor):
 * - Todos os usuários do setor TI
 * - Gestores de qualquer setor
 * - Aprovadores
 * A cadeia de aprovadores (Fernando → Eduardo → Luiz) após a cotação continua valendo normalmente.
 */
export function canSendDirectToPurchasing(user?: User | null): boolean {
  if (!user) return false;
  return user.sector === 'TI' || user.role === 'gestor' || user.role === 'aprovador';
}

export const storage = {
  getUsers(): User[] {
    try {
      const stored = localStorage.getItem(USERS_STORAGE_KEY);
      if (stored) {
        const users: User[] = JSON.parse(stored);
        
        // Em ambiente local, se só houver o usuário master ou lista vazia, preenche com usuários de demonstração
        if (isLocalEnvironment() && users.length <= 1) {
          const demoUsers = DEMO_USERS.map(u => ({
            ...u,
            password: u.password || '123456',
            allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role)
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

        // Ensure all users have a default password and robust allowedProjects
        users.forEach(u => {
          if (!u) return;
          if (!u.password) {
            u.password = '123456';
            needsSave = true;
          }
          const normalized = normalizeAllowedProjects(u.allowedProjects, u.role);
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
    const sourceUsers = isLocalEnvironment() ? DEMO_USERS : INITIAL_USERS;
    const defaultUsers = sourceUsers.map(u => ({ 
      ...u, 
      password: u.password || '123456',
      allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role)
    }));
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(defaultUsers));
    return defaultUsers;
  },

  saveUsers(users: User[]) {
    try {
      const normalizedUsers = (users || []).filter(Boolean).map(u => ({
        ...u,
        allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role),
      }));
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(normalizedUsers));
      window.dispatchEvent(new Event('storage-users-updated'));
    } catch (e) {
      console.error('Failed to save users', e);
    }
  },

  getCurrentUser(): User | null {
    try {
      const stored = localStorage.getItem(CURRENT_USER_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.error('Failed to load current user', e);
    }
    // Default to Lucas Barreto (TI Manager) for preview or null for login
    return null;
  },

  setCurrentUser(user: User | null) {
    try {
      if (user) {
        localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(CURRENT_USER_KEY);
      }
      window.dispatchEvent(new Event('storage-auth-updated'));
    } catch (e) {
      console.error('Failed to set current user', e);
    }
  },

  getAllRequests(): PurchaseRequest[] {
    try {
      const stored = localStorage.getItem(REQUESTS_STORAGE_KEY);
      if (stored) {
        const requests: PurchaseRequest[] = JSON.parse(stored);
        
        // Em ambiente local, se a lista estiver vazia, carrega as solicitações de exemplo completas do ciclo
        if (isLocalEnvironment() && requests.length === 0) {
          localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(DEMO_REQUESTS));
          return DEMO_REQUESTS;
        }

        // Se estiver em ambiente local e a solicitação de teste de aprovação de Manutenção não estiver presente, adiciona para facilitar testes do gestor no modo DEV
        if (isLocalEnvironment() && requests.length > 0) {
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
          const match = r.code.match(/^SOL-\d{4}-(\d+)$/i);
          if (match) {
            updated = true;
            return {
              ...r,
              code: `S${match[1].padStart(5, '0')}`,
            };
          }
          return r;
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
    if (user.role === 'compras' || user.sector === 'Compras' || user.role === 'master' || user.role === 'aprovador') {
      return all;
    }
    return all.filter(r => r.sector === user.sector);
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
        const match = r.code.match(/^S(\d+)$/i);
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter(n => !isNaN(n) && n > 0);

    if (numbers.length > 0) {
      nextNum = Math.max(...numbers) + 1;
    }
    const code = `S${String(nextNum).padStart(5, '0')}`;
    
    // If manager submits, is it automatically approved or requires one-click approval?
    // As per user prompt: "Tanto o gestor quanto os novos usuários que eles criarão poderá fazer solicitações de compra... O gestor inicialmente terá que aprovar essa solicitação."
    // If the manager creates it, we can auto-approve or keep it clear:
    // Envio direto para Compras: setor TI, gestores e aprovadores (pula apenas a aprovação do gestor do setor).
    // Colaboradores dos demais setores continuam precisando da aprovação do gestor.
    const isDirect = canSendDirectToPurchasing(currentUser);
    const directLabel = currentUser.role === 'gestor'
      ? 'Próprio Gestor'
      : currentUser.role === 'aprovador'
        ? 'Aprovador - envio direto'
        : 'Setor TI - envio direto';
    const directNotes = currentUser.role === 'gestor'
      ? 'Solicitação aprovada diretamente pelo gestor da área.'
      : currentUser.role === 'aprovador'
        ? 'Solicitação enviada diretamente a Compras por aprovador.'
        : 'Solicitação do setor de TI enviada diretamente a Compras.';

    const newRequest: PurchaseRequest = {
      ...data,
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
    api.createRequest(newRequest).catch(() => {});
    return newRequest;
  },

  approveRequestByManager(requestId: string, manager: User, notes?: string): boolean {
    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    // Verify manager is of same sector (or master/compras)
    if (manager.role !== 'master' && all[index].sector !== manager.sector && manager.role !== 'compras') {
      return false;
    }

    all[index] = {
      ...all[index],
      managerApprovalStatus: 'aprovado',
      managerApprovedAt: new Date().toISOString(),
      managerApprovedBy: manager.role === 'master' 
        ? `${manager.name} (Acesso Master)` 
        : manager.role === 'aprovador'
          ? `${manager.name} (Diretor e Gestor de ${manager.sector})`
          : `${manager.name} (Gestor de ${manager.sector})`,
      managerNotes: notes || 'Solicitação aprovada para cotação e compra.',
      purchaseStatus: 'recebido_em_compras',
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  rejectRequestByManager(requestId: string, manager: User, notes: string): boolean {
    if (!notes || !notes.trim()) {
      return false; // Motivo da reprovação é estritamente obrigatório
    }

    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    if (manager.role !== 'master' && all[index].sector !== manager.sector && manager.role !== 'compras') {
      return false;
    }

    all[index] = {
      ...all[index],
      managerApprovalStatus: 'reprovado',
      managerApprovedAt: new Date().toISOString(),
      managerApprovedBy: manager.role === 'master' 
        ? `${manager.name} (Acesso Master)` 
        : manager.role === 'aprovador'
          ? `${manager.name} (Diretor e Gestor de ${manager.sector})`
          : `${manager.name} (Gestor de ${manager.sector})`,
      managerNotes: notes.trim(),
      purchaseStatus: 'cancelado',
      updatedAt: new Date().toISOString(),
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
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

    if (data.status === 'em_aprovacao' && (!currentApprovals || currentApprovals.currentApprover === 'reprovado')) {
      const now = new Date().toISOString();
      newApprovals = {
        currentApprover: 'Fernando',
        sentToApproversAt: now,
        sentByPurchasingUser: `${buyer.name} (Compras)`,
        history: [
          ...(currentApprovals?.history || []),
          {
            step: 'Fernando',
            action: 'pendente' as any,
            by: `${buyer.name} (Compras)`,
            at: now,
            notes: 'Pedido de compra formalizado por Compras e enviado para a alçada de aprovação.'
          }
        ],
        fernando: { status: 'pendente' },
        eduardo: { status: 'bloqueado' },
        luiz: { status: 'bloqueado' },
      };
    }

    all[index] = {
      ...all[index],
      purchaseStatus: data.status,
      project: data.project !== undefined ? data.project : all[index].project,
      purchaseOrderNumber: data.purchaseOrderNumber || all[index].purchaseOrderNumber,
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
    api.updateRequest(all[index]).catch(() => {});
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

      // Recalcular totais consolidados dos itens selecionados
      const allSelectedQuotes = updatedItems.flatMap(it => it.quotes?.filter(q => q.selected) || []);
      const newTotalPrice = allSelectedQuotes.reduce((acc, q) => acc + (q.totalPrice || 0), 0);
      const newShippingCost = allSelectedQuotes.reduce((acc, q) => acc + (q.shippingCost || 0), 0);
      const newSupplier = allSelectedQuotes.map(q => q.supplier?.trim()).filter(Boolean).join(', ') || req.supplier;
      const newPaymentMethod = allSelectedQuotes.map(q => q.paymentMethod?.trim()).filter(Boolean).join(' | ') || req.paymentMethod;
      const newPaymentTerms = allSelectedQuotes.map(q => q.paymentTerms?.trim()).filter(Boolean).join(' | ') || req.paymentTerms;
      const newDeliveryDeadline = allSelectedQuotes.map(q => q.deliveryDeadline?.trim()).filter(Boolean).join(' | ') || req.deliveryDeadline;
      const newUnitPrice = allSelectedQuotes.length === 1 ? allSelectedQuotes[0].unitPrice : req.unitPrice;

      all[index] = {
        ...req,
        items: updatedItems,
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

    all[index] = {
      ...req,
      purchaseStatus: 'em_aprovacao',
      approvals: {
        currentApprover: 'Fernando',
        sentToApproversAt: now,
        sentByPurchasingUser: `${purchasingUser.name} (Compras)`,
        history: [
          ...(req.approvals?.history || []),
          {
            step: 'Fernando',
            action: 'pendente' as any,
            by: `${purchasingUser.name} (Compras)`,
            at: now,
            notes: 'Pedido de compra enviado para alçada sequencial: Fernando -> Eduardo -> Luiz'
          }
        ],
        fernando: { status: 'pendente' },
        eduardo: { status: 'bloqueado' },
        luiz: { status: 'bloqueado' },
      },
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
    if (!req.approvals) return false;

    const now = new Date().toISOString();
    const current = req.approvals.currentApprover;

    // Check if it is indeed this approver's turn (or user is Master)
    if (user.role !== 'master' && current !== approverName) {
      return false;
    }

    const ap = { ...req.approvals };
    const history = ap.history ? [...ap.history] : [];

    if (approverName === 'Fernando') {
      ap.fernando = {
        status: 'aprovado',
        approvedAt: now,
        approvedBy: `${user.name} (1º Aprovador)`,
        notes: notes || 'Aprovado pelo 1º Aprovador (Fernando).'
      };
      ap.currentApprover = 'Eduardo';
      ap.eduardo = { status: 'pendente' };
      history.push({
        step: 'Fernando',
        action: 'aprovado',
        by: user.name,
        at: now,
        notes: notes || 'Aprovado pelo 1º Aprovador.'
      });
    } else if (approverName === 'Eduardo') {
      if (ap.fernando?.status !== 'aprovado' && user.role !== 'master') {
        return false;
      }
      ap.eduardo = {
        status: 'aprovado',
        approvedAt: now,
        approvedBy: `${user.name} (2º Aprovador)`,
        notes: notes || 'Aprovado pelo 2º Aprovador (Eduardo).'
      };
      ap.currentApprover = 'Luiz';
      ap.luiz = { status: 'pendente' };
      history.push({
        step: 'Eduardo',
        action: 'aprovado',
        by: user.name,
        at: now,
        notes: notes || 'Aprovado pelo 2º Aprovador.'
      });
    } else if (approverName === 'Luiz') {
      if (ap.eduardo?.status !== 'aprovado' && user.role !== 'master') {
        return false;
      }
      ap.luiz = {
        status: 'aprovado',
        approvedAt: now,
        approvedBy: `${user.name} (3º Aprovador)`,
        notes: notes || 'Aprovação final concedida pelo 3º Aprovador (Luiz).'
      };
      ap.currentApprover = 'concluido';
      history.push({
        step: 'Luiz',
        action: 'aprovado',
        by: user.name,
        at: now,
        notes: notes || 'Aprovação final concedida.'
      });

      // Fully approved by all 3! Advance purchaseStatus to pedido_emitido
      all[index].purchaseStatus = 'pedido_emitido';
    }

    ap.history = history;
    all[index] = {
      ...req,
      approvals: ap,
      updatedAt: now,
    };

    this.saveRequests(all);
    api.updateRequest(all[index]).catch(() => {});
    return true;
  },

  rejectByApprover(requestId: string, approverName: ApproverName, user: User, notes: string): boolean {
    if (!notes || !notes.trim()) {
      return false;
    }

    const all = this.getAllRequests();
    const index = all.findIndex(r => r.id === requestId);
    if (index === -1) return false;

    const req = all[index];
    if (!req.approvals) return false;

    const now = new Date().toISOString();
    const ap = { ...req.approvals };
    const history = ap.history ? [...ap.history] : [];

    if (approverName === 'Fernando') {
      ap.fernando = {
        status: 'reprovado',
        approvedAt: now,
        approvedBy: `${user.name} (1º Aprovador)`,
        notes: notes.trim(),
      };
    } else if (approverName === 'Eduardo') {
      ap.eduardo = {
        status: 'reprovado',
        approvedAt: now,
        approvedBy: `${user.name} (2º Aprovador)`,
        notes: notes.trim(),
      };
    } else if (approverName === 'Luiz') {
      ap.luiz = {
        status: 'reprovado',
        approvedAt: now,
        approvedBy: `${user.name} (3º Aprovador)`,
        notes: notes.trim(),
      };
    }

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
    const newUser: User = {
      id: `user-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: userData.name,
      email: userData.email,
      role: 'colaborador',
      sector: manager?.sector || 'Produção', // Strictly within the manager's sector
      position: userData.position || 'Colaborador do Setor',
      password: userData.password?.trim() || '123456',
      allowedProjects: normalizeAllowedProjects(userData.allowedProjects, 'colaborador'),
      createdAt: new Date().toISOString(),
    };

    const updated = [...allUsers.filter(u => u.id !== newUser.id), newUser];
    this.saveUsers(updated);
    api.saveUser(newUser).catch(() => {});
    return newUser;
  },

  updateUserPassword(userId: string, newPassword: string): boolean {
    const allUsers = this.getUsers();
    const index = allUsers.findIndex(u => u.id === userId);
    if (index === -1) return false;

    allUsers[index] = {
      ...allUsers[index],
      password: newPassword,
    };

    this.saveUsers(allUsers);

    // If current logged-in user is this user, keep current user in sync
    const current = this.getCurrentUser();
    if (current && current.id === userId) {
      this.setCurrentUser({ ...current, password: newPassword });
    }

    api.updateUserPassword(userId, newPassword).catch(() => {
      api.saveUser(allUsers[index]).catch(() => {});
    });
    return true;
  },

  // MASTER DEVELOPER PRIVILEGED OPERATIONS
  createMasterUser(data: { 
    name: string; 
    email: string; 
    role: UserRole; 
    sector: SectorType; 
    position: string; 
    password?: string;
    allowedProjects?: ProjectType[];
  }): User {
    const allUsers = this.getUsers();
    const newUser: User = {
      id: `user-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name: data.name,
      email: data.email,
      role: data.role,
      sector: data.sector,
      position: data.position || 'Colaborador',
      password: data.password?.trim() || '123456',
      allowedProjects: normalizeAllowedProjects(data.allowedProjects, data.role),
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
    if (updatedData.allowedProjects !== undefined) {
      updatedData.allowedProjects = normalizeAllowedProjects(
        updatedData.allowedProjects,
        updatedData.role || allUsers[index].role
      );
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

    api.saveUser(allUsers[index]).catch(() => {});
    return true;
  },

  deleteUser(userId: string): boolean {
    const allUsers = this.getUsers();
    const updated = allUsers.filter(u => u.id !== userId);
    if (updated.length === allUsers.length) return false;

    this.saveUsers(updated);
    return true;
  },

  deleteRequest(requestId: string): boolean {
    const allRequests = this.getAllRequests();
    const updated = allRequests.filter(r => r.id !== requestId);
    if (updated.length === allRequests.length) return false;

    this.saveRequests(updated);
    api.deleteRequest(requestId).catch(() => {});
    return true;
  },

  async clearAllRequests(): Promise<boolean> {
    try {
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
    localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(INITIAL_VERSIONS));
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
    return newVersion;
  },

  createPendingTestRequest(sector: SectorType = 'Manutenção'): PurchaseRequest {
    const all = this.getAllRequests();
    let nextNum = 1;
    const numbers = all
      .map(r => {
        const match = r.code.match(/^S(\d+)$/i);
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter(n => !isNaN(n) && n > 0);

    if (numbers.length > 0) {
      nextNum = Math.max(...numbers) + 1;
    }
    const code = `S${String(nextNum).padStart(5, '0')}`;
    const now = new Date().toISOString();

    const sampleBySector: Record<string, { title: string; desc: string; reason: string; requester: string; items: RequestItem[] }> = {
      'Manutenção': {
        title: 'Kit de Chaves Isoladas VDE 1000V e Multímetro Fluke 179 True-RMS',
        desc: 'Conjunto de chaves de fenda e phillips com isolamento 1000V conforme norma NR-10 e multímetro digital True-RMS com calibração RBC para manutenção elétrica da subestação.',
        reason: 'Substituição das ferramentas elétricas manuais desgastadas e atendimento obrigatório às normas de segurança NR-10 nos quadros e painéis de força.',
        requester: 'Felipe Santana',
        items: [
          { id: `it-m-${Date.now()}-1`, name: 'Multímetro Digital Fluke 179 True-RMS', description: 'Multímetro com pontas de prova e termopar', quantity: 2, unit: 'unidades' },
          { id: `it-m-${Date.now()}-2`, name: 'Jogo de Chaves Isoladas VDE 1000V Gedore', description: 'Fenda e Phillips isoladas até 1000V conforme NR-10', quantity: 2, unit: 'jogos' }
        ]
      },
      'Produção': {
        title: 'Lote de Sensores Fotoelétricos Industriais 24V',
        desc: 'Sensores reflexivos industriais para detecção de passagem de peças na esteira da linha 3.',
        reason: 'Substituição de sensores com desgaste e intermitência de sinal na esteira principal.',
        requester: 'João Pedro Neves',
        items: [
          { id: `it-p-${Date.now()}-1`, name: 'Sensor Fotoelétrico 24V PNP', description: 'Sensor óptico com alcance de 2 metros', quantity: 6, unit: 'peças' }
        ]
      },
      'TI': {
        title: 'Cabos Patch Cord Cat6 2.5m e Conectores RJ45 Blindados',
        desc: 'Pacote com 50 patch cords azuis e 100 conectores para reorganização do rack da sala técnica.',
        reason: 'Reestruturação de cabeamento da sala técnica.',
        requester: 'Guilherme Santos',
        items: [
          { id: `it-t-${Date.now()}-1`, name: 'Patch Cord Cat6 2.5m', description: 'Cabo de rede conectorizado', quantity: 50, unit: 'unidades' }
        ]
      }
    };

    const sample = sampleBySector[sector] || {
      title: `Solicitação Operacional de Materiais - ${sector}`,
      desc: `Itens de reposição e ferramentas necessários para a rotina operacional do setor de ${sector}.`,
      reason: `Necessidade operacional imediata reportada pela equipe de ${sector}.`,
      requester: `Colaborador de ${sector}`,
      items: [
        { id: `it-gen-${Date.now()}-1`, name: `Material Operacional de ${sector}`, description: `Insumos padrão para o setor de ${sector}`, quantity: 5, unit: 'unidades' }
      ]
    };

    const newRequest: PurchaseRequest = {
      id: `req-test-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      code,
      title: sample.title,
      description: sample.desc,
      reason: sample.reason,
      quantity: sample.items.reduce((acc, it) => acc + it.quantity, 0),
      unit: 'itens',
      priority: 'alta',
      linkUrl: '',
      project: 'Manutenção/Engenharia',
      items: sample.items,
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

  resetData() {
    const isLocal = isLocalEnvironment();
    const targetUsers = (isLocal ? DEMO_USERS : INITIAL_USERS).map(u => ({
      ...u,
      password: u.password || '123456',
      allowedProjects: normalizeAllowedProjects(u.allowedProjects, u.role)
    }));
    const targetRequests = isLocal ? DEMO_REQUESTS : INITIAL_REQUESTS;
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(targetUsers));
    localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(targetRequests));
    localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(INITIAL_VERSIONS));
    window.dispatchEvent(new Event('storage-users-updated'));
    window.dispatchEvent(new Event('storage-requests-updated'));
    window.dispatchEvent(new Event('storage-versions-updated'));
  },

  async syncWithBackend(): Promise<boolean> {
    try {
      const [remoteRequests, remoteUsers, remoteVersions] = await Promise.all([
        api.getRequests(),
        api.getUsers(),
        api.getVersions(),
      ]);

      let hasChanges = false;
      if (remoteRequests && Array.isArray(remoteRequests) && remoteRequests.length > 0) {
        localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(remoteRequests));
        window.dispatchEvent(new Event('storage-requests-updated'));
        hasChanges = true;
      }
      if (remoteUsers && Array.isArray(remoteUsers) && remoteUsers.length > 0) {
        this.saveUsers(remoteUsers);
        hasChanges = true;
      }
      if (remoteVersions && Array.isArray(remoteVersions) && remoteVersions.length > 0) {
        localStorage.setItem(VERSIONS_STORAGE_KEY, JSON.stringify(remoteVersions));
        window.dispatchEvent(new Event('storage-versions-updated'));
        hasChanges = true;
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
