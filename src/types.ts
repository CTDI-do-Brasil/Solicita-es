export type SectorType = 
  | 'Produção'
  | 'Fiscal'
  | 'Financeiro'
  | 'RH'
  | 'EHS'
  | 'Manutenção'
  | 'Engenharia'
  | 'TI'
  | 'Administrativo'
  | 'Compras'
  | 'Diretor'
  | 'Diretoria'
  | 'CSP Pinheiros'
  | 'CSP Manaus'
  | 'IH Manaus';

export const MAIN_DEPARTMENTS: SectorType[] = [
  'Produção',
  'Fiscal',
  'Financeiro',
  'RH',
  'EHS',
  'Manutenção',
  'Engenharia',
  'TI',
  'Administrativo',
  'Diretor'
];

export const DEDICATED_OPERATION_SECTORS: SectorType[] = [
  'CSP Pinheiros',
  'CSP Manaus',
  'IH Manaus'
];

export const ALL_SECTORS: SectorType[] = [
  ...MAIN_DEPARTMENTS,
  ...DEDICATED_OPERATION_SECTORS
];

export function isDedicatedOperationSector(sector?: string | null): boolean {
  if (!sector) return false;
  return DEDICATED_OPERATION_SECTORS.includes(sector as SectorType);
}

export type ProjectColorKey =
  | 'sky'
  | 'red'
  | 'purple'
  | 'blue'
  | 'amber'
  | 'emerald'
  | 'indigo'
  | 'teal'
  | 'rose'
  | 'orange'
  | 'pink'
  | 'cyan'
  | 'slate';

export interface ProjectItem {
  id: string;
  name: string;
  color: ProjectColorKey;
  active: boolean;
  createdAt: string;
  createdBy?: string;
}

export type ProjectType = string;

export const DEFAULT_PROJECTS: ProjectItem[] = [
  { id: 'proj-cielo', name: 'Cielo', color: 'sky', active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'Sistema' },
  { id: 'proj-claro', name: 'Claro', color: 'red', active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'Sistema' },
  { id: 'proj-vivo', name: 'VIVO', color: 'purple', active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'Sistema' },
  { id: 'proj-tim', name: 'TIM', color: 'blue', active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'Sistema' },
  { id: 'proj-alloha', name: 'Alloha', color: 'amber', active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'Sistema' },
  { id: 'proj-manut-eng', name: 'Manutenção/Engenharia', color: 'emerald', active: true, createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'Sistema' },
];

export const ALL_PROJECTS: ProjectType[] = DEFAULT_PROJECTS.map(p => p.name);

export type UserRole = 'gestor' | 'colaborador' | 'compras' | 'master' | 'aprovador';

export type ApproverName = 'Fernando' | 'Sergio' | 'Eduardo' | 'Luiz';

export const APPROVAL_CHAIN: ApproverName[] = ['Fernando', 'Eduardo', 'Luiz'];

export const CSP_APPROVAL_SECTORS: SectorType[] = [
  'CSP Pinheiros',
  'CSP Manaus',
  'IH Manaus',
];

export function isCspApprovalSector(sector?: string | null): boolean {
  if (!sector) return false;
  return CSP_APPROVAL_SECTORS.includes(sector as SectorType);
}

export const CSP_APPROVAL_CHAIN: ApproverName[] = [
  'Sergio',
  'Eduardo',
  'Luiz',
];

export const CSP_PINHEIROS_APPROVAL_CHAIN: ApproverName[] = CSP_APPROVAL_CHAIN;

export const ALL_APPROVERS: ApproverName[] = [
  'Fernando',
  'Sergio',
  'Eduardo',
  'Luiz',
];

export function getApprovalChainForSector(sector?: string | null): ApproverName[] {
  if (isCspApprovalSector(sector)) {
    return CSP_APPROVAL_CHAIN;
  }
  return APPROVAL_CHAIN;
}

export function isValidApproverName(value?: string | null): value is ApproverName {
  return Boolean(value && ALL_APPROVERS.includes(value as ApproverName));
}

export interface ApproverStepState {
  status: 'pendente' | 'aprovado' | 'reprovado' | 'bloqueado' | 'pulado';
  approvedAt?: string;
  approvedBy?: string;
  notes?: string;
}

