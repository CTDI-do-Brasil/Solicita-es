import React, { useState, useEffect } from 'react';
import { PurchaseRequest, User, ApproverName } from '../types';
import { storage, canRegisterDeliveryReceipt } from '../storage';
import { 
  formatCurrency, 
  formatDate, 
  formatDateTime, 
  getPurchaseStatusInfo, 
  getManagerApprovalInfo, 
  getSectorColor,
  getProjectColor,
  getRequestDelayInfo,
  getApproverDelayInfo,
  hasValidQuoteBudget,
  isOrderDelayed,
  getApproverFromUser,
  getRequestPurchaseReleaseInfo,
  isApprovalChainCompleted,
  hasFirstActiveApproverDecided,
  getApprovalsSummaryText,
  normalizeExternalUrl,
  extractFirstUrlFromText
} from '../utils';
import { 
  X, 
  ExternalLink, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Building2, 
  DollarSign, 
  FileText, 
  Truck, 
  Check, 
  Calendar,
  AlertTriangle,
  Receipt,
  FileCheck2,
  BellRing,
  AlertCircle,
  Package,
  PackageCheck,
  PackageOpen,
  ShieldCheck,
  Lock,
  CreditCard,
  Award,
  Wallet,
  CheckCheck,
  Trash2
} from 'lucide-react';
import { DeliveryReceiptModal } from './DeliveryReceiptModal';

interface OrderDetailsModalProps {
  request: PurchaseRequest;
  currentUser: User;
  onClose: () => void;
  onStatusChanged: () => void;
  onOpenPurchasingEdit?: (req: PurchaseRequest) => void;
  onDeleteRequest?: (req: PurchaseRequest) => void;
}

