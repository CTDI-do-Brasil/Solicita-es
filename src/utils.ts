import { PurchaseOrderStatus, ManagerApprovalStatus, SectorType, ProjectType, ProjectColorKey, ProjectItem, User, PurchaseRequest, ApproverName, APPROVAL_CHAIN, CSP_APPROVAL_CHAIN, isCspApprovalSector, ALL_APPROVERS, getApprovalChainForSector, isValidApproverName, PurchaseApprovals, ApproverStepState } from './types';

export function formatCurrency(value?: number | null): string {
  if (value === undefined || value === null || typeof value !== 'number' || !Number.isFinite(value)) {
    return 'Não cotado';
  }
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

/**
 * Converte strings de data evitando o shift de -1 dia em UTC-3 para strings "YYYY-MM-DD" puras.
 */
export function parseLocalDateSafe(dateString?: string | null): Date | null {
  if (!dateString || typeof dateString !== 'string') return null;
  const trimmed = dateString.trim();
  if (!trimmed) return null;
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const d = new Date(year, month - 1, day, 12, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(dateString?: string): string {
  if (!dateString) return '-';
  try {
    const d = parseLocalDateSafe(dateString);
    if (!d) return dateString;
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString?: string): string {
  if (!dateString) return '-';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return dateString;
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return dateString;
  }
}

export function getPurchaseStatusInfo(status: PurchaseOrderStatus): {
  label: string;
  colorClass: string;
  bgClass: string;
  borderClass: string;
  step: number;
} {
  switch (status) {
    case 'aguardando_aprovacao_gestor':
      return {
        label: 'Aguardando Aprovação do Gerente',
        colorClass: 'text-amber-800',
        bgClass: 'bg-amber-50',
        borderClass: 'border-amber-200',
        step: 1,
      };
    case 'recebido_em_compras':
      return {
        label: 'Recebido em Compras',
        colorClass: 'text-blue-800',
        bgClass: 'bg-blue-50',
        borderClass: 'border-blue-200',
        step: 2,
      };
    case 'em_cotacao':
      return {
        label: 'Em Cotação com Fornecedores',
        colorClass: 'text-indigo-800',
        bgClass: 'bg-indigo-50',
        borderClass: 'border-indigo-200',
        step: 3,
      };
    case 'em_aprovacao':
      return {
        label: 'Em Aprovação da Diretoria',
        colorClass: 'text-purple-800',
        bgClass: 'bg-purple-50',
        borderClass: 'border-purple-200',
        step: 3,
      };
    case 'reprovado_aprovadores':
      return {
        label: 'Reprovado por Aprovador',
        colorClass: 'text-rose-800',
        bgClass: 'bg-rose-50',
        borderClass: 'border-rose-200',
        step: 0,
      };
    case 'pedido_emitido':
      return {
        label: 'Pedido de Compra Emitido',
        colorClass: 'text-cyan-800',
        bgClass: 'bg-cyan-50',
        borderClass: 'border-cyan-200',
        step: 4,
      };
    case 'compra_realizada':
      return {
        label: 'Compra Realizada',
        colorClass: 'text-emerald-800',
        bgClass: 'bg-emerald-50',
        borderClass: 'border-emerald-200',
        step: 5,
      };
    case 'em_transito':
      return {
        label: 'Em Trânsito / Entrega',
        colorClass: 'text-teal-800',
        bgClass: 'bg-teal-50',
        borderClass: 'border-teal-200',
        step: 5,
      };
    case 'entrega_parcial':
      return {
        label: 'Entrega Parcial',
        colorClass: 'text-amber-900',
        bgClass: 'bg-amber-100',
        borderClass: 'border-amber-300',
        step: 5,
      };
    case 'pedido_em_atraso':
      return {
        label: 'Pedido em Atraso',
        colorClass: 'text-rose-900',
        bgClass: 'bg-rose-100',
        borderClass: 'border-rose-300',
        step: 5,
      };
    case 'entregue':
      return {
        label: 'Recebido Completo',
        colorClass: 'text-green-800',
        bgClass: 'bg-green-100',
        borderClass: 'border-green-300',
        step: 6,
      };
    case 'cancelado':
      return {
        label: 'Cancelado / Recusado',
        colorClass: 'text-rose-800',
        bgClass: 'bg-rose-50',
        borderClass: 'border-rose-200',
        step: 0,
      };
    default:
      return {
        label: status,
        colorClass: 'text-slate-800',
        bgClass: 'bg-slate-100',
        borderClass: 'border-slate-200',
        step: 1,
      };
  }
}

export function getLatestRequestStatusInfo(req: PurchaseRequest): {
  label: string;
  badgeClass: string;
} {
  // 1. If cancelled
  if (req.purchaseStatus === 'cancelado') {
    return {
      label: 'Cancelado',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-200 font-semibold',
    };
  }

  // 2. Manager approval stage
  if (req.managerApprovalStatus === 'pendente') {
    return {
      label: 'Aguardando Aprovação do Gestor',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 font-semibold',
    };
  }
  if (req.managerApprovalStatus === 'reprovado') {
    return {
      label: 'Reprovado pelo Gestor',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-200 font-semibold',
    };
  }

  // 3. Reproved in approvers chain
  if (req.purchaseStatus === 'reprovado_aprovadores' || req.approvals?.currentApprover === 'reprovado') {
    return {
      label: 'Reprovado na Alçada',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-200 font-semibold',
    };
  }

  // 4. In executive approval pipeline
  if (req.purchaseStatus === 'em_aprovacao') {
    const cur = req.approvals?.currentApprover;
    if (isValidApproverName(cur)) {
      const displayCur = getApproverDisplayName(cur, isCspApprovalSector(req.sector));
      return {
        label: `Aguardando aprovação - ${displayCur}`,
        badgeClass: 'bg-purple-100 text-purple-900 border-purple-300 font-semibold',
      };
    }
    if (cur === 'concluido') {
      return {
        label: 'Aprovado na Alçada (Liberado)',
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 font-semibold',
      };
    }
    return {
      label: 'Aguardando aprovação',
      badgeClass: 'bg-purple-100 text-purple-900 border-purple-300 font-semibold',
    };
  }

  // 5. Subsequent purchasing fulfillment stages
  if (req.purchaseStatus === 'entregue') {
    return {
      label: 'Recebido Completo',
      badgeClass: 'bg-green-100 text-green-900 border-green-300 font-semibold',
    };
  }
  if (req.purchaseStatus === 'entrega_parcial') {
    return {
      label: 'Entrega Parcial',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-bold',
    };
  }
  if (req.purchaseStatus === 'pedido_em_atraso') {
    return {
      label: 'Pedido em Atraso',
      badgeClass: 'bg-rose-100 text-rose-900 border-rose-300 font-bold',
    };
  }
  if (req.purchaseStatus === 'em_transito') {
    return {
      label: 'Em Trânsito',
      badgeClass: 'bg-teal-50 text-teal-800 border-teal-200 font-semibold',
    };
  }
  if (req.purchaseStatus === 'compra_realizada') {
    return {
      label: 'Compra Realizada',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold',
    };
  }
  if (req.purchaseStatus === 'pedido_emitido') {
    return {
      label: 'Pedido de Compra Emitido',
      badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200 font-semibold',
    };
  }
  if (req.purchaseStatus === 'em_cotacao') {
    return {
      label: 'Em Cotação',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300 font-semibold',
    };
  }
  if (req.purchaseStatus === 'recebido_em_compras') {
    return {
      label: 'Aguardando Cotação',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300 font-semibold',
    };
  }

  const fallback = getPurchaseStatusInfo(req.purchaseStatus);
  return {
    label: fallback.label,
    badgeClass: `${fallback.bgClass} ${fallback.colorClass} ${fallback.borderClass} font-semibold`,
  };
}

export function getManagerApprovalInfo(status: ManagerApprovalStatus): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'aprovado':
      return {
        label: 'Aprovado',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'reprovado':
      return {
        label: 'Reprovado',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
      };
    case 'pendente':
    default:
      return {
        label: 'Pendente',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      };
  }
}

export function getSectorColor(sector: SectorType): {
  badge: string;
  tag: string;
  accent: string;
  dot: string;
  bg: string;
  text: string;
  border: string;
} {
  switch (sector) {
    case 'Produção':
      return {
        badge: 'bg-orange-100 text-orange-800 border-orange-200',
        tag: 'bg-orange-500',
        dot: 'bg-orange-500',
        bg: 'bg-orange-100',
        text: 'text-orange-800',
        border: 'border-orange-200',
        accent: '#f97316',
      };
    case 'Fiscal':
      return {
        badge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        tag: 'bg-indigo-500',
        dot: 'bg-indigo-500',
        bg: 'bg-indigo-100',
        text: 'text-indigo-800',
        border: 'border-indigo-200',
        accent: '#6366f1',
      };
    case 'Financeiro':
      return {
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        tag: 'bg-emerald-500',
        dot: 'bg-emerald-500',
        bg: 'bg-emerald-100',
        text: 'text-emerald-800',
        border: 'border-emerald-200',
        accent: '#10b981',
      };
    case 'RH':
      return {
        badge: 'bg-pink-100 text-pink-800 border-pink-200',
        tag: 'bg-pink-500',
        dot: 'bg-pink-500',
        bg: 'bg-pink-100',
        text: 'text-pink-800',
        border: 'border-pink-200',
        accent: '#ec4899',
      };
    case 'EHS':
      return {
        badge: 'bg-teal-100 text-teal-800 border-teal-200',
        tag: 'bg-teal-500',
        dot: 'bg-teal-500',
        bg: 'bg-teal-100',
        text: 'text-teal-800',
        border: 'border-teal-200',
        accent: '#14b8a6',
      };
    case 'Manutenção':
      return {
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        tag: 'bg-amber-500',
        dot: 'bg-amber-500',
        bg: 'bg-amber-100',
        text: 'text-amber-800',
        border: 'border-amber-200',
        accent: '#f59e0b',
      };
    case 'Engenharia':
      return {
        badge: 'bg-blue-100 text-blue-800 border-blue-200',
        tag: 'bg-blue-500',
        dot: 'bg-blue-500',
        bg: 'bg-blue-100',
        text: 'text-blue-800',
        border: 'border-blue-200',
        accent: '#3b82f6',
      };
    case 'TI':
      return {
        badge: 'bg-violet-100 text-violet-800 border-violet-200',
        tag: 'bg-violet-500',
        dot: 'bg-violet-500',
        bg: 'bg-violet-100',
        text: 'text-violet-800',
        border: 'border-violet-200',
        accent: '#8b5cf6',
      };
    case 'Administrativo':
      return {
        badge: 'bg-slate-100 text-slate-800 border-slate-200',
        tag: 'bg-slate-500',
        dot: 'bg-slate-500',
        bg: 'bg-slate-100',
        text: 'text-slate-800',
        border: 'border-slate-200',
        accent: '#64748b',
      };
    case 'Compras':
      return {
        badge: 'bg-cyan-100 text-cyan-800 border-cyan-200',
        tag: 'bg-cyan-600',
        dot: 'bg-cyan-600',
        bg: 'bg-cyan-100',
        text: 'text-cyan-800',
        border: 'border-cyan-200',
        accent: '#0891b2',
      };
    case 'Diretor':
    case 'Diretoria':
      return {
        badge: 'bg-purple-100 text-purple-900 border-purple-200',
        tag: 'bg-purple-600',
        dot: 'bg-purple-600',
        bg: 'bg-purple-100',
        text: 'text-purple-900',
        border: 'border-purple-200',
        accent: '#9333ea',
      };
    case 'CSP Pinheiros':
      return {
        badge: 'bg-sky-100 text-sky-900 border-sky-300',
        tag: 'bg-sky-600',
        dot: 'bg-sky-600',
        bg: 'bg-sky-100',
        text: 'text-sky-900',
        border: 'border-sky-300',
        accent: '#0284c7',
      };
    case 'CSP Manaus':
      return {
        badge: 'bg-teal-100 text-teal-900 border-teal-300',
        tag: 'bg-teal-600',
        dot: 'bg-teal-600',
        bg: 'bg-teal-100',
        text: 'text-teal-900',
        border: 'border-teal-300',
        accent: '#0d9488',
      };
    case 'IH Manaus':
      return {
        badge: 'bg-indigo-100 text-indigo-900 border-indigo-300',
        tag: 'bg-indigo-600',
        dot: 'bg-indigo-600',
        bg: 'bg-indigo-100',
        text: 'text-indigo-900',
        border: 'border-indigo-300',
        accent: '#4f46e5',
      };
    default:
      return {
        badge: 'bg-slate-100 text-slate-800 border-slate-200',
        tag: 'bg-slate-500',
        dot: 'bg-slate-500',
        bg: 'bg-slate-100',
        text: 'text-slate-800',
        border: 'border-slate-200',
        accent: '#64748b',
      };
  }
}

export const PROJECT_COLOR_PALETTE: Record<
  ProjectColorKey,
  {
    label: string;
    badge: string;
    dot: string;
    text: string;
    bg: string;
    swatch: string;
  }
> = {
  sky: {
    label: 'Azul Céu',
    badge: 'bg-sky-100 text-sky-800 border-sky-300',
    dot: 'bg-sky-500',
    text: 'text-sky-800',
    bg: 'bg-sky-50',
    swatch: 'bg-sky-500',
  },
  red: {
    label: 'Vermelho',
    badge: 'bg-red-100 text-red-800 border-red-300',
    dot: 'bg-red-500',
    text: 'text-red-800',
    bg: 'bg-red-50',
    swatch: 'bg-red-500',
  },
  purple: {
    label: 'Roxo',
    badge: 'bg-purple-100 text-purple-800 border-purple-300',
    dot: 'bg-purple-500',
    text: 'text-purple-800',
    bg: 'bg-purple-50',
    swatch: 'bg-purple-500',
  },
  blue: {
    label: 'Azul',
    badge: 'bg-blue-100 text-blue-800 border-blue-300',
    dot: 'bg-blue-600',
    text: 'text-blue-800',
    bg: 'bg-blue-50',
    swatch: 'bg-blue-600',
  },
  amber: {
    label: 'Âmbar',
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    dot: 'bg-amber-500',
    text: 'text-amber-900',
    bg: 'bg-amber-50',
    swatch: 'bg-amber-500',
  },
  emerald: {
    label: 'Esmeralda',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    dot: 'bg-emerald-500',
    text: 'text-emerald-800',
    bg: 'bg-emerald-50',
    swatch: 'bg-emerald-500',
  },
  indigo: {
    label: 'Índigo',
    badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    dot: 'bg-indigo-500',
    text: 'text-indigo-800',
    bg: 'bg-indigo-50',
    swatch: 'bg-indigo-500',
  },
  teal: {
    label: 'Turquesa',
    badge: 'bg-teal-100 text-teal-800 border-teal-300',
    dot: 'bg-teal-500',
    text: 'text-teal-800',
    bg: 'bg-teal-50',
    swatch: 'bg-teal-500',
  },
  rose: {
    label: 'Rosa Escuro',
    badge: 'bg-rose-100 text-rose-800 border-rose-300',
    dot: 'bg-rose-500',
    text: 'text-rose-800',
    bg: 'bg-rose-50',
    swatch: 'bg-rose-500',
  },
  orange: {
    label: 'Laranja',
    badge: 'bg-orange-100 text-orange-800 border-orange-300',
    dot: 'bg-orange-500',
    text: 'text-orange-800',
    bg: 'bg-orange-50',
    swatch: 'bg-orange-500',
  },
  pink: {
    label: 'Rosa',
    badge: 'bg-pink-100 text-pink-800 border-pink-300',
    dot: 'bg-pink-500',
    text: 'text-pink-800',
    bg: 'bg-pink-50',
    swatch: 'bg-pink-500',
  },
  cyan: {
    label: 'Ciano',
    badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',
    dot: 'bg-cyan-500',
    text: 'text-cyan-800',
    bg: 'bg-cyan-50',
    swatch: 'bg-cyan-500',
  },
  slate: {
    label: 'Cinza',
    badge: 'bg-slate-100 text-slate-800 border-slate-300',
    dot: 'bg-slate-500',
    text: 'text-slate-800',
    bg: 'bg-slate-50',
    swatch: 'bg-slate-500',
  },
};

export const PROJECT_COLOR_KEYS: ProjectColorKey[] = [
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
];

const AUTO_PROJECT_COLOR_KEYS: ProjectColorKey[] = [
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

let projectColorRegistry: Map<string, ProjectColorKey> | null = null;

export function syncProjectColorRegistry(projects: ProjectItem[]) {
  const map = new Map<string, ProjectColorKey>();
  for (const p of projects || []) {
    if (p?.name && p.color && PROJECT_COLOR_PALETTE[p.color]) {
      map.set(p.name.trim().toLowerCase(), p.color);
    }
  }
  projectColorRegistry = map;
}

export function pickAutoProjectColor(existingColors: ProjectColorKey[]): ProjectColorKey {
  for (const key of AUTO_PROJECT_COLOR_KEYS) {
    if (!existingColors.includes(key)) {
      return key;
    }
  }
  return AUTO_PROJECT_COLOR_KEYS[existingColors.length % AUTO_PROJECT_COLOR_KEYS.length];
}

function getOrLoadProjectColorRegistry(): Map<string, ProjectColorKey> {
  if (projectColorRegistry) return projectColorRegistry;
  const map = new Map<string, ProjectColorKey>();
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('compras_app_projects_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (p?.name && p.color && PROJECT_COLOR_PALETTE[p.color as ProjectColorKey]) {
              map.set(String(p.name).trim().toLowerCase(), p.color as ProjectColorKey);
            }
          }
        }
      }
    }
  } catch {
    // ignore
  }
  projectColorRegistry = map;
  return map;
}

