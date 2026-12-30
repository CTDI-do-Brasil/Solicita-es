import React, { useState, useMemo } from 'react';
import { User, PurchaseRequest, SectorType, UserRole, ALL_SECTORS, MAIN_DEPARTMENTS, DEDICATED_OPERATION_SECTORS, isDedicatedOperationSector, ProjectType, ProjectItem, ProjectColorKey, ApproverName, APPROVAL_CHAIN, CSP_APPROVAL_CHAIN, ALL_APPROVERS } from '../types';
import { storage } from '../storage';
import { 
  formatCurrency, 
  formatDate, 
  getPurchaseStatusInfo, 
  getManagerApprovalInfo, 
  getSectorColor,
  getProjectColor,
  getProjectColorByKey,
  PROJECT_COLOR_PALETTE,
  PROJECT_COLOR_KEYS,
  pickAutoProjectColor,
  getLatestRequestStatusInfo,
  isOrderDelayed,
  isPurchaseCompletedForBilling,
  getApproverDisplayName,
  getApproverRoleLabel,
  getUserAllowedSectors
} from '../utils';
import { 
  ShieldAlert, 
  Users, 
  Building2, 
  ShoppingBag, 
  DollarSign, 
  UserPlus, 
  Search, 
  Filter, 
  Edit3, 
  Trash2, 
  LogIn, 
  CheckCircle2, 
  Clock, 
  Download, 
  RotateCcw, 
  FileText, 
  Sparkles,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  Plus,
  GitBranch,
  Radio,
  BarChart3,
  KeyRound,
  Check,
  Bell,
  Laptop,
  Volume2,
  UserX,
  UserCheck,
  SkipForward,
  FolderKanban,
  Power,
  X,
  Palette
} from 'lucide-react';
import { VersionControlPanel } from './VersionControlPanel';
import { ApproversView } from './ApproversView';
import { DevPasswordConfirmModal, DevPasswordConfirmRequest } from './DevPasswordConfirmModal';
import { playNotificationSound, sendDesktopNotification } from './NotificationCenter';

interface MasterDeveloperViewProps {
  currentUser: User;
  onImpersonateUser: (user: User) => void;
  onSimulateSector?: (sector: SectorType, role: 'gestor' | 'colaborador') => void;
  onSimulateCompras?: (role: 'compras' | 'gestor') => void;
  onSimulateApprover?: (approver: 'todos' | ApproverName) => void;
  onOpenManageOrder: (req: PurchaseRequest) => void;
  onSelectRequest: (req: PurchaseRequest) => void;
  onOpenNewRequest: () => void;
  requestsVersion: number;
}

