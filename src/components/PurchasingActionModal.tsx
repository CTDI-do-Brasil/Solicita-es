import React, { useState, useEffect } from 'react';
import { User, PurchaseRequest, PurchaseOrderStatus, ProductQuote, RequestItem, PAYMENT_METHODS, InvoiceAttachment, isCspApprovalSector } from '../types';
import { storage } from '../storage';
import { api } from '../services/api';
import { formatCurrency, formatDate, getSectorColor, getRequestPurchaseReleaseInfo, getPurchaseStatusInfo, normalizeExternalUrl, isApprovalChainCompleted, getApprovalChainForRequest, getApproverDisplayName } from '../utils';
import { 
  X, 
  ShoppingBag, 
  Check, 
  ExternalLink, 
  Link as LinkIcon,
  DollarSign, 
  FileCheck2, 
  AlertCircle, 
  Package, 
  CheckCircle2, 
  AlertTriangle, 
  Plus, 
  Trash2, 
  CreditCard, 
  Clock, 
  Award,
  Sparkles,
  Briefcase,
  UserCheck,
  Building2,
  FileText,
  Wallet,
  Truck,
  ArrowRight,
  XCircle
} from 'lucide-react';

interface PurchasingActionModalProps {
  request: PurchaseRequest;
  buyer: User;
  isDevMode?: boolean;
  onClose: () => void;
  onSave: () => void;
}

interface ItemQuotesState {
  itemId: string;
  itemName: string;
  itemQuantity: number;
  itemUnit: string;
  itemLinkUrl?: string;
  quotes: ProductQuote[];
}

const QUICK_PAYMENT_TERMS = ['À vista', '15 dias', '30 dias'];
const QUICK_DELIVERY_TERMS = ['Pronta entrega', '2 a 3 dias úteis', '5 dias úteis', '10 dias úteis', '15 dias corridos'];

