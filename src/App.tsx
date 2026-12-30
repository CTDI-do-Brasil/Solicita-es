import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  PurchaseRequest,
  SectorType,
  ALL_SECTORS,
  isDedicatedOperationSector,
  ApproverName,
  ALL_APPROVERS,
} from './types';
import { storage } from './storage';
import { api } from './services/api';
import { Navbar, MasterViewMode } from './components/Navbar';
import { LoginScreen } from './components/LoginScreen';
import { SectorView } from './components/SectorView';
import { PurchasingView } from './components/PurchasingView';
import { MasterDeveloperView } from './components/MasterDeveloperView';
import { RequestModal } from './components/RequestModal';
import { SectorUserManagementModal } from './components/SectorUserManagementModal';
import { PurchasingActionModal } from './components/PurchasingActionModal';
import { OrderDetailsModal } from './components/OrderDetailsModal';
import { ApproversView } from './components/ApproversView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DevPasswordConfirmModal, DevPasswordConfirmRequest } from './components/DevPasswordConfirmModal';
import { AppUpdateNotifier } from './components/AppUpdateNotifier';
import { sendDesktopNotification, playNotificationSound, pushSystemNotification } from './components/NotificationCenter';
import { getRequestPurchaseReleaseInfo, getApproverFromUser, getApproverDisplayName, getSectorColor, isUserApprover, isLocalEnvironment } from './utils';
import {
  ShieldAlert,
  ArrowLeft,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  UserCheck,
  ShoppingBag,
  Users,
  Eye,
  Trash2,
} from 'lucide-react';

const DEFAULT_APPROVER_META: Record<
  ApproverName,
  { name: string; sector: SectorType; position: string; email: string }
