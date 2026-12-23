import React, { useState, useMemo } from 'react';
import { User, PurchaseRequest, ApproverName, APPROVAL_CHAIN, ProductQuote } from '../types';
import { storage, canRegisterDeliveryReceipt } from '../storage';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  getSectorColor,
  getProjectColor,
  getApproverFromUser,
  getPurchaseStatusInfo,
  isApprovalChainCompleted,
  hasFirstActiveApproverDecided,
  getFirstActiveApproverName,
  getApprovalsSummaryText,
  getApproverDelayInfo,
  isPurchaseCompletedForBilling,
  normalizeExternalUrl,
  extractFirstUrlFromText
} from '../utils';
import { 
  ShieldCheck, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Lock, 
  ArrowRight, 
  DollarSign, 
  Search, 
  Filter, 
  Building2, 
  Layers, 
  BarChart3, 
  FileText, 
  AlertCircle,
  Eye,
  Check,
  Send,
  AlertTriangle,
  Award,
  Calendar,
  CalendarRange,
  RotateCcw,
  CreditCard,
  Wallet,
  Plus,
  Users,
  X,
  Package,
  ExternalLink,
  SkipForward,
  PackageCheck,
  PackageOpen
} from 'lucide-react';
import { DeliveryReceiptModal } from './DeliveryReceiptModal';

const dedupeListText = (raw?: string, sep: string = ' | '): string => {
  if (!raw) return '';
  const parts = raw
    .split(/\s*[|,]\s*/)
    .map(p => p.trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).join(sep);
};

