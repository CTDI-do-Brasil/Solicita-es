import React, { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { storage } from '../storage';
import {
  ShieldAlert,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Trash2,
  X
} from 'lucide-react';

export interface DevPasswordConfirmRequest {
  title: string;
  description: string;
  itemLabel?: string;
  confirmButtonLabel?: string;
  onConfirm: () => void | Promise<void>;
}

interface DevPasswordConfirmModalProps {
  currentUser: User;
  request: DevPasswordConfirmRequest | null;
  onClose: () => void;
}

export const DevPasswordConfirmModal: React.FC<DevPasswordConfirmModalProps> = ({
  currentUser,
  request,
  onClose,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (request) {
      setPassword('');
      setShowPassword(false);
      setErrorMsg('');
      setIsProcessing(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
    }
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [request, isProcessing, onClose]);

  if (!request) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const typed = password.trim();
    if (!typed) {
      setErrorMsg('Digite sua senha de login do DEV para confirmar a exclusão.');
      return;
    }

    const allUsers = storage.getUsers();
    const latestUser = allUsers.find(
      u =>
        u &&
        (u.id === currentUser.id ||
          (u.email && currentUser.email && u.email.toLowerCase() === currentUser.email.toLowerCase()))
    );
    const expectedPassword = (latestUser?.password || currentUser.password || '123456').trim();

    if (typed !== expectedPassword) {
      setErrorMsg('Senha incorreta. Informe a mesma senha usada no seu login.');
      return;
    }

    setIsProcessing(true);
    try {
      await request.onConfirm();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao executar a exclusão.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150">
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isProcessing) onClose();
        }}
      />

      <div className="relative bg-white rounded-2xl shadow-2xl border border-rose-200 w-full max-w-md overflow-hidden z-10 my-8">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-rose-700 to-rose-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white leading-tight">
                {request.title}
              </h3>
              <p className="text-[11px] text-rose-100/90 mt-0.5">
                Confirmação de segurança obrigatória (DEV)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="p-1.5 rounded-lg text-rose-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
            title="Cancelar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-2">
            <p className="text-xs text-rose-950 leading-relaxed font-medium">
              {request.description}
            </p>
            {request.itemLabel && (
              <div className="px-2.5 py-1.5 bg-white border border-rose-200 rounded-lg text-xs font-bold text-rose-900 break-words">
                {request.itemLabel}
              </div>
            )}
            <p className="text-[11px] text-rose-700">
              Esta ação é permanente e não pode ser desfeita.
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-100 border border-rose-300 rounded-xl flex items-start gap-2 text-xs text-rose-900 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Senha de Login do DEV ({currentUser.name}) <span className="text-rose-500">*</span>
            </label>
            <div className="relative rounded-lg shadow-2xs">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                ref={inputRef}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Digite sua senha de acesso"
                disabled={isProcessing}
                autoComplete="current-password"
                className="block w-full pl-9 pr-10 py-2.5 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-rose-500 focus:border-rose-500 outline-hidden transition-all placeholder:text-slate-400 disabled:bg-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword(prev => !prev)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                title={showPassword ? 'Ocultar senha' : 'Exibir senha'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isProcessing ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Apagando...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{request.confirmButtonLabel || 'Confirmar Exclusão'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