export function getProjectColorByKey(color?: ProjectColorKey): {
  badge: string;
  dot: string;
  text: string;
  bg: string;
} {
  const entry = (color && PROJECT_COLOR_PALETTE[color]) || PROJECT_COLOR_PALETTE.slate;
  return {
    badge: entry.badge,
    dot: entry.dot,
    text: entry.text,
    bg: entry.bg,
  };
}

export function getProjectColor(project?: ProjectType | string): {
  badge: string;
  dot: string;
  text: string;
  bg: string;
} {
  if (!project) {
    return getProjectColorByKey('slate');
  }

  const normalized = String(project).trim().toLowerCase();
  const registry = getOrLoadProjectColorRegistry();
  const registeredKey = registry.get(normalized);
  if (registeredKey) {
    return getProjectColorByKey(registeredKey);
  }

  switch (project) {
    case 'Cielo':
      return getProjectColorByKey('sky');
    case 'Claro':
      return getProjectColorByKey('red');
    case 'VIVO':
      return getProjectColorByKey('purple');
    case 'TIM':
      return getProjectColorByKey('blue');
    case 'Alloha':
      return getProjectColorByKey('amber');
    case 'Manutenção/Engenharia':
    case 'Manutenção':
    case 'Engenharia':
      return getProjectColorByKey('emerald');
    case 'CSP Pinheiros':
      return getProjectColorByKey('sky');
    case 'CSP Manaus':
      return getProjectColorByKey('teal');
    case 'IH Manaus':
      return getProjectColorByKey('indigo');
    default: {
      // Cor consistente gerada automaticamente pelo nome para projetos customizados
      let hash = 0;
      for (let i = 0; i < normalized.length; i++) {
        hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
      }
      const key = AUTO_PROJECT_COLOR_KEYS[hash % AUTO_PROJECT_COLOR_KEYS.length];
      return getProjectColorByKey(key);
    }
  }
}