export const OrderDetailsModal: React.FC<OrderDetailsModalProps> = ({
  request: propRequest,
  currentUser,
  onClose,
  onStatusChanged,
  onOpenPurchasingEdit,
  onDeleteRequest,
}) => {
  const [request, setRequest] = useState<PurchaseRequest>(propRequest);
  const [selectionFeedback, setSelectionFeedback] = useState<string>('');
  const [managerNotes, setManagerNotes] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [actionError, setActionError] = useState('');
  const [approverNotes, setApproverNotes] = useState('');
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  useEffect(() => {
    setRequest(propRequest);
  }, [propRequest]);

  useEffect(() => {
    setSelectionFeedback('');
    setManagerNotes('');
    setShowRejectForm(false);
    setActionError('');
    setApproverNotes('');
    setShowReceiptModal(false);
  }, [propRequest.id]);

  const statusInfo = getPurchaseStatusInfo(request.purchaseStatus);
  const approvalInfo = getManagerApprovalInfo(request.managerApprovalStatus);
  const sectorColor = getSectorColor(request.sector);
  const delayInfo = getRequestDelayInfo(request);
  const approverDelayInfo = getApproverDelayInfo(request);
  const hasQuoteBudget = hasValidQuoteBudget(request);
  const releaseInfo = getRequestPurchaseReleaseInfo(request);

  const isManagerOfSector =
    currentUser.role === 'master' ||
    ((currentUser.role === 'gestor' || currentUser.role === 'aprovador') &&
      currentUser.sector === request.sector);
  const isPurchasingUser =
    currentUser.role === 'compras' ||
    (currentUser.role === 'gestor' && currentUser.sector === 'Compras') ||
    currentUser.role === 'master';
  const isBlockedByManager = request.managerApprovalStatus !== 'aprovado';
  const canApprove = isManagerOfSector && request.managerApprovalStatus === 'pendente';

  // Approvers logic
  const detectedApprover = getApproverFromUser(currentUser);
  const currentStep = request.approvals?.currentApprover;
  const canApproverAct = 
    request.purchaseStatus === 'em_aprovacao' && 
    (currentUser.role === 'master' || (detectedApprover && detectedApprover === currentStep));

  const isApproved =
    releaseInfo.isReleased ||
    isApprovalChainCompleted(request.approvals) ||
    request.purchaseStatus === 'pedido_emitido' ||
    request.purchaseStatus === 'compra_realizada' ||
    request.purchaseStatus === 'em_transito' ||
    request.purchaseStatus === 'entrega_parcial' ||
    request.purchaseStatus === 'pedido_em_atraso' ||
    request.purchaseStatus === 'entregue';

  // Regra de alçada: após o 1º Aprovador ativo (Fernando, ou Eduardo caso Fernando esteja ausente)
  // escolher e aprovar o orçamento, as demais opções são ocultadas e travadas para os próximos aprovadores.
  const isQuoteLockedByFirstApprover = hasFirstActiveApproverDecided(request.approvals);

  const showOnlySelectedQuote = isApproved || isQuoteLockedByFirstApprover;

  // Permissão para selecionar cotação vencedora: Compras, Master ou o aprovador atualmente na vez (antes do 1º aprovador decidir)
  const canSelectQuote =
    !showOnlySelectedQuote &&
    (currentUser.role === 'master' ||
      currentUser.role === 'compras' ||
      (currentUser.role === 'gestor' && currentUser.sector === 'Compras') ||
      Boolean(canApproverAct));

  const handleSelectQuote = (quoteId: string, itemId?: string) => {
    setActionError('');
    const success = storage.selectWinningQuote(request.id, quoteId, currentUser, itemId);
    if (success) {
      const updated = storage.getRequestById(request.id);
      if (updated) {
        setRequest(updated);
      }
      setSelectionFeedback('Cotação selecionada como vencedora com sucesso!');
      setTimeout(() => setSelectionFeedback(''), 4500);
      onStatusChanged();
    } else {
      setActionError('Não foi possível selecionar esta cotação.');
    }
  };

  const handleApprove = () => {
    setActionError('');
    const success = storage.approveRequestByManager(request.id, currentUser, managerNotes);
    if (success) {
      onStatusChanged();
    } else {
      setActionError('Não foi possível aprovar a solicitação.');
    }
  };

  const handleReject = () => {
    if (!managerNotes.trim()) {
      setActionError('O motivo da reprovação é obrigatório. Por favor, informe a justificativa.');
      setShowRejectForm(true);
      return;
    }
    const success = storage.rejectRequestByManager(request.id, currentUser, managerNotes.trim());
    if (success) {
      onStatusChanged();
    } else {
      setActionError('Não foi possível reprovar a solicitação.');
    }
  };

  const resolveActiveApproverName = (): ApproverName => {
    if (currentStep === 'Fernando' || currentStep === 'Eduardo' || currentStep === 'Luiz') {
      return currentStep;
    }
    return detectedApprover || 'Fernando';
  };

  const handleApproverApprove = () => {
    const approverToUse = resolveActiveApproverName();
    const success = storage.approveByApprover(request.id, approverToUse, currentUser, approverNotes);
    if (success) {
      onStatusChanged();
    } else {
      setActionError('Não foi possível aprovar.');
    }
  };

  const handleApproverReject = () => {
    if (!approverNotes.trim()) {
      setActionError('Para reprovar, é obrigatório preencher a justificativa.');
      return;
    }
    const approverToUse = resolveActiveApproverName();
    const success = storage.rejectByApprover(request.id, approverToUse, currentUser, approverNotes.trim());
    if (success) {
      onStatusChanged();
    } else {
      setActionError('Não foi possível reprovar.');
    }
  };

  // Steps for visual tracking
  const steps = [
    { label: 'Solicitado', done: true, date: formatDate(request.createdAt) },
    { 
      label: 'Aprovação Gerente', 
      done: request.managerApprovalStatus === 'aprovado',
      date: request.managerApprovedAt ? formatDate(request.managerApprovedAt) : 'Pendente' 
    },
    { 
      label: 'Em Cotação', 
      done: statusInfo.step >= 3,
      date: statusInfo.step >= 3 ? 'Em análise' : '-' 
    },
    { 
      label: 'Aprovadores', 
      done: isApprovalChainCompleted(request.approvals),
      date: isApprovalChainCompleted(request.approvals)
        ? 'Aprovado' 
        : request.approvals?.currentApprover === 'reprovado' 
        ? 'Reprovado' 
        : request.approvals 
        ? `Na vez de ${request.approvals.currentApprover}` 
        : '-' 
    },
    { 
      label: 'Compra Realizada', 
      done: statusInfo.step >= 5,
      date: request.purchaseDate ? formatDate(request.purchaseDate) : '-' 
    },
    { 
      label: 'Recebido Completo', 
      done: statusInfo.step >= 6,
      date: request.purchaseStatus === 'entrega_parcial'
        ? 'Entrega Parcial'
        : request.purchaseStatus === 'entregue' && request.deliveryReceivedAt
          ? formatDate(request.deliveryReceivedAt)
          : request.expectedDeliveryDate
            ? formatDate(request.expectedDeliveryDate)
            : '-' 
    },
  ];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6">
      <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[92dvh]">
        
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-wrap">
            <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-md bg-slate-800 text-white shadow-xs shrink-0">
              {request.code}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${sectorColor.badge}`}>
                  Setor: {request.sector}
                </span>

                {request.project && (
                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shadow-2xs ${getProjectColor(request.project).badge}`}>
                    Projeto: {request.project}
                  </span>
                )}

                {/* Badge de Liberação para Compra após Aprovação */}
                <span 
                  id={`modal-badge-liberacao-${request.id}`}
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border flex items-center gap-1 shadow-2xs ${releaseInfo.badgeClass}`}
                  title={releaseInfo.description}
                >
                  {releaseInfo.isReleased ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  ) : releaseInfo.status !== 'aguardando_alcada' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  ) : null}
                  <span>{releaseInfo.badgeLabel}</span>
                </span>

                {releaseInfo.status !== 'aguardando_alcada' && request.purchaseStatus !== 'em_aprovacao' && (
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${statusInfo.bgClass} ${statusInfo.colorClass} ${statusInfo.borderClass}`}>
                    {statusInfo.label}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Criado em {formatDateTime(request.createdAt)} por <strong>{request.requesterName}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          
          {/* BANNER PROMINENTE: Liberação para Compra após Aprovação */}
          {releaseInfo.isReleased ? (
            <div 
              id="order-details-liberada-banner"
              className="p-4 bg-emerald-50 border-2 border-emerald-300 rounded-2xl flex items-center justify-between gap-3 text-emerald-950 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-900">
                      SOLICITAÇÃO LIBERADA PARA COMPRA APÓS APROVAÇÃO
                    </span>
                  </div>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    {releaseInfo.description} O setor de compras está autorizado a formalizar o pedido e realizar o faturamento.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div 
              id="order-details-bloqueada-banner"
              className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl flex items-center justify-between gap-3 text-amber-950 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-amber-900">
                      ATENÇÃO: SOLICITAÇÃO AINDA NÃO LIBERADA PARA COMPRA
                    </span>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950 border border-amber-400">
                      {releaseInfo.badgeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-amber-800 mt-0.5">
                    {releaseInfo.description}
                  </p>
                </div>
              </div>
            </div>
          )}
          
          {/* Main Title & Priority */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 leading-snug">
                {request.title}
              </h2>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-medium">
                  {request.items && request.items.length > 1
                    ? `Total: ${request.items.length} itens (${request.quantity} ${request.unit})`
                    : `Quantidade: ${request.quantity} ${request.unit}`}
                </span>
                <span className="text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded capitalize">
                  Prioridade: <strong>{request.priority}</strong>
                </span>
              </div>
            </div>

            {/* Quick Action Button for Purchasing if Buyer is viewing */}
            {isPurchasingUser && onOpenPurchasingEdit && (
              <button
                type="button"
                disabled={isBlockedByManager}
                onClick={() => {
                  if (!isBlockedByManager) {
                    onOpenPurchasingEdit(request);
                  }
                }}
                title={
                  request.managerApprovalStatus === 'pendente'
                    ? 'Disponível somente após aprovação do gestor do setor'
                    : request.managerApprovalStatus === 'reprovado'
                    ? 'Solicitação reprovada pelo gestor'
                    : undefined
                }
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-colors ${
                  isBlockedByManager
                    ? 'bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed opacity-75'
                    : 'bg-cyan-700 hover:bg-cyan-800 text-white cursor-pointer'
                }`}
              >
                {isBlockedByManager ? <Lock className="w-3.5 h-3.5" /> : <DollarSign className="w-3.5 h-3.5" />}
                Gerenciar Pedido & Valor
              </button>
            )}
          </div>

          {/* Progress Timeline */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
              Linha do Tempo da Solicitação
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              {steps.map((step, idx) => (
                <div key={idx} className="flex flex-col items-center text-center">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    step.done 
                      ? 'bg-emerald-600 text-white shadow-xs' 
                      : 'bg-slate-200 text-slate-500'
                  }`}>
                    {step.done ? <Check className="w-4 h-4" /> : idx + 1}
                  </div>
                  <span className={`text-[11px] mt-1.5 font-medium leading-tight ${
                    step.done ? 'text-slate-900 font-bold' : 'text-slate-400'
                  }`}>
                    {step.label}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5">
                    {step.date}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Ação destacada para o Solicitante confirmar recebimento (visível no topo sem precisar rolar) */}
          {canRegisterDeliveryReceipt(request, currentUser) && (
            <div
              id={`modal-confirm-receipt-banner-${request.id}`}
              className={`p-4 rounded-xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
                request.purchaseStatus === 'entrega_parcial'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {request.purchaseStatus === 'entrega_parcial' ? (
                  <PackageOpen className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <PackageCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider">
                    {request.purchaseStatus === 'entrega_parcial'
                      ? 'Entrega Parcial em andamento'
                      : 'Confirmação de Recebimento de Materiais'}
                  </div>
                  <p className="text-xs opacity-90 mt-0.5">
                    {request.purchaseStatus === 'entrega_parcial'
                      ? 'Quando o restante dos materiais chegar, confirme o Recebido Completo (ou atualize a observação parcial).'
                      : 'Os materiais já chegaram? Registre como Entrega Parcial (com observação) ou Recebido Completo.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className={`px-4 py-2 text-xs font-bold rounded-xl text-white shadow-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                  request.purchaseStatus === 'entrega_parcial'
                    ? 'bg-amber-500 hover:bg-amber-600'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {request.purchaseStatus === 'entrega_parcial' ? (
                  <>
                    <PackageOpen className="w-4 h-4" />
                    <span>Atualizar Recebimento</span>
                  </>
                ) : (
                  <>
                    <PackageCheck className="w-4 h-4" />
                    <span>Registrar Recebimento</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Value Reflected Card - KEY REQUIREMENT FROM USER PROMPT */}
          <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                  <DollarSign className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
                    Valor da Compra (Definido por Compras)
                  </h3>
                  <p className="text-[11px] text-emerald-700">
                    Refletido diretamente ao solicitante e computado no orçamento do setor
                  </p>
                </div>
              </div>

              {request.totalPrice !== undefined && request.totalPrice > 0 ? (
                <div className="text-right">
                  <div className="text-xl font-extrabold text-emerald-900 tracking-tight">
                    {formatCurrency(request.totalPrice)}
                  </div>
                  <span className="text-[11px] text-emerald-700 font-medium">
                    Valor total faturado
                  </span>
                </div>
              ) : (
                <div className="text-xs font-semibold px-2.5 py-1 bg-amber-100 text-amber-900 rounded-lg border border-amber-300 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Aguardando Cotação
                </div>
              )}
            </div>

            {/* Financial Breakdown if filled */}
            {request.totalPrice !== undefined && request.totalPrice > 0 && (
              <div className="pt-3 mt-2 border-t border-emerald-200/80 space-y-2">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[11px] text-emerald-800">Frete / Encargos:</span>
                    <div className="font-semibold text-emerald-950">{formatCurrency(request.shippingCost || 0)}</div>
                  </div>
                  <div>
                    <span className="text-[11px] text-emerald-800">Fornecedor:</span>
                    <div className="font-semibold text-emerald-950 truncate" title={request.supplier}>{request.supplier || 'Não informado'}</div>
                  </div>
                </div>

                {/* Forma de Pagamento, Prazo de Pagamento & Prazo de Entrega */}
                {(request.paymentMethod || request.paymentTerms || request.deliveryDeadline) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-emerald-200/60 text-xs">
                    {request.paymentMethod && (
                      <div className="flex items-center gap-1.5 text-emerald-950 bg-emerald-100/70 px-2.5 py-1.5 rounded-lg border border-emerald-300">
                        <Wallet className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                        <span>Forma: <strong>{request.paymentMethod}</strong></span>
                      </div>
                    )}
                    {request.paymentTerms && (
                      <div className="flex items-center gap-1.5 text-emerald-950 bg-emerald-100/70 px-2.5 py-1.5 rounded-lg border border-emerald-300">
                        <CreditCard className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                        <span>Prazo Pagto: <strong>{request.paymentTerms}</strong></span>
                      </div>
                    )}
                    {request.deliveryDeadline && (
                      <div className="flex items-center gap-1.5 text-emerald-950 bg-emerald-100/70 px-2.5 py-1.5 rounded-lg border border-emerald-300">
                        <Clock className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                        <span>Prazo Entrega: <strong>{request.deliveryDeadline}</strong></span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Description and Items Breakdown */}
          <div className="space-y-4">
            {request.items && request.items.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-indigo-600" />
                    Itens Solicitados ({request.items.length})
                    {(request.purchaseStatus === 'entrega_parcial' || request.purchaseStatus === 'entregue') && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border normal-case ${
                          request.purchaseStatus === 'entregue'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-amber-100 text-amber-900 border-amber-300'
                        }`}
                      >
                        {request.purchaseStatus === 'entregue'
                          ? `${request.items.length}/${request.items.length} recebidos`
                          : `${request.items.filter(i => i.received).length}/${request.items.length} recebidos`}
                      </span>
                    )}
                  </h4>
                  <span className="text-xs text-slate-500 font-medium">
                    Total: <strong>{request.quantity} {request.unit}</strong>
                  </span>
                </div>

                <div className="space-y-2.5">
                  {request.items.map((item, idx) => {
                    const isItemReceived = request.purchaseStatus === 'entregue' || Boolean(item.received);
                    const isItemPendingPartial = request.purchaseStatus === 'entrega_parcial' && !isItemReceived;
                    return (
                    <div 
                      key={item.id || idx}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        isItemReceived
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : isItemPendingPartial
                          ? 'bg-amber-50/40 border-amber-200'
                          : 'bg-slate-50/90 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <span className={`shrink-0 w-6 h-6 rounded-lg font-bold text-xs flex items-center justify-center mt-0.5 ${
                            isItemReceived
                              ? 'bg-emerald-600 text-white'
                              : 'bg-indigo-100 text-indigo-700'
                          }`}>
                            {isItemReceived ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h5 className="text-sm font-bold text-slate-900 leading-snug">
                                {item.name}
                              </h5>
                              {isItemReceived && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 inline-flex items-center gap-1">
                                  <Check className="w-3 h-3" />
                                  Recebido{item.receivedAt ? ` (${formatDate(item.receivedAt)})` : ''}
                                </span>
                              )}
                              {isItemPendingPartial && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  Aguardando entrega
                                </span>
                              )}
                            </div>
                            {item.description && (
                              <p className="text-xs text-slate-600 mt-1 whitespace-pre-line leading-relaxed">
                                {item.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <span className="inline-block px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 shadow-2xs">
                            {item.quantity} {item.unit}
                          </span>
                        </div>
                      </div>

                      {item.linkUrl && (
                        <div className="mt-2.5 pt-2 border-t border-slate-200/60 pl-8.5">
                          <a
                            href={item.linkUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 font-medium hover:underline break-all"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>Link de Referência do Item</span>
                          </a>
                        </div>
                      )}
                    </div>
                  );
                  })}
                </div>
              </div>
            ) : (
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  Descrição do Item
                </h4>
                <p className="text-sm text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-200 whitespace-pre-line leading-relaxed">
                  {request.description}
                </p>
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                Motivo / Justificativa da Compra
              </h4>
              <p className="text-sm text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-200 whitespace-pre-line leading-relaxed">
                {request.reason}
              </p>
            </div>

            {/* Reference Link (for legacy single-item requests without items array) */}
            {(!request.items || request.items.length === 0) && request.linkUrl && (
              <div>
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                  Link de Referência
                </h4>
                <a
                  href={request.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-lg font-medium hover:bg-indigo-100 transition-colors break-all"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>{request.linkUrl}</span>
                </a>
              </div>
            )}
          </div>

          {/* COTAÇÕES E ORÇAMENTOS REGISTRADOS PELA CENTRAL DE COMPRAS */}
          {((request.quotes && request.quotes.length > 0) || (request.items && request.items.some(i => i.quotes && i.quotes.length > 0))) && (
            <div className="p-4 rounded-xl border border-cyan-200 bg-cyan-50/50 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-cyan-950 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-cyan-700" />
                    {isApproved
                      ? 'Orçamento Aprovado da Solicitação'
                      : isQuoteLockedByFirstApprover
                        ? 'Orçamento Escolhido pelo 1º Aprovador (Fernando)'
                        : 'Orçamentos & Cotações Realizadas por Compras'}
                  </span>
                  {isApproved ? (
                    <p className="text-[11px] text-emerald-800 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Cotação homologada e 100% aprovada pela diretoria para emissão do pedido.
                    </p>
                  ) : isQuoteLockedByFirstApprover ? (
                    <p className="text-[11px] text-emerald-800 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Opção já definida pelo 1º aprovador (Fernando). Demais cotações ocultadas para esta etapa.
                    </p>
                  ) : canSelectQuote ? (
                    <p className="text-[11px] text-cyan-800 font-medium">
                      O aprovador pode clicar na cotação desejada para defini-la como a <span className="font-bold underline text-cyan-950">vencedora</span> do pedido.
                    </p>
                  ) : null}
                </div>
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full self-start sm:self-auto ${
                  showOnlySelectedQuote ? 'bg-emerald-200 text-emerald-900 border border-emerald-300' : 'bg-cyan-200 text-cyan-900'
                }`}>
                  {isApproved
                    ? 'Aprovado & Homologado'
                    : isQuoteLockedByFirstApprover
                      ? 'Escolhido por Fernando'
                      : 'Transparência & Compliance'}
                </span>
              </div>

              {selectionFeedback && (
                <div className="p-2.5 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center gap-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{selectionFeedback}</span>
                </div>
              )}

              {/* Se os itens têm cotações específicas */}
              {request.items && request.items.some(i => i.quotes && i.quotes.length > 0) ? (
                <div className="space-y-3">
                  {request.items.map((it, idx) => {
                    const itemQuotesToRender = showOnlySelectedQuote
                      ? (it.quotes?.filter(q => q.selected).length ? it.quotes.filter(q => q.selected) : (it.quotes?.[0] ? [it.quotes[0]] : []))
                      : (it.quotes || []);

                    return (
                      <div key={it.id || idx} className="bg-white p-3 rounded-lg border border-cyan-200 text-xs space-y-2">
                        <div className="font-bold text-slate-800 flex items-center justify-between">
                          <span>Item #{idx + 1}: {it.name} ({it.quantity} {it.unit})</span>
                          <span className="text-slate-500 font-normal">
                            {isApproved
                              ? '1 cotação aprovada'
                              : isQuoteLockedByFirstApprover
                                ? '1 opção escolhida'
                                : `${it.quotes?.length || 0} cotações`}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                          {itemQuotesToRender.map((q, qIdx) => (
                            <div
                              key={q.id || qIdx}
                              onClick={() => {
                                if (canSelectQuote && !q.selected) {
                                  handleSelectQuote(q.id, it.id);
                                }
                              }}
                              className={`p-2.5 rounded-lg border text-xs space-y-1 transition-all ${
                                q.selected
                                  ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-950 shadow-xs'
                                  : canSelectQuote
                                  ? 'bg-slate-50 hover:bg-cyan-50/40 border-slate-200 hover:border-cyan-400 text-slate-700 cursor-pointer hover:shadow-xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold truncate text-slate-900">{q.supplier}</span>
                                {q.selected ? (
                                  <span className="text-[10px] bg-emerald-200 text-emerald-900 px-1.5 py-0.5 rounded font-black flex items-center gap-0.5 shrink-0">
                                    <Award className="w-3 h-3 text-emerald-700" />
                                    {isApproved ? 'Aprovado' : 'Vencedor'}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-400 shrink-0">Opção #{qIdx + 1}</span>
                                )}
                              </div>
                              <div className="font-bold text-sm text-slate-900">
                                {formatCurrency(q.totalPrice)}
                                {q.shippingCost ? <span className="text-[10px] text-slate-500 font-normal"> (Frete: {formatCurrency(q.shippingCost)})</span> : null}
                              </div>
                              {q.paymentMethod && (
                                <div className="text-[11px] text-slate-700 flex items-center gap-1">
                                  <Wallet className="w-3 h-3 text-cyan-600 shrink-0" />
                                  <span>Forma: <strong>{q.paymentMethod}</strong></span>
                                </div>
                              )}
                              {q.paymentTerms && (
                                <div className="text-[11px] text-slate-600 flex items-center gap-1">
                                  <CreditCard className="w-3 h-3 text-indigo-500 shrink-0" />
                                  <span>Prazo: <strong>{q.paymentTerms}</strong></span>
                                </div>
                              )}
                              {q.deliveryDeadline && (
                                <div className="text-[11px] text-slate-600 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                                  <span>Entrega: <strong>{q.deliveryDeadline}</strong></span>
                                </div>
                              )}
                              {(() => {
                                const quoteLink = q.linkUrl
                                  ? normalizeExternalUrl(q.linkUrl)
                                  : extractFirstUrlFromText(q.notes);
                                return quoteLink ? (
                                  <a
                                    href={quoteLink}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline pt-0.5 break-all"
                                  >
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                    <span>Link do Orçamento / Produto</span>
                                  </a>
                                ) : null;
                              })()}
                              {q.notes && (
                                <div className="text-[10px] text-slate-500 italic mt-0.5 break-words">
                                  "{q.notes}"
                                </div>
                              )}

                              {/* Botão de seleção interativo para o aprovador */}
                              {canSelectQuote && (
                                <div className="pt-2 mt-1 border-t border-slate-100">
                                  {q.selected ? (
                                    <div className="w-full py-1 px-2 rounded-md bg-emerald-100 text-emerald-800 font-bold text-center text-[11px] flex items-center justify-center gap-1">
                                      <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                                      Cotação Escolhida
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleSelectQuote(q.id, it.id);
                                      }}
                                      className="w-full py-1.5 px-2 rounded-md bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 transition-colors shadow-xs cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      Selecionar Esta Cotação
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Cotações do produto / requisição geral */
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {(showOnlySelectedQuote
                    ? (request.quotes?.filter(q => q.selected).length ? request.quotes.filter(q => q.selected) : (request.quotes?.[0] ? [request.quotes[0]] : []))
                    : (request.quotes || [])
                  ).map((q, qIdx) => (
                    <div
                      key={q.id || qIdx}
                      onClick={() => {
                        if (canSelectQuote && !q.selected) {
                          handleSelectQuote(q.id);
                        }
                      }}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 transition-all ${
                        q.selected
                          ? 'bg-emerald-50/90 border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-950 shadow-xs'
                          : canSelectQuote
                          ? 'bg-white hover:bg-cyan-50/40 border-slate-200 hover:border-cyan-400 text-slate-700 cursor-pointer hover:shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-900 truncate" title={q.supplier}>{q.supplier || 'Fornecedor s/ nome'}</span>
                        {q.selected ? (
                          <span className="text-[10px] bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full font-black flex items-center gap-0.5 shrink-0">
                            <Award className="w-3 h-3 text-emerald-700" />
                            {isApproved ? 'Aprovado' : 'Vencedor'}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 shrink-0">Orçamento #{qIdx + 1}</span>
                        )}
                      </div>

                      <div className="text-base font-extrabold text-slate-900">
                        {formatCurrency(q.totalPrice)}
                      </div>

                      {q.unitPrice ? (
                        <div className="text-[11px] text-slate-500">
                          Unit: {formatCurrency(q.unitPrice)} {q.shippingCost ? `+ Frete ${formatCurrency(q.shippingCost)}` : ''}
                        </div>
                      ) : null}

                      {q.paymentMethod && (
                        <div className="text-[11px] text-slate-700 flex items-center gap-1 pt-1 border-t border-slate-100">
                          <Wallet className="w-3 h-3 text-cyan-600 shrink-0" />
                          <span>Forma: <strong>{q.paymentMethod}</strong></span>
                        </div>
                      )}

                      {q.paymentTerms && (
                        <div className={`text-[11px] text-slate-700 flex items-center gap-1 ${q.paymentMethod ? '' : 'pt-1 border-t border-slate-100'}`}>
                          <CreditCard className="w-3 h-3 text-indigo-500 shrink-0" />
                          <span>Prazo Pagto: <strong>{q.paymentTerms}</strong></span>
                        </div>
                      )}

                      {q.deliveryDeadline && (
                        <div className="text-[11px] text-slate-700 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                          <span>Prazo Entrega: <strong>{q.deliveryDeadline}</strong></span>
                        </div>
                      )}

                      {(() => {
                        const quoteLink = q.linkUrl
                          ? normalizeExternalUrl(q.linkUrl)
                          : extractFirstUrlFromText(q.notes);
                        return quoteLink ? (
                          <a
                            href={quoteLink}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline pt-0.5 break-all"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span>Link do Orçamento / Produto</span>
                          </a>
                        ) : null;
                      })()}

                      {q.notes && (
                        <div className="text-[10px] text-slate-500 italic pt-1 break-words">
                          "{q.notes}"
                        </div>
                      )}

                      {/* Botão de Ação / Indicação para Seleção */}
                      {canSelectQuote && (
                        <div className="pt-2 mt-1 border-t border-slate-100">
                          {q.selected ? (
                            <div className="w-full py-1.5 px-2 rounded-lg bg-emerald-100 text-emerald-800 font-bold text-center text-xs flex items-center justify-center gap-1.5">
                              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                              Cotação Escolhida
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectQuote(q.id);
                              }}
                              className="w-full py-1.5 px-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Selecionar Esta Cotação
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Manager Approval Record */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 className={`w-4 h-4 ${
                  request.managerApprovalStatus === 'aprovado'
                    ? 'text-emerald-600'
                    : request.managerApprovalStatus === 'reprovado'
                    ? 'text-rose-600'
                    : 'text-amber-500'
                }`} />
                Aprovação do Gestor da Área ({request.sector})
              </span>
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${approvalInfo.badgeClass}`}>
                {approvalInfo.label}
              </span>
            </div>
            {request.managerApprovalStatus === 'reprovado' && request.managerNotes && (
              <div className="mt-3 pt-3 border-t border-rose-200/80 bg-rose-50/70 p-3 rounded-lg border border-rose-200">
                <span className="text-xs font-bold text-rose-900 block uppercase tracking-wider">
                  Motivo da Reprovação:
                </span>
                <p className="text-xs text-rose-950 mt-1 whitespace-pre-line leading-relaxed">
                  {request.managerNotes}
                </p>
                {request.managerApprovedBy && (
                  <p className="text-[11px] text-rose-700 mt-1.5 font-medium">
                    Reprovado por: <strong>{request.managerApprovedBy}</strong> {request.managerApprovedAt && `em ${formatDateTime(request.managerApprovedAt)}`}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Executive Approver Chain Record (Fernando -> Eduardo -> Luiz) */}
          {request.approvals && (
            <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-purple-700" />
                  Aprovadores
                </span>
                <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                  request.approvals.currentApprover === 'concluido'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : request.approvals.currentApprover === 'reprovado'
                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                    : 'bg-amber-100 text-amber-900 border-amber-300'
                }`}>
                  {request.approvals.currentApprover === 'concluido'
                    ? getApprovalsSummaryText(request.approvals)
                    : request.approvals.currentApprover === 'reprovado'
                    ? 'Reprovado na Alçada'
                    : `Na vez de ${request.approvals.currentApprover}`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                {/* 1. Fernando */}
                <div className={`p-2.5 rounded-lg border ${
                  request.approvals.fernando?.status === 'aprovado'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : request.approvals.fernando?.status === 'pulado'
                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                    : request.approvals.fernando?.status === 'reprovado'
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : request.approvals.currentApprover === 'Fernando'
                    ? 'bg-amber-50 border-amber-300 text-amber-950 font-semibold'
                    : 'bg-white border-slate-200 text-slate-400'
                }`}>
                  <div className="font-bold flex items-center justify-between gap-1">
                    <span>1º Fernando</span>
                    {request.approvals.fernando?.status === 'pulado' && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold uppercase">
                        Pulado
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] mt-0.5">
                    {request.approvals.fernando?.status === 'aprovado' && (
                      <span className="text-emerald-800">Aprovado {request.approvals.fernando.approvedAt && `em ${formatDate(request.approvals.fernando.approvedAt)}`}</span>
                    )}
                    {request.approvals.fernando?.status === 'pulado' && (
                      <span className="text-slate-600">{request.approvals.fernando.notes || 'Ausente — etapa pulada automaticamente'}</span>
                    )}
                    {request.approvals.fernando?.status === 'reprovado' && (
                      <span className="text-rose-800">Reprovado: {request.approvals.fernando.notes}</span>
                    )}
                    {request.approvals.currentApprover === 'Fernando' && (
                      <span className="text-amber-800">Pendente de avaliação</span>
                    )}
                    {request.approvals.fernando?.status === 'bloqueado' && (
                      <span>Aguardando</span>
                    )}
                  </div>
                </div>

                {/* 2. Eduardo */}
                <div className={`p-2.5 rounded-lg border ${
                  request.approvals.eduardo?.status === 'aprovado'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : request.approvals.eduardo?.status === 'pulado'
                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                    : request.approvals.eduardo?.status === 'reprovado'
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : request.approvals.currentApprover === 'Eduardo'
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-950 font-semibold'
                    : 'bg-white border-slate-200 text-slate-400'
                }`}>
                  <div className="font-bold flex items-center justify-between gap-1">
                    <span>2º Eduardo</span>
                    {request.approvals.eduardo?.status === 'pulado' && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold uppercase">
                        Pulado
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] mt-0.5">
                    {request.approvals.eduardo?.status === 'aprovado' && (
                      <span className="text-emerald-800">Aprovado {request.approvals.eduardo.approvedAt && `em ${formatDate(request.approvals.eduardo.approvedAt)}`}</span>
                    )}
                    {request.approvals.eduardo?.status === 'pulado' && (
                      <span className="text-slate-600">{request.approvals.eduardo.notes || 'Ausente — etapa pulada automaticamente'}</span>
                    )}
                    {request.approvals.eduardo?.status === 'reprovado' && (
                      <span className="text-rose-800">Reprovado: {request.approvals.eduardo.notes}</span>
                    )}
                    {request.approvals.currentApprover === 'Eduardo' && (
                      <span className="text-indigo-800">Pendente de avaliação</span>
                    )}
                    {request.approvals.eduardo?.status === 'bloqueado' && (
                      <span>Aguardando etapa anterior</span>
                    )}
                  </div>
                </div>

                {/* 3. Luiz */}
                <div className={`p-2.5 rounded-lg border ${
                  request.approvals.luiz?.status === 'aprovado'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : request.approvals.luiz?.status === 'pulado'
                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                    : request.approvals.luiz?.status === 'reprovado'
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : request.approvals.currentApprover === 'Luiz'
                    ? 'bg-purple-50 border-purple-300 text-purple-950 font-semibold'
                    : 'bg-white border-slate-200 text-slate-400'
                }`}>
                  <div className="font-bold flex items-center justify-between gap-1">
                    <span>3º Luiz</span>
                    {request.approvals.luiz?.status === 'pulado' && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold uppercase">
                        Pulado
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] mt-0.5">
                    {request.approvals.luiz?.status === 'aprovado' && (
                      <span className="text-emerald-800">Aprovado {request.approvals.luiz.approvedAt && `em ${formatDate(request.approvals.luiz.approvedAt)}`}</span>
                    )}
                    {request.approvals.luiz?.status === 'pulado' && (
                      <span className="text-slate-600">{request.approvals.luiz.notes || 'Ausente — etapa pulada automaticamente'}</span>
                    )}
                    {request.approvals.luiz?.status === 'reprovado' && (
                      <span className="text-rose-800">Reprovado: {request.approvals.luiz.notes}</span>
                    )}
                    {request.approvals.currentApprover === 'Luiz' && (
                      <span className="text-purple-800">Pendente de aprovação final</span>
                    )}
                    {request.approvals.luiz?.status === 'bloqueado' && (
                      <span>Aguardando etapa anterior</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Purchasing Notes and Dates (if applicable) */}
          {/* NOTAS FISCAIS ANEXADAS */}
          {request.invoices && request.invoices.length > 0 && (
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-cyan-700" />
                  Notas Fiscais Anexadas ({request.invoices.length})
                </span>
                <span className="text-[11px] text-slate-400">Anexadas por Compras</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {request.invoices.map((inv) => {
                  const ext = inv.name.split('.').pop()?.toUpperCase() || 'ARQ';
                  return (
                    <div
                      key={inv.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 font-bold text-[10px] uppercase shrink-0">
                          {ext}
                        </span>
                        <div className="truncate">
                          <span className="text-xs font-semibold text-slate-800 truncate block" title={inv.name}>
                            {inv.name}
                          </span>
                          {inv.size ? (
                            <span className="text-[10px] text-slate-400">
                              {(inv.size / 1024).toFixed(1)} KB
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <a
                        href={inv.url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 text-cyan-800 border border-slate-300 text-xs font-bold rounded-lg flex items-center gap-1 shrink-0 transition-colors shadow-2xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Visualizar / Baixar</span>
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(request.purchaseDate || request.expectedDeliveryDate) && (
            <div className="p-4 rounded-xl border border-cyan-200 bg-cyan-50/40 space-y-2">
              <div className="text-xs font-bold text-cyan-950 uppercase tracking-wider flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-cyan-700" />
                Detalhes de Faturamento e Entrega (Setor de Compras)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-cyan-950">
                {request.purchaseDate && (
                  <div>
                    <strong>Data da Compra:</strong> {formatDate(request.purchaseDate)}
                  </div>
                )}
                {request.expectedDeliveryDate && (
                  <div>
                    <strong>Previsão de Entrega:</strong> {formatDate(request.expectedDeliveryDate)}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Alerta de Pedido em Atraso (Pós-Compra) */}
          {isOrderDelayed(request) && (
            <div className="p-3.5 bg-rose-50 border-2 border-rose-300 rounded-xl space-y-1.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-black text-rose-950 uppercase tracking-wider">
                      Pedido em Atraso na Entrega
                    </h4>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 font-bold">
                      Fornecedor Atrasado
                    </span>
                  </div>
                  <p className="text-xs text-rose-800 mt-0.5">
                    Este pedido de compra já foi emitido/realizado, mas está com a entrega atrasada pelo fornecedor.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* SEÇÃO: MONITORAMENTO DE SLA (48H COMPRAS SEM ORÇAMENTO / +48H ÁREA DE APROVADORES) */}
          {approverDelayInfo.isActive ? (
            approverDelayInfo.isDelayed ? (
              <div
                id={`modal-alerta-atraso-aprovador-${request.id}`}
                className="p-4 rounded-xl border-2 border-rose-300 bg-rose-50/90 space-y-2 shadow-xs"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-black text-rose-950 uppercase tracking-wider">
                        Aprovação em atraso
                      </h4>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 font-bold">
                        +48h Excedido
                      </span>
                    </div>
                    <p className="text-xs text-rose-800 mt-0.5">
                      Esta solicitação está na área de Aprovadores há <strong>{approverDelayInfo.hoursElapsed} horas</strong> (aguardando <strong>{approverDelayInfo.currentApprover}</strong>) e ultrapassou o prazo limite de 48 horas.
                    </p>
                  </div>
                </div>
                {approverDelayInfo.receivedDate && (
                  <div className="text-[11px] text-rose-700 font-mono pl-10.5">
                    Enviado para aprovação em: {formatDateTime(approverDelayInfo.receivedDate.toISOString())}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 bg-purple-50/60 border border-purple-200 rounded-xl flex items-center justify-between text-xs text-purple-900">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-purple-600 shrink-0" />
                  <span>
                    Na área de Aprovadores há <strong>{approverDelayInfo.hoursElapsed}h</strong> — aguardando <strong>{approverDelayInfo.currentApprover}</strong> (restam <strong>{approverDelayInfo.remainingHours}h</strong> do prazo de 48h).
                  </span>
                </div>
                <span className="text-[11px] text-purple-600 font-semibold shrink-0">SLA Aprovadores: 48 horas</span>
              </div>
            )
          ) : delayInfo.isDelayed ? (
            <div 
              id={`modal-alerta-atraso-${request.id}`}
              className="p-4 rounded-xl border-2 border-rose-300 bg-rose-50/90 space-y-2 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-black text-rose-950 uppercase tracking-wider">
                      Solicitação em atraso
                    </h4>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 font-bold">
                      +48h Excedido
                    </span>
                  </div>
                  <p className="text-xs text-rose-800 mt-0.5">
                    Esta solicitação foi recebida pelo Setor de Compras há <strong>{delayInfo.hoursElapsed} horas</strong> e ultrapassou o prazo limite de 48 horas sem preenchimento de orçamento.
                  </p>
                </div>
              </div>
              {request.managerApprovedAt && (
                <div className="text-[11px] text-rose-700 font-mono pl-10.5">
                  Recebimento registrado em: {formatDateTime(request.managerApprovedAt)}
                </div>
              )}
            </div>
          ) : (
            !hasQuoteBudget &&
            request.managerApprovalStatus === 'aprovado' && 
            request.purchaseStatus !== 'compra_realizada' && 
            request.purchaseStatus !== 'pedido_emitido' &&
            request.purchaseStatus !== 'em_transito' &&
            request.purchaseStatus !== 'entregue' && 
            request.purchaseStatus !== 'cancelado' && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>
                    Solicitação recebida em Compras há <strong>{delayInfo.hoursElapsed}h</strong> aguardando orçamento (dentro do prazo limite de 48h).
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">SLA Compras: 48 horas</span>
              </div>
            )
          )}

          {/* Pending Approval Action Box for the Manager of this Sector */}
          {canApprove && (
            <div className="p-4 rounded-xl border-2 border-indigo-200 bg-indigo-50/50 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-indigo-600 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-indigo-950 uppercase tracking-wider">
                    Ação Necessária: Avaliação Gerencial
                  </h4>
                  <p className="text-xs text-indigo-800">
                    Como gestor de <strong>{request.sector}</strong>, aprove ou recuse esta solicitação para encaminhamento a Compras.
                  </p>
                </div>
              </div>

              {actionError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              {showRejectForm ? (
                <div className="p-3.5 bg-rose-50/90 border-2 border-rose-300 rounded-xl space-y-3 animate-in fade-in">
                  <div className="flex items-center gap-2 text-rose-950 font-bold text-xs uppercase tracking-wider">
                    <XCircle className="w-4 h-4 text-rose-600" />
                    <span>Justificativa da Reprovação (Obrigatória)</span>
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={managerNotes}
                    onChange={(e) => {
                      setManagerNotes(e.target.value);
                      if (actionError) setActionError('');
                    }}
                    placeholder="Informe obrigatoriamente o motivo da reprovação desta solicitação..."
                    className="w-full px-3 py-2 text-xs bg-white border border-rose-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-rose-500 outline-hidden resize-none"
                    autoFocus
                  />
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowRejectForm(false);
                        setActionError('');
                      }}
                      className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200/60 rounded-lg font-medium cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      id="confirm-reject-button"
                      onClick={handleReject}
                      className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      Confirmar Reprovação
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-indigo-950 mb-1">
                      Parecer ou Observação do Gestor (Opcional para aprovação)
                    </label>
                    <input
                      type="text"
                      value={managerNotes}
                      onChange={(e) => setManagerNotes(e.target.value)}
                      placeholder="ex: Aprovado conforme cotação ou Verba autorizada..."
                      className="w-full px-3 py-1.5 text-xs bg-white border border-indigo-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden"
                    />
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      id="approve-request-button"
                      onClick={handleApprove}
                      className="flex-1 py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Aprovar e Enviar para Compras
                    </button>
                    <button
                      id="reject-request-button"
                      onClick={() => {
                        setShowRejectForm(true);
                        setActionError('');
                      }}
                      className="py-2 px-4 bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      Reprovar Solicitação
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Executive Approver Decision Section */}
          {canApproverAct && (
            <div className="p-4 rounded-xl border border-purple-300 bg-purple-50/80 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-purple-950 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-purple-700" />
                  Ação de Aprovação da Diretoria: Na vez de <strong>{currentStep}</strong>
                </span>
                <span className="text-slate-500 text-[11px]">
                  (Obrigatório motivo para reprovação)
                </span>
              </div>

              {actionError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-purple-950 mb-1">
                  Parecer ou Observação do Aprovador ({currentStep})
                </label>
                <input
                  type="text"
                  value={approverNotes}
                  onChange={(e) => {
                    setApproverNotes(e.target.value);
                    if (actionError) setActionError('');
                  }}
                  placeholder={`Parecer de ${currentStep} (ex: Cotação homologada / Fluxo financeiro ok)...`}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-purple-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-purple-500 outline-hidden"
                />
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleApproverApprove}
                  className="flex-1 py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {currentStep === 'Luiz' ? 'Conceder Aprovação Final (100%)' : `Aprovar como ${currentStep}`}
                </button>
                <button
                  type="button"
                  onClick={handleApproverReject}
                  className="py-2 px-4 bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  Reprovar Pedido
                </button>
              </div>
            </div>
          )}

          {/* Registro de Recebimento de Materiais (Parcial / Recebido Completo) */}
          {(request.purchaseStatus === 'entrega_parcial' ||
            (request.purchaseStatus === 'entregue' && (request.deliveryReceiptNotes || request.deliveryReceivedBy))) && (
            <div
              className={`p-4 rounded-xl border space-y-1.5 ${
                request.purchaseStatus === 'entrega_parcial'
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                  {request.purchaseStatus === 'entrega_parcial' ? (
                    <PackageOpen className="w-4 h-4 text-amber-700 shrink-0" />
                  ) : (
                    <PackageCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  )}
                  <span>
                    {request.purchaseStatus === 'entrega_parcial'
                      ? 'Entrega Parcial Registrada pelo Solicitante'
                      : 'Recebido Completo Confirmado'}
                  </span>
                </div>
                {request.deliveryReceivedAt && (
                  <span className="text-[11px] font-medium opacity-80">
                    {formatDateTime(request.deliveryReceivedAt)}
                  </span>
                )}
              </div>
              {request.deliveryReceivedBy && (
                <div className="text-xs">
                  Registrado por: <strong>{request.deliveryReceivedBy}</strong>
                </div>
              )}
              {request.deliveryReceiptNotes && (
                <div className="text-xs bg-white/80 border border-black/10 rounded-lg p-2.5 whitespace-pre-line">
                  {request.deliveryReceiptNotes}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <span>Código: <strong className="font-mono text-slate-700">{request.code}</strong></span>
            {currentUser.role === 'master' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                Privilégio Master Ativo
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {canRegisterDeliveryReceipt(request, currentUser) && (
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 text-white cursor-pointer ${
                  request.purchaseStatus === 'entrega_parcial'
                    ? 'bg-amber-500 hover:bg-amber-600'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {request.purchaseStatus === 'entrega_parcial' ? (
                  <>
                    <PackageOpen className="w-3.5 h-3.5" />
                    <span>Atualizar Recebimento</span>
                  </>
                ) : (
                  <>
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>Registrar Recebimento</span>
                  </>
                )}
              </button>
            )}
            {onDeleteRequest && (
              <button
                type="button"
                onClick={() => onDeleteRequest(request)}
                className="px-3 py-1.5 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 hover:border-rose-600 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Excluir permanentemente esta solicitação (Modo DEV / Master)"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Apagar (DEV)</span>
              </button>
            )}
            {isPurchasingUser && onOpenPurchasingEdit && (
              <button
                type="button"
                disabled={isBlockedByManager}
                onClick={() => {
                  if (!isBlockedByManager) {
                    onOpenPurchasingEdit(request);
                  }
                }}
                title={
                  request.managerApprovalStatus === 'pendente'
                    ? 'Disponível somente após aprovação do gestor do setor'
                    : request.managerApprovalStatus === 'reprovado'
                    ? 'Solicitação reprovada pelo gestor'
                    : undefined
                }
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 ${
                  isBlockedByManager
                    ? 'bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed opacity-75'
                    : 'bg-cyan-700 hover:bg-cyan-800 text-white cursor-pointer'
                }`}
              >
                {isBlockedByManager ? <Lock className="w-3.5 h-3.5" /> : <DollarSign className="w-3.5 h-3.5" />}
                <span>Atualizar Cotação / Pedido</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>

      </div>

      {showReceiptModal && (
        <DeliveryReceiptModal
          request={request}
          currentUser={currentUser}
          onClose={() => setShowReceiptModal(false)}
          onConfirmed={() => {
            setShowReceiptModal(false);
            const updated = storage.getRequestById(request.id);
            if (updated) {
              setRequest(updated);
            }
            onStatusChanged();
          }}
        />
      )}
    </div>
  );
};
