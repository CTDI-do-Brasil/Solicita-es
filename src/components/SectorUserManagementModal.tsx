import React, { useState, useEffect } from 'react';
import { User, UserRole, SectorType, ALL_SECTORS, isDedicatedOperationSector, ProjectType, ApproverName, ALL_APPROVERS } from '../types';
import { storage } from '../storage';
import { api } from '../services/api';
import { getSectorColor, getProjectColor, getApproverRoleLabel, getUserAllowedSectors, userRepresentsSector } from '../utils';
import { 
  X, 
  UserPlus, 
  Users, 
  Mail, 
  CheckCircle2, 
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  ShoppingBag,
  Building2,
  UserCheck,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  Copy,
  Check,
  FolderKanban
} from 'lucide-react';

interface SectorUserManagementModalProps {
  manager: User;
  isMaster?: boolean;
  onClose: () => void;
  onUserCreated?: (newUser: User) => void;
}

const DEV_ROLE_OPTIONS: Array<{
  value: UserRole;
  label: string;
  description: string;
  buttonLabel: string;
}> = [
  {
    value: 'colaborador',
    label: 'Solicitante',
    description: 'Abre solicitações nos projetos liberados',
    buttonLabel: 'Criar Solicitante',
  },
  {
    value: 'gestor',
    label: 'Gestor da Área',
    description: 'Aprova pedidos e gerencia o setor',
    buttonLabel: 'Criar Gestor da Área',
  },
  {
    value: 'compras',
    label: 'Compras',
    description: 'Cotações, pedidos e gestão de compras',
    buttonLabel: 'Criar Usuário de Compras',
  },
  {
    value: 'aprovador',
    label: 'Aprovador',
    description: 'Alçada executiva de aprovação',
    buttonLabel: 'Criar Aprovador',
  },
];