export const MasterDeveloperView: React.FC<MasterDeveloperViewProps> = ({
  currentUser,
  onImpersonateUser,
  onSimulateSector,
  onSimulateCompras,
  onSimulateApprover,
  onOpenManageOrder,
  onSelectRequest,
  onOpenNewRequest,
  requestsVersion,
}) => {
  const [activeTab, setActiveTab] = useState<'aprovadores' | 'usuarios' | 'solicitacoes' | 'projetos' | 'setores' | 'versoes' | 'devtools'>('aprovadores');

  // Dynamic Projects / Operations Management State (DEV-only)
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectColor, setNewProjectColor] = useState<ProjectColorKey | 'auto'>('auto');
  const [projectFeedback, setProjectFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [savingProject, setSavingProject] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editProjectName, setEditProjectName] = useState('');
  const [editProjectColor, setEditProjectColor] = useState<ProjectColorKey>('indigo');
  
  // User Management State
  const [userSearch, setUserSearch] = useState('');
  const [userSectorFilter, setUserSectorFilter] = useState<string>('todos');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('todos');
  
  // Modal for Master creating/editing user
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formSector, setFormSector] = useState<SectorType>('Produção');
  const [formExtraSectors, setFormExtraSectors] = useState<SectorType[]>([]);
  const [formRole, setFormRole] = useState<UserRole>('colaborador');
  const [formPassword, setFormPassword] = useState('');
  const [formProjects, setFormProjects] = useState<ProjectType[]>(['Manutenção/Engenharia']);
  const [formIsApprover, setFormIsApprover] = useState(false);
  const [formApproverLevel, setFormApproverLevel] = useState<ApproverName | ''>('');
  const [userFormError, setUserFormError] = useState('');
  const [devConfirmRequest, setDevConfirmRequest] = useState<DevPasswordConfirmRequest | null>(null);

  // Request Management State
  const [reqSearch, setReqSearch] = useState('');
  const [reqSectorFilter, setReqSectorFilter] = useState<string>('todos');
  const [reqStatusFilter, setReqStatusFilter] = useState<string>('todos');

  // Approver Absence Control (DEV-only Automatic Skip)
  const [absenceReasons, setAbsenceReasons] = useState<Record<ApproverName, string>>(() => {
    const cfg = storage.getApproverAbsenceConfig();
    return {
      Fernando: cfg.Fernando?.reason || '',
      Sergio: cfg.Sergio?.reason || '',
      Eduardo: cfg.Eduardo?.reason || '',
      Luiz: cfg.Luiz?.reason || '',
    };
  });
  const [absenceFeedback, setAbsenceFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const approverAbsence = useMemo(() => {
    return storage.getApproverAbsenceConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const activeApproversChain = useMemo(() => {
    return APPROVAL_CHAIN.filter(name => !approverAbsence[name]?.absent);
  }, [approverAbsence]);

  const activeCspChain = useMemo(() => {
    return CSP_APPROVAL_CHAIN.filter(name => !approverAbsence[name]?.absent);
  }, [approverAbsence]);

  const handleToggleApproverAbsence = (approverName: ApproverName) => {
    setAbsenceFeedback(null);
    const currentlyAbsent = Boolean(approverAbsence[approverName]?.absent);
    const nextAbsent = !currentlyAbsent;
    const reason = absenceReasons[approverName]?.trim();

    const result = storage.setApproverAbsence(approverName, nextAbsent, currentUser, reason);
    if (!result.ok) {
      setAbsenceFeedback({
        type: 'error',
        message: result.error || 'Não foi possível alterar o status de ausência.',
      });
      return;
    }

    if (nextAbsent) {
      const movedMsg =
        result.advancedCount > 0
          ? ` ${result.advancedCount} pedido(s) pendente(s) avançado(s) automaticamente.`
          : ' Novos pedidos e aprovações pularão esta etapa automaticamente.';
      setAbsenceFeedback({
        type: 'success',
        message: `${approverName} marcado como ausente.${movedMsg}`,
      });
    } else {
      setAbsenceFeedback({
        type: 'success',
        message: `${approverName} reativado na esteira de aprovação.`,
      });
    }
  };

  // Load all users and all requests
  const users = useMemo(() => {
    return storage.getUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const allRequests = useMemo(() => {
    return storage.getAllRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const projects = useMemo<ProjectItem[]>(() => {
    return storage.getProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const activeProjectNames = useMemo<ProjectType[]>(() => {
    const active = projects.filter(p => p.active).map(p => p.name);
    return active.length > 0 ? active : storage.getActiveProjectNames();
  }, [projects]);

  const previewAutoColor = useMemo<ProjectColorKey>(() => {
    return pickAutoProjectColor(projects.map(p => p.color));
  }, [projects]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setProjectFeedback(null);
    if (!newProjectName.trim()) {
      setProjectFeedback({ type: 'error', message: 'Informe o nome do novo projeto / operação.' });
      return;
    }
    setSavingProject(true);
    try {
      const res = await storage.createProject(newProjectName, newProjectColor, currentUser);
      if (!res.ok) {
        setProjectFeedback({ type: 'error', message: res.error || 'Não foi possível criar o projeto.' });
        return;
      }
      setNewProjectName('');
      setNewProjectColor('auto');
      setProjectFeedback({
        type: 'success',
        message: `Projeto / operação "${res.project?.name}" criado com sucesso e já disponível em "Projeto / Operação Destino"!`,
      });
    } finally {
      setSavingProject(false);
    }
  };

  const handleStartEditProject = (proj: ProjectItem) => {
    setProjectFeedback(null);
    setEditingProjectId(proj.id);
    setEditProjectName(proj.name);
    setEditProjectColor(proj.color);
  };

  const handleSaveEditProject = async (proj: ProjectItem) => {
    setProjectFeedback(null);
    if (!editProjectName.trim()) {
      setProjectFeedback({ type: 'error', message: 'O nome do projeto / operação não pode ficar vazio.' });
      return;
    }
    const res = await storage.updateProject(proj.id, {
      name: editProjectName.trim(),
      color: editProjectColor,
    });
    if (!res.ok) {
      setProjectFeedback({ type: 'error', message: res.error || 'Não foi possível atualizar o projeto.' });
      return;
    }
    setEditingProjectId(null);
    setProjectFeedback({
      type: 'success',
      message: `Projeto / operação "${res.project?.name || editProjectName.trim()}" atualizado com sucesso.`,
    });
  };

  const handleToggleProjectActive = async (proj: ProjectItem) => {
    setProjectFeedback(null);
    const nextActive = !proj.active;
    const res = await storage.updateProject(proj.id, { active: nextActive });
    if (!res.ok) {
      setProjectFeedback({ type: 'error', message: res.error || 'Não foi possível alterar o status.' });
      return;
    }
    setProjectFeedback({
      type: 'success',
      message: nextActive
        ? `"${proj.name}" reativado e disponível novamente para novas solicitações.`
        : `"${proj.name}" desativado. Ele não aparecerá em novas solicitações, mas o histórico permanece preservado.`,
    });
  };

  const handleDeleteProject = (proj: ProjectItem) => {
    setProjectFeedback(null);
    setDevConfirmRequest({
      title: 'Excluir Projeto / Operação',
      description: 'Você está prestes a excluir permanentemente este projeto / operação do sistema.',
      itemLabel: proj.name,
      confirmButtonLabel: 'Excluir Projeto',
      onConfirm: async () => {
        const res = await storage.deleteProject(proj.id);
        if (!res.ok) {
          setProjectFeedback({ type: 'error', message: res.error || 'Não foi possível excluir o projeto.' });
          return;
        }
        if (editingProjectId === proj.id) {
          setEditingProjectId(null);
        }
        setProjectFeedback({
          type: 'success',
          message: `Projeto / operação "${proj.name}" excluído permanentemente.`,
        });
      },
    });
  };

  // Metrics (somente compras efetivamente realizadas / faturadas)
  const totalGlobalSpent = useMemo(() => {
    return allRequests
      .filter(r => isPurchaseCompletedForBilling(r))
      .reduce((acc, r) => acc + (r.totalPrice || 0), 0);
  }, [allRequests]);

  const pendingApprovalsCount = useMemo(() => {
    return allRequests.filter(r => r.managerApprovalStatus === 'pendente').length;
  }, [allRequests]);

  // Filtered Users
  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const userSectors = getUserAllowedSectors(u);
      const matchSector =
        userSectorFilter === 'todos' || userSectors.includes(userSectorFilter as SectorType);
      const matchRole =
        userRoleFilter === 'todos' ||
        u.role === userRoleFilter ||
        (userRoleFilter === 'aprovador' && Boolean(u.isApprover));
      const matchSearch = !userSearch.trim() || 
        (u.name || '').toLowerCase().includes(userSearch.toLowerCase()) ||
        (u.email || '').toLowerCase().includes(userSearch.toLowerCase()) ||
        (u.position || '').toLowerCase().includes(userSearch.toLowerCase()) ||
        userSectors.some(s => s.toLowerCase().includes(userSearch.toLowerCase()));
      return matchSector && matchRole && matchSearch;
    });
  }, [users, userSectorFilter, userRoleFilter, userSearch]);

  // Filtered Requests
  const filteredRequests = useMemo(() => {
    return allRequests.filter(r => {
      const matchSector = reqSectorFilter === 'todos' || r.sector === reqSectorFilter;
      const matchStatus = reqStatusFilter === 'todos' || 
        r.purchaseStatus === reqStatusFilter || 
        (reqStatusFilter === 'pendente_gestor' && r.managerApprovalStatus === 'pendente') ||
        (reqStatusFilter === 'pedido_em_atraso' && isOrderDelayed(r));
      const matchSearch = !reqSearch.trim() ||
        (r.title || '').toLowerCase().includes(reqSearch.toLowerCase()) ||
        (r.code || '').toLowerCase().includes(reqSearch.toLowerCase()) ||
        (r.sector || '').toLowerCase().includes(reqSearch.toLowerCase()) ||
        (r.requesterName || '').toLowerCase().includes(reqSearch.toLowerCase());
      return matchSector && matchStatus && matchSearch;
    });
  }, [allRequests, reqSectorFilter, reqStatusFilter, reqSearch]);

  // Open Create User Modal
  const handleOpenCreateUser = () => {
    setEditingUser(null);
    setFormName('');
    setFormEmail('');
    setFormSector('Produção');
    setFormExtraSectors([]);
    setFormRole('colaborador');
    setFormPassword('');
    const defaultProj = activeProjectNames.includes('Manutenção/Engenharia')
      ? 'Manutenção/Engenharia'
      : activeProjectNames[0] || 'Manutenção/Engenharia';
    setFormProjects([defaultProj]);
    setFormIsApprover(false);
    setFormApproverLevel('');
    setUserFormError('');
    setShowUserModal(true);
  };

  // Open Edit User Modal
  const handleOpenEditUser = (user: User) => {
    setEditingUser(user);
    setFormName(user.name);
    setFormEmail(user.email);
    setFormSector(user.sector);
    setFormExtraSectors(
      getUserAllowedSectors(user).filter(s => s !== user.sector)
    );
    setFormRole(user.role);
    setFormPassword('');
    const projs = Array.isArray(user.allowedProjects) && user.allowedProjects.length > 0
      ? user.allowedProjects
      : (typeof user.allowedProjects === 'string' && user.allowedProjects
        ? [user.allowedProjects as ProjectType]
        : ['Manutenção/Engenharia']);
    setFormProjects(projs);
    setFormIsApprover(user.role === 'aprovador' || Boolean(user.isApprover));
    setFormApproverLevel(user.approverLevel || '');
    setUserFormError('');
    setShowUserModal(true);
  };

  // Save User (Create or Update)
  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError('');

    if (!formName.trim() || !formEmail.trim()) {
      setUserFormError('Preencha todos os campos obrigatórios.');
      return;
    }

    const resolvedSectors: SectorType[] =
      formRole === 'colaborador' || formRole === 'gestor'
        ? Array.from(new Set([formSector, ...formExtraSectors.filter(s => s !== formSector)]))
        : [formSector];
    const onlyDedicatedSingle =
      resolvedSectors.length === 1 && isDedicatedOperationSector(formSector);
    const requiresProjects = formRole === 'colaborador' && !onlyDedicatedSingle;
    if (requiresProjects && formProjects.length === 0) {
      setUserFormError('Selecione pelo menos um projeto para o solicitante.');
      return;
    }

    const normalizedEmail = formEmail.trim().toLowerCase();
    const existingWithEmail = storage.getUsers().find(
      u => u && u.email && u.email.toLowerCase() === normalizedEmail && u.id !== editingUser?.id
    );
    if (existingWithEmail) {
      setUserFormError('Este e-mail já está cadastrado no sistema.');
      return;
    }

    const resolvedProjects = onlyDedicatedSingle
      ? [formSector]
      : requiresProjects
        ? formProjects
        : [...activeProjectNames];
    const resolvedIsApprover = formRole === 'aprovador' ? true : formIsApprover;
    const resolvedApproverLevel: ApproverName | undefined =
      resolvedIsApprover && formApproverLevel ? formApproverLevel : undefined;

    const defaultPosition =
      formRole === 'master'
        ? 'Desenvolvedor Master'
        : formRole === 'compras'
        ? 'Compras'
        : formRole === 'gestor'
        ? 'Gestor'
        : formRole === 'aprovador'
        ? 'Aprovador'
        : 'Solicitante';

    if (editingUser) {
      storage.updateUser(editingUser.id, {
        name: formName.trim(),
        email: normalizedEmail,
        sector: formSector,
        allowedSectors: resolvedSectors,
        role: formRole,
        position: editingUser.position || defaultPosition,
        allowedProjects: resolvedProjects,
        isApprover: resolvedIsApprover,
        approverLevel: resolvedApproverLevel,
        ...(formPassword.trim() ? { password: formPassword.trim() } : {}),
      });
    } else {
      storage.createMasterUser({
        name: formName.trim(),
        email: normalizedEmail,
        sector: formSector,
        allowedSectors: resolvedSectors,
        role: formRole,
        position: defaultPosition,
        password: formPassword.trim() || '123456',
        allowedProjects: resolvedProjects,
        isApprover: resolvedIsApprover,
        approverLevel: resolvedApproverLevel,
      });
    }

    setShowUserModal(false);
  };

  // Delete User
  const handleDeleteUser = (user: User) => {
    if (user.id === currentUser.id) {
      alert('Você não pode excluir seu próprio usuário Master enquanto estiver logado nele.');
      return;
    }
    setDevConfirmRequest({
      title: 'Excluir Usuário',
      description: 'Você está prestes a excluir permanentemente este usuário do sistema e do banco de dados.',
      itemLabel: `${user.name} (${user.email} • ${user.sector})`,
      confirmButtonLabel: 'Excluir Usuário',
      onConfirm: async () => {
        await storage.deleteUser(user.id);
      },
    });
  };

  // Delete Request
  const handleDeleteRequest = (req: PurchaseRequest) => {
    setDevConfirmRequest({
      title: 'Excluir Solicitação',
      description: 'Você está prestes a excluir permanentemente esta solicitação do sistema e do banco de dados.',
      itemLabel: `${req.code} — ${req.title} (${req.sector})`,
      confirmButtonLabel: 'Excluir Solicitação',
      onConfirm: () => {
        storage.deleteRequest(req.id);
      },
    });
  };

  // Limpar todas as solicitações do sistema
  const handleClearAllRequests = () => {
    setDevConfirmRequest({
      title: 'Excluir Todas as Solicitações',
      description:
        'Você está prestes a excluir permanentemente TODAS as solicitações cadastradas no sistema e no banco de dados.',
      itemLabel: `${allRequests.length} solicitação(ões) no total`,
      confirmButtonLabel: 'Excluir Todas',
      onConfirm: async () => {
        await storage.clearAllRequests();
      },
    });
  };

  // Export JSON
  const handleExportData = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      users: storage.getUsers(),
      requests: storage.getAllRequests(),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-sistema-compras-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      
      {/* Master Developer Banner */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" /> Nível Master / Desenvolvedor
              </span>
              <span className="text-xs text-slate-400">
                Acesso Irrestrito a Todos os Setores e Dados
              </span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              Console de Controle Geral do Sistema
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl">
              Você possui controle total: crie, edite e gerencie colaboradores de qualquer setor, aprove solicitações como gestor, insira valores de compras e teste qualquer perfil com 1 clique.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab('aprovadores')}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shadow-xs"
            >
              <BarChart3 className="w-4 h-4" />
              <span>Painel de Aprovadores (Gráficos)</span>
            </button>

            <button
              onClick={handleOpenCreateUser}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shadow-xs cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Novo Usuário / Colaborador</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('projetos');
                setTimeout(() => document.getElementById('new-project-name-input')?.focus(), 60);
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shadow-xs cursor-pointer"
            >
              <FolderKanban className="w-4 h-4" />
              <span>+ Novo Projeto / Operação</span>
            </button>

            <button
              onClick={onOpenNewRequest}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Criar Solicitação</span>
            </button>

            {allRequests.length > 0 && (
              <button
                onClick={handleClearAllRequests}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                title="Apagar todas as solicitações cadastradas no ambiente DEV / banco de dados"
              >
                <Trash2 className="w-4 h-4" />
                <span>Apagar Solicitações ({allRequests.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-800">
          
          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Total de Colaboradores
            </span>
            <span className="text-2xl font-black text-white mt-0.5 block">
              {users.length}
            </span>
            <span className="text-[11px] text-slate-400">
              Distribuídos em {ALL_SECTORS.length} setores/operações
            </span>
          </div>

          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Setores & Operações
            </span>
            <span className="text-2xl font-black text-white mt-0.5 block">
              {ALL_SECTORS.length}
            </span>
            <span className="text-[11px] text-slate-400">
              {MAIN_DEPARTMENTS.length} áreas + {DEDICATED_OPERATION_SECTORS.length} operações + Compras
            </span>
          </div>

          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Total de Solicitações
            </span>
            <span className="text-2xl font-black text-white mt-0.5 block">
              {allRequests.length}
            </span>
            <span className="text-[11px] text-amber-400">
              {pendingApprovalsCount} aguardando gestor
            </span>
          </div>

          <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Gasto Faturado Global
            </span>
            <span className="text-2xl font-black text-emerald-400 mt-0.5 block">
              {formatCurrency(totalGlobalSpent)}
            </span>
            <span className="text-[11px] text-slate-400">
              Total consolidado de compras
            </span>
          </div>

        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 responsive-scroll-x">
        <button
          id="tab-aprovadores-dashboard"
          onClick={() => setActiveTab('aprovadores')}
          className={`pb-3 px-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'aprovadores'
              ? 'border-purple-600 text-purple-700 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BarChart3 className="w-4 h-4 text-purple-600" />
          <span>Alçada de Aprovadores (Gráficos & Esteira)</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-800 font-bold">
            Dashboard
          </span>
        </button>

        <button
          onClick={() => setActiveTab('usuarios')}
          className={`pb-3 px-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'usuarios'
              ? 'border-indigo-600 text-indigo-600 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Controle de Colaboradores & Usuários</span>
          <span className="text-xs px-2 py-0.2 rounded-full bg-slate-100 text-slate-700 font-mono">
            {users.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('solicitacoes')}
          className={`pb-3 px-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'solicitacoes'
              ? 'border-indigo-600 text-indigo-600 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Todas as Solicitações (Supervisão Geral)</span>
          <span className="text-xs px-2 py-0.2 rounded-full bg-slate-100 text-slate-700 font-mono">
            {allRequests.length}
          </span>
        </button>

        <button
          id="tab-projetos-operacoes"
          onClick={() => setActiveTab('projetos')}
          className={`pb-3 px-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'projetos'
              ? 'border-emerald-600 text-emerald-700 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FolderKanban className="w-4 h-4 text-emerald-600" />
          <span>Projetos / Operações</span>
          <span className="text-xs px-2 py-0.2 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
            {activeProjectNames.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('setores')}
          className={`pb-3 px-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'setores'
              ? 'border-indigo-600 text-indigo-600 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Visão por Setores</span>
        </button>

        <button
          id="tab-controle-versoes"
          onClick={() => setActiveTab('versoes')}
          className={`pb-3 px-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'versoes'
              ? 'border-indigo-600 text-indigo-600 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <GitBranch className="w-4 h-4" />
          <span>Controle de Versões & Homologação</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
            Revisores
          </span>
        </button>

        <button
          onClick={() => setActiveTab('devtools')}
          className={`pb-3 px-3 text-xs sm:text-sm font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'devtools'
              ? 'border-indigo-600 text-indigo-600 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Ferramentas Desenvolvedor</span>
        </button>
      </div>

      {/* TAB 0: APPROVERS DASHBOARD & CHARTS */}
      {activeTab === 'aprovadores' && (
        <div className="space-y-4">
          <div className="bg-gradient-to-r from-purple-950 via-slate-900 to-purple-900 text-white p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs border border-purple-800/60">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold shadow-xs">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Dashboard Executivo & Esteira de Aprovações
                </h2>
                <p className="text-xs text-purple-200">
                  Geral:{' '}
                  <strong>
                    {activeApproversChain.map(n => getApproverDisplayName(n)).join(' ➔ ')} ➔ Compras
                  </strong>
                  <span className="mx-2 text-purple-400">•</span>
                  CSP Pinheiros / CSP Manaus / IH Manaus:{' '}
                  <strong>
                    {activeCspChain.map(n => getApproverDisplayName(n, true)).join(' ➔ ')} ➔ Compras
                  </strong>
                  {(activeApproversChain.length < APPROVAL_CHAIN.length ||
                    activeCspChain.length < CSP_APPROVAL_CHAIN.length) && (
                    <span className="ml-2 text-amber-300 font-semibold">
                      (Modo Ausência Ativo)
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-purple-200 bg-white/10 px-2.5 py-1 rounded-lg border border-purple-300/30 font-medium">
                Console Master Integrado
              </span>
            </div>
          </div>

          {/* CONTROLE EXCLUSIVO DEV: AUSÊNCIA AUTOMÁTICA DE APROVADORES */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <SkipForward className="w-4 h-4 text-amber-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Ausência de Aprovadores (Pulo Automático)
                  </h3>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                    Exclusivo DEV
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Marque um aprovador como ausente para que a esteira pule sua etapa automaticamente (Padrão: Fernando ➔ Eduardo ➔ Luiz • CSP Pinheiros / CSP Manaus / IH Manaus: Sérgio ➔ Eduardo Reis ➔ Luiz Boreli).
                </p>
              </div>
              <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg shrink-0">
                {ALL_APPROVERS.filter(n => !approverAbsence[n]?.absent).length} de {ALL_APPROVERS.length} ativos
              </span>
            </div>

            {absenceFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                  absenceFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {absenceFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{absenceFeedback.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {ALL_APPROVERS.map((apName) => {
                const cfg = approverAbsence[apName];
                const isAbsent = Boolean(cfg?.absent);
                const isLastActiveInDefault =
                  !isAbsent && APPROVAL_CHAIN.includes(apName) && activeApproversChain.length <= 1;
                const isLastActiveInCsp =
                  !isAbsent && CSP_APPROVAL_CHAIN.includes(apName) && activeCspChain.length <= 1;
                const isLastActive = isLastActiveInDefault || isLastActiveInCsp;
                const pendingCount = allRequests.filter(
                  r => r.purchaseStatus === 'em_aprovacao' && r.approvals?.currentApprover === apName
                ).length;

                return (
                  <div
                    key={apName}
                    className={`rounded-xl border p-4 space-y-3 transition-all ${
                      isAbsent
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-slate-50/60 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{getApproverDisplayName(apName, true)}</span>
                        </div>
                        <div className="text-[10px] text-purple-700 font-semibold mt-0.5">
                          {apName === 'Fernando' && '1º Geral'}
                          {apName === 'Sergio' && '1º CSPs & IH Manaus'}
                          {apName === 'Eduardo' && '2º Geral & Operações'}
                          {apName === 'Luiz' && '3º Geral & Operações'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {pendingCount > 0
                            ? `${pendingCount} pedido(s) na fila agora`
                            : 'Sem pedidos parados na fila'}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                          isAbsent
                            ? 'bg-amber-200/80 text-amber-950 border-amber-400'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        }`}
                      >
                        {isAbsent ? 'Ausente (Pulado)' : 'Ativo'}
                      </span>
                    </div>

                    <div>
                      <input
                        type="text"
                        value={absenceReasons[apName] || ''}
                        onChange={(e) =>
                          setAbsenceReasons(prev => ({ ...prev, [apName]: e.target.value }))
                        }
                        disabled={isAbsent}
                        placeholder="Motivo opcional (ex: Férias, Viagem)..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-amber-500 outline-hidden disabled:bg-slate-100 disabled:text-slate-500"
                      />
                      {isAbsent && cfg?.reason && (
                        <p className="text-[11px] text-amber-900 mt-1 font-medium">
                          Motivo ativo: {cfg.reason}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isLastActive}
                      onClick={() => handleToggleApproverAbsence(apName)}
                      title={
                        isLastActive
                          ? 'Pelo menos 1 aprovador deve permanecer ativo na esteira'
                          : isAbsent
                            ? `Reativar ${apName} na esteira de aprovação`
                            : `Marcar ${apName} como ausente (pular automaticamente)`
                      }
                      className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        isAbsent
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                          : 'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-xs'
                      }`}
                    >
                      {isAbsent ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Reativar {apName}</span>
                        </>
                      ) : (
                        <>
                          <UserX className="w-3.5 h-3.5" />
                          <span>
                            {pendingCount > 0
                              ? `Marcar Ausente e Avançar (${pendingCount})`
                              : `Marcar ${apName} como Ausente`}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <ApproversView
            currentUser={currentUser}
            onSelectRequest={onSelectRequest}
            requestsVersion={requestsVersion}
          />
        </div>
      )}

      {/* TAB 1: USERS & COLLABORATORS */}
      {activeTab === 'usuarios' && (
        <div className="space-y-4">
          
          {/* Filters & Actions */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
            
            {/* Search Input */}
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar por nome, email ou cargo..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            {/* Dropdowns */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              
              {/* Sector Filter */}
              <select
                value={userSectorFilter}
                onChange={(e) => setUserSectorFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="todos">Todos os Setores</option>
                <option value="Compras">Compras</option>
                {ALL_SECTORS.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              {/* Role Filter */}
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="todos">Todos os Papéis</option>
                <option value="gestor">Gestores de Área</option>
                <option value="colaborador">Colaboradores</option>
                <option value="compras">Setor de Compras</option>
                <option value="aprovador">Aprovadores</option>
                <option value="master">Desenvolvedor Master</option>
              </select>

              {/* Add User Button */}
              <button
                onClick={handleOpenCreateUser}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Adicionar Usuário</span>
              </button>
            </div>
          </div>

          {/* Users Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="responsive-scroll-x">
              <table className="w-full min-w-[680px] text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Colaborador / E-mail</th>
                    <th className="py-3 px-4">Setor</th>
                    <th className="py-3 px-4">Papel no Sistema</th>
                    <th className="py-3 px-4">Cargo Oficial</th>
                    <th className="py-3 px-4 text-right">Ações Master</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Nenhum colaborador encontrado com os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const sectorColor = getSectorColor(u.sector);
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                          
                          {/* Name & Email */}
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 flex items-center gap-2">
                              {u.name}
                              {u.role === 'master' && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-bold border border-amber-300">
                                  MASTER
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {u.email}
                            </div>
                            {Array.isArray(u.allowedProjects) && u.allowedProjects.length > 0 && u.role === 'colaborador' && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {u.allowedProjects.map(p => (
                                  <span key={p} className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                                    {p}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          {/* Sector Badge */}
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${sectorColor.badge}`}>
                                {u.sector}
                              </span>
                              {getUserAllowedSectors(u)
                                .filter(s => s !== u.sector)
                                .map(extraSec => {
                                  const extraColor = getSectorColor(extraSec);
                                  return (
                                    <span
                                      key={extraSec}
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${extraColor.badge}`}
                                      title={`Também representa o setor ${extraSec}`}
                                    >
                                      + {extraSec}
                                    </span>
                                  );
                                })}
                            </div>
                          </td>

                          {/* Role */}
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {u.role === 'gestor' && (
                                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-semibold text-[11px] inline-flex items-center gap-1">
                                  <ShieldCheck className="w-3 h-3" /> Gestor Responsável
                                </span>
                              )}
                              {u.role === 'compras' && (
                                <span className="px-2 py-0.5 rounded bg-cyan-100 text-cyan-800 font-semibold text-[11px] inline-flex items-center gap-1">
                                  <ShoppingBag className="w-3 h-3" /> Setor de Compras
                                </span>
                              )}
                              {u.role === 'colaborador' && (
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                                  Colaborador
                                </span>
                              )}
                              {u.role === 'aprovador' && (
                                <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold text-[11px] inline-flex items-center gap-1">
                                  <ShieldCheck className="w-3 h-3" /> Aprovador{u.approverLevel ? ` (${u.approverLevel})` : ''}
                                </span>
                              )}
                              {u.role === 'master' && (
                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[11px]">
                                  Desenvolvedor Master
                                </span>
                              )}
                              {u.isApprover && u.role !== 'aprovador' && (
                                <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 font-semibold text-[11px] inline-flex items-center gap-1">
                                  <ShieldCheck className="w-3 h-3" /> + Aprovador{u.approverLevel ? ` (${u.approverLevel})` : ''}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Position */}
                          <td className="py-3 px-4 text-slate-600 font-medium">
                            {u.position}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              
                              {/* Impersonate */}
                              <button
                                onClick={() => onImpersonateUser(u)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                title="Simular a tela exata deste perfil mantendo sua sessão Master"
                              >
                                <LogIn className="w-3 h-3 text-indigo-600" />
                                <span>Simular</span>
                              </button>

                              {/* Edit */}
                              <button
                                onClick={() => handleOpenEditUser(u)}
                                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                title="Editar dados do colaborador"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              {/* Reset Password */}
                              <button
                                onClick={async () => {
                                  const newPass = prompt(`Redefinir senha de ${u.name} (mínimo 4 caracteres):`, '123456');
                                  if (newPass && newPass.trim()) {
                                    const clean = newPass.trim();
                                    if (clean.length < 4) {
                                      alert('A nova senha deve possuir no mínimo 4 caracteres.');
                                      return;
                                    }
                                    const ok = storage.updateUserPassword(u.id, clean);
                                    if (ok) {
                                      alert(`Senha do usuário ${u.name} redefinida com sucesso para: "${clean}"`);
                                    }
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                title="Redefinir senha de acesso"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete */}
                              {u.id !== currentUser.id && (
                                <button
                                  onClick={() => handleDeleteUser(u)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                  title="Excluir colaborador"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}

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
      )}

      {/* TAB 2: SUPERVISION OF ALL REQUESTS */}
      {activeTab === 'solicitacoes' && (
        <div className="space-y-4">
          
          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
            
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                placeholder="Buscar solicitação, código ou setor..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              {/* Sector */}
              <select
                value={reqSectorFilter}
                onChange={(e) => setReqSectorFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="todos">Todos os Setores</option>
                {ALL_SECTORS.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              {/* Status */}
              <select
                value={reqStatusFilter}
                onChange={(e) => setReqStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="todos">Todos os Status</option>
                <option value="pendente_gestor">Aguardando Aprovação do Gerente</option>
                <option value="recebido_em_compras">Recebido em Compras</option>
                <option value="em_cotacao">Em Cotação</option>
                <option value="pedido_emitido">Pedido Emitido</option>
                <option value="compra_realizada">Compra Realizada</option>
                <option value="entrega_parcial">Entrega Parcial</option>
                <option value="pedido_em_atraso">Pedido em Atraso</option>
                <option value="entregue">Recebido Completo</option>
              </select>

              {allRequests.length > 0 && (
                <button
                  onClick={handleClearAllRequests}
                  className="px-3 py-1.5 text-xs bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Excluir permanentemente todas as solicitações cadastradas"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>Limpar Todas ({allRequests.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* List of Requests */}
          <div className="space-y-3">
            {filteredRequests.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
                Nenhuma solicitação encontrada com estes critérios.
              </div>
            ) : (
              filteredRequests.map((req) => {
                const sectorColor = getSectorColor(req.sector);
                const statusInfo = getPurchaseStatusInfo(req.purchaseStatus);
                const approvalInfo = getManagerApprovalInfo(req.managerApprovalStatus);
                const latestStatus = getLatestRequestStatusInfo(req);
                const hasPrice = req.totalPrice !== undefined && req.totalPrice > 0;

                return (
                  <div
                    key={req.id}
                    className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 hover:border-slate-300 shadow-xs transition-all"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      
                      {/* Left info */}
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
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
                          <span className={`text-xs px-2.5 py-0.5 rounded-full border ${latestStatus.badgeClass}`}>
                            {latestStatus.label}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            • Solicitante: <strong>{req.requesterName}</strong> ({formatDate(req.createdAt)})
                          </span>
                        </div>

                        <h3 
                          onClick={() => onSelectRequest(req)}
                          className="text-base font-bold text-slate-900 hover:text-indigo-600 transition-colors cursor-pointer"
                        >
                          {req.title}
                        </h3>

                        <p className="text-xs text-slate-600 line-clamp-2">
                          {req.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500">
                          <span>Qtd: <strong className="text-slate-800">{req.quantity} {req.unit}</strong></span>
                          <span>Prioridade: <strong className="text-slate-800 capitalize">{req.priority}</strong></span>
                          {req.supplier && <span>Fornecedor: <strong className="text-slate-800">{req.supplier}</strong></span>}
                        </div>
                      </div>

                      {/* Right: Price & Master Actions */}
                      <div className="flex flex-col sm:flex-row lg:flex-col items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                        
                        <div className="text-right">
                          <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">
                            Valor Faturado
                          </span>
                          {hasPrice ? (
                            <span className="text-lg font-extrabold text-emerald-800">
                              {formatCurrency(req.totalPrice)}
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              Sem valor definido
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {/* 1-Click Master Approve if Pending */}
                          {req.managerApprovalStatus === 'pendente' && (
                            <button
                              onClick={() => storage.approveRequestByManager(req.id, currentUser)}
                              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                              title="Aprovar como Master"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Aprovar
                            </button>
                          )}

                          {/* Open Manage Order (Set Price) */}
                          <button
                            onClick={() => onOpenManageOrder(req)}
                            className="px-2.5 py-1.5 bg-cyan-700 hover:bg-cyan-800 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                            title="Definir Valor e Status de Compras"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            Preço / OC
                          </button>

                          {/* View Details */}
                          <button
                            onClick={() => onSelectRequest(req)}
                            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                            title="Ver detalhes"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>

                          {/* Delete Request */}
                          <button
                            onClick={() => handleDeleteRequest(req)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Excluir solicitação permanentemente"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                      </div>

                    </div>
                  </div>
                );
              })
            )}
          </div>

        </div>
      )}

      {/* TAB 2B: PROJECTS / OPERATIONS MANAGEMENT (DEV ONLY) */}
      {activeTab === 'projetos' && (
        <div className="space-y-5">
          {/* Create Project Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <FolderKanban className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Gerenciar Projetos / Operações Destino
                  </h2>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                    Exclusivo DEV
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Os itens ativos abaixo aparecem automaticamente no campo <strong>"Projeto / Operação Destino"</strong> ao abrir novas solicitações, nos filtros e nas permissões de colaboradores.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
                {activeProjectNames.length} ativo(s) de {projects.length}
              </span>
            </div>

            {projectFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border ${
                  projectFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {projectFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{projectFeedback.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setProjectFeedback(null)}
                  className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-6">
                  <label
                    htmlFor="new-project-name-input"
                    className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1"
                  >
                    Nome do Novo Projeto / Operação <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="new-project-name-input"
                    type="text"
                    maxLength={100}
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="ex: Motorola, Logística, Engenharia Clínica, Vivo B2B..."
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-hidden"
                    required
                  />
                </div>

                <div className="lg:col-span-3">
                  <span className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Prévia do Badge
                  </span>
                  <div className="h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2">
                    {(() => {
                      const effectiveKey: ProjectColorKey =
                        newProjectColor === 'auto' ? previewAutoColor : newProjectColor;
                      const style = getProjectColorByKey(effectiveKey);
                      return (
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shadow-2xs truncate max-w-full ${style.badge}`}
                        >
                          {newProjectName.trim() || 'Novo Projeto'}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                <div className="lg:col-span-3">
                  <button
                    type="submit"
                    disabled={savingProject || !newProjectName.trim()}
                    className="w-full h-[42px] px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{savingProject ? 'Salvando...' : 'Criar Projeto / Operação'}</span>
                  </button>
                </div>
              </div>

              {/* Badge Color Picker (Auto or Manual) */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-emerald-600" />
                    Cor do Badge
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {newProjectColor === 'auto'
                      ? `Automática (${PROJECT_COLOR_PALETTE[previewAutoColor].label})`
                      : PROJECT_COLOR_PALETTE[newProjectColor].label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNewProjectColor('auto')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                      newProjectColor === 'auto'
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Automática</span>
                  </button>

                  <div className="h-5 w-px bg-slate-200 mx-0.5" />

                  {PROJECT_COLOR_KEYS.map((colorKey) => {
                    const entry = PROJECT_COLOR_PALETTE[colorKey];
                    const selected = newProjectColor === colorKey;
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        onClick={() => setNewProjectColor(colorKey)}
                        title={entry.label}
                        className={`w-7 h-7 rounded-full ${entry.swatch} flex items-center justify-center transition-transform cursor-pointer ${
                          selected
                            ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                            : 'opacity-80 hover:opacity-100 hover:scale-105'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </form>
          </div>

          {/* Projects List */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Projetos / Operações Cadastrados ({projects.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Desative para ocultar de novas solicitações mantendo o histórico
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {projects.map((proj) => {
                const isEditing = editingProjectId === proj.id;
                const linkedRequests = allRequests.filter(r => r.project === proj.name).length;
                const linkedCollaborators = users.filter(
                  u => u.role === 'colaborador' && Array.isArray(u.allowedProjects) && u.allowedProjects.includes(proj.name)
                ).length;
                const isLastActive = proj.active && activeProjectNames.length <= 1;
                const colorStyle = getProjectColorByKey(proj.color);

                return (
                  <div
                    key={proj.id}
                    className={`p-4 sm:px-5 transition-colors ${
                      proj.active ? 'bg-white hover:bg-slate-50/70' : 'bg-slate-50/80'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <input
                            type="text"
                            maxLength={100}
                            value={editProjectName}
                            onChange={(e) => setEditProjectName(e.target.value)}
                            className="flex-1 px-3 py-1.5 border border-indigo-300 rounded-lg text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
                            autoFocus
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                                getProjectColorByKey(editProjectColor).badge
                              }`}
                            >
                              {editProjectName.trim() || proj.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSaveEditProject(proj)}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Salvar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingProjectId(null)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-500 mr-1">Cor:</span>
                          {PROJECT_COLOR_KEYS.map((colorKey) => {
                            const entry = PROJECT_COLOR_PALETTE[colorKey];
                            const selected = editProjectColor === colorKey;
                            return (
                              <button
                                key={colorKey}
                                type="button"
                                onClick={() => setEditProjectColor(colorKey)}
                                title={entry.label}
                                className={`w-6 h-6 rounded-full ${entry.swatch} flex items-center justify-center transition-transform cursor-pointer ${
                                  selected
                                    ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                                    : 'opacity-75 hover:opacity-100'
                                }`}
                              >
                                {selected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span
                            className={`text-xs font-bold px-3 py-1 rounded-full border shadow-2xs ${
                              proj.active ? colorStyle.badge : 'bg-slate-200 text-slate-600 border-slate-300 line-through'
                            }`}
                          >
                            {proj.name}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              proj.active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-200/80 text-slate-600 border-slate-300'
                            }`}
                          >
                            {proj.active ? 'Ativo' : 'Inativo'}
                          </span>
                          <span className="text-xs text-slate-500">
                            <strong className="text-slate-700">{linkedRequests}</strong> solicitação(ões)
                            <span className="mx-1.5 text-slate-300">•</span>
                            <strong className="text-slate-700">{linkedCollaborators}</strong> solicitante(s)
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditProject(proj)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                            title="Editar nome ou cor do badge"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>

                          <button
                            type="button"
                            disabled={isLastActive}
                            onClick={() => handleToggleProjectActive(proj)}
                            title={
                              isLastActive
                                ? 'Pelo menos 1 projeto / operação deve permanecer ativo'
                                : proj.active
                                  ? 'Desativar (oculta de novas solicitações mantendo histórico)'
                                  : 'Reativar projeto / operação'
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              proj.active
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{proj.active ? 'Desativar' : 'Reativar'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isLastActive || linkedRequests > 0}
                            onClick={() => handleDeleteProject(proj)}
                            title={
                              isLastActive
                                ? 'Pelo menos 1 projeto / operação deve permanecer ativo'
                                : linkedRequests > 0
                                  ? `Possui ${linkedRequests} solicitação(ões) vinculada(s). Use "Desativar" para preservar o histórico.`
                                  : 'Excluir projeto / operação permanentemente'
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SECTOR BREAKDOWN */}
      {activeTab === 'setores' && (
        <div className="space-y-5">
          {/* Telas Especiais: Central de Compras e Alçada de Aprovadores */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Central de Compras Card */}
            <div className="bg-gradient-to-br from-cyan-50 via-white to-white p-5 rounded-2xl border border-cyan-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold px-3 py-1 rounded-full border bg-cyan-100 text-cyan-900 border-cyan-300 inline-flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Central de Compras
                </span>
                <span className="text-xs text-cyan-800 font-mono font-semibold">
                  {users.filter(u => u.role === 'compras' || u.sector === 'Compras').length} membro(s)
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Simule a tela operacional do <strong>Comprador</strong> ou a tela gerencial do <strong>Gestor de Compras</strong> (com Dashboard Consolidado).
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onSimulateCompras?.('compras')}
                  className="py-2 px-3 bg-cyan-700 hover:bg-cyan-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Simular Comprador</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSimulateCompras?.('gestor')}
                  className="py-2 px-3 bg-white hover:bg-cyan-50 text-cyan-900 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-cyan-300 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-700" />
                  <span>Simular Gestor Compras</span>
                </button>
              </div>
            </div>

            {/* Alçada de Aprovadores Card */}
            <div className="bg-gradient-to-br from-purple-50 via-white to-white p-5 rounded-2xl border border-purple-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold px-3 py-1 rounded-full border bg-purple-100 text-purple-900 border-purple-300 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Alçada Executiva de Aprovadores
                </span>
                <span className="text-[11px] text-purple-800 font-mono font-semibold text-right">
                  Geral: Fernando ➔ Eduardo ➔ Luiz • CSPs / IH Manaus: Sérgio ➔ Eduardo Reis ➔ Luiz Boreli
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Simule a <strong>Visão Geral</strong> ou entre exatamente na fila <strong>"Sua Vez"</strong> e equipe de cada diretor aprovador.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onSimulateApprover?.('todos')}
                  className="py-2 px-2.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                >
                  Visão Geral
                </button>
                {ALL_APPROVERS.map((ap) => (
                  <button
                    key={ap}
                    type="button"
                    onClick={() => onSimulateApprover?.(ap)}
                    className="py-2 px-2.5 bg-white hover:bg-purple-50 text-purple-900 rounded-xl text-xs font-bold border border-purple-300 transition-colors cursor-pointer"
                  >
                    {getApproverDisplayName(ap, true)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Todos os Setores Corporativos */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ALL_SECTORS.map((sec) => {
              const secUsers = users.filter(u => u.sector === sec);
              const secRequests = allRequests.filter(r => r.sector === sec);
              const secPending = secRequests.filter(r => r.managerApprovalStatus === 'pendente').length;
              const secSpent = secRequests
                .filter(r => isPurchaseCompletedForBilling(r))
                .reduce((acc, r) => acc + (r.totalPrice || 0), 0);
              const secManager = secUsers.find(u => u.role === 'gestor' || u.role === 'aprovador');
              const secColor = getSectorColor(sec);

              return (
                <div key={sec} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-bold px-3 py-1 rounded-full border ${secColor.badge}`}>
                        {sec}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {secPending > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                            {secPending} pend.
                          </span>
                        )}
                        <span className="text-xs text-slate-400 font-mono">
                          {secUsers.length} membro(s)
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Gestor Responsável:
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {secManager ? secManager.name : 'Nenhum gestor atribuído'}
                      </div>
                      {secManager && (
                        <div className="text-xs text-slate-500">
                          {secManager.email}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Solicitações</span>
                        <span className="text-base font-extrabold text-slate-800">{secRequests.length}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Gasto Faturado</span>
                        <span className="text-base font-extrabold text-emerald-800">{formatCurrency(secSpent)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onSimulateSector?.(sec, 'gestor')}
                      className="py-2 px-2.5 bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-indigo-200 transition-colors cursor-pointer"
                      title={`Simular a tela do Gestor do setor ${sec}`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Simular Gestor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSimulateSector?.(sec, 'colaborador')}
                      className="py-2 px-2.5 bg-slate-50 hover:bg-amber-400 hover:text-slate-950 text-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
                      title={`Simular a tela do Solicitante (Colaborador) do setor ${sec}`}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Simular Solicitante</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: DEVELOPER TOOLS */}
      {activeTab === 'devtools' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Ferramentas de Manutenção & Banco de Dados Local
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Utilitários para backup, restauração de estado e testes rápidos de novas funcionalidades.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            
            {/* Export JSON */}
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <Download className="w-4 h-4 text-indigo-600" />
                <span>Exportar Dados (Backup JSON)</span>
              </div>
              <p className="text-xs text-slate-600">
                Baixe um arquivo JSON contendo todos os usuários, papéis, solicitações e valores faturados cadastrados.
              </p>
              <button
                onClick={handleExportData}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar Arquivo JSON
              </button>
            </div>

            {/* Limpar Todas as Solicitações */}
            <div className="p-4 bg-rose-50/70 rounded-xl border border-rose-200 space-y-3">
              <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Limpar Banco de Solicitações</span>
              </div>
              <p className="text-xs text-rose-800">
                Remove permanentemente todas as solicitações cadastradas no sistema e no banco de dados ({allRequests.length} no total).
              </p>
              <button
                onClick={handleClearAllRequests}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir Todas as Solicitações
              </button>
            </div>

            {/* Reset Data */}
            <div className="p-4 bg-rose-50/60 rounded-xl border border-rose-200 space-y-3">
              <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                <RotateCcw className="w-4 h-4 text-rose-600" />
                <span>Restaurar Dados de Fábrica</span>
              </div>
              <p className="text-xs text-rose-800">
                Restaura os gestores iniciais dos 9 setores, equipe de compras e solicitações de exemplo pré-configuradas.
              </p>
              <button
                onClick={() => {
                  setDevConfirmRequest({
                    title: 'Restaurar Dados de Fábrica',
                    description:
                      'Esta ação apagará os dados locais atuais e restaurará os dados iniciais de demonstração.',
                    itemLabel: 'Restaurar dados para o padrão inicial',
                    confirmButtonLabel: 'Restaurar Dados',
                    onConfirm: () => {
                      storage.resetData();
                      window.location.reload();
                    },
                  });
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar Dados Iniciais
              </button>
            </div>

            {/* Teste de Notificações do Navegador / Web Push */}
            <div className="p-4 bg-indigo-50/70 rounded-xl border border-indigo-200 space-y-3 sm:col-span-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-indigo-950 font-bold text-sm">
                  <Bell className="w-4 h-4 text-indigo-600" />
                  <span>Notificações em Tempo Real (Navegador & Desktop Windows)</span>
                </div>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-100 px-2.5 py-0.5 rounded-full border border-indigo-200">
                  Web Push & In-App
                </span>
              </div>
              <p className="text-xs text-indigo-800">
                Alternativa moderna ao e-mail. Dispara alertas sonoros instantâneos e pop-ups nativos do Windows/Mac, além de atualizar o Sininho no topo da tela em tempo real.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={async () => {
                    playNotificationSound();
                    const res = await sendDesktopNotification("⚡ Nexus CTDI: Nova Solicitação!", {
                      body: "S00012: Roberto Albuquerque (TI) solicitou Servidor Dell PowerEdge R660xs.",
                    });
                    if (!res.ok) {
                      alert(res.error || "Permissão de notificação não concedida no navegador.");
                    }
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <Laptop className="w-3.5 h-3.5" />
                  Testar Alerta no Desktop (Windows)
                </button>
                <button
                  onClick={() => {
                    playNotificationSound();
                    const notifBtn = document.getElementById('navbar-notifications-btn');
                    if (notifBtn) notifBtn.click();
                  }}
                  className="px-4 py-2 bg-white hover:bg-indigo-50 text-indigo-950 border border-indigo-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <Bell className="w-3.5 h-3.5 text-indigo-600" />
                  Abrir Sininho de Notificações
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* TAB 5: CONTROLE DE VERSÕES & REVISORES */}
      {activeTab === 'versoes' && (
        <VersionControlPanel 
          currentUser={currentUser} 
          onVersionUpdated={() => {
            // Can trigger requests or versions updates
          }} 
        />
      )}

      {/* CREATE / EDIT USER MODAL */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in duration-150">
            
            <div className="px-6 py-4 bg-indigo-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-indigo-300" />
                <h3 className="text-base font-bold">
                  {editingUser ? 'Editar Usuário' : 'Adicionar Novo Usuário (Master)'}
                </h3>
              </div>
              <button
                onClick={() => setShowUserModal(false)}
                className="text-indigo-300 hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-4">
              
              {userFormError && (
                <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-xs font-medium border border-rose-200">
                  {userFormError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Nome Completo <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="ex: João Silva"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  E-mail Corporativo <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="ex: joao.silva@empresa.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Papel no Sistema <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setFormRole(nextRole);
                      if (nextRole === 'compras') {
                        setFormSector('Compras');
                      } else if (nextRole === 'aprovador') {
                        if (formSector === 'Compras') setFormSector('Diretor');
                      } else if (formSector === 'Compras') {
                        setFormSector('Produção');
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden font-medium"
                  >
                    <option value="colaborador">Solicitante (Colaborador)</option>
                    <option value="gestor">Gestor da Área</option>
                    <option value="compras">Compras</option>
                    <option value="aprovador">Aprovador</option>
                    <option value="master">Desenvolvedor Master</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Setor Principal <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formSector}
                    onChange={(e) => {
                      const nextSec = e.target.value as SectorType;
                      setFormSector(nextSec);
                      setFormExtraSectors(prev => prev.filter(s => s !== nextSec));
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden"
                  >
                    <option value="Compras">Compras</option>
                    {ALL_SECTORS.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Setores adicionais representados (para Solicitante e Gestor) */}
              {(formRole === 'colaborador' || formRole === 'gestor') && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Setores Adicionais Representados (Opcional)</span>
                    </label>
                    {formExtraSectors.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFormExtraSectors([])}
                        className="text-[10px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        Limpar ({formExtraSectors.length})
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Marque outros setores que este usuário também pode representar ao abrir ou acompanhar solicitações:
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-0.5">
                    {ALL_SECTORS.filter(s => s !== formSector).map(sec => {
                      const isChecked = formExtraSectors.includes(sec);
                      const sColor = getSectorColor(sec);
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() =>
                            setFormExtraSectors(prev =>
                              prev.includes(sec) ? prev.filter(item => item !== sec) : [...prev, sec]
                            )
                          }
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                            isChecked
                              ? `${sColor.badge} shadow-2xs`
                              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`w-3 h-3 rounded flex items-center justify-center border ${
                              isChecked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isChecked && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <span>{sec}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Função acumulada: Também é Aprovador */}
              <div
                className={`rounded-xl border p-3 transition-all ${
                  formRole === 'aprovador' || formIsApprover
                    ? 'bg-purple-50/80 border-purple-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        formRole === 'aprovador' || formIsApprover
                          ? 'bg-purple-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-400'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Também é Aprovador
                      </div>
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                        {formRole === 'aprovador'
                          ? 'O papel principal já concede função de Aprovador Executivo.'
                          : 'Mantém o papel principal e libera aprovação na esteira executiva.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={formRole === 'aprovador'}
                    onClick={() => setFormIsApprover(prev => !prev)}
                    aria-pressed={formRole === 'aprovador' || formIsApprover}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
                      formRole === 'aprovador' || formIsApprover ? 'bg-purple-600' : 'bg-slate-300'
                    }`}
                    title="Ativar ou desativar função de Aprovador para este usuário"
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        formRole === 'aprovador' || formIsApprover ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {(formRole === 'aprovador' || formIsApprover) && (
                  <div className="mt-3 pt-2.5 border-t border-purple-200/80">
                    <label className="block text-[11px] font-bold text-purple-900 uppercase tracking-wider mb-1">
                      Etapa na Esteira de Aprovação
                    </label>
                    <select
                      value={formApproverLevel}
                      onChange={(e) => setFormApproverLevel(e.target.value as ApproverName | '')}
                      className="w-full px-3 py-1.5 bg-white border border-purple-300 rounded-lg text-xs text-slate-900 font-semibold focus:ring-2 focus:ring-purple-500 outline-hidden"
                    >
                      <option value="">Automático (detectar pelo nome)</option>
                      {ALL_APPROVERS.map((ap) => (
                        <option key={ap} value={ap}>
                          {getApproverRoleLabel(ap)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Senha de Acesso {editingUser ? '(deixe em branco para manter atual)' : '(padrão: 123456)'}
                </label>
                <input
                  type="text"
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder={editingUser ? 'Manter senha atual' : '123456'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-hidden font-mono"
                />
              </div>

              {formExtraSectors.length === 0 && isDedicatedOperationSector(formSector) ? (
                <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-lg text-[11px] text-sky-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>
                    Operação dedicada: este usuário ficará vinculado automaticamente a <strong>{formSector}</strong>.
                  </span>
                </div>
              ) : formRole === 'colaborador' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Projetos Autorizados para Compra <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {Array.from(new Set([...activeProjectNames, ...(Array.isArray(formProjects) ? formProjects : [])])).map((proj) => {
                      const isChecked = Array.isArray(formProjects) && formProjects.includes(proj);
                      const isInactive = !activeProjectNames.includes(proj);
                      return (
                        <button
                          key={proj}
                          type="button"
                          onClick={() => {
                            if (isChecked) {
                              setFormProjects(prev => (Array.isArray(prev) ? prev.filter(p => p !== proj) : []));
                            } else {
                              setFormProjects(prev => (Array.isArray(prev) ? [...prev, proj] : [proj]));
                            }
                          }}
                          className={`p-2 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer text-left ${
                            isChecked
                              ? 'bg-indigo-50 border-indigo-400 text-indigo-900 font-bold'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border ${
                            isChecked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'
                          }`}>
                            {isChecked && <Check className="w-2.5 h-2.5" />}
                          </div>
                          <span className="truncate">{proj}</span>
                          {isInactive && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-slate-200 text-slate-600 shrink-0">
                              Inativo
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Este perfil recebe acesso automático a <strong>todos os projetos</strong>.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  {editingUser ? 'Salvar Alterações' : 'Criar Usuário'}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* Modal: Confirmação com Senha do DEV para Exclusões */}
      <DevPasswordConfirmModal
        currentUser={currentUser}
        request={devConfirmRequest}
        onClose={() => setDevConfirmRequest(null)}
      />

    </div>
  );
};
