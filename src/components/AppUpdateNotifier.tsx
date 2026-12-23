import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { storage } from '../storage';

interface AppUpdateNotifierProps {
  hasOpenModal: boolean;
}

const POLL_INTERVAL_MS = 60_000; // Verifica novas versões a cada 60 segundos
const MODAL_CLOSE_SETTLE_MS = 250; // Evita reload durante transição entre dois modais
const RELOAD_GUARD_STORAGE_KEY = 'nexus_reloaded_build_id';

const CURRENT_BUILD_ID =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';

function hasDomModalOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const candidates = document.querySelectorAll(
    '[role="dialog"], [aria-modal="true"], div.fixed.inset-0.backdrop-blur-xs'
  );
  for (const el of Array.from(candidates)) {
    if (!el.closest('[data-app-update-banner="true"]')) {
      return true;
    }
  }
  return false;
}

async function fetchServerBuildId(): Promise<string | null> {
  const timestamp = Date.now();
  const urls = [`/api/app-version?t=${timestamp}`, `/version.json?t=${timestamp}`];

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      if (!response.ok) continue;

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) continue;

      const data = await response.json();
      if (data && typeof data.buildId === 'string' && data.buildId.trim().length > 0) {
        return data.buildId.trim();
      }
    } catch {
      // Ignora falhas temporárias de rede (ex.: reinício de container durante deploy)
    }
  }

  return null;
}

function getLastReloadedBuildId(): string | null {
  try {
    return window.sessionStorage.getItem(RELOAD_GUARD_STORAGE_KEY);
  } catch {
    return null;
  }
}

function markBuildAsReloaded(buildId: string): void {
  try {
    window.sessionStorage.setItem(RELOAD_GUARD_STORAGE_KEY, buildId);
  } catch {
    // Ignora se sessionStorage estiver indisponível
  }
}

export const AppUpdateNotifier: React.FC<AppUpdateNotifierProps> = ({ hasOpenModal }) => {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [autoReloadOnModalClose, setAutoReloadOnModalClose] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [isReloading, setIsReloading] = useState(false);

  const hasOpenModalRef = useRef(hasOpenModal);
  const latestBuildIdRef = useRef<string | null>(null);
  const detectedBuildIdRef = useRef<string | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const isReloadingRef = useRef(false);

  useEffect(() => {
    hasOpenModalRef.current = hasOpenModal;
  }, [hasOpenModal]);

  const isBusyWithModal = useCallback(() => {
    return hasOpenModalRef.current || hasDomModalOpen();
  }, []);

  const triggerReload = useCallback(async (buildId?: string | null) => {
    if (isReloadingRef.current) return;
    isReloadingRef.current = true;
    setIsReloading(true);
    try {
      // Aguarda qualquer gravação HTTP em andamento concluir antes de recarregar a página
      await storage.waitForPendingMutations(4000);
    } catch {
      // Prossegue com o reload mesmo em caso de erro
    }
    if (buildId) {
      markBuildAsReloaded(buildId);
    }
    window.location.reload();
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (!import.meta.env.PROD || isReloadingRef.current) return;

    const serverBuildId = await fetchServerBuildId();
    if (!serverBuildId || serverBuildId === CURRENT_BUILD_ID) {
      return;
    }

    latestBuildIdRef.current = serverBuildId;

    // Se essa versão específica ainda não foi tratada nesta sessão
    if (detectedBuildIdRef.current !== serverBuildId) {
      detectedBuildIdRef.current = serverBuildId;
      const alreadyTriedAutoReload = getLastReloadedBuildId() === serverBuildId;
      const busyNow = isBusyWithModal();

      // Se detectou enquanto o usuário estava em um modal/formulário, agenda reload automático ao fechar o modal.
      // Se detectou enquanto o usuário estava livre, mostra apenas o banner com botão "Atualizar".
      setAutoReloadOnModalClose(busyNow && !alreadyTriedAutoReload);
      setUpdateAvailable(true);
      setDismissed(false);
    }
  }, [isBusyWithModal]);

  // Polling a cada 60s (somente em produção)
  useEffect(() => {
    if (!import.meta.env.PROD) return;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    };

    const handlePreloadError = () => {
      const targetBuild = latestBuildIdRef.current || 'preload-recovery';
      if (getLastReloadedBuildId() !== targetBuild) {
        triggerReload(targetBuild);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('vite:preloadError', handlePreloadError);
    };
  }, [checkForUpdate, triggerReload]);

  // Quando a atualização chegou com modal aberto, observa o fechamento do modal para recarregar sem contagem
  useEffect(() => {
    if (!updateAvailable || !autoReloadOnModalClose || isReloadingRef.current) {
      return;
    }

    const evaluateModalState = () => {
      if (isBusyWithModal()) {
        if (settleTimerRef.current !== null) {
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = null;
        }
        return;
      }

      if (settleTimerRef.current !== null) return;

      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        if (!isBusyWithModal()) {
          triggerReload(latestBuildIdRef.current);
        }
      }, MODAL_CLOSE_SETTLE_MS);
    };

    evaluateModalState();

    const observer = new MutationObserver(() => {
      evaluateModalState();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, [updateAvailable, autoReloadOnModalClose, hasOpenModal, isBusyWithModal, triggerReload]);

  if (!updateAvailable || dismissed) {
    return null;
  }

  return (
    <div
      data-app-update-banner="true"
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-[90] max-w-md ml-auto animate-in fade-in slide-in-from-bottom-2 duration-200"
    >
      <div className="bg-slate-900 text-white border border-slate-700/80 shadow-2xl rounded-2xl p-3.5 sm:p-4 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0">
          {isReloading ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-bold text-white leading-snug">
            Nova versão disponível
          </p>
          <p className="text-[11px] sm:text-xs text-slate-300 leading-snug mt-0.5">
            {autoReloadOnModalClose
              ? 'A página será atualizada automaticamente assim que você fechar esta janela.'
              : 'Uma atualização do sistema foi publicada. Clique para atualizar.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isReloading}
            onClick={() => triggerReload(latestBuildIdRef.current)}
            className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isReloading ? 'animate-spin' : ''}`} />
            <span>{isReloading ? 'Atualizando...' : 'Atualizar'}</span>
          </button>

          {!autoReloadOnModalClose && !isReloading && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Fechar aviso"
              aria-label="Fechar aviso de atualização"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
