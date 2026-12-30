import React, { useState, useMemo, useEffect } from 'react';
import { User, PurchaseRequest, SectorType, ProjectType, isDedicatedOperationSector } from '../types';
import { storage, canRegisterDeliveryReceipt } from '../storage';
import { 
  formatCurrency, 
  formatDate, 
  formatDateTime,
  getPurchaseStatusInfo, 
  getLatestRequestStatusInfo,
  getManagerApprovalInfo, 
  getSectorColor,
  getProjectColor,
  getRequestDelayInfo,
  getApproverDelayInfo,
  getRequestPurchaseReleaseInfo,
  isPurchaseCompletedForBilling,
  isOrderDelayed,
  getUserAllowedSectors,
  userRepresentsSector
} from '../utils';
import { MonthlySpendChart } from './MonthlySpendChart';
import { 
  Plus, 
  Search, 
  Filter, 
  Users, 
  CheckCircle2, 
  Clock, 
  DollarSign, 
  FileText, 
  ShieldCheck, 
  ExternalLink,
  ChevronRight,
  TrendingUp,
  AlertCircle,
  AlertTriangle,
  PackageX,
  PackageCheck,
  PackageOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  Bell,
  GitBranch,
  BarChart3,
  Sparkles
} from 'lucide-react';
import { VersionControlPanel } from './VersionControlPanel';
import { DeliveryReceiptModal } from './DeliveryReceiptModal';

interface SectorViewProps {
  currentUser: User;
  isDevMode?: boolean;
  onOpenNewRequest: () => void;
  onOpenManageUsers: () => void;
  onSelectRequest: (req: PurchaseRequest) => void;
  requestsVersion: number;
}

