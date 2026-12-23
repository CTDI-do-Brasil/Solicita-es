import React, { useState, useMemo } from 'react';
import { PurchaseRequest, RequestItem, User } from '../types';
import { storage } from '../storage';
import { formatDateTime } from '../utils';
import { X, PackageCheck, PackageOpen, CheckCircle2, AlertCircle, Package, Check } from 'lucide-react';

interface DeliveryReceiptModalProps {
  request: PurchaseRequest;
  currentUser: User;
  onClose: () => void;
  onConfirmed: (receiptType: 'parcial' | 'completo') => void;
}

const getItemKey = (item: RequestItem, idx: number): string => item.id || `idx-${idx}`;

export const DeliveryReceiptModal: React.FC<DeliveryReceiptModalProps> = ({
  request,
  currentUser,
  onClose,
  onConfirmed,
}) => {
  const items = request.items || [];
  const allItemKeys = useMemo(() => items.map((it, idx) => getItemKey(it, idx)), [items]);

  const prevReceivedKeys = useMemo(
    () =>
      items
        .map((it, idx) => (it.received ? getItemKey(it, idx) : null))
        .filter((k): k is string => Boolean(k)),
    [items]
  );

  const hasPreviousPartialSelection =
    request.purchaseStatus === 'entrega_parcial' &&
    prevReceivedKeys.length > 0 &&
    prevReceivedKeys.length < items.length;

  const [selectedItemKeys, setSelectedItemKeys] = useState<string[]>(() => {
    if (hasPreviousPartialSelection) {
      return prevReceivedKeys;
    }
    return allItemKeys;
  });

  const [receiptType, setReceiptType] = useState<'parcial' | 'completo'>(() =>
    hasPreviousPartialSelection ? 'parcial' : 'completo'
  );
  const [notes, setNotes] = useState(request.deliveryReceiptNotes || '');
  const [error, setError] = useState('');

  const selectedSet = useMemo(() => new Set(selectedItemKeys), [selectedItemKeys]);
  const allSelected = items.length > 0 && selectedItemKeys.length === items.length;

  const handleToggleItem = (key: string) => {
    setSelectedItemKeys((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((k) => k !== key) : [...prev, key];
      if (items.length > 0) {
        setReceiptType(next.length === items.length ? 'completo' : 'parcial');
      }
      return next;
    });
  };

  const handleToggleAll = () => {
    if (allSelected) {
      setSelectedItemKeys([]);
      setReceiptType('parcial');
    } else {
      setSelectedItemKeys(allItemKeys);
      setReceiptType('completo');
    }
  };

  const handleSelectMode = (mode: 'parcial' | 'completo') => {
    setReceiptType(mode);
    if (mode === 'completo') {
      setSelectedItemKeys(allItemKeys);
    } else if (items.length > 0 && selectedItemKeys.length === items.length) {
      // Ao trocar de Completo para Parcial, restaura os já recebidos ou limpa para o usuário marcar o que chegou
      setSelectedItemKeys(hasPreviousPartialSelection ? prevReceivedKeys : []);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const keysToSave = receiptType === 'completo' ? allItemKeys : selectedItemKeys;
    const ok = storage.registerDeliveryReceipt(request.id, currentUser, receiptType, notes, keysToSave);
    if (!ok) {
      const latest = storage.getRequestById(request.id);
      if (latest && (latest.purchaseStatus === 'entregue' || latest.purchaseStatus === 'cancelado')) {
        setError('Esta solicitação já foi finalizada ou cancelada. Recarregue para ver o status atualizado.');
      } else {
        setError('Somente o solicitante pode registrar o recebimento desta solicitação.');
      }
      return;
    }

    onConfirmed(receiptType);
  };

  return (
    <div
      className="fixed inset-0 z-[60] overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                  {request.code}
                </span>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  Registrar Recebimento de Materiais
                </h2>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">{request.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-5 overflow-y-auto">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Previous partial info if already marked partial */}
          {request.purchaseStatus === 'entrega_parcial' && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <PackageOpen className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Entrega Parcial registrada anteriormente</span>
              </div>
              {request.deliveryReceivedAt && (
                <div className="text-[11px] text-amber-800">
                  Último registro em {formatDateTime(request.deliveryReceivedAt)}
                  {request.deliveryReceivedBy ? ` por ${request.deliveryReceivedBy}` : ''}.
                </div>
              )}
            </div>
          )}

          {/* Ordered items with selection checkboxes */}
          {items.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    Itens da Solicitação ({selectedItemKeys.length}/{items.length} recebidos)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleAll}
                  className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                >
                  {allSelected ? 'Desmarcar todos' : 'Marcar todos'}
                </button>
              </div>

              <p className="text-[11px] text-slate-500">
                Marque os itens que já chegaram. Marcar todos seleciona <strong>Recebido Completo</strong>; marcar apenas parte seleciona <strong>Entrega Parcial</strong>.
              </p>

              <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {items.map((item, idx) => {
                  const key = getItemKey(item, idx);
                  const isChecked = selectedSet.has(key);
                  const wasPreviouslyReceived = Boolean(item.received);
                  return (
                    <li key={key}>
                      <label
                        className={`text-xs flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg border transition-all cursor-pointer select-none ${
                          isChecked
                            ? 'bg-emerald-50/80 border-emerald-300 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleItem(key)}
                            className="sr-only"
                          />
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                              isChecked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-300 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                          <span className="truncate font-medium">
                            {idx + 1}. {item.name}
                          </span>
                          {wasPreviouslyReceived && (
                            <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                              Já recebido
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-slate-600">
                          {item.quantity} {item.unit}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Receipt Type Choice */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
              Como os materiais chegaram?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleSelectMode('completo')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                  receiptType === 'completo'
                    ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-200'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    receiptType === 'completo'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">Recebido Completo</div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    Todos os itens chegaram. Move para o Histórico de Compras.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectMode('parcial')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                  receiptType === 'parcial'
                    ? 'border-amber-500 bg-amber-50/80 ring-2 ring-amber-200'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    receiptType === 'parcial'
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <PackageOpen className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">Entrega Parcial</div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    Chegou apenas parte. Mantém em Compras Realizadas com selo Parcial.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Free-text observation */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Observação {receiptType === 'parcial' ? '(Detalhes opcionais — ex: quantidade parcial)' : '(Opcional)'}
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                receiptType === 'parcial'
                  ? 'Ex: Do item 1 chegaram apenas 2 de 4 unidades; demais itens marcados acima conferidos...'
                  : 'Observação opcional sobre o recebimento (ex: conferido e entregue no setor)...'
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden resize-none bg-white"
            />
          </div>

          {/* Footer actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-xs sm:text-sm font-bold text-white rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
                receiptType === 'completo'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {receiptType === 'completo' ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirmar Recebido Completo</span>
                </>
              ) : (
                <>
                  <PackageOpen className="w-4 h-4" />
                  <span>Confirmar Entrega Parcial</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