export interface ApproverAbsenceInfo {
  absent: boolean;
  reason?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type ApproverAbsenceConfig = Record<ApproverName, ApproverAbsenceInfo>;

export interface PurchaseApprovals {
  currentApprover: ApproverName | 'concluido' | 'reprovado';
  chain?: ApproverName[];
  sentToApproversAt?: string;
  sentByPurchasingUser?: string;
  history?: Array<{
    step: ApproverName;
    action: 'aprovado' | 'reprovado' | 'pulado';
    by: string;
    at: string;
    notes?: string;
  }>;
  fernando?: ApproverStepState;
  sergio?: ApproverStepState;
  eduardo: ApproverStepState;
  luiz: ApproverStepState;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  sector: SectorType;
  allowedSectors?: SectorType[];
  position: string;
  avatarUrl?: string;
  password?: string;
  allowedProjects?: ProjectType[];
  isApprover?: boolean;
  approverLevel?: ApproverName;
  createdAt: string;
}

export type ManagerApprovalStatus = 'pendente' | 'aprovado' | 'reprovado';

export type PurchaseOrderStatus = 
  | 'aguardando_aprovacao_gestor' // Still waiting for sector manager
  | 'recebido_em_compras'         // Approved by manager, arrived at Purchasing
  | 'em_cotacao'                  // Purchasing is finding suppliers
  | 'em_aprovacao'                // Purchasing PO waiting internal budget signoff
  | 'pedido_emitido'              // PO issued
  | 'compra_realizada'            // Purchase completed / paid
  | 'em_transito'                 // Shipped
  | 'entrega_parcial'             // Partial delivery confirmed by requester
  | 'pedido_em_atraso'            // Purchase order delayed by supplier / past delivery date
  | 'entregue'                    // Delivered completely (Recebido Completo)
  | 'reprovado_aprovadores'       // Reproved by an approver
  | 'cancelado';                  // Cancelled

export const PAYMENT_METHODS = [
  'Boleto à vista',
  'Boleto faturado',
  'PIX',
  'Cartão de crédito',
  'Saldo Mercado Pago'
] as const;

export type PaymentMethodType = typeof PAYMENT_METHODS[number];

export interface ProductQuote {
  id: string;
  itemId?: string;
  supplier: string;
  unitPrice: number;
  shippingCost?: number;
  totalPrice: number;
  paymentMethod?: string; // Forma de Pagamento (ex: "Boleto à vista", "Boleto faturado", "PIX", "Cartão de crédito", "Saldo Mercado Pago")
  paymentTerms?: string; // Prazo de Pagamento (ex: "30 dias", "Boleto 28 DDL", "À vista")
  deliveryDeadline?: string; // Prazo de Entrega (ex: "5 dias úteis", "15 dias corridos", "Imediato")
  linkUrl?: string; // Link do produto / orçamento / proposta
  notes?: string;
  selected?: boolean; // Orçamento selecionado / vencedor
  createdAt?: string;
}

export interface RequestItem {
  id: string;
  name: string;
  description: string;
  quantity: number;
  unit: string;
  linkUrl?: string;
  quotes?: ProductQuote[];
  received?: boolean;
  receivedAt?: string;
}

export interface PurchaseRequest {
  id: string;
  code: string; // e.g., S00001
  title: string;
  description: string;
  reason: string;
  linkUrl: string;
  quantity: number;
  unit: string;
  priority: 'baixa' | 'media' | 'alta' | 'urgente';
  items?: RequestItem[];
  
  // Requester details
  requesterId: string;
  requesterName: string;
  sector: SectorType;
  project?: ProjectType;
  createdAt: string; // ISO string

  // Sector Manager Approval details
  managerApprovalStatus: ManagerApprovalStatus;
  managerApprovedAt?: string;
  managerApprovedBy?: string;
  managerNotes?: string;

  // Sequential Executive Approvals (Fernando -> Eduardo -> Luiz)
  approvals?: PurchaseApprovals;

  // Purchasing Department (Setor de Compras) details
  purchaseStatus: PurchaseOrderStatus;
  purchaseOrderNumber?: string; // e.g., OC-2026-042
  supplier?: string;
  unitPrice?: number;
  totalPrice?: number; // Valor final de compra preenchido por Compras
  shippingCost?: number;
  paymentMethod?: string; // Forma de Pagamento (Boleto à vista, Boleto faturado, PIX, Cartão de crédito, Saldo Mercado Pago)
  paymentTerms?: string; // Prazo de Pagamento (ex: "30 dias", "Boleto 28 DDL", "À vista")
  deliveryDeadline?: string; // Prazo de Entrega do fornecedor (ex: "5 dias úteis", "15 dias corridos")
  purchaseDate?: string;
  expectedDeliveryDate?: string;
  purchasedBy?: string;
  purchasingNotes?: string;
  quotes?: ProductQuote[]; // Múltiplos orçamentos cadastrados pela Central de Compras
  invoices?: InvoiceAttachment[]; // Notas Fiscais e comprovantes anexados
  deliveryReceiptStatus?: 'parcial' | 'completo';
  deliveryReceiptNotes?: string;
  deliveryReceivedAt?: string;
  deliveryReceivedBy?: string;
  updatedAt: string;
}

export interface InvoiceAttachment {
  id: string;
  name: string;
  url: string;
  key?: string;
  size?: number;
  contentType?: string;
  uploadedAt: string;
  uploadedBy?: string;
}

export interface SectorMonthlySpend {
  sector: SectorType;
  month: string; // YYYY-MM
  monthLabel: string;
  totalSpent: number;
  requestsCount: number;
}

export type VersionReleaseStatus = 'em_revisao' | 'aprovado' | 'reprovado' | 'divulgado';

export interface VersionReviewer {
  id: string;
  name: string;
  email: string;
  role: 'revisor';
  position: string;
  sector: SectorType;
}

export interface AppVersionRelease {
  id: string;
  version: string;           // e.g. "v1.3.0"
  title: string;             // e.g. "Release 1.3 - Carta Retorno SLA 36h & Menu Lateral"
  description: string;
  changelog: string[];
  createdAt: string;
  createdBy: string;
  status: VersionReleaseStatus;
  
  // Reviewer approval workflow
  approvedByReviewerId?: string;
  approvedByReviewerName?: string;
  approvedAt?: string;
  reviewerNotes?: string;
  
  // Publication / Broadcast
  publishedAt?: string;
  publishedBy?: string;
}
