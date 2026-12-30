import React, { useState, useMemo, useEffect } from 'react';
import { User, PurchaseRequest, SectorType, MAIN_DEPARTMENTS, DEDICATED_OPERATION_SECTORS, isDedicatedOperationSector, ProjectType } from '../types';
import { storage } from '../storage';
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
  getRequestPurchaseReleaseInfo,
  isRequestWaitingQuote,
  isPurchaseCompletedForBilling,
  isOrderDelayed
} from '../utils';
import { MonthlySpendChart } from './MonthlySpendChart';
import { 
  ShoppingBag, 
  Search, 
  Filter, 
  DollarSign, 
  FileCheck, 
  Clock, 
  Building2, 
  ChevronRight, 
  ExternalLink,
  Plus,
  BarChart3,
  TrendingUp,
  Layers,
  ArrowUpDown,
  X,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  FileCheck2,
  Send,
  GitBranch,
  ShieldCheck,
  CheckCircle2,
  History,
  PackageX,
  Lock,
  ShoppingCart,
  PackageCheck,
  PackageOpen,
  MapPin
} from 'lucide-react';
import { VersionControlPanel } from './VersionControlPanel';

interface PurchasingViewProps {
  currentUser: User;
  onOpenManageOrder: (req: PurchaseRequest) => void;
  onSelectRequest: (req: PurchaseRequest) => void;
  requestsVersion: number;
}

