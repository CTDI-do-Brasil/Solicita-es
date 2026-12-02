import React, { useState, useEffect, useMemo } from 'react';
import { User, PurchaseRequest, SectorType } from './types';
import { storage } from './storage';
import { Navbar } from './components/Navbar';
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
import { sendDesktopNotification, playNotificationSound } from './components/NotificationCenter';
import { getRequestPurchaseReleaseInfo } from './utils';
import { ShieldAlert, ArrowLeft, Sparkles, CheckCircle2 } from 'lucide-react';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    return storage.getCurrentUser();
  });

  const [masterViewMode, setMasterViewMode] = useState<'console' | 'compras' | 'setor' | 'aprovadores'>('console');
  const [activeAppArea, setActiveAppArea] = useState<'setor' | 'compras' | 'aprovadores'>('setor');
  const [simulatedSector, setSimulatedSector] = useState<SectorType>('Produção');
  const [requestsVersion, setRequestsVersion] = useState(1);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [showUserModal, setShowUserModal] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<PurchaseRequest | null>(null);
  const [purchasingEditRequest, setPurchasingEditRequest] = useState<PurchaseRequest | null>(null);

  // Synchronize storage events
  useEffect(() => {
    document.title = 'Nexus';
    // Sincronizar com o banco de dados PostgreSQL
    storage.syncWithBackend();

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

    window.addEventListener('storage-requests-updated', handleRequestsUpdate);
    window.addEventListener('storage-users-updated', handleUsersUpdate);
    window.addEventListener('storage-auth-updated', handleAuthUpdate);

    return () => {
      window.removeEventListener('storage-requests-updated', handleRequestsUpdate);
      window.removeEventListener('storage-users-updated', handleUsersUpdate);
      window.removeEventListener('storage-auth-updated', handleAuthUpdate);
    };
  }, []);

  // Sincronização periódica em background para receber novas solicitações e disparar alertas no Chrome
  useEffect(() => {
    if (!currentUser) return;

    const interval = setInterval(async () => {
      const prevRequests = storage.getAllRequests();
      const hasChanges = await storage.syncWithBackend();
      if (hasChanges) {
        const newRequests = storage.getAllRequests();
        const prevMap = new Map(prevRequests.map(r => [r.id, r]));

        for (const req of newRequests) {
          const prev = prevMap.get(req.id);

          // 1. Nova solicitação detectada
          if (!prev) {
            if (currentUser.role === 'master' || (currentUser.role === 'gestor' && currentUser.sector === req.sector)) {
              sendDesktopNotification(`⚡ Nova Solicitação: ${req.code}`, {
                body: `${req.requesterName} solicitou ${req.title} (${req.sector}).`,
                tag: `new-req-${req.id}`,
              });
              playNotificationSound();
            }
            continue;
          }

          // 2. Aprovado pelo Gestor -> Avisar Compras e Master
          if (prev.managerApprovalStatus === 'pendente' && req.managerApprovalStatus === 'aprovado') {
            if (currentUser.role === 'compras' || currentUser.role === 'master') {
              sendDesktopNotification(`📦 Solicitação Aprovada pelo Gestor: ${req.code}`, {
                body: `${req.title} foi aprovada e aguarda cotação comercial.`,
                tag: `mgr-appr-${req.id}`,
              });
              playNotificationSound();
            }
          }

          // 3. 100% Aprovado pela Diretoria -> Avisar Solicitante, Compras e Master
          const isNowDone = getRequestPurchaseReleaseInfo(req).isReleased;
          const wasDone = getRequestPurchaseReleaseInfo(prev).isReleased;

          if (!wasDone && isNowDone) {
            if (currentUser.role === 'compras' || currentUser.role === 'master' || currentUser.id === req.requesterId) {
              sendDesktopNotification(`✅ Pedido 100% Aprovado: ${req.code}`, {
                body: `${req.title} foi aprovado pela Diretoria e liberado para compra!`,
                tag: `full-appr-${req.id}`,
              });
              playNotificationSound();
            }
          }
        }
      }
    }, 25000);

    return () => clearInterval(interval);
  }, [currentUser]);

  const handleLogin = (user: User) => {
    storage.setCurrentUser(user);
    setCurrentUser(user);
    if (user.role === 'aprovador') {
      setActiveAppArea('aprovadores');
    } else if (user.role === 'compras' || user.sector === 'Compras') {
      setActiveAppArea('compras');
    } else {
      setActiveAppArea('setor');
    }
  };

  const handleLogout = () => {
    storage.setCurrentUser(null);
    setCurrentUser(null);
  };

  const handleSwitchUser = (user: User) => {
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

  const pendingInSimulatedSector = useMemo(() => {
    const all = storage.getAllRequests();
    return all.filter(r => r.sector === simulatedSector && r.managerApprovalStatus === 'pendente');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulatedSector, requestsVersion]);

  const handleGenerateTestRequest = () => {
    storage.createPendingTestRequest(simulatedSector);
    setRequestsVersion(v => v + 1);
  };

  const handleApproveFirstPending = () => {
    if (pendingInSimulatedSector.length > 0) {
      storage.approveRequestByManager(pendingInSimulatedSector[0].id, {
        ...currentUser!,
        sector: simulatedSector,
        role: 'gestor'
      });
      setRequestsVersion(v => v + 1);
    }
  };

  // If user is not logged in, render the login screen
  if (!currentUser) {
    return <LoginScreen onLogin={handleLogin} />;
  }

  const isPurchasingSector = currentUser.role === 'compras' || currentUser.sector === 'Compras';

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900 antialiased">
      
      {/* Top Application Navbar */}
      <Navbar
        currentUser={currentUser}
        onLogout={handleLogout}
        onSwitchUser={handleSwitchUser}
        masterViewMode={masterViewMode}
        onSelectMasterViewMode={setMasterViewMode}
        simulatedSector={simulatedSector}
        onSelectSimulatedSector={setSimulatedSector}
        activeAppArea={activeAppArea}
        onSelectAppArea={setActiveAppArea}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1800px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {currentUser.role === 'master' ? (
          <div>
            {masterViewMode === 'console' && (
              <MasterDeveloperView
                currentUser={currentUser}
                onImpersonateUser={handleSwitchUser}
                onOpenManageOrder={(req) => setPurchasingEditRequest(req)}
                onSelectRequest={(req) => setSelectedRequest(req)}
                onOpenNewRequest={() => setShowRequestModal(true)}
                requestsVersion={requestsVersion}
              />
            )}

            {masterViewMode === 'compras' && (
              <div>
                <div className="mb-4 p-3 bg-cyan-900 text-white rounded-xl shadow-xs flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    <span>Modo de Visualização Master: <strong>Central de Compras</strong></span>
                  </div>
                  <button
                    onClick={() => setMasterViewMode('console')}
                    className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Voltar ao Console Master</span>
                  </button>
                </div>
                <PurchasingView
                  currentUser={currentUser}
                  onOpenManageOrder={(req) => setPurchasingEditRequest(req)}
                  onSelectRequest={(req) => setSelectedRequest(req)}
                  requestsVersion={requestsVersion}
                />
              </div>
            )}

            {masterViewMode === 'aprovadores' && (
              <div>
                <div className="mb-4 p-3 bg-purple-950 text-white rounded-xl shadow-xs flex items-center justify-between border border-purple-800">
                  <div className="flex items-center gap-2 text-xs">
                    <ShieldAlert className="w-4 h-4 text-purple-300" />
                    <span>Modo de Visualização Master: <strong>Aprovadores</strong></span>
                  </div>
                  <button
                    onClick={() => setMasterViewMode('console')}
                    className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Voltar ao Console Master</span>
                  </button>
                </div>
                <ApproversView
                  currentUser={currentUser}
                  onSelectRequest={(req) => setSelectedRequest(req)}
                  onOpenNewRequest={() => setShowRequestModal(true)}
                  onOpenManageUsers={() => setShowUserModal(true)}
                  requestsVersion={requestsVersion}
                />
              </div>
            )}

            {masterViewMode === 'setor' && (
              <div>
                <div className="mb-4 p-4 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 text-white rounded-2xl shadow-sm border border-indigo-800/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-black text-xs shadow-xs shrink-0">
                      DEV
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                          Modo Master • Simulando Gestor de {simulatedSector}
                        </span>
                        {pendingInSimulatedSector.length > 0 ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 animate-pulse">
                            {pendingInSimulatedSector.length} {pendingInSimulatedSector.length === 1 ? 'solicitação aguardando aprovação' : 'solicitações aguardando aprovação'}
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                            0 pendentes no setor
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-bold text-white mt-0.5">
                        Painel de Teste: Aprovação Gerencial ({simulatedSector})
                      </h2>
                      <p className="text-xs text-slate-300">
                        Como gestor de {simulatedSector}, avalie e aprove solicitações para liberação e encaminhamento à Central de Compras.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={handleGenerateTestRequest}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      title="Gera instantaneamente uma solicitação pendente para testar a aprovação do gestor"
                    >
                      <Sparkles className="w-4 h-4 text-slate-950" />
                      <span>+ Gerar Solicitação Pendente (Teste DEV)</span>
                    </button>

                    {pendingInSimulatedSector.length > 0 && (
                      <button
                        onClick={handleApproveFirstPending}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                        title="Aprovar a primeira solicitação pendente e enviá-la para Compras"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Aprovar ({pendingInSimulatedSector[0].code})</span>
                      </button>
                    )}

                    <button
                      onClick={() => setMasterViewMode('console')}
                      className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Voltar ao Console Master</span>
                    </button>
                  </div>
                </div>

                <SectorView
                  currentUser={{ ...currentUser, sector: simulatedSector, role: 'gestor' }}
                  onOpenNewRequest={() => setShowRequestModal(true)}
                  onOpenManageUsers={() => setShowUserModal(true)}
                  onSelectRequest={(req) => setSelectedRequest(req)}
                  requestsVersion={requestsVersion}
                />
              </div>
            )}
          </div>
        ) : currentUser.role === 'aprovador' || activeAppArea === 'aprovadores' ? (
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
          /* Sector View: For the 9 specific areas (Produção, Fiscal, Financeiro, RH, EHS, etc.) */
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
      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Sistema Integrado de Compras Corporativas e Gestão Setorial</span>
          <span className="text-slate-400">Ambiente em Tempo Real • 9 Setores Conectados</span>
        </div>
      </footer>

      {/* Modal: Create Purchase Request */}
      {showRequestModal && (
        <RequestModal
          currentUser={currentUser}
          onClose={() => setShowRequestModal(false)}
          onRequestCreated={handleRequestCreated}
        />
      )}

      {/* Modal: Sector Manager Adding Users */}
      {showUserModal && (currentUser.role === 'gestor' || currentUser.role === 'master' || currentUser.role === 'aprovador') && (
        <ErrorBoundary 
          fallbackTitle="Falha ao carregar Gerenciamento de Equipe"
          onReset={() => setShowUserModal(false)}
        >
          <SectorUserManagementModal
            manager={currentUser.role === 'master' ? { ...currentUser, sector: simulatedSector, role: 'gestor' } : { ...currentUser, role: 'gestor' }}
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
          currentUser={currentUser}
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
        />
      )}

      {/* Modal: Purchasing Team Setting Purchase Value, PO, Supplier, Dates & Status */}
      {purchasingEditRequest && (
        <PurchasingActionModal
          request={purchasingEditRequest}
          buyer={currentUser}
          onClose={() => setPurchasingEditRequest(null)}
          onSave={handlePurchasingSaved}
        />
      )}

    </div>
  );
}