export const SectorUserManagementModal: React.FC<SectorUserManagementModalProps> = ({
  manager,
  isMaster = false,
  onClose,
  onUserCreated,
}) => {
  const managerSector = manager?.sector || 'Produção';
  const managerName = manager?.name || 'Gestor Responsável';

  const [selectedRole, setSelectedRole] = useState<UserRole>('colaborador');
  const [selectedSector, setSelectedSector] = useState<SectorType>(managerSector);
  const [extraSectors, setExtraSectors] = useState<SectorType[]>([]);
  const [alsoApprover, setAlsoApprover] = useState(false);
  const [approverLevel, setApproverLevel] = useState<ApproverName | ''>('');
  const [listScope, setListScope] = useState<'setor' | 'todos'>('setor');

  const [allUsers, setAllUsers] = useState<User[]>(() => {
    try {
      return storage.getUsers();
    } catch {
      return [];
    }
  });
  const [activeProjects, setActiveProjects] = useState<ProjectType[]>(() =>
    storage.getActiveProjectNames()
  );
  const defaultProject = activeProjects.includes('Manutenção/Engenharia')
    ? 'Manutenção/Engenharia'
    : activeProjects[0] || 'Manutenção/Engenharia';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [selectedProjects, setSelectedProjects] = useState<ProjectType[]>([defaultProject]);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Password reset state
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetModalError, setResetModalError] = useState('');
  const [lastResetInfo, setLastResetInfo] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Edit projects state
  const [editingProjectsUser, setEditingProjectsUser] = useState<User | null>(null);
  const [userProjectsToEdit, setUserProjectsToEdit] = useState<ProjectType[]>([]);

  useEffect(() => {
    const handleStorageUpdate = () => {
      try {
        setAllUsers(storage.getUsers());
      } catch (err) {
        console.error('Erro ao atualizar lista de usuários:', err);
      }
    };
    const handleProjectsUpdate = () => {
      try {
        setActiveProjects(storage.getActiveProjectNames());
      } catch {}
    };
    window.addEventListener('storage-users-updated', handleStorageUpdate);
    window.addEventListener('storage-projects-updated', handleProjectsUpdate);
    return () => {
      window.removeEventListener('storage-users-updated', handleStorageUpdate);
      window.removeEventListener('storage-projects-updated', handleProjectsUpdate);
    };
  }, []);

  const activeSector: SectorType = isMaster ? selectedSector : managerSector;
  const effectiveRole: UserRole = isMaster ? selectedRole : 'colaborador';
  const resolvedCreateSectors: SectorType[] =
    isMaster && (selectedRole === 'colaborador' || selectedRole === 'gestor')
      ? Array.from(new Set([selectedSector, ...extraSectors.filter(s => s !== selectedSector)]))
      : [activeSector];
  const isDedicatedOp = resolvedCreateSectors.length === 1 && isDedicatedOperationSector(activeSector);
  const requiresProjects = effectiveRole === 'colaborador' && !isDedicatedOp;

  const users = isMaster && listScope === 'todos'
    ? allUsers.filter(Boolean)
    : allUsers.filter(u => u && userRepresentsSector(u, activeSector));

  const sectorColor = getSectorColor(activeSector);

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    if (role === 'compras') {
      setSelectedSector('Compras');
    } else if (role === 'aprovador') {
      if (selectedSector === 'Compras') {
        setSelectedSector('Diretor');
      }
    } else {
      if (selectedSector === 'Compras') {
        setSelectedSector(managerSector !== 'Compras' ? managerSector : 'Produção');
      }
    }
  };

  const getRoleLabel = (role: UserRole) => {
    switch (role) {
      case 'gestor': return 'Gestor da Área';
      case 'compras': return 'Compras';
      case 'aprovador': return 'Aprovador';
      case 'master': return 'Master';
      default: return 'Solicitante';
    }
  };

  const getUserInitials = (userName?: string) => {
    if (!userName) return 'U';
    const parts = userName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setLastResetInfo(null);

    if (!name.trim() || !email.trim()) {
      setErrorMsg('Por favor, preencha todos os campos obrigatórios.');
      return;
    }

    if (requiresProjects && (!Array.isArray(selectedProjects) || selectedProjects.length === 0)) {
      setErrorMsg('Por favor, selecione pelo menos um projeto para o solicitante.');
      return;
    }

    // Check if email already in use
    const currentAllUsers = storage.getUsers();
    if (currentAllUsers.some(u => u && u.email && u.email.toLowerCase() === email.trim().toLowerCase())) {
      setErrorMsg('Este e-mail já está cadastrado no sistema.');
      return;
    }

    try {
      const chosenPassword = initialPassword.trim() || '123456';
      let newUser: User;

      if (isMaster) {
        const resolvedIsApprover = selectedRole === 'aprovador' ? true : alsoApprover;
        const defaultPosition =
          selectedRole === 'master'
            ? 'Desenvolvedor Master'
            : selectedRole === 'compras'
            ? 'Compras'
            : selectedRole === 'gestor'
            ? 'Gestor'
            : selectedRole === 'aprovador'
            ? 'Aprovador'
            : 'Solicitante';
        newUser = storage.createMasterUser({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          role: selectedRole,
          sector: selectedSector,
          allowedSectors: resolvedCreateSectors,
          position: defaultPosition,
          password: chosenPassword,
          allowedProjects: isDedicatedOp
            ? [activeSector]
            : requiresProjects
              ? selectedProjects
              : [...activeProjects],
          isApprover: resolvedIsApprover,
          approverLevel: resolvedIsApprover && approverLevel ? approverLevel : undefined,
        });
      } else {
        newUser = storage.createUserByManager(manager, {
          name: name.trim(),
          email: email.trim().toLowerCase(),
          position: 'Solicitante',
          password: chosenPassword,
          allowedProjects: isDedicatedOp ? [activeSector] : selectedProjects,
        });
      }

      setAllUsers(prev => [...prev.filter(u => u.id !== newUser.id), newUser]);
      setName('');
      setEmail('');
      setInitialPassword('');
      setSelectedProjects([defaultProject]);
      setExtraSectors([]);
      setAlsoApprover(false);
      setApproverLevel('');

      if (isMaster) {
        const approverTag = newUser.isApprover && newUser.role !== 'aprovador' ? ' + Aprovador' : '';
        const sectorsLabel = getUserAllowedSectors(newUser).join(', ');
        const extra = requiresProjects && Array.isArray(newUser.allowedProjects)
          ? ` • Projetos: ${newUser.allowedProjects.join(', ')}`
          : ' • Todos os Projetos';
        setSuccessMsg(
          `Usuário "${newUser.name}" (${getRoleLabel(newUser.role)}${approverTag} • ${sectorsLabel}) cadastrado com sucesso!${extra}.`
        );
      } else {
        const projLabel = Array.isArray(newUser.allowedProjects) ? newUser.allowedProjects.join(', ') : 'Manutenção/Engenharia';
        setSuccessMsg(`Usuário "${newUser.name}" cadastrado com sucesso! Projetos: ${projLabel}.`);
      }

      if (typeof onUserCreated === 'function') {
        onUserCreated(newUser);
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg('Erro ao cadastrar usuário: ' + (err?.message || 'Falha inesperada'));
    }
  };

  const canManageTargetUser = (target: User) => {
    if (isMaster) return true;
    return target.role === 'colaborador' && target.sector === activeSector;
  };

  const handleOpenResetPassword = (user: User) => {
    if (!canManageTargetUser(user)) {
      setErrorMsg('Você só tem permissão para redefinir a senha de colaboradores do seu setor.');
      return;
    }
    setResetUser(user);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setResetModalError('');
  };

  const handleGenerateRandomPassword = () => {
    const randomNum = Math.floor(100 + Math.random() * 900);
    const pass = `Nexus@${randomNum}`;
    setNewPassword(pass);
    setConfirmPassword(pass);
    setShowNewPassword(true);
  };

  const handleSetDefaultPassword = () => {
    setNewPassword('123456');
    setConfirmPassword('123456');
    setShowNewPassword(true);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetModalError('');

    const cleanNew = newPassword.trim();
    const cleanConfirm = confirmPassword.trim();

    if (!cleanNew || cleanNew.length < 4) {
      setResetModalError('A nova senha deve ter no mínimo 4 caracteres.');
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setResetModalError('A confirmação da senha não confere com a nova senha digitada.');
      return;
    }

    if (!resetUser) return;
    if (!canManageTargetUser(resetUser)) {
      setResetModalError('Você não tem permissão para redefinir a senha deste usuário.');
      return;
    }

    try {
      const res = await api.updateUserPassword(resetUser.id, cleanNew);
      if (!res.success) {
        setResetModalError(res.error || 'Erro ao redefinir a senha do colaborador no servidor.');
        return;
      }
      setLastResetInfo({ name: resetUser.name, password: cleanNew });
      setSuccessMsg(`Senha do colaborador "${resetUser.name}" redefinida com sucesso!`);
      setErrorMsg('');
      setResetUser(null);
    } catch (err) {
      console.error(err);
      setResetModalError('Erro ao redefinir a senha do colaborador.');
    }
  };

  const handleCopyPassword = () => {
    if (lastResetInfo) {
      navigator.clipboard.writeText(lastResetInfo.password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleOpenEditProjects = (user: User) => {
    setEditingProjectsUser(user);
    const projs = Array.isArray(user.allowedProjects) && user.allowedProjects.length > 0
      ? user.allowedProjects
      : (typeof user.allowedProjects === 'string' && user.allowedProjects
        ? [user.allowedProjects as ProjectType]
        : ['Manutenção/Engenharia']);
    setUserProjectsToEdit(projs);
  };

  const handleSaveProjects = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProjectsUser) return;
    if (userProjectsToEdit.length === 0) {
      alert('Selecione pelo menos um projeto para o colaborador.');
      return;
    }

    storage.updateUser(editingProjectsUser.id, { allowedProjects: userProjectsToEdit });
    setAllUsers(prev => prev.map(u => u.id === editingProjectsUser.id ? { ...u, allowedProjects: userProjectsToEdit } : u));
    setSuccessMsg(`Projetos autorizados para "${editingProjectsUser.name}" atualizados com sucesso!`);
    setEditingProjectsUser(null);
  };

  const activeRoleOption = DEV_ROLE_OPTIONS.find(r => r.value === selectedRole) || DEV_ROLE_OPTIONS[0];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 relative my-auto flex flex-col max-h-[92dvh]">
        
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg text-white flex items-center justify-center shadow-xs ${isMaster ? 'bg-slate-900' : 'bg-indigo-600'}`}>
              {isMaster ? <ShieldAlert className="w-4 h-4 text-amber-400" /> : <Users className="w-4 h-4" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900">
                  {isMaster ? 'Gerenciar Usuários do Sistema' : 'Gerenciar Equipe do Setor'}
                </h2>
                {isMaster && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                    DEV / MASTER
                  </span>
                )}
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${sectorColor.badge}`}>
                  {activeSector}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {isMaster ? `Desenvolvedor Master: ${managerName}` : `Gestor responsável: ${managerName}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Instructions banner */}
        <div className={`px-4 sm:px-6 py-2.5 sm:py-3 border-b text-xs flex items-center gap-2 shrink-0 ${
          isMaster
            ? 'bg-amber-50/70 border-amber-200/80 text-amber-950'
            : 'bg-indigo-50/60 border-indigo-100 text-indigo-900'
        }`}>
          {isMaster ? (
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
          )}
          <span>
            {isMaster
              ? 'Modo Desenvolvedor Master: você pode criar Solicitantes, Gestores da Área, Compras e Aprovadores em qualquer setor, além de gerenciar projetos e senhas.'
              : 'Como gestor da área, você define os projetos autorizados para cada colaborador e gerencia credenciais de acesso. Os membros só poderão abrir solicitações nos projetos liberados.'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          
          {/* Create User Form */}
          <form onSubmit={handleCreate} className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-indigo-600" />
              {isMaster ? 'Cadastrar Novo Usuário' : 'Cadastrar Novo Colaborador no Setor'}
            </h3>

            {errorMsg && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-xs font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {lastResetInfo && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-indigo-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <span>Nova senha de acesso de <strong>{lastResetInfo.name}</strong>:</span>
                    <code className="px-2 py-0.5 bg-white border border-indigo-200 rounded font-mono font-bold text-indigo-700 ml-1.5">
                      {lastResetInfo.password}
                    </code>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700 font-bold">Copiada!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar Senha</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Dev Master Controls: Tipo de Usuário e Setor */}
            {isMaster && (
              <div className="space-y-3 pb-2 border-b border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Tipo de Usuário <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {DEV_ROLE_OPTIONS.map((opt) => {
                      const isActive = selectedRole === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectRole(opt.value)}
                          className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                            isActive
                              ? opt.value === 'gestor'
                                ? 'bg-indigo-50 border-indigo-400 text-indigo-950 shadow-2xs ring-1 ring-indigo-300'
                                : opt.value === 'compras'
                                ? 'bg-cyan-50 border-cyan-400 text-cyan-950 shadow-2xs ring-1 ring-cyan-300'
                                : opt.value === 'aprovador'
                                ? 'bg-purple-50 border-purple-400 text-purple-950 shadow-2xs ring-1 ring-purple-300'
                                : 'bg-slate-900 border-slate-900 text-white shadow-2xs'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-xs font-bold leading-tight">
                            {opt.value === 'colaborador' && <UserCheck className="w-3.5 h-3.5 shrink-0" />}
                            {opt.value === 'gestor' && <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-indigo-600" />}
                            {opt.value === 'compras' && <ShoppingBag className="w-3.5 h-3.5 shrink-0 text-cyan-600" />}
                            {opt.value === 'aprovador' && <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-purple-600" />}
                            <span className="truncate">{opt.label}</span>
                          </div>
                          <div className={`text-[10px] mt-0.5 leading-snug ${isActive && opt.value === 'colaborador' ? 'text-slate-300' : 'text-slate-500'}`}>
                            {opt.description}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Setor Principal do Usuário <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                      <Building2 className="w-3.5 h-3.5" />
                    </div>
                    <select
                      id="new-user-sector"
                      value={selectedSector}
                      onChange={(e) => {
                        const nextSec = e.target.value as SectorType;
                        setSelectedSector(nextSec);
                        setExtraSectors(prev => prev.filter(s => s !== nextSec));
                      }}
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 font-semibold focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden"
                    >
                      <option value="Compras">Compras</option>
                      {ALL_SECTORS.map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Setores adicionais (Solicitante / Gestor) */}
                {(selectedRole === 'colaborador' || selectedRole === 'gestor') && (
                  <div className="p-2.5 bg-white border border-slate-200 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Setores Adicionais Representados (Opcional)</span>
                      </label>
                      {extraSectors.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setExtraSectors([])}
                          className="text-[10px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          Limpar ({extraSectors.length})
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
                      {ALL_SECTORS.filter(s => s !== selectedSector).map(sec => {
                        const isChecked = extraSectors.includes(sec);
                        const sColor = getSectorColor(sec);
                        return (
                          <button
                            key={sec}
                            type="button"
                            onClick={() =>
                              setExtraSectors(prev =>
                                prev.includes(sec) ? prev.filter(item => item !== sec) : [...prev, sec]
                              )
                            }
                            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                              isChecked
                                ? `${sColor.badge} shadow-2xs`
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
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

                {/* Toggle: Também é Aprovador */}
                <div
                  className={`rounded-xl border p-2.5 transition-all ${
                    selectedRole === 'aprovador' || alsoApprover
                      ? 'bg-purple-50/80 border-purple-300'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className={`w-4 h-4 shrink-0 ${
                          selectedRole === 'aprovador' || alsoApprover ? 'text-purple-600' : 'text-slate-400'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900">Também é Aprovador</div>
                        <div className="text-[10px] text-slate-500">
                          {selectedRole === 'aprovador'
                            ? 'Função de Aprovador já ativa pelo papel principal.'
                            : 'Acumula função de aprovação na esteira executiva.'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={selectedRole === 'aprovador'}
                      onClick={() => setAlsoApprover(prev => !prev)}
                      aria-pressed={selectedRole === 'aprovador' || alsoApprover}
                      className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
                        selectedRole === 'aprovador' || alsoApprover ? 'bg-purple-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                          selectedRole === 'aprovador' || alsoApprover ? 'translate-x-5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {(selectedRole === 'aprovador' || alsoApprover) && (
                    <div className="mt-2 pt-2 border-t border-purple-200/70">
                      <label className="block text-[10px] font-bold text-purple-900 uppercase tracking-wider mb-1">
                        Etapa na Esteira de Aprovação
                      </label>
                      <select
                        value={approverLevel}
                        onChange={(e) => setApproverLevel(e.target.value as ApproverName | '')}
                        className="w-full px-2.5 py-1 bg-white border border-purple-300 rounded-lg text-xs text-slate-900 font-semibold focus:ring-2 focus:ring-purple-500 outline-hidden"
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
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome Completo
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ex: Marcelo Souza"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  E-mail Corporativo
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                    <Mail className="w-3.5 h-3.5" />
                  </div>
                  <input
                    id="new-user-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="marcelo@empresa.com"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Senha Inicial (Opcional - Padrão: 123456)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-3.5 h-3.5" />
                </div>
                <input
                  id="new-user-password"
                  type="text"
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  placeholder="123456"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden font-mono"
                />
              </div>
            </div>

            {/* Project Selection (only for Solicitante / Colaborador outside dedicated CSP operations) */}
            {isDedicatedOp ? (
              <div className="p-2.5 bg-sky-50/80 border border-sky-200 rounded-xl text-[11px] text-sky-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  Operação dedicada: usuários de <strong>{activeSector}</strong> ficam vinculados automaticamente a <strong>{activeSector}</strong> (sem sub-departamentos).
                </span>
              </div>
            ) : requiresProjects ? (
              <div className="pt-1 border-t border-slate-200">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <FolderKanban className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Projetos Autorizados para Compra</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedProjects([...activeProjects])}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-medium cursor-pointer"
                    >
                      Marcar Todos
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedProjects([])}
                      className="text-[11px] text-slate-500 hover:text-slate-700 font-medium cursor-pointer"
                    >
                      Desmarcar Todos
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 mb-2">
                  O solicitante poderá realizar solicitações de compra exclusivamente nos projetos selecionados:
                </p>
                
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {activeProjects.map((proj) => {
                    const isSelected = Array.isArray(selectedProjects) && selectedProjects.includes(proj);
                    const color = getProjectColor(proj);
                    return (
                      <button
                        key={proj}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setSelectedProjects(prev => (Array.isArray(prev) ? prev.filter(p => p !== proj) : []));
                          } else {
                            setSelectedProjects(prev => (Array.isArray(prev) ? [...prev, proj] : [proj]));
                          }
                        }}
                        className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer text-left ${
                          isSelected
                            ? `${color.bg} ${color.badge} shadow-2xs font-bold`
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          isSelected ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'
                        }`}>
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                        <span className="truncate">{proj}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-2.5 bg-white border border-slate-200 rounded-xl text-[11px] text-slate-600 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  O perfil <strong>{activeRoleOption.label}</strong> recebe automaticamente acesso a <strong>todos os projetos</strong>, sem necessidade de seleção manual.
                </span>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                id="submit-create-user-button"
                type="submit"
                className="w-full sm:w-auto py-1.5 px-5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {isMaster ? activeRoleOption.buttonLabel : 'Criar Colaborador'}
              </button>
            </div>
          </form>

          {/* Current Sector Users List */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                {isMaster && listScope === 'todos'
                  ? `Todos os Usuários (${users.length})`
                  : `Membros do Setor ${activeSector} (${users.length})`}
              </h3>
              {isMaster ? (
                <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setListScope('setor')}
                    className={`px-2.5 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                      listScope === 'setor' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Setor {activeSector}
                  </button>
                  <button
                    type="button"
                    onClick={() => setListScope('todos')}
                    className={`px-2.5 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                      listScope === 'todos' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Todos ({allUsers.length})
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Acesso restrito exclusivamente ao setor {manager.sector}
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
              {users.filter(Boolean).length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 bg-white">
                  Nenhum usuário cadastrado no setor {activeSector} até o momento.
                </div>
              ) : (
                users.filter(Boolean).map((u) => {
                  const userProjects = Array.isArray(u.allowedProjects)
                    ? u.allowedProjects
                    : (typeof u.allowedProjects === 'string' && u.allowedProjects
                      ? [u.allowedProjects as ProjectType]
                      : []);
                  const uSectorColor = getSectorColor(u.sector);

                  return (
                    <div key={u.id} className="p-3 bg-white hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between transition-colors gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0 mt-0.5">
                          {getUserInitials(u.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <span className="truncate">{u.name || 'Sem Nome'}</span>
                            {u.role === 'master' && (
                              <span className="text-[10px] px-1.5 py-0.2 bg-amber-100 text-amber-900 border border-amber-300 rounded font-bold shrink-0">
                                Master
                              </span>
                            )}
                            {u.role === 'gestor' && (
                              <span className="text-[10px] px-1.5 py-0.2 bg-indigo-100 text-indigo-800 rounded font-medium shrink-0">
                                Gestor
                              </span>
                            )}
                            {u.role === 'compras' && (
                              <span className="text-[10px] px-1.5 py-0.2 bg-cyan-100 text-cyan-800 rounded font-medium shrink-0">
                                Compras
                              </span>
                            )}
                            {u.role === 'aprovador' && (
                              <span className="text-[10px] px-1.5 py-0.2 bg-purple-100 text-purple-800 rounded font-medium shrink-0">
                                Aprovador{u.approverLevel ? ` (${u.approverLevel})` : ''}
                              </span>
                            )}
                            {u.role === 'colaborador' && (
                              <span className="text-[10px] px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded font-medium shrink-0">
                                Solicitante
                              </span>
                            )}
                            {u.isApprover && u.role !== 'aprovador' && (
                              <span className="text-[10px] px-1.5 py-0.2 bg-purple-100 text-purple-800 border border-purple-200 rounded font-semibold shrink-0">
                                + Aprovador{u.approverLevel ? ` (${u.approverLevel})` : ''}
                              </span>
                            )}
                            {isMaster && listScope === 'todos' && (
                              <span className={`text-[10px] px-1.5 py-0.2 rounded-full border font-semibold shrink-0 ${uSectorColor.badge}`}>
                                {u.sector}
                              </span>
                            )}
                            {getUserAllowedSectors(u)
                              .filter(s => s !== u.sector)
                              .map(extraSec => {
                                const extraColor = getSectorColor(extraSec);
                                return (
                                  <span
                                    key={extraSec}
                                    className={`text-[10px] px-1.5 py-0.2 rounded-full border font-semibold shrink-0 ${extraColor.badge}`}
                                    title={`Também representa o setor ${extraSec}`}
                                  >
                                    + {extraSec}
                                  </span>
                                );
                              })}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{u.position || 'Colaborador'} • {u.email}</div>
                          
                          {/* Projects Badges */}
                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-0.5">Projetos:</span>
                            {u.role !== 'colaborador' ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                                Todos os Projetos
                              </span>
                            ) : userProjects.length > 0 ? (
                              userProjects.map((p) => {
                                const pColor = getProjectColor(p);
                                return (
                                  <span key={p} className={`px-1.5 py-0.2 rounded text-[10px] font-semibold border ${pColor.badge}`}>
                                    {p}
                                  </span>
                                );
                              })
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">Nenhum projeto configurado</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                        {isMaster && u.role !== 'aprovador' && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextIsApprover = !u.isApprover;
                              storage.updateUser(u.id, {
                                isApprover: nextIsApprover,
                                approverLevel: nextIsApprover ? u.approverLevel : undefined,
                              });
                              setAllUsers(prev =>
                                prev.map(item =>
                                  item.id === u.id
                                    ? {
                                        ...item,
                                        isApprover: nextIsApprover,
                                        approverLevel: nextIsApprover ? item.approverLevel : undefined,
                                      }
                                    : item
                                )
                              );
                              setSuccessMsg(
                                nextIsApprover
                                  ? `Função de Aprovador ativada para "${u.name}".`
                                  : `Função de Aprovador removida de "${u.name}".`
                              );
                            }}
                            className={`px-2 py-1 text-xs font-semibold rounded-lg border flex items-center gap-1 transition-colors cursor-pointer ${
                              u.isApprover
                                ? 'bg-purple-100 text-purple-900 border-purple-300 hover:bg-purple-200'
                                : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-50'
                            }`}
                            title={
                              u.isApprover
                                ? `Remover função de Aprovador de ${u.name}`
                                : `Conceder função de Aprovador para ${u.name}`
                            }
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                            <span>{u.isApprover ? 'Aprovador ✓' : '+ Aprovador'}</span>
                          </button>
                        )}

                        {u.role === 'colaborador' && !isDedicatedOperationSector(u.sector) && (
                          <button
                            type="button"
                            onClick={() => handleOpenEditProjects(u)}
                            className="px-2 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                            title="Alterar projetos autorizados"
                          >
                            <FolderKanban className="w-3.5 h-3.5 text-slate-600" />
                            <span>Projetos</span>
                          </button>
                        )}

                        {canManageTargetUser(u) && (
                          <button
                            type="button"
                            onClick={() => handleOpenResetPassword(u)}
                            className="px-2 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 active:bg-indigo-200 border border-indigo-200 rounded-lg flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                            title={`Redefinir senha de acesso de ${u.name || 'usuário'}`}
                          >
                            <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Redefinir Senha</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>

      </div>

      {/* Sub-Modal: Redefinir Senha do Usuário */}
      {resetUser && (
        <div className="fixed inset-0 z-60 overflow-y-auto bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Redefinir Senha do Usuário
                  </h3>
                  <p className="text-xs text-slate-500">
                    Setor {resetUser.sector}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePassword} className="p-6 space-y-4">
              
              {/* User Card */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Colaborador:</span>
                  <strong className="text-slate-900">{resetUser.name}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">E-mail Corporativo:</span>
                  <span className="text-slate-700 font-mono">{resetUser.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Cargo:</span>
                  <span className="text-slate-700">{resetUser.position}</span>
                </div>
              </div>

              {resetModalError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{resetModalError}</span>
                </div>
              )}

              {/* Quick Helper Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSetDefaultPassword}
                  className="flex-1 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer text-center"
                >
                  Usar Padrão: 123456
                </button>
                <button
                  type="button"
                  onClick={handleGenerateRandomPassword}
                  className="flex-1 py-1.5 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer text-center"
                >
                  Gerar Sugestão
                </button>
              </div>

              {/* New Password Input */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nova Senha de Acesso
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="w-full pl-9 pr-10 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Confirm Password Input */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirmar Nova Senha
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a nova senha para confirmação"
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden font-mono"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Após salvar, o colaborador já poderá acessar a plataforma com a nova senha definida.
              </p>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-semibold rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Salvar Nova Senha</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* Sub-Modal: Editar Projetos Autorizados */}
      {editingProjectsUser && (
        <div className="fixed inset-0 z-60 overflow-y-auto bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 flex items-center justify-center shrink-0">
                  <FolderKanban className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Projetos Autorizados para Compra
                  </h3>
                  <p className="text-xs text-slate-500">
                    Colaborador: {editingProjectsUser.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingProjectsUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProjects} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Selecione os projetos nos quais <strong>{editingProjectsUser.name}</strong> terá autorização para abrir solicitações de compra:
              </p>

              <div className="space-y-2">
                {Array.from(new Set([...activeProjects, ...userProjectsToEdit])).map((proj) => {
                  const isChecked = userProjectsToEdit.includes(proj);
                  const isInactive = !activeProjects.includes(proj);
                  const color = getProjectColor(proj);
                  return (
                    <button
                      key={proj}
                      type="button"
                      onClick={() => {
                        if (isChecked) {
                          setUserProjectsToEdit(prev => prev.filter(p => p !== proj));
                        } else {
                          setUserProjectsToEdit(prev => [...prev, proj]);
                        }
                      }}
                      className={`w-full p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                        isChecked
                          ? `${color.bg} ${color.badge} font-bold`
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          isChecked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'
                        }`}>
                          {isChecked && <Check className="w-3 h-3" />}
                        </div>
                        <span>{proj}</span>
                        {isInactive && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 text-slate-600 font-semibold">
                            Inativo
                          </span>
                        )}
                      </div>
                      <span className={`w-2.5 h-2.5 rounded-full ${color.dot}`} />
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingProjectsUser(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-semibold rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Salvar Projetos</span>
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

    </div>
  );
};