/**
 * Indica se a compra já foi efetivamente realizada (faturada) e deve compor
 * os totalizadores financeiros ("Total Faturado", "Gasto Faturado" e dashboards de gastos).
 */
export function isPurchaseCompletedForBilling(request?: {
  purchaseStatus?: string;
} | null): boolean {
  if (!request?.purchaseStatus) return false;
  return (
    request.purchaseStatus === 'compra_realizada' ||
    request.purchaseStatus === 'em_transito' ||
    request.purchaseStatus === 'entrega_parcial' ||
    request.purchaseStatus === 'pedido_em_atraso' ||
    request.purchaseStatus === 'entregue'
  );
}

export function hasValidQuoteBudget(request?: {
  totalPrice?: number;
  quotes?: Array<{ totalPrice?: number }>;
  items?: Array<{ quotes?: Array<{ totalPrice?: number }> }>;
} | null): boolean {
  if (!request) return false;
  if (typeof request.totalPrice === 'number' && request.totalPrice > 0) return true;
  if (Array.isArray(request.quotes) && request.quotes.some(q => q && (q.totalPrice || 0) > 0)) {
    return true;
  }
  if (
    Array.isArray(request.items) &&
    request.items.some(
      it => it && Array.isArray(it.quotes) && it.quotes.some(q => q && (q.totalPrice || 0) > 0)
    )
  ) {
    return true;
  }
  return false;
}

