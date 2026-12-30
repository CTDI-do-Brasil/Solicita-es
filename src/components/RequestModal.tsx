import React, { useState, useMemo, useEffect } from 'react';
import { User, PurchaseRequest, RequestItem, ProjectType, SectorType, isDedicatedOperationSector } from '../types';
import { storage, canSendDirectToPurchasing } from '../storage';
import { getProjectColor, getSectorColor, getUserAllowedSectors } from '../utils';
import { 
  X, 
  Send, 
  AlertCircle, 
  FileText, 
  Link as LinkIcon, 
  Plus, 
  Trash2, 
  Package,
  FolderKanban,
  Sparkles,
  Lock,
  Building2
} from 'lucide-react';

interface RequestModalProps {
  currentUser: User;
  initialSector?: SectorType;
  isDevMode?: boolean;
  onClose: () => void;
  onRequestCreated: (newReq: PurchaseRequest) => void;
}

interface FormItem {
  id: string;
  name: string;
  description: string;
  quantity: number | string;
  unit: string;
  linkUrl: string;
}

export const RequestModal: React.FC<RequestModalProps> = ({
  currentUser,
  initialSector,
  isDevMode = false,
  onClose,
  onRequestCreated,
}) => {
  const [activeProjects, setActiveProjects] = useState<ProjectType[]>(() =>
    storage.getActiveProjectNames()
  );

  useEffect(() => {
    const refresh = () => setActiveProjects(storage.getActiveProjectNames());
    window.addEventListener('storage-projects-updated', refresh);
    return () => window.removeEventListener('storage-projects-updated', refresh);
  }, []);

  const allowedSectors = useMemo(() => getUserAllowedSectors(currentUser), [currentUser]);
  const hasMultiSectors = allowedSectors.length > 1;
  const [selectedSector, setSelectedSector] = useState<SectorType>(() => {
    if (initialSector && allowedSectors.includes(initialSector)) return initialSector;
    return currentUser.sector;
  });

  useEffect(() => {
    if (!allowedSectors.includes(selectedSector)) {
      setSelectedSector(allowedSectors[0] || currentUser.sector);
    }
  }, [allowedSectors, selectedSector, currentUser.sector]);

  const isDedicatedOp = isDedicatedOperationSector(selectedSector);

  const availableProjects: ProjectType[] = useMemo(() => {
    if (isDedicatedOp) {
      return [selectedSector];
    }
    if (currentUser.role === 'colaborador') {
      if (Array.isArray(currentUser.allowedProjects) && currentUser.allowedProjects.length > 0) {
        const activeAllowed = currentUser.allowedProjects.filter(p => activeProjects.includes(p));
        if (activeAllowed.length > 0) return activeAllowed;
        return currentUser.allowedProjects;
      }
      return [activeProjects.includes('Manutenção/Engenharia') ? 'Manutenção/Engenharia' : activeProjects[0] || 'Manutenção/Engenharia'];
    }
    return activeProjects;
  }, [currentUser, activeProjects, isDedicatedOp, selectedSector]);

  const [project, setProject] = useState<ProjectType>(() => {
    const startSector = initialSector && allowedSectors.includes(initialSector) ? initialSector : currentUser.sector;
    if (isDedicatedOperationSector(startSector)) {
      return startSector;
    }
    if (currentUser.role === 'colaborador') {
      if (Array.isArray(currentUser.allowedProjects) && currentUser.allowedProjects.length > 0) {
        const initialActive = storage.getActiveProjectNames();
        const activeAllowed = currentUser.allowedProjects.filter(p => initialActive.includes(p));
        return activeAllowed[0] || currentUser.allowedProjects[0];
      }
    }
    const initialActive = storage.getActiveProjectNames();
    return initialActive.includes('Manutenção/Engenharia')
      ? 'Manutenção/Engenharia'
      : initialActive[0] || 'Manutenção/Engenharia';
  });

  useEffect(() => {
    if (availableProjects.length > 0 && !availableProjects.includes(project)) {
      setProject(availableProjects[0]);
    }
  }, [availableProjects, project]);

  const [reason, setReason] = useState('');
  const [priority, setPriority] = useState<'baixa' | 'media' | 'alta' | 'urgente'>('media');
  const [items, setItems] = useState<FormItem[]>([
    {
      id: 'item-1',
      name: '',
      description: '',
      quantity: 1,
      unit: 'unidades',
      linkUrl: '',
    },
  ]);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [simulateCollaborator, setSimulateCollaborator] = useState(false);

  const handleAddItem = () => {
    setItems(prev => [
      {
        id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        name: '',
        description: '',
        quantity: 1,
        unit: 'unidades',
        linkUrl: '',
      },
      ...prev,
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index: number, field: keyof FormItem, value: any) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    if (!reason.trim()) {
      setError('Por favor, descreva o motivo/justificativa da compra.');
      return;
    }

    if (items.length === 0) {
      setError('Adicione pelo menos um item à solicitação.');
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const itemNumber = items.length - i;
      if (!it.name.trim()) {
        setError(`Por favor, informe o nome do Item #${itemNumber}.`);
        return;
      }
      const q = Number(it.quantity);
      if (isNaN(q) || q <= 0) {
        setError(`Informe uma quantidade válida maior que zero para o Item #${itemNumber}.`);
        return;
      }
    }

    const orderedItems = [...items].reverse();
    const processedItems: RequestItem[] = orderedItems.map((it, idx) => {
      let finalLink = it.linkUrl.trim();
      if (finalLink && !/^https?:\/\//i.test(finalLink)) {
        finalLink = 'https://' + finalLink;
      }
      return {
        id: it.id || `item-${idx + 1}`,
        name: it.name.trim(),
        description: it.description.trim(),
        quantity: Number(it.quantity),
        unit: it.unit.trim() || 'unidades',
        linkUrl: finalLink || undefined,
      };
    });

    const primaryTitle = processedItems.length === 1
      ? processedItems[0].name
      : `${processedItems[0].name} (+${processedItems.length - 1} ${processedItems.length - 1 === 1 ? 'outro item' : 'outros itens'})`;

    const primaryDesc = processedItems.length === 1
      ? processedItems[0].description
      : processedItems
          .map((it, i) => {
            const base = `${i + 1}. ${it.name} (${it.quantity} ${it.unit})`;
            return it.description ? `${base}: ${it.description}` : base;
          })
          .join('\n');

    const totalQuantity = processedItems.reduce((acc, it) => acc + it.quantity, 0);
    const primaryUnit = processedItems.length === 1 ? processedItems[0].unit : 'itens';
    const primaryLink = processedItems.find(it => it.linkUrl)?.linkUrl || '';

    setIsSubmitting(true);
    try {
      const actingUser: User = simulateCollaborator
        ? {
            ...currentUser,
            role: 'colaborador',
            isApprover: false,
            name: currentUser.role === 'master' ? `Colaborador de Teste (${selectedSector})` : currentUser.name
          }
        : currentUser;

      const result = await storage.createRequestAsync(
        {
          title: primaryTitle,
          description: primaryDesc,
          reason: reason.trim(),
          linkUrl: primaryLink,
          quantity: totalQuantity,
          unit: primaryUnit,
          priority,
          items: processedItems,
          requesterId: actingUser.id,
          requesterName: actingUser.name,
          sector: selectedSector,
          project: isDedicatedOp ? selectedSector : project,
        },
        actingUser
      );

      if (!result.ok || !result.request) {
        setError(result.error || 'Erro ao salvar solicitação no servidor. Tente novamente.');
        return;
      }

      onRequestCreated(result.request);
    } catch (err) {
      console.error(err);
      setError('Erro ao salvar solicitação. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDirect = canSendDirectToPurchasing(currentUser, selectedSector);
  const directReason = currentUser.role === 'gestor'
    ? `Como gestor responsável do setor de ${selectedSector}`
    : (currentUser.role === 'aprovador' || Boolean(currentUser.isApprover))
      ? 'Como aprovador'
      : 'Como usuário do Departamento de TI';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6">
      <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[92dvh]">
        
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Nova Solicitação de Compra
              </h2>
              <p className="text-xs text-slate-500">
                Setor: <strong className="text-slate-800">{selectedSector}</strong> • Solicitante: {currentUser.name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notice of Approval Workflow */}
        <div className={`px-6 py-2.5 border-b text-xs flex items-start gap-2.5 shrink-0 ${
          isDirect 
            ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900' 
            : 'bg-amber-50/80 border-amber-200 text-amber-900'
        }`}>
          <AlertCircle className={`w-4 h-4 mt-0.5 shrink-0 ${isDirect ? 'text-emerald-600' : 'text-amber-600'}`} />
          <div>
            {isDirect ? (
              <span>
                <strong>Envio Direto:</strong> {directReason}, esta solicitação será encaminhada diretamente à <strong>Central de Compras</strong> para cotação e emissão de pedido, sem necessidade de aprovação do gestor do setor.
              </span>
            ) : (
              <span>
                <strong>Fluxo de Aprovação:</strong> Esta solicitação será enviada primeiro ao <strong>Gestor de {selectedSector}</strong>. Após a aprovação gerencial, ela segue para o <strong>Setor de Compras</strong> cotar e registrar o valor gasto.
              </span>
            )}
          </div>
        </div>

        {/* Scrollable Form Body */}
        <form id="purchase-request-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* DEV Test Option: Simulate Collaborator to Require Manager Approval */}
          {(isDevMode || currentUser.role === 'master') && (currentUser.role === 'master' || currentUser.role === 'gestor') && (
            <div className="p-3.5 bg-amber-50/90 border-2 border-amber-300 rounded-xl flex items-center justify-between gap-3 text-xs text-amber-950">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-bold shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold flex items-center gap-1.5">
                    <span>Modo de Teste DEV: Criar como Colaborador</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 border border-amber-400 font-black">
                      Exige Gestor
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800">
                    Se ativado, esta solicitação ficará como <strong>"Aguardando Aprovação do Gestor"</strong> para você testar a aprovação/reprovação.
                  </p>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={simulateCollaborator}
                  onChange={(e) => setSimulateCollaborator(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>
          )}

          {/* Section: General Info (Setor, Projeto, Justificativa e Prioridade) */}
          <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-4">
            {hasMultiSectors && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Setor Solicitante</span>
                  <span className="text-rose-500">*</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {allowedSectors.map((sec) => {
                    const isSelected = selectedSector === sec;
                    const sColor = getSectorColor(sec);
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setSelectedSector(sec)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                          isSelected
                            ? `${sColor.badge} ring-2 ring-indigo-500/40 shadow-xs`
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{sec}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Escolha qual dos setores que você representa receberá esta solicitação e fará a aprovação gerencial.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Projeto Selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <FolderKanban className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Projeto / Operação Destino</span>
                  <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  {isDedicatedOp ? (
                    <div
                      id="request-item-project"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-slate-100/90 flex items-center justify-between gap-2 select-none"
                    >
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${getProjectColor(selectedSector).badge}`}>
                        {selectedSector}
                      </span>
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </div>
                  ) : (
                    <select
                      id="request-item-project"
                      required
                      value={project}
                      onChange={(e) => setProject(e.target.value as ProjectType)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden bg-white font-bold"
                    >
                      {availableProjects.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {isDedicatedOp ? (
                    <span className="text-sky-800 font-medium">
                      Operação dedicada: vinculada automaticamente a {currentUser.sector}.
                    </span>
                  ) : currentUser.role === 'colaborador' ? (
                    availableProjects.length === 1 ? (
                      <span className="text-indigo-700 font-medium">Vinculado exclusivamente ao projeto {availableProjects[0]}.</span>
                    ) : (
                      <span>Autorizado em {availableProjects.length} projetos pelo gestor.</span>
                    )
                  ) : (
                    <span>Visão de gestor: todos os projetos disponíveis.</span>
                  )}
                </p>
              </div>

              {/* Urgência / Prioridade */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Urgência / Prioridade
                </label>
                <select
                  id="request-item-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden bg-white font-medium"
                >
                  <option value="baixa">Baixa (Planejamento)</option>
                  <option value="media">Média (Padrão)</option>
                  <option value="alta">Alta (Prioritário)</option>
                  <option value="urgente">Urgente (Parada de Linha/Crítico)</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  A prioridade é atribuída a toda a solicitação.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Motivo / Justificativa da Solicitação <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="request-item-reason"
                required
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explique o impacto ou necessidade para o projeto (ex: reposição de estoque, manutenção corretiva, novos postos)..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden resize-none bg-white"
              />
            </div>
          </div>

          {/* Section: Items List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-indigo-600" />
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Itens da Solicitação
                </h3>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {items.length} {items.length === 1 ? 'item' : 'itens'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Item
              </button>
            </div>

            {/* List of items */}
            <div className="space-y-4">
              {items.map((item, index) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-slate-200 bg-white space-y-3.5 shadow-2xs relative group hover:border-slate-300 transition-colors"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center text-[10px] font-bold">
                        {items.length - index}
                      </span>
                      Item #{items.length - index}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(index)}
                        className="text-xs text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-2 py-1 rounded transition-colors flex items-center gap-1 font-semibold cursor-pointer"
                        title="Remover este item da solicitação"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remover</span>
                      </button>
                    )}
                  </div>

                  {/* Nome do Item */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      Nome / Identificação do Item <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={item.name}
                      onChange={(e) => handleItemChange(index, 'name', e.target.value)}
                      placeholder="ex: Switch Gigabit 24 Portas PoE ou Kit de Protetores Auriculares"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden"
                    />
                  </div>

                  {/* Descrição Detalhada */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                      Descrição Detalhada do Item (Opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={item.description}
                      onChange={(e) => handleItemChange(index, 'description', e.target.value)}
                      placeholder="Descreva especificações técnicas, marca recomendada, dimensões, voltagem ou modelo necessário..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden resize-none"
                    />
                  </div>

                  {/* Quantidade, Unidade e Link */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                        Quantidade <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        min={['kg', 'metros', 'litros'].includes((item.unit || '').toLowerCase()) ? '0.01' : '1'}
                        step={['kg', 'metros', 'litros'].includes((item.unit || '').toLowerCase()) ? 'any' : '1'}
                        required
                        value={item.quantity}
                        onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                        Unidade de Medida
                      </label>
                      <select
                        value={item.unit}
                        onChange={(e) => handleItemChange(index, 'unit', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden bg-white"
                      >
                        <option value="unidades">unidades</option>
                        <option value="peças">peças</option>
                        <option value="caixas">caixas</option>
                        <option value="pacotes">pacotes</option>
                        <option value="conjuntos">conjuntos</option>
                        <option value="metros">metros</option>
                        <option value="litros">litros</option>
                        <option value="kg">kg</option>
                        <option value="licenças">licenças</option>
                        <option value="serviço">serviço</option>
                        <option value="resmas">resmas</option>
                        <option value="tambores">tambores</option>
                        <option value="rolos">rolos</option>
                      </select>
                    </div>

                    <div className="sm:col-span-5">
                      <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                        Link de Referência (Opcional)
                      </label>
                      <div className="relative rounded-lg">
                        <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                          <LinkIcon className="w-3.5 h-3.5" />
                        </div>
                        <input
                          type="text"
                          value={item.linkUrl}
                          onChange={(e) => handleItemChange(index, 'linkUrl', e.target.value)}
                          placeholder="https://exemplo.com/item"
                          className="w-full pl-8 pr-2.5 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </form>

        {/* Fixed Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-500 font-medium">
            Total: <strong>{items.length} {items.length === 1 ? 'item informado' : 'itens informados'}</strong>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              id="submit-request-button"
              form="purchase-request-form"
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
              {isSubmitting ? 'Salvando...' : `Salvar Solicitação (${items.length})`}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