> = {
  Fernando: {
    name: 'Fernando Silva (Simulado)',
    sector: 'Compras',
    position: '1º Aprovador - Diretor de Suprimentos & Operações',
    email: 'fernando.simulado@nexus.dev',
  },
  Fabio: {
    name: 'Fábio (Simulado)',
    sector: 'Samsung Pinheiros',
    position: '1º Aprovador - Operação Samsung Pinheiros',
    email: 'fabio.simulado@nexus.dev',
  },
  Sergio: {
    name: 'Sérgio (Simulado)',
    sector: 'Samsung Pinheiros',
    position: '2º Aprovador - Operação Samsung Pinheiros',
    email: 'sergio.simulado@nexus.dev',
  },
  Eduardo: {
    name: 'Eduardo Reis (Simulado)',
    sector: 'Financeiro',
    position: '2º Aprovador Geral / 3º Samsung Pinheiros',
    email: 'eduardo.simulado@nexus.dev',
  },
  Luiz: {
    name: 'Luiz Boreli (Simulado)',
    sector: 'Administrativo',
    position: '3º Aprovador Geral / 4º Samsung Pinheiros',
    email: 'luiz.simulado@nexus.dev',
  },
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    return storage.getCurrentUser();
  });

  const [masterViewMode, setMasterViewMode] = useState<MasterViewMode>('console');
  const [activeAppArea, setActiveAppArea] = useState<'setor' | 'compras' | 'aprovadores'>(() => {
    const u = storage.getCurrentUser();
    if (u?.role === 'aprovador') return 'aprovadores';
    if (u?.role === 'compras' || u?.sector === 'Compras') return 'compras';
    return 'setor';
  });

  // Master / DEV simulation states
  const [simulatedSector, setSimulatedSector] = useState<SectorType>('Produção');
  const [simulatedSectorRole, setSimulatedSectorRole] = useState<'gestor' | 'colaborador'>('gestor');
  const [simulatedPurchasingRole, setSimulatedPurchasingRole] = useState<'compras' | 'gestor'>('compras');
  const [simulatedApprover, setSimulatedApprover] = useState<'todos' | ApproverName>('todos');
  const [impersonatedUser, setImpersonatedUser] = useState<User | null>(null);
  const [impersonatedAppArea, setImpersonatedAppArea] = useState<'principal' | 'aprovadores'>('principal');

  const [requestsVersion, setRequestsVersion] = useState(1);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<PurchaseRequest | null>(null);
  const [purchasingEditRequest, setPurchasingEditRequest] = useState<PurchaseRequest | null>(null);
  const [devConfirmRequest, setDevConfirmRequest] = useState<DevPasswordConfirmRequest | null>(null);

  // Synchronize storage events and verify server session
  useEffect(() => {
    document.title = 'Nexus';

    // Valida a sessão HttpOnly no servidor SOMENTE se esta aba já estiver autenticada (ex: F5).
    // Ao abrir uma nova aba ou reabrir o navegador (sessionStorage vazio), exige tela de Login.
    const existingTabUser = storage.getCurrentUser();
    if (existingTabUser) {
      (async () => {
        const me = await api.getMe();
        if (me.ok && me.user) {
          storage.setCurrentUser(me.user);
          setCurrentUser(me.user);
          await storage.syncWithBackend();
        } else if (me.unauthorized) {
          storage.setCurrentUser(null);
          setCurrentUser(null);
          setImpersonatedUser(null);
          setMasterViewMode('console');
        } else if (me.networkError && isLocalEnvironment()) {
          // Modo offline apenas em localhost
          await storage.syncWithBackend();
        }
      })();
    }

    const handleAuthExpired = () => {
      storage.setCurrentUser(null);
      setCurrentUser(null);
      setImpersonatedUser(null);
      setMasterViewMode('console');
    };

    const handleRequestsUpdate = () => {
      setRequestsVersion(v => v + 1);
      // If modal open, refresh selected request
      setSelectedRequest(prev => {
        if (!prev) return null;
        const all = storage.getAllRequests();
        return all.find(r => r.id === prev.id) || null;
      });
    };

    const handleAuthUpdate = () => {
      const u = storage.getCurrentUser();
      setCurrentUser(u);
      if (u) {
        if (u.role === 'aprovador') setActiveAppArea('aprovadores');
        else if (u.role === 'compras' || u.sector === 'Compras') setActiveAppArea('compras');
        else setActiveAppArea('setor');
      }
    };

    const handleUsersUpdate = () => {
      setRequestsVersion(v => v + 1);
    };

    const handleApproverSettingsUpdate = () => {
      setRequestsVersion(v => v + 1);
    };

    const handleProjectsUpdate = () => {
      setRequestsVersion(v => v + 1);
    };

    window.addEventListener('nexus-auth-expired', handleAuthExpired);
    window.addEventListener('storage-requests-updated', handleRequestsUpdate);
    window.addEventListener('storage-users-updated', handleUsersUpdate);
    window.addEventListener('storage-auth-updated', handleAuthUpdate);
    window.addEventListener('storage-approver-settings-updated', handleApproverSettingsUpdate);
    window.addEventListener('storage-projects-updated', handleProjectsUpdate);

    return () => {
      window.removeEventListener('nexus-auth-expired', handleAuthExpired);
      window.removeEventListener('storage-requests-updated', handleRequestsUpdate);
      window.removeEventListener('storage-users-updated', handleUsersUpdate);
      window.removeEventListener('storage-auth-updated', handleAuthUpdate);
      window.removeEventListener('storage-approver-settings-updated', handleApproverSettingsUpdate);
      window.removeEventListener('storage-projects-updated', handleProjectsUpdate);
    };
  }, []);

  // Sincronização periódica em background para receber novas solicitações e disparar alertas no Chrome
  useEffect(() => {
    if (!currentUser) return;

    let isSyncing = false;
    const isPurchasingMember =
      currentUser.role === 'compras' ||
      currentUser.role === 'master' ||
      (currentUser.role === 'gestor' && currentUser.sector === 'Compras');

    const interval = setInterval(async () => {
      if (isSyncing) return;
      isSyncing = true;
      try {
        const prevRequests = storage.getAllRequests();
        const hasChanges = await storage.syncWithBackend();
        if (hasChanges) {
          const newRequests = storage.getAllRequests();
          const prevMap = new Map(prevRequests.map(r => [r.id, r]));
          let shouldPlaySound = false;

          for (const req of newRequests) {
            const prev = prevMap.get(req.id);

            // 1. Nova solicitação detectada
            if (!prev) {
              const isDirectToPurchasing =
                req.managerApprovalStatus === 'aprovado' &&
                req.purchaseStatus === 'recebido_em_compras';

              if (
                currentUser.role === 'master' ||
                (currentUser.role === 'gestor' && currentUser.sector === req.sector)
              ) {
                const title = `⚡ Nova Solicitação: ${req.code}`;
                const body = `${req.requesterName} solicitou ${req.title} (${req.sector}).`;
                sendDesktopNotification(title, { body, tag: `new-req-${req.id}` });
                pushSystemNotification({ title, message: body, type: 'request', requestCode: req.code });
                shouldPlaySound = true;
              } else if (isDirectToPurchasing && isPurchasingMember) {
                const title = `📦 Nova Solicitação em Compras: ${req.code}`;
                const body = `${req.requesterName} (${req.sector}) enviou ${req.title} direto para cotação.`;
                sendDesktopNotification(title, { body, tag: `new-direct-${req.id}` });
                pushSystemNotification({ title, message: body, type: 'purchasing', requestCode: req.code });
                shouldPlaySound = true;
              }
              continue;
            }

            // 2. Aprovado pelo Gestor -> Avisar Compras (incluindo Gestor de Compras) e Master
            if (prev.managerApprovalStatus === 'pendente' && req.managerApprovalStatus === 'aprovado') {
              if (isPurchasingMember) {
                const title = `📦 Solicitação Aprovada pelo Gestor: ${req.code}`;
                const body = `${req.title} foi aprovada e aguarda cotação comercial.`;
                sendDesktopNotification(title, { body, tag: `mgr-appr-${req.id}` });
                pushSystemNotification({ title, message: body, type: 'purchasing', requestCode: req.code });
                shouldPlaySound = true;
              }
            }

            // 2B. Chegou na vez do aprovador executivo logado (Geral ou Samsung Pinheiros)
            const myApproverRole = getApproverFromUser(currentUser);
            if (
              myApproverRole &&
              req.purchaseStatus === 'em_aprovacao' &&
              req.approvals?.currentApprover === myApproverRole &&
              prev.approvals?.currentApprover !== myApproverRole
            ) {
              const myApproverLabel = getApproverDisplayName(
                myApproverRole,
                req.sector === 'Samsung Pinheiros'
              );
              const title = `🛡️ Aprovação Pendente (${myApproverLabel}): ${req.code}`;
              const body = `${req.title} (${req.sector}) aguarda sua aprovação na Área Aprovadores.`;
              sendDesktopNotification(title, {
                body,
                tag: `appr-turn-${req.id}-${myApproverRole}`,
              });
              pushSystemNotification({ title, message: body, type: 'approval', requestCode: req.code });
              shouldPlaySound = true;
            }

            // 3. 100% Aprovado pela Diretoria -> Avisar Solicitante, Compras e Master
            const isNowDone = getRequestPurchaseReleaseInfo(req).isReleased;
            const wasDone = getRequestPurchaseReleaseInfo(prev).isReleased;

            if (!wasDone && isNowDone) {
              if (isPurchasingMember || currentUser.id === req.requesterId) {
                const title = `✅ Pedido 100% Aprovado: ${req.code}`;
                const body = `${req.title} foi aprovado pela Diretoria e liberado para compra!`;
                sendDesktopNotification(title, { body, tag: `full-appr-${req.id}` });
                pushSystemNotification({ title, message: body, type: 'approval', requestCode: req.code });
                shouldPlaySound = true;
              }
            }
          }

          if (shouldPlaySound) {
            playNotificationSound();
          }
        }
      } finally {
        isSyncing = false;
      }
    }, 25000);

    return () => clearInterval(interval);
  }, [currentUser]);

  const allUsers = useMemo(() => {
    return storage.getUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const handleLogin = (user: User) => {
    storage.setCurrentUser(user);
    setCurrentUser(user);
    setMasterViewMode('console');
    setImpersonatedUser(null);
    if (user.role === 'aprovador') {
      setActiveAppArea('aprovadores');
    } else if (user.role === 'compras' || user.sector === 'Compras') {
      setActiveAppArea('compras');
    } else {
      setActiveAppArea('setor');
    }
    storage.syncWithBackend();
  };

  const handleLogout = () => {
    api.logout().catch(() => {});
    storage.setCurrentUser(null);
    setCurrentUser(null);
    setImpersonatedUser(null);
    setMasterViewMode('console');
  };

  const handleSwitchUser = (user: User) => {
    // Quando logado como Master, simular o usuário sem perder a sessão Master!
    if (currentUser?.role === 'master') {
      setSelectedRequest(null);
      setPurchasingEditRequest(null);
      if (user.role === 'master') {
        setImpersonatedUser(null);
        setMasterViewMode('console');
      } else {
        setImpersonatedUser(user);
        setImpersonatedAppArea(user.role === 'aprovador' ? 'aprovadores' : 'principal');
        setMasterViewMode('impersonate');
      }
      return;
    }

    storage.setCurrentUser(user);
    setCurrentUser(user);
    setSelectedRequest(null);
    setPurchasingEditRequest(null);
    if (user.role === 'aprovador') {
      setActiveAppArea('aprovadores');
    } else if (user.role === 'compras' || user.sector === 'Compras') {
      setActiveAppArea('compras');
    } else {
      setActiveAppArea('setor');
    }
  };

  const handleSelectMasterViewMode = (mode: MasterViewMode) => {
    setSelectedRequest(null);
    setPurchasingEditRequest(null);
    if (mode !== 'impersonate') {
      setImpersonatedUser(null);
    }
    setMasterViewMode(mode);
  };

  const handleSimulateSector = (sector: SectorType, role: 'gestor' | 'colaborador' = simulatedSectorRole) => {
    setSelectedRequest(null);
    setPurchasingEditRequest(null);
    setImpersonatedUser(null);
    setSimulatedSector(sector);
    setSimulatedSectorRole(role);
    setMasterViewMode('setor');
  };

  const handleSimulateCompras = (role: 'compras' | 'gestor' = simulatedPurchasingRole) => {
    setSelectedRequest(null);
    setPurchasingEditRequest(null);
    setImpersonatedUser(null);
    setSimulatedPurchasingRole(role);
    setMasterViewMode('compras');
  };

  const handleSimulateApprover = (approver: 'todos' | ApproverName = simulatedApprover) => {
    setSelectedRequest(null);
    setPurchasingEditRequest(null);
    setImpersonatedUser(null);
    setSimulatedApprover(approver);
    setMasterViewMode('aprovadores');
  };

  // Resolve o usuário efetivo que está sendo simulado para manter telas e modais 100% fiéis
  const effectiveUser = useMemo<User | null>(() => {
    if (!currentUser) return null;
    if (currentUser.role !== 'master') return currentUser;

    if (masterViewMode === 'console') {
      return currentUser;
    }

    if (masterViewMode === 'impersonate' && impersonatedUser) {
      const fresh = allUsers.find(u => u.id === impersonatedUser.id);
      return fresh || impersonatedUser;
    }

    const activeProjects = storage.getActiveProjectNames();

    if (masterViewMode === 'setor') {
      const sectorAllowedProjects = isDedicatedOperationSector(simulatedSector)
        ? [simulatedSector]
        : [...activeProjects];
      if (simulatedSectorRole === 'colaborador') {
        return {
          ...currentUser,
          id: `sim-colab-${simulatedSector.toLowerCase()}`,
          name: `${currentUser.name} (Sim. Solicitante)`,
          role: 'colaborador',
          sector: simulatedSector,
          position: `Solicitante Simulado • ${simulatedSector}`,
          allowedProjects: sectorAllowedProjects,
        };
      }
      return {
        ...currentUser,
        role: 'gestor',
        sector: simulatedSector,
        position: `Gestor Simulado • ${simulatedSector}`,
        allowedProjects: sectorAllowedProjects,
      };
    }

    if (masterViewMode === 'compras') {
      return {
        ...currentUser,
        role: simulatedPurchasingRole,
        sector: 'Compras',
        position:
          simulatedPurchasingRole === 'gestor'
            ? 'Gestor de Compras (Simulado)'
            : 'Comprador Corporativo (Simulado)',
        allowedProjects: [...activeProjects],
      };
    }

    if (masterViewMode === 'aprovadores') {
      if (simulatedApprover === 'todos') {
        return currentUser;
      }
      const realApprover = allUsers.find(
        u => u.role === 'aprovador' && getApproverFromUser(u) === simulatedApprover
      );
      if (realApprover) {
        return realApprover;
      }
      const meta = DEFAULT_APPROVER_META[simulatedApprover];
      return {
        id: `sim-aprovador-${simulatedApprover.toLowerCase()}`,
        name: meta.name,
        email: meta.email,
        role: 'aprovador',
        sector: meta.sector,
        position: meta.position,
        allowedProjects: [...activeProjects],
        createdAt: currentUser.createdAt,
      };
    }

    return currentUser;
  }, [
    currentUser,
    masterViewMode,
    impersonatedUser,
    allUsers,
    simulatedSector,
    simulatedSectorRole,
    simulatedPurchasingRole,
    simulatedApprover,
    requestsVersion,
  ]);

  const sectorRegisteredUsers = useMemo(() => {
    return allUsers.filter(u => u.sector === simulatedSector && u.role !== 'master');
  }, [allUsers, simulatedSector]);

  const handleRequestCreated = (newReq: PurchaseRequest) => {
    setShowRequestModal(false);
    setRequestsVersion(v => v + 1);
    setSelectedRequest(newReq);
  };

  const handleUserCreated = () => {
    setRequestsVersion(v => v + 1);
  };

  const handlePurchasingSaved = () => {
    setPurchasingEditRequest(null);
    setRequestsVersion(v => v + 1);
    // update open details modal if it was open
    if (selectedRequest && purchasingEditRequest && selectedRequest.id === purchasingEditRequest.id) {
      const all = storage.getAllRequests();
      const updated = all.find(r => r.id === selectedRequest.id);
      if (updated) setSelectedRequest(updated);
    }
  };

  const totalRequestsCount = useMemo(() => {
    return storage.getAllRequests().length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const sectorRequestsCount = useMemo(() => {
    const all = storage.getAllRequests();
    return all.filter(r => r.sector === simulatedSector).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulatedSector, requestsVersion]);

  const pendingInSimulatedSector = useMemo(() => {
    const all = storage.getAllRequests();
    return all.filter(r => r.sector === simulatedSector && r.managerApprovalStatus === 'pendente');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulatedSector, requestsVersion]);

  const impersonatedPendingSectorCount = useMemo(() => {
    if (!effectiveUser) return 0;
    const isSectorApprover =
      effectiveUser.role === 'gestor' ||
      effectiveUser.role === 'aprovador' ||
      Boolean(effectiveUser.isApprover);
    if (!isSectorApprover) return 0;
    const all = storage.getAllRequests();
    return all.filter(r => r.sector === effectiveUser.sector && r.managerApprovalStatus === 'pendente').length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveUser, requestsVersion]);

  const impersonatedApproverName = useMemo(() => {
    if (!effectiveUser) return null;
    return getApproverFromUser(effectiveUser);
  }, [effectiveUser]);

  const impersonatedPendingApproverCount = useMemo(() => {
    if (!impersonatedApproverName) return 0;
    const all = storage.getAllRequests();
    return all.filter(
      r => r.purchaseStatus === 'em_aprovacao' && r.approvals?.currentApprover === impersonatedApproverName
    ).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [impersonatedApproverName, requestsVersion]);

  const handleClearAllRequests = () => {
    if (totalRequestsCount === 0) return;
    setDevConfirmRequest({
      title: 'Apagar Todas as Solicitações',
      description: `Você está prestes a apagar permanentemente todas as ${totalRequestsCount} solicitação(ões) do sistema e do banco de dados.`,
      itemLabel: `${totalRequestsCount} solicitação(ões) de todos os setores`,
      confirmButtonLabel: 'Apagar Todas',
      onConfirm: async () => {
        await storage.clearAllRequests();
        setSelectedRequest(null);
        setPurchasingEditRequest(null);
        setRequestsVersion(v => v + 1);
      },
    });
  };

  const handleClearSectorRequests = () => {
    if (sectorRequestsCount === 0) return;
    setDevConfirmRequest({
      title: `Apagar Solicitações de ${simulatedSector}`,
      description: `Você está prestes a apagar permanentemente todas as ${sectorRequestsCount} solicitação(ões) do setor de ${simulatedSector}.`,
      itemLabel: `Setor ${simulatedSector} • ${sectorRequestsCount} solicitação(ões)`,
      confirmButtonLabel: 'Apagar Setor',
      onConfirm: async () => {
        await storage.clearRequestsBySector(simulatedSector);
        setSelectedRequest(null);
        setPurchasingEditRequest(null);
        setRequestsVersion(v => v + 1);
      },
    });
  };

  const handleDeleteSingleRequest = (req: PurchaseRequest) => {
    setDevConfirmRequest({
      title: 'Excluir Solicitação',
      description: 'Você está prestes a excluir permanentemente esta solicitação do sistema e do banco de dados.',
      itemLabel: `${req.code} — ${req.title} (${req.sector})`,
      confirmButtonLabel: 'Excluir Solicitação',
      onConfirm: () => {
        storage.deleteRequest(req.id);
        setSelectedRequest(null);
        setPurchasingEditRequest(null);
        setRequestsVersion(v => v + 1);
      },
    });
  };

  const waitingQuoteForDev = useMemo(() => {
    const all = storage.getAllRequests();
    return all.filter(
      r =>
        r.managerApprovalStatus === 'aprovado' &&
        (r.purchaseStatus === 'recebido_em_compras' || r.purchaseStatus === 'em_cotacao')
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestsVersion]);

  const handleGenerateTestRequest = () => {
    storage.createPendingTestRequest(simulatedSector);
    setRequestsVersion(v => v + 1);
  };

  const handleSimulateQuotesToApprovers = () => {
    const buyerLabel = effectiveUser?.name || currentUser?.name || 'Central de Compras (DEV)';
    if (waitingQuoteForDev.length > 0) {
      storage.simulateQuotesAndSendToApprovers(waitingQuoteForDev[0].id, buyerLabel, 'Fernando');
    } else {
      storage.createApproverTestRequest('Fernando');
    }
    setRequestsVersion(v => v + 1);
  };

  const handleGenerateApproverTestRequest = () => {
    const target: ApproverName = simulatedApprover === 'todos' ? 'Fernando' : simulatedApprover;
    storage.createApproverTestRequest(target);
    setRequestsVersion(v => v + 1);
  };

  const handleApproveFirstPending = () => {
    if (pendingInSimulatedSector.length > 0 && currentUser) {
      storage.approveRequestByManager(pendingInSimulatedSector[0].id, {
        ...currentUser,
        sector: simulatedSector,
        role: 'gestor',
      });
      setRequestsVersion(v => v + 1);
    }
  };

  const hasOpenModal =
    showRequestModal ||
    showUserModal ||
    Boolean(selectedRequest) ||
    Boolean(purchasingEditRequest) ||
    Boolean(devConfirmRequest);

  // If user is not logged in, render the login screen
  if (!currentUser || !effectiveUser) {
    return (
      <>
        <LoginScreen onLogin={handleLogin} />
        <AppUpdateNotifier hasOpenModal={false} />
      </>
    );
  }

  const isPurchasingSector = currentUser.role === 'compras' || currentUser.sector === 'Compras';
  const activeModalUser = effectiveUser;

  const canOpenTeamModal =
    activeModalUser.role === 'gestor' ||
    activeModalUser.role === 'master' ||
    activeModalUser.role === 'aprovador' ||
    Boolean(activeModalUser.isApprover);

  const getRoleDisplayLabel = (role: User['role']) => {
    switch (role) {
      case 'gestor':
        return 'Gestor da Área';
      case 'colaborador':
        return 'Solicitante (Colaborador)';
      case 'compras':
        return 'Comprador (Central de Compras)';
      case 'aprovador':
        return 'Aprovador Executivo';
      case 'master':
        return 'Master / DEV';
      default:
        return role;
    }
  };

  return (
    <div className="min-h-screen min-h-screen-safe bg-slate-100 flex flex-col font-sans text-slate-900 antialiased">
      {/* Top Application Navbar */}
      <Navbar
        currentUser={currentUser}
        onLogout={handleLogout}
        onSwitchUser={handleSwitchUser}
        masterViewMode={masterViewMode}
        onSelectMasterViewMode={handleSelectMasterViewMode}
        simulatedSector={simulatedSector}
        onSelectSimulatedSector={(sec) => handleSimulateSector(sec, simulatedSectorRole)}
        simulatedSectorRole={simulatedSectorRole}
        onSelectSimulatedSectorRole={(role) => handleSimulateSector(simulatedSector, role)}
        simulatedPurchasingRole={simulatedPurchasingRole}
        onSelectSimulatedPurchasingRole={(role) => handleSimulateCompras(role)}
        simulatedApprover={simulatedApprover}
        onSelectSimulatedApprover={(ap) => handleSimulateApprover(ap)}
        impersonatedUser={masterViewMode === 'impersonate' ? effectiveUser : null}
        onSimulateSector={handleSimulateSector}
        onSimulateCompras={handleSimulateCompras}
        onSimulateApprover={handleSimulateApprover}
        requestsVersion={requestsVersion}
        activeAppArea={activeAppArea}
        onSelectAppArea={setActiveAppArea}
      />

      {/* Main Content Area */}
      <main className="flex-1 app-container py-4 sm:py-6 lg:py-7">
        {currentUser.role === 'master' ? (
          <div>
            {masterViewMode === 'console' && (
              <MasterDeveloperView
                currentUser={currentUser}
                onImpersonateUser={handleSwitchUser}
                onSimulateSector={handleSimulateSector}
                onSimulateCompras={handleSimulateCompras}
                onSimulateApprover={handleSimulateApprover}
                onOpenManageOrder={(req) => setPurchasingEditRequest(req)}
                onSelectRequest={(req) => setSelectedRequest(req)}
                onOpenNewRequest={() => setShowRequestModal(true)}
                requestsVersion={requestsVersion}
              />
            )}

            {masterViewMode === 'compras' && (
              <div>
                <div className="mb-4 p-4 bg-gradient-to-r from-cyan-950 via-slate-900 to-cyan-900 text-white rounded-2xl shadow-sm border border-cyan-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center font-black text-xs shrink-0">
                      DEV
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                          Modo Master • Simulando Central de Compras
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/30 text-cyan-100 border border-cyan-400/40">
                          {simulatedPurchasingRole === 'gestor' ? 'Perfil: Gestor de Compras' : 'Perfil: Comprador'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        {simulatedPurchasingRole === 'gestor'
                          ? 'Visualização completa da Central de Compras com Dashboard Consolidado de gastos.'
                          : 'Visualização operacional do Comprador (cotações, ordens de compra e acompanhamento sem Dashboard Gerencial).'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center p-1 bg-slate-950/60 rounded-xl border border-cyan-700/60 text-xs">
                      <button
                        type="button"
                        onClick={() => setSimulatedPurchasingRole('compras')}
                        className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                          simulatedPurchasingRole === 'compras'
                            ? 'bg-cyan-500 text-slate-950 shadow-xs'
                            : 'text-cyan-100 hover:bg-white/10'
                        }`}
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Comprador</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimulatedPurchasingRole('gestor')}
                        className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                          simulatedPurchasingRole === 'gestor'
                            ? 'bg-cyan-500 text-slate-950 shadow-xs'
                            : 'text-cyan-100 hover:bg-white/10'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Gestor de Compras</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleSimulateQuotesToApprovers}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      title={
                        waitingQuoteForDev.length > 0
                          ? `Preenche 3 cotações e valores simulados em ${waitingQuoteForDev[0].code} e envia para os Aprovadores Finais`
                          : 'Gera um pedido já cotado com valores simulados e envia para os Aprovadores Finais'
                      }
                    >
                      <Sparkles className="w-4 h-4 text-slate-950" />
                      <span>
                        {waitingQuoteForDev.length > 0
                          ? `Simular Cotações ➔ Aprovadores (${waitingQuoteForDev[0].code})`
                          : '+ Simular Pedido Cotado ➔ Aprovadores'}
                      </span>
                    </button>

                    {totalRequestsCount > 0 && (
                      <button
                        type="button"
                        onClick={handleClearAllRequests}
                        className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                        title="Apagar todas as solicitações no ambiente DEV"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Apagar Solicitações ({totalRequestsCount})</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleSelectMasterViewMode('console')}
                      className="px-3 py-2 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Voltar ao Console Master</span>
                    </button>
                  </div>
                </div>
                <PurchasingView
                  key={`sim-compras-${simulatedPurchasingRole}`}
                  currentUser={effectiveUser}
                  onOpenManageOrder={(req) => setPurchasingEditRequest(req)}
                  onSelectRequest={(req) => setSelectedRequest(req)}
                  requestsVersion={requestsVersion}
                />
              </div>
            )}

            {masterViewMode === 'aprovadores' && (
              <div>
                <div className="mb-4 p-4 bg-gradient-to-r from-purple-950 via-slate-900 to-purple-900 text-white rounded-2xl shadow-sm border border-purple-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/40 text-purple-300 flex items-center justify-center font-black text-xs shrink-0">
                      DEV
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                          Modo Master • Simulando Alçada de Aprovadores
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/30 text-purple-100 border border-purple-400/40">
                          {simulatedApprover === 'todos'
                            ? 'Visão Geral (Master)'
                            : `Simulando: ${effectiveUser.name} (${effectiveUser.sector})`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Alterne entre a Visão Geral Master ou entre na tela de cada diretor (Geral: Fernando ➔ Eduardo ➔ Luiz • Samsung Pinheiros: Fábio ➔ Sérgio ➔ Eduardo Reis ➔ Luiz Boreli).
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex flex-wrap items-center p-1 bg-slate-950/60 rounded-xl border border-purple-700/60 text-xs gap-0.5">
                      <button
                        type="button"
                        onClick={() => setSimulatedApprover('todos')}
                        className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                          simulatedApprover === 'todos'
                            ? 'bg-purple-500 text-white shadow-xs'
                            : 'text-purple-200 hover:bg-white/10'
                        }`}
                      >
                        Visão Geral
                      </button>
                      {ALL_APPROVERS.map((ap) => (
                        <button
                          key={ap}
                          type="button"
                          onClick={() => setSimulatedApprover(ap)}
                          className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                            simulatedApprover === ap
                              ? 'bg-amber-400 text-slate-950 shadow-xs'
                              : 'text-purple-200 hover:bg-white/10'
                          }`}
                        >
                          {getApproverDisplayName(ap, true)}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleGenerateApproverTestRequest}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      title="Gera uma solicitação completa com links de referência, 3 cotações e valores simulados diretamente na fila dos aprovadores finais"
                    >
                      <Sparkles className="w-4 h-4 text-slate-950" />
                      <span>
                        + Gerar Pedido c/ Valores ({simulatedApprover === 'todos' ? '1º Fernando' : getApproverDisplayName(simulatedApprover, true)})
                      </span>
                    </button>

                    {totalRequestsCount > 0 && (
                      <button
                        type="button"
                        onClick={handleClearAllRequests}
                        className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                        title="Apagar todas as solicitações no ambiente DEV"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Apagar Solicitações ({totalRequestsCount})</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleSelectMasterViewMode('console')}
                      className="px-3 py-2 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Voltar ao Console Master</span>
                    </button>
                  </div>
                </div>
                <ApproversView
                  key={`sim-approver-${simulatedApprover}-${effectiveUser.id}`}
                  currentUser={effectiveUser}
                  onSelectRequest={(req) => setSelectedRequest(req)}
                  onOpenNewRequest={() => setShowRequestModal(true)}
                  onOpenManageUsers={() => setShowUserModal(true)}
                  requestsVersion={requestsVersion}
                />
              </div>
            )}

            {masterViewMode === 'setor' && (
              <div>
                <div className="mb-4 p-4 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 text-white rounded-2xl shadow-sm border border-indigo-800/80 space-y-3">
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-black text-xs shadow-xs shrink-0">
                        DEV
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                            Modo Master • Simulando{' '}
                            {simulatedSectorRole === 'gestor' ? 'Gestor' : 'Solicitante (Colaborador)'} de{' '}
                            {simulatedSector}
                          </span>
                          {pendingInSimulatedSector.length > 0 ? (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 animate-pulse">
                              {pendingInSimulatedSector.length}{' '}
                              {pendingInSimulatedSector.length === 1
                                ? 'solicitação aguardando aprovação'
                                : 'solicitações aguardando aprovação'}
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                              0 pendentes no setor
                            </span>
                          )}
                        </div>
                        <h2 className="text-base font-bold text-white mt-0.5">
                          {simulatedSectorRole === 'gestor'
                            ? `Painel do Gestor • Setor ${simulatedSector}`
                            : `Painel do Solicitante (Colaborador) • Setor ${simulatedSector}`}
                        </h2>
                        <p className="text-xs text-slate-300">
                          {simulatedSectorRole === 'gestor'
                            ? `Simulação fiel da tela do gestor de ${simulatedSector}: aprovações gerenciais, equipe e dashboard de custos.`
                            : simulatedSector === 'TI'
                              ? `Simulação fiel do colaborador de TI: sem gestão de equipe/dashboard e solicitações enviadas direto para Compras.`
                              : `Simulação fiel do colaborador de ${simulatedSector}: sem gestão de equipe/dashboard e novas solicitações exigem aprovação do gestor.`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Seletor rápido de Setor no Banner */}
                      <select
                        value={simulatedSector}
                        onChange={(e) => setSimulatedSector(e.target.value as SectorType)}
                        className="bg-slate-800 text-white font-bold border border-indigo-600/70 rounded-xl px-3 py-2 text-xs outline-hidden cursor-pointer"
                        title="Trocar setor simulado"
                      >
                        {ALL_SECTORS.map(s => (
                          <option key={s} value={s} className="bg-slate-900 text-white">
                            Setor: {s}
                          </option>
                        ))}
                      </select>

                      {/* Alternar entre Gestor e Solicitante */}
                      <div className="inline-flex items-center p-1 bg-slate-950/60 rounded-xl border border-indigo-700/60 text-xs">
                        <button
                          type="button"
                          onClick={() => setSimulatedSectorRole('gestor')}
                          className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                            simulatedSectorRole === 'gestor'
                              ? 'bg-indigo-500 text-white shadow-xs'
                              : 'text-indigo-200 hover:bg-white/10'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Gestor</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSimulatedSectorRole('colaborador')}
                          className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                            simulatedSectorRole === 'colaborador'
                              ? 'bg-amber-400 text-slate-950 shadow-xs'
                              : 'text-indigo-200 hover:bg-white/10'
                          }`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Solicitante</span>
                        </button>
                      </div>

                      <button
                        onClick={handleGenerateTestRequest}
                        className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                        title="Gera uma solicitação pendente do gestor com links de referência (sem valores, aguardando Compras cotar)"
                      >
                        <Sparkles className="w-4 h-4 text-slate-950" />
                        <span>+ Gerar Pendente (DEV)</span>
                      </button>

                      {simulatedSectorRole === 'gestor' && pendingInSimulatedSector.length > 0 && (
                        <button
                          onClick={handleApproveFirstPending}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Aprovar a primeira solicitação pendente e enviá-la para Compras"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Aprovar ({pendingInSimulatedSector[0].code})</span>
                        </button>
                      )}

                      {sectorRequestsCount > 0 && (
                        <button
                          type="button"
                          onClick={handleClearSectorRequests}
                          className="px-3 py-2 bg-rose-600/90 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                          title={`Apagar todas as solicitações do setor de ${simulatedSector}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Apagar Setor ({sectorRequestsCount})</span>
                        </button>
                      )}

                      {totalRequestsCount > 0 && totalRequestsCount > sectorRequestsCount && (
                        <button
                          type="button"
                          onClick={handleClearAllRequests}
                          className="px-3 py-2 bg-rose-900/90 hover:bg-rose-700 border border-rose-500/60 text-rose-100 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Apagar todas as solicitações de todos os setores no ambiente DEV"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Apagar Todas ({totalRequestsCount})</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleSelectMasterViewMode('console')}
                        className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Voltar ao Console Master</span>
                      </button>
                    </div>
                  </div>

                  {/* Usuários reais cadastrados neste setor para simulação em 1 clique */}
                  {sectorRegisteredUsers.length > 0 && (
                    <div className="pt-2.5 border-t border-indigo-800/70 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-indigo-200 font-semibold flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-amber-400" />
                        Simular usuário real de {simulatedSector}:
                      </span>
                      {sectorRegisteredUsers.map(u => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleSwitchUser(u)}
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                          title={`Entrar na tela exata de ${u.name} (${u.email}) mantendo sua sessão Master`}
                        >
                          <Eye className="w-3 h-3 text-amber-300" />
                          <span>{u.name}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-950/60 text-amber-300 font-bold uppercase">
                            {u.role === 'gestor' ? 'Gestor' : u.role === 'aprovador' ? 'Aprovador' : 'Solicitante'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <SectorView
                  key={`sim-sector-${simulatedSector}-${simulatedSectorRole}`}
                  currentUser={effectiveUser}
                  isDevMode={currentUser.role === 'master'}
                  onOpenNewRequest={() => setShowRequestModal(true)}
                  onOpenManageUsers={() => setShowUserModal(true)}
                  onSelectRequest={(req) => setSelectedRequest(req)}
                  requestsVersion={requestsVersion}
                />
              </div>
            )}

            {masterViewMode === 'impersonate' && effectiveUser && (
              <div>
                <div className="mb-4 p-4 bg-gradient-to-r from-amber-950 via-slate-900 to-indigo-950 text-white rounded-2xl shadow-sm border border-amber-500/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-black text-xs shrink-0 shadow-xs">
                      SIM
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                          Simulando Usuário Real (Sessão Master Preservada)
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getSectorColor(effectiveUser.sector).badge}`}>
                          Setor: {effectiveUser.sector}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-white border border-white/20">
                          {getRoleDisplayLabel(effectiveUser.role)}
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-white mt-0.5">
                        {effectiveUser.name}{' '}
                        <span className="text-xs font-normal text-slate-300">
                          ({effectiveUser.email} • {effectiveUser.position})
                        </span>
                      </h2>
                      {effectiveUser.role === 'colaborador' && Array.isArray(effectiveUser.allowedProjects) && (
                        <p className="text-[11px] text-amber-200 mt-0.5">
                          Projetos liberados: <strong>{effectiveUser.allowedProjects.join(', ')}</strong>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Alternador de Área do Usuário Real: visível apenas para quem possui permissão de Aprovador (Aprovador ou + Aprovador) */}
                    {isUserApprover(effectiveUser) && (
                      <div className="inline-flex items-center p-1 bg-slate-950/60 rounded-xl border border-white/15 text-xs gap-1">
                        <button
                          type="button"
                          onClick={() => setImpersonatedAppArea('principal')}
                          className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                            impersonatedAppArea === 'principal'
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : impersonatedPendingSectorCount > 0
                                ? 'bg-amber-400/20 text-amber-200 border border-amber-400/50 hover:bg-amber-400/30'
                                : 'text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <span>
                            {effectiveUser.role === 'compras' || effectiveUser.sector === 'Compras'
                              ? 'Central Compras'
                              : `Meu Setor (${effectiveUser.sector})`}
                          </span>
                          {impersonatedPendingSectorCount > 0 && (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none flex items-center gap-1 ${
                                impersonatedAppArea === 'principal'
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-amber-500 text-slate-950 animate-pulse'
                              }`}
                            >
                              {impersonatedPendingSectorCount} pend.
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setImpersonatedAppArea('aprovadores')}
                          className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                            impersonatedAppArea === 'aprovadores'
                              ? 'bg-purple-700 text-white shadow-xs'
                              : impersonatedPendingApproverCount > 0
                                ? 'bg-amber-400/20 text-amber-200 border border-amber-400/50 hover:bg-amber-400/30'
                                : 'text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Área Aprovadores</span>
                          {impersonatedPendingApproverCount > 0 && (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none flex items-center gap-1 ${
                                impersonatedAppArea === 'aprovadores'
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-rose-600 text-white animate-pulse'
                              }`}
                            >
                              {impersonatedPendingApproverCount} pend.
                            </span>
                          )}
                        </button>
                      </div>
                    )}

                    {totalRequestsCount > 0 && (
                      <button
                        type="button"
                        onClick={handleClearAllRequests}
                        className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                        title="Apagar todas as solicitações no ambiente DEV"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Apagar Solicitações ({totalRequestsCount})</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleSelectMasterViewMode('console')}
                      className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Encerrar Simulação (Voltar ao Master)</span>
                    </button>
                  </div>
                </div>

                {isUserApprover(effectiveUser) && impersonatedAppArea === 'aprovadores' ? (
                  <ApproversView
                    key={`imp-approver-${effectiveUser.id}`}
                    currentUser={effectiveUser}
                    onSelectRequest={(req) => setSelectedRequest(req)}
                    onOpenNewRequest={() => setShowRequestModal(true)}
                    onOpenManageUsers={() => setShowUserModal(true)}
                    requestsVersion={requestsVersion}
                  />
                ) : effectiveUser.role === 'compras' || effectiveUser.sector === 'Compras' ? (
                  <PurchasingView
                    key={`imp-compras-${effectiveUser.id}`}
                    currentUser={effectiveUser}
                    onOpenManageOrder={(req) => setPurchasingEditRequest(req)}
                    onSelectRequest={(req) => setSelectedRequest(req)}
                    requestsVersion={requestsVersion}
                  />
                ) : (
                  <SectorView
                    key={`imp-sector-${effectiveUser.id}`}
                    currentUser={effectiveUser}
                    isDevMode={currentUser.role === 'master'}
                    onOpenNewRequest={() => setShowRequestModal(true)}
                    onOpenManageUsers={() => setShowUserModal(true)}
                    onSelectRequest={(req) => setSelectedRequest(req)}
                    requestsVersion={requestsVersion}
                  />
                )}
              </div>
            )}
          </div>
        ) : isUserApprover(currentUser) && activeAppArea === 'aprovadores' ? (
          /* Specialized Approvers Area View (Fernando -> Eduardo -> Luiz) */
          <ApproversView
            currentUser={currentUser}
            onSelectRequest={(req) => setSelectedRequest(req)}
            onOpenNewRequest={() => setShowRequestModal(true)}
            onOpenManageUsers={() => setShowUserModal(true)}
            requestsVersion={requestsVersion}
          />
        ) : isPurchasingSector ? (
          /* Third Screen: Specialized Purchasing Division View (Receives all sectors) */
          <PurchasingView
            currentUser={currentUser}
            onOpenManageOrder={(req) => setPurchasingEditRequest(req)}
            onSelectRequest={(req) => setSelectedRequest(req)}
            requestsVersion={requestsVersion}
          />
        ) : (
          /* Sector View: For the specific areas (Produção, Fiscal, Financeiro, RH, EHS, etc.) */
          <SectorView
            currentUser={currentUser}
            onOpenNewRequest={() => setShowRequestModal(true)}
            onOpenManageUsers={() => setShowUserModal(true)}
            onSelectRequest={(req) => setSelectedRequest(req)}
            requestsVersion={requestsVersion}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-3.5 sm:py-4 text-center text-xs text-slate-500">
        <div className="app-container flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Sistema Integrado de Compras Corporativas e Gestão Setorial</span>
          <span className="text-slate-400">
            Ambiente em Tempo Real • {ALL_SECTORS.length} Setores + Central de Compras Conectados
          </span>
        </div>
      </footer>

      {/* Modal: Create Purchase Request */}
      {showRequestModal && (
        <RequestModal
          currentUser={activeModalUser}
          isDevMode={currentUser.role === 'master'}
          onClose={() => setShowRequestModal(false)}
          onRequestCreated={handleRequestCreated}
        />
      )}

      {/* Modal: Sector Manager Adding Users */}
      {showUserModal && canOpenTeamModal && (
        <ErrorBoundary
          fallbackTitle="Falha ao carregar Gerenciamento de Equipe"
          onReset={() => setShowUserModal(false)}
        >
          <SectorUserManagementModal
            manager={
              activeModalUser.role === 'master'
                ? { ...activeModalUser, sector: simulatedSector, role: 'gestor' }
                : { ...activeModalUser, role: 'gestor' }
            }
            isMaster={currentUser.role === 'master'}
            onClose={() => setShowUserModal(false)}
            onUserCreated={handleUserCreated}
          />
        </ErrorBoundary>
      )}

      {/* Modal: Order Details & Manager Approval */}
      {selectedRequest && (
        <OrderDetailsModal
          request={selectedRequest}
          currentUser={activeModalUser}
          onClose={() => setSelectedRequest(null)}
          onStatusChanged={() => {
            setRequestsVersion(v => v + 1);
            const all = storage.getAllRequests();
            const updated = all.find(r => r.id === selectedRequest.id);
            setSelectedRequest(updated || null);
          }}
          onOpenPurchasingEdit={(req) => {
            setSelectedRequest(null);
            setPurchasingEditRequest(req);
          }}
          onDeleteRequest={currentUser.role === 'master' ? handleDeleteSingleRequest : undefined}
        />
      )}

      {/* Modal: Purchasing Team Setting Purchase Value, PO, Supplier, Dates & Status */}
      {purchasingEditRequest && (
        <PurchasingActionModal
          request={purchasingEditRequest}
          buyer={activeModalUser}
          isDevMode={currentUser.role === 'master'}
          onClose={() => setPurchasingEditRequest(null)}
          onSave={handlePurchasingSaved}
        />
      )}

      {/* Modal: Confirmação com Senha do DEV para Exclusões */}
      <DevPasswordConfirmModal
        currentUser={currentUser}
        request={devConfirmRequest}
        onClose={() => setDevConfirmRequest(null)}
      />

      {/* Detector de novas versões em produção */}
      <AppUpdateNotifier hasOpenModal={hasOpenModal} />
    </div>
  );
}