export function getRequestDelayInfo(request?: {
  createdAt: string;
  managerApprovalStatus?: string;
  managerApprovedAt?: string;
  purchaseStatus?: string;
  totalPrice?: number;
  quotes?: Array<{ totalPrice?: number }>;
  items?: Array<{ quotes?: Array<{ totalPrice?: number }> }>;
} | null): {
  isDelayed: boolean;
  hoursElapsed: number;
  receivedDate: Date | null;
  formattedTime: string;
  message: string;
  badgeClass: string;
} {
  if (!request) {
    return {
      isDelayed: false,
      hoursElapsed: 0,
      receivedDate: null,
      formattedTime: '',
      message: '',
      badgeClass: '',
    };
  }

  // Se já saiu da fila de orçamento de Compras (em aprovação, pedido emitido, concluída, entregue, reprovada ou cancelada), não está em atraso de orçamento
  if (
    request.purchaseStatus === 'em_aprovacao' ||
    request.purchaseStatus === 'pedido_emitido' ||
    request.purchaseStatus === 'compra_realizada' ||
    request.purchaseStatus === 'em_transito' ||
    request.purchaseStatus === 'entrega_parcial' ||
    request.purchaseStatus === 'pedido_em_atraso' ||
    request.purchaseStatus === 'entregue' ||
    request.purchaseStatus === 'reprovado_aprovadores' ||
    request.purchaseStatus === 'cancelado'
  ) {
    return {
      isDelayed: false,
      hoursElapsed: 0,
      receivedDate: null,
      formattedTime: '',
      message: '',
      badgeClass: '',
    };
  }

  // Se o setor de Compras já preencheu um orçamento válido, não está em atraso de orçamento
  if (hasValidQuoteBudget(request)) {
    return {
      isDelayed: false,
      hoursElapsed: 0,
      receivedDate: null,
      formattedTime: '',
      message: '',
      badgeClass: '',
    };
  }

  // A solicitação é oficialmente recebida por Compras após aprovação do gestor
  if (request.managerApprovalStatus !== 'aprovado') {
    return {
      isDelayed: false,
      hoursElapsed: 0,
      receivedDate: null,
      formattedTime: '',
      message: '',
      badgeClass: '',
    };
  }

  const receivedIso = request.managerApprovedAt || request.createdAt;
  const receivedTime = new Date(receivedIso).getTime();
  if (isNaN(receivedTime)) {
    return {
      isDelayed: false,
      hoursElapsed: 0,
      receivedDate: null,
      formattedTime: '',
      message: '',
      badgeClass: '',
    };
  }

  const diffMs = Math.max(0, Date.now() - receivedTime);
  const hoursElapsed = Math.floor(diffMs / (1000 * 60 * 60));

  if (hoursElapsed >= 48) {
    return {
      isDelayed: true,
      hoursElapsed,
      receivedDate: new Date(receivedIso),
      formattedTime: `${hoursElapsed}h`,
      message: 'Solicitação em atraso',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
    };
  }

  return {
    isDelayed: false,
    hoursElapsed,
    receivedDate: new Date(receivedIso),
    formattedTime: `${hoursElapsed}h`,
    message: '',
    badgeClass: '',
  };
}

/**
 * Monitora o novo prazo operacional de +48h quando a solicitação chega na área dos Aprovadores.
 */