const generateQuoteId = () => `quote-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

const formatDecimalBR = (val?: number): string => {
  if (val === undefined || val === null || isNaN(val) || val <= 0) return '';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
};

const parseCurrencyInput = (raw: string): number => {
  const cleaned = raw.replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;

  let normalized = cleaned;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    const dec = parts.pop() || '';
    normalized = `${parts.join('')}.${dec}`;
  } else if (hasDot) {
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      normalized = parts.join('');
    } else if (parts[0] !== '0' && parts[1]?.length === 3) {
      // Padrão pt-BR: ponto seguido de 3 dígitos sem vírgula indica separador de milhar (ex.: 1.500 -> 1500)
      normalized = parts.join('');
    } else {
      normalized = cleaned;
    }
  }

  const parsed = parseFloat(normalized);
  if (isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100) / 100;
};

interface CurrencyInputProps {
  value?: number;
  onChange: (value: number) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

const CurrencyInput: React.FC<CurrencyInputProps> = ({
  value,
  onChange,
  placeholder = '0,00',
  className = '',
  disabled = false,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [inputText, setInputText] = useState(() => formatDecimalBR(value));

  useEffect(() => {
    if (!isFocused) {
      setInputText(formatDecimalBR(value));
    }
  }, [value, isFocused]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    if (disabled) return;
    setIsFocused(true);
    const rawEditable = value && value > 0 ? value.toFixed(2).replace('.', ',') : '';
    setInputText(rawEditable);
    setTimeout(() => e.target.select(), 0);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const next = e.target.value.replace(/[^\d.,]/g, '');
    setInputText(next);
    onChange(parseCurrencyInput(next));
  };

  const handleBlur = () => {
    if (disabled) return;
    setIsFocused(false);
    const numeric = parseCurrencyInput(inputText);
    onChange(numeric);
    setInputText(formatDecimalBR(numeric));
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={inputText}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      disabled={disabled}
      placeholder={placeholder}
      className={className}
    />
  );
};

const DEV_QUOTE_HINTS: Array<{
  match: RegExp;
  unit: number;
  ship: number;
  suppliers: [string, string, string];
}> = [
  { match: /sensor/i, unit: 285, ship: 45, suppliers: ['Automação Industrial Paulista Ltda', 'Elétrica & Sensores Brasil', 'TechControl Distribuidora'] },
  { match: /parafusadeira/i, unit: 640, ship: 60, suppliers: ['Loja do Mecânico Corporativo', 'Ferramentas Sul Industrial', 'PneumaTech Suprimentos'] },
  { match: /mangueira/i, unit: 78.5, ship: 25, suppliers: ['Loja do Mecânico Corporativo', 'Ferramentas Sul Industrial', 'PneumaTech Suprimentos'] },
  { match: /concilia|licen/i, unit: 1450, ship: 0, suppliers: ['FinTech Soluções Corporativas Ltda', 'ERP Cloud Brasil S.A.', 'Controller Soft Sistemas'] },
  { match: /monitor/i, unit: 1290, ship: 55, suppliers: ['KaBuM! Empresas', 'Dell & Periféricos Corporativos', 'Kalunga B2B'] },
  { match: /calculadora|hp 12c/i, unit: 420, ship: 20, suppliers: ['Kalunga B2B', 'KaBuM! Empresas', 'OfficeMax Suprimentos'] },
  { match: /certificado|e-cnpj/i, unit: 315, ship: 0, suppliers: ['Serasa Experian Certificação', 'Certisign Autoridade Certificadora', 'Soluti Certificação Digital'] },
  { match: /token|e-cpf/i, unit: 245, ship: 28, suppliers: ['Certisign Autoridade Certificadora', 'Serasa Experian Certificação', 'Soluti Certificação Digital'] },
  { match: /onboarding|boas-vindas|mochila/i, unit: 138, ship: 75, suppliers: ['Premium Brindes Corporativos', 'BrindeTech Personalizados', 'Kalunga B2B'] },
  { match: /crach|pvc/i, unit: 185, ship: 30, suppliers: ['IDCard Soluções em Acesso', 'Premium Brindes Corporativos', 'Kalunga B2B'] },
  { match: /protetor|abafador/i, unit: 64, ship: 48, suppliers: ['EPI Seguro Industrial Ltda', 'Segurança Total Distribuidora', '3M Parceiro Autorizado'] },
  { match: /óculos|oculos/i, unit: 19.5, ship: 22, suppliers: ['EPI Seguro Industrial Ltda', 'Segurança Total Distribuidora', 'ProtegeMax EPIs'] },
  { match: /mult[ií]metro|fluke/i, unit: 2450, ship: 65, suppliers: ['Instrutemp Instrumentação Ltda', 'Fluke Distribuidora Oficial', 'Loja do Mecânico Corporativo'] },
  { match: /chave|gedore|vde/i, unit: 389, ship: 30, suppliers: ['Loja do Mecânico Corporativo', 'Gedore Industrial Distribuidora', 'Ferramentas Brasil B2B'] },
  { match: /esta[cç][aã]o|solda|smd/i, unit: 1390, ship: 70, suppliers: ['Usinainfo Eletrônica Ltda', 'Farnell NewTech Brasil', 'LabEquip Engenharia'] },
  { match: /microsc[oó]pio/i, unit: 2680, ship: 95, suppliers: ['LabEquip Engenharia', 'Usinainfo Eletrônica Ltda', 'OpticTech Instrumentos'] },
  { match: /patch cord|cabo/i, unit: 24.9, ship: 35, suppliers: ['TecnoSupply Distribuidora Ltda', 'KaBuM! Empresas', 'NetworkPro Infraestrutura'] },
  { match: /switch/i, unit: 2690, ship: 50, suppliers: ['TecnoSupply Distribuidora Ltda', 'NetworkPro Infraestrutura', 'Cisco & Redes Brasil'] },
  { match: /papel|sulfite|chamex/i, unit: 249, ship: 60, suppliers: ['Kalunga B2B', 'Papelaria Central Corporativa', 'OfficeMax Suprimentos'] },
  { match: /toner/i, unit: 395, ship: 25, suppliers: ['Kalunga B2B', 'PrintSupply Distribuidora', 'OfficeMax Suprimentos'] },
  { match: /videoconfer|rally|logitech/i, unit: 18900, ship: 120, suppliers: ['AV Solutions Corporativo Ltda', 'TecnoSupply Distribuidora Ltda', 'Dell & Colaboração B2B'] },
];

const buildSimulatedQuotesForItem = (item: ItemQuotesState, itemIndex: number): ProductQuote[] => {
  const hint = DEV_QUOTE_HINTS.find(h => h.match.test(item.itemName));
  const jitter = 0.96 + Math.random() * 0.08;
  const baseUnit = (hint ? hint.unit : 280 + itemIndex * 115) * jitter;
  const baseShip = hint ? hint.ship : 45;
  const suppliers: [string, string, string] = hint
    ? hint.suppliers
    : ['Suprimentos Industriais Paulista', 'Kalunga B2B', 'Distribuidora Nacional Ltda'];

  const qty = Math.max(1, Number(item.itemQuantity) || 1);
  const now = new Date().toISOString();

  const unit1 = Number(baseUnit.toFixed(2));
  const ship1 = Number(baseShip.toFixed(2));
  const total1 = Number((unit1 * qty + ship1).toFixed(2));

  const unit2 = Number((baseUnit * 1.07).toFixed(2));
  const ship2 = Number((baseShip * 0.75).toFixed(2));
  const total2 = Number((unit2 * qty + ship2).toFixed(2));

  const unit3 = Number((baseUnit * 1.14).toFixed(2));
  const ship3 = 0;
  const total3 = Number((unit3 * qty + ship3).toFixed(2));

  return [
    {
      id: generateQuoteId(),
      itemId: item.itemId,
      supplier: suppliers[0],
      unitPrice: unit1,
      shippingCost: ship1,
      totalPrice: total1,
      paymentMethod: 'Boleto faturado',
      paymentTerms: '30 dias',
      deliveryDeadline: '5 dias úteis',
      notes: 'Melhor custo-benefício negociado (simulação DEV).',
      selected: true,
      createdAt: now,
    },
    {
      id: generateQuoteId(),
      itemId: item.itemId,
      supplier: suppliers[1],
      unitPrice: unit2,
      shippingCost: ship2,
      totalPrice: total2,
      paymentMethod: 'PIX',
      paymentTerms: 'À vista',
      deliveryDeadline: '2 a 3 dias úteis',
      notes: 'Entrega mais rápida com valor intermediário.',
      selected: false,
      createdAt: now,
    },
    {
      id: generateQuoteId(),
      itemId: item.itemId,
      supplier: suppliers[2],
      unitPrice: unit3,
      shippingCost: ship3,
      totalPrice: total3,
      paymentMethod: 'Cartão de crédito',
      paymentTerms: '15 dias',
      deliveryDeadline: '10 dias úteis',
      notes: 'Frete grátis, porém preço unitário superior.',
      selected: false,
      createdAt: now,
    },
  ];
};

export const PurchasingActionModal: React.FC<PurchasingActionModalProps> = ({
  request,
  buyer,
  isDevMode = false,
  onClose,
  onSave,
}) => {
  const showDevSimulator = isDevMode || buyer.role === 'master';
  const [devSimFeedback, setDevSimFeedback] = useState<string>('');
  const releaseInfo = getRequestPurchaseReleaseInfo(request);
  const isApproved =
    releaseInfo.isReleased ||
    isApprovalChainCompleted(request.approvals, request.sector) ||
    request.purchaseStatus === 'pedido_emitido' ||
    request.purchaseStatus === 'compra_realizada' ||
    request.purchaseStatus === 'em_transito' ||
    request.purchaseStatus === 'entrega_parcial' ||
    request.purchaseStatus === 'pedido_em_atraso' ||
    request.purchaseStatus === 'entregue';

  const computeAutoInitialStatus = (): PurchaseOrderStatus => {
    if (isApproved) {
      if (
        request.purchaseStatus === 'compra_realizada' ||
        request.purchaseStatus === 'em_transito' ||
        request.purchaseStatus === 'entrega_parcial' ||
        request.purchaseStatus === 'pedido_em_atraso' ||
        request.purchaseStatus === 'entregue' ||
        request.purchaseStatus === 'cancelado'
      ) {
        return request.purchaseStatus;
      }
      // 100% aprovado pela Diretoria -> Pedido de Compra Emitido automaticamente
      return 'pedido_emitido';
    }
    if (request.purchaseStatus === 'em_aprovacao') return 'em_aprovacao';
    if (request.purchaseStatus === 'cancelado') return 'cancelado';
    // Recebido em Compras / reprovado / cotando -> Em Cotação com Fornecedores automaticamente
    return 'em_cotacao';
  };

  const [status, setStatus] = useState<PurchaseOrderStatus>(computeAutoInitialStatus);
  const [autoStatusNote, setAutoStatusNote] = useState<string>('');

  // Initialize items and quotes
  // IMPORTANTE: Mantém TODAS as cotações concorrentes no estado para preservar auditoria no banco;
  // quando isApproved === true, a filtragem para exibir apenas a vencedora é somente visual no JSX.
  const ensureOneSelectedQuote = (quotes: ProductQuote[]): ProductQuote[] => {
    if (quotes.length === 0) return quotes;
    const hasWinner = quotes.some(q => q.selected);
    if (hasWinner) return quotes;
    const matchIdx = quotes.findIndex(
      q => q.supplier === request.supplier || q.totalPrice === request.totalPrice
    );
    const targetIdx = matchIdx >= 0 ? matchIdx : 0;
    return quotes.map((q, idx) => ({ ...q, selected: idx === targetIdx }));
  };

  const [itemsQuotes, setItemsQuotes] = useState<ItemQuotesState[]>(() => {
    if (request.items && request.items.length > 0) {
      return request.items.map((it, idx) => {
        if (it.quotes && it.quotes.length > 0) {
          const list = ensureOneSelectedQuote(it.quotes.map(q => ({ ...q })));
          return {
            itemId: it.id || `item-${idx}`,
            itemName: it.name,
            itemQuantity: it.quantity,
            itemUnit: it.unit,
            itemLinkUrl: it.linkUrl || (request.items!.length === 1 ? request.linkUrl : undefined),
            quotes: list,
          };
        }
        // If single item in items array and request has top-level quotes
        if (request.items!.length === 1 && request.quotes && request.quotes.length > 0) {
          const list = ensureOneSelectedQuote(request.quotes.map(q => ({ ...q })));
          return {
            itemId: it.id || `item-${idx}`,
            itemName: it.name,
            itemQuantity: it.quantity,
            itemUnit: it.unit,
            itemLinkUrl: it.linkUrl || request.linkUrl || undefined,
            quotes: list,
          };
        }
        // Default initial quote
        const initialQuote: ProductQuote = {
          id: generateQuoteId(),
          itemId: it.id,
          supplier: (request.items!.length === 1 ? request.supplier : '') || '',
          unitPrice: (request.items!.length === 1 ? request.unitPrice : 0) || 0,
          shippingCost: (request.items!.length === 1 ? request.shippingCost : 0) || 0,
          totalPrice: (request.items!.length === 1 ? request.totalPrice : 0) || 0,
          paymentMethod: (request.items!.length === 1 ? request.paymentMethod : '') || '',
          paymentTerms: (request.items!.length === 1 ? request.paymentTerms : '') || '',
          deliveryDeadline: (request.items!.length === 1 ? request.deliveryDeadline : '') || '',
          linkUrl: '',
          notes: '',
          selected: true,
        };
        return {
          itemId: it.id || `item-${idx}`,
          itemName: it.name,
          itemQuantity: it.quantity,
          itemUnit: it.unit,
          itemLinkUrl: it.linkUrl || (request.items!.length === 1 ? request.linkUrl : undefined),
          quotes: [initialQuote],
        };
      });
    }

    // Single item from request top-level fields
    const quotesList: ProductQuote[] = (request.quotes && request.quotes.length > 0)
      ? ensureOneSelectedQuote(request.quotes.map(q => ({ ...q })))
      : [{
          id: generateQuoteId(),
          supplier: request.supplier || '',
          unitPrice: request.unitPrice || 0,
          shippingCost: request.shippingCost || 0,
          totalPrice: request.totalPrice || (request.unitPrice ? (request.unitPrice * request.quantity + (request.shippingCost || 0)) : 0),
          paymentMethod: request.paymentMethod || '',
          paymentTerms: request.paymentTerms || '',
          deliveryDeadline: request.deliveryDeadline || '',
          linkUrl: '',
          notes: '',
          selected: true,
        }];

    return [{
      itemId: 'item-main',
      itemName: request.title,
      itemQuantity: request.quantity,
      itemUnit: request.unit,
      itemLinkUrl: request.linkUrl || undefined,
      quotes: quotesList,
    }];
  });

  const [purchasingNotes, setPurchasingNotes] = useState(request.purchasingNotes || '');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceAttachment[]>(request.invoices || []);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const sectorColor = getSectorColor(request.sector);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    setIsUploading(true);
    try {
      const uploaded = await api.uploadInvoices(request.id, files, buyer.name);
      const nextInvoices = [...invoices, ...uploaded];
      setInvoices(nextInvoices);
      if (uploaded.length > 0 && isApproved && status === 'pedido_emitido') {
        setStatus('compra_realizada');
        storage.updatePurchasingDetails(request.id, buyer, {
          status: 'compra_realizada',
          purchaseDate: request.purchaseDate || new Date().toISOString().split('T')[0],
          invoices: nextInvoices,
        });
        setAutoStatusNote('Status atualizado e salvo automaticamente para "Compra Realizada" ao anexar Nota Fiscal.');
      } else if (uploaded.length > 0) {
        storage.addInvoicesToRequest(request.id, uploaded);
      }
    } catch (err: any) {
      console.error('Erro ao anexar arquivo(s):', err);
      setError(err?.message || 'Erro ao anexar arquivo(s) da nota fiscal.');
    } finally {
      setIsUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleRemoveInvoice = async (invoiceId: string, key?: string) => {
    setInvoices(prev => prev.filter(inv => inv.id !== invoiceId));
    storage.removeInvoiceFromRequest(request.id, invoiceId);
    api.deleteInvoice(request.id, invoiceId, key).catch(() => {});
  };

  // Helper to update a quote field
  const handleQuoteChange = (
    itemIndex: number,
    quoteIndex: number,
    field: keyof ProductQuote,
    value: any
  ) => {
    if (isApproved) return;
    setItemsQuotes(prev => {
      const copy = prev.map((item, iIdx) => {
        if (iIdx !== itemIndex) return item;
        const newQuotes = item.quotes.map((quote, qIdx) => {
          if (qIdx !== quoteIndex) return quote;
          const updated = { ...quote, [field]: value };
          if (field === 'unitPrice' || field === 'shippingCost') {
            const uPrice = field === 'unitPrice' ? (Number(value) || 0) : (Number(quote.unitPrice) || 0);
            const ship = field === 'shippingCost' ? (Number(value) || 0) : (Number(quote.shippingCost) || 0);
            updated.unitPrice = Math.round(uPrice * 100) / 100;
            updated.shippingCost = Math.round(ship * 100) / 100;
            updated.totalPrice = Math.round(((uPrice * item.itemQuantity) + ship) * 100) / 100;
          } else if (field === 'totalPrice') {
            updated.totalPrice = Math.round((Number(value) || 0) * 100) / 100;
          }
          return updated;
        });
        return { ...item, quotes: newQuotes };
      });
      return copy;
    });
  };

  // Helper to select a winning quote for an item
  const handleSelectQuote = (itemIndex: number, quoteIndex: number) => {
    if (isApproved) return;
    setItemsQuotes(prev => {
      return prev.map((item, iIdx) => {
        if (iIdx !== itemIndex) return item;
        const newQuotes = item.quotes.map((q, qIdx) => ({
          ...q,
          selected: qIdx === quoteIndex,
        }));
        return { ...item, quotes: newQuotes };
      });
    });
  };

  // Helper to add another quote for an item
  const handleAddQuote = (itemIndex: number) => {
    if (isApproved) return;
    setItemsQuotes(prev => {
      return prev.map((item, iIdx) => {
        if (iIdx !== itemIndex) return item;
        const newQuote: ProductQuote = {
          id: generateQuoteId(),
          itemId: item.itemId,
          supplier: '',
          unitPrice: 0,
          shippingCost: 0,
          totalPrice: 0,
          paymentMethod: '',
          paymentTerms: '',
          deliveryDeadline: '',
          linkUrl: '',
          notes: '',
          selected: item.quotes.length === 0, // auto-select if first
        };
        return {
          ...item,
          quotes: [...item.quotes, newQuote],
        };
      });
    });
  };

  const handleSimulateAllQuotes = () => {
    setItemsQuotes(prev =>
      prev.map((item, idx) => ({
        ...item,
        quotes: buildSimulatedQuotesForItem(item, idx),
      }))
    );
    setError('');
    setDevSimFeedback(
      `✓ ${itemsQuotes.length} ${itemsQuotes.length === 1 ? 'produto preenchido' : 'produtos preenchidos'} com 3 cotações e valores simulados! Confira os campos e salve quando quiser.`
    );
    setTimeout(() => setDevSimFeedback(''), 5000);
  };

  const handleSimulateItemQuotes = (itemIndex: number) => {
    setItemsQuotes(prev =>
      prev.map((item, idx) =>
        idx === itemIndex
          ? { ...item, quotes: buildSimulatedQuotesForItem(item, idx) }
          : item
      )
    );
    setError('');
    const targetName = itemsQuotes[itemIndex]?.itemName || `Item #${itemIndex + 1}`;
    setDevSimFeedback(`✓ 3 cotações simuladas preenchidas para "${targetName}"!`);
    setTimeout(() => setDevSimFeedback(''), 4000);
  };

  // Helper to remove a quote
  const handleRemoveQuote = (itemIndex: number, quoteIndex: number) => {
    if (isApproved) return;
    setItemsQuotes(prev => {
      return prev.map((item, iIdx) => {
        if (iIdx !== itemIndex) return item;
        if (item.quotes.length <= 1) return item;
        const quoteToRemove = item.quotes[quoteIndex];
        const filtered = item.quotes
          .filter((_, qIdx) => qIdx !== quoteIndex)
          .map((q, idx) =>
            quoteToRemove?.selected && idx === 0 ? { ...q, selected: true } : q
          );
        return { ...item, quotes: filtered };
      });
    });
  };

  // Compute consolidated values from selected quotes (sem duplicar textos iguais)
  const selectedQuotes = itemsQuotes.map(it => it.quotes.find(q => q.selected) || it.quotes[0]);
  const consolidatedTotalPrice =
    Math.round(selectedQuotes.reduce((acc, q) => acc + (q?.totalPrice || 0), 0) * 100) / 100;
  const consolidatedShippingCost =
    Math.round(selectedQuotes.reduce((acc, q) => acc + (q?.shippingCost || 0), 0) * 100) / 100;
  const uniqueJoin = (values: Array<string | undefined>, sep: string) =>
    Array.from(new Set(values.map(v => v?.trim()).filter((v): v is string => Boolean(v)))).join(sep);

  const primarySupplier = uniqueJoin(selectedQuotes.map(q => q?.supplier), ', ');
  const primaryPaymentMethod = uniqueJoin(selectedQuotes.map(q => q?.paymentMethod), ' | ');
  const primaryPaymentTerms = uniqueJoin(selectedQuotes.map(q => q?.paymentTerms), ' | ');
  const primaryDeliveryDeadline = uniqueJoin(selectedQuotes.map(q => q?.deliveryDeadline), ' | ');

  // Valida se todos os itens da solicitação possuem fornecedor e valor válido na cotação vencedora
  const validateAllItemsQuoted = (): string | null => {
    for (let idx = 0; idx < itemsQuotes.length; idx++) {
      const item = itemsQuotes[idx];
      const winner = item.quotes.find(q => q.selected) || item.quotes[0];
      const itemLabel = itemsQuotes.length > 1 ? ` do Item #${idx + 1} (${item.itemName})` : '';
      if (!winner || (winner.totalPrice || 0) <= 0) {
        return `Informe um valor válido maior que zero na cotação vencedora${itemLabel}.`;
      }
      if (!winner.supplier || !winner.supplier.trim()) {
        return `Informe a Razão Social / Fornecedor na cotação vencedora${itemLabel}.`;
      }
    }
    return null;
  };

  // Normaliza os links de cada cotação antes de persistir
  const sanitizeQuotes = (quotes: ProductQuote[]): ProductQuote[] =>
    quotes.map(q => {
      const normalizedLink = normalizeExternalUrl(q.linkUrl);
      return {
        ...q,
        linkUrl: normalizedLink || undefined,
      };
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setError('');

    // Trava de segurança: Solicitação precisa estar liberada para compra após aprovação
    if (
      (status === 'compra_realizada' ||
        status === 'em_transito' ||
        status === 'entrega_parcial' ||
        status === 'pedido_em_atraso' ||
        status === 'entregue') &&
      !releaseInfo.isReleased &&
      buyer.role !== 'master'
    ) {
      setError(`Atenção: Esta solicitação ainda não está liberada para compra (${releaseInfo.badgeLabel}). Obtenha a aprovação necessária antes de avançar para esta etapa.`);
      return;
    }

    // Na Central de Compras todos os itens precisam ter fornecedor e valor definido
    if (status !== 'cancelado') {
      const validationError = validateAllItemsQuoted();
      if (validationError) {
        setError(validationError);
        return;
      }
    }

    if (status === 'cancelado') {
      if (!purchasingNotes.trim()) {
        setError('Para cancelar a solicitação, informe obrigatoriamente o motivo do cancelamento nas observações.');
        return;
      }
    }

    const sanitizedAllQuotes = itemsQuotes.flatMap(it => sanitizeQuotes(it.quotes));

    // Prepare updated items with their respective quotes (preserving item.linkUrl e todas as cotações concorrentes)
    const updatedItems: RequestItem[] | undefined = request.items
      ? request.items.map((it, idx) => ({
          ...it,
          quotes: sanitizeQuotes(itemsQuotes[idx]?.quotes || []),
        }))
      : undefined;

    const firstSelected = selectedQuotes[0];

    setIsSaving(true);
    try {
      const result = await storage.updatePurchasingDetailsAsync(request.id, buyer, {
        status,
        purchaseOrderNumber: request.purchaseOrderNumber,
        supplier: primarySupplier,
        unitPrice: selectedQuotes.length === 1 ? (firstSelected?.unitPrice ?? 0) : undefined,
        totalPrice: consolidatedTotalPrice,
        shippingCost: consolidatedShippingCost,
        paymentMethod: primaryPaymentMethod,
        paymentTerms: primaryPaymentTerms,
        deliveryDeadline: primaryDeliveryDeadline,
        purchaseDate:
          request.purchaseDate ||
          (status === 'compra_realizada' || status === 'em_transito' || status === 'entregue'
            ? new Date().toISOString().split('T')[0]
            : undefined),
        expectedDeliveryDate: request.expectedDeliveryDate || undefined,
        purchasingNotes: purchasingNotes.trim(),
        quotes: sanitizedAllQuotes,
        items: updatedItems,
        invoices,
      });

      if (!result.ok) {
        setError(result.error || 'Erro ao salvar alterações no servidor. Tente novamente.');
        return;
      }

      onSave();
    } catch (err) {
      console.error(err);
      setError('Erro ao atualizar pedido de compra.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendToApprovers = async () => {
    if (isSaving) return;
    setError('');
    const validationError = validateAllItemsQuoted();
    if (validationError) {
      setError(`Para enviar à alçada de aprovadores: ${validationError}`);
      return;
    }

    const sanitizedAllQuotes = itemsQuotes.flatMap(it => sanitizeQuotes(it.quotes));

    const updatedItems: RequestItem[] | undefined = request.items
      ? request.items.map((it, idx) => ({
          ...it,
          quotes: sanitizeQuotes(itemsQuotes[idx]?.quotes || []),
        }))
      : undefined;

    const firstSelected = selectedQuotes[0];

    setIsSaving(true);
    try {
      const result = await storage.updatePurchasingDetailsAsync(request.id, buyer, {
        status: 'em_aprovacao',
        purchaseOrderNumber: request.purchaseOrderNumber,
        supplier: primarySupplier,
        unitPrice: selectedQuotes.length === 1 ? (firstSelected?.unitPrice ?? 0) : undefined,
        totalPrice: consolidatedTotalPrice,
        shippingCost: consolidatedShippingCost,
        paymentMethod: primaryPaymentMethod,
        paymentTerms: primaryPaymentTerms,
        deliveryDeadline: primaryDeliveryDeadline,
        purchaseDate:
          request.purchaseDate ||
          (status === 'compra_realizada' || status === 'em_transito' || status === 'entregue'
            ? new Date().toISOString().split('T')[0]
            : undefined),
        expectedDeliveryDate: request.expectedDeliveryDate || undefined,
        purchasingNotes: purchasingNotes.trim(),
        quotes: sanitizedAllQuotes,
        items: updatedItems,
        invoices,
      });

      if (!result.ok) {
        setError(result.error || 'Erro ao salvar e enviar pedido para aprovação. Tente novamente.');
        return;
      }

      onSave();
    } catch (err) {
      console.error(err);
      setError('Erro ao enviar pedido para aprovação.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6">
      <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[92dvh]">
        
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 bg-cyan-900 text-white shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-cyan-800 flex items-center justify-center text-cyan-200 shadow-inner shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-base font-bold">
                  Central de Compras • Gestão de Cotações & Pedido
                </h2>
                <span className="text-xs px-2 py-0.5 rounded bg-cyan-800 text-cyan-100 font-mono">
                  {request.code}
                </span>
              </div>
              <p className="text-xs text-cyan-200">
                Comprador responsável: <strong>{buyer.name}</strong> • Registro de múltiplos orçamentos por produto
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {showDevSimulator && !isApproved && (
              <button
                type="button"
                onClick={handleSimulateAllQuotes}
                className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
                title="Preenche automaticamente todos os produtos com 3 cotações concorrentes e valores simulados (Modo DEV)"
              >
                <Sparkles className="w-3.5 h-3.5 text-slate-950" />
                <span>Simular Valores & Cotações (DEV)</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-cyan-300 hover:text-white hover:bg-cyan-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <form onSubmit={handleSubmit} className="flex-1 p-4 sm:p-6 space-y-5 sm:space-y-6 overflow-y-auto">
          
          {/* DEV Simulation Feedback */}
          {devSimFeedback && (
            <div className="p-3 bg-emerald-50 border-2 border-emerald-300 text-emerald-900 rounded-xl text-xs font-bold flex items-center justify-between gap-2 animate-in fade-in">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{devSimFeedback}</span>
              </div>
              <button
                type="button"
                onClick={() => setDevSimFeedback('')}
                className="text-emerald-700 hover:text-emerald-950 text-xs font-bold px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Error Callout */}
          {error && (
            <div className="p-3.5 bg-rose-50 border-2 border-rose-300 text-rose-800 rounded-xl text-xs font-semibold flex items-center gap-2.5 animate-in fade-in">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Original Request Summary - Design Executivo de Alta Visibilidade */}
          <div className="bg-white rounded-2xl border-2 border-slate-200 shadow-sm overflow-hidden">
            
            {/* Top Identity Header Bar */}
            <div className="bg-gradient-to-r from-slate-50 via-slate-50/80 to-slate-100/60 px-4 py-3 border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-black px-2.5 py-1 rounded-lg bg-slate-900 text-amber-300 shadow-xs tracking-wider">
                  {request.code}
                </span>

                {/* Badge do Setor */}
                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold text-xs border ${sectorColor.badge}`}>
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Setor: {request.sector}</span>
                </div>
              </div>

              {/* Quantidade Total */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 text-xs font-extrabold shrink-0">
                <Package className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {request.items && request.items.length > 1
                    ? `${request.items.length} itens inclusos`
                    : `Qtd: ${request.quantity} ${request.unit}`}
                </span>
              </div>
            </div>

            {/* Card Content */}
            <div className="p-4 sm:p-5 space-y-4">
              
              {/* Item Title */}
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block mb-0.5">
                  Descrição do Item Solicitado
                </span>
                <h3 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
                  {request.title}
                </h3>
              </div>

              {/* 3-Card Structured Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                
                {/* 1. Projeto / Contrato */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0 shadow-2xs">
                    <Briefcase className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                      Projeto / Contrato
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900 truncate block">
                      {request.project || 'Não informado'}
                    </span>
                  </div>
                </div>

                {/* 2. Solicitante */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0 shadow-2xs">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                      Solicitante
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate block" title={request.requesterName}>
                      {request.requesterName}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      {formatDate(request.createdAt)}
                    </span>
                  </div>
                </div>

                {/* 3. Prioridade */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs ${
                    request.priority === 'urgente' ? 'text-rose-600' :
                    request.priority === 'alta' ? 'text-orange-500' :
                    request.priority === 'baixa' ? 'text-slate-400' : 'text-amber-500'
                  }`}>
                    <AlertCircle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                      Prioridade
                    </span>
                    <span className="text-xs font-bold capitalize text-slate-900 block">
                      {request.priority || 'Média'}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      Setor {request.sector}
                    </span>
                  </div>
                </div>

              </div>

              {/* Justificativa Callout */}
              {request.reason && (
                <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 text-xs text-slate-700 space-y-1">
                  <div className="flex items-center gap-1.5 text-amber-950 font-bold">
                    <FileText className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Justificativa da Compra:</span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed pl-5">
                    {request.reason}
                  </p>
                </div>
              )}

              {/* Reference Link */}
              {request.linkUrl && (!request.items || request.items.length === 0) && (
                <div className="pt-0.5">
                  <a
                    href={request.linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-xs text-indigo-700 font-semibold transition-colors break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Link de referência indicado pelo solicitante</span>
                  </a>
                </div>
              )}

            </div>
          </div>

          {/* STATUS OPERACIONAL AUTOMÁTICO POR ETAPA */}
          {(() => {
            const currentStatusInfo = getPurchaseStatusInfo(status);
            const postApprovalSteps: Array<{
              key: PurchaseOrderStatus;
              label: string;
              shortDesc: string;
            }> = [
              { key: 'pedido_emitido', label: 'Pedido Emitido', shortDesc: 'Liberado p/ compra' },
              { key: 'compra_realizada', label: 'Compra Realizada', shortDesc: 'Comprado • Aguardando entrega' },
              { key: 'entregue', label: 'Recebido Completo', shortDesc: 'Concluído • Vai p/ Histórico' },
            ];
            const currentPostIdx = postApprovalSteps.findIndex(s => s.key === status);
            const nextPostStep =
              isApproved && currentPostIdx >= 0 && currentPostIdx < postApprovalSteps.length - 1
                ? postApprovalSteps[currentPostIdx + 1]
                : isApproved && (status === 'pedido_em_atraso' || status === 'entrega_parcial')
                  ? postApprovalSteps[2]
                  : null;

            return (
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                      Status Operacional do Pedido
                    </span>
                  </div>

                  <span
                    id="buyer-order-status"
                    className={`text-xs font-bold px-3 py-1 rounded-full border ${currentStatusInfo.bgClass} ${currentStatusInfo.colorClass} ${currentStatusInfo.borderClass}`}
                  >
                    {currentStatusInfo.label}
                  </span>
                </div>

                {!isApproved ? (
                  /* ETAPA PRÉ-APROVAÇÃO: Fluxo automático (Recebido -> Em Cotação -> Em Aprovação Diretoria) */
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl border bg-emerald-50/70 border-emerald-200 text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div>
                          <div className="font-bold">1. Recebido em Compras</div>
                          <div className="text-[10px] text-emerald-700">Liberado pelo Gestor</div>
                        </div>
                      </div>

                      <div
                        className={`p-2.5 rounded-xl border flex items-center gap-2 ${
                          status === 'em_aprovacao'
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                            : status === 'em_cotacao'
                              ? 'bg-cyan-50 border-cyan-400 ring-2 ring-cyan-100 text-cyan-950'
                              : 'bg-white border-slate-200 text-slate-500'
                        }`}
                      >
                        {status === 'em_aprovacao' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-cyan-600 shrink-0" />
                        )}
                        <div>
                          <div className="font-bold">2. Em Cotação</div>
                          <div className="text-[10px] opacity-80">
                            {status === 'em_aprovacao' ? 'Cotações registradas' : 'Etapa atual automática'}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`p-2.5 rounded-xl border flex items-center gap-2 ${
                          status === 'em_aprovacao'
                            ? 'bg-purple-50 border-purple-400 ring-2 ring-purple-100 text-purple-950'
                            : 'bg-white border-slate-200 text-slate-400'
                        }`}
                      >
                        <FileCheck2
                          className={`w-4 h-4 shrink-0 ${
                            status === 'em_aprovacao' ? 'text-purple-600' : 'text-slate-400'
                          }`}
                        />
                        <div>
                          <div className="font-bold">3. Aprovação Diretoria</div>
                          <div className="text-[10px] opacity-80">
                            {status === 'em_aprovacao'
                              ? `Na alçada (${getApprovalChainForRequest(request)
                                  .filter(n => !storage.getApproverAbsenceConfig()[n]?.absent)
                                  .map(n => getApproverDisplayName(n, isCspApprovalSector(request.sector)))
                                  .join(' ➔ ')})`
                              : `Ao clicar em "Enviar p/ Aprovadores" (${getApprovalChainForRequest(request)
                                  .map(n => getApproverDisplayName(n, isCspApprovalSector(request.sector)))
                                  .join(' ➔ ')})`}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600">
                      <span>
                        {status === 'cancelado'
                          ? 'Solicitação marcada como Cancelada. Informe o motivo nas observações abaixo e salve.'
                          : status === 'em_aprovacao'
                            ? 'Aguardando os aprovadores ativos na alçada. Ao concluir a aprovação final, o status muda automaticamente para Pedido Emitido.'
                            : 'O status já está preenchido como Em Cotação. Ao enviar para a Diretoria, ele muda automaticamente para Em Aprovação.'}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setStatus(
                            status === 'cancelado'
                              ? request.purchaseStatus === 'em_aprovacao'
                                ? 'em_aprovacao'
                                : 'em_cotacao'
                              : 'cancelado'
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                          status === 'cancelado'
                            ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border-slate-300'
                            : 'bg-white hover:bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{status === 'cancelado' ? 'Desfazer Cancelamento' : 'Cancelar Solicitação'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  /* ETAPA PÓS-APROVAÇÃO: Somente etapas válidas de efetivação e entrega */
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {postApprovalSteps.map((step, idx) => {
                        const isActive = status === step.key;
                        const isPassed = currentPostIdx > idx;
                        return (
                          <button
                            key={step.key}
                            type="button"
                            onClick={() => {
                              setStatus(step.key);
                              setAutoStatusNote('');
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              isActive
                                ? 'bg-cyan-700 border-cyan-700 text-white shadow-xs ring-2 ring-cyan-200'
                                : isPassed
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100/70'
                                  : 'bg-white border-slate-200 text-slate-700 hover:border-cyan-400 hover:bg-cyan-50/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-xs font-bold">
                              <span>
                                {idx + 1}. {step.label}
                              </span>
                              {(isActive || isPassed) && (
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isActive ? 'text-cyan-200' : 'text-emerald-600'
                                  }`}
                                />
                              )}
                            </div>
                            <div
                              className={`text-[10px] mt-0.5 ${
                                isActive ? 'text-cyan-100' : isPassed ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {step.shortDesc}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {nextPostStep && (
                          <button
                            type="button"
                            onClick={() => {
                              setStatus(nextPostStep.key);
                              setAutoStatusNote('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                          >
                            <span>Avançar para: {nextPostStep.label}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setStatus(status === 'pedido_em_atraso' ? 'compra_realizada' : 'pedido_em_atraso');
                            setAutoStatusNote('');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                            status === 'pedido_em_atraso'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white hover:bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>{status === 'pedido_em_atraso' ? 'Em Atraso (Ativo)' : 'Marcar Atraso'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setStatus(status === 'cancelado' ? 'pedido_emitido' : 'cancelado');
                            setAutoStatusNote('');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                            status === 'cancelado'
                              ? 'bg-slate-700 text-white border-slate-700'
                              : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{status === 'cancelado' ? 'Desfazer Cancelamento' : 'Cancelar'}</span>
                        </button>
                      </div>
                    </div>

                    {autoStatusNote && (
                      <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{autoStatusNote}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* SECTION: PRODUTOS E MÚLTIPLOS ORÇAMENTOS POR PRODUTO */}
          <div className="space-y-6">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Package className="w-4 h-4 text-cyan-700" />
                {isApproved
                  ? 'Orçamento Aprovado da Solicitação'
                  : `Cotações por Produto (${itemsQuotes.length} ${itemsQuotes.length === 1 ? 'produto' : 'produtos'})`}
              </h3>
              {isApproved ? (
                <span className="text-xs text-emerald-900 font-bold bg-emerald-100 px-3 py-1 rounded-full border border-emerald-300 flex items-center gap-1.5 shadow-2xs">
                  <Award className="w-3.5 h-3.5 text-emerald-700" />
                  Orçamento Oficial Homologado
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {showDevSimulator && (
                    <button
                      type="button"
                      onClick={handleSimulateAllQuotes}
                      className="px-3 py-1 text-xs font-extrabold text-slate-950 bg-amber-400 hover:bg-amber-300 border border-amber-500 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                      title="Preencher todos os produtos abaixo com 3 cotações simuladas"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Simular Todos os Valores (DEV)</span>
                    </button>
                  )}
                  <span className="text-xs text-cyan-800 font-semibold bg-cyan-50 px-2 py-0.5 rounded-full border border-cyan-200 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-cyan-600" />
                    Permite múltiplos orçamentos concorrentes
                  </span>
                </div>
              )}
            </div>

            {isApproved && (
              <div className="p-3.5 bg-emerald-50 rounded-xl border border-emerald-300 flex items-center gap-3 text-xs text-emerald-950">
                <div className="w-8 h-8 rounded-lg bg-emerald-200 text-emerald-900 flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-bold block">Solicitação Aprovada</span>
                  <p className="text-emerald-800 leading-relaxed text-[11px]">
                    Exibindo exclusivamente o orçamento aprovado para emissão e efetivação da compra pelo comprador.
                  </p>
                </div>
              </div>
            )}

            {itemsQuotes.map((item, itemIdx) => {
              // Find best price among quotes for this item
              const validPrices = item.quotes.map(q => q.totalPrice).filter(p => p > 0);
              const minPrice = validPrices.length > 0 ? Math.min(...validPrices) : null;

              return (
                <div 
                  key={item.itemId || itemIdx} 
                  className="bg-slate-50/80 rounded-2xl border-2 border-slate-200 p-4 space-y-4"
                >
                  {/* Product Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-cyan-800 text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {itemIdx + 1}
                      </span>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          {item.itemName}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <span className="text-xs text-slate-500">
                            Quantidade a cotar: <strong className="text-slate-800">{item.itemQuantity} {item.itemUnit}</strong>
                          </span>
                          {item.itemLinkUrl && (
                            <a
                              href={normalizeExternalUrl(item.itemLinkUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[11px] font-semibold text-indigo-700 transition-colors"
                              title={item.itemLinkUrl}
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span>Link de referência do solicitante</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-slate-700">
                        {isApproved ? '1 orçamento aprovado' : `${item.quotes.length} ${item.quotes.length === 1 ? 'orçamento' : 'orçamentos cadastrados'}`}
                      </span>
                      {!isApproved && (
                        <>
                          {showDevSimulator && (
                            <button
                              type="button"
                              onClick={() => handleSimulateItemQuotes(itemIdx)}
                              className="flex items-center gap-1 px-2.5 py-1 text-xs font-extrabold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors cursor-pointer"
                              title="Simular 3 cotações com valores realistas para este item (Modo DEV)"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                              <span>Simular (DEV)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAddQuote(itemIdx)}
                            className="flex items-center gap-1 px-3 py-1 text-xs font-bold text-cyan-800 bg-cyan-100 hover:bg-cyan-200 border border-cyan-300 rounded-lg transition-colors cursor-pointer"
                            title="Incluir mais um orçamento para este produto"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar Orçamento</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Multiple Quotes List for this product */}
                  <div className="space-y-4">
                    {isApproved && item.quotes.length > 1 && (
                      <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>
                          Orçamento homologado pela Diretoria (campos financeiros travados). Outras{' '}
                          <strong>{item.quotes.length - 1}</strong> cotação(ões) concorrente(s) permanecem preservadas no histórico para auditoria.
                        </span>
                      </div>
                    )}
                    {item.quotes.map((quote, quoteIdx) => {
                      const isWinning = quote.selected;
                      // Em pedidos já aprovados, oculta visualmente as concorrentes sem removê-las do estado/banco
                      if (isApproved && !isWinning) {
                        return null;
                      }
                      const isBestPrice = minPrice !== null && quote.totalPrice > 0 && quote.totalPrice === minPrice && item.quotes.length > 1;

                      return (
                        <div 
                          key={quote.id || quoteIdx}
                          className={`rounded-xl p-4 transition-all border-2 ${
                            isWinning
                              ? 'bg-emerald-50/50 border-emerald-400 shadow-xs'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {/* Quote Header / Winner Selection */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                {isApproved ? 'Orçamento Aprovado' : `Orçamento #${quoteIdx + 1}`}
                              </span>

                              {isApproved ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                                  <Award className="w-3.5 h-3.5 text-emerald-600" />
                                  Aprovado & Homologado pela Diretoria
                                </span>
                              ) : isWinning ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                  <Award className="w-3.5 h-3.5 text-emerald-600" />
                                  Orçamento Vencedor / Escolhido
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleSelectQuote(itemIdx, quoteIdx)}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-300 transition-colors cursor-pointer"
                                >
                                  <Check className="w-3 h-3 text-slate-400" />
                                  <span>Definir como Vencedor</span>
                                </button>
                              )}

                              {!isApproved && isBestPrice && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                  Menor Preço
                                </span>
                              )}
                            </div>

                            {!isApproved && item.quotes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveQuote(itemIdx, quoteIdx)}
                                className="text-slate-400 hover:text-rose-600 p-1 rounded-md hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Excluir este orçamento"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {/* Inputs: Supplier, Prices, Payment Terms, Delivery Deadline */}
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                              
                              {/* Fornecedor */}
                              <div className="sm:col-span-6">
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Fornecedor / Razão Social <span className="text-rose-500">*</span>
                                </label>
                                <input
                                  type="text"
                                  value={quote.supplier}
                                  disabled={isApproved}
                                  onChange={(e) => handleQuoteChange(itemIdx, quoteIdx, 'supplier', e.target.value)}
                                  placeholder="ex: Kalunga, Dell Computadores, SKF..."
                                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-hidden font-medium disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                              </div>

                              {/* Preço Unitário */}
                              <div className="sm:col-span-2">
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Unitário (R$)
                                </label>
                                <CurrencyInput
                                  value={quote.unitPrice}
                                  disabled={isApproved}
                                  onChange={(val) => handleQuoteChange(itemIdx, quoteIdx, 'unitPrice', val)}
                                  placeholder="0,00"
                                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-cyan-500 outline-hidden disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                              </div>

                              {/* Frete */}
                              <div className="sm:col-span-2">
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Frete (R$)
                                </label>
                                <CurrencyInput
                                  value={quote.shippingCost}
                                  disabled={isApproved}
                                  onChange={(val) => handleQuoteChange(itemIdx, quoteIdx, 'shippingCost', val)}
                                  placeholder="0,00"
                                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-cyan-500 outline-hidden disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                              </div>

                              {/* Total do Orçamento */}
                              <div className="sm:col-span-2">
                                <label className="block text-xs font-bold text-cyan-950 mb-1">
                                  Total (R$)
                                </label>
                                <CurrencyInput
                                  value={quote.totalPrice}
                                  disabled={isApproved}
                                  onChange={(val) => handleQuoteChange(itemIdx, quoteIdx, 'totalPrice', val)}
                                  placeholder="0,00"
                                  className="w-full px-2.5 py-2 text-xs bg-white border-2 border-cyan-600 rounded-lg font-bold text-cyan-900 focus:ring-2 focus:ring-cyan-500 outline-hidden disabled:bg-slate-100 disabled:border-slate-300 disabled:text-slate-700 disabled:cursor-not-allowed"
                                />
                              </div>
                            </div>

                            {/* FORMA DE PAGAMENTO, PRAZO DE PAGAMENTO & PRAZO DE ENTREGA */}
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-1">
                              
                              {/* Campo de Forma de Pagamento */}
                              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                                <label className="block text-xs font-bold text-slate-800 flex items-center justify-between">
                                  <span className="flex items-center gap-1.5">
                                    <Wallet className="w-3.5 h-3.5 text-cyan-700" />
                                    Forma de Pagamento
                                  </span>
                                  {quote.paymentMethod && (
                                    <span className="text-[10px] text-cyan-700 font-semibold px-1.5 py-0.2 bg-cyan-100 rounded">
                                      Selecionado
                                    </span>
                                  )}
                                </label>
                                <input
                                  type="text"
                                  value={quote.paymentMethod || ''}
                                  disabled={isApproved}
                                  onChange={(e) => handleQuoteChange(itemIdx, quoteIdx, 'paymentMethod', e.target.value)}
                                  placeholder="Selecione ou digite a forma..."
                                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:ring-2 focus:ring-cyan-500 outline-hidden font-medium disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                                {!isApproved && (
                                <div className="space-y-1">
                                  <span className="text-[10px] text-slate-400 font-medium block">Opções rápidas:</span>
                                  <div className="flex flex-wrap gap-1">
                                    {PAYMENT_METHODS.map(method => {
                                      const isSelected = quote.paymentMethod === method;
                                      return (
                                        <button
                                          key={method}
                                          type="button"
                                          onClick={() => {
                                            handleQuoteChange(itemIdx, quoteIdx, 'paymentMethod', method);
                                            // Se o prazo estiver vazio, preenche uma sugestão padrão inteligente
                                            if (!quote.paymentTerms) {
                                              if (method === 'Boleto faturado') {
                                                handleQuoteChange(itemIdx, quoteIdx, 'paymentTerms', '30 dias');
                                              } else if (method === 'Boleto à vista' || method === 'PIX' || method === 'Cartão de crédito' || method === 'Saldo Mercado Pago') {
                                                handleQuoteChange(itemIdx, quoteIdx, 'paymentTerms', 'À vista');
                                              }
                                            }
                                          }}
                                          className={`text-[10px] px-2.5 py-1 rounded-md font-semibold border text-center transition-all cursor-pointer ${
                                            isSelected
                                              ? 'bg-cyan-700 text-white border-cyan-800 shadow-2xs font-bold'
                                              : 'bg-white hover:bg-cyan-50 text-cyan-900 border-slate-200 hover:border-cyan-300'
                                          }`}
                                        >
                                          {method}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                                )}
                              </div>

                              {/* Campo de Prazo de Pagamento */}
                              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                                <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                  <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                                  Prazo de Pagamento
                                </label>
                                <input
                                  type="text"
                                  value={quote.paymentTerms || ''}
                                  disabled={isApproved}
                                  onChange={(e) => handleQuoteChange(itemIdx, quoteIdx, 'paymentTerms', e.target.value)}
                                  placeholder="ex: À vista, 15 dias, 30 dias..."
                                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:ring-2 focus:ring-cyan-500 outline-hidden disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                                {!isApproved && (
                                <div className="space-y-1">
                                  <span className="text-[10px] text-slate-400 font-medium block">Sugestões de prazo:</span>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {QUICK_PAYMENT_TERMS.map(term => (
                                      <button
                                        key={term}
                                        type="button"
                                        onClick={() => handleQuoteChange(itemIdx, quoteIdx, 'paymentTerms', term)}
                                        className="text-[10px] px-1.5 py-0.5 rounded bg-white hover:bg-indigo-50 text-indigo-700 border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer"
                                      >
                                        {term}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                )}
                              </div>

                              {/* Campo de Prazo de Entrega */}
                              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                                <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                                  Prazo de Entrega
                                </label>
                                <input
                                  type="text"
                                  value={quote.deliveryDeadline || ''}
                                  disabled={isApproved}
                                  onChange={(e) => handleQuoteChange(itemIdx, quoteIdx, 'deliveryDeadline', e.target.value)}
                                  placeholder="ex: 5 dias úteis, 15 dias corridos, Pronta entrega..."
                                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:ring-2 focus:ring-cyan-500 outline-hidden disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                                {!isApproved && (
                                <div className="space-y-1">
                                  <span className="text-[10px] text-slate-400 font-medium block">Sugestões de entrega:</span>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {QUICK_DELIVERY_TERMS.map(term => (
                                      <button
                                        key={term}
                                        type="button"
                                        onClick={() => handleQuoteChange(itemIdx, quoteIdx, 'deliveryDeadline', term)}
                                        className="text-[10px] px-1.5 py-0.5 rounded bg-white hover:bg-amber-50 text-amber-800 border border-slate-200 hover:border-amber-300 transition-colors cursor-pointer"
                                      >
                                        {term}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                )}
                              </div>

                            </div>

                            {/* Link do Orçamento / Produto (Opcional) */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                  <LinkIcon className="w-3 h-3 text-cyan-700" />
                                  <span>Link do Orçamento / Produto (Opcional)</span>
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={quote.linkUrl || ''}
                                    disabled={isApproved}
                                    onChange={(e) => handleQuoteChange(itemIdx, quoteIdx, 'linkUrl', e.target.value)}
                                    placeholder="https://fornecedor.com.br/produto-ou-proposta"
                                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-cyan-500 outline-hidden disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                  />
                                  {quote.linkUrl && quote.linkUrl.trim() && (
                                    <a
                                      href={normalizeExternalUrl(quote.linkUrl)}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Abrir link em nova aba"
                                      className="shrink-0 px-2 py-1.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>Abrir</span>
                                    </a>
                                  )}
                                </div>
                              </div>

                              {/* Observações da Cotação */}
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Observações desta cotação (Opcional)
                                </label>
                                <input
                                  type="text"
                                  value={quote.notes || ''}
                                  disabled={isApproved}
                                  onChange={(e) => handleQuoteChange(itemIdx, quoteIdx, 'notes', e.target.value)}
                                  placeholder="ex: desconto concedido, frete CIF incluso..."
                                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 placeholder-slate-400 focus:bg-white focus:ring-2 focus:ring-cyan-500 outline-hidden disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                                />
                              </div>
                            </div>

                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add Quote Button for this item */}
                  {!isApproved && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => handleAddQuote(itemIdx)}
                        className="w-full py-2 border-2 border-dashed border-cyan-300 hover:border-cyan-500 bg-cyan-50/50 hover:bg-cyan-50 text-cyan-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-cyan-700" />
                        <span>Incluir Mais um Orçamento para este Produto</span>
                      </button>
                    </div>
                  )}

                </div>
              );
            })}
          </div>

          {/* CONSOLIDATED FINANCIAL SUMMARY */}
          <div className="bg-cyan-900 text-white p-4 rounded-2xl shadow-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-800 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-200 flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-cyan-300" />
                Resumo da Cotação Vencedora (Valor Oficial do Pedido)
              </span>
              <span className="text-[11px] bg-cyan-800 text-cyan-100 px-2.5 py-0.5 rounded-full font-semibold">
                Refletido ao Solicitante e Aprovadores
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <span className="text-cyan-300 block text-[11px]">Fornecedor Selecionado:</span>
                <span className="font-bold text-sm text-white truncate block">
                  {primarySupplier || 'Aguardando seleção de fornecedor'}
                </span>
              </div>

              <div>
                <span className="text-cyan-300 block text-[11px]">Condições Comerciais:</span>
                <div className="space-y-0.5 text-cyan-100 font-medium">
                  <div>Pagamento: <strong>{primaryPaymentTerms || 'Não especificado'}</strong></div>
                  <div>Prazo de Entrega: <strong>{primaryDeliveryDeadline || 'Não especificado'}</strong></div>
                </div>
              </div>

              <div className="sm:text-right">
                <span className="text-cyan-300 block text-[11px]">Valor Total de Compra:</span>
                <span className="text-2xl font-black text-emerald-400 tracking-tight">
                  {formatCurrency(consolidatedTotalPrice)}
                </span>
              </div>
            </div>
          </div>

          {/* SEÇÃO: ANEXAR NOTA FISCAL (OPCIONAL, MÚLTIPLOS ARQUIVOS) */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wide">
                <FileText className="w-4 h-4 text-cyan-700" />
                <span>Anexar Nota Fiscal</span>
                <span className="text-slate-400 font-normal normal-case text-xs">(opcional)</span>
              </label>
              {invoices.length > 0 && (
                <span className="text-xs text-slate-500 font-medium">
                  {invoices.length} {invoices.length === 1 ? 'arquivo anexado' : 'arquivos anexados'}
                </span>
              )}
            </div>

            {/* Dropzone / Botão de Seleção de Múltiplos Arquivos */}
            <div>
              <input
                type="file"
                id="invoice-file-input"
                multiple
                onChange={handleFileUpload}
                className="hidden"
              />
              <div
                onClick={() => document.getElementById('invoice-file-input')?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-cyan-500 bg-white hover:bg-cyan-50/30 rounded-xl p-3.5 text-center cursor-pointer transition-all flex items-center justify-center gap-2 text-xs text-slate-600 hover:text-cyan-800"
              >
                <Plus className="w-4 h-4 text-cyan-600" />
                <span className="font-bold">
                  {isUploading ? 'Enviando arquivo(s)...' : 'Clique para adicionar arquivo(s) da Nota Fiscal'}
                </span>
                {!isUploading && (
                  <span className="text-slate-400 text-xs">(selecione um ou vários arquivos de qualquer extensão)</span>
                )}
              </div>
            </div>

            {/* Lista dos arquivos anexados */}
            {invoices.length > 0 && (
              <div className="space-y-2 pt-1">
                {invoices.map((inv) => {
                  const ext = inv.name.split('.').pop()?.toUpperCase() || 'ARQ';
                  return (
                    <div
                      key={inv.id}
                      className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between text-xs hover:border-slate-300 transition-all"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 font-bold text-[10px] uppercase shrink-0">
                          {ext}
                        </span>
                        <div className="truncate">
                          <a
                            href={inv.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-slate-800 hover:text-cyan-700 block truncate"
                            title="Visualizar / Baixar"
                          >
                            {inv.name}
                          </a>
                          {inv.size ? (
                            <span className="text-[10px] text-slate-400">
                              {(inv.size / 1024).toFixed(1)} KB
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveInvoice(inv.id, (inv as any).key)}
                        className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Remover arquivo"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Purchasing Notes / Nota Fiscal */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
              Observações Gerais de Compras ou NF
            </label>
            <textarea
              id="buyer-notes"
              rows={2}
              value={purchasingNotes}
              onChange={(e) => setPurchasingNotes(e.target.value)}
              placeholder="ex: Faturado com nota fiscal 92.124, código de rastreio Correios..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-hidden resize-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            {!releaseInfo.isReleased && request.purchaseStatus !== 'em_aprovacao' && (
              <button
                id="send-to-approvers-action-button"
                type="button"
                disabled={isSaving}
                onClick={handleSendToApprovers}
                className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-purple-900 bg-purple-100 hover:bg-purple-200 border border-purple-300 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <FileCheck2 className="w-4 h-4 text-purple-700" />
                <span>{isSaving ? 'Salvando...' : 'Enviar p/ Aprovadores'}</span>
              </button>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                id="submit-buyer-update-button"
                type="submit"
                disabled={isSaving}
                className="flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-cyan-700 hover:bg-cyan-800 active:bg-cyan-900 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4" />
                {isSaving ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>
  );
};
