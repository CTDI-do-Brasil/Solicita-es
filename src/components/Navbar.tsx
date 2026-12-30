import React, { useState, useMemo } from 'react';
import { User, SectorType, ALL_SECTORS, ApproverName, ALL_APPROVERS, isValidApproverName } from '../types';
import { storage } from '../storage';
import { getSectorColor, isLocalEnvironment, getApproverFromUser, isUserApprover, getApproverDisplayName } from '../utils';
import {
  LogOut,
  ShieldCheck,
  ChevronDown,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  KeyRound,
  Monitor,
  ShoppingBag,
  Building2,
  Eye,
  Search,
} from 'lucide-react';
import { ChangePasswordModal } from './ChangePasswordModal';
import { DevPasswordConfirmModal, DevPasswordConfirmRequest } from './DevPasswordConfirmModal';
import { NotificationCenter } from './NotificationCenter';

export type MasterViewMode = 'console' | 'compras' | 'setor' | 'aprovadores' | 'impersonate';

interface NavbarProps {
  currentUser: User;
  onLogout: () => void;
  onSwitchUser: (user: User) => void;
  masterViewMode?: MasterViewMode;
  onSelectMasterViewMode?: (mode: MasterViewMode) => void;
  simulatedSector?: SectorType;
  onSelectSimulatedSector?: (sector: SectorType) => void;
  simulatedSectorRole?: 'gestor' | 'colaborador';
  onSelectSimulatedSectorRole?: (role: 'gestor' | 'colaborador') => void;
  simulatedPurchasingRole?: 'compras' | 'gestor';
  onSelectSimulatedPurchasingRole?: (role: 'compras' | 'gestor') => void;
  simulatedApprover?: 'todos' | ApproverName;
  onSelectSimulatedApprover?: (approver: 'todos' | ApproverName) => void;
  impersonatedUser?: User | null;
  onSimulateSector?: (sector: SectorType, role: 'gestor' | 'colaborador') => void;
  onSimulateCompras?: (role: 'compras' | 'gestor') => void;
  onSimulateApprover?: (approver: 'todos' | ApproverName) => void;
  requestsVersion?: number;
  activeAppArea?: 'setor' | 'compras' | 'aprovadores';
  onSelectAppArea?: (area: 'setor' | 'compras' | 'aprovadores') => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  onLogout,
  onSwitchUser,
  masterViewMode = 'console',
  onSelectMasterViewMode,
  simulatedSector = 'Produção',
  onSelectSimulatedSector,
  simulatedSectorRole = 'gestor',
  onSelectSimulatedSectorRole,
  simulatedPurchasingRole = 'compras',
  onSelectSimulatedPurchasingRole,
  simulatedApprover = 'todos',
  onSelectSimulatedApprover,
  impersonatedUser = null,
  onSimulateSector,
  onSimulateCompras,
  onSimulateApprover,
  requestsVersion = 0,
  activeAppArea,
  onSelectAppArea,
}) => {
  const [showSwitchDropdown, setShowSwitchDropdown] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [devConfirmRequest, setDevConfirmRequest] = useState<DevPasswordConfirmRequest | null>(null);
  const [simDropdownTab, setSimDropdownTab] = useState<'setores' | 'usuarios'>('setores');
  const [simUserSearch, setSimUserSearch] = useState('');

  const isLocal = isLocalEnvironment();
  const isMaster = currentUser.role === 'master';

  const users = useMemo(() => {
    return storage.getUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion, showSwitchDropdown]);

  const allRequests = useMemo(() => {
    try {
      return storage.getAllRequests();
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion, masterViewMode, showSwitchDropdown]);

  const pendingBySector = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of allRequests) {
      if (r.managerApprovalStatus === 'pendente') {
        map[r.sector] = (map[r.sector] || 0) + 1;
      }
    }
    return map;
  }, [allRequests]);

  const pendingCountInSimulatedSector = pendingBySector[simulatedSector] || 0;

  // Pendências na alçada executiva de aprovadores (Geral + Samsung Pinheiros)
  const pendingByApprover = useMemo(() => {
    const map: Record<ApproverName, number> = {
      Fernando: 0,
      Fabio: 0,
      Sergio: 0,
      Eduardo: 0,
      Luiz: 0,
    };
    for (const r of allRequests) {
      if (r.purchaseStatus === 'em_aprovacao' && r.approvals) {
        const cur = r.approvals.currentApprover;
        if (isValidApproverName(cur)) {
          map[cur] += 1;
        }
      }
    }
    return map;
  }, [allRequests]);

  const totalExecutiveApprovals =
    pendingByApprover.Fernando +
    pendingByApprover.Fabio +
    pendingByApprover.Sergio +
    pendingByApprover.Eduardo +
    pendingByApprover.Luiz;

  const detectedCurrentApprover = useMemo(() => getApproverFromUser(currentUser), [currentUser]);
  const canAccessApproversArea = isUserApprover(currentUser);

  // Pendências gerenciais no setor próprio do usuário logado (ex.: Meu Setor (Produção))
  const pendingOwnSectorApprovals = useMemo(() => {
    const isSectorApprover =
      currentUser.role === 'gestor' ||
      currentUser.role === 'aprovador' ||
      Boolean(currentUser.isApprover);
    if (!isSectorApprover) return 0;
    return pendingBySector[currentUser.sector] || 0;
  }, [currentUser, pendingBySector]);

  // Pendências na Área Aprovadores especificamente na vez do aprovador logado (Fernando / Eduardo / Luiz)
  const pendingApproverTurnCount = useMemo(() => {
    if (!detectedCurrentApprover) return 0;
    return pendingByApprover[detectedCurrentApprover] || 0;
  }, [detectedCurrentApprover, pendingByApprover]);

  const displaySector: SectorType =
    isMaster && masterViewMode === 'setor'
      ? simulatedSector
      : isMaster && masterViewMode === 'compras'
        ? 'Compras'
        : isMaster && masterViewMode === 'impersonate' && impersonatedUser
          ? impersonatedUser.sector
          : currentUser.sector;
  const sectorColor = getSectorColor(displaySector);

  const filteredSimUsers = useMemo(() => {
    const q = simUserSearch.trim().toLowerCase();
    return users.filter(u => {
      if (!u || u.role === 'master') return false;
      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.sector || '').toLowerCase().includes(q) ||
        (u.position || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q)
      );
    });
  }, [users, simUserSearch]);

  const handleResetData = () => {
    setShowSwitchDropdown(false);
    setDevConfirmRequest({
      title: 'Restaurar Dados de Exemplo',
      description:
        'Esta ação apagará os dados atuais locais e restaurará os dados originais de demonstração (pedidos e setores de exemplo).',
      itemLabel: 'Restaurar dados iniciais de demonstração',
      confirmButtonLabel: 'Restaurar Dados',
      onConfirm: () => {
        storage.resetData();
        window.location.reload();
      },
    });
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
      <div className="app-container">
        <div className="flex items-center justify-between min-h-[60px] sm:min-h-[68px] lg:min-h-[74px] py-1.5 sm:py-2 gap-2 sm:gap-3">
          {/* Logo & Platform Name */}
          <div className="flex items-center gap-2 sm:gap-3.5 shrink-0 min-w-0">
            <img
              src="/ctdi-logo.png"
              alt="Logo CTDI"
              className="h-7 sm:h-9 md:h-10 lg:h-11 w-auto object-contain shrink-0"
            />
            <div className="h-8 sm:h-10 md:h-11 w-[1.5px] bg-slate-200 rounded-full hidden sm:block shrink-0" />
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <img
                src="/nexus-logo.png"
                alt="Nexus - Procurement & Supply Chain Hub"
                className="h-10 sm:h-12 md:h-13 lg:h-14 w-auto object-contain shrink-0 drop-shadow-2xs"
              />
              {isMaster && (
                <span className="hidden sm:inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                  MASTER / DEV
                </span>
              )}
            </div>
          </div>

          {/* Master View Mode Switcher (When logged as Master) */}
          {isMaster && onSelectMasterViewMode && (
            <div className="hidden xl:flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs gap-0.5">
              <button
                onClick={() => onSelectMasterViewMode('console')}
                className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  masterViewMode === 'console'
                    ? 'bg-slate-900 text-amber-300 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                <span>Console Master</span>
              </button>

              <div className="flex items-center">
                <button
                  onClick={() => onSelectMasterViewMode('compras')}
                  className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                    masterViewMode === 'compras'
                      ? 'bg-cyan-800 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Central Compras</span>
                </button>
                {masterViewMode === 'compras' && onSelectSimulatedPurchasingRole && (
                  <select
                    value={simulatedPurchasingRole}
                    onChange={(e) => onSelectSimulatedPurchasingRole(e.target.value as 'compras' | 'gestor')}
                    className="ml-1 bg-white text-cyan-950 font-bold border border-cyan-300 rounded px-1.5 py-1 text-[11px] outline-hidden cursor-pointer"
                    title="Perfil simulado na Central de Compras"
                  >
                    <option value="compras">Comprador</option>
                    <option value="gestor">Gestor</option>
                  </select>
                )}
              </div>

              <div className="flex items-center">
                <button
                  onClick={() => onSelectMasterViewMode('aprovadores')}
                  className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    masterViewMode === 'aprovadores'
                      ? 'bg-purple-800 text-white shadow-xs'
                      : totalExecutiveApprovals > 0
                        ? 'bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title={
                    totalExecutiveApprovals > 0
                      ? `${totalExecutiveApprovals} aprovação(ões) pendente(s) na esteira executiva`
                      : 'Área de Aprovadores'
                  }
                >
                  <ShieldCheck
                    className={`w-3.5 h-3.5 ${
                      masterViewMode === 'aprovadores'
                        ? 'text-purple-300'
                        : totalExecutiveApprovals > 0
                          ? 'text-amber-600'
                          : 'text-purple-400'
                    }`}
                  />
                  <span>Aprovadores</span>
                  {totalExecutiveApprovals > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none flex items-center gap-1 ${
                        masterViewMode === 'aprovadores'
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-rose-600 text-white animate-pulse'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          masterViewMode === 'aprovadores' ? 'bg-slate-950 animate-ping' : 'bg-white animate-ping'
                        }`}
                      />
                      {totalExecutiveApprovals}
                    </span>
                  )}
                </button>
                {masterViewMode === 'aprovadores' && onSelectSimulatedApprover && (
                  <select
                    value={simulatedApprover}
                    onChange={(e) => onSelectSimulatedApprover(e.target.value as 'todos' | ApproverName)}
                    className="ml-1 bg-white text-purple-950 font-bold border border-purple-300 rounded px-1.5 py-1 text-[11px] outline-hidden cursor-pointer"
                    title="Aprovador simulado na Esteira Executiva"
                  >
                    <option value="todos">
                      Visão Geral{totalExecutiveApprovals > 0 ? ` (${totalExecutiveApprovals} pend.)` : ''}
                    </option>
                    {ALL_APPROVERS.map((ap) => (
                      <option key={ap} value={ap}>
                        {ap === 'Fabio'
                          ? '1º Fábio (Pinheiros)'
                          : ap === 'Sergio'
                            ? '2º Sérgio (Pinheiros)'
                            : ap === 'Fernando'
                              ? '1º Fernando (Geral)'
                              : ap === 'Eduardo'
                                ? 'Eduardo Reis'
                                : 'Luiz Boreli'}
                        {pendingByApprover[ap] > 0 ? ` (${pendingByApprover[ap]} pend.)` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center pl-1 border-l border-slate-300">
                <button
                  onClick={() => onSelectMasterViewMode('setor')}
                  className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                    masterViewMode === 'setor'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Setor:</span>
                </button>
                {masterViewMode === 'setor' && onSelectSimulatedSector && (
                  <div className="flex items-center">
                    <select
                      value={simulatedSector}
                      onChange={(e) => onSelectSimulatedSector(e.target.value as SectorType)}
                      className="ml-1 bg-white text-slate-900 font-bold border border-slate-300 rounded px-2 py-1 text-xs outline-hidden cursor-pointer"
                    >
                      {ALL_SECTORS.map(s => (
                        <option key={s} value={s}>
                          {s}
                          {pendingBySector[s] ? ` (${pendingBySector[s]} pend.)` : ''}
                        </option>
                      ))}
                    </select>

                    {onSelectSimulatedSectorRole && (
                      <select
                        value={simulatedSectorRole}
                        onChange={(e) => onSelectSimulatedSectorRole(e.target.value as 'gestor' | 'colaborador')}
                        className="ml-1 bg-white text-indigo-950 font-bold border border-indigo-300 rounded px-1.5 py-1 text-[11px] outline-hidden cursor-pointer"
                        title="Alternar entre tela do Gestor e tela do Solicitante (Colaborador)"
                      >
                        <option value="gestor">Gestor</option>
                        <option value="colaborador">Solicitante</option>
                      </select>
                    )}

                    {pendingCountInSimulatedSector > 0 ? (
                      <span
                        className="ml-1.5 px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 font-black text-[10px] animate-pulse flex items-center gap-1 shadow-2xs whitespace-nowrap"
                        title={`${pendingCountInSimulatedSector} solicitação(ões) pendente(s) de aprovação do gestor de ${simulatedSector}`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-700" />
                        {pendingCountInSimulatedSector} pend.
                      </span>
                    ) : (
                      <span
                        className="ml-1.5 px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-600 font-semibold text-[10px] whitespace-nowrap"
                        title="Nenhuma solicitação pendente no momento neste setor"
                      >
                        0 pend.
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Non-Master Navigation: somente para quem possui permissão de Aprovador (Aprovador ou Gestor + Aprovador) */}
          {!isMaster && canAccessApproversArea && onSelectAppArea && (
            <div className="hidden sm:flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs shrink-0 gap-1">
              <button
                id="navbar-area-setor-btn"
                onClick={() =>
                  onSelectAppArea(
                    currentUser.role === 'compras' || currentUser.sector === 'Compras' ? 'compras' : 'setor'
                  )
                }
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                  activeAppArea !== 'aprovadores'
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                    : pendingOwnSectorApprovals > 0
                      ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100 shadow-2xs'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
                title={
                  pendingOwnSectorApprovals > 0
                    ? `${pendingOwnSectorApprovals} aprovação(ões) pendente(s) no setor ${currentUser.sector}`
                    : undefined
                }
              >
                <span>
                  {currentUser.role === 'compras' || currentUser.sector === 'Compras'
                    ? 'Central Compras'
                    : `Meu Setor (${currentUser.sector})`}
                </span>
                {pendingOwnSectorApprovals > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none flex items-center gap-1 shadow-2xs ${
                      activeAppArea !== 'aprovadores'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-amber-500 text-white animate-pulse'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        activeAppArea !== 'aprovadores' ? 'bg-slate-950 animate-ping' : 'bg-white animate-ping'
                      }`}
                    />
                    {pendingOwnSectorApprovals} pend.
                  </span>
                )}
              </button>

              <button
                id="navbar-area-aprovadores-btn"
                onClick={() => onSelectAppArea('aprovadores')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                  activeAppArea === 'aprovadores'
                    ? 'bg-purple-800 border-purple-800 text-white shadow-xs'
                    : pendingApproverTurnCount > 0
                      ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100 shadow-2xs'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
                title={
                  pendingApproverTurnCount > 0
                    ? `${pendingApproverTurnCount} aprovação(ões) pendente(s) na sua vez (${detectedCurrentApprover})`
                    : 'Acessar Área Aprovadores'
                }
              >
                <ShieldCheck
                  className={`w-3.5 h-3.5 ${
                    activeAppArea === 'aprovadores'
                      ? 'text-purple-200'
                      : pendingApproverTurnCount > 0
                        ? 'text-amber-600'
                        : 'text-purple-400'
                  }`}
                />
                <span>Área Aprovadores</span>
                {pendingApproverTurnCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none flex items-center gap-1 shadow-2xs ${
                      activeAppArea === 'aprovadores'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-rose-600 text-white animate-pulse'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        activeAppArea === 'aprovadores' ? 'bg-slate-950 animate-ping' : 'bg-white animate-ping'
                      }`}
                    />
                    {pendingApproverTurnCount} pend.
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Current User & Actions */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Simulador Completo (sempre visível para MASTER / DEV, e em local para outros perfis) */}
            {(isMaster || isLocal) && (
              <div className="relative">
                <button
                  id="quick-user-switch-button"
                  onClick={() => setShowSwitchDropdown(!showSwitchDropdown)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    isMaster
                      ? masterViewMode !== 'console'
                        ? 'bg-amber-100 border-amber-400 text-amber-950 hover:bg-amber-200/80 shadow-2xs'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-900 hover:bg-indigo-100'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                  }`}
                  title={
                    isMaster
                      ? 'Simular qualquer setor, tela ou usuário cadastrado mantendo sua sessão Master'
                      : 'Trocar usuário rapidamente para teste'
                  }
                >
                  {isMaster ? (
                    <Monitor className="w-3.5 h-3.5 text-indigo-700" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />
                  )}
                  <span className="hidden sm:inline">
                    {isMaster ? 'Simular Telas' : 'Trocar Perfil'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </button>

                {showSwitchDropdown && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setShowSwitchDropdown(false)}
                    />
                    {isMaster ? (
                      <div className="absolute right-0 mt-2 w-[min(22.5rem,calc(100vw-1.5rem))] sm:w-[min(26.25rem,calc(100vw-2rem))] max-h-[82dvh] flex flex-col bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                        {/* Header */}
                        <div className="px-4 py-3 border-b border-slate-200 bg-slate-900 text-white">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                                <Monitor className="w-3.5 h-3.5" />
                                Simulador DEV • Todos os Setores & Telas
                              </p>
                              <p className="text-[11px] text-slate-300 mt-0.5">
                                Teste qualquer tela sem perder sua sessão Master
                              </p>
                            </div>
                            {masterViewMode !== 'console' && onSelectMasterViewMode && (
                              <button
                                onClick={() => {
                                  onSelectMasterViewMode('console');
                                  setShowSwitchDropdown(false);
                                }}
                                className="px-2 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-black cursor-pointer shrink-0"
                              >
                                Voltar Master
                              </button>
                            )}
                          </div>

                          {/* Sub-tabs */}
                          <div className="grid grid-cols-2 gap-1 mt-2.5 p-1 bg-slate-800 rounded-xl text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => setSimDropdownTab('setores')}
                              className={`py-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                                simDropdownTab === 'setores'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              <Building2 className="w-3.5 h-3.5" />
                              <span>Setores & Telas ({ALL_SECTORS.length + 2})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSimDropdownTab('usuarios')}
                              className={`py-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                                simDropdownTab === 'usuarios'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Usuários Reais ({users.filter(u => u.role !== 'master').length})</span>
                            </button>
                          </div>
                        </div>

                        {/* Body */}
                        <div className="overflow-y-auto p-3 space-y-3">
                          {simDropdownTab === 'setores' ? (
                            <>
                              {/* 1. Central de Compras */}
                              <div className="p-2.5 rounded-xl bg-cyan-50/70 border border-cyan-200 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-black text-cyan-950 uppercase tracking-wider flex items-center gap-1.5">
                                    <ShoppingBag className="w-3.5 h-3.5 text-cyan-700" />
                                    Central de Compras
                                  </span>
                                  <span className="text-[10px] text-cyan-700 font-semibold">Setor Compras</span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSimulateCompras?.('compras');
                                      setShowSwitchDropdown(false);
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                      masterViewMode === 'compras' && simulatedPurchasingRole === 'compras'
                                        ? 'bg-cyan-700 text-white border-cyan-700'
                                        : 'bg-white text-cyan-900 border-cyan-200 hover:bg-cyan-100'
                                    }`}
                                  >
                                    Comprador
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSimulateCompras?.('gestor');
                                      setShowSwitchDropdown(false);
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                      masterViewMode === 'compras' && simulatedPurchasingRole === 'gestor'
                                        ? 'bg-cyan-700 text-white border-cyan-700'
                                        : 'bg-white text-cyan-900 border-cyan-200 hover:bg-cyan-100'
                                    }`}
                                  >
                                    Gestor de Compras
                                  </button>
                                </div>
                              </div>

                              {/* 2. Alçada de Aprovadores */}
                              <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-black text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                                    <ShieldCheck className="w-3.5 h-3.5 text-purple-700" />
                                    Alçada de Aprovadores
                                  </span>
                                  <span className="text-[10px] text-purple-700 font-semibold">Diretoria</span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSimulateApprover?.('todos');
                                      setShowSwitchDropdown(false);
                                    }}
                                    className={`px-2 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                      masterViewMode === 'aprovadores' && simulatedApprover === 'todos'
                                        ? 'bg-purple-700 text-white border-purple-700'
                                        : 'bg-white text-purple-900 border-purple-200 hover:bg-purple-100'
                                    }`}
                                  >
                                    Visão Geral
                                  </button>
                                  {ALL_APPROVERS.map((ap) => (
                                    <button
                                      key={ap}
                                      type="button"
                                      onClick={() => {
                                        onSimulateApprover?.(ap);
                                        setShowSwitchDropdown(false);
                                      }}
                                      className={`px-2 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                                        masterViewMode === 'aprovadores' && simulatedApprover === ap
                                          ? 'bg-purple-700 text-white border-purple-700'
                                          : 'bg-white text-purple-900 border-purple-200 hover:bg-purple-100'
                                      }`}
                                    >
                                      {getApproverDisplayName(ap, true)}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* 3. Todos os Setores (Gestor e Solicitante) */}
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between px-1">
                                  <span className="text-[11px] font-black text-slate-600 uppercase tracking-wider">
                                    Setores Corporativos ({ALL_SECTORS.length})
                                  </span>
                                  <span className="text-[10px] text-slate-400">Escolha o perfil</span>
                                </div>
                                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                                  {ALL_SECTORS.map(sec => {
                                    const color = getSectorColor(sec);
                                    const pend = pendingBySector[sec] || 0;
                                    const isActiveSector = masterViewMode === 'setor' && simulatedSector === sec;

                                    return (
                                      <div
                                        key={sec}
                                        className={`px-2.5 py-2 flex items-center justify-between gap-2 ${
                                          isActiveSector ? 'bg-indigo-50/70' : 'bg-white hover:bg-slate-50'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`} />
                                          <span className="text-xs font-bold text-slate-800 truncate">{sec}</span>
                                          {pend > 0 && (
                                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold shrink-0">
                                              {pend} pend.
                                            </span>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onSimulateSector?.(sec, 'gestor');
                                              setShowSwitchDropdown(false);
                                            }}
                                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                                              isActiveSector && simulatedSectorRole === 'gestor'
                                                ? 'bg-indigo-600 text-white'
                                                : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border border-indigo-200'
                                            }`}
                                          >
                                            Gestor
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onSimulateSector?.(sec, 'colaborador');
                                              setShowSwitchDropdown(false);
                                            }}
                                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                                              isActiveSector && simulatedSectorRole === 'colaborador'
                                                ? 'bg-amber-500 text-slate-950'
                                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                                            }`}
                                          >
                                            Solicitante
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </>
                          ) : (
                            /* Aba Usuários Reais */
                            <div className="space-y-2.5">
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                                <input
                                  type="text"
                                  value={simUserSearch}
                                  onChange={(e) => setSimUserSearch(e.target.value)}
                                  placeholder="Buscar por nome, setor ou perfil..."
                                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
                                />
                              </div>

                              {filteredSimUsers.length === 0 ? (
                                <div className="py-6 text-center text-xs text-slate-500">
                                  Nenhum usuário cadastrado encontrado. Use a aba <strong>Setores & Telas</strong> para simular qualquer setor mesmo sem usuários cadastrados.
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  {filteredSimUsers.map(u => {
                                    const uColor = getSectorColor(u.sector);
                                    const isSimulatingThis =
                                      masterViewMode === 'impersonate' && impersonatedUser?.id === u.id;
                                    return (
                                      <button
                                        key={u.id}
                                        type="button"
                                        onClick={() => {
                                          onSwitchUser(u);
                                          setShowSwitchDropdown(false);
                                        }}
                                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                          isSimulatingThis
                                            ? 'bg-amber-50 border-amber-400 text-amber-950'
                                            : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <div className="font-bold text-slate-900 truncate">{u.name}</div>
                                          <div className="text-[11px] text-slate-500 truncate">
                                            {u.sector} • {u.position}
                                          </div>
                                        </div>
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${uColor.badge}`}>
                                          {u.role === 'gestor'
                                            ? 'Gestor'
                                            : u.role === 'compras'
                                              ? 'Compras'
                                              : u.role === 'aprovador'
                                                ? 'Aprovador'
                                                : 'Solicitante'}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {isLocal && (
                            <div className="pt-2 border-t border-slate-100">
                              <button
                                onClick={handleResetData}
                                className="w-full text-center text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 py-1.5 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Restaurar dados de exemplo (Local)
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Non-master localhost quick switcher (preservado) */
                      <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] max-h-[75dvh] overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50">
                        <div className="px-4 py-2 border-b border-slate-100 bg-slate-50">
                          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                            Simular Acesso de Usuário
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Alterne entre master, compras, gestores e colaboradores
                          </p>
                        </div>

                        {/* Master Group */}
                        <div className="p-2 border-b border-slate-100">
                          <div className="text-[11px] font-bold text-amber-900 uppercase tracking-wider px-2 py-1 bg-amber-50 rounded mb-1 flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3 text-amber-600" /> Nível Master (Controle Total)
                          </div>
                          {users
                            .filter(u => u.role === 'master')
                            .map(u => (
                              <button
                                key={u.id}
                                onClick={() => {
                                  onSwitchUser(u);
                                  setShowSwitchDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between hover:bg-amber-50 transition-colors ${
                                  currentUser.id === u.id ? 'bg-amber-100 font-black text-amber-950' : 'text-slate-800'
                                }`}
                              >
                                <div>
                                  <div className="font-bold">{u.name}</div>
                                  <div className="text-[11px] text-slate-500">{u.position}</div>
                                </div>
                                <span className="text-[10px] px-2 py-0.5 bg-amber-500 text-slate-950 font-bold rounded-full">
                                  MASTER
                                </span>
                              </button>
                            ))}
                        </div>

                        {/* Setor de Compras */}
                        <div className="px-3 py-2">
                          <div className="text-[11px] font-semibold text-cyan-800 uppercase tracking-wider px-2 py-1 bg-cyan-50 rounded mb-1">
                            Central de Compras (Acesso Geral)
                          </div>
                          {users
                            .filter(u => u.role === 'compras')
                            .map(u => (
                              <button
                                key={u.id}
                                onClick={() => {
                                  onSwitchUser(u);
                                  setShowSwitchDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between hover:bg-cyan-50 transition-colors ${
                                  currentUser.id === u.id ? 'bg-cyan-50 font-semibold text-cyan-900' : 'text-slate-700'
                                }`}
                              >
                                <div>
                                  <div className="font-medium">{u.name}</div>
                                  <div className="text-[11px] text-slate-500">{u.position}</div>
                                </div>
                                <span className="text-[10px] px-2 py-0.5 bg-cyan-100 text-cyan-800 rounded-full">
                                  Compras
                                </span>
                              </button>
                            ))}
                        </div>

                        {/* Alçada Executiva de Aprovadores */}
                        <div className="px-3 py-2 border-t border-slate-100 bg-purple-50/50">
                          <div className="text-[11px] font-bold text-purple-950 uppercase tracking-wider px-2 py-1 bg-purple-100 rounded mb-1 flex items-center justify-between">
                            <span className="flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5 text-purple-700" />
                              Alçada de Aprovadores
                            </span>
                            <span className="text-[9px] bg-purple-700 text-white font-bold px-1.5 py-0.2 rounded">
                              Geral & Pinheiros
                            </span>
                          </div>
                          {users
                            .filter(u => u.role === 'aprovador' || u.isApprover || u.id.startsWith('user-aprovador-'))
                            .map(u => (
                              <button
                                key={u.id}
                                onClick={() => {
                                  onSwitchUser(u);
                                  setShowSwitchDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-purple-100 transition-colors cursor-pointer ${
                                  currentUser.id === u.id ? 'bg-purple-100 font-bold text-purple-950' : 'text-slate-800'
                                }`}
                              >
                                <div>
                                  <div className="font-bold">{u.name}</div>
                                  <div className="text-[11px] text-purple-800">{u.position}</div>
                                </div>
                                <span className="text-[10px] px-1.5 py-0.5 bg-purple-200 text-purple-900 font-bold rounded">
                                  Aprovador
                                </span>
                              </button>
                            ))}
                        </div>

                        {/* Gestores de Setor */}
                        <div className="px-3 py-2 border-t border-slate-100">
                          <div className="text-[11px] font-semibold text-indigo-800 uppercase tracking-wider px-2 py-1 bg-indigo-50 rounded mb-1">
                            Gestores de Área (Aprovações & Usuários)
                          </div>
                          {users
                            .filter(u => u.role === 'gestor')
                            .map(u => (
                              <button
                                key={u.id}
                                onClick={() => {
                                  onSwitchUser(u);
                                  setShowSwitchDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-slate-50 transition-colors ${
                                  currentUser.id === u.id ? 'bg-indigo-50 font-semibold text-indigo-900' : 'text-slate-700'
                                }`}
                              >
                                <div>
                                  <div className="font-medium">{u.name}</div>
                                  <div className="text-[11px] text-slate-500">{u.sector}</div>
                                </div>
                                <span className="text-[10px] px-1.5 py-0.5 bg-indigo-100 text-indigo-800 rounded">
                                  Gestor
                                </span>
                              </button>
                            ))}
                        </div>

                        {/* Colaboradores Solicitantes */}
                        <div className="px-3 py-2 border-t border-slate-100">
                          <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider px-2 py-1 bg-slate-100 rounded mb-1">
                            Colaboradores (Solicitantes)
                          </div>
                          {users
                            .filter(u => u.role === 'colaborador')
                            .map(u => (
                              <button
                                key={u.id}
                                onClick={() => {
                                  onSwitchUser(u);
                                  setShowSwitchDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-slate-50 transition-colors ${
                                  currentUser.id === u.id ? 'bg-slate-100 font-semibold text-slate-900' : 'text-slate-700'
                                }`}
                              >
                                <div>
                                  <div className="font-medium">{u.name}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {u.sector} • {u.position}
                                  </div>
                                </div>
                                <span className="text-[10px] px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded">
                                  Usuário
                                </span>
                              </button>
                            ))}
                        </div>

                        <div className="px-3 pt-2 border-t border-slate-100">
                          <button
                            onClick={handleResetData}
                            className="w-full text-center text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 py-1.5 rounded flex items-center justify-center gap-1.5"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restaurar dados de exemplo
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Central de Notificações (Sininho + Web Push) */}
            <NotificationCenter isDevMode={isMaster} />

            {/* Current User Profile Menu & Actions */}
            <div className="relative flex items-center gap-2 pl-2 sm:pl-3 sm:border-l border-slate-200">
              {/* Profile Card Trigger Button */}
              <button
                id="user-profile-menu-button"
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="flex items-center gap-2.5 sm:gap-3 p-1.5 -m-1.5 rounded-xl hover:bg-slate-100/80 transition-colors text-left cursor-pointer group"
                title="Opções do seu perfil e alterar senha"
              >
                <div className="w-9 h-9 rounded-full bg-slate-800 text-white font-semibold flex items-center justify-center text-sm shadow-xs group-hover:ring-2 group-hover:ring-indigo-500/30 transition-all shrink-0">
                  {currentUser.name
                    .split(' ')
                    .map(n => n[0])
                    .slice(0, 2)
                    .join('')}
                </div>

                <div className="hidden xl:block text-left">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 leading-tight group-hover:text-indigo-600 transition-colors">
                      {currentUser.name}
                    </span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${sectorColor.badge}`}>
                      {displaySector}
                    </span>
                  </div>
                </div>

                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 transition-transform ${
                    showUserMenu ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {/* Direct Quick Action: Alterar Senha */}
              <button
                id="navbar-change-password-btn"
                onClick={() => setShowPasswordModal(true)}
                className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                title="Alterar minha senha"
              >
                <KeyRound className="w-5 h-5" />
              </button>

              {/* Logout Button */}
              <button
                id="logout-button"
                onClick={onLogout}
                className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                title="Sair do sistema"
              >
                <LogOut className="w-5 h-5" />
              </button>

              {/* User Dropdown Menu */}
              {showUserMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowUserMenu(false)} />
                  <div className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-1.5rem))] bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                      <p className="text-xs font-bold text-slate-900 leading-tight">
                        {currentUser.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {currentUser.email}
                      </p>
                      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sectorColor.badge}`}>
                          {currentUser.sector}
                        </span>
                        <span className="text-[10px] font-medium text-slate-500">
                          {currentUser.position}
                        </span>
                      </div>
                    </div>

                    <div className="p-1">
                      <button
                        onClick={() => {
                          setShowUserMenu(false);
                          setShowPasswordModal(true);
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-lg text-xs font-semibold text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                          <KeyRound className="w-4 h-4" />
                        </div>
                        <div>
                          <div>Alterar Minha Senha</div>
                          <div className="text-[10px] font-normal text-slate-400">Trocar senha de acesso</div>
                        </div>
                      </button>

                      <button
                        onClick={() => {
                          setShowUserMenu(false);
                          onLogout();
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition-colors cursor-pointer mt-0.5"
                      >
                        <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                          <LogOut className="w-4 h-4" />
                        </div>
                        <div>
                          <div>Sair do Sistema</div>
                          <div className="text-[10px] font-normal text-rose-400">Encerrar sessão atual</div>
                        </div>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Barra Compacta Responsiva do Simulador Master (para telas < xl) */}
        {isMaster && onSelectMasterViewMode && (
          <div className="xl:hidden pb-2.5 flex flex-wrap items-center gap-1.5 text-xs">
            <button
              onClick={() => onSelectMasterViewMode('console')}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                masterViewMode === 'console' ? 'bg-slate-900 text-amber-300' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Console
            </button>
            <button
              onClick={() => onSelectMasterViewMode('compras')}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                masterViewMode === 'compras' ? 'bg-cyan-800 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Compras
            </button>
            <button
              onClick={() => onSelectMasterViewMode('aprovadores')}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1 ${
                masterViewMode === 'aprovadores'
                  ? 'bg-purple-800 text-white'
                  : totalExecutiveApprovals > 0
                    ? 'bg-amber-50 border border-amber-300 text-amber-950'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              <span>Aprovadores</span>
              {totalExecutiveApprovals > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-black animate-pulse">
                  {totalExecutiveApprovals}
                </span>
              )}
            </button>
            <button
              onClick={() => onSelectMasterViewMode('setor')}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                masterViewMode === 'setor' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Setor
            </button>
            {masterViewMode === 'setor' && onSelectSimulatedSector && (
              <>
                <select
                  value={simulatedSector}
                  onChange={(e) => onSelectSimulatedSector(e.target.value as SectorType)}
                  className="bg-white text-slate-900 font-bold border border-slate-300 rounded-lg px-2 py-1 text-xs"
                >
                  {ALL_SECTORS.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {onSelectSimulatedSectorRole && (
                  <select
                    value={simulatedSectorRole}
                    onChange={(e) => onSelectSimulatedSectorRole(e.target.value as 'gestor' | 'colaborador')}
                    className="bg-white text-indigo-900 font-bold border border-indigo-300 rounded-lg px-2 py-1 text-xs"
                  >
                    <option value="gestor">Gestor</option>
                    <option value="colaborador">Solicitante</option>
                  </select>
                )}
              </>
            )}
          </div>
        )}

        {/* Barra Compacta Responsiva para Aprovadores (telas < sm) */}
        {!isMaster && canAccessApproversArea && onSelectAppArea && (
          <div className="sm:hidden pb-2.5 flex items-center gap-1.5 text-xs">
            <button
              onClick={() =>
                onSelectAppArea(
                  currentUser.role === 'compras' || currentUser.sector === 'Compras' ? 'compras' : 'setor'
                )
              }
              className={`flex-1 px-2.5 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
                activeAppArea !== 'aprovadores'
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                  : pendingOwnSectorApprovals > 0
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              <span className="truncate">
                {currentUser.role === 'compras' || currentUser.sector === 'Compras'
                  ? 'Compras'
                  : `Setor (${currentUser.sector})`}
              </span>
              {pendingOwnSectorApprovals > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                    activeAppArea !== 'aprovadores'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-amber-500 text-white animate-pulse'
                  }`}
                >
                  {pendingOwnSectorApprovals}
                </span>
              )}
            </button>

            <button
              onClick={() => onSelectAppArea('aprovadores')}
              className={`flex-1 px-2.5 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
                activeAppArea === 'aprovadores'
                  ? 'bg-purple-800 border-purple-800 text-white shadow-xs'
                  : pendingApproverTurnCount > 0
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Aprovadores</span>
              {pendingApproverTurnCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                    activeAppArea === 'aprovadores'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-rose-600 text-white animate-pulse'
                  }`}
                >
                  {pendingApproverTurnCount}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Modal de Alteração de Senha Pessoal */}
      <ChangePasswordModal
        currentUser={currentUser}
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
      />

      {/* Modal de Confirmação por Senha (DEV) */}
      <DevPasswordConfirmModal
        currentUser={currentUser}
        request={devConfirmRequest}
        onClose={() => setDevConfirmRequest(null)}
      />
    </header>
  );
};