export function getApproverDelayInfo(request?: PurchaseRequest | null): {
  isActive: boolean;
  isDelayed: boolean;
  hoursElapsed: number;
  remainingHours: number;
  receivedDate: Date | null;
  currentApprover: ApproverName | null;
  formattedTime: string;
  message: string;
  badgeClass: string;
} {
  if (
    !request ||
    request.purchaseStatus !== 'em_aprovacao' ||
    !request.approvals
  ) {
    return {
      isActive: false,
      isDelayed: false,
      hoursElapsed: 0,
      remainingHours: 48,
      receivedDate: null,
      currentApprover: null,
      formattedTime: '',
      message: '',
      badgeClass: '',
    };
  }

  const cur = request.approvals.currentApprover;
  if (!isValidApproverName(cur)) {
    return {
      isActive: false,
      isDelayed: false,
      hoursElapsed: 0,
      remainingHours: 48,
      receivedDate: null,
      currentApprover: null,
      formattedTime: '',
      message: '',
      badgeClass: '',
    };
  }

  // Calcula o relógio de 48h a partir do momento em que a etapa ATUAL recebeu a vez
  const chain = getApprovalChainForRequest(request);
  const curIdx = chain.indexOf(cur);
  let receivedIso =
    request.approvals.sentToApproversAt || request.updatedAt || request.createdAt;
  if (curIdx > 0) {
    for (let i = curIdx - 1; i >= 0; i--) {
      const prevStep = getApproverStepState(request.approvals, chain[i]);
      if (prevStep?.approvedAt) {
        receivedIso = prevStep.approvedAt;
        break;
      }
    }
  }
  const receivedTime = new Date(receivedIso).getTime();
  if (isNaN(receivedTime)) {
    return {
      isActive: true,
      isDelayed: false,
      hoursElapsed: 0,
      remainingHours: 48,
      receivedDate: null,
      currentApprover: cur,
      formattedTime: '0h',
      message: '',
      badgeClass: '',
    };
  }

  const diffMs = Math.max(0, Date.now() - receivedTime);
  const hoursElapsed = Math.floor(diffMs / (1000 * 60 * 60));
  const remainingHours = Math.max(0, 48 - hoursElapsed);
  const isDelayed = hoursElapsed >= 48;

  return {
    isActive: true,
    isDelayed,
    hoursElapsed,
    remainingHours,
    receivedDate: new Date(receivedIso),
    currentApprover: cur,
    formattedTime: `${hoursElapsed}h`,
    message: isDelayed ? 'Aprovação em atraso' : '',
    badgeClass: isDelayed
      ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold'
      : 'bg-purple-50 text-purple-800 border-purple-200 font-semibold',
  };
}

/**
 * Verifica se um Pedido de Compra está em atraso na entrega:
 * 1. Status explicitamente marcado como 'pedido_em_atraso'; OU
 * 2. Compra realizada/emitida/em trânsito com previsão de entrega expirada; OU
 * 3. Compra realizada com prazo de entrega do fornecedor vencido a partir da data de compra.
 */