export const PurchasingView: React.FC<PurchasingViewProps> = ({
  currentUser,
  onOpenManageOrder,
  onSelectRequest,
  requestsVersion,
}) => {
  const isManagerOrMaster = currentUser.role === 'gestor' || currentUser.role === 'master';
  const [selectedSector, setSelectedSector] = useState<SectorType | 'Todos'>('Todos');
  const [sectorsMenuOpen, setSectorsMenuOpen] = useState(false);
  const [openDedicatedOpMenu, setOpenDedicatedOpMenu] = useState<SectorType | null>(null);
  const [mobileNavMenuOpen, setMobileNavMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'geral' | 'cotacao' | 'aprovadores' | 'liberadas' | 'compras_realizadas' | 'atrasadas' | 'pedidos_atrasados' | 'faturados' | 'dashboard' | 'versoes'>('geral');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [projectFilter, setProjectFilter] = useState<string>('todos');

  // Helpers de classificação de etapa (fonte única para contadores e filtros)
  const isActivePrePurchase = (r: PurchaseRequest) =>
    r.purchaseStatus !== 'compra_realizada' &&
    r.purchaseStatus !== 'em_transito' &&
    r.purchaseStatus !== 'entrega_parcial' &&
    r.purchaseStatus !== 'pedido_em_atraso' &&
    r.purchaseStatus !== 'entregue' &&
    r.purchaseStatus !== 'cancelado' &&
    r.purchaseStatus !== 'reprovado_aprovadores';

  const isRequestInApproval = (r: PurchaseRequest) => {
    if (
      r.purchaseStatus === 'pedido_emitido' ||
      r.purchaseStatus === 'compra_realizada' ||
      r.purchaseStatus === 'em_transito' ||
      r.purchaseStatus === 'entrega_parcial' ||
      r.purchaseStatus === 'pedido_em_atraso' ||
      r.purchaseStatus === 'entregue' ||
      r.purchaseStatus === 'cancelado' ||
      r.purchaseStatus === 'reprovado_aprovadores'
    ) {
      return false;
    }
    if (getRequestPurchaseReleaseInfo(r).isReleased) return false;
    return (
      r.purchaseStatus === 'em_aprovacao' ||
      (Boolean(r.approvals) &&
        r.approvals?.currentApprover !== 'concluido' &&
        r.approvals?.currentApprover !== 'reprovado')
    );
  };

  const isRequestReleasedWaitingPurchase = (r: PurchaseRequest) => {
    const rel = getRequestPurchaseReleaseInfo(r);
    return rel.isReleased && isActivePrePurchase(r);
  };

  const isPurchasedInProgress = (r: PurchaseRequest) =>
    r.purchaseStatus === 'compra_realizada' ||
    r.purchaseStatus === 'em_transito' ||
    r.purchaseStatus === 'entrega_parcial' ||
    r.purchaseStatus === 'pedido_em_atraso';

  const isHistoryCompleted = (r: PurchaseRequest) =>
    r.purchaseStatus === 'entregue';

  const handleQuickMarkPurchased = (req: PurchaseRequest) => {
    storage.updatePurchasingDetails(req.id, currentUser, {
      status: 'compra_realizada',
      purchaseDate: req.purchaseDate || new Date().toISOString().split('T')[0],
    });
  };

  const handleQuickMarkDelivered = (req: PurchaseRequest) => {
    storage.updatePurchasingDetails(req.id, currentUser, {
      status: 'entregue',
      purchaseDate: req.purchaseDate || new Date().toISOString().split('T')[0],
    });
  };

  useEffect(() => {
    if (!isManagerOrMaster && activeTab === 'dashboard') {
      setActiveTab('geral');
    } else if (currentUser.role !== 'master' && activeTab === 'versoes') {
      setActiveTab('geral');
    }
  }, [isManagerOrMaster, currentUser.role, activeTab]);

  // Setor de Compras has access to ALL requests from all sectors
  const allRequests = useMemo(() => {
    return storage.getAllRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  // Key metrics (somente compras efetivamente realizadas / faturadas)
  const totalGlobalSpent = useMemo(() => {
    return allRequests
      .filter(r => isPurchaseCompletedForBilling(r))
      .reduce((acc, r) => acc + (r.totalPrice || 0), 0);
  }, [allRequests]);

  // Solicitações ativas em andamento (fila pré-compra: pendentes, em cotação, em aprovação ou liberadas para compra)
  // Pedidos comprados saem desta fila e vão para "Compras Realizadas"; após entregues vão para "Histórico de Compras"!
  const activeRequests = useMemo(() => {
    return allRequests.filter(r => isActivePrePurchase(r));
  }, [allRequests]);

  // Solicitações ativas aguardando cotação de fornecedores ou definição de valor pela equipe de compras
  const waitingQuoteRequests = useMemo(() => {
    return allRequests.filter(r => isRequestWaitingQuote(r));
  }, [allRequests]);

  // Compras já realizadas pelo comprador e em acompanhamento de entrega / NF
  const purchasedRequests = useMemo(() => {
    return allRequests.filter(r => isPurchasedInProgress(r));
  }, [allRequests]);

  // Histórico de compras concluídas e entregues no setor
  const historyRequests = useMemo(() => {
    return allRequests.filter(r => isHistoryCompleted(r));
  }, [allRequests]);

  // Solicitações liberadas para compra após aprovação e aguardando efetivação da compra
  const releasedRequests = useMemo(() => {
    return allRequests.filter(r => isRequestReleasedWaitingPurchase(r));
  }, [allRequests]);

  // Solicitações com mais de 48h de recebimento sem conclusão da compra (em aberto)
  const delayedRequests = useMemo(() => {
    return allRequests.filter(r => getRequestDelayInfo(r).isDelayed && isActivePrePurchase(r));
  }, [allRequests]);

  // Pedidos de compra que estão em atraso na entrega (pós-compra)
  const delayedOrders = useMemo(() => {
    return allRequests.filter(r => isOrderDelayed(r));
  }, [allRequests]);

  const approversCount = useMemo(() => {
    return allRequests.filter(r => isRequestInApproval(r)).length;
  }, [allRequests]);

  // Setor selecionado: contagens separadas de ativas e compradas/histórico
  const selectedSectorActiveRequests = useMemo(() => {
    if (selectedSector === 'Todos') return activeRequests;
    return activeRequests.filter(r => r.sector === selectedSector);
  }, [activeRequests, selectedSector]);

  const selectedSectorPurchasedOrHistoryRequests = useMemo(() => {
    const combined = [...purchasedRequests, ...historyRequests];
    if (selectedSector === 'Todos') return combined;
    return combined.filter(r => r.sector === selectedSector);
  }, [purchasedRequests, historyRequests, selectedSector]);

  const selectedSectorTotalSpent = useMemo(() => {
    const list = selectedSector === 'Todos' ? allRequests : allRequests.filter(r => r.sector === selectedSector);
    return list
      .filter(r => isPurchaseCompletedForBilling(r))
      .reduce((acc, r) => acc + (r.totalPrice || 0), 0);
  }, [allRequests, selectedSector]);

  // Filter requests
  const filteredRequests = useMemo(() => {
    let list = allRequests;

    // Filter by Sector
    if (selectedSector !== 'Todos') {
      list = list.filter(r => r.sector === selectedSector);
    }

    // Filter by Tab
    if (activeTab === 'geral') {
      // Solicitações em Aberto: Pedidos comprados saem desta lista e vão para Compras Realizadas / Histórico!
      list = list.filter(r => isActivePrePurchase(r));
    } else if (activeTab === 'cotacao') {
      // Apenas solicitações aguardando cotação de fornecedores ou definição de valor
      list = list.filter(r => isRequestWaitingQuote(r));
    } else if (activeTab === 'aprovadores') {
      // Apenas solicitações atualmente pendentes na alçada de aprovação
      list = list.filter(r => isRequestInApproval(r));
    } else if (activeTab === 'liberadas') {
      // Apenas solicitações liberadas que AINDA NÃO foram compradas!
      list = list.filter(r => isRequestReleasedWaitingPurchase(r));
    } else if (activeTab === 'compras_realizadas') {
      // Compras realizadas aguardando entrega / NF
      list = list.filter(r => isPurchasedInProgress(r));
    } else if (activeTab === 'atrasadas') {
      // Em atraso ativas (+48h sem cotação/compra)
      list = list.filter(r => getRequestDelayInfo(r).isDelayed && isActivePrePurchase(r));
    } else if (activeTab === 'pedidos_atrasados') {
      // Pedidos em atraso na entrega (pós-compra)
      list = list.filter(r => isOrderDelayed(r));
    } else if (activeTab === 'faturados') {
      // HISTÓRICO DE COMPRAS: pedidos entregues e concluídos!
      list = list.filter(r => isHistoryCompleted(r));
    }

    // Filter by Status dropdown
    if (statusFilter !== 'todos') {
      if (statusFilter === 'aguardando_cotacao') {
        list = list.filter(r => isRequestWaitingQuote(r));
      } else if (statusFilter === 'liberadas') {
        list = list.filter(r => isRequestReleasedWaitingPurchase(r));
      } else if (statusFilter === 'aguardando_aprovacao') {
        list = list.filter(r => !getRequestPurchaseReleaseInfo(r).isReleased);
      } else if (statusFilter === 'sem_valor') {
        list = list.filter(r => !r.totalPrice || r.totalPrice === 0);
      } else if (statusFilter === 'com_valor') {
        list = list.filter(r => r.totalPrice !== undefined && r.totalPrice > 0);
      } else if (statusFilter === 'em_atraso') {
        list = list.filter(r => getRequestDelayInfo(r).isDelayed);
      } else if (statusFilter === 'pedido_em_atraso') {
        list = list.filter(r => isOrderDelayed(r) || r.purchaseStatus === 'pedido_em_atraso');
      } else {
        list = list.filter(r => r.purchaseStatus === statusFilter);
      }
    }

    // Filter by Project dropdown
    if (projectFilter !== 'todos') {
      list = list.filter(r => r.project === projectFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        r =>
          (r.title || '').toLowerCase().includes(q) ||
          (r.code || '').toLowerCase().includes(q) ||
          (r.sector || '').toLowerCase().includes(q) ||
          (r.project || '').toLowerCase().includes(q) ||
          (r.requesterName || '').toLowerCase().includes(q) ||
          (r.description || '').toLowerCase().includes(q) ||
          (r.supplier || '').toLowerCase().includes(q) ||
          (r.purchaseOrderNumber || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [allRequests, selectedSector, activeTab, statusFilter, projectFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* 2-Column Workspace with Lateral Sector Panel */}
      <div className="flex flex-col lg:flex-row items-start gap-4 lg:gap-5 xl:gap-6">
        
        {/* LATERAL PANEL: Navegação & Setores */}
        <aside className="w-full lg:w-64 xl:w-72 2xl:w-80 shrink-0 sticky-sidebar-offset space-y-4">
          
          {/* CARD 1: Menu de Navegação */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shadow-xs">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Menu de Compras
                  </h2>
                  <p className="text-[10px] text-slate-500">
                    Navegação e visualizações
                  </p>
                </div>
              </div>

              {/* Mobile toggle button */}
              <button
                type="button"
                onClick={() => setMobileNavMenuOpen(!mobileNavMenuOpen)}
                className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Alternar menu de navegação"
              >
                {mobileNavMenuOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {/* List of Navigation Tabs */}
            <nav className={`mt-3 space-y-1.5 ${mobileNavMenuOpen ? 'block' : 'hidden lg:block'}`} aria-label="Menu de Compras">
              {(() => {
                const isMainMenuActive = !isDedicatedOperationSector(selectedSector);
                const selectGlobalTab = (
                  tab: 'geral' | 'cotacao' | 'aprovadores' | 'liberadas' | 'compras_realizadas' | 'atrasadas' | 'pedidos_atrasados' | 'faturados' | 'dashboard' | 'versoes'
                ) => {
                  if (isDedicatedOperationSector(selectedSector)) {
                    setSelectedSector('Todos');
                  }
                  setOpenDedicatedOpMenu(null);
                  setActiveTab(tab);
                  setMobileNavMenuOpen(false);
                };

                return (
                  <>
              {/* Solicitações em Aberto */}
              <button
                type="button"
                onClick={() => selectGlobalTab('geral')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'geral'
                    ? 'bg-slate-900 text-white font-bold border-slate-900 shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Layers className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'geral' ? 'text-amber-400' : 'text-slate-400'}`} />
                  <span className="truncate">Solicitações em Aberto</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isMainMenuActive && activeTab === 'geral' ? 'bg-slate-800 text-amber-300' : 'bg-slate-100 text-slate-600'
                }`}>
                  {activeRequests.length}
                </span>
              </button>

              {/* Aguardando Cotação */}
              <button
                type="button"
                id="purchasing-tab-cotacao"
                onClick={() => selectGlobalTab('cotacao')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'cotacao'
                    ? 'bg-amber-600 text-white font-bold border-amber-600 shadow-xs'
                    : 'text-slate-700 hover:bg-amber-50 hover:text-amber-900 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'cotacao' ? 'text-white' : 'text-amber-600'}`} />
                  <span className="truncate">Aguardando Cotação</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isMainMenuActive && activeTab === 'cotacao' ? 'bg-amber-700 text-amber-100' : 'bg-amber-100 text-amber-900'
                }`}>
                  {waitingQuoteRequests.length}
                </span>
              </button>

              {/* Em Aprovação (Alçada) */}
              <button
                type="button"
                id="purchasing-tab-aprovadores"
                onClick={() => selectGlobalTab('aprovadores')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'aprovadores'
                    ? 'bg-purple-700 text-white font-bold border-purple-700 shadow-xs'
                    : 'text-slate-700 hover:bg-purple-50 hover:text-purple-900 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldCheck className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'aprovadores' ? 'text-white' : 'text-purple-600'}`} />
                  <span className="truncate">Em Aprovação</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isMainMenuActive && activeTab === 'aprovadores' ? 'bg-purple-800 text-purple-100' : 'bg-purple-100 text-purple-900'
                }`}>
                  {approversCount}
                </span>
              </button>

              {/* Liberadas para Compra */}
              <button
                type="button"
                id="purchasing-tab-liberadas"
                onClick={() => selectGlobalTab('liberadas')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'liberadas'
                    ? 'bg-emerald-700 text-white font-bold border-emerald-700 shadow-xs'
                    : 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'liberadas' ? 'text-white' : 'text-emerald-600'}`} />
                  <span className="truncate">Liberadas para Compra</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isMainMenuActive && activeTab === 'liberadas' ? 'bg-emerald-800 text-emerald-100' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {releasedRequests.length}
                </span>
              </button>

              {/* Compras Realizadas (Em Acompanhamento / Entrega / NF) */}
              <button
                type="button"
                id="purchasing-tab-compras-realizadas"
                onClick={() => selectGlobalTab('compras_realizadas')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'compras_realizadas'
                    ? 'bg-cyan-700 text-white font-bold border-cyan-700 shadow-xs'
                    : 'text-slate-700 hover:bg-cyan-50 hover:text-cyan-900 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShoppingCart className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'compras_realizadas' ? 'text-white' : 'text-cyan-600'}`} />
                  <span className="truncate">Compras Realizadas</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isMainMenuActive && activeTab === 'compras_realizadas' ? 'bg-cyan-800 text-cyan-100' : 'bg-cyan-100 text-cyan-900'
                }`}>
                  {purchasedRequests.length}
                </span>
              </button>

              {/* Solicitações em Atraso (+48h) */}
              <button
                type="button"
                id="purchasing-tab-atrasadas"
                onClick={() => selectGlobalTab('atrasadas')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'atrasadas'
                    ? 'bg-rose-700 text-white font-bold border-rose-700 shadow-xs'
                    : 'text-slate-700 hover:bg-rose-50 hover:text-rose-800 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertTriangle className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'atrasadas' ? 'text-white' : 'text-rose-600'}`} />
                  <span className="truncate">Solicitações em Atraso (+48h)</span>
                </div>
                {delayedRequests.length > 0 ? (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                    isMainMenuActive && activeTab === 'atrasadas' ? 'bg-rose-900 text-rose-100' : 'bg-rose-600 text-white animate-pulse'
                  }`}>
                    {delayedRequests.length}
                  </span>
                ) : (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
                    isMainMenuActive && activeTab === 'atrasadas' ? 'bg-rose-800 text-rose-200' : 'bg-slate-100 text-slate-600'
                  }`}>
                    0
                  </span>
                )}
              </button>

              {/* Pedidos em Atraso (Pós-Compra) */}
              <button
                type="button"
                id="purchasing-tab-pedidos-atrasados"
                onClick={() => selectGlobalTab('pedidos_atrasados')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'pedidos_atrasados'
                    ? 'bg-rose-800 text-white font-bold border-rose-800 shadow-xs'
                    : 'text-slate-700 hover:bg-rose-50 hover:text-rose-900 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <PackageX className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'pedidos_atrasados' ? 'text-white' : 'text-rose-600'}`} />
                  <span className="truncate">Pedidos em Atraso</span>
                </div>
                {delayedOrders.length > 0 ? (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                    isMainMenuActive && activeTab === 'pedidos_atrasados' ? 'bg-rose-950 text-rose-100' : 'bg-rose-600 text-white animate-pulse'
                  }`}>
                    {delayedOrders.length}
                  </span>
                ) : (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
                    isMainMenuActive && activeTab === 'pedidos_atrasados' ? 'bg-rose-900 text-rose-200' : 'bg-slate-100 text-slate-600'
                  }`}>
                    0
                  </span>
                )}
              </button>

              {/* Histórico de Compras */}
              <button
                type="button"
                id="purchasing-tab-historico"
                onClick={() => selectGlobalTab('faturados')}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                  isMainMenuActive && activeTab === 'faturados'
                    ? 'bg-slate-900 text-white font-bold border-slate-900 shadow-xs'
                    : 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 border-transparent font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <History className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'faturados' ? 'text-emerald-400' : 'text-emerald-600'}`} />
                  <span className="truncate">Histórico de Compras</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                  isMainMenuActive && activeTab === 'faturados' ? 'bg-emerald-900 text-emerald-200' : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {historyRequests.length}
                </span>
              </button>

              {/* Dashboard Consolidado */}
              {isManagerOrMaster && (
                <button
                  type="button"
                  onClick={() => selectGlobalTab('dashboard')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                    isMainMenuActive && activeTab === 'dashboard'
                      ? 'bg-indigo-700 text-white font-bold border-indigo-700 shadow-xs'
                      : 'text-slate-700 hover:bg-indigo-50 hover:text-indigo-800 border-transparent font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <BarChart3 className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'dashboard' ? 'text-white' : 'text-indigo-600'}`} />
                    <span className="truncate">Dashboard Consolidado</span>
                  </div>
                </button>
              )}

              {/* Controle de Versões */}
              {currentUser.role === 'master' && (
                <button
                  type="button"
                  id="purchasing-tab-versoes"
                  onClick={() => selectGlobalTab('versoes')}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer border ${
                    isMainMenuActive && activeTab === 'versoes'
                      ? 'bg-slate-900 text-white font-bold border-slate-900 shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100 border-transparent font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GitBranch className={`w-4 h-4 shrink-0 ${isMainMenuActive && activeTab === 'versoes' ? 'text-amber-400' : 'text-slate-500'}`} />
                    <span className="truncate">Controle de Versões</span>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-900 font-bold rounded shrink-0">
                    Revisores
                  </span>
                </button>
              )}
                  </>
                );
              })()}
            </nav>
          </div>

          {/* CARD 2: Departamentos (expansível ao clicar) */}
          {(() => {
            const isMainDeptSelected =
              selectedSector !== 'Todos' && !isDedicatedOperationSector(selectedSector);
            const tabSourceList =
              activeTab === 'faturados'
                ? historyRequests
                : activeTab === 'compras_realizadas'
                  ? purchasedRequests
                  : activeTab === 'cotacao'
                    ? waitingQuoteRequests
                    : activeTab === 'aprovadores'
                      ? allRequests.filter(r => isRequestInApproval(r))
                      : activeTab === 'liberadas'
                        ? releasedRequests
                        : activeTab === 'atrasadas'
                          ? delayedRequests
                          : activeTab === 'pedidos_atrasados'
                            ? delayedOrders
                            : activeRequests;

            return (
              <>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            
            {/* Panel Header (clicável para expandir/recolher) */}
            <div className={`flex items-center justify-between gap-2 ${sectorsMenuOpen ? 'pb-3 border-b border-slate-100' : ''}`}>
              <button
                type="button"
                id="purchasing-departments-toggle"
                onClick={() => setSectorsMenuOpen(prev => !prev)}
                aria-expanded={sectorsMenuOpen}
                aria-label="Expandir ou recolher departamentos"
                className="flex-1 flex items-center justify-between gap-2 text-left rounded-xl p-1 -m-1 hover:bg-slate-50 transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shadow-xs shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider truncate">
                      Departamentos
                    </h2>
                    <p className="text-[10px] text-slate-500 truncate">
                      {!isMainDeptSelected
                        ? `${MAIN_DEPARTMENTS.length} áreas disponíveis`
                        : `Filtrado: ${selectedSector}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isMainDeptSelected && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-900 font-bold max-w-24 truncate">
                      {selectedSector}
                    </span>
                  )}
                  <span className="p-1 rounded-lg text-slate-500">
                    {sectorsMenuOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </div>
              </button>

              {isMainDeptSelected && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSector('Todos');
                    setSectorsMenuOpen(false);
                  }}
                  className="p-1.5 rounded-lg text-cyan-700 hover:text-cyan-900 hover:bg-cyan-50 transition-colors cursor-pointer shrink-0"
                  title="Limpar filtro de departamento"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* List of Departments (exibido ao expandir) */}
            {sectorsMenuOpen && (
            <div className="mt-3 space-y-1">
              
              {/* Option: Todos os Departamentos */}
              <button
                type="button"
                onClick={() => {
                  setSelectedSector('Todos');
                  setOpenDedicatedOpMenu(null);
                  setSectorsMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  selectedSector === 'Todos'
                    ? 'bg-slate-900 text-white shadow-xs font-bold'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Layers className={`w-4 h-4 ${selectedSector === 'Todos' ? 'text-amber-400' : 'text-slate-400'}`} />
                  <span>Todos os Departamentos</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                  selectedSector === 'Todos' ? 'bg-slate-800 text-amber-300' : 'bg-slate-100 text-slate-600'
                }`}>
                  {tabSourceList.length}
                </span>
              </button>

              {/* Sector Buttons */}
              <div className="pt-1.5 space-y-1 border-t border-slate-100">
                {MAIN_DEPARTMENTS.map((sec) => {
                  const count = tabSourceList.filter(r => r.sector === sec).length;
                  const sectorColor = getSectorColor(sec);
                  const isSelected = selectedSector === sec;

                  return (
                    <button
                      type="button"
                      key={sec}
                      onClick={() => {
                        setSelectedSector(sec);
                        setOpenDedicatedOpMenu(null);
                        setSectorsMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all border cursor-pointer ${
                        isSelected
                          ? `${sectorColor.badge} ring-2 ring-cyan-600 font-bold shadow-xs`
                          : 'border-transparent text-slate-700 hover:bg-slate-50 hover:border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${sectorColor.tag}`} />
                        <span className="truncate">{sec}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-semibold ${
                          isSelected
                            ? 'bg-white/90 text-slate-900 shadow-xs'
                            : 'bg-slate-100 text-slate-600'
                        }`}>
                          {count}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Sector Context Card */}
              {isMainDeptSelected ? (
                <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                    <span className="truncate">Departamento: {selectedSector}</span>
                    <span className="text-[10px] text-cyan-800 font-mono">Filtro Ativo</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Em Aberto</span>
                      <span className="text-sm font-bold text-slate-900">{selectedSectorActiveRequests.length}</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">Comprados</span>
                      <span className="text-sm font-bold text-emerald-700">{selectedSectorPurchasedOrHistoryRequests.length}</span>
                    </div>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-slate-200">
                    <span className="text-[10px] text-slate-500 block">Total Gasto (Histórico)</span>
                    <span className="text-xs font-bold text-emerald-700">{formatCurrency(selectedSectorTotalSpent)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSector('Todos');
                      setSectorsMenuOpen(false);
                    }}
                    className="w-full text-center py-1 text-[11px] text-cyan-700 hover:text-cyan-900 font-semibold hover:bg-white rounded-md transition-colors cursor-pointer"
                  >
                    Exibir Todos os Departamentos
                  </button>
                </div>
              ) : (
                <div className="mt-4 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-500 flex items-center justify-between">
                  <span>{MAIN_DEPARTMENTS.length} departamentos monitorados</span>
                  <span className="font-mono font-bold text-slate-700">{formatCurrency(totalGlobalSpent)}</span>
                </div>
              )}

            </div>
            )}
          </div>

          {/* OPERAÇÕES DEDICADAS (com menu completo próprio): CSP Pinheiros, CSP Manaus & IH Manaus */}
          {DEDICATED_OPERATION_SECTORS.map((opSector) => {
            const opActiveCount = activeRequests.filter(r => r.sector === opSector).length;
            const opWaitingQuoteCount = waitingQuoteRequests.filter(r => r.sector === opSector).length;
            const opApproversCount = allRequests.filter(r => r.sector === opSector && isRequestInApproval(r)).length;
            const opReleasedCount = releasedRequests.filter(r => r.sector === opSector).length;
            const opPurchasedCount = purchasedRequests.filter(r => r.sector === opSector).length;
            const opDelayedCount = delayedRequests.filter(r => r.sector === opSector).length;
            const opDelayedOrdersCount = delayedOrders.filter(r => r.sector === opSector).length;
            const opHistoryCount = historyRequests.filter(r => r.sector === opSector).length;
            const opTotalSpent = allRequests
              .filter(r => r.sector === opSector && isPurchaseCompletedForBilling(r))
              .reduce((acc, r) => acc + (r.totalPrice || 0), 0);

            const opColor = getSectorColor(opSector);
            const isSelected = selectedSector === opSector;
            const isExpanded = openDedicatedOpMenu === opSector || isSelected;
            const selectedCardClass =
              opSector === 'CSP Pinheiros'
                ? 'bg-sky-50/40 border-sky-300 ring-2 ring-sky-500'
                : opSector === 'CSP Manaus'
                  ? 'bg-teal-50/40 border-teal-300 ring-2 ring-teal-500'
                  : 'bg-indigo-50/40 border-indigo-300 ring-2 ring-indigo-500';

            const selectOpTab = (
              tab: 'geral' | 'cotacao' | 'aprovadores' | 'liberadas' | 'compras_realizadas' | 'atrasadas' | 'pedidos_atrasados' | 'faturados' | 'dashboard'
            ) => {
              setSelectedSector(opSector);
              setOpenDedicatedOpMenu(opSector);
              setSectorsMenuOpen(false);
              setActiveTab(tab);
              setMobileNavMenuOpen(false);
            };

            return (
              <div
                key={opSector}
                className={`rounded-2xl border p-4 shadow-xs transition-all ${
                  isSelected
                    ? selectedCardClass
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Header clicável para expandir/recolher o menu da operação */}
                <div className={`flex items-center justify-between gap-2 ${isExpanded ? 'pb-3 border-b border-slate-200/80' : ''}`}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isExpanded) {
                        setOpenDedicatedOpMenu(null);
                        if (isSelected) {
                          setSelectedSector('Todos');
                        }
                      } else {
                        setOpenDedicatedOpMenu(opSector);
                        setSelectedSector(opSector);
                        setSectorsMenuOpen(false);
                        if (activeTab === 'versoes') {
                          setActiveTab('geral');
                        }
                      }
                    }}
                    aria-expanded={isExpanded}
                    className="flex-1 flex items-center justify-between gap-2 text-left rounded-xl p-1 -m-1 hover:bg-slate-50/80 transition-colors cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg text-white flex items-center justify-center shadow-xs shrink-0 ${opColor.tag}`}
                      >
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider truncate">
                          {opSector}
                        </h2>
                        <p className="text-[10px] text-slate-500 truncate">
                          {isSelected ? 'Filtro ativo' : 'Operação dedicada'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                          isSelected
                            ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                            : opActiveCount > 0
                              ? `${opColor.badge} border`
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {opActiveCount}
                      </span>
                      <span className="p-1 rounded-lg text-slate-500">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </div>
                  </button>

                  {isSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSector('Todos');
                        setOpenDedicatedOpMenu(null);
                      }}
                      className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-colors cursor-pointer shrink-0"
                      title={`Limpar filtro de ${opSector}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Menu de Compras dedicado da operação (Foto 2) */}
                {isExpanded && (
                  <nav className="mt-3 space-y-1.5" aria-label={`Menu de Compras - ${opSector}`}>
                    {/* Solicitações em Aberto */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('geral')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'geral'
                          ? 'bg-slate-900 text-white font-bold border-slate-900 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-slate-100 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Layers className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'geral' ? 'text-amber-400' : 'text-slate-400'}`} />
                        <span className="truncate">Solicitações em Aberto</span>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                        isSelected && activeTab === 'geral' ? 'bg-slate-800 text-amber-300' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {opActiveCount}
                      </span>
                    </button>

                    {/* Aguardando Cotação */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('cotacao')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'cotacao'
                          ? 'bg-amber-600 text-white font-bold border-amber-600 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-amber-50 hover:text-amber-900 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Clock className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'cotacao' ? 'text-white' : 'text-amber-600'}`} />
                        <span className="truncate">Aguardando Cotação</span>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                        isSelected && activeTab === 'cotacao' ? 'bg-amber-700 text-amber-100' : 'bg-amber-100 text-amber-900'
                      }`}>
                        {opWaitingQuoteCount}
                      </span>
                    </button>

                    {/* Em Aprovação */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('aprovadores')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'aprovadores'
                          ? 'bg-purple-700 text-white font-bold border-purple-700 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-purple-50 hover:text-purple-900 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ShieldCheck className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'aprovadores' ? 'text-white' : 'text-purple-600'}`} />
                        <span className="truncate">Em Aprovação</span>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                        isSelected && activeTab === 'aprovadores' ? 'bg-purple-800 text-purple-100' : 'bg-purple-100 text-purple-900'
                      }`}>
                        {opApproversCount}
                      </span>
                    </button>

                    {/* Liberadas para Compra */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('liberadas')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'liberadas'
                          ? 'bg-emerald-700 text-white font-bold border-emerald-700 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CheckCircle2 className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'liberadas' ? 'text-white' : 'text-emerald-600'}`} />
                        <span className="truncate">Liberadas para Compra</span>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                        isSelected && activeTab === 'liberadas' ? 'bg-emerald-800 text-emerald-100' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {opReleasedCount}
                      </span>
                    </button>

                    {/* Compras Realizadas */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('compras_realizadas')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'compras_realizadas'
                          ? 'bg-cyan-700 text-white font-bold border-cyan-700 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-cyan-50 hover:text-cyan-900 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ShoppingCart className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'compras_realizadas' ? 'text-white' : 'text-cyan-600'}`} />
                        <span className="truncate">Compras Realizadas</span>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                        isSelected && activeTab === 'compras_realizadas' ? 'bg-cyan-800 text-cyan-100' : 'bg-cyan-100 text-cyan-900'
                      }`}>
                        {opPurchasedCount}
                      </span>
                    </button>

                    {/* Solicitações em Atraso (+48h) */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('atrasadas')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'atrasadas'
                          ? 'bg-rose-700 text-white font-bold border-rose-700 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-rose-50 hover:text-rose-800 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AlertTriangle className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'atrasadas' ? 'text-white' : 'text-rose-600'}`} />
                        <span className="truncate">Solicitações em Atraso (+48h)</span>
                      </div>
                      {opDelayedCount > 0 ? (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                          isSelected && activeTab === 'atrasadas' ? 'bg-rose-900 text-rose-100' : 'bg-rose-600 text-white animate-pulse'
                        }`}>
                          {opDelayedCount}
                        </span>
                      ) : (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
                          isSelected && activeTab === 'atrasadas' ? 'bg-rose-800 text-rose-200' : 'bg-slate-100 text-slate-600'
                        }`}>
                          0
                        </span>
                      )}
                    </button>

                    {/* Pedidos em Atraso */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('pedidos_atrasados')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'pedidos_atrasados'
                          ? 'bg-rose-800 text-white font-bold border-rose-800 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-rose-50 hover:text-rose-900 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PackageX className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'pedidos_atrasados' ? 'text-white' : 'text-rose-600'}`} />
                        <span className="truncate">Pedidos em Atraso</span>
                      </div>
                      {opDelayedOrdersCount > 0 ? (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                          isSelected && activeTab === 'pedidos_atrasados' ? 'bg-rose-950 text-rose-100' : 'bg-rose-600 text-white animate-pulse'
                        }`}>
                          {opDelayedOrdersCount}
                        </span>
                      ) : (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
                          isSelected && activeTab === 'pedidos_atrasados' ? 'bg-rose-900 text-rose-200' : 'bg-slate-100 text-slate-600'
                        }`}>
                          0
                        </span>
                      )}
                    </button>

                    {/* Histórico de Compras */}
                    <button
                      type="button"
                      onClick={() => selectOpTab('faturados')}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                        isSelected && activeTab === 'faturados'
                          ? 'bg-slate-900 text-white font-bold border-slate-900 shadow-xs'
                          : 'bg-white/80 text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 border-transparent font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <History className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'faturados' ? 'text-emerald-400' : 'text-emerald-600'}`} />
                        <span className="truncate">Histórico de Compras</span>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                        isSelected && activeTab === 'faturados' ? 'bg-emerald-900 text-emerald-200' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {opHistoryCount}
                      </span>
                    </button>

                    {/* Dashboard Consolidado (Gestor / Master) */}
                    {isManagerOrMaster && (
                      <button
                        type="button"
                        onClick={() => selectOpTab('dashboard')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer border ${
                          isSelected && activeTab === 'dashboard'
                            ? 'bg-indigo-700 text-white font-bold border-indigo-700 shadow-xs'
                            : 'bg-white/80 text-slate-700 hover:bg-indigo-50 hover:text-indigo-800 border-transparent font-medium'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <BarChart3 className={`w-4 h-4 shrink-0 ${isSelected && activeTab === 'dashboard' ? 'text-white' : 'text-indigo-600'}`} />
                          <span className="truncate">Dashboard Consolidado</span>
                        </div>
                      </button>
                    )}

                    {/* Resumo compacto de gasto e botão limpar filtro */}
                    <div className="pt-2 mt-2 border-t border-slate-200/80 space-y-1.5">
                      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Total Gasto (Histórico)</span>
                        <span className="font-bold text-emerald-700 font-mono">{formatCurrency(opTotalSpent)}</span>
                      </div>
                      {isSelected && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSector('Todos');
                            setOpenDedicatedOpMenu(null);
                          }}
                          className="w-full text-center py-1 text-[11px] text-slate-700 hover:text-slate-950 font-semibold hover:bg-white rounded-lg transition-colors cursor-pointer"
                        >
                          Limpar filtro
                        </button>
                      )}
                    </div>
                  </nav>
                )}
              </div>
            );
          })}
              </>
            );
          })()}
        </aside>

        {/* MAIN WORKSPACE COLUMN */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {/* Active View Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
            <div>
              <div className="flex items-center gap-2.5">
                {activeTab === 'geral' && <Layers className="w-5 h-5 text-slate-700" />}
                {activeTab === 'cotacao' && <Clock className="w-5 h-5 text-amber-600" />}
                {activeTab === 'aprovadores' && <ShieldCheck className="w-5 h-5 text-purple-600" />}
                {activeTab === 'liberadas' && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                {activeTab === 'compras_realizadas' && <ShoppingCart className="w-5 h-5 text-cyan-700" />}
                {activeTab === 'atrasadas' && <AlertTriangle className="w-5 h-5 text-rose-600" />}
                {activeTab === 'pedidos_atrasados' && <PackageX className="w-5 h-5 text-rose-700" />}
                {activeTab === 'faturados' && <History className="w-5 h-5 text-emerald-600" />}
                {activeTab === 'dashboard' && <BarChart3 className="w-5 h-5 text-indigo-600" />}
                {activeTab === 'versoes' && <GitBranch className="w-5 h-5 text-amber-500" />}
                <h1 className="text-base font-bold text-slate-900">
                  {activeTab === 'geral' && 'Solicitações em Aberto'}
                  {activeTab === 'cotacao' && 'Solicitações Aguardando Cotação'}
                  {activeTab === 'aprovadores' && 'Em Aprovação'}
                  {activeTab === 'liberadas' && 'Liberadas para Compra'}
                  {activeTab === 'compras_realizadas' && 'Compras Realizadas (Aguardando Entrega / NF)'}
                  {activeTab === 'atrasadas' && 'Solicitações em Atraso (+48h)'}
                  {activeTab === 'pedidos_atrasados' && 'Pedidos de Compra em Atraso'}
                  {activeTab === 'faturados' && 'Histórico de Compras (Entregues)'}
                  {activeTab === 'dashboard' && 'Dashboard Consolidado'}
                  {activeTab === 'versoes' && 'Controle de Versões & Revisores'}
                </h1>
              </div>
            </div>

            {/* Sector indicator if filtered */}
            {selectedSector !== 'Todos' && (
              <div className="flex items-center gap-1.5 px-3 py-1 bg-cyan-50 border border-cyan-200 text-cyan-900 rounded-lg text-xs font-semibold self-start sm:self-auto">
                <Building2 className="w-3.5 h-3.5 text-cyan-700" />
                <span>Área: {selectedSector}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSector('Todos');
                    setOpenDedicatedOpMenu(null);
                  }}
                  className="ml-1 text-cyan-700 hover:text-cyan-950 transition-colors"
                  title="Limpar filtro de área"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

      {/* Tab Content: Requests List */}
      {(activeTab === 'geral' || activeTab === 'cotacao' || activeTab === 'aprovadores' || activeTab === 'liberadas' || activeTab === 'compras_realizadas' || activeTab === 'atrasadas' || activeTab === 'pedidos_atrasados' || activeTab === 'faturados') && (
        <div className="space-y-4">
          
          {/* Search & Filter Toolbar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            
            {/* Search */}
            <div className="relative w-full sm:w-96">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por item, fornecedor, setor, código ou OC..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-cyan-500 outline-hidden"
              />
            </div>

            {/* Status & Project Selectors */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-medium focus:ring-2 focus:ring-cyan-500 outline-hidden"
                >
                  <option value="todos">Todos os Status Operacionais</option>
                  <option value="aguardando_cotacao">🟠 Aguardando Cotação (Pendente Compras)</option>
                  <option value="liberadas">🟢 Liberadas para Compra (Aprovação Concluída)</option>
                  <option value="aguardando_aprovacao">⏳ Aguardando Aprovação (Não Liberadas)</option>
                  <option value="em_atraso">⚠️ Solicitação em atraso (+48h)</option>
                  <option value="pedido_em_atraso">🚨 Pedidos em Atraso (Entrega)</option>
                  <option value="recebido_em_compras">Recebido em Compras</option>
                  <option value="em_cotacao">Em Cotação com Fornecedores</option>
                  <option value="em_aprovacao">Em Aprovação Diretoria</option>
                  <option value="pedido_emitido">Pedido de Compra Emitido</option>
                  <option value="compra_realizada">Compra Realizada</option>
                  <option value="entrega_parcial">📦 Entrega Parcial</option>
                  <option value="em_transito">Em Trânsito / Transporte</option>
                  <option value="entregue">Recebido Completo</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="w-full sm:w-auto px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-semibold focus:ring-2 focus:ring-cyan-500 outline-hidden"
                >
                  <option value="todos">Todos os Projetos</option>
                  {storage.getAllProjectNames().map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Requests Table / Card List */}
          {filteredRequests.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
              <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-800">
                Nenhuma solicitação encontrada
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {searchQuery || statusFilter !== 'todos' || selectedSector !== 'Todos'
                  ? 'Tente remover os filtros de setor ou texto de pesquisa.'
                  : 'Nenhuma solicitação aguarda atendimento no momento.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((req) => {
                const statusInfo = getPurchaseStatusInfo(req.purchaseStatus);
                const approvalInfo = getManagerApprovalInfo(req.managerApprovalStatus);
                const releaseInfo = getRequestPurchaseReleaseInfo(req);
                const sectorColor = getSectorColor(req.sector);
                const hasPrice = req.totalPrice !== undefined && req.totalPrice > 0;
                const delayInfo = getRequestDelayInfo(req);
                const approverDelayInfo = getApproverDelayInfo(req);
                const orderDelayed = isOrderDelayed(req);

                return (
                  <div
                    key={req.id}
                    className={`bg-white p-5 rounded-2xl border transition-all group ${
                      orderDelayed
                        ? 'border-rose-400 ring-2 ring-rose-100 shadow-sm'
                        : delayInfo.isDelayed || approverDelayInfo.isDelayed
                        ? 'border-rose-300 ring-2 ring-rose-100 shadow-sm'
                        : req.purchaseStatus === 'entrega_parcial'
                        ? 'border-amber-300 ring-1 ring-amber-100 hover:border-amber-500 hover:shadow-md'
                        : isPurchasedInProgress(req)
                        ? 'border-cyan-300 hover:border-cyan-500 hover:shadow-md'
                        : isRequestReleasedWaitingPurchase(req)
                        ? 'border-emerald-300 hover:border-emerald-500 hover:shadow-md'
                        : 'border-slate-200 hover:border-cyan-500 hover:shadow-md'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      
                      {/* Left: Code, Sector Pill, Title, Details */}
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                            {req.code}
                          </span>
                          
                          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${sectorColor.badge}`}>
                            Setor: {req.sector}
                          </span>

                          {req.project && (
                            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shadow-2xs ${getProjectColor(req.project).badge}`}>
                              {req.project}
                            </span>
                          )}

                          <span className="text-[11px] text-slate-400">
                            • Solicitante: <strong>{req.requesterName}</strong> ({formatDate(req.createdAt)})
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <h3 
                            onClick={() => onSelectRequest(req)}
                            className="text-base font-bold text-slate-900 group-hover:text-cyan-800 transition-colors cursor-pointer"
                          >
                            {req.title}
                          </h3>
                        </div>

                        {req.description && (
                          <p className="text-xs text-slate-600 line-clamp-2">
                            {req.description}
                          </p>
                        )}

                        {/* Callout de Liberação para Compra após Aprovação */}
                        {isRequestReleasedWaitingPurchase(req) && (
                          <div 
                            id={`callout-liberada-${req.id}`}
                            className="p-2.5 bg-emerald-50/90 rounded-xl border border-emerald-300 text-xs text-emerald-950 mt-1 flex items-center justify-between gap-2 shadow-2xs"
                          >
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>
                                <strong>Liberada para Compra:</strong> {releaseInfo.description}
                              </span>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-900 bg-emerald-200/80 px-2 py-0.5 rounded border border-emerald-400 shrink-0">
                              Aprovação Ok
                            </span>
                          </div>
                        )}

                        {/* Callout de Compra Realizada (Aguardando Entrega / NF) */}
                        {(req.purchaseStatus === 'compra_realizada' || req.purchaseStatus === 'em_transito') && (
                          <div 
                            id={`callout-compra-realizada-${req.id}`}
                            className="p-2.5 bg-cyan-50/90 rounded-xl border border-cyan-300 text-xs text-cyan-950 mt-1 flex items-center justify-between gap-2 shadow-2xs"
                          >
                            <div className="flex items-center gap-2">
                              <ShoppingCart className="w-4 h-4 text-cyan-700 shrink-0" />
                              <span>
                                <strong>Compra Realizada:</strong> Pedido efetuado{req.purchaseDate ? ` em ${formatDate(req.purchaseDate)}` : ''} — aguardando entrega no setor.
                                {req.invoices && req.invoices.length > 0
                                  ? ` (${req.invoices.length} ${req.invoices.length === 1 ? 'NF anexada' : 'NFs anexadas'})`
                                  : ''}
                              </span>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-900 bg-cyan-200/80 px-2 py-0.5 rounded border border-cyan-400 shrink-0">
                              Comprado
                            </span>
                          </div>
                        )}

                        {/* Callout de Entrega Parcial (Permanece em Compras Realizadas até Recebido Completo) */}
                        {req.purchaseStatus === 'entrega_parcial' && (() => {
                          const totalItems = req.items?.length || 0;
                          const receivedCount = req.items ? req.items.filter(i => i.received).length : 0;
                          return (
                            <div 
                              id={`callout-entrega-parcial-${req.id}`}
                              className="p-2.5 bg-amber-50/90 rounded-xl border border-amber-300 text-xs text-amber-950 mt-1 flex items-start justify-between gap-2 shadow-2xs"
                            >
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <PackageOpen className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                                <div className="min-w-0 space-y-1">
                                  <span>
                                    <strong>Entrega Parcial:</strong> Registrada
                                    {req.deliveryReceivedBy ? ` por ${req.deliveryReceivedBy}` : ''}
                                    {req.deliveryReceivedAt ? ` em ${formatDateTime(req.deliveryReceivedAt)}` : ''}.
                                    {totalItems > 0 ? ` (${receivedCount}/${totalItems} ${totalItems === 1 ? 'item recebido' : 'itens recebidos'})` : ''}
                                    {' '}Aguardando recebimento completo para mover ao Histórico.
                                  </span>
                                  {req.items && req.items.length > 0 && receivedCount > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                      {req.items.map((it, idx) => (
                                        <span
                                          key={it.id || idx}
                                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                                            it.received
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                              : 'bg-white text-amber-900 border-amber-200'
                                          }`}
                                        >
                                          {it.received ? '✓ ' : '⏳ '}
                                          {it.name}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {req.deliveryReceiptNotes && (
                                    <p className="text-amber-900 mt-1 whitespace-pre-line font-medium">
                                      Obs.: {req.deliveryReceiptNotes}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900 bg-amber-200/90 px-2 py-0.5 rounded border border-amber-400 shrink-0">
                                {totalItems > 0 ? `Parcial (${receivedCount}/${totalItems})` : 'Entrega Parcial'}
                              </span>
                            </div>
                          );
                        })()}

                        {/* Callout de Pedido Entregue (Histórico) */}
                        {req.purchaseStatus === 'entregue' && (
                          <div 
                            id={`callout-compra-concluida-${req.id}`}
                            className="p-2.5 bg-emerald-50/80 rounded-xl border border-emerald-300 text-xs text-emerald-950 mt-1 flex items-start justify-between gap-2 shadow-2xs"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <PackageCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <span>
                                  <strong>Recebido Completo:</strong> Compra finalizada e arquivada no Histórico de Compras
                                  {req.deliveryReceivedBy ? ` (confirmado por ${req.deliveryReceivedBy}${req.deliveryReceivedAt ? ` em ${formatDateTime(req.deliveryReceivedAt)}` : ''})` : ''}.
                                  {req.purchaseOrderNumber ? ` (OC: ${req.purchaseOrderNumber})` : ''}
                                  {req.invoices && req.invoices.length > 0
                                    ? ` • ${req.invoices.length} ${req.invoices.length === 1 ? 'NF anexada' : 'NFs anexadas'}`
                                    : ''}
                                </span>
                                {req.deliveryReceiptNotes && (
                                  <p className="text-emerald-900 mt-1 whitespace-pre-line">
                                    Obs.: {req.deliveryReceiptNotes}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-900 bg-emerald-200/90 px-2 py-0.5 rounded border border-emerald-400 shrink-0">
                              Histórico
                            </span>
                          </div>
                        )}

                        {!releaseInfo.isReleased && req.purchaseStatus === 'em_aprovacao' && (
                          <div 
                            id={`callout-aguardando-alcada-${req.id}`}
                            className="p-2.5 bg-purple-50/90 rounded-xl border border-purple-200 text-xs text-purple-950 mt-1 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2">
                              <ShieldCheck className="w-4 h-4 text-purple-600 shrink-0" />
                              <span>
                                <strong>Aguardando Alçada:</strong> Tramitando na vez de <strong>{req.approvals?.currentApprover || 'Aprovadores'}</strong>. Aguardar aprovação final antes de efetivar compra.
                              </span>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-800 bg-white px-2 py-0.5 rounded border border-purple-200 shrink-0">
                              Não Liberada
                            </span>
                          </div>
                        )}

                        {/* Callout de Aguardando Cotação */}
                        {!releaseInfo.isReleased && isRequestWaitingQuote(req) && req.managerApprovalStatus === 'aprovado' && (
                          <div 
                            id={`callout-cotacao-${req.id}`}
                            className="p-2.5 bg-amber-50/90 rounded-xl border border-amber-300 text-xs text-amber-950 mt-1 flex items-center justify-between gap-2 shadow-2xs"
                          >
                            <div className="flex items-center gap-2">
                              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>
                                <strong>Aguardando Cotação:</strong> Aprovada pelo Gestor.
                              </span>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded border border-amber-400 shrink-0">
                              Cotação Pendente
                            </span>
                          </div>
                        )}

                        {req.managerApprovalStatus === 'pendente' && (
                          <div 
                            id={`callout-pendente-gestor-${req.id}`}
                            className="p-2.5 bg-amber-50/90 rounded-xl border border-amber-200 text-xs text-amber-950 mt-1 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>
                                <strong>Aguardando Gestor:</strong> Solicitação aguarda aprovação gerencial de <strong>{req.sector}</strong>. Bloqueada para compra.
                              </span>
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 bg-white px-2 py-0.5 rounded border border-amber-200 shrink-0">
                              Pendente Gestor
                            </span>
                          </div>
                        )}

                        {/* Callout de Alerta de Solicitação em atraso (Compras sem orçamento > 48h) */}
                        {delayInfo.isDelayed && (
                          <div 
                            id={`callout-atraso-${req.id}`}
                            className="p-2.5 bg-rose-50/80 rounded-xl border border-rose-200 text-xs text-rose-950 mt-1 flex items-center gap-2"
                          >
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                            <span>
                              <strong>Solicitação em atraso:</strong> Recebida pela Central de Compras há <strong>{delayInfo.hoursElapsed} horas</strong> (prazo operacional de 48h excedido sem preenchimento de orçamento).
                            </span>
                          </div>
                        )}

                        {/* Callout de Alerta de Aprovação em atraso (Aprovadores > 48h) */}
                        {approverDelayInfo.isDelayed && (
                          <div 
                            id={`callout-atraso-aprovador-${req.id}`}
                            className="p-2.5 bg-rose-50/80 rounded-xl border border-rose-200 text-xs text-rose-950 mt-1 flex items-center gap-2"
                          >
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                            <span>
                              <strong>Aprovação em atraso:</strong> Na área de Aprovadores há <strong>{approverDelayInfo.hoursElapsed} horas</strong> (prazo operacional de 48h excedido — aguardando <strong>{approverDelayInfo.currentApprover}</strong>).
                            </span>
                          </div>
                        )}

                        {/* Callout de Alerta de Pedido em atraso na entrega */}
                        {orderDelayed && (
                          <div 
                            id={`callout-pedido-atraso-${req.id}`}
                            className="p-2.5 bg-rose-50 rounded-xl border border-rose-300 text-xs text-rose-950 mt-1 flex items-center justify-between gap-2 shadow-2xs"
                          >
                            <div className="flex items-center gap-2">
                              <PackageX className="w-4 h-4 text-rose-600 shrink-0" />
                              <span>
                                <strong>Pedido em Atraso:</strong> Entrega pendente além da data ou prazo prometido pelo fornecedor.
                              </span>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-900 bg-rose-200/90 px-2 py-0.5 rounded border border-rose-400 shrink-0">
                              Entrega Atrasada
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500">
                          <span>
                            {req.items && req.items.length > 1 ? (
                              <>
                                <span className="inline-flex items-center gap-1 font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md mr-1">
                                  {req.items.length} itens inclusos
                                </span>
                                Quantidade total: <strong className="text-slate-800">{req.quantity} {req.unit}</strong>
                              </>
                            ) : (
                              <>Quantidade: <strong className="text-slate-800">{req.quantity} {req.unit}</strong></>
                            )}
                          </span>
                          <span>
                            Prioridade: <strong className="text-slate-800 capitalize">{req.priority}</strong>
                          </span>
                          {req.supplier && (
                            <span>
                              Fornecedor: <strong className="text-slate-800">{req.supplier}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right: Value, Pricing Status & Primary Action */}
                      <div className="flex items-center justify-between lg:justify-end gap-5 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                        
                        {/* Price Display */}
                        {hasPrice && (
                          <div className="text-left lg:text-right min-w-32">
                            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">
                              Valor de Compra
                            </span>
                            <div>
                              <span className="text-lg font-extrabold text-emerald-800 tracking-tight">
                                {formatCurrency(req.totalPrice)}
                              </span>
                              <div className="flex items-center gap-1 justify-end text-[10px] text-emerald-700 font-semibold">
                                {((req.quotes && req.quotes.length > 0) || (req.items && req.items.some(i => i.quotes && i.quotes.length > 0))) && (
                                  releaseInfo.isReleased ? (
                                    <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">
                                      Orçamento Aprovado
                                    </span>
                                  ) : (
                                    <span className="bg-cyan-100 text-cyan-800 px-1.5 py-0.2 rounded font-bold">
                                      {(req.quotes && req.quotes.length > 0
                                        ? req.quotes.length
                                        : req.items?.reduce((acc, it) => acc + (it.quotes?.length || 0), 0)) || 0} orç.
                                    </span>
                                  )
                                )}
                                <span>Definido por Compras</span>
                              </div>
                              {(req.paymentMethod || req.paymentTerms || req.deliveryDeadline) && (
                                <div className="text-[10px] text-slate-500 font-medium">
                                  {req.paymentMethod ? req.paymentMethod : ''}
                                  {req.paymentMethod && req.paymentTerms ? ` (${req.paymentTerms})` : req.paymentTerms ? `Pagto: ${req.paymentTerms}` : ''}
                                  {(req.paymentMethod || req.paymentTerms) && req.deliveryDeadline ? ' • ' : ''}
                                  {req.deliveryDeadline ? `Entrega: ${req.deliveryDeadline}` : ''}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            onClick={() => onSelectRequest(req)}
                            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            title="Ver detalhes completos"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>

                          {/* Ação rápida: Marcar como Compra Realizada (quando liberada para compra) */}
                          {isRequestReleasedWaitingPurchase(req) && (
                            <button
                              id={`quick-mark-purchased-${req.id}`}
                              type="button"
                              onClick={() => handleQuickMarkPurchased(req)}
                              title="Confirmar que a compra já foi efetuada e mover para Compras Realizadas"
                              className="px-3 py-2 rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              <span>Compra Realizada</span>
                            </button>
                          )}

                          {/* Ação rápida: Confirmar Entrega (quando já comprada) */}
                          {isPurchasedInProgress(req) && (
                            <button
                              id={`quick-mark-delivered-${req.id}`}
                              type="button"
                              onClick={() => handleQuickMarkDelivered(req)}
                              title="Confirmar entrega no setor e mover para Histórico de Compras"
                              className="px-3 py-2 rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>Confirmar Entrega</span>
                            </button>
                          )}

                          {(() => {
                            const isBlockedByManager = req.managerApprovalStatus !== 'aprovado';
                            const isPurchasedOrDone = isPurchasedInProgress(req) || isHistoryCompleted(req);
                            return (
                              <button
                                id={`manage-order-${req.id}`}
                                type="button"
                                disabled={isBlockedByManager}
                                onClick={() => {
                                  if (!isBlockedByManager) {
                                    onOpenManageOrder(req);
                                  }
                                }}
                                title={
                                  req.managerApprovalStatus === 'pendente'
                                    ? 'Disponível somente após aprovação do gestor do setor'
                                    : req.managerApprovalStatus === 'reprovado'
                                    ? 'Solicitação reprovada pelo gestor'
                                    : undefined
                                }
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors ${
                                  isBlockedByManager
                                    ? 'bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed opacity-75'
                                    : hasPrice
                                    ? 'bg-cyan-700 hover:bg-cyan-800 text-white cursor-pointer'
                                    : 'bg-amber-600 hover:bg-amber-700 text-white ring-2 ring-amber-300 animate-pulse cursor-pointer'
                                }`}
                              >
                                {isBlockedByManager ? (
                                  <Lock className="w-3.5 h-3.5" />
                                ) : (
                                  <DollarSign className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isPurchasedOrDone
                                    ? 'Gerenciar / Anexar NF'
                                    : hasPrice
                                      ? 'Gerenciar Cotações & Pedido'
                                      : 'Inserir Cotação de Compra'}
                                </span>
                              </button>
                            );
                          })()}
                        </div>

                      </div>

                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* Tab 4: Consolidated Monthly Spend Dashboard across all 9 sectors (Exclusivo Gestores e Master) */}
      {isManagerOrMaster && activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="p-4 bg-cyan-50/70 border border-cyan-200 rounded-xl text-xs text-cyan-950 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-cyan-700 shrink-0" />
            <span>
              <strong>Visão Financeira Geral:</strong> Demonstrativo mensal consolidado de todas as aquisições corporativas efetuadas pelo Setor de Compras para os 9 setores da empresa.
            </span>
          </div>

          <MonthlySpendChart
            requests={allRequests}
            targetSector={selectedSector}
          />
        </div>
      )}

      {/* Tab 5: Controle de Versões & Homologação (Exclusivo Master) */}
      {currentUser.role === 'master' && activeTab === 'versoes' && (
        <VersionControlPanel 
          currentUser={currentUser}
        />
      )}

        </main>
      </div>

    </div>
  );
};
