'use client';

import { useState, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/lib/i18n/context';
import { createClient } from '@/lib/supabase/client';
import {
  Client,
  StockPedido,
  NovaLinhaPedidoInput,
  DocumentoAnexoPedido,
  UserProfile,
  Destino,
  CLASSIFICACOES_DESTINO,
} from '@/lib/supabase/types';
import { criarPedidoAction, criarDestinoAction } from './actions';

interface NovoPedidoFormProps {
  clients: Client[];
  stockPedidos: StockPedido[];
  destinos?: Destino[];
  currentUserProfile?: UserProfile | null;
}

export default function NovoPedidoForm({
  clients,
  stockPedidos,
  destinos = [],
  currentUserProfile,
}: NovoPedidoFormProps) {
  const router = useRouter();
  const { t, language } = useLanguage();

  // Permissões RBAC: Admin e Gestor podem selecionar qualquer cliente livremente
  const isManagerOrAdmin =
    currentUserProfile?.role === 'admin' ||
    currentUserProfile?.role === 'gestor' ||
    currentUserProfile?.email === 'admin@sermail.pt';

  // Se não for admin nem gestor, o cliente proprietário é automaticamente o associado ao perfil
  const initialClientId = useMemo(() => {
    const userClienteId = currentUserProfile?.cliente_id;
    if (!isManagerOrAdmin && userClienteId) {
      return userClienteId;
    }
    return clients[0]?.id || '';
  }, [isManagerOrAdmin, currentUserProfile, clients]);

  // Estados dos Destinos
  const [localDestinos, setLocalDestinos] = useState<Destino[]>(destinos);
  const [selectedDestinoId, setSelectedDestinoId] = useState<string>('');
  const [inputCodigoDestino, setInputCodigoDestino] = useState<string>('');
  const [codigoNotFound, setCodigoNotFound] = useState(false);
  const [guardarNovoDestino, setGuardarNovoDestino] = useState(false);

  // Estados do Modal de Novo Destino
  const [showNovoDestinoModal, setShowNovoDestinoModal] = useState(false);
  const [novoDestinoLoading, setNovoDestinoLoading] = useState(false);
  const [novoDestinoFeedback, setNovoDestinoFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [novoDestinoForm, setNovoDestinoForm] = useState({
    nome: '',
    classifica_destino: 'Farmácia',
    morada: '',
    codigo_postal: '',
    localidade: '',
    pais: 'Portugal',
    nif: '',
    telefone: '',
    email: '',
    observacoes: '',
  });

  // Estados do Cabeçalho & Destinatário
  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId);
  const [classificaDestino, setClassificaDestino] = useState<string>('Farmácia');
  const [nomeDestinatario, setNomeDestinatario] = useState('');
  const [morada, setMorada] = useState('');
  const [codigoPostal, setCodigoPostal] = useState('');
  const [localidade, setLocalidade] = useState('');
  const [pais, setPais] = useState('Portugal');
  const dataPedido = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [dataEntrega, setDataEntrega] = useState('');
  const [refDocumento, setRefDocumento] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [contabilizarStock, setContabilizarStock] = useState<boolean>(true);

  // Estados do Editor de Linhas
  const [selectedArtigoId, setSelectedArtigoId] = useState<string>('');
  const [artigoDropdownOpen, setArtigoDropdownOpen] = useState<boolean>(false);
  const [selectedLote, setSelectedLote] = useState<string>('');
  const [loteDropdownOpen, setLoteDropdownOpen] = useState<boolean>(false);
  const [quantidade, setQuantidade] = useState<number>(1);

  // Lista de Linhas do Pedido
  const [linhas, setLinhas] = useState<NovaLinhaPedidoInput[]>([]);

  // Anexos de Documentos (PDF, XLSX/XLS, CSV/TXT ou Imagem)
  const [anexosFiles, setAnexosFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Estados de Submissão
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Cliente atualmente selecionado
  const selectedClient = useMemo(() => {
    return clients.find((c) => c.id === selectedClientId) || null;
  }, [clients, selectedClientId]);

  const clientSigla = selectedClient?.sigla || '';

  // Destinos disponíveis para o cliente selecionado
  const clientDestinos = useMemo(() => {
    return localDestinos.filter((d) => d.cliente_id === selectedClientId && d.ativo);
  }, [localDestinos, selectedClientId]);

  // Destino atualmente selecionado (objeto)
  const selectedDestinoObj = useMemo(() => {
    return clientDestinos.find((d) => d.id === selectedDestinoId) || null;
  }, [clientDestinos, selectedDestinoId]);

  // Filtrar stock disponível para o cliente selecionado
  const clientStock = useMemo(() => {
    return stockPedidos.filter((s) => s.cliente_id === selectedClientId && Number(s.stock) > 0);
  }, [stockPedidos, selectedClientId]);

  // Cliente associado ao perfil de utilizador (quando não é admin nem gestor)
  const associatedClient = useMemo(() => {
    if (isManagerOrAdmin) return null;
    const userClienteId = currentUserProfile?.cliente_id;
    return clients.find((c) => c.id === userClienteId) || null;
  }, [isManagerOrAdmin, clients, currentUserProfile]);

  // Lista única de artigos disponíveis para o cliente selecionado
  const availableArtigos = useMemo(() => {
    const map = new Map<string, { id: string; codigo: string; descricao: string }>();
    clientStock.forEach((s) => {
      const existing = map.get(s.artigo_id);
      if (!existing) {
        map.set(s.artigo_id, {
          id: s.artigo_id,
          codigo: s.artigo_id,
          descricao: s.descricao || '',
        });
      } else if (!existing.descricao && s.descricao) {
        existing.descricao = s.descricao;
      }
    });
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    return Array.from(map.values()).sort((a, b) =>
      collator.compare(a.codigo || a.id, b.codigo || b.id)
    );
  }, [clientStock]);

  // Mapa de lotes agrupados por artigo_id e pré-ordenados por FEFO (Validade Ascendente) em O(N)
  const lotesPorArtigoMap = useMemo(() => {
    const grouped = new Map<string, StockPedido[]>();
    clientStock.forEach((s) => {
      const list = grouped.get(s.artigo_id);
      if (list) {
        list.push(s);
      } else {
        grouped.set(s.artigo_id, [s]);
      }
    });
    grouped.forEach((list) => {
      list.sort((a, b) => {
        if (!a.validade) return 1;
        if (!b.validade) return -1;
        return Date.parse(a.validade) - Date.parse(b.validade);
      });
    });
    return grouped;
  }, [clientStock]);

  // Lotes disponíveis para o artigo selecionado (lookup O(1) no mapa FEFO)
  const availableLotes = useMemo(() => {
    if (!selectedArtigoId) return [];
    return lotesPorArtigoMap.get(selectedArtigoId) || [];
  }, [lotesPorArtigoMap, selectedArtigoId]);

  // Lote atualmente selecionado (objeto)
  const currentLoteObj = useMemo(() => {
    if (!selectedLote) return availableLotes[0] || null;
    return availableLotes.find((l) => l.lote === selectedLote) || availableLotes[0] || null;
  }, [availableLotes, selectedLote]);

  // Alteração de Cliente
  const handleClientChange = (clientId: string) => {
    setSelectedClientId(clientId);
    setSelectedDestinoId('');
    setInputCodigoDestino('');
    setCodigoNotFound(false);
    setClassificaDestino('Farmácia');
    setNomeDestinatario('');
    setMorada('');
    setCodigoPostal('');
    setLocalidade('');
    setPais('Portugal');
    setSelectedArtigoId('');
    setSelectedLote('');
    setLinhas([]);
  };

  // Selecionar Destino da Lista de Destinos Arquivados
  const handleSelectDestino = (destinoId: string) => {
    setSelectedDestinoId(destinoId);
    setCodigoNotFound(false);
    if (!destinoId) {
      setInputCodigoDestino('');
      setClassificaDestino('Farmácia');
      setNomeDestinatario('');
      setMorada('');
      setCodigoPostal('');
      setLocalidade('');
      setPais('Portugal');
      return;
    }

    const dest = clientDestinos.find((d) => d.id === destinoId);
    if (dest) {
      setInputCodigoDestino(dest.codigo);
      setClassificaDestino(dest.classifica_destino || 'Farmácia');
      setNomeDestinatario(dest.nome);
      setMorada(dest.morada);
      setCodigoPostal(dest.codigo_postal);
      setLocalidade(dest.localidade);
      setPais(dest.pais || 'Portugal');
    }
  };

  // Pesquisar e selecionar destino por introdução manual do código
  const buscarDestinoPorCodigo = (rawVal: string) => {
    const val = rawVal.trim().toUpperCase();
    if (!val) {
      setCodigoNotFound(false);
      return;
    }

    // 1. Tentar correspondência exata do código (ex: CRD-0001, BAYR-0001)
    let found = clientDestinos.find((d) => d.codigo.toUpperCase() === val);

    // 2. Se for apenas dígitos (ex: 1, 01, 0001), compor com a sigla do cliente
    if (!found && /^\d+$/.test(val) && clientSigla) {
      const formattedNum = val.padStart(4, '0');
      const fullCode = `${clientSigla}-${formattedNum}`.toUpperCase();
      found = clientDestinos.find((d) => d.codigo.toUpperCase() === fullCode);
    }

    // 3. Se digitou sigla e número sem hífen (ex: CRD0001)
    if (!found && clientSigla && val.startsWith(clientSigla)) {
      const rest = val.replace(clientSigla, '').replace(/^-/, '').padStart(4, '0');
      const fullCode = `${clientSigla}-${rest}`.toUpperCase();
      found = clientDestinos.find((d) => d.codigo.toUpperCase() === fullCode);
    }

    if (found) {
      setCodigoNotFound(false);
      setInputCodigoDestino(found.codigo);
      setSelectedDestinoId(found.id);
      setClassificaDestino(found.classifica_destino || 'Farmácia');
      setNomeDestinatario(found.nome);
      setMorada(found.morada);
      setCodigoPostal(found.codigo_postal);
      setLocalidade(found.localidade);
      setPais(found.pais || 'Portugal');
    } else {
      setCodigoNotFound(true);
    }
  };

  // Criar Novo Destino via Modal
  const handleCreateNovoDestino = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !novoDestinoForm.nome ||
      !novoDestinoForm.morada ||
      !novoDestinoForm.codigo_postal ||
      !novoDestinoForm.localidade
    ) {
      setNovoDestinoFeedback({
        type: 'error',
        message: language === 'pt' ? 'Preencha todos os campos obrigatórios (*)' : language === 'es' ? 'Rellene todos los campos obligatorios (*)' : 'Please fill in all required fields (*)',
      });
      return;
    }

    setNovoDestinoLoading(true);
    setNovoDestinoFeedback(null);

    try {
      const res = await criarDestinoAction({
        cliente_id: selectedClientId,

        nome: novoDestinoForm.nome,
        classifica_destino: novoDestinoForm.classifica_destino || 'Farmácia',
        morada: novoDestinoForm.morada,
        codigo_postal: novoDestinoForm.codigo_postal,
        localidade: novoDestinoForm.localidade,
        pais: novoDestinoForm.pais || 'Portugal',
        nif: novoDestinoForm.nif || undefined,
        telefone: novoDestinoForm.telefone || undefined,
        email: novoDestinoForm.email || undefined,
        observacoes: novoDestinoForm.observacoes || undefined,
      });

      if (res.success && res.destino) {
        setLocalDestinos((prev) => [...prev, res.destino!]);
        handleSelectDestino(res.destino.id);
        setShowNovoDestinoModal(false);
        setNovoDestinoForm({
          nome: '',
          classifica_destino: 'Farmácia',
          morada: '',
          codigo_postal: '',
          localidade: '',
          pais: 'Portugal',
          nif: '',
          telefone: '',
          email: '',
          observacoes: '',
        });
        setFeedback({
          type: 'success',
          message: `${t.pedidos.destination} ${res.destino.codigo} (${res.destino.nome}) [${res.destino.classifica_destino || 'Farmácia'}] ${language === 'pt' ? 'arquivado e selecionado com sucesso!' : language === 'es' ? 'guardado y seleccionado con éxito!' : 'saved and selected successfully!'}`,
        });
      } else {
        setNovoDestinoFeedback({ type: 'error', message: res.error || t.common.error });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setNovoDestinoFeedback({ type: 'error', message: msg });
    } finally {
      setNovoDestinoLoading(false);
    }
  };

  // Atualizar seleção de artigo e sugerir FEFO automaticamente (lookup O(1))
  const handleSelectArtigo = (artigoId: string) => {
    setSelectedArtigoId(artigoId);
    const lotesForArtigo = lotesPorArtigoMap.get(artigoId) || [];

    if (lotesForArtigo.length > 0) {
      setSelectedLote(lotesForArtigo[0].lote || '');
      setQuantidade(1);
    } else {
      setSelectedLote('');
      setQuantidade(1);
    }
  };

  // Adicionar linha à lista
  const handleAddLinha = () => {
    if (!selectedArtigoId || !currentLoteObj) {
      setFeedback({
        type: 'error',
        message: language === 'pt' ? 'Selecione um artigo e um lote com stock disponível.' : language === 'es' ? 'Seleccione un artículo y un lote con stock disponible.' : 'Please select an article and batch with available stock.',
      });
      return;
    }

    if (quantidade <= 0) {
      setFeedback({
        type: 'error',
        message: language === 'pt' ? 'A quantidade deve ser superior a zero.' : language === 'es' ? 'La cantidad debe ser superior a cero.' : 'Quantity must be greater than zero.',
      });
      return;
    }

    const availableStock = Number(currentLoteObj.stock);
    if (quantidade > availableStock) {
      setFeedback({
        type: 'error',
        message: `${language === 'pt' ? 'Quantidade indisponível. O lote' : language === 'es' ? 'Cantidad no disponible. El lote' : 'Unavailable quantity. Batch'} ${currentLoteObj.lote} ${language === 'pt' ? 'tem apenas' : language === 'es' ? 'tiene solo' : 'only has'} ${availableStock} un.`,
      });
      return;
    }

    const existingIndex = linhas.findIndex(
      (l) => l.artigo_id === selectedArtigoId && l.lote === currentLoteObj.lote
    );

    if (existingIndex >= 0) {
      const updated = [...linhas];
      const novaQtd = updated[existingIndex].quantidade + quantidade;
      if (novaQtd > availableStock) {
        setFeedback({
          type: 'error',
          message: `${language === 'pt' ? 'A quantidade acumulada' : language === 'es' ? 'La cantidad acumulada' : 'The accumulated quantity'} (${novaQtd} un) ${language === 'pt' ? 'excede o stock disponível' : language === 'es' ? 'excede el stock disponible' : 'exceeds available stock'} (${availableStock} un).`,
        });
        return;
      }
      updated[existingIndex].quantidade = novaQtd;
      setLinhas(updated);
    } else {
      const codigoArtigoCli = currentLoteObj.artigo_cli || selectedArtigoId;
      const novaLinha: NovaLinhaPedidoInput = {
        artigo_id: selectedArtigoId,
        artigo_cli: codigoArtigoCli,
        artigo_codigo: selectedArtigoId,
        descricao: currentLoteObj.descricao || '',
        lote: currentLoteObj.lote || '',
        validade: currentLoteObj.validade,
        quantidade: quantidade,
        stock_disponivel: availableStock,
      };
      setLinhas([...linhas, novaLinha]);
    }

    setFeedback(null);
    setQuantidade(1);
  };

  // Remover linha da lista
  const handleRemoveLinha = (index: number) => {
    setLinhas(linhas.filter((_, i) => i !== index));
  };

  // Validar se o ficheiro é PDF, XLSX/XLS, CSV/TXT ou Imagem
  const isAllowedDocumentFile = (file: File): boolean => {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const allowedExtensions = [
      'pdf',
      'xlsx',
      'xls',
      'csv',
      'txt',
      'png',
      'jpg',
      'jpeg',
      'webp',
      'gif',
      'bmp',
      'tif',
      'tiff',
    ];
    if (allowedExtensions.includes(ext)) return true;
    if (file.type && file.type.startsWith('image/')) return true;
    return false;
  };

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedList = e.target.files;
    if (!selectedList || selectedList.length === 0) return;

    const validFiles: File[] = [];
    const rejectedNames: string[] = [];

    Array.from(selectedList).forEach((file) => {
      if (isAllowedDocumentFile(file)) {
        // Evitar duplicados pelo mesmo nome e tamanho
        const exists = anexosFiles.some(
          (f) => f.name === file.name && f.size === file.size
        );
        if (!exists) {
          validFiles.push(file);
        }
      } else {
        rejectedNames.push(file.name);
      }
    });

    if (rejectedNames.length > 0) {
      setFeedback({
        type: 'error',
        message:
          language === 'pt'
            ? `Formato não suportado (${rejectedNames.join(', ')}). Anexe apenas ficheiros PDF, XLSX/XLS, CSV/TXT ou Imagem.`
            : language === 'es'
              ? `Formato no admitido (${rejectedNames.join(', ')}). Adjunte solo archivos PDF, XLSX/XLS, CSV/TXT o Imagen.`
              : `Unsupported format (${rejectedNames.join(', ')}). Please attach only PDF, XLSX/XLS, CSV/TXT, or Image files.`,
      });
    } else {
      setFeedback(null);
    }

    if (validFiles.length > 0) {
      setAnexosFiles((prev) => [...prev, ...validFiles]);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveAnexo = (index: number) => {
    setAnexosFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  };

  const getFileBadge = (fileName: string) => {
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf') {
      return { label: 'PDF', icon: 'picture_as_pdf', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
    if (ext === 'xlsx' || ext === 'xls') {
      return { label: ext.toUpperCase(), icon: 'table_view', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    if (ext === 'csv' || ext === 'txt') {
      return { label: ext.toUpperCase(), icon: 'description', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    }
    return { label: 'IMG', icon: 'image', cls: 'bg-sky-50 text-sky-700 border-sky-200' };
  };

  // Submeter Pedido Completo
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const userClienteId = currentUserProfile?.cliente_id;
    const finalClientId =
      !isManagerOrAdmin && userClienteId ? userClienteId : selectedClientId;

    if (!finalClientId) {
      setFeedback({
        type: 'error',
        message: language === 'pt' ? 'Não foi possível identificar o cliente proprietário do pedido. Contacte a administração.' : language === 'es' ? 'No fue posible identificar el cliente propietario del pedido. Contacte a administración.' : 'Unable to identify owner client for the order. Contact administration.',
      });
      return;
    }

    if (!nomeDestinatario || !morada || !codigoPostal || !localidade) {
      setFeedback({
        type: 'error',
        message: language === 'pt' ? 'Preencha todos os campos obrigatórios do destinatário e morada.' : language === 'es' ? 'Rellene todos los campos obligatorios del destinatario y dirección.' : 'Please fill in all required recipient and address fields.',
      });
      return;
    }
    if (linhas.length === 0) {
      setFeedback({
        type: 'error',
        message: language === 'pt' ? 'Adicione pelo menos uma linha de artigo ao pedido.' : language === 'es' ? 'Añada al menos una línea de artículo al pedido.' : 'Please add at least one article line to the order.',
      });
      return;
    }

    setLoading(true);
    setFeedback(null);

    try {
      // 1. Gravar documentos anexados no Supabase Storage (bucket 'Documentos')
      const uploadedDocumentos: DocumentoAnexoPedido[] = [];
      if (anexosFiles.length > 0) {
        const supabase = createClient();
        const folderPrefix = (clientSigla || finalClientId || 'GERAL').replace(/[^a-zA-Z0-9_-]/g, '');
        const timestamp = Date.now();

        for (let i = 0; i < anexosFiles.length; i++) {
          const file = anexosFiles[i];
          const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const storagePath = `pedidos/${folderPrefix}/${timestamp}_${i + 1}_${safeFileName}`;

          const { error: uploadErr } = await supabase.storage
            .from('Documentos')
            .upload(storagePath, file, {
              upsert: true,
              contentType: file.type || undefined,
            });

          if (uploadErr) {
            throw new Error(
              language === 'pt'
                ? `Erro ao gravar documento "${file.name}" no Storage Documentos: ${uploadErr.message}`
                : `Error uploading document "${file.name}" to Storage Documentos: ${uploadErr.message}`
            );
          }

          uploadedDocumentos.push({
            nome: file.name,
            storage_path: storagePath,
            content_type: file.type || undefined,
            tamanho: file.size,
          });
        }
      }

      const res = await criarPedidoAction({
        cliente_id: finalClientId,

        destino_id: selectedDestinoId || undefined,
        guardar_novo_destino: !selectedDestinoId && guardarNovoDestino,
        classifica_destino: classificaDestino,
        ref_documento: refDocumento || undefined,
        nome_destinatario: nomeDestinatario,
        morada,
        codigo_postal: codigoPostal,
        localidade,
        pais,
        data_pedido: dataPedido,
        data_entrega: dataEntrega || undefined,
        stock: contabilizarStock,
        observacoes: observacoes || undefined,
        documentos_anexos: uploadedDocumentos.length > 0 ? uploadedDocumentos : undefined,
        linhas,
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `${t.pedidos.orderSuccessTitle} ${res.nrPedido} (${totalUnidades} un). ${t.pedidos.orderSuccessMsg}`,
        });
        setSelectedDestinoId('');
        setInputCodigoDestino('');
        setCodigoNotFound(false);
        setClassificaDestino('Farmácia');
        setNomeDestinatario('');
        setMorada('');
        setCodigoPostal('');
        setLocalidade('');
        setRefDocumento('');
        setObservacoes('');
        setAnexosFiles([]);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        setContabilizarStock(true);
        setLinhas([]);
        setSelectedArtigoId('');
        setSelectedLote('');
        setGuardarNovoDestino(false);
        if (!isManagerOrAdmin && userClienteId) {
          setSelectedClientId(userClienteId);
        } else {
          setSelectedClientId(clients[0]?.id || '');
        }
        router.refresh();
      } else {
        setFeedback({ type: 'error', message: res.error || t.common.error });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setFeedback({ type: 'error', message: msg });
    } finally {
      setLoading(false);
    }
  };

  const totalUnidades = linhas.reduce((acc, l) => acc + l.quantidade, 0);

  const formatDate = (dStr: string | null | undefined) => {
    if (!dStr) return '-';
    try {
      const locale = language === 'en' ? 'en-GB' : language === 'es' ? 'es-ES' : 'pt-PT';
      return new Date(dStr).toLocaleDateString(locale);
    } catch {
      return dStr;
    }
  };

  return (
    <main className="w-full px-3 sm:px-6 pt-1 pb-6 space-y-4 sm:space-y-6">
      {/* Banner Topo Sermail */}
      <div className="bg-gradient-to-r from-sermail-green-dark via-sermail-green to-[#005a46] text-white rounded-xl px-4 sm:px-6 min-h-12 py-2 flex items-center shadow-sm relative overflow-hidden border border-emerald-950/30">
        <div className="relative z-10 flex items-center justify-between gap-3 w-full">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/10 backdrop-blur-md flex items-center justify-center text-sermail-lime-border shrink-0 border border-white/10">
              <span className="material-symbols-outlined text-base">add_shopping_cart</span>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 lg:gap-8 min-w-0">
              <h1 className="text-sm sm:text-base font-bold font-headline leading-tight text-white sm:whitespace-nowrap shrink-0">
                {t.pedidos.bannerTitle}
              </h1>
              <p className="text-xs sm:text-sm text-lime-300/90 font-medium leading-normal truncate">
                {t.pedidos.bannerSubtitle}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 lg:p-8 shadow-2xs">

        {feedback && (
          <div
            className={`p-4 rounded-xl mb-6 text-xs sm:text-sm font-medium flex items-center gap-2.5 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            <span className="material-symbols-outlined text-base">
              {feedback.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{feedback.message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* PAINEL SUPERIOR: Janela 1 (Dados do Pedido) + Janela 2 (Destino / Destinatário) Lado a Lado */}
          <div className="flex flex-col gap-3">
            {/* JANELA 1: DADOS DO PEDIDO (Esquerda, 4 colunas) */}
            <div className="lg:col-span-4 bg-surface-container/20 border border-emerald-600/60 rounded-xl p-3 flex flex-col justify-between space-y-2">
              <div>
                <div className="flex items-center gap-2 pb-2 mb-2 border-b border-outline-variant/20">
                  <div className="w-7 h-7 rounded-lg bg-secondary/10 text-secondary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-base">domain</span>
                  </div>
                  <h3 className="text-xs font-bold text-secondary uppercase tracking-wider">
                    {language === 'pt' ? '1. Dados do Pedido' : language === 'es' ? '1. Datos del Pedido' : '1. Order Details'}
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.pedidos.client} <span className="text-rose-600">*</span>
                    </label>

                    {isManagerOrAdmin ? (
                      <select
                        value={selectedClientId}
                        onChange={(e) => handleClientChange(e.target.value)}
                        className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium cursor-pointer"
                        required
                      >
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.sigla}] {c.name}
                          </option>
                        ))}
                      </select>
                    ) : associatedClient ? (
                      <div>
                        <input
                          type="text"
                          readOnly
                          disabled
                          value={`[${associatedClient.sigla}] ${associatedClient.name}`}
                          className="w-full bg-surface-container/70 border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface font-semibold cursor-not-allowed select-none opacity-90 shadow-inner"
                        />
                      </div>
                    ) : (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs font-medium flex items-center gap-2">
                        <span className="material-symbols-outlined text-base text-rose-600">error</span>
                        <span>{language === 'pt' ? 'O seu utilizador não tem cliente associado. Contacte a administração.' : language === 'es' ? 'Su usuario no tiene cliente asociado. Contacte a administración.' : 'Your user has no associated client. Contact administration.'}</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.pedidos.docRef}
                    </label>
                    <input
                      type="text"
                      value={refDocumento}
                      onChange={(e) => setRefDocumento(e.target.value)}
                      placeholder={t.pedidos.docRefPlaceholder}
                      className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                  </div>

                  <div className="flex flex-col items-end">
                    <label className="w-1/2 block text-xs font-semibold text-on-surface mb-1">
                      {t.pedidos.deliveryDate}
                    </label>
                    <input
                      type="date"
                      value={dataEntrega}
                      onChange={(e) => setDataEntrega(e.target.value)}
                      className="w-1/2 bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                  </div>
                </div>
              </div>

              {/* Informação contextual do cliente selecionado */}

            </div>

            {/* JANELA 2: DESTINO / DESTINATÁRIO (Direita, 8 colunas) */}
            <div className="lg:col-span-8 bg-surface-container/20 border border-emerald-600/60 rounded-xl pt-2 px-4 pb-3 space-y-1 flex flex-col">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-outline-variant/20">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-secondary/10 text-secondary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-base">local_shipping</span>
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-secondary uppercase tracking-wider">
                        {language === 'pt' ? '2. Destino / Destinatário' : language === 'es' ? '2. Destino y Destinatario' : '2. Destination Details'}
                      </h3>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setNovoDestinoFeedback(null);
                      setShowNovoDestinoModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-secondary/10 text-secondary hover:bg-secondary/20 border border-secondary/30 transition-colors w-fit cursor-pointer shadow-xs"
                  >
                    <span className="material-symbols-outlined text-sm">add_location_alt</span>
                    {t.pedidos.btnNovoDestino}
                  </button>
                </div>

                <div className="space-y-3.5">
                  {/* Caixa de Seleção Rápida: Código Manual + Pull-Down */}
                  <div className="p-3 bg-surface-container/60 rounded-lg border border-emerald-600/40 space-y-2">
                    <div className="flex items-center justify-end">

                      {selectedDestinoObj && (
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <span className="material-symbols-outlined text-xs">verified</span>
                            {selectedDestinoObj.codigo}
                            {selectedDestinoObj.classifica_destino && (
                              <span className="ml-1 px-1.5 py-0.2 bg-emerald-200/70 text-emerald-900 rounded text-[10px]">
                                {selectedDestinoObj.classifica_destino}
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSelectDestino('')}
                            className="px-1.5 py-0.5 rounded text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-emerald-600/40 transition-colors flex items-center gap-0.5 cursor-pointer"
                            title={t.common.cancel}
                          >
                            <span className="material-symbols-outlined text-xs">clear</span>
                            {t.pedidos.btnClear}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                      {/* Campo 1: Introdução Manual do Código */}
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-semibold text-on-surface mb-0.5 flex items-center gap-1">
                          <span className="material-symbols-outlined text-[11px] text-secondary">pin</span>
                          {t.pedidos.codeDestination}
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value={inputCodigoDestino}
                            onChange={(e) => {
                              const val = e.target.value.toUpperCase();
                              setInputCodigoDestino(val);
                              buscarDestinoPorCodigo(val);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                buscarDestinoPorCodigo(inputCodigoDestino);
                              }
                            }}
                            placeholder={`Ex: ${clientSigla ? `${clientSigla}-0001` : '0001'}`}
                            className={`w-full bg-surface-container-lowest border rounded-lg px-2.5 py-1.5 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-2 uppercase tracking-wide transition-all ${
                              selectedDestinoObj
                                ? 'border-emerald-500 ring-1 ring-emerald-500 bg-emerald-50/20 text-emerald-900'
                                : codigoNotFound && inputCodigoDestino
                                ? 'border-amber-500 focus:ring-amber-500 text-amber-900'
                                : 'border-emerald-600/50 focus:ring-secondary'
                            }`}
                          />
                          {selectedDestinoObj && (
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-600 material-symbols-outlined text-sm pointer-events-none">
                              check_circle
                            </span>
                          )}
                        </div>
                        {codigoNotFound && inputCodigoDestino && (
                          <p className="text-[10px] text-amber-700 font-medium mt-0.5 flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-xs">info</span>
                            &quot;{inputCodigoDestino}&quot; {language === 'pt' ? 'não encontrado.' : 'no encontrado.'}
                          </p>
                        )}
                      </div>

                      {/* Campo 2: Pull-Down / Seleção na Lista */}
                      <div className="sm:col-span-8">
                        <label className="block text-[10px] font-semibold text-on-surface mb-0.5 flex items-center gap-1">
                          <span className="material-symbols-outlined text-[11px] text-secondary">list</span>
                          {t.pedidos.selectDestination}
                        </label>
                        <select
                          value={selectedDestinoId}
                          onChange={(e) => handleSelectDestino(e.target.value)}
                          className="w-full bg-surface-container-lowest border border-emerald-600/50 rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium cursor-pointer"
                        >
                          <option value="">-- {t.pedidos.selectDestination} --</option>
                          {clientDestinos.map((d) => (
                            <option key={d.id} value={d.id}>
                              [{d.codigo}] {d.nome} {d.classifica_destino ? `(${d.classifica_destino})` : ''} - {d.localidade} ({d.codigo_postal})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Campos Detalhados do Destinatário */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    {/* Nome do Destinatário */}
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-semibold text-on-surface mb-1">
                        {t.pedidos.recipientName} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={nomeDestinatario}
                        onChange={(e) => setNomeDestinatario(e.target.value)}
                        placeholder="Ex: Farmácia Central de Lisboa / Hospital Santa Maria"
                        className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium"
                        required
                      />
                    </div>

                    {/* Morada de Entrega */}
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-semibold text-on-surface mb-1">
                        {t.pedidos.address} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={morada}
                        onChange={(e) => setMorada(e.target.value)}
                        placeholder="Ex: Av. Professor Egas Moniz, Edifício Principal"
                        className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                        required
                      />
                    </div>

                    {/* Código Postal */}
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-on-surface mb-1">
                        {t.pedidos.postalCode} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        maxLength={15}
                        value={codigoPostal}
                        onChange={(e) => setCodigoPostal(e.target.value)}
                        placeholder="1649-035"
                        className="w-full max-w-[16ch] bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                        required
                      />
                    </div>

                    {/* Localidade */}
                    <div className="sm:col-span-6 sm:-ml-20">
                      <label className="block text-xs font-semibold text-on-surface mb-1">
                        {t.pedidos.city} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={localidade}
                        onChange={(e) => setLocalidade(e.target.value)}
                        placeholder="Lisboa"
                        className="w-full max-w-[calc(100%-190px)] bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                        required
                      />
                    </div>

                    {/* País + Classificação do Destino */}
                    <div className="sm:col-span-4 sm:-ml-48 flex items-end gap-3">
                      <div className="w-1/2">
                        <label className="block text-xs font-semibold text-on-surface mb-1">
                          {t.pedidos.country}
                        </label>
                        <input
                          type="text"
                          value={pais}
                          onChange={(e) => setPais(e.target.value)}
                          className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                        />
                      </div>
                      <div className="w-1/2">
                        <label className="block text-xs font-semibold text-on-surface mb-1 flex items-center gap-1">
                          <span className="material-symbols-outlined text-xs text-secondary">label</span>
                          {t.pedidos.classificaDestino} <span className="text-rose-600">*</span>
                        </label>
                        <select
                          value={classificaDestino}
                          onChange={(e) => setClassificaDestino(e.target.value)}
                          className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium cursor-pointer"
                          required
                        >
                          {CLASSIFICACOES_DESTINO.map((cl) => (
                            <option key={cl} value={cl}>
                              {cl}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Opção para guardar automaticamente o destino caso seja novo */}
              {!selectedDestinoId && (
                <div className="pt-2 border-t border-outline-variant/20">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-on-surface-variant hover:text-on-surface font-medium">
                    <input
                      type="checkbox"
                      checked={guardarNovoDestino}
                      onChange={(e) => setGuardarNovoDestino(e.target.checked)}
                      className="rounded border-outline-variant/50 text-secondary focus:ring-secondary cursor-pointer h-4 w-4"
                    />
                    <span>
                      {language === 'pt' ? 'Guardar estes dados e classificação como novo destino arquivado' : language === 'es' ? 'Guardar estos datos y clasificación como nuevo destino registrado' : 'Save these details and classification as a registered destination'}
                    </span>
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* SECÇÃO 3: Adição de Linhas do Pedido (com FEFO Inteligente) */}
          <div className="space-y-4 pt-4 border-t border-outline-variant/20 bg-surface-container/30 p-5 rounded-xl border border-emerald-600/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                <span className="material-symbols-outlined text-base">medication</span>
                {t.pedidos.section2Title}
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-secondary/10 text-secondary border border-secondary/20">
                <span className="material-symbols-outlined text-[12px]">auto_awesome</span>
                {t.pedidos.fefoSuggested}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              {/* Pull Down 1: Artigo */}
              <div className="lg:col-span-4">
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  {t.pedidos.selectArticle}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={selectedArtigoId}
                    onChange={(e) => {
                      const val = e.target.value;
                      const exactMatch = availableArtigos.find(
                        (art) => art.id.toLowerCase() === val.trim().toLowerCase()
                      );
                      handleSelectArtigo(exactMatch ? exactMatch.id : val);
                    }}
                    placeholder="Código..."
                    className="w-32 sm:w-36 bg-surface-container-lowest border border-emerald-600/50 rounded-lg px-3 py-2 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary shrink-0"
                    title="Introduza diretamente o código do artigo"
                  />
                  <div className="relative flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setArtigoDropdownOpen((o) => !o)}
                      className="w-full min-h-[36px] bg-surface-container-lowest border border-emerald-600/50 rounded-lg px-3 py-1.5 text-xs text-on-surface text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-secondary cursor-pointer"
                    >
                      <span className="whitespace-normal break-words leading-snug line-clamp-3 flex-1">
                        {selectedArtigoId
                          ? (() => {
                              const found = availableArtigos.find((a) => a.id === selectedArtigoId);
                              return found?.descricao
                                ? `${found.codigo} - ${found.descricao}`
                                : selectedArtigoId;
                            })()
                          : `-- ${t.pedidos.selectArticle} --`}
                      </span>
                      <span className="material-symbols-outlined text-sm text-on-surface-variant shrink-0">
                        expand_more
                      </span>
                    </button>
                    {artigoDropdownOpen && (
                      <div className="absolute z-30 mt-1 w-full max-h-60 overflow-y-auto bg-surface-container-lowest border border-emerald-600/50 rounded-lg shadow-lg py-1">
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectArtigo('');
                            setArtigoDropdownOpen(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-on-surface-variant hover:bg-surface-container cursor-pointer"
                        >
                          -- {t.pedidos.selectArticle} --
                        </button>
                        {availableArtigos.map((art) => (
                          <button
                            key={art.id}
                            type="button"
                            onClick={() => {
                              handleSelectArtigo(art.id);
                              setArtigoDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 text-xs hover:bg-surface-container cursor-pointer whitespace-normal break-words leading-snug ${
                              selectedArtigoId === art.id ? 'bg-emerald-50 font-semibold text-emerald-900' : 'text-on-surface'
                            }`}
                          >
                            {art.descricao ? `${art.codigo} - ${art.descricao}` : art.codigo}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Pull Down 2: Lote com indicação FEFO */}
              <div className="lg:col-span-4">
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  {t.pedidos.selectBatch}
                </label>
                <div className="relative">
                  <button
                    type="button"
                    disabled={!selectedArtigoId || availableLotes.length === 0}
                    onClick={() => setLoteDropdownOpen((o) => !o)}
                    className="w-full min-h-[36px] bg-surface-container-lowest border border-emerald-600/50 rounded-lg px-3 py-1.5 text-xs text-on-surface text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-secondary disabled:opacity-50 cursor-pointer"
                  >
                    <span className="whitespace-normal break-words leading-snug line-clamp-3 flex-1">
                      {currentLoteObj
                        ? `${availableLotes.findIndex((l) => l.lote === currentLoteObj.lote) === 0 ? '⭐ [FEFO] ' : ''}${t.common.batch}: ${currentLoteObj.lote} | ${t.common.expiry}: ${formatDate(currentLoteObj.validade)} | ${t.stocks.colStockDisponivel}: ${currentLoteObj.stock} un`
                        : availableLotes.length === 0
                          ? '--'
                          : `-- ${t.common.batch} --`}
                    </span>
                    <span className="material-symbols-outlined text-sm text-on-surface-variant shrink-0">
                      expand_more
                    </span>
                  </button>
                  {loteDropdownOpen && selectedArtigoId && availableLotes.length > 0 && (
                    <div className="absolute z-30 mt-1 w-full max-h-60 overflow-y-auto bg-surface-container-lowest border border-emerald-600/50 rounded-lg shadow-lg py-1">
                      {availableLotes.map((l, index) => (
                        <button
                          key={l.lote}
                          type="button"
                          onClick={() => {
                            setSelectedLote(l.lote || '');
                            setLoteDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs hover:bg-surface-container cursor-pointer whitespace-normal break-words leading-snug ${
                            selectedLote === (l.lote || '') ? 'bg-emerald-50 font-semibold text-emerald-900' : 'text-on-surface'
                          }`}
                        >
                          {index === 0 ? '⭐ [FEFO] ' : ''}{t.common.batch}: {l.lote} | {t.common.expiry}:{' '}
                          {formatDate(l.validade)} | {t.stocks.colStockDisponivel}: {l.stock} un
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Quantidade */}
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-on-surface mb-1 leading-tight whitespace-normal">
                  {t.pedidos.quantity} (Max: {currentLoteObj ? currentLoteObj.stock : 0})
                </label>
                <input
                  type="number"
                  min="1"
                  max={currentLoteObj ? Number(currentLoteObj.stock) : 1}
                  value={quantidade}
                  onChange={(e) => setQuantidade(Number(e.target.value))}
                  disabled={!currentLoteObj}
                  className="w-full bg-surface-container-lowest border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary disabled:opacity-50"
                />
              </div>

              {/* Botão Adicionar Linha */}
              <div className="lg:col-span-2">
                <button
                  type="button"
                  onClick={handleAddLinha}
                  disabled={!currentLoteObj || quantidade <= 0}
                  className="w-full bg-secondary text-on-secondary px-3 py-2 rounded-lg text-xs font-bold hover:bg-secondary/90 transition-colors flex items-center justify-center gap-1 shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">add</span>
                  {t.pedidos.btnAddLine}
                </button>
              </div>
            </div>
          </div>

          {/* SECÇÃO 4: Tabela de Linhas do Pedido */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider">
                {t.historico.colLines} ({linhas.length} {linhas.length === 1 ? 'item' : 'itens'} | {totalUnidades} un {t.common.total.toLowerCase()})
              </h4>
            </div>

            <div className="overflow-x-auto border border-emerald-600/40 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container text-on-surface-variant font-semibold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">{t.pedidos.tableArticle}</th>
                    <th className="py-2.5 px-3">{t.common.description}</th>
                    <th className="py-2.5 px-3">{t.pedidos.tableBatch}</th>
                    <th className="py-2.5 px-3">{t.pedidos.tableExpiry}</th>
                    <th className="py-2.5 px-3 text-right">{t.pedidos.tableQty}</th>
                    <th className="py-2.5 px-3 text-center">{t.pedidos.tableActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10 text-on-surface">
                  {linhas.length > 0 ? (
                    linhas.map((linha, idx) => (
                      <tr key={idx} className="hover:bg-surface-container/30 transition-colors">
                        <td className="py-2.5 px-3 text-on-surface-variant font-mono">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono font-medium">{linha.artigo_id || linha.artigo_codigo || linha.artigo_cli}</td>
                        <td className="py-2.5 px-3 font-medium">{linha.descricao}</td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-secondary">{linha.lote}</td>
                        <td className="py-2.5 px-3 font-mono text-on-surface-variant">
                          {formatDate(linha.validade)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-sm font-bold text-secondary">
                          {linha.quantidade.toLocaleString(language === 'en' ? 'en-GB' : 'pt-PT')}{' '}
                          <span className="text-xs font-normal text-on-surface-variant">un</span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveLinha(idx)}
                            className="text-rose-600 hover:text-rose-800 p-1 rounded hover:bg-rose-50 transition-colors cursor-pointer"
                            title={t.common.delete}
                          >
                            <span className="material-symbols-outlined text-sm">delete</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-on-surface-variant">
                        {t.pedidos.noLinesAdded}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECÇÃO 5: Observações, Anexos & Submissão */}
          <div className="space-y-4 pt-4 border-t border-outline-variant/20">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
              {/* Janela Esquerda (1/2): Observações */}
              <div className="bg-surface-container/20 border border-emerald-600/40 rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-secondary">notes</span>
                    {t.pedidos.notes}
                  </label>
                </div>
                <textarea
                  rows={3}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder={t.pedidos.notesPlaceholder}
                  className="w-full flex-1 bg-surface-container-lowest border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary resize-none"
                />
              </div>

              {/* Janela Direita (1/2): Anexação de Documentos (Storage: Documentos) */}
              <div className="bg-surface-container/20 border border-emerald-600/40 rounded-xl p-4 flex flex-col justify-between space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-secondary uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-secondary">attach_file</span>
                    {language === 'pt'
                      ? 'Anexar Documentos'
                      : language === 'es'
                        ? 'Adjuntar Documentos'
                        : 'Attach Documents'}
                    {anexosFiles.length > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-secondary text-on-secondary">
                        {anexosFiles.length}
                      </span>
                    )}
                  </label>
                  <span className="text-[10px] font-medium text-on-surface-variant bg-surface-container px-2 py-0.5 rounded border border-emerald-600/40">
                    PDF • XLSX/XLS • CSV/TXT • Imagem
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.xlsx,.xls,.csv,.txt,image/*"
                    onChange={handleSelectFiles}
                    className="hidden"
                    id="pedido-anexos-input"
                  />
                  <label
                    htmlFor="pedido-anexos-input"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-secondary/10 text-secondary hover:bg-secondary/20 border border-secondary/30 transition-colors cursor-pointer shrink-0 shadow-2xs"
                  >
                    <span className="material-symbols-outlined text-sm">upload_file</span>
                    {language === 'pt'
                      ? 'Selecionar Ficheiros'
                      : language === 'es'
                        ? 'Seleccionar Archivos'
                        : 'Select Files'}
                  </label>
                </div>

                {anexosFiles.length > 0 ? (
                  <div className="max-h-24 overflow-y-auto space-y-1.5 pr-1">
                    {anexosFiles.map((file, idx) => {
                      const badge = getFileBadge(file.name);
                      return (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 bg-surface-container-lowest border border-emerald-600/40 rounded-lg px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${badge.cls}`}
                            >
                              <span className="material-symbols-outlined text-[12px]">{badge.icon}</span>
                              {badge.label}
                            </span>
                            <span className="font-medium text-on-surface truncate" title={file.name}>
                              {file.name}
                            </span>
                            <span className="text-[10px] text-on-surface-variant font-mono shrink-0">
                              ({formatFileSize(file.size)})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAnexo(idx)}
                            className="text-rose-600 hover:text-rose-800 p-0.5 rounded hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                            title={t.common.delete}
                          >
                            <span className="material-symbols-outlined text-sm">close</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-[11px] text-on-surface-variant/80 italic bg-surface-container-lowest/60 border border-dashed border-emerald-600/40 rounded-lg px-3 py-2 text-center">
                    {language === 'pt'
                      ? 'Nenhum documento anexado ao pedido.'
                      : language === 'es'
                        ? 'Ningún documento adjunto al pedido.'
                        : 'No documents attached to the order.'}
                  </div>
                )}
              </div>
            </div>

            {isManagerOrAdmin && (
              <div className="flex items-center gap-2 pt-1 pb-1">
                <input
                  type="checkbox"
                  id="contabilizar-stock-chk"
                  checked={contabilizarStock}
                  onChange={(e) => setContabilizarStock(e.target.checked)}
                  className="h-4 w-4 rounded border-outline-variant text-primary focus:ring-primary cursor-pointer"
                />
                <label htmlFor="contabilizar-stock-chk" className="text-xs font-semibold text-on-surface cursor-pointer select-none flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm text-primary">inventory_2</span>
                  Contabilizar em Stock
                </label>
                <span className="text-[10px] text-on-surface-variant italic">
                  (Por defeito ativo: o pedido só abate existências se este campo for verdadeiro)
                </span>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={loading || linhas.length === 0}
                className="w-full sm:w-auto bg-primary text-on-primary hover:bg-primary/90 px-6 py-3 rounded-xl text-xs font-bold tracking-wide transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
                    {t.pedidos.btnSubmitting}
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-sm">check_circle</span>
                    {t.pedidos.btnSubmit} ({totalUnidades} un)
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* MODAL: Criar Novo Destino */}
        {showNovoDestinoModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
            <div className="bg-surface-container-lowest border border-emerald-600/50 rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary">add_location_alt</span>
                  <h3 className="text-base font-bold font-headline text-on-surface">{t.pedidos.modalNewDestTitle}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNovoDestinoModal(false)}
                  className="text-on-surface-variant hover:text-on-surface p-1 rounded-lg hover:bg-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">close</span>
                </button>
              </div>

              <p className="text-xs text-on-surface-variant">
                {t.pedidos.modalNewDestDesc}
              </p>

              {novoDestinoFeedback && (
                <div
                  className={`p-3 rounded-lg text-xs font-medium flex items-center gap-2 ${
                    novoDestinoFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  <span className="material-symbols-outlined text-sm">
                    {novoDestinoFeedback.type === 'success' ? 'check_circle' : 'error'}
                  </span>
                  <span>{novoDestinoFeedback.message}</span>
                </div>
              )}

              <form onSubmit={handleCreateNovoDestino} className="space-y-4">
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.pedidos.recipientName} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={novoDestinoForm.nome}
                      onChange={(e) => setNovoDestinoForm({ ...novoDestinoForm, nome: e.target.value })}
                      placeholder="Ex: Farmácia Central de Lisboa / Hospital São João"
                      className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1 flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-secondary">label</span>
                      {t.pedidos.classificaDestino} <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={novoDestinoForm.classifica_destino}
                      onChange={(e) => setNovoDestinoForm({ ...novoDestinoForm, classifica_destino: e.target.value })}
                      className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium cursor-pointer"
                      required
                    >
                      {CLASSIFICACOES_DESTINO.map((cl) => (
                        <option key={cl} value={cl}>
                          {cl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.pedidos.address} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={novoDestinoForm.morada}
                      onChange={(e) => setNovoDestinoForm({ ...novoDestinoForm, morada: e.target.value })}
                      placeholder="Ex: Rua Direita, nº 123, 2º Esq"
                      className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface mb-1">
                        {t.pedidos.postalCode} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={novoDestinoForm.codigo_postal}
                        onChange={(e) => setNovoDestinoForm({ ...novoDestinoForm, codigo_postal: e.target.value })}
                        placeholder="1000-001"
                        className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-on-surface mb-1">
                        {t.pedidos.city} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={novoDestinoForm.localidade}
                        onChange={(e) => setNovoDestinoForm({ ...novoDestinoForm, localidade: e.target.value })}
                        placeholder="Lisboa"
                        className="w-full max-w-[calc(100%-190px)] bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface mb-1">{t.pedidos.modalNif} (Opcional)</label>
                      <input
                        type="text"
                        value={novoDestinoForm.nif}
                        onChange={(e) => setNovoDestinoForm({ ...novoDestinoForm, nif: e.target.value })}
                        placeholder="500000000"
                        className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-on-surface mb-1">{t.pedidos.modalPhone} (Opcional)</label>
                      <input
                        type="text"
                        value={novoDestinoForm.telefone}
                        onChange={(e) => setNovoDestinoForm({ ...novoDestinoForm, telefone: e.target.value })}
                        placeholder="210000000"
                        className="w-full bg-surface-container border border-emerald-600/50 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-outline-variant/20">
                  <button
                    type="button"
                    onClick={() => setShowNovoDestinoModal(false)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-emerald-600/40 transition-colors cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={novoDestinoLoading}
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-secondary text-on-secondary hover:bg-secondary/90 transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {novoDestinoLoading ? (
                      <>
                        <span className="material-symbols-outlined animate-spin text-sm">progress_activity</span>
                        {t.common.loading}
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-sm">save</span>
                        {t.pedidos.modalSaveDest}
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