export const SectorView: React.FC<SectorViewProps> = ({
  currentUser,
  isDevMode = false,
  onOpenNewRequest,
  onOpenManageUsers,
  onSelectRequest,
  requestsVersion,
}) => {
  const [activeTab, setActiveTab] = useState<'solicitacoes' | 'aprovacoes' | 'dashboard' | 'versoes'>('solicitacoes');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [projectFilter, setProjectFilter] = useState<string>('todos');
  const [dashboardScope, setDashboardScope] = useState<'setor' | 'consolidado'>('setor');
  const [localVersion, setLocalVersion] = useState(0);
  const [approvalFeedback, setApprovalFeedback] = useState<string | null>(null);
  const [receiptModalReq, setReceiptModalReq] = useState<PurchaseRequest | null>(null);
  const [selectedSectorFilter, setSelectedSectorFilter] = useState<SectorType | 'todos'>('todos');

  const userSectors = useMemo(() => getUserAllowedSectors(currentUser), [currentUser]);
  const isMultiSector = userSectors.length > 1;

  useEffect(() => {
    if (selectedSectorFilter !== 'todos' && !userSectors.includes(selectedSectorFilter)) {
      setSelectedSectorFilter('todos');
    }
  }, [userSectors, selectedSectorFilter]);

  // STRICT ISOLATION: Get only requests belonging to the sector(s) this user represents
  const allRepresentedRequests = useMemo(() => {
    const list = storage.getRequestsForUser(currentUser);
    return list.filter(r => userSectors.includes(r.sector));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, userSectors, requestsVersion, localVersion]);

  const sectorRequests = useMemo(() => {
    if (isMultiSector && selectedSectorFilter !== 'todos') {
      return allRepresentedRequests.filter(r => r.sector === selectedSectorFilter);
    }
    return allRepresentedRequests;
  }, [allRepresentedRequests, isMultiSector, selectedSectorFilter]);

  const sectorUsers = useMemo(() => {
    return storage.getUsers().filter(u => userSectors.some(sec => userRepresentsSector(u, sec)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userSectors, requestsVersion]);

  const sectorColor = getSectorColor(currentUser.sector);
  const isManager =
    currentUser.role === 'gestor' ||
    currentUser.role === 'master' ||
    currentUser.role === 'aprovador';

  useEffect(() => {
    if (!isManager && (activeTab === 'dashboard' || activeTab === 'versoes')) {
      setActiveTab('solicitacoes');
    } else if (currentUser.role !== 'master' && activeTab === 'versoes') {
      setActiveTab('solicitacoes');
    }
  }, [isManager, currentUser.role, activeTab]);

  // Sector metrics
  const pendingManagerApprovals = useMemo(() => {
    return sectorRequests.filter(r => r.managerApprovalStatus === 'pendente');
  }, [sectorRequests]);

  const totalSectorSpent = useMemo(() => {
    return sectorRequests
      .filter(r => isPurchaseCompletedForBilling(r))
      .reduce((acc, r) => acc + (r.totalPrice || 0), 0);
  }, [sectorRequests]);

  const activeOrdersCount = useMemo(() => {
    return sectorRequests.filter(
      r =>
        r.managerApprovalStatus === 'aprovado' &&
        r.purchaseStatus !== 'entregue' &&
        r.purchaseStatus !== 'cancelado' &&
        r.purchaseStatus !== 'reprovado_aprovadores'
    ).length;
  }, [sectorRequests]);

  // Filtered requests list
  const displayedRequests = useMemo(() => {
    let list = sectorRequests;

    if (activeTab === 'aprovacoes') {
      list = list.filter(r => r.managerApprovalStatus === 'pendente');
    } else {
      if (statusFilter !== 'todos') {
        if (statusFilter === 'pendente_gestor') {
          list = list.filter(r => r.managerApprovalStatus === 'pendente');
        } else if (statusFilter === 'com_valor') {
          list = list.filter(r => r.totalPrice !== undefined && r.totalPrice > 0);
        } else if (statusFilter === 'pedido_em_atraso') {
          list = list.filter(r => isOrderDelayed(r) || r.purchaseStatus === 'pedido_em_atraso');
        } else {
          list = list.filter(r => r.purchaseStatus === statusFilter);
        }
      }

      if (projectFilter !== 'todos') {
        list = list.filter(r => r.project === projectFilter);
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        r =>
          (r.title || '').toLowerCase().includes(q) ||
          (r.code || '').toLowerCase().includes(q) ||
          (r.requesterName || '').toLowerCase().includes(q) ||
          (r.project || '').toLowerCase().includes(q) ||
          (r.description || '').toLowerCase().includes(q) ||
          (r.purchaseOrderNumber || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [sectorRequests, activeTab, statusFilter, projectFilter, searchQuery]);

  return (
    <div className="space-y-6">
      
      {/* Sector Banner & Identity Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {isMultiSector ? (
                <>
                  <span className="text-xs font-bold px-3 py-1 rounded-full border bg-indigo-50 text-indigo-800 border-indigo-200">
                    Múltiplos Setores ({userSectors.length})
                  </span>
                  {userSectors.map(sec => (
                    <span key={sec} className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${getSectorColor(sec).badge}`}>
                      {sec}
                    </span>
                  ))}
                </>
              ) : (
                <span className={`text-xs font-bold px-3 py-1 rounded-full border ${sectorColor.badge}`}>
                  Área Restrita: Setor {currentUser.sector}
                </span>
              )}
              {isManager ? (
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Gestão da Área
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-500">
                  {isMultiSector ? 'Solicitante Multi-Setor' : 'Colaborador do Setor'}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-1.5">
              Painel de Compras • {isMultiSector && selectedSectorFilter === 'todos' ? userSectors.join(' / ') : isMultiSector ? selectedSectorFilter : currentUser.sector}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {isManager
                ? isMultiSector
                  ? `Você gerencia e aprova solicitações dos setores: ${userSectors.join(', ')}.`
                  : `Você é o gestor responsável por aprovar solicitações e gerenciar os usuários do setor de ${currentUser.sector}.`
                : isMultiSector
                  ? `Você representa ${userSectors.length} setores (${userSectors.join(', ')}). Ao criar uma solicitação, escolha o setor correspondente.`
                  : `Acompanhe suas solicitações, aprovações gerenciais e os valores faturados por Compras.`}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isManager && (
              <button
                id="manage-sector-users-button"
                onClick={onOpenManageUsers}
                className="px-3.5 py-2 rounded-xl border border-slate-300 hover:border-indigo-500 hover:bg-indigo-50/40 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors"
              >
                <Users className="w-4 h-4 text-indigo-600" />
                <span>Equipe ({sectorUsers.length})</span>
              </button>
            )}

            <button
              id="new-request-button"
              onClick={onOpenNewRequest}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Solicitação de Compra</span>
            </button>
          </div>
        </div>

        {/* Multi-Sector Quick Filter Bar */}
        {isMultiSector && (
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
              Filtrar por Setor:
            </span>
            <button
              type="button"
              onClick={() => setSelectedSectorFilter('todos')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer border ${
                selectedSectorFilter === 'todos'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Todos ({allRepresentedRequests.length})
            </button>
            {userSectors.map(sec => {
              const count = allRepresentedRequests.filter(r => r.sector === sec).length;
              const isSelected = selectedSectorFilter === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSelectedSectorFilter(sec)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer border ${
                    isSelected
                      ? `${getSectorColor(sec).badge} ring-2 ring-indigo-500/30 shadow-2xs`
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {sec} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* 3 Metric Mini-Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6 pt-5 border-t border-slate-100">
          
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Solicitações do Setor
            </span>
            <div className="text-xl font-bold text-slate-900 mt-0.5">
              {sectorRequests.length}
            </div>
            <span className="text-[11px] text-slate-500">
              {activeOrdersCount} em andamento / compras
            </span>
          </div>

          <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200">
            <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider flex items-center justify-between">
              Aprovações Pendentes
              {isManager && pendingManagerApprovals.length > 0 && (
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              )}
            </span>
            <div className="text-xl font-bold text-amber-950 mt-0.5">
              {pendingManagerApprovals.length}
            </div>
            <span className="text-[11px] text-amber-800">
              {isManager ? 'Aguardando sua liberação' : 'Aguardando gestor da área'}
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
              Valores informados por Compras
            </span>
          </div>

        </div>
      </div>

      {/* 2-Column Workspace with Lateral Navigation Menu */}
      <div className="flex flex-col lg:flex-row items-start gap-4 lg:gap-5 xl:gap-6">
        
        {/* LATERAL SIDEBAR: Menu de Navegação do Setor com Alerta */}
        <aside className="w-full lg:w-64 xl:w-72 2xl:w-80 shrink-0 sticky-sidebar-offset space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            
            {/* Sidebar Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Menu do Setor
                  </h2>
                  <p className="text-[10px] text-slate-500">
                    Área: {currentUser.sector}
                  </p>
                </div>
              </div>

              {/* Mobile toggle button */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Alternar menu lateral"
              >
                {mobileMenuOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {/* Menu Links */}
            <div className={`space-y-1.5 ${mobileMenuOpen ? 'block' : 'hidden lg:block'}`}>
              
              {/* 1. Todas as Solicitações */}
              <button
                onClick={() => {
                  setActiveTab('solicitacoes');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-all ${
                  activeTab === 'solicitacoes'
                    ? 'bg-indigo-600 text-white font-bold shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FileText className={`w-4 h-4 ${activeTab === 'solicitacoes' ? 'text-white' : 'text-indigo-600'}`} />
                  <span>Todas as Solicitações</span>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                  activeTab === 'solicitacoes' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}>
                  {sectorRequests.length}
                </span>
              </button>

              {/* 2. Aguardando Aprovação with Alerta de Solicitações Aguardando Aprovação */}
              <button
                id="sector-menu-aguardando-aprovacao"
                onClick={() => {
                  setActiveTab('aprovacoes');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-all border ${
                  activeTab === 'aprovacoes'
                    ? 'bg-amber-500 border-amber-500 text-white font-bold shadow-xs'
                    : isManager && pendingManagerApprovals.length > 0
                      ? 'bg-amber-50/70 border-amber-300 text-amber-950 hover:bg-amber-100'
                      : 'border-transparent text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Clock className={`w-4 h-4 ${
                    activeTab === 'aprovacoes' 
                      ? 'text-white' 
                      : isManager && pendingManagerApprovals.length > 0 
                        ? 'text-amber-600' 
                        : 'text-slate-400'
                  }`} />
                  <span>Aguardando Aprovação</span>
                </div>

                {/* Badge: Alerta pulsante apenas para Gestor, contador neutro para colaborador */}
                {pendingManagerApprovals.length > 0 ? (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold flex items-center gap-1 ${
                    activeTab === 'aprovacoes'
                      ? 'bg-amber-700 text-white'
                      : isManager
                        ? 'bg-amber-500 text-white animate-pulse shadow-2xs'
                        : 'bg-slate-100 text-slate-600'
                  }`}>
                    {isManager && <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />}
                    {pendingManagerApprovals.length}
                  </span>
                ) : (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${
                    activeTab === 'aprovacoes' ? 'bg-amber-600 text-amber-100' : 'bg-slate-100 text-slate-500'
                  }`}>
                    0
                  </span>
                )}
              </button>

              {/* 3. Dashboard Consolidado (Exclusivo Gestores e Master) */}
              {isManager && (
                <button
                  id="sector-menu-dashboard-gastos"
                  onClick={() => {
                    setActiveTab('dashboard');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-all ${
                    activeTab === 'dashboard'
                      ? 'bg-indigo-600 text-white font-bold shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <BarChart3 className={`w-4 h-4 ${activeTab === 'dashboard' ? 'text-white' : 'text-emerald-600'}`} />
                    <span>Dashboard Consolidado</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-semibold ${
                    activeTab === 'dashboard' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {formatCurrency(totalSectorSpent)}
                  </span>
                </button>
              )}

              {/* 4. Controle de Versões & Homologação (Exclusivo Master) */}
              {currentUser.role === 'master' && (
                <button
                  id="sector-menu-controle-versoes"
                  onClick={() => {
                    setActiveTab('versoes');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-all ${
                    activeTab === 'versoes'
                      ? 'bg-indigo-600 text-white font-bold shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <GitBranch className={`w-4 h-4 ${activeTab === 'versoes' ? 'text-white' : 'text-indigo-600'}`} />
                    <span>Controle de Versões</span>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.2 bg-amber-100 text-amber-900 font-bold rounded">
                    Revisores
                  </span>
                </button>
              )}

            </div>

            {/* BOX DE ALERTA: SOLICITAÇÕES AGUARDANDO APROVAÇÃO (EXIBIDO SOMENTE PARA GESTOR / MASTER) */}
            {isManager && (
              pendingManagerApprovals.length > 0 ? (
                <div className="p-3.5 bg-amber-50/90 border border-amber-300 rounded-xl space-y-2 animate-in fade-in">
                  <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Alerta de Aprovação</span>
                  </div>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    <strong>{pendingManagerApprovals.length} {pendingManagerApprovals.length === 1 ? 'solicitação aguardando' : 'solicitações aguardando'}</strong> autorização do gestor para seguir para o setor de Compras.
                  </p>
                  <button
                    onClick={() => {
                      setActiveTab('aprovacoes');
                      setMobileMenuOpen(false);
                    }}
                    className="w-full py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-2xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Aprovar Pedidos ({pendingManagerApprovals.length})</span>
                  </button>
                </div>
              ) : (
                <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Nenhuma aprovação pendente no momento.</span>
                </div>
              )
            )}

            {/* Quick Context Summary in Sidebar */}
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span>Pedidos ativos:</span>
                <strong className="text-slate-800">{activeOrdersCount}</strong>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span>Total Faturado:</span>
                <strong className="text-emerald-700 font-mono">{formatCurrency(totalSectorSpent)}</strong>
              </div>
              {isManager && (
                <div className="flex items-center justify-between text-[11px]">
                  <span>Colaboradores:</span>
                  <strong className="text-slate-700">{sectorUsers.length}</strong>
                </div>
              )}
            </div>

          </div>
        </aside>

        {/* MAIN WORKSPACE CONTENT */}
        <main className="flex-1 min-w-0 w-full space-y-5">

      {/* View 1 & 2: Requests List / Approvals */}
      {(activeTab === 'solicitacoes' || activeTab === 'aprovacoes') && (
        <div className="space-y-4">
          
          {/* Section title when viewing Aguardando Aprovação */}
          {activeTab === 'aprovacoes' && (
            <div className="p-4 bg-amber-50/80 border border-amber-300 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-amber-950">Aguardando Aprovação</h3>
                  <p className="text-xs text-amber-800">
                    Solicitações de compra do setor aguardando decisão gerencial para envio à Central de Compras.
                  </p>
                </div>
              </div>
              <span className="text-xs px-2.5 py-1 bg-amber-600 text-white font-bold rounded-full">
                {pendingManagerApprovals.length} pendente(s)
              </span>
            </div>
          )}

          {/* Toast / Alerta de Sucesso na Aprovação / Reprovação */}
          {approvalFeedback && (
            <div className="p-4 bg-emerald-50 border-2 border-emerald-300 text-emerald-950 rounded-2xl flex items-center justify-between gap-3 shadow-xs animate-in fade-in">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="text-xs font-bold">{approvalFeedback}</span>
              </div>
              <button
                onClick={() => setApprovalFeedback(null)}
                className="text-emerald-700 hover:text-emerald-950 text-xs font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>
          )}

          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            
            {/* Search */}
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por item, código, solicitante..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            {/* Status & Project Filters */}
            {activeTab === 'solicitacoes' && (
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="flex items-center gap-1.5 w-full sm:w-auto">
                  <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full sm:w-auto px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500 outline-hidden"
                  >
                    <option value="todos">Todos os Status</option>
                    <option value="pendente_gestor">Aguardando Aprovação do Gerente</option>
                    <option value="recebido_em_compras">Recebido em Compras</option>
                    <option value="em_cotacao">Em Cotação com Fornecedores</option>
                    <option value="pedido_emitido">Pedido de Compra Emitido</option>
                    <option value="compra_realizada">Compra Realizada</option>
                    <option value="entrega_parcial">Entrega Parcial</option>
                    <option value="pedido_em_atraso">🚨 Pedidos em Atraso</option>
                    <option value="entregue">Recebido Completo</option>
                    <option value="com_valor">Com Valor Faturado (R$)</option>
                  </select>
                </div>

                {!isDedicatedOperationSector(currentUser.sector) && (
                  <div className="flex items-center gap-1.5 w-full sm:w-auto">
                    <select
                      value={projectFilter}
                      onChange={(e) => setProjectFilter(e.target.value)}
                      className="w-full sm:w-auto px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-semibold focus:ring-2 focus:ring-indigo-500 outline-hidden"
                    >
                      <option value="todos">Todos os Projetos</option>
                      {storage.getAllProjectNames().map(p => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* List of Requests */}
          {displayedRequests.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
              <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-800">
                Nenhuma solicitação encontrada
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {searchQuery || statusFilter !== 'todos'
                  ? 'Tente alterar os termos de busca ou remover os filtros aplicados.'
                  : `Seu setor ainda não possui solicitações nesta lista. Clique no botão acima para abrir a primeira solicitação de compra.`}
              </p>
              <button
                onClick={onOpenNewRequest}
                className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Criar Nova Solicitação
              </button>

              {(isDevMode || currentUser.role === 'master') && isManager && (
                <div className="mt-5 pt-4 border-t border-slate-100 max-w-sm mx-auto space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Modo de Teste DEV:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      storage.createPendingTestRequest(currentUser.sector);
                      setApprovalFeedback(`✓ Solicitação de teste criada com sucesso para ${currentUser.sector}! Aguardando aprovação gerencial.`);
                      setLocalVersion(v => v + 1);
                    }}
                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>+ Gerar Solicitação Pendente (Teste DEV)</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {displayedRequests.map((req) => {
                const statusInfo = getPurchaseStatusInfo(req.purchaseStatus);
                const approvalInfo = getManagerApprovalInfo(req.managerApprovalStatus);
                const releaseInfo = getRequestPurchaseReleaseInfo(req);
                const latestStatus = getLatestRequestStatusInfo(req);
                const hasPrice = req.totalPrice !== undefined && req.totalPrice > 0;
                const delayInfo = getRequestDelayInfo(req);
                const approverDelayInfo = getApproverDelayInfo(req);

                return (
                  <div
                    key={req.id}
                    onClick={() => onSelectRequest(req)}
                    className={`bg-white p-5 rounded-2xl border transition-all cursor-pointer group ${
                      delayInfo.isDelayed || approverDelayInfo.isDelayed
                        ? 'border-rose-300 ring-2 ring-rose-100 shadow-sm'
                        : req.purchaseStatus === 'entrega_parcial'
                        ? 'border-amber-300 ring-1 ring-amber-100 hover:border-amber-500 hover:shadow-md'
                        : releaseInfo.isReleased && req.purchaseStatus !== 'compra_realizada' && req.purchaseStatus !== 'entregue'
                        ? 'border-emerald-200 hover:border-emerald-500 hover:shadow-md'
                        : 'border-slate-200 hover:border-indigo-400 hover:shadow-md'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      
                      {/* Left: Code, Title, Quantities, Requester */}
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                            {req.code}
                          </span>

                          {isMultiSector && (
                            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${getSectorColor(req.sector).badge}`}>
                              {req.sector}
                            </span>
                          )}

                          {req.project && (
                            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shadow-2xs ${getProjectColor(req.project).badge}`}>
                              {req.project}
                            </span>
                          )}
                          
                          {/* Badge de Liberação para Compra após Aprovação */}
                          <span 
                            id={`sector-badge-liberacao-${req.id}`}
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

                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${approvalInfo.badgeClass}`}>
                            Gestor: {approvalInfo.label}
                          </span>
                          {releaseInfo.status !== 'aguardando_alcada' && req.purchaseStatus !== 'em_aprovacao' && (
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${statusInfo.bgClass} ${statusInfo.colorClass} ${statusInfo.borderClass}`}>
                              {statusInfo.label}
                            </span>
                          )}
                          {delayInfo.isDelayed && (
                            <span 
                              id={`sector-badge-atraso-${req.id}`}
                              className="text-xs px-2.5 py-0.5 rounded-full border border-rose-300 bg-rose-100 text-rose-800 flex items-center gap-1 font-bold animate-pulse"
                              title={`Solicitação recebida pelo setor de Compras há ${delayInfo.hoursElapsed}h sem preenchimento de orçamento (prazo limite de 48h excedido)`}
                            >
                              <Clock className="w-3 h-3 text-rose-600" />
                              Solicitação em atraso
                            </span>
                          )}
                          {approverDelayInfo.isDelayed && (
                            <span 
                              id={`sector-badge-atraso-aprovador-${req.id}`}
                              className="text-xs px-2.5 py-0.5 rounded-full border border-rose-300 bg-rose-100 text-rose-800 flex items-center gap-1 font-bold animate-pulse"
                              title={`Na área de Aprovadores há ${approverDelayInfo.hoursElapsed}h aguardando ${approverDelayInfo.currentApprover} (prazo limite de 48h excedido)`}
                            >
                              <Clock className="w-3 h-3 text-rose-600" />
                              Aprovação em atraso
                            </span>
                          )}
                          {isOrderDelayed(req) && (
                            <span 
                              id={`sector-badge-pedido-atraso-${req.id}`}
                              className="text-xs px-2.5 py-0.5 rounded-full border border-rose-300 bg-rose-100 text-rose-900 flex items-center gap-1 font-bold"
                              title="Pedido de compra com atraso na entrega pelo fornecedor"
                            >
                              <PackageX className="w-3 h-3 text-rose-600" />
                              Pedido em atraso
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400">
                            • Solicitado em {formatDate(req.createdAt)} por <strong>{req.requesterName}</strong>
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                          {req.title}
                        </h3>

                        {req.description && (
                          <p className="text-xs text-slate-600 line-clamp-2">
                            {req.description}
                          </p>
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
                        </div>

                        {req.purchaseStatus === 'entrega_parcial' && (() => {
                          const totalItems = req.items?.length || 0;
                          const receivedCount = req.items ? req.items.filter(i => i.received).length : 0;
                          return (
                            <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                              <PackageOpen className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold">Entrega Parcial registrada</span>
                                  {totalItems > 0 && (
                                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-950 border border-amber-300">
                                      {receivedCount}/{totalItems} {totalItems === 1 ? 'item recebido' : 'itens recebidos'}
                                    </span>
                                  )}
                                  {req.deliveryReceivedAt && (
                                    <span className="text-amber-800">
                                      em {formatDateTime(req.deliveryReceivedAt)}
                                      {req.deliveryReceivedBy ? ` por ${req.deliveryReceivedBy}` : ''}
                                    </span>
                                  )}
                                </div>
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
                                  <p className="text-amber-900 mt-0.5 whitespace-pre-line">
                                    {req.deliveryReceiptNotes}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {req.purchaseStatus === 'entregue' && (req.deliveryReceiptNotes || req.deliveryReceivedBy) && (
                          <div className="mt-2 p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
                            <PackageCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="font-bold">Recebido Completo</span>
                              {req.deliveryReceivedAt && (
                                <span className="text-emerald-800">
                                  {' '}em {formatDateTime(req.deliveryReceivedAt)}
                                  {req.deliveryReceivedBy ? ` por ${req.deliveryReceivedBy}` : ''}
                                </span>
                              )}
                              {req.deliveryReceiptNotes && (
                                <p className="text-emerald-900 mt-0.5 whitespace-pre-line">
                                  {req.deliveryReceiptNotes}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Right: Value Reflected by Compras + Action */}
                      <div className="flex items-center justify-between lg:justify-end gap-6 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                        
                        {/* THE REFLECTED PURCHASE PRICE OR CURRENT STATUS */}
                        <div className="text-left lg:text-right">
                          {hasPrice ? (
                            <div>
                              <span className="text-lg font-extrabold text-emerald-800 tracking-tight">
                                {formatCurrency(req.totalPrice)}
                              </span>
                            </div>
                          ) : (
                            <div className={`text-xs px-2.5 py-1 rounded border flex items-center gap-1.5 ${latestStatus.badgeClass}`}>
                              {req.managerApprovalStatus === 'reprovado' || req.purchaseStatus === 'cancelado' || req.purchaseStatus === 'reprovado_aprovadores' ? (
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{latestStatus.label}</span>
                            </div>
                          )}
                        </div>

                        {/* Quick Action for Manager or View Details */}
                        {isManager && req.managerApprovalStatus === 'pendente' ? (
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={() => {
                                storage.approveRequestByManager(req.id, currentUser);
                                setApprovalFeedback(`✓ Solicitação ${req.code} ("${req.title}") aprovada pelo Gestor! Encaminhada com sucesso para Compras.`);
                                setTimeout(() => setApprovalFeedback(null), 6000);
                                setLocalVersion(v => v + 1);
                              }}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                              title="Aprovar em 1 clique e enviar para Compras"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Aprovar
                            </button>
                            <button
                              onClick={() => {
                                const reason = prompt('Informe obrigatoriamente o motivo da reprovação:');
                                if (reason === null) {
                                  // Cancelado pelo gestor
                                  return;
                                }
                                if (!reason.trim()) {
                                  alert('O motivo da reprovação é obrigatório. A solicitação não foi reprovada.');
                                  return;
                                }
                                storage.rejectRequestByManager(req.id, currentUser, reason.trim());
                                setApprovalFeedback(`✕ Solicitação ${req.code} reprovada pelo Gestor. Motivo: "${reason.trim()}".`);
                                setTimeout(() => setApprovalFeedback(null), 6000);
                                setLocalVersion(v => v + 1);
                              }}
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                              title="Reprovar solicitação (motivo obrigatório)"
                            >
                              Reprovar
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5 shrink-0">
                            {canRegisterDeliveryReceipt(req, currentUser) && (
                              <button
                                id={`sector-register-receipt-${req.id}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReceiptModalReq(req);
                                }}
                                title={
                                  req.purchaseStatus === 'entrega_parcial'
                                    ? 'Atualizar recebimento (Parcial ou Recebido Completo)'
                                    : 'Registrar chegada dos materiais (Parcial ou Completo)'
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer ${
                                  req.purchaseStatus === 'entrega_parcial'
                                    ? 'bg-amber-500 hover:bg-amber-600 text-white'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                }`}
                              >
                                {req.purchaseStatus === 'entrega_parcial' ? (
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
                            <div className="flex items-center text-xs font-semibold text-indigo-600 group-hover:translate-x-0.5 transition-transform">
                              <span>Ver Detalhes</span>
                              <ChevronRight className="w-4 h-4" />
                            </div>
                          </div>
                        )}

                      </div>

                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* View 3: Sector & Consolidated Monthly Spend Dashboard (Exclusivo Gestores e Master) */}
      {isManager && activeTab === 'dashboard' && (() => {
        const canViewConsolidated =
          currentUser.role === 'master' ||
          currentUser.role === 'aprovador' ||
          currentUser.role === 'compras' ||
          Boolean(currentUser.isApprover);
        const effectiveScope = canViewConsolidated ? dashboardScope : 'setor';
        return (
          <div className="space-y-6">
            <div className="p-4 bg-indigo-50/60 border border-indigo-200 rounded-xl text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  <strong>Painel de Custos {effectiveScope === 'consolidado' ? 'Consolidado Geral' : `do Setor de ${currentUser.sector}`}:</strong> Demonstrativo de gastos e valores faturados por Compras.
                </span>
              </div>
              {canViewConsolidated && (
                <div className="flex items-center gap-1.5 bg-white p-1 rounded-lg border border-indigo-200 text-xs font-semibold self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setDashboardScope('setor')}
                    className={`px-2.5 py-1 rounded-md transition-all ${
                      effectiveScope === 'setor'
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Meu Setor ({currentUser.sector})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDashboardScope('consolidado')}
                    className={`px-2.5 py-1 rounded-md transition-all ${
                      effectiveScope === 'consolidado'
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Consolidado Geral
                  </button>
                </div>
              )}
            </div>

            <MonthlySpendChart
              requests={effectiveScope === 'consolidado' ? storage.getAllRequests() : sectorRequests}
              targetSector={effectiveScope === 'consolidado' ? 'Todos' : currentUser.sector}
            />
          </div>
        );
      })()}

      {/* View 4: Controle de Versões & Homologação (Exclusivo Master) */}
      {currentUser.role === 'master' && activeTab === 'versoes' && (
        <VersionControlPanel 
          currentUser={currentUser}
        />
      )}

        </main>
      </div>

      {receiptModalReq && (
        <DeliveryReceiptModal
          request={receiptModalReq}
          currentUser={currentUser}
          onClose={() => setReceiptModalReq(null)}
          onConfirmed={(receiptType) => {
            const code = receiptModalReq.code;
            setReceiptModalReq(null);
            setApprovalFeedback(
              receiptType === 'completo'
                ? `✓ Recebimento Completo confirmado para a solicitação ${code}! Pedido movido para o Histórico de Compras.`
                : `✓ Entrega Parcial registrada para a solicitação ${code}. O pedido permanece em Compras Realizadas com selo de Entrega Parcial.`
            );
            setTimeout(() => setApprovalFeedback(null), 6000);
            setLocalVersion(v => v + 1);
          }}
        />
      )}

    </div>
  );
};