const MONTHS_LIST = [
  { value: 1, label: 'Janeiro' },
  { value: 2, label: 'Fevereiro' },
  { value: 3, label: 'Março' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Maio' },
  { value: 6, label: 'Junho' },
  { value: 7, label: 'Julho' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Setembro' },
  { value: 10, label: 'Outubro' },
  { value: 11, label: 'Novembro' },
  { value: 12, label: 'Dezembro' },
];

interface ApproversViewProps {
  currentUser: User;
  onSelectRequest: (req: PurchaseRequest) => void;
  requestsVersion: number;
  onOpenNewRequest?: () => void;
  onOpenManageUsers?: () => void;
}

export const ApproversView: React.FC<ApproversViewProps> = ({
  currentUser,
  onSelectRequest,
  requestsVersion,
  onOpenNewRequest,
  onOpenManageUsers,
}) => {
  // Determine if the logged-in user is one of the 3 approvers or Master
  const detectedApprover = getApproverFromUser(currentUser);
  const isMaster = currentUser.role === 'master';

  const [activeTab, setActiveTab] = useState<'minha_vez' | 'esteira' | 'aprovados' | 'reprovados' | 'meu_setor'>('minha_vez');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState<string>('todos');
  
  // Note input states for approval/rejection
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({});
  const [rejectionModalReq, setRejectionModalReq] = useState<PurchaseRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionSuccessMsg, setActionSuccessMsg] = useState('');

  // Manager rejection modal state (when approving/rejecting as Sector Manager)
  const [managerRejectionModalReq, setManagerRejectionModalReq] = useState<PurchaseRequest | null>(null);
  const [managerRejectionReason, setManagerRejectionReason] = useState('');
  const [receiptModalReq, setReceiptModalReq] = useState<PurchaseRequest | null>(null);

  // Fetch all requests and absence config
  const allRequests = useMemo(() => {
    return storage.getAllRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const approverAbsence = useMemo(() => {
    return storage.getApproverAbsenceConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  // Filter requests that have been created or sent to approvers
  const approverPipelineRequests = useMemo(() => {
    return allRequests.filter(r => Boolean(r.approvals) || r.purchaseStatus === 'em_aprovacao');
  }, [allRequests]);

  // Current approver role (from logged in user)
  const currentApproverRole: ApproverName | null = detectedApprover;

  // Requests currently waiting for this specific approver
  const myQueueRequests = useMemo(() => {
    if (!currentApproverRole) {
      // If "Todos" perspective and not an approver, show all currently pending someone
      return approverPipelineRequests.filter(
        r => r.purchaseStatus === 'em_aprovacao' && r.approvals && r.approvals.currentApprover !== 'concluido' && r.approvals.currentApprover !== 'reprovado'
      );
    }
    return approverPipelineRequests.filter(
      r => r.purchaseStatus === 'em_aprovacao' && r.approvals?.currentApprover === currentApproverRole
    );
  }, [approverPipelineRequests, currentApproverRole]);

  // Statistics & Metrics for Approvers Dashboard
  const metrics = useMemo(() => {
    const totalInPipeline = approverPipelineRequests.filter(
      r => r.purchaseStatus === 'em_aprovacao' && r.approvals?.currentApprover !== 'concluido' && r.approvals?.currentApprover !== 'reprovado'
    );

    const waitingFernando = approverPipelineRequests.filter(r => r.approvals?.currentApprover === 'Fernando');
    const waitingEduardo = approverPipelineRequests.filter(r => r.approvals?.currentApprover === 'Eduardo');
    const waitingLuiz = approverPipelineRequests.filter(r => r.approvals?.currentApprover === 'Luiz');
    const fullyApproved = approverPipelineRequests.filter(
      r => isApprovalChainCompleted(r.approvals)
    );
    const reproved = approverPipelineRequests.filter(
      r => r.purchaseStatus === 'reprovado_aprovadores' || r.approvals?.currentApprover === 'reprovado'
    );

    const totalValueInPipeline = totalInPipeline.reduce((acc, r) => acc + (r.totalPrice || 0), 0);
    const myQueueTotalValue = myQueueRequests.reduce((acc, r) => acc + (r.totalPrice || 0), 0);
    const fullyApprovedTotalValue = fullyApproved.reduce((acc, r) => acc + (r.totalPrice || 0), 0);

    return {
      totalInPipelineCount: totalInPipeline.length,
      totalValueInPipeline,
      myQueueCount: myQueueRequests.length,
      myQueueTotalValue,
      waitingFernandoCount: waitingFernando.length,
      waitingFernandoValue: waitingFernando.reduce((acc, r) => acc + (r.totalPrice || 0), 0),
      waitingEduardoCount: waitingEduardo.length,
      waitingEduardoValue: waitingEduardo.reduce((acc, r) => acc + (r.totalPrice || 0), 0),
      waitingLuizCount: waitingLuiz.length,
      waitingLuizValue: waitingLuiz.reduce((acc, r) => acc + (r.totalPrice || 0), 0),
      fullyApprovedCount: fullyApproved.length,
      fullyApprovedTotalValue,
      reprovedCount: reproved.length,
      approvalRate: (fullyApproved.length + reproved.length) > 0 
        ? Math.round((fullyApproved.length / (fullyApproved.length + reproved.length)) * 100) 
        : 100,
    };
  }, [approverPipelineRequests, myQueueRequests]);

  // Analytics Filter States (Acompanhamento Mensal, Anual e Seleção de Datas)
  const [analyticsPeriod, setAnalyticsPeriod] = useState<'mensal' | 'anual' | 'personalizado' | 'todos'>('mensal');
  const [analyticsViewMode, setAnalyticsViewMode] = useState<'setor' | 'evolucao'>('setor');
  
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear() || 2026);
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1 || 9);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Available years from requests
  const availableYears = useMemo(() => {
    const years = new Set<number>([2024, 2025, 2026, 2027]);
    approverPipelineRequests.forEach(r => {
      const raw = r.approvals?.sentToApproversAt || r.purchaseDate || r.createdAt;
      if (raw) {
        const d = new Date(raw);
        if (!isNaN(d.getFullYear())) {
          years.add(d.getFullYear());
        }
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [approverPipelineRequests]);

  // Helper to retrieve request reference date
  const getRequestDate = (r: PurchaseRequest): Date | null => {
    const raw = r.approvals?.sentToApproversAt || r.purchaseDate || r.createdAt;
    if (!raw) return null;
    const d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  };

  // Requests filtered for the analytics dashboard by selected period / dates
  const filteredAnalyticsRequests = useMemo(() => {
    return approverPipelineRequests.filter(r => {
      const d = getRequestDate(r);
      if (!d) return true;

      if (analyticsPeriod === 'mensal') {
        return d.getFullYear() === selectedYear && (d.getMonth() + 1) === selectedMonth;
      }
      if (analyticsPeriod === 'anual') {
        return d.getFullYear() === selectedYear;
      }
      if (analyticsPeriod === 'personalizado') {
        if (startDate) {
          const start = new Date(startDate + 'T00:00:00');
          if (d < start) return false;
        }
        if (endDate) {
          const end = new Date(endDate + 'T23:59:59');
          if (d > end) return false;
        }
        return true;
      }
      return true; // 'todos'
    });
  }, [approverPipelineRequests, analyticsPeriod, selectedYear, selectedMonth, startDate, endDate]);

  // Chart Data 1: Value by Requesting Sector in the selected period (exclui reprovados e cancelados)
  const sectorSpendData = useMemo(() => {
    const map: Record<string, { sector: string; total: number; count: number }> = {};
    filteredAnalyticsRequests.forEach(r => {
      if (
        r.purchaseStatus === 'cancelado' ||
        r.purchaseStatus === 'reprovado_aprovadores' ||
        r.approvals?.currentApprover === 'reprovado'
      ) {
        return;
      }
      const sec = r.sector;
      if (!map[sec]) {
        map[sec] = { sector: sec, total: 0, count: 0 };
      }
      map[sec].total += (r.totalPrice || 0);
      map[sec].count += 1;
    });

    const list = Object.values(map).sort((a, b) => b.total - a.total);
    const maxVal = Math.max(...list.map(s => s.total), 1);
    const periodTotal = list.reduce((acc, s) => acc + s.total, 0);
    const periodCount = list.reduce((acc, s) => acc + s.count, 0);
    return { list, maxVal, periodTotal, periodCount };
  }, [filteredAnalyticsRequests]);

  // Lista completa de setores presentes na esteira (independente do mês do gráfico)
  const availablePipelineSectors = useMemo(() => {
    return Array.from(new Set(approverPipelineRequests.map(r => r.sector).filter(Boolean))).sort();
  }, [approverPipelineRequests]);

  // Chart Data 2: Monthly Evolution (12 months of selected year, exclui reprovados e cancelados)
  const monthlyEvolutionData = useMemo(() => {
    const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const months = monthNames.map((name, idx) => ({
      monthNumber: idx + 1,
      monthName: name,
      fullName: MONTHS_LIST[idx].label,
      total: 0,
      count: 0,
    }));

    approverPipelineRequests.forEach(r => {
      if (
        r.purchaseStatus === 'cancelado' ||
        r.purchaseStatus === 'reprovado_aprovadores' ||
        r.approvals?.currentApprover === 'reprovado'
      ) {
        return;
      }
      const d = getRequestDate(r);
      if (d && d.getFullYear() === selectedYear) {
        const m = d.getMonth();
        if (m >= 0 && m < 12) {
          months[m].total += (r.totalPrice || 0);
          months[m].count += 1;
        }
      }
    });

    const maxMonthTotal = Math.max(...months.map(m => m.total), 1);
    const yearTotal = months.reduce((acc, m) => acc + m.total, 0);
    const yearCount = months.reduce((acc, m) => acc + m.count, 0);

    return { months, maxMonthTotal, yearTotal, yearCount };
  }, [approverPipelineRequests, selectedYear]);

  // Filter requests for list view
  const filteredList = useMemo(() => {
    let list: PurchaseRequest[] = [];

    if (activeTab === 'minha_vez') {
      list = myQueueRequests;
    } else if (activeTab === 'esteira') {
      list = approverPipelineRequests.filter(
        r => r.purchaseStatus === 'em_aprovacao' && r.approvals?.currentApprover !== 'concluido' && r.approvals?.currentApprover !== 'reprovado'
      );
    } else if (activeTab === 'aprovados') {
      list = approverPipelineRequests.filter(r => isApprovalChainCompleted(r.approvals));
    } else if (activeTab === 'reprovados') {
      list = approverPipelineRequests.filter(
        r => r.purchaseStatus === 'reprovado_aprovadores' || r.approvals?.currentApprover === 'reprovado'
      );
    }

    if (sectorFilter !== 'todos') {
      list = list.filter(r => r.sector === sectorFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(r =>
        (r.code || '').toLowerCase().includes(q) ||
        (r.title || '').toLowerCase().includes(q) ||
        (r.supplier || '').toLowerCase().includes(q) ||
        (r.requesterName || '').toLowerCase().includes(q) ||
        (r.sector || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [activeTab, myQueueRequests, approverPipelineRequests, sectorFilter, searchQuery]);

  // Handler for approving
  const handleApprove = (req: PurchaseRequest, approverToUse: ApproverName) => {
    const notes = actionNotes[req.id] || '';
    const success = storage.approveByApprover(req.id, approverToUse, currentUser, notes);
    if (success) {
      setActionSuccessMsg(`Pedido ${req.code} aprovado com sucesso por ${approverToUse}!`);
      setActionNotes(prev => ({ ...prev, [req.id]: '' }));
      setTimeout(() => setActionSuccessMsg(''), 4000);
    }
  };

  // Handler for opening rejection modal
  const handleOpenRejection = (req: PurchaseRequest) => {
    setRejectionModalReq(req);
    setRejectionReason('');
  };

  // Handler for confirming rejection
  const handleConfirmRejection = () => {
    if (!rejectionModalReq || !rejectionReason.trim()) return;
    const approverToUse = rejectionModalReq.approvals?.currentApprover as ApproverName || currentApproverRole || 'Fernando';
    const success = storage.rejectByApprover(rejectionModalReq.id, approverToUse, currentUser, rejectionReason.trim());
    if (success) {
      setActionSuccessMsg(`Pedido ${rejectionModalReq.code} reprovado por ${approverToUse}. O setor de compras foi notificado.`);
      setRejectionModalReq(null);
      setRejectionReason('');
      setTimeout(() => setActionSuccessMsg(''), 4000);
    }
  };

  // Sector Data for Approvers who also act as Sector Managers (Fernando em Compras, Eduardo no Financeiro, etc.)
  const sectorRequests = useMemo(() => {
    if (!currentUser.sector) return [];
    return allRequests.filter(r => r.sector === currentUser.sector);
  }, [allRequests, currentUser.sector]);

  const pendingSectorApprovals = useMemo(() => {
    return sectorRequests.filter(r => r.managerApprovalStatus === 'pendente');
  }, [sectorRequests]);

  const sectorUsers = useMemo(() => {
    if (!currentUser.sector) return [];
    return storage.getUsers().filter(u => u.sector === currentUser.sector);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.sector, requestsVersion]);

  const totalSectorSpent = useMemo(() => {
    return sectorRequests
      .filter(r => isPurchaseCompletedForBilling(r))
      .reduce((acc, r) => acc + (r.totalPrice || 0), 0);
  }, [sectorRequests]);

  // Handler for manager approving request from their sector
  const handleManagerApprove = (req: PurchaseRequest) => {
    const notes = actionNotes[req.id] || '';
    const success = storage.approveRequestByManager(req.id, currentUser, notes);
    if (success) {
      setActionSuccessMsg(`Solicitação ${req.code} aprovada com sucesso! Encaminhada para a Central de Compras.`);
      setActionNotes(prev => ({ ...prev, [req.id]: '' }));
      setTimeout(() => setActionSuccessMsg(''), 4000);
    }
  };

  // Handler for confirming manager rejection
  const handleConfirmManagerRejection = () => {
    if (!managerRejectionModalReq || !managerRejectionReason.trim()) return;
    const success = storage.rejectRequestByManager(managerRejectionModalReq.id, currentUser, managerRejectionReason.trim());
    if (success) {
      setActionSuccessMsg(`Solicitação ${managerRejectionModalReq.code} reprovada com sucesso.`);
      setManagerRejectionModalReq(null);
      setManagerRejectionReason('');
      setTimeout(() => setActionSuccessMsg(''), 4000);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Success Notification Alert */}
      {actionSuccessMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl text-sm font-semibold flex items-center gap-2 shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      {/* Approver Header & Action Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                Alçada de Decisão & Aprovação Executiva
              </span>
              {currentApproverRole && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                  {currentApproverRole}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-1.5">
              Esteira de Aprovadores • {currentUser.name}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Avalie e aprove solicitações em cotação após envio por Compras, ou abra novas solicitações corporativas com envio direto.
            </p>
          </div>

          {onOpenNewRequest && (
            <div className="shrink-0">
              <button
                id="new-approver-request-button"
                onClick={onOpenNewRequest}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nova Solicitação de Compra</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* KPI Cards / Indicadores Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Minha Fila / Sua Vez */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {currentApproverRole ? `Fila de ${currentApproverRole} (Sua Vez)` : 'Aguardando Aprovação'}
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {metrics.myQueueCount}
            </span>
            <span className="text-xs font-medium text-slate-500">pedidos pendentes</span>
          </div>
          <div className="mt-2 text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg inline-block">
            {formatCurrency(metrics.myQueueTotalValue)} sob sua decisão
          </div>
        </div>

        {/* Card 2: Total em Tramitação na Alçada */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Total em Tramitação
            </span>
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {metrics.totalInPipelineCount}
            </span>
            <span className="text-xs font-medium text-slate-500">pedidos na esteira</span>
          </div>
          <div className="mt-2 text-xs font-bold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg inline-block">
            {formatCurrency(metrics.totalValueInPipeline)} acumulados
          </div>
        </div>

        {/* Card 3: Aprovados pela Alçada (Concluídos 3/3) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Aprovados pela Alçada
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {metrics.fullyApprovedCount}
            </span>
            <span className="text-xs font-medium text-slate-500">concluídos (3/3)</span>
          </div>
          <div className="mt-2 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg inline-block">
            {formatCurrency(metrics.fullyApprovedTotalValue)} autorizados
          </div>
        </div>

        {/* Card 4: Taxa de Aprovação / Reprovações */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Taxa de Aprovação
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-indigo-700">
              {metrics.approvalRate}%
            </span>
            <span className="text-xs font-medium text-slate-500">índice de aprovação</span>
          </div>
          <div className="mt-2 text-xs text-slate-600 flex items-center gap-1.5">
            <span className="font-semibold text-rose-600">{metrics.reprovedCount} reprovado(s)</span>
            <span className="text-slate-400">•</span>
            <span className="text-slate-500">Média SLA 18h</span>
          </div>
        </div>
      </div>

      {/* DASHBOARD ANALÍTICO COM ACOMPANHAMENTO MENSAL / ANUAL E SELEÇÃO DE DATAS */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          
          {/* Header Superior: Título + Badge de Totais do Período */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-purple-700" />
                Volume de Pedidos em Aprovação por Setor
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Acompanhamento financeiro mensal, anual e por datas das solicitações enviadas à diretoria
              </p>
            </div>
            
            {/* Resumo Rápido do Período */}
            <div className="flex items-center gap-2 bg-purple-50 text-purple-900 px-3 py-1.5 rounded-xl border border-purple-100 shrink-0">
              <DollarSign className="w-4 h-4 text-purple-700" />
              <div className="text-xs">
                <span className="font-semibold text-purple-800">Total no período: </span>
                <strong className="font-extrabold text-purple-950">{formatCurrency(sectorSpendData.periodTotal)}</strong>
                <span className="text-purple-600 ml-1">({sectorSpendData.periodCount} pedido{sectorSpendData.periodCount !== 1 ? 's' : ''})</span>
              </div>
            </div>
          </div>

          {/* Barra de Filtro de Período & Seleção de Datas */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
            
            {/* Botões de Seleção de Modalidade */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 shadow-2xs text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAnalyticsPeriod('mensal')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                  analyticsPeriod === 'mensal'
                    ? 'bg-purple-700 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Mensal</span>
              </button>

              <button
                type="button"
                onClick={() => setAnalyticsPeriod('anual')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                  analyticsPeriod === 'anual'
                    ? 'bg-purple-700 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Anual</span>
              </button>

              <button
                type="button"
                onClick={() => setAnalyticsPeriod('personalizado')}
                className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 transition-all cursor-pointer ${
                  analyticsPeriod === 'personalizado'
                    ? 'bg-purple-700 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <CalendarRange className="w-3.5 h-3.5" />
                <span>Selecionar Datas</span>
              </button>

              <button
                type="button"
                onClick={() => setAnalyticsPeriod('todos')}
                className={`px-2.5 py-1.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                  analyticsPeriod === 'todos'
                    ? 'bg-purple-700 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <span>Todos</span>
              </button>
            </div>

            {/* Controles Dinâmicos de Filtro de Acordo com a Modalidade */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              
              {/* Se Mensal: Seletores de Mês e Ano */}
              {analyticsPeriod === 'mensal' && (
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 font-medium">Mês:</span>
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(Number(e.target.value))}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 shadow-2xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    >
                      {MONTHS_LIST.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 font-medium">Ano:</span>
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(Number(e.target.value))}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 shadow-2xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    >
                      {availableYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Se Anual: Seletor de Ano */}
              {analyticsPeriod === 'anual' && (
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium">Ano de Referência:</span>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-slate-800 shadow-2xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Se Personalizado: Date inputs Data Início e Data Fim */}
              {analyticsPeriod === 'personalizado' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 font-medium">De:</span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-medium text-slate-800 shadow-2xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-slate-500 font-medium">Até:</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-medium text-slate-800 shadow-2xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                    />
                  </div>

                  {(startDate || endDate) && (
                    <button
                      type="button"
                      onClick={() => { setStartDate(''); setEndDate(''); }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-white rounded-md transition-colors"
                      title="Limpar datas"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Se Todos */}
              {analyticsPeriod === 'todos' && (
                <span className="text-slate-500 font-medium italic">
                  Todo o histórico acumulado
                </span>
              )}

            </div>
          </div>

          {/* Sub-abas de Visualização: [ Distribuição por Setor ] e [ Evolução Mensal do Ano ] */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAnalyticsViewMode('setor')}
                className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                  analyticsViewMode === 'setor'
                    ? 'bg-white text-purple-900 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gasto total no setor
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsViewMode('evolucao')}
                className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                  analyticsViewMode === 'evolucao'
                    ? 'bg-white text-purple-900 shadow-2xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Evolução Mensal ({selectedYear})
              </button>
            </div>

            <span className="text-[11px] text-slate-400 font-medium">
              {analyticsPeriod === 'mensal' && `${MONTHS_LIST.find(m => m.value === selectedMonth)?.label} / ${selectedYear}`}
              {analyticsPeriod === 'anual' && `Ano ${selectedYear}`}
              {analyticsPeriod === 'personalizado' && (startDate || endDate ? `${startDate ? formatDate(startDate) : 'Início'} até ${endDate ? formatDate(endDate) : 'Hoje'}` : 'Período personalizado')}
              {analyticsPeriod === 'todos' && 'Histórico completo'}
            </span>
          </div>

          {/* CONTEÚDO 1: Distribuição por Setor */}
          {analyticsViewMode === 'setor' && (
            <div className="pt-2">
              {sectorSpendData.list.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                  <BarChart3 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="font-semibold text-slate-600">Nenhum pedido encontrado para o período selecionado.</p>
                  <p className="text-slate-400 mt-1">Alterne o mês, o ano ou selecione outro intervalo de datas.</p>
                </div>
              ) : (
                <div className="relative pt-6 pb-2">
                  {/* Linhas de grade de referência ao fundo */}
                  <div className="absolute inset-x-0 top-12 bottom-20 flex flex-col justify-between pointer-events-none opacity-40">
                    <div className="border-b border-dashed border-slate-300 w-full" />
                    <div className="border-b border-dashed border-slate-200 w-full" />
                    <div className="border-b border-dashed border-slate-200 w-full" />
                    <div className="border-b border-slate-300 w-full" />
                  </div>

                  {/* Barras Verticais */}
                  <div className="relative flex items-end justify-around gap-3 sm:gap-6 min-h-[280px] px-2 overflow-x-auto">
                    {sectorSpendData.list.map((item) => {
                      const barHeightPct = (item.total / sectorSpendData.maxVal) * 100;
                      const sharePct =
                        sectorSpendData.periodTotal > 0
                          ? (item.total / sectorSpendData.periodTotal) * 100
                          : 0;
                      const color = getSectorColor(item.sector as any);

                      return (
                        <div 
                          key={item.sector} 
                          className="flex flex-col items-center flex-1 max-w-[150px] min-w-[95px] group"
                        >
                          {/* Valor no topo da coluna */}
                          <div className="text-center mb-2.5 transition-transform duration-200 group-hover:-translate-y-1">
                            <span className="font-extrabold text-xs sm:text-sm text-slate-900 block whitespace-nowrap">
                              {formatCurrency(item.total)}
                            </span>
                            <span className="text-[10px] font-semibold text-purple-700 bg-purple-100/80 px-2 py-0.5 rounded-full mt-0.5 inline-block">
                              {sharePct.toFixed(0)}%
                            </span>
                          </div>

                          {/* Área da Coluna Vertical */}
                          <div className="w-full h-44 sm:h-52 flex items-end justify-center">
                            <div className="w-12 sm:w-16 md:w-20 h-full flex items-end justify-center rounded-t-xl bg-slate-100/90 p-1">
                              <div
                                className="w-full rounded-t-lg bg-gradient-to-t from-purple-700 via-purple-600 to-indigo-500 transition-all duration-700 group-hover:from-purple-800 group-hover:to-indigo-600 shadow-sm"
                                style={{ height: `${Math.max(barHeightPct, 6)}%` }}
                              />
                            </div>
                          </div>

                          {/* Linha de Base */}
                          <div className="w-full border-t-2 border-slate-200 mb-2.5" />

                          {/* Rótulo do Setor e Contagem */}
                          <div className="flex flex-col items-center gap-1 text-center w-full">
                            <div className="flex items-center justify-center gap-1.5 max-w-full">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`} />
                              <span className="font-bold text-xs sm:text-sm text-slate-800 truncate" title={item.sector}>
                                {item.sector}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded-full whitespace-nowrap">
                              {item.count} {item.count === 1 ? 'pedido' : 'pedidos'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CONTEÚDO 2: Evolução Mensal (Gráfico Mês a Mês do Ano Selecionado) */}
          {analyticsViewMode === 'evolucao' && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {monthlyEvolutionData.months.map((m) => {
                  const isCurrentSelectedMonth = analyticsPeriod === 'mensal' && m.monthNumber === selectedMonth;
                  const hasActivity = m.count > 0;
                  const pctHeight = (m.total / monthlyEvolutionData.maxMonthTotal) * 100;

                  return (
                    <div
                      key={m.monthNumber}
                      onClick={() => {
                        setSelectedMonth(m.monthNumber);
                        setAnalyticsPeriod('mensal');
                        setAnalyticsViewMode('setor');
                      }}
                      className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                        isCurrentSelectedMonth
                          ? 'bg-purple-50/80 border-purple-400 ring-2 ring-purple-400/30 shadow-xs'
                          : hasActivity
                          ? 'bg-white border-slate-200 hover:border-purple-300 hover:shadow-2xs'
                          : 'bg-slate-50/60 border-slate-100 text-slate-400'
                      }`}
                      title={`Ver pedidos de ${m.fullName}/${selectedYear}`}
                    >
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className={`font-bold ${isCurrentSelectedMonth ? 'text-purple-900' : 'text-slate-700'}`}>
                          {m.monthName}
                        </span>
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          hasActivity ? 'bg-purple-100 text-purple-800' : 'text-slate-400'
                        }`}>
                          {m.count} {m.count === 1 ? 'ped' : 'peds'}
                        </span>
                      </div>

                      {/* Mini Bar */}
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden my-1.5">
                        <div 
                          className={`h-full rounded-full transition-all duration-300 ${
                            isCurrentSelectedMonth
                              ? 'bg-purple-600'
                              : hasActivity
                              ? 'bg-indigo-500'
                              : 'bg-transparent'
                          }`}
                          style={{ width: `${hasActivity ? Math.max(pctHeight, 8) : 0}%` }}
                        />
                      </div>

                      <div className={`text-xs font-bold truncate mt-1 ${
                        hasActivity ? 'text-slate-900' : 'text-slate-400 font-normal'
                      }`}>
                        {hasActivity ? formatCurrency(m.total) : 'R$ 0,00'}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-purple-50/50 rounded-xl border border-purple-100 text-xs text-purple-900 flex items-center justify-between">
                <span>
                  <strong>Total Acumulado em {selectedYear}:</strong> {formatCurrency(monthlyEvolutionData.yearTotal)} ({monthlyEvolutionData.yearCount} pedido{monthlyEvolutionData.yearCount !== 1 ? 's' : ''})
                </span>
                <span className="text-[11px] text-purple-700">
                  Clique em um mês para filtrar o gasto total no setor
                </span>
              </div>
            </div>
          )}

        </div>

      {/* FILTER TABS & SEARCH */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          
          {/* Navigation Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl responsive-scroll-x w-full md:w-auto">
            <button
              onClick={() => setActiveTab('minha_vez')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                activeTab === 'minha_vez'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Na Minha Vez ({myQueueRequests.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('esteira')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                activeTab === 'esteira'
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Todos em Tramitação ({metrics.totalInPipelineCount})</span>
            </button>

            <button
              onClick={() => setActiveTab('aprovados')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                activeTab === 'aprovados'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Aprovados 100% ({metrics.fullyApprovedCount})</span>
            </button>

            <button
              onClick={() => setActiveTab('reprovados')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                activeTab === 'reprovados'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Reprovados ({metrics.reprovedCount})</span>
            </button>

            {/* 5. Aba Meu Setor / Minha Equipe (Fernando em Compras, Eduardo no Financeiro, Luiz em Administrativo) */}
            {currentUser.sector && (
              <button
                id="approver-tab-meu-setor"
                onClick={() => setActiveTab('meu_setor')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 border ${
                  activeTab === 'meu_setor'
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                    : pendingSectorApprovals.length > 0
                      ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Minha Equipe ({currentUser.sector})</span>
                {pendingSectorApprovals.length > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold flex items-center gap-1 ${
                    activeTab === 'meu_setor' 
                      ? 'bg-amber-400 text-slate-950' 
                      : 'bg-amber-500 text-white animate-pulse'
                  }`}>
                    {pendingSectorApprovals.length}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Search & Sector Filters */}
          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar código, título, fornecedor..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-purple-500 outline-hidden"
              />
            </div>

            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-700 font-medium focus:ring-2 focus:ring-purple-500 outline-hidden"
            >
              <option value="todos">Todos Setores</option>
              {availablePipelineSectors.map(sec => (
                <option key={sec} value={sec}>{sec}</option>
              ))}
            </select>
          </div>

        </div>
      </div>

      {/* REQUESTS LIST / CARDS */}
      {activeTab === 'meu_setor' ? (
        <div className="space-y-6 animate-in fade-in">
          {/* Header da Gestão Setorial */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Área de Gestão: Setor {currentUser.sector}
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                    Gestor: {currentUser.name}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight mt-1.5">
                  Painel de Aprovação & Equipe • Setor {currentUser.sector}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Como gestor responsável do setor de {currentUser.sector}, aprove as solicitações abertas pelos seus colaboradores e gerencie permissões e projetos da equipe.
                </p>
              </div>

              {/* Botões de Ação da Gestão Setorial */}
              <div className="flex flex-wrap items-center gap-2.5">
                {onOpenManageUsers && (
                  <button
                    id="approver-manage-sector-users-btn"
                    onClick={onOpenManageUsers}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 hover:border-indigo-500 hover:bg-indigo-50/40 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-indigo-600" />
                    <span>Gerenciar Equipe ({sectorUsers.length})</span>
                  </button>
                )}

                {onOpenNewRequest && (
                  <button
                    id="approver-sector-new-request-btn"
                    onClick={onOpenNewRequest}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nova Solicitação</span>
                  </button>
                )}
              </div>
            </div>

            {/* Mini KPIs do Setor */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6 pt-5 border-t border-slate-100">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Total de Pedidos do Setor
                </span>
                <div className="text-xl font-bold text-slate-900 mt-0.5">
                  {sectorRequests.length}
                </div>
                <span className="text-[11px] text-slate-500">
                  {sectorRequests.filter(r => r.purchaseStatus !== 'entregue' && r.purchaseStatus !== 'cancelado').length} em andamento
                </span>
              </div>

              <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200">
                <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider flex items-center justify-between">
                  <span>Aprovações Pendentes</span>
                  {pendingSectorApprovals.length > 0 && (
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                  )}
                </span>
                <div className="text-xl font-bold text-amber-950 mt-0.5">
                  {pendingSectorApprovals.length}
                </div>
                <span className="text-[11px] text-amber-800 font-medium">
                  {pendingSectorApprovals.length === 1 ? '1 solicitação aguardando sua liberação' : `${pendingSectorApprovals.length} solicitações aguardando sua liberação`}
                </span>
              </div>

              <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200">
                <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider">
                  Gasto Faturado pelo Setor
                </span>
                <div className="text-xl font-bold text-emerald-950 mt-0.5">
                  {formatCurrency(totalSectorSpent)}
                </div>
                <span className="text-[11px] text-emerald-700 font-medium">
                  Valores consolidados em Compras
                </span>
              </div>
            </div>
          </div>

          {/* 1. SEÇÃO DE SOLICITAÇÕES PENDENTES DESTE SETOR */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Solicitações Aguardando sua Aprovação como Gestor ({pendingSectorApprovals.length})</span>
              </h3>
              <span className="text-xs text-slate-500">
                Liberação gerencial antes do envio para cotação na Central de Compras
              </span>
            </div>

            {pendingSectorApprovals.length === 0 ? (
              <div className="p-8 bg-white border border-slate-200 rounded-2xl text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <h4 className="text-sm font-bold text-slate-800">
                  Nenhuma aprovação pendente no setor de {currentUser.sector}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Todas as solicitações da sua equipe já foram analisadas ou não há pedidos novos aguardando.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {pendingSectorApprovals.map((req) => (
                  <div key={req.id} className="p-5 bg-white border-2 border-amber-300 rounded-2xl shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm text-indigo-700">{req.code}</span>
                          <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-900 border border-amber-200">
                            Aguardando Gestor
                          </span>
                          {req.project && (
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${getProjectColor(req.project).badge}`}>
                              {req.project}
                            </span>
                          )}
                        </div>
                        <h4 className="text-base font-bold text-slate-900 mt-1">{req.title}</h4>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Solicitado por <strong>{req.requesterName}</strong> em {formatDate(req.createdAt)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => onSelectRequest(req)}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-300 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          <span>Ver Detalhes</span>
                        </button>
                      </div>
                    </div>

                    {req.description && (
                      <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        {req.description}
                      </p>
                    )}

                    {/* Tabela de itens */}
                    {req.items && req.items.length > 0 && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                        <div className="bg-slate-50 px-3 py-2 font-bold text-slate-700 flex justify-between">
                          <span>Itens Solicitados ({req.items.length})</span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {req.items.map((item, idx) => (
                            <div key={idx} className="px-3 py-2 flex items-center justify-between text-slate-700">
                              <span className="font-medium truncate mr-2">{item.description || item.name}</span>
                              <span className="shrink-0 font-mono text-slate-500">{item.quantity} {item.unit}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Barra de ação rápida */}
                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                      <div className="flex-1">
                        <input
                          type="text"
                          placeholder="Observação para Compras (opcional)..."
                          value={actionNotes[req.id] || ''}
                          onChange={(e) => setActionNotes(prev => ({ ...prev, [req.id]: e.target.value }))}
                          className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500 outline-hidden"
                        />
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setManagerRejectionModalReq(req);
                            setManagerRejectionReason('');
                          }}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>Reprovar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleManagerApprove(req)}
                          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Aprovar para Compras</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. TODAS AS SOLICITAÇÕES DO SETOR */}
          <div className="space-y-3 pt-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>Histórico de Todas as Solicitações do Setor {currentUser.sector} ({sectorRequests.length})</span>
            </h3>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="responsive-scroll-x">
                <table className="w-full min-w-[680px] text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Código / Título</th>
                      <th className="py-3 px-4">Solicitante</th>
                      <th className="py-3 px-4">Projeto</th>
                      <th className="py-3 px-4">Status no Sistema</th>
                      <th className="py-3 px-4 text-right">Valor Total</th>
                      <th className="py-3 px-4 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sectorRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Nenhuma solicitação registrada no setor {currentUser.sector}.
                        </td>
                      </tr>
                    ) : (
                      sectorRequests.map((req) => {
                        const statusInfo = getPurchaseStatusInfo(req.purchaseStatus);
                        return (
                          <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 px-4">
                              <span className="font-mono font-bold text-indigo-700 block">{req.code}</span>
                              <span className="font-medium text-slate-900 truncate block max-w-xs">{req.title}</span>
                            </td>
                            <td className="py-3 px-4">
                              <span className="font-semibold text-slate-900 block">{req.requesterName}</span>
                              <span className="text-[11px] text-slate-500 block">{formatDate(req.createdAt)}</span>
                            </td>
                            <td className="py-3 px-4">
                              {req.project ? (
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getProjectColor(req.project).badge}`}>
                                  {req.project}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${statusInfo.bgClass} ${statusInfo.colorClass} ${statusInfo.borderClass}`}>
                                {statusInfo.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                              {req.totalPrice ? formatCurrency(req.totalPrice) : <span className="text-slate-400 text-xs font-normal">Aguardando cotação</span>}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {canRegisterDeliveryReceipt(req, currentUser) && (
                                  <button
                                    type="button"
                                    onClick={() => setReceiptModalReq(req)}
                                    className={`px-2.5 py-1 text-xs font-bold text-white rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer ${
                                      req.purchaseStatus === 'entrega_parcial'
                                        ? 'bg-amber-500 hover:bg-amber-600'
                                        : 'bg-emerald-600 hover:bg-emerald-700'
                                    }`}
                                  >
                                    {req.purchaseStatus === 'entrega_parcial' ? (
                                      <>
                                        <PackageOpen className="w-3 h-3" />
                                        <span>Atualizar Recebimento</span>
                                      </>
                                    ) : (
                                      <>
                                        <PackageCheck className="w-3 h-3" />
                                        <span>Recebimento</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onSelectRequest(req)}
                                  className="px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer"
                                >
                                  Detalhes
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
        {filteredList.length === 0 ? (
          <div className="bg-white p-12 text-center rounded-2xl border border-slate-200">
            <ShieldCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800">
              Nenhuma solicitação encontrada nesta aba
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              {activeTab === 'minha_vez'
                ? 'Parabéns! Não há pedidos pendentes aguardando sua aprovação neste momento.'
                : 'Não foram encontrados pedidos de compras correspondentes aos filtros selecionados.'}
            </p>
          </div>
        ) : (
          filteredList.map((req) => {
            const approvals = req.approvals;
            const currentStep = approvals?.currentApprover;
            const sectorColor = getSectorColor(req.sector);
            const approverDelayInfo = getApproverDelayInfo(req);

            // Determine if current user can approve right now
            const isUserTurn = 
              currentApproverRole !== null && 
              currentStep === currentApproverRole && 
              req.purchaseStatus === 'em_aprovacao';

            // Or if Master can approve on behalf of current approver
            const canApprove = isUserTurn || (isMaster && req.purchaseStatus === 'em_aprovacao');
            const approverToAct = currentApproverRole || (currentStep as ApproverName) || 'Fernando';

            return (
              <div 
                key={req.id}
                className={`bg-white rounded-2xl border shadow-xs transition-all hover:shadow-md overflow-hidden ${
                  approverDelayInfo.isDelayed
                    ? 'border-rose-300 ring-2 ring-rose-100'
                    : canApprove
                      ? 'border-amber-300 ring-2 ring-amber-100'
                      : 'border-slate-200'
                }`}
              >
                {/* Card Header */}
                <div className="p-4 sm:p-5 bg-slate-50/60 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-black bg-slate-900 text-amber-300 px-2.5 py-1 rounded-lg">
                      {req.code}
                    </span>
                    <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${sectorColor.bg} ${sectorColor.text} ${sectorColor.border}`}>
                      {req.sector}
                    </span>
                    {req.project && (
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shadow-2xs ${getProjectColor(req.project).badge}`}>
                        {req.project}
                      </span>
                    )}
                    <span className="text-xs text-slate-500">
                      Solicitado em {formatDate(req.createdAt)} por <strong>{req.requesterName}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* SLA +48h na área de Aprovadores */}
                    {approverDelayInfo.isDelayed ? (
                      <span
                        className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1 animate-pulse"
                        title={`Na área de Aprovadores há ${approverDelayInfo.hoursElapsed}h (prazo limite de 48h excedido)`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                        Aprovação em atraso (+{approverDelayInfo.hoursElapsed}h)
                      </span>
                    ) : approverDelayInfo.isActive ? (
                      <span
                        className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1"
                        title={
                          approverDelayInfo.receivedDate
                            ? `Chegou na área de Aprovadores em ${formatDateTime(approverDelayInfo.receivedDate.toISOString())} • Restam ${approverDelayInfo.remainingHours}h do prazo de 48h`
                            : `Restam ${approverDelayInfo.remainingHours}h do prazo de 48h`
                        }
                      >
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span>{approverDelayInfo.hoursElapsed}h / 48h</span>
                      </span>
                    ) : null}

                    {/* Current Step Badge */}
                    {isApprovalChainCompleted(approvals) ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {getApprovalsSummaryText(approvals)}
                      </span>
                    ) : currentStep === 'reprovado' || req.purchaseStatus === 'reprovado_aprovadores' ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1">
                        <XCircle className="w-3.5 h-3.5" /> Reprovado na Alçada
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-600" /> Na vez de: <strong>{currentStep}</strong>
                      </span>
                    )}

                    <button
                      onClick={() => onSelectRequest(req)}
                      className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver Pedido</span>
                    </button>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 sm:p-6 space-y-5">
                  {/* Alerta de Atraso +48h na Área dos Aprovadores */}
                  {approverDelayInfo.isDelayed && (
                    <div
                      id={`approver-callout-atraso-${req.id}`}
                      className="p-3 bg-rose-50/90 rounded-xl border border-rose-300 text-xs text-rose-950 flex flex-wrap items-center justify-between gap-2 shadow-2xs"
                    >
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>
                          <strong>Aprovação em atraso:</strong> Na área de Aprovadores há <strong>{approverDelayInfo.hoursElapsed} horas</strong> (prazo operacional de 48h excedido — aguardando <strong>{approverDelayInfo.currentApprover}</strong>).
                        </span>
                      </div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-900 bg-rose-200/80 px-2 py-0.5 rounded border border-rose-400 shrink-0">
                        +48h Excedido
                      </span>
                    </div>
                  )}

                  {/* Top Row: Request Info + Clean Financial Total Summary */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                        {req.title}
                      </h3>
                      {req.description && (
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {req.description}
                        </p>
                      )}
                      <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 mt-2">
                        <strong className="text-slate-800">Justificativa da compra:</strong> {req.reason}
                      </div>
                    </div>

                    {/* Clean Financial Summary Box */}
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 lg:w-80 shrink-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Valor Total Selecionado
                        </span>
                        {(currentStep === 'concluido' ||
                          req.purchaseStatus === 'compra_realizada' ||
                          req.purchaseStatus === 'pedido_emitido' ||
                          req.purchaseStatus === 'entrega_parcial' ||
                          req.purchaseStatus === 'entregue') && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Aprovado
                          </span>
                        )}
                      </div>

                      <div className="text-2xl font-black text-emerald-800 tracking-tight">
                        {formatCurrency(req.totalPrice)}
                      </div>

                      <div className="text-xs text-slate-600 leading-snug">
                        Fornecedor:{' '}
                        <strong className="text-slate-900">
                          {dedupeListText(req.supplier, ', ') || 'Não informado'}
                        </strong>
                      </div>

                      {(req.paymentMethod || req.paymentTerms || req.deliveryDeadline) && (
                        <div className="pt-2 border-t border-slate-200 space-y-1 text-[11px] text-slate-600">
                          {req.paymentMethod && (
                            <div className="flex items-center gap-1.5">
                              <Wallet className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                              <span>
                                Forma: <strong className="text-slate-800">{dedupeListText(req.paymentMethod)}</strong>
                              </span>
                            </div>
                          )}
                          {req.paymentTerms && (
                            <div className="flex items-center gap-1.5">
                              <CreditCard className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <span>
                                Prazo Pagto: <strong className="text-slate-800">{dedupeListText(req.paymentTerms)}</strong>
                              </span>
                            </div>
                          )}
                          {req.deliveryDeadline && (
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>
                                Entrega: <strong className="text-slate-800">{dedupeListText(req.deliveryDeadline)}</strong>
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {req.purchaseOrderNumber && (
                        <div className="pt-1 text-[11px] text-slate-400 font-mono">
                          Ordem de Compra: {req.purchaseOrderNumber}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* FULL-WIDTH CLEAR QUOTE COMPARISON & SELECTION BY PRODUCT */}
                  {(() => {
                    const isFinalized =
                      currentStep === 'concluido' ||
                      currentStep === 'reprovado' ||
                      req.purchaseStatus === 'compra_realizada' ||
                      req.purchaseStatus === 'pedido_emitido' ||
                      req.purchaseStatus === 'em_transito' ||
                      req.purchaseStatus === 'entrega_parcial' ||
                      req.purchaseStatus === 'entregue' ||
                      req.purchaseStatus === 'reprovado_aprovadores' ||
                      req.purchaseStatus === 'cancelado';

                    // Regra de alçada: o 1º aprovador ativo (Fernando, ou Eduardo caso Fernando esteja ausente)
                    // vê todas as cotações e escolhe a melhor opção; após aprovar, os próximos veem apenas a escolhida.
                    const firstActiveApprover = getFirstActiveApproverName(approvals);
                    const isLockedByFirstApprover = hasFirstActiveApproverDecided(approvals);

                    const showOnlyWinningQuote = isFinalized || isLockedByFirstApprover;

                    const hasItemQuotes = Boolean(
                      req.items && req.items.some(it => it.quotes && it.quotes.length > 0)
                    );
                    const hasTopQuotes = Boolean(req.quotes && req.quotes.length > 0);

                    if (!hasItemQuotes && !hasTopQuotes) return null;

                    const groups: Array<{
                      itemId?: string;
                      name: string;
                      quantity: number;
                      unit: string;
                      linkUrl?: string;
                      quotes: ProductQuote[];
                    }> = hasItemQuotes
                      ? (req.items || [])
                          .filter(it => it.quotes && it.quotes.length > 0)
                          .map(it => ({
                            itemId: it.id,
                            name: it.name,
                            quantity: it.quantity,
                            unit: it.unit,
                            linkUrl: it.linkUrl,
                            quotes: it.quotes || [],
                          }))
                      : [
                          {
                            itemId: undefined,
                            name: req.title,
                            quantity: req.quantity,
                            unit: req.unit,
                            linkUrl: req.linkUrl,
                            quotes: req.quotes || [],
                          },
                        ];

                    const totalQuotesCount = groups.reduce((acc, g) => acc + g.quotes.length, 0);

                    return (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
                          <div>
                            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                              <Award className="w-4 h-4 text-emerald-600" />
                              {isFinalized
                                ? 'Orçamento Aprovado do Pedido'
                                : isLockedByFirstApprover
                                  ? `Orçamento Escolhido por ${firstActiveApprover}`
                                  : groups.length > 1
                                    ? `Escolha 1 Orçamento para Cada Produto (${groups.length} produtos)`
                                    : 'Escolha o Orçamento para Aprovação'}
                            </h4>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {isFinalized
                                ? 'Orçamento vencedor confirmado para este pedido.'
                                : isLockedByFirstApprover
                                  ? `${firstActiveApprover} já escolheu a melhor opção. As demais cotações não são exibidas para os próximos aprovadores.`
                                  : 'Compare fornecedor, preço, frete e condições abaixo e clique no orçamento desejado antes de aprovar.'}
                            </p>
                          </div>
                          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border self-start sm:self-auto shrink-0 ${
                            showOnlyWinningQuote
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}>
                            {isFinalized
                              ? `${groups.length} ${groups.length === 1 ? 'item aprovado' : 'itens aprovados'}`
                              : isLockedByFirstApprover
                                ? `Opção definida por ${firstActiveApprover}`
                                : `${totalQuotesCount} ${totalQuotesCount === 1 ? 'orçamento' : 'orçamentos'} em análise`}
                          </span>
                        </div>

                        <div className="space-y-4">
                          {groups.map((group, gIdx) => {
                            const visibleQuotes = showOnlyWinningQuote
                              ? (() => {
                                  const winners = group.quotes.filter(q => q.selected);
                                  return winners.length > 0 ? [winners[0]] : group.quotes.slice(0, 1);
                                })()
                              : group.quotes;

                            const validTotals = visibleQuotes
                              .map(q => q.totalPrice)
                              .filter(p => typeof p === 'number' && p > 0);
                            const minTotal = validTotals.length > 0 ? Math.min(...validTotals) : null;

                            return (
                              <div
                                key={group.itemId || gIdx}
                                className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 space-y-3 shadow-2xs"
                              >
                                {/* Product Title Bar */}
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-6 h-6 rounded-lg bg-slate-900 text-white font-bold text-xs flex items-center justify-center shrink-0">
                                      {gIdx + 1}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="text-sm font-bold text-slate-900 leading-snug">
                                        {group.name}
                                      </div>
                                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                          <Package className="w-3 h-3 text-slate-400" />
                                          Qtd: {group.quantity} {group.unit}
                                        </span>
                                        {group.linkUrl && (
                                          <a
                                            href={group.linkUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold hover:underline"
                                          >
                                            <ExternalLink className="w-3 h-3" />
                                            <span>Link de referência</span>
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {!showOnlyWinningQuote && visibleQuotes.length > 1 && (
                                    <span className="text-[11px] font-semibold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2.5 py-0.5 rounded-full">
                                      {visibleQuotes.length} opções disponíveis
                                    </span>
                                  )}
                                </div>

                                {/* Side-by-Side Quote Cards */}
                                <div
                                  className={`grid gap-3 ${
                                    visibleQuotes.length === 1
                                      ? 'grid-cols-1 max-w-xl'
                                      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                                  }`}
                                >
                                  {visibleQuotes.map((q, qIdx) => {
                                    const isSelected = Boolean(q.selected) || showOnlyWinningQuote;
                                    const isLowest =
                                      !showOnlyWinningQuote &&
                                      visibleQuotes.length > 1 &&
                                      minTotal !== null &&
                                      q.totalPrice === minTotal;

                                    const handlePickQuote = (e: React.MouseEvent) => {
                                      e.stopPropagation();
                                      if (showOnlyWinningQuote || isSelected) return;
                                      if (!canApprove && currentUser.role !== 'master') return;
                                      const ok = storage.selectWinningQuote(req.id, q.id, currentUser, group.itemId);
                                      if (ok) {
                                        setActionSuccessMsg(
                                          `Orçamento de "${q.supplier}" (${formatCurrency(q.totalPrice)}) selecionado para "${group.name}"!`
                                        );
                                        setTimeout(() => setActionSuccessMsg(''), 3500);
                                      }
                                    };

                                    return (
                                      <div
                                        key={q.id || qIdx}
                                        onClick={handlePickQuote}
                                        className={`rounded-xl border-2 p-3.5 flex flex-col justify-between gap-3 transition-all ${
                                          isSelected
                                            ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/15 shadow-xs'
                                            : showOnlyWinningQuote
                                              ? 'bg-slate-50 border-slate-200'
                                              : 'bg-white border-slate-200 hover:border-cyan-400 hover:bg-cyan-50/20 cursor-pointer hover:shadow-xs'
                                        }`}
                                      >
                                        <div className="space-y-2.5">
                                          {/* Option Header: Radio + Full Supplier Name + Badges */}
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-start gap-2 min-w-0">
                                              <div
                                                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                                                  isSelected
                                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                                    : 'border-slate-300 bg-white'
                                                }`}
                                              >
                                                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                              </div>
                                              <div className="min-w-0">
                                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                                  {showOnlyWinningQuote ? 'Orçamento Escolhido' : `Opção ${qIdx + 1}`}
                                                </div>
                                                <div className="text-sm font-bold text-slate-900 leading-snug break-words">
                                                  {q.supplier || `Fornecedor #${qIdx + 1}`}
                                                </div>
                                              </div>
                                            </div>

                                            {isLowest && (
                                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0 whitespace-nowrap">
                                                Menor Preço
                                              </span>
                                            )}
                                          </div>

                                          {/* Big Clear Price Breakdown */}
                                          <div
                                            className={`p-2.5 rounded-lg border ${
                                              isSelected
                                                ? 'bg-white border-emerald-200'
                                                : 'bg-slate-50 border-slate-200/80'
                                            }`}
                                          >
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                              Valor Total
                                            </div>
                                            <div
                                              className={`text-xl font-black tracking-tight ${
                                                isSelected ? 'text-emerald-800' : 'text-slate-900'
                                              }`}
                                            >
                                              {formatCurrency(q.totalPrice)}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-slate-600">
                                              <span>
                                                Unitário: <strong className="text-slate-800">{formatCurrency(q.unitPrice)}</strong>
                                              </span>
                                              <span>
                                                Frete:{' '}
                                                <strong className={q.shippingCost ? 'text-slate-800' : 'text-emerald-700'}>
                                                  {q.shippingCost && q.shippingCost > 0
                                                    ? formatCurrency(q.shippingCost)
                                                    : 'Grátis'}
                                                </strong>
                                              </span>
                                            </div>
                                          </div>

                                          {/* Payment & Delivery Conditions */}
                                          <div className="space-y-1 text-[11px] text-slate-600">
                                            {q.paymentMethod && (
                                              <div className="flex items-center gap-1.5">
                                                <Wallet className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                                                <span>
                                                  Pagamento: <strong className="text-slate-800">{q.paymentMethod}</strong>
                                                </span>
                                              </div>
                                            )}
                                            {q.paymentTerms && (
                                              <div className="flex items-center gap-1.5">
                                                <CreditCard className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                                <span>
                                                  Prazo Pagto: <strong className="text-slate-800">{q.paymentTerms}</strong>
                                                </span>
                                              </div>
                                            )}
                                            {q.deliveryDeadline && (
                                              <div className="flex items-center gap-1.5">
                                                <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                <span>
                                                  Entrega: <strong className="text-slate-800">{q.deliveryDeadline}</strong>
                                                </span>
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
                                              <p className="text-[11px] text-slate-500 italic pt-1 border-t border-slate-100 leading-snug break-words">
                                                "{q.notes}"
                                              </p>
                                            )}
                                          </div>
                                        </div>

                                        {/* Explicit Action Button */}
                                        {!showOnlyWinningQuote ? (
                                          <button
                                            type="button"
                                            onClick={handlePickQuote}
                                            className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                                              isSelected
                                                ? 'bg-emerald-600 text-white shadow-2xs'
                                                : 'bg-slate-100 hover:bg-cyan-700 text-slate-700 hover:text-white border border-slate-200 hover:border-cyan-700'
                                            }`}
                                          >
                                            {isSelected ? (
                                              <>
                                                <CheckCircle2 className="w-3.5 h-3.5" />
                                                <span>Orçamento Selecionado</span>
                                              </>
                                            ) : (
                                              <span>Selecionar este orçamento</span>
                                            )}
                                          </button>
                                        ) : (
                                          <div className="w-full py-1.5 px-3 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5">
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                                            <span>
                                              {isFinalized
                                                ? 'Orçamento Aprovado'
                                                : 'Escolhido pelo 1º Aprovador'}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* SEQUENTIAL APPROVAL PIPELINE (FERNANDO -> EDUARDO -> LUIZ) */}
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-purple-700" />
                      Aprovadores
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      
                      {/* Step 1: Fernando */}
                      <div className={`p-3 rounded-xl border ${
                        approvals?.fernando?.status === 'aprovado'
                          ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900'
                          : approvals?.fernando?.status === 'pulado'
                          ? 'bg-slate-100 border-slate-300 text-slate-700'
                          : approvals?.fernando?.status === 'reprovado'
                          ? 'bg-rose-50/70 border-rose-300 text-rose-900'
                          : currentStep === 'Fernando'
                          ? 'bg-amber-50 border-amber-300 ring-2 ring-amber-200 text-amber-950 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}>
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>1º Fernando</span>
                          {approvals?.fernando?.status === 'aprovado' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : approvals?.fernando?.status === 'pulado' ? (
                            <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-black inline-flex items-center gap-1">
                              <SkipForward className="w-3 h-3" /> PULADO
                            </span>
                          ) : approvals?.fernando?.status === 'reprovado' ? (
                            <XCircle className="w-4 h-4 text-rose-600" />
                          ) : currentStep === 'Fernando' ? (
                            <span className="text-[10px] bg-amber-500 text-slate-950 px-1.5 py-0.2 rounded font-black">
                              SUA VEZ
                            </span>
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[11px] mt-1">
                          {approvals?.fernando?.status === 'aprovado' ? (
                            <div>
                              <div className="font-semibold text-emerald-800">Aprovado em {formatDateTime(approvals.fernando.approvedAt)}</div>
                              {approvals.fernando.notes && (
                                <div className="text-emerald-700 italic mt-0.5">"{approvals.fernando.notes}"</div>
                              )}
                            </div>
                          ) : approvals?.fernando?.status === 'pulado' ? (
                            <div>
                              <div className="font-semibold text-slate-700">Pulado por ausência</div>
                              <div className="text-slate-600 italic mt-0.5">{approvals.fernando.notes || 'Etapa pulada automaticamente.'}</div>
                            </div>
                          ) : approvals?.fernando?.status === 'reprovado' ? (
                            <div>
                              <div className="font-semibold text-rose-800">Reprovado em {formatDateTime(approvals.fernando.approvedAt)}</div>
                              <div className="text-rose-700 italic mt-0.5">"{approvals.fernando.notes}"</div>
                            </div>
                          ) : currentStep === 'Fernando' ? (
                            <span className="text-amber-800">Aguardando parecer inicial</span>
                          ) : (
                            <span>Aguardando</span>
                          )}
                        </div>
                      </div>

                      {/* Step 2: Eduardo */}
                      <div className={`p-3 rounded-xl border ${
                        approvals?.eduardo?.status === 'aprovado'
                          ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900'
                          : approvals?.eduardo?.status === 'pulado'
                          ? 'bg-slate-100 border-slate-300 text-slate-700'
                          : approvals?.eduardo?.status === 'reprovado'
                          ? 'bg-rose-50/70 border-rose-300 text-rose-900'
                          : currentStep === 'Eduardo'
                          ? 'bg-indigo-50 border-indigo-300 ring-2 ring-indigo-200 text-indigo-950 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}>
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>2º Eduardo</span>
                          {approvals?.eduardo?.status === 'aprovado' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : approvals?.eduardo?.status === 'pulado' ? (
                            <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-black inline-flex items-center gap-1">
                              <SkipForward className="w-3 h-3" /> PULADO
                            </span>
                          ) : approvals?.eduardo?.status === 'reprovado' ? (
                            <XCircle className="w-4 h-4 text-rose-600" />
                          ) : currentStep === 'Eduardo' ? (
                            <span className="text-[10px] bg-indigo-600 text-white px-1.5 py-0.2 rounded font-black">
                              SUA VEZ
                            </span>
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[11px] mt-1">
                          {approvals?.eduardo?.status === 'aprovado' ? (
                            <div>
                              <div className="font-semibold text-emerald-800">Aprovado em {formatDateTime(approvals.eduardo.approvedAt)}</div>
                              {approvals.eduardo.notes && (
                                <div className="text-emerald-700 italic mt-0.5">"{approvals.eduardo.notes}"</div>
                              )}
                            </div>
                          ) : approvals?.eduardo?.status === 'pulado' ? (
                            <div>
                              <div className="font-semibold text-slate-700">Pulado por ausência</div>
                              <div className="text-slate-600 italic mt-0.5">{approvals.eduardo.notes || 'Etapa pulada automaticamente.'}</div>
                            </div>
                          ) : approvals?.eduardo?.status === 'reprovado' ? (
                            <div>
                              <div className="font-semibold text-rose-800">Reprovado em {formatDateTime(approvals.eduardo.approvedAt)}</div>
                              <div className="text-rose-700 italic mt-0.5">"{approvals.eduardo.notes}"</div>
                            </div>
                          ) : currentStep === 'Eduardo' ? (
                            <span className="text-indigo-800">
                              {approvals?.fernando?.status === 'pulado'
                                ? 'Fernando ausente — escolha o orçamento e aprove'
                                : 'Aguardando validação'}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Aguardando Fernando</span>
                          )}
                        </div>
                      </div>

                      {/* Step 3: Luiz */}
                      <div className={`p-3 rounded-xl border ${
                        approvals?.luiz?.status === 'aprovado'
                          ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900'
                          : approvals?.luiz?.status === 'pulado'
                          ? 'bg-slate-100 border-slate-300 text-slate-700'
                          : approvals?.luiz?.status === 'reprovado'
                          ? 'bg-rose-50/70 border-rose-300 text-rose-900'
                          : currentStep === 'Luiz'
                          ? 'bg-purple-50 border-purple-300 ring-2 ring-purple-200 text-purple-950 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}>
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>3º Luiz</span>
                          {approvals?.luiz?.status === 'aprovado' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : approvals?.luiz?.status === 'pulado' ? (
                            <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-black inline-flex items-center gap-1">
                              <SkipForward className="w-3 h-3" /> PULADO
                            </span>
                          ) : approvals?.luiz?.status === 'reprovado' ? (
                            <XCircle className="w-4 h-4 text-rose-600" />
                          ) : currentStep === 'Luiz' ? (
                            <span className="w-2.5 h-2.5 rounded-full bg-purple-600 animate-ping" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[11px] mt-1">
                          {approvals?.luiz?.status === 'aprovado' ? (
                            <div>
                              <div className="font-semibold text-emerald-800">Aprovado em {formatDateTime(approvals.luiz.approvedAt)}</div>
                              {approvals.luiz.notes && (
                                <div className="text-emerald-700 italic mt-0.5">"{approvals.luiz.notes}"</div>
                              )}
                            </div>
                          ) : approvals?.luiz?.status === 'pulado' ? (
                            <div>
                              <div className="font-semibold text-slate-700">Pulado por ausência</div>
                              <div className="text-slate-600 italic mt-0.5">{approvals.luiz.notes || 'Etapa pulada automaticamente.'}</div>
                            </div>
                          ) : approvals?.luiz?.status === 'reprovado' ? (
                            <div>
                              <div className="font-semibold text-rose-800">Reprovado em {formatDateTime(approvals.luiz.approvedAt)}</div>
                              <div className="text-rose-700 italic mt-0.5">"{approvals.luiz.notes}"</div>
                            </div>
                          ) : currentStep === 'Luiz' ? (
                            <span className="text-purple-800">Aguardando aprovação final</span>
                          ) : approverAbsence.Luiz?.absent ? (
                            <span className="text-amber-700 italic">Ausente — será pulado automaticamente</span>
                          ) : (
                            <span className="text-slate-400 italic">Aguardando etapa anterior</span>
                          )}
                        </div>
                      </div>

                    </div>
                  </div>

                  {/* APPROVER ACTION CONTROLS */}
                  {canApprove && (
                    <div className="p-4 bg-amber-50/70 border border-amber-300 rounded-xl space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-amber-950 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          Ação Necessária: Este pedido aguarda a decisão de <strong>{currentStep}</strong>
                        </span>
                        <span className="text-slate-500 text-[11px]">
                          Parecer ou nota técnica (opcional para aprovar, obrigatório para reprovar)
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-2">
                        <input
                          type="text"
                          value={actionNotes[req.id] || ''}
                          onChange={(e) => setActionNotes({ ...actionNotes, [req.id]: e.target.value })}
                          placeholder={`Observações de ${approverToAct} (ex: Cotação e condições aprovadas / Verba autorizada)...`}
                          className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-purple-500 outline-hidden"
                        />

                        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                          <button
                            onClick={() => handleApprove(req, approverToAct)}
                            className="flex-1 sm:flex-initial px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            {(() => {
                              const curIdx = APPROVAL_CHAIN.indexOf(approverToAct);
                              const willConcludeNow =
                                curIdx >= 0 &&
                                APPROVAL_CHAIN.slice(curIdx + 1).every(n => approverAbsence[n]?.absent);
                              return willConcludeNow
                                ? 'Aprovar e Liberar para Compras'
                                : `Aprovar como ${approverToAct}`;
                            })()}
                          </button>

                          <button
                            onClick={() => handleOpenRejection(req)}
                            className="px-3 py-2 bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            Reprovar
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {!canApprove && req.purchaseStatus === 'em_aprovacao' && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-slate-400" />
                        <span>
                          {currentStep === 'Fernando' && 'Aguardando aprovação inicial do 1º Aprovador (Fernando).'}
                          {currentStep === 'Eduardo' && 'Aprovado por Fernando. Aguardando análise orçamentária de Eduardo (2º Aprovador).'}
                          {currentStep === 'Luiz' && 'Aprovado por Fernando e Eduardo. Aguardando aprovação final de Luiz (3º Aprovador).'}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded">
                        Ordem Rigorosa Ativa
                      </span>
                    </div>
                  )}

                </div>
              </div>
            );
          })
        )}
      </div>
      )}

      {/* REJECTION REASON MODAL (ESTEIRA EXECUTIVA) */}
      {rejectionModalReq && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 p-6 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <XCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Reprovar Pedido de Compra {rejectionModalReq.code}
                </h3>
                <p className="text-xs text-slate-500">
                  A reprovação interrompe a esteira e notifica o Setor de Compras.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Justificativa Obrigatória da Reprovação <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Informe o motivo da recusa (ex: Preço acima do teto estipulado, aguardar novo orçamento, verba remanejada)..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-rose-500 outline-hidden resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRejectionModalReq(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!rejectionReason.trim()}
                onClick={handleConfirmRejection}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                Confirmar Reprovação
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE REPROVAÇÃO PELO GESTOR SETORIAL */}
      {managerRejectionModalReq && (
        <div className="fixed inset-0 z-60 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 p-6 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <XCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Reprovar Solicitação {managerRejectionModalReq.code}
                </h3>
                <p className="text-xs text-slate-500">
                  Setor {currentUser.sector} • Solicitante: {managerRejectionModalReq.requesterName}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Motivo da Reprovação do Gestor <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={managerRejectionReason}
                onChange={(e) => setManagerRejectionReason(e.target.value)}
                placeholder="Informe o motivo da recusa desta solicitação para o colaborador..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-rose-500 outline-hidden resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setManagerRejectionModalReq(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!managerRejectionReason.trim()}
                onClick={handleConfirmManagerRejection}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                Confirmar Reprovação
              </button>
            </div>
          </div>
        </div>
      )}

      {receiptModalReq && (
        <DeliveryReceiptModal
          request={receiptModalReq}
          currentUser={currentUser}
          onClose={() => setReceiptModalReq(null)}
          onConfirmed={(receiptType) => {
            const code = receiptModalReq.code;
            setReceiptModalReq(null);
            setActionSuccessMsg(
              receiptType === 'completo'
                ? `Recebido Completo confirmado para ${code}!`
                : `Entrega Parcial registrada para ${code}.`
            );
            setTimeout(() => setActionSuccessMsg(''), 5000);
          }}
        />
      )}

    </div>
  );
};