export function isOrderDelayed(request?: PurchaseRequest | null): boolean {
  if (!request) return false;

  // Se entregue ou cancelado, não está em atraso
  if (request.purchaseStatus === 'entregue' || request.purchaseStatus === 'cancelado') {
    return false;
  }

  // 1. Status explicitamente definido como 'pedido_em_atraso'
  if (request.purchaseStatus === 'pedido_em_atraso') {
    return true;
  }

  // 2. Pedidos já comprados / em acompanhamento de entrega (exclui pedido_emitido ainda não comprado)
  const isPurchased =
    request.purchaseStatus === 'compra_realizada' ||
    request.purchaseStatus === 'em_transito' ||
    request.purchaseStatus === 'entrega_parcial';

  if (!isPurchased) {
    return false;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Verificação por data prevista de entrega (quando informada, prevalece sobre o prazo estimado)
  if (request.expectedDeliveryDate) {
    const expDate = parseLocalDateSafe(request.expectedDeliveryDate);
    if (expDate) {
      expDate.setHours(0, 0, 0, 0);
      return expDate < today;
    }
  }

  // Verificação por prazo de entrega + data da compra
  if (request.purchaseDate && request.deliveryDeadline) {
    const lowerDeadline = request.deliveryDeadline.toLowerCase();
    const daysMatch = lowerDeadline.match(/\d+/);
    if (daysMatch) {
      let rawNum = parseInt(daysMatch[0], 10);
      if (isNaN(rawNum) || rawNum <= 0) return false;

      let days = rawNum;
      let isBusinessDays =
        lowerDeadline.includes('úteis') || lowerDeadline.includes('uteis');

      if (lowerDeadline.includes('semana')) {
        days = rawNum * 7;
        isBusinessDays = false;
      } else if (lowerDeadline.includes('hora')) {
        days = Math.max(1, Math.ceil(rawNum / 24));
        isBusinessDays = false;
      } else if (lowerDeadline.includes('mês') || lowerDeadline.includes('mes')) {
        days = rawNum * 30;
        isBusinessDays = false;
      }

      // Trava de segurança para evitar loop infinito/travamento com números absurdos (ex.: datas digitadas no prazo)
      days = Math.min(days, 365);

      const pDate = parseLocalDateSafe(request.purchaseDate);
      if (pDate) {
        const targetDate = new Date(pDate);
        if (isBusinessDays) {
          let added = 0;
          while (added < days) {
            targetDate.setDate(targetDate.getDate() + 1);
            if (targetDate.getDay() !== 0 && targetDate.getDay() !== 6) {
              added++;
            }
          }
        } else {
          targetDate.setDate(targetDate.getDate() + days);
        }
        targetDate.setHours(0, 0, 0, 0);
        if (targetDate < today) {
          return true;
        }
      }
    }
  }

  return false;
}

export function getApproverDisplayName(
  approver: ApproverName,
  useFullName: boolean = false
): string {
  switch (approver) {
    case 'Sergio':
      return 'Sérgio';
    case 'Fernando':
      return 'Fernando';
    case 'Eduardo':
      return useFullName ? 'Eduardo Reis' : 'Eduardo';
    case 'Luiz':
      return useFullName ? 'Luiz Boreli' : 'Luiz';
    default:
      return approver;
  }
}

export function getApproverRoleLabel(approver: ApproverName): string {
  switch (approver) {
    case 'Fernando':
      return '1º Aprovador • Geral (Fernando)';
    case 'Sergio':
      return '1º Aprovador • CSP Pinheiros / CSP Manaus / IH Manaus (Sérgio)';
    case 'Eduardo':
      return '2º Aprovador • Eduardo Reis (Geral e Operações Dedicadas)';
    case 'Luiz':
      return '3º Aprovador • Luiz Boreli (Geral e Operações Dedicadas)';
    default:
      return approver;
  }
}

export function getApproverStepKey(
  approver: ApproverName
): 'fernando' | 'sergio' | 'eduardo' | 'luiz' {
  switch (approver) {
    case 'Fernando':
      return 'fernando';
    case 'Sergio':
      return 'sergio';
    case 'Eduardo':
      return 'eduardo';
    case 'Luiz':
    default:
      return 'luiz';
  }
}

export function getApprovalChainForRequest(request?: {
  sector?: string | null;
  approvals?: PurchaseApprovals;
} | null): ApproverName[] {
  if (request?.approvals?.chain && request.approvals.chain.length > 0) {
    const validChain = request.approvals.chain.filter(n => ALL_APPROVERS.includes(n));
    if (validChain.length > 0) return validChain;
  }
  if (
    isCspApprovalSector(request?.sector) ||
    request?.approvals?.sergio !== undefined ||
    request?.approvals?.currentApprover === 'Sergio'
  ) {
    return CSP_APPROVAL_CHAIN;
  }
  return getApprovalChainForSector(request?.sector);
}

export function getUserAllowedSectors(user?: User | null): SectorType[] {
  if (!user || !user.sector) return [];
  const result: SectorType[] = [user.sector];
  if (Array.isArray(user.allowedSectors)) {
    for (const s of user.allowedSectors) {
      if (s && !result.includes(s)) {
        result.push(s);
      }
    }
  }
  return result;
}

export function userRepresentsSector(user?: User | null, sector?: string | null): boolean {
  if (!user || !sector) return false;
  return getUserAllowedSectors(user).includes(sector as SectorType);
}

export function hasMultipleSectors(user?: User | null): boolean {
  return getUserAllowedSectors(user).length > 1;
}

export function isUserApprover(user?: User | null): boolean {
  if (!user) return false;
  return user.role === 'aprovador' || Boolean(user.isApprover);
}

export function getApproverFromUser(user?: User | null): ApproverName | null {
  if (!user) return null;
  if (user.role === 'aprovador' || user.role === 'master' || user.isApprover) {
    if (user.approverLevel && ALL_APPROVERS.includes(user.approverLevel)) {
      return user.approverLevel;
    }
    const nameLower = (user.name || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const firstName = nameLower.split(/\s+/)[0] || '';
    if (firstName === 'fernando') return 'Fernando';
    if (firstName === 'sergio') return 'Sergio';
    if (firstName === 'eduardo') return 'Eduardo';
    if (firstName === 'luiz' || firstName === 'luis') return 'Luiz';
    if (nameLower.includes('sergio')) return 'Sergio';
    if (nameLower.includes('fernando') && !nameLower.includes('luiz')) return 'Fernando';
    if (nameLower.includes('eduardo') && !nameLower.includes('luiz')) return 'Eduardo';
    if (nameLower.includes('luiz')) return 'Luiz';
    if (nameLower.includes('eduardo')) return 'Eduardo';
  }
  return null;
}

export function getApproverStepState(
  approvals: PurchaseApprovals | undefined,
  approver: ApproverName
): ApproverStepState | undefined {
  if (!approvals) return undefined;
  return approvals[getApproverStepKey(approver)];
}

export function isApprovalChainCompleted(
  approvals?: PurchaseApprovals,
  sector?: string | null
): boolean {
  if (!approvals) return false;
  if (approvals.currentApprover === 'concluido') return true;
  const chain = getApprovalChainForRequest({ sector, approvals });
  const states = chain.map(n => getApproverStepState(approvals, n)?.status);
  const allResolved = states.every(s => s === 'aprovado' || s === 'pulado');
  const hasRealApproval = states.some(s => s === 'aprovado');
  return allResolved && hasRealApproval;
}

/**
 * Retorna true somente quando o primeiro aprovador ativo (não pulado) já tiver aprovado.
 * Padrão: Fernando (ou Eduardo se Fernando ausente). CSP Pinheiros/CSP Manaus/IH Manaus: Sérgio (ou Eduardo se Sérgio ausente).
 */
export function hasFirstActiveApproverDecided(
  approvals?: PurchaseApprovals,
  sector?: string | null
): boolean {
  if (!approvals) return false;
  const chain = getApprovalChainForRequest({ sector, approvals });
  return chain.some(n => getApproverStepState(approvals, n)?.status === 'aprovado');
}

export function getFirstActiveApproverName(
  approvals?: PurchaseApprovals,
  sector?: string | null
): ApproverName {
  const chain = getApprovalChainForRequest({ sector, approvals });
  if (!approvals) return chain[0] || 'Fernando';
  for (const name of chain) {
    const step = getApproverStepState(approvals, name);
    if (step?.status !== 'pulado') {
      return name;
    }
  }
  return chain[0] || 'Fernando';
}

export function getApprovalsSummaryText(
  approvals?: PurchaseApprovals,
  sector?: string | null
): string {
  if (!approvals) return 'Aprovado pela Alçada';
  const chain = getApprovalChainForRequest({ sector, approvals });
  const isCsp = isCspApprovalSector(sector) || chain === CSP_APPROVAL_CHAIN;
  const approvedNames = chain
    .filter(n => getApproverStepState(approvals, n)?.status === 'aprovado')
    .map(n => getApproverDisplayName(n, isCsp));
  const skippedNames = chain
    .filter(n => getApproverStepState(approvals, n)?.status === 'pulado')
    .map(n => getApproverDisplayName(n, isCsp));

  const formatList = (list: string[]) =>
    list.length <= 1 ? list[0] || '' : `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;

  if (skippedNames.length === 0) {
    return approvedNames.length > 0
      ? `Aprovado por ${formatList(approvedNames)}`
      : 'Aprovado pela Alçada';
  }

  const approvedPart = approvedNames.length > 0 ? `Aprovado por ${formatList(approvedNames)}` : 'Alçada concluída';
  const skippedLabel = skippedNames.length === 1 ? `${skippedNames[0]} ausente` : `${formatList(skippedNames)} ausentes`;
  return `${approvedPart} (${skippedLabel})`;
}

export function getApproversProgressInfo(request: PurchaseRequest): {
  isWaitingApprovers: boolean;
  isFullyApproved: boolean;
  isReproved: boolean;
  currentApprover: ApproverName | null;
  progressPercent: number;
  stepIndex: number;
  badgeLabel: string;
  badgeClass: string;
  description: string;
} {
  const ap = request.approvals;
  if (!ap) {
    return {
      isWaitingApprovers: false,
      isFullyApproved: false,
      isReproved: false,
      currentApprover: null,
      progressPercent: 0,
      stepIndex: 0,
      badgeLabel: 'Não Enviado',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      description: 'Ainda não enviado para alçada de aprovadores',
    };
  }

  const chain = getApprovalChainForRequest(request);
  const totalSteps = chain.length;
  const isCsp = isCspApprovalSector(request.sector) || chain === CSP_APPROVAL_CHAIN;

  if (ap.currentApprover === 'reprovado' || request.purchaseStatus === 'reprovado_aprovadores') {
    return {
      isWaitingApprovers: false,
      isFullyApproved: false,
      isReproved: true,
      currentApprover: null,
      progressPercent: 100,
      stepIndex: 0,
      badgeLabel: 'Reprovado na Alçada',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
      description: 'Reprovado durante a alçada de aprovação',
    };
  }

  if (isApprovalChainCompleted(ap, request.sector)) {
    const approvedCount = chain.filter(n => getApproverStepState(ap, n)?.status === 'aprovado').length;
    const skippedCount = chain.filter(n => getApproverStepState(ap, n)?.status === 'pulado').length;
    return {
      isWaitingApprovers: false,
      isFullyApproved: true,
      isReproved: false,
      currentApprover: null,
      progressPercent: 100,
      stepIndex: totalSteps + 1,
      badgeLabel: skippedCount > 0 ? `Aprovado (${approvedCount}/${approvedCount})` : `Aprovado (${totalSteps}/${totalSteps})`,
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold',
      description: getApprovalsSummaryText(ap, request.sector),
    };
  }

  if (isValidApproverName(ap.currentApprover)) {
    const idx = chain.indexOf(ap.currentApprover);
    const stepNumber = idx >= 0 ? idx + 1 : 1;
    const displayName = getApproverDisplayName(ap.currentApprover, isCsp);
    const prevSteps = idx > 0 ? chain.slice(0, idx) : [];
    const approvedPrev = prevSteps
      .filter(n => getApproverStepState(ap, n)?.status === 'aprovado')
      .map(n => getApproverDisplayName(n, isCsp));
    const skippedPrev = prevSteps
      .filter(n => getApproverStepState(ap, n)?.status === 'pulado')
      .map(n => getApproverDisplayName(n, isCsp));

    const colorByStep = [
      'bg-amber-100 text-amber-900 border-amber-300 font-semibold',
      'bg-sky-100 text-sky-900 border-sky-300 font-semibold',
      'bg-indigo-100 text-indigo-900 border-indigo-300 font-semibold',
      'bg-purple-100 text-purple-900 border-purple-300 font-semibold',
    ];
    const badgeClass =
      ap.currentApprover === 'Luiz'
        ? colorByStep[3]
        : ap.currentApprover === 'Eduardo'
          ? colorByStep[2]
          : ap.currentApprover === 'Sergio'
            ? colorByStep[1]
            : colorByStep[0];

    let desc = `Na vez do ${stepNumber}º Aprovador (${displayName})`;
    if (skippedPrev.length > 0) {
      desc = `${skippedPrev.join(' e ')} ausente(s). Na vez de ${displayName} (${stepNumber}º)`;
    } else if (approvedPrev.length > 0) {
      desc = `Aprovado por ${approvedPrev.join(', ')}. Na vez de ${displayName} (${stepNumber}º)`;
    }

    const progressPercent = Math.round(((stepNumber - 0.5) / totalSteps) * 100);

    return {
      isWaitingApprovers: true,
      isFullyApproved: false,
      isReproved: false,
      currentApprover: ap.currentApprover,
      progressPercent,
      stepIndex: stepNumber,
      badgeLabel: `Aguardando ${displayName} (${stepNumber}/${totalSteps})`,
      badgeClass,
      description: desc,
    };
  }

  return {
    isWaitingApprovers: false,
    isFullyApproved: false,
    isReproved: false,
    currentApprover: null,
    progressPercent: 0,
    stepIndex: 0,
    badgeLabel: 'Em Análise',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    description: 'Em análise pelos aprovadores',
  };
}

export interface RequestPurchaseReleaseInfo {
  isReleased: boolean;
  status: 'liberada' | 'aguardando_gestor' | 'aguardando_alcada' | 'reprovada' | 'cancelada' | 'concluida';
  badgeLabel: string;
  badgeClass: string;
  dotColor: string;
  title: string;
  description: string;
  approvalStageText: string;
}

export function getRequestPurchaseReleaseInfo(request: PurchaseRequest): RequestPurchaseReleaseInfo {
  if (request.purchaseStatus === 'cancelado' || request.managerApprovalStatus === 'reprovado') {
    return {
      isReleased: false,
      status: request.purchaseStatus === 'cancelado' ? 'cancelada' : 'reprovada',
      badgeLabel: 'Não Liberada (Reprovada)',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
      dotColor: 'bg-rose-500',
      title: 'Compra Não Autorizada / Reprovada',
      description: request.managerNotes
        ? `Reprovada pelo Gestor: ${request.managerNotes}`
        : 'Solicitação reprovada ou cancelada. Compra bloqueada.',
      approvalStageText: 'Reprovada',
    };
  }

  if (request.managerApprovalStatus === 'pendente') {
    return {
      isReleased: false,
      status: 'aguardando_gestor',
      badgeLabel: 'Aguardando Gestor (Não Liberada)',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-semibold',
      dotColor: 'bg-amber-500',
      title: 'Aguardando Aprovação do Gestor',
      description: 'A solicitação ainda não foi aprovada pelo gestor do setor. Não está liberada para compra.',
      approvalStageText: 'Pendente Gestor da Área',
    };
  }

  // Manager is approved
  const ap = request.approvals;
  if (ap) {
    if (ap.currentApprover === 'reprovado' || request.purchaseStatus === 'reprovado_aprovadores') {
      return {
        isReleased: false,
        status: 'reprovada',
        badgeLabel: 'Bloqueada na Alçada',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-bold',
        dotColor: 'bg-rose-500',
        title: 'Reprovada na Alçada da Diretoria',
        description: 'Solicitação reprovada durante o processo de alçada da diretoria. Compra bloqueada.',
        approvalStageText: 'Reprovada por Aprovador',
      };
    }

    if (isApprovalChainCompleted(ap, request.sector)) {
      const isFinished =
        request.purchaseStatus === 'compra_realizada' ||
        request.purchaseStatus === 'em_transito' ||
        request.purchaseStatus === 'entrega_parcial' ||
        request.purchaseStatus === 'pedido_em_atraso' ||
        request.purchaseStatus === 'entregue';
      const summary = getApprovalsSummaryText(ap, request.sector);
      return {
        isReleased: true,
        status: isFinished ? 'concluida' : 'liberada',
        badgeLabel: isFinished ? 'Compra Realizada (Aprovada)' : 'Liberada para Compra',
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 font-bold',
        dotColor: 'bg-emerald-500',
        title: 'Liberada para Compra após Aprovação',
        description: `${summary} e pelo Gestor da Área. Liberada para compra.`,
        approvalStageText: `Alçada Concluída - ${summary}`,
      };
    }

    if (isValidApproverName(ap.currentApprover)) {
      const displayCur = getApproverDisplayName(ap.currentApprover, isCspApprovalSector(request.sector));
      return {
        isReleased: false,
        status: 'aguardando_alcada',
        badgeLabel: `Aguardando aprovação - ${displayCur}`,
        badgeClass: 'bg-purple-100 text-purple-900 border-purple-300 font-semibold',
        dotColor: 'bg-purple-500',
        title: `Aguardando aprovação - ${displayCur}`,
        description: `Enviada para aprovação. Na vez de ${displayCur}. Não liberada para compra ainda.`,
        approvalStageText: `Na vez de ${displayCur}`,
      };
    }
  }

  // Without approvals object
  if (request.purchaseStatus === 'em_aprovacao') {
    return {
      isReleased: false,
      status: 'aguardando_alcada',
      badgeLabel: 'Aguardando aprovação',
      badgeClass: 'bg-purple-100 text-purple-900 border-purple-300 font-semibold',
      dotColor: 'bg-purple-500',
      title: 'Aguardando aprovação',
      description: 'Solicitação aguardando avaliação pelos aprovadores.',
      approvalStageText: 'Aguardando aprovação',
    };
  }

  if (
    request.purchaseStatus === 'compra_realizada' ||
    request.purchaseStatus === 'em_transito' ||
    request.purchaseStatus === 'entrega_parcial' ||
    request.purchaseStatus === 'pedido_em_atraso' ||
    request.purchaseStatus === 'entregue'
  ) {
    return {
      isReleased: true,
      status: 'concluida',
      badgeLabel: 'Compra Realizada',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold',
      dotColor: 'bg-emerald-500',
      title: 'Compra Realizada',
      description: 'Aprovada pelo gestor e processo de compra finalizado.',
      approvalStageText: 'Aprovada pelo Gestor',
    };
  }

  // Regra de Compras: Somente Compras coloca o valor dos produtos, e na parte de compras sempre tem que ter valor
  if (!request.totalPrice || request.totalPrice <= 0) {
    return {
      isReleased: false,
      status: 'aguardando_gestor',
      badgeLabel: 'Aguardando Cotação',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-semibold',
      dotColor: 'bg-amber-500',
      title: 'Aguardando Cotação por Compras',
      description: request.managerApprovedBy
        ? `Aprovada pelo Gestor (${request.managerApprovedBy}), mas aguarda preenchimento de valor pelo Setor de Compras.`
        : 'Aprovada pelo Gestor, mas aguarda definição de valor por Compras.',
      approvalStageText: 'Aguardando Cotação por Compras',
    };
  }

  // Se o status da compra ainda é recebido em compras ou em cotação, está em fase de cotação
  if (request.purchaseStatus === 'recebido_em_compras' || request.purchaseStatus === 'em_cotacao') {
    return {
      isReleased: false,
      status: 'aguardando_gestor',
      badgeLabel: 'Aguardando Cotação',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-semibold',
      dotColor: 'bg-amber-500',
      title: 'Aguardando Cotação com Fornecedores',
      description: request.purchaseStatus === 'em_cotacao'
        ? 'Solicitação em processo ativo de cotação de preços com fornecedores pelo Setor de Compras.'
        : 'Recebida no Setor de Compras. Aguardando propostas e cotações de fornecedores.',
      approvalStageText: 'Em Cotação por Compras',
    };
  }

  // Approved by manager and price defined by purchasing!
  return {
    isReleased: true,
    status: 'liberada',
    badgeLabel: 'Liberada para Compra',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 font-bold',
    dotColor: 'bg-emerald-500',
    title: 'Liberada para Compra após Aprovação',
    description: request.managerApprovedBy
      ? `Aprovada pelo Gestor (${request.managerApprovedBy}). Valor definido por Compras: liberada para compra.`
      : 'Aprovada pelo Gestor da Área e valor definido por Compras. Liberada para compra.',
    approvalStageText: 'Aprovada pelo Gestor da Área',
  };
}

/**
 * Determina se uma solicitação está aguardando cotação de fornecedores
 * ou definição de valor pela equipe de compras.
 */
export function isRequestWaitingQuote(request: PurchaseRequest): boolean {
  if (
    request.managerApprovalStatus === 'pendente' ||
    request.managerApprovalStatus === 'reprovado' ||
    request.purchaseStatus === 'aguardando_aprovacao_gestor' ||
    request.purchaseStatus === 'reprovado_aprovadores' ||
    request.purchaseStatus === 'compra_realizada' ||
    request.purchaseStatus === 'entrega_parcial' ||
    request.purchaseStatus === 'entregue' ||
    request.purchaseStatus === 'cancelado' ||
    request.purchaseStatus === 'pedido_emitido' ||
    request.purchaseStatus === 'em_transito' ||
    request.purchaseStatus === 'pedido_em_atraso' ||
    request.purchaseStatus === 'em_aprovacao'
  ) {
    return false;
  }
  // Se está explicitamente recebido em compras ou em cotação
  if (request.purchaseStatus === 'recebido_em_compras' || request.purchaseStatus === 'em_cotacao') {
    return true;
  }
  // Se não possui valor total definido por compras (> 0)
  if (!request.totalPrice || request.totalPrice <= 0) {
    return true;
  }
  return false;
}

/**
 * Detecta se a aplicação está rodando em ambiente local (desenvolvimento / teste local)
 * ou em ambiente oficial na Web (produção).
 */
export function isLocalEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || Boolean((import.meta as any).env?.DEV);
}

/**
 * Normaliza uma URL digitada pelo usuário (adiciona https:// se não tiver protocolo).
 */
export function normalizeExternalUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * Extrai a primeira URL válida de um texto livre (ex.: link colado em observações antigas).
 */
export function extractFirstUrlFromText(text?: string | null): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s"'<>]+|www\.[^\s"'<>]+/i);
  if (!match) return null;
  return normalizeExternalUrl(match[0].replace(/[),.;]+$/, ''));
}



