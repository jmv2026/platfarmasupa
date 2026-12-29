'use client';

import { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/lib/i18n/context';
import {
  UserProfile,
  Client,
  Artigo,
  UserRole,
  TipoArtigo,
  TipoArmazenamento,
  TipoCliente,
  Armazem,
  Tempo,
  TIPO_ARMAZENAMENTO_LABELS,
  ID_TIPO_ARTIGO_MAP,
  TIPO_ARTIGO_ID_MAP,
} from '@/lib/supabase/types';
import type { MovimentoWithDetails } from './importacao-movimentos-tab';
import type { LogItem } from './log-tab';
import {
  criarUtilizadorAction,
  atualizarUtilizadorAction,
  criarClienteAction,
  atualizarTemposClienteAction,
  criarArtigoAction,
  registarTodosArtigosStockAction,
  criarArtigosAPartirMovimentosLinhasAction,
  atualizarArtigoAction,
  eliminarArtigoAction,
  limparArtigosAction,
  enviarEmailTesteConfigAction,
  guardarConfiguracaoAction,
  enviarEmailTesteTemplateAction,
} from './actions';

const ImportacaoMovimentosTab = dynamic(() => import('./importacao-movimentos-tab'));
const ImportacaoErpTab = dynamic(() => import('./importacao-erp-tab'));
const ImportacaoArtigosCard = dynamic(() => import('./importacao-artigos-card'));
const ImportacaoTransporteTab = dynamic(() => import('./importacao-transporte-tab'));
const ImportacaoStockTab = dynamic(() => import('./importacao-stock-tab'));
const LogTab = dynamic(() => import('./log-tab'));

export interface ServerEmailConfig {
  fromEmail: string;
  apiKeyConfigured: boolean;
  apiKeyMasked: string;
  notificationEmail: string;
  supervisaoEmail: string;
}

export type ConfigTab =
  | 'utilizadores'
  | 'clientes'
  | 'artigos'
  | 'validades'
  | 'tempo_entrega'
  | 'movimentos'
  | 'erp'
  | 'stocks'
  | 'email'
  | 'transporte'
  | 'log'
  | 'reset_password';

interface ConfiguracaoTabsProps {
  users: UserProfile[];
  clients: Client[];
  artigos: Artigo[];
  initialMovimentos?: MovimentoWithDetails[];
  armazens?: Armazem[];
  tempos?: Tempo[];
  serverEmailConfig?: ServerEmailConfig;
  trackingData?: any[];
  templateEmailRecipients?: string;
  logs?: LogItem[];
  inactivityMinutes?: number;
  stockAtual?: any[];
}

export default function ConfiguracaoTabs({
  users,
  clients,
  artigos,
  initialMovimentos = [],
  armazens = [],
  tempos = [],
  serverEmailConfig,
  trackingData = [],
  templateEmailRecipients = '',
  logs = [],
  inactivityMinutes = 60,
  stockAtual = [],
}: ConfiguracaoTabsProps) {
  const router = useRouter();
  const { t, language } = useLanguage();
  const [activeTab, setActiveTab] = useState<ConfigTab>('utilizadores');
  const [resetTargetUserId, setResetTargetUserId] = useState<string>('');
  const [resetNewPassword, setResetNewPassword] = useState<string>('');
  const [isResettingPassword, setIsResettingPassword] = useState<boolean>(false);
  const [visitedTabs, setVisitedTabs] = useState<Set<ConfigTab>>(() => new Set(['utilizadores']));

  const handleSelectTab = (tab: ConfigTab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  };

  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Estados Formulário Utilizador
  const [userFullName, setUserFullName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('123456');
  const [userRole, setUserRole] = useState<UserRole>('user1');
  const [userEmpresa, setUserEmpresa] = useState('');
  const [userClientId, setUserClientId] = useState<string>('');
  const [userIdioma, setUserIdioma] = useState<'PT' | 'EN' | 'ES'>('PT');
  const [userAtivo, setUserAtivo] = useState(true);

  // Estados Aba Email & Teste
  const [testEmailTarget, setTestEmailTarget] = useState('jccmmelo@gmail.com, joao.melo@sermail.pt');
  const [testEmailLoading, setTestEmailLoading] = useState(false);
  const [testEmailFeedback, setTestEmailFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
    recipients?: string[];
    delivered?: string[];
    details?: string;
  } | null>(null);

  // Estados Aba Email: Destinatários do Ficheiro Excel (Template de Pedidos)
  const [templateEmails, setTemplateEmails] = useState(templateEmailRecipients || '');
  const [savingTemplateEmails, setSavingTemplateEmails] = useState(false);
  const [templateEmailsFeedback, setTemplateEmailsFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [sendingTemplateTest, setSendingTemplateTest] = useState(false);
  const [templateTestFeedback, setTemplateTestFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (templateEmailRecipients) {
      setTemplateEmails(templateEmailRecipients);
    }
  }, [templateEmailRecipients]);

  // Estados Formulário Cliente
  const [clientName, setClientName] = useState('');
  const [clientSigla, setClientSigla] = useState('');
  const [clientTipoCliente, setClientTipoCliente] = useState<TipoCliente>('SF');
  const [clientPrimavera, setClientPrimavera] = useState('');
  const [clientNif, setClientNif] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientTelefone, setClientTelefone] = useState('');
  const [clientMorada, setClientMorada] = useState('');
  const [clientCodPostal, setClientCodPostal] = useState('');
  const [clientLocalidade, setClientLocalidade] = useState('');
  const [clientAtivo, setClientAtivo] = useState(true);

  // Estados Tempos do Formulário do Cliente (Padrão: VAL = 180, EXP = 60)
  const [clientValMh, setClientValMh] = useState<number>(180);
  const [clientExpMh, setClientExpMh] = useState<number>(60);
  const [clientValMv, setClientValMv] = useState<number>(180);
  const [clientExpMv, setClientExpMv] = useState<number>(60);
  const [clientValDm, setClientValDm] = useState<number>(180);
  const [clientExpDm, setClientExpDm] = useState<number>(60);
  const [clientValDc, setClientValDc] = useState<number>(180);
  const [clientExpDc, setClientExpDc] = useState<number>(60);
  const [clientValSa, setClientValSa] = useState<number>(180);
  const [clientExpSa, setClientExpSa] = useState<number>(60);

  // Estados Modal Edição de Tempos de Cliente Existente
  const [temposList, setTemposList] = useState<Tempo[]>(tempos || []);
  const [editingClient, setEditingClient] = useState<{ client: Client; tempo?: Tempo } | null>(null);
  const [editValMh, setEditValMh] = useState<number>(180);
  const [editExpMh, setEditExpMh] = useState<number>(60);
  const [editValMv, setEditValMv] = useState<number>(180);
  const [editExpMv, setEditExpMv] = useState<number>(60);
  const [editValDm, setEditValDm] = useState<number>(180);
  const [editExpDm, setEditExpDm] = useState<number>(60);
  const [editValDc, setEditValDc] = useState<number>(180);
  const [editExpDc, setEditExpDc] = useState<number>(60);
  const [editValSa, setEditValSa] = useState<number>(180);
  const [editExpSa, setEditExpSa] = useState<number>(60);
  const [savingTemposLoading, setSavingTemposLoading] = useState<boolean>(false);

  useEffect(() => {
    setTemposList(tempos || []);
  }, [tempos]);

  // Handler: Abrir Modal de Edição de Tempos
  const handleOpenEditTempos = (client: Client, tempo?: Tempo) => {
    setEditingClient({ client, tempo });
    setEditValMh(tempo?.VAL_MH ?? 180);
    setEditExpMh(tempo?.EXP_MH ?? 60);
    setEditValMv(tempo?.VAL_MV ?? 180);
    setEditExpMv(tempo?.EXP_MV ?? 60);
    setEditValDm(tempo?.VAL_DM ?? 180);
    setEditExpDm(tempo?.EXP_DM ?? 60);
    setEditValDc(tempo?.VAL_DC ?? 180);
    setEditExpDc(tempo?.EXP_DC ?? 60);
    setEditValSa(tempo?.VAL_SA ?? 180);
    setEditExpSa(tempo?.EXP_SA ?? 60);
  };

  // Handler: Gravar Tempos Editados no Modal
  const handleSaveEditingTempos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    setSavingTemposLoading(true);
    setFeedback(null);
    try {
      const res = await atualizarTemposClienteAction({
        id_cliente: editingClient.client.id,
        sigla: editingClient.client.sigla,
        tempos: {
          VAL_MH: editValMh,
          EXP_MH: editExpMh,
          VAL_MV: editValMv,
          EXP_MV: editExpMv,
          VAL_DM: editValDm,
          EXP_DM: editExpDm,
          VAL_DC: editValDc,
          EXP_DC: editExpDc,
          VAL_SA: editValSa,
          EXP_SA: editExpSa,
        },
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `${language === 'pt' ? 'Tempos de armazém para' : language === 'es' ? 'Tiempos de almacén para' : 'Warehouse times for'} [${editingClient.client.sigla}] ${language === 'pt' ? 'atualizados com sucesso!' : language === 'es' ? 'actualizados con éxito!' : 'updated successfully!'}`,
        });
        if (res.tempos) {
          setTemposList((prev) => [
            res.tempos as Tempo,
            ...prev.filter((t) => t.id_cliente !== editingClient.client.id),
          ]);
        }
        setEditingClient(null);
        router.refresh();
      } else {
        setFeedback({ type: 'error', message: res.error || t.common.error });
      }
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : t.common.error });
    } finally {
      setSavingTemposLoading(false);
    }
  };

  // Estados Formulário Artigo
  const [artigosList, setArtigosList] = useState<Artigo[]>(artigos);
  const [artigoCodigo, setArtigoCodigo] = useState('');
  const [artigoClienteId, setArtigoClienteId] = useState('');

  // Artigos em stock que ainda não estão registados na tabela artigos
  const [isRegisteringAllArtigos, setIsRegisteringAllArtigos] = useState(false);
  const [isSyncingArtigosMovimentos, setIsSyncingArtigosMovimentos] = useState(false);
  const [editingArtigo, setEditingArtigo] = useState<Artigo | null>(null);
  const [savingEditArtigo, setSavingEditArtigo] = useState(false);
  const [editingUser, setEditingUser] = useState<(UserProfile & { password?: string }) | null>(null);
  const [savingEditUser, setSavingEditUser] = useState(false);
  const [artigosClienteFilter, setArtigosClienteFilter] = useState<string>('todos');
  const [artigosSearchTerm, setArtigosSearchTerm] = useState<string>('');

  const artigosEmFaltaNoStock = useMemo(() => {
    const existingSet = new Set<string>();
    artigosList.forEach((a) => {
      if (a.artigo_cli) existingSet.add(String(a.artigo_cli).trim().toLowerCase());
      if (a.artigo_id) existingSet.add(String(a.artigo_id).trim().toLowerCase());
    });

    const cliPrimaveraById = new Map<string, string>();
    const cliPrimaveraBySigla = new Map<string, string>();
    (clients || []).forEach((c) => {
      const prim = String(c.cli_primavera || '').trim() || '0000';
      if (c.id) cliPrimaveraById.set(c.id, prim);
      if (c.sigla) cliPrimaveraBySigla.set(c.sigla.trim().toUpperCase(), prim);
    });

    const missingMap = new Map<
      string,
      {
        cliente_id: string;
        cliente_sigla: string;
        artigo_id: string;
        artigo_cli: string;
        descricao: string;
        stockTotal: number;
      }
    >();

    (Array.isArray(stockAtual) ? stockAtual : []).forEach((s: any) => {
      const cod = String(s.artigo_id || '').trim();
      if (!cod) return;
      const cli = String(s.artigo_cli || '').trim();
      if (existingSet.has(cod.toLowerCase()) || (cli && existingSet.has(cli.toLowerCase()))) {
        return;
      }
      const key = `${s.cliente_id || s.cliente_sigla || ''}__${cod.toLowerCase()}`;
      const existing = missingMap.get(key);
      if (!existing) {
        const prefixo =
          (s.cliente_id && cliPrimaveraById.get(s.cliente_id)) ||
          (s.cliente_sigla && cliPrimaveraBySigla.get(String(s.cliente_sigla).trim().toUpperCase())) ||
          '0000';
        missingMap.set(key, {
          cliente_id: s.cliente_id || '',
          cliente_sigla: s.cliente_sigla || '-',
          artigo_id: cod,
          artigo_cli: `${prefixo}-${cod}`,
          descricao: s.descricao || '',
          stockTotal: Number(s.stock) || 0,
        });
      } else {
        existing.stockTotal += Number(s.stock) || 0;
        if (!existing.descricao && s.descricao) existing.descricao = s.descricao;
      }
    });

    return Array.from(missingMap.values())
      .filter((item) => {
        if (artigosClienteFilter === 'todos') return true;
        const selectedClient = clients.find((c) => c.id === artigosClienteFilter);
        if (!selectedClient) return true;
        return (
          item.cliente_id === selectedClient.id ||
          item.cliente_sigla.toUpperCase() === selectedClient.sigla.toUpperCase()
        );
      })
      .sort((a, b) =>
        a.cliente_sigla.localeCompare(b.cliente_sigla) || a.artigo_id.localeCompare(b.artigo_id)
      );
  }, [stockAtual, artigosList, clients, artigosClienteFilter]);

  const filteredArtigosList = useMemo(() => {
    let list = artigosList;
    if (artigosClienteFilter !== 'todos') {
      const selectedClient = clients.find((c) => c.id === artigosClienteFilter);
      if (selectedClient) {
        const prim = String(selectedClient.cli_primavera || '').trim();
        list = list.filter((a) => {
          if (prim && a.cli_primavera && String(a.cli_primavera).trim() === prim) return true;
          if (prim && a.artigo_cli && String(a.artigo_cli).startsWith(`${prim}-`)) return true;
          return false;
        });
      }
    }
    const q = artigosSearchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) =>
      [
        a.artigo_cli,
        a.artigo_id,
        a.descricao,
        a.familia,
        a.subfamilia,
        a.id_tipo_artigo,
        a.tipo_armazenamento,
        a.cli_primavera,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [artigosList, clients, artigosClienteFilter, artigosSearchTerm]);
  const [artigoDescricao, setArtigoDescricao] = useState('');
  const [artigoTipo, setArtigoTipo] = useState<TipoArtigo>('MH');
  const [artigoArmazenamento, setArtigoArmazenamento] = useState<TipoArmazenamento>('TC');
  const [artigoPva, setArtigoPva] = useState('');
  const [artigoLote, setArtigoLote] = useState(true);
  const [artigoSerie, setArtigoSerie] = useState(false);
  const [artigoAtivo, setArtigoAtivo] = useState(true);
  const [showNovoArtigoForm, setShowNovoArtigoForm] = useState(false);
  const [confirmClearArtigosModal, setConfirmClearArtigosModal] = useState(false);
  const [clearingArtigosLoading, setClearingArtigosLoading] = useState(false);

  // Estados Aba Validades
  const [validadesSearch, setValidadesSearch] = useState('');

  useEffect(() => {
    setArtigosList(artigos);
  }, [artigos]);

  // Handler: Submeter Novo Utilizador
  const handleSubmitUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
    try {
      const res = await criarUtilizadorAction({
        email: userEmail,
        password: userPassword,
        full_name: userFullName,
        role: userRole,
        empresa: userEmpresa || (userRole === 'admin' || userRole === 'gestor' ? 'Sermail, Logística Integrada Lda' : 'Cliente Farma'),
        cliente_id: userRole.startsWith('user') ? userClientId || null : null,
        idioma: userIdioma,
        ativo: userAtivo,
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `${language === 'pt' ? 'Utilizador' : language === 'es' ? 'Usuario' : 'User'} ${userEmail} ${language === 'pt' ? 'criado com sucesso!' : language === 'es' ? 'creado con éxito!' : 'created successfully!'}`,
        });
        setUserFullName('');
        setUserEmail('');
        setUserPassword('123456');
        setUserRole('user1');
        setUserEmpresa('');
        setUserClientId('');
        setUserIdioma('PT');
        router.refresh();
      } else {
        setFeedback({ type: 'error', message: res.error || t.common.error });
      }
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : t.common.error });
    } finally {
      setLoading(false);
    }
  };

  // Handler: Submeter Novo Cliente
  const handleSubmitClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
    try {
      const res = await criarClienteAction({
        name: clientName,
        sigla: clientSigla,
        tipo_cliente: clientTipoCliente,
        cli_primavera: clientPrimavera || undefined,
        nif: clientNif || undefined,
        email: clientEmail || undefined,
        telefone: clientTelefone || undefined,
        morada: clientMorada || undefined,
        cod_postal: clientCodPostal || undefined,
        localidade: clientLocalidade || undefined,
        ativo: clientAtivo,
        tempos: {
          VAL_MH: clientValMh,
          EXP_MH: clientExpMh,
          VAL_MV: clientValMv,
          EXP_MV: clientExpMv,
          VAL_DM: clientValDm,
          EXP_DM: clientExpDm,
          VAL_DC: clientValDc,
          EXP_DC: clientExpDc,
          VAL_SA: clientValSa,
          EXP_SA: clientExpSa,
        },
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `${t.common.client} [${res.client?.sigla}] ${res.client?.name} ${language === 'pt' ? 'criado com sucesso!' : language === 'es' ? 'creado con éxito!' : 'created successfully!'}`,
        });
        setClientName('');
        setClientSigla('');
        setClientTipoCliente('SF');
        setClientPrimavera('');
        setClientNif('');
        setClientEmail('');
        setClientTelefone('');
        setClientMorada('');
        setClientCodPostal('');
        setClientLocalidade('');
        setClientValMh(180);
        setClientExpMh(60);
        setClientValMv(180);
        setClientExpMv(60);
        setClientValDm(180);
        setClientExpDm(60);
        setClientValDc(180);
        setClientExpDc(60);
        setClientValSa(180);
        setClientExpSa(60);
        router.refresh();
      } else {
        setFeedback({ type: 'error', message: res.error || t.common.error });
      }
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : t.common.error });
    } finally {
      setLoading(false);
    }
  };

  // Handler: Submeter Novo Artigo
  const handleSubmitArtigo = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
    try {
      const selectedCli = clients.find((c) => c.id === artigoClienteId);
      const cliPrefix = selectedCli?.cli_primavera?.trim() || selectedCli?.sigla?.trim() || '';
      const computedArtigoCli = cliPrefix && artigoCodigo ? `${cliPrefix}-${artigoCodigo}` : artigoCodigo;

      const res = await criarArtigoAction({
        artigo_id: artigoCodigo,
        artigo_cli: computedArtigoCli,
        descricao: artigoDescricao,
        id_tipo_artigo: TIPO_ARTIGO_ID_MAP[artigoTipo],
        tipo_armazenamento: artigoArmazenamento,
        tratamento_lote: artigoLote,
        tratamento_serie: artigoSerie,
        pva: artigoPva ? parseFloat(artigoPva) : 0.00,
        ativo: artigoAtivo,
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `${language === 'pt' ? 'Artigo' : language === 'es' ? 'Artículo' : 'Article'} [${res.artigo?.artigo_id}] ${res.artigo?.descricao} ${language === 'pt' ? 'criado com sucesso!' : language === 'es' ? 'creado con éxito!' : 'created successfully!'}`,
        });
        if (res.artigo) {
          setArtigosList((prev) => [res.artigo as Artigo, ...prev.filter((a) => a.artigo_id !== res.artigo!.artigo_id)]);
        }
        setArtigoCodigo('');
        setArtigoDescricao('');
        setArtigoTipo('MH');
        setArtigoArmazenamento('TC');
        setArtigoPva('');
        setArtigoLote(true);
        setArtigoSerie(false);
        setShowNovoArtigoForm(false);
        router.refresh();
      } else {
        setFeedback({ type: 'error', message: res.error || t.common.error });
      }
    } catch (err: unknown) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : t.common.error });
    } finally {
      setLoading(false);
    }
  };

  // Handler: Limpar Catálogo de Artigos
  const handleClearArtigos = async () => {
    setClearingArtigosLoading(true);
    setFeedback(null);
    try {
      const res = await limparArtigosAction();
      if (res.success) {
        setArtigosList([]);
        setFeedback({
          type: 'success',
          message:
            language === 'pt'
              ? `Tabela de artigos limpa com sucesso.${res.count !== undefined ? ` (${res.count} registos eliminados)` : ''}`
              : language === 'es'
              ? `Catálogo de artículos vaciado con éxito.${res.count !== undefined ? ` (${res.count} registros eliminados)` : ''}`
              : `Article catalog cleared successfully.${res.count !== undefined ? ` (${res.count} records deleted)` : ''}`,
        });
        setConfirmClearArtigosModal(false);
        router.refresh();
      } else {
        setFeedback({ type: 'error', message: res.error || t.common.error });
        setConfirmClearArtigosModal(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setFeedback({ type: 'error', message: msg });
      setConfirmClearArtigosModal(false);
    } finally {
      setClearingArtigosLoading(false);
    }
  };

  // Handler: Emitir Email de Teste para o Administrador
  const handleSendTestEmail = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTestEmailLoading(true);
    setTestEmailFeedback(null);

    try {
      const res = await enviarEmailTesteConfigAction(testEmailTarget);
      if (res.success) {
        const dests = res.delivered && res.delivered.length > 0 ? res.delivered.join(', ') : testEmailTarget;
        setTestEmailFeedback({
          type: res.failed && res.failed.length > 0 ? 'warning' : 'success',
          message: `${language === 'pt' ? 'Email de teste processado via Resend! Entregue com sucesso a:' : language === 'es' ? '¡Email de prueba procesado via Resend! Entregado a:' : 'Test email processed via Resend! Successfully delivered to:'} ${dests}`,
          recipients: res.recipients || [testEmailTarget],
          delivered: res.delivered,
          details: res.details,
        });
      } else {
        setTestEmailFeedback({
          type: 'error',
          message: res.error || (language === 'pt' ? 'Aviso durante o envio do email de teste.' : language === 'es' ? 'Aviso durante el envío del email de prueba.' : 'Notice during test email dispatch.'),
          recipients: res.recipients,
          details: res.details || 'Verifique se a chave RESEND_API_KEY está configurada no ficheiro .env.local.',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setTestEmailFeedback({
        type: 'error',
        message: msg,
      });
    } finally {
      setTestEmailLoading(false);
    }
  };

  // Handler: Guardar Endereços de Email do Template de Pedidos
  const handleSaveTemplateEmails = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingTemplateEmails(true);
    setTemplateEmailsFeedback(null);

    try {
      const res = await guardarConfiguracaoAction(
        'email_template_pedidos_destinatarios',
        templateEmails
      );

      if (res.success) {
        setTemplateEmailsFeedback({
          type: 'success',
          message:
            language === 'pt'
              ? 'Destinatários do template de pedidos guardados com sucesso!'
              : language === 'es'
              ? '¡Destinatarios de la plantilla de pedidos guardados con éxito!'
              : 'Order template email recipients saved successfully!',
        });
        router.refresh();
      } else {
        setTemplateEmailsFeedback({
          type: 'error',
          message: res.error || t.common.error,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setTemplateEmailsFeedback({ type: 'error', message: msg });
    } finally {
      setSavingTemplateEmails(false);
    }
  };

  // Handler: Emitir Email de Teste com o Template de Pedidos (Excel)
  const handleSendTemplateTestEmail = async () => {
    setSendingTemplateTest(true);
    setTemplateTestFeedback(null);

    try {
      const res = await enviarEmailTesteTemplateAction(templateEmails);
      if (res.success) {
        const dests =
          res.recipients && res.recipients.length > 0 ? res.recipients.join(', ') : templateEmails;
        setTemplateTestFeedback({
          type: 'success',
          message:
            language === 'pt'
              ? `Email de teste com ficheiro Excel Template-Pedidos enviado com sucesso para: ${dests}`
              : language === 'es'
              ? `Email de prueba con archivo Excel Template-Pedidos enviado con éxito a: ${dests}`
              : `Test email with Template-Pedidos Excel file successfully sent to: ${dests}`,
        });
      } else {
        setTemplateTestFeedback({
          type: 'error',
          message: res.error || 'Falha ao enviar o email de teste do template de pedidos.',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t.common.error;
      setTemplateTestFeedback({ type: 'error', message: msg });
    } finally {
      setSendingTemplateTest(false);
    }
  };

  const isClientRole = userRole === 'user1' || userRole === 'user2' || userRole === 'user3';

  return (
    <main className="w-full px-3 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
      {/* Banner Topo */}
      <div className="min-h-12 py-2 bg-primary-container text-on-primary rounded-xl px-4 sm:px-5 flex items-center shadow-xs relative overflow-hidden">
        <div className="relative z-10 flex flex-wrap items-center gap-2 sm:gap-6 lg:gap-8 w-full min-w-0">
          <h1 className="text-base sm:text-lg font-bold font-headline leading-tight sm:whitespace-nowrap text-white shrink-0">
            {t.configuracao.bannerTitle}
          </h1>
          <p className="text-xs sm:text-sm text-lime-300 font-medium truncate hidden sm:block">
            {t.configuracao.bannerSubtitle}
          </p>
        </div>
      </div>

      <div className="space-y-6">
        {/* Abas de Navegação */}
        <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-2 shadow-sm flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              handleSelectTab('utilizadores');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'utilizadores'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">group</span>
            {t.configuracao.tabUsers}
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('clientes');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'clientes'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">corporate_fare</span>
            {t.configuracao.tabClients}
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('artigos');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'artigos'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">medication</span>
            {t.configuracao.tabArticles}
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('validades');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'validades'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">event_available</span>
            {t.configuracao.tabValidades}
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('tempo_entrega');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'tempo_entrega'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">factory</span>
            Lead Time
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('movimentos');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'movimentos'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">sync_alt</span>
            {t.configuracao.tabMovements}
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('erp');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'erp'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">hub</span>
            ERP
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('stocks');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'stocks'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">inventory_2</span>
            {t.configuracao.tabStocks}
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('transporte');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'transporte'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">local_shipping</span>
            Transporte
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('email');
              setFeedback(null);
              setTestEmailFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'email'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">mail</span>
            {t.configuracao.tabEmail}
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('log');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'log'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">history_edu</span>
            Log
          </button>

          <button
            type="button"
            onClick={() => {
              handleSelectTab('reset_password');
              setFeedback(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeTab === 'reset_password'
                ? 'bg-secondary text-on-secondary shadow-md'
                : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
              }`}
          >
            <span className="material-symbols-outlined text-base">lock_reset</span>
            Reset Password
          </button>
        </div>

        {/* Feedback Toast */}
        {feedback && (
          <div
            className={`p-4 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2.5 transition-all ${feedback.type === 'success'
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

        {/* ========================================================================= */}
        {/* ABA 1: UTILIZADORES */}
        {/* ========================================================================= */}
        {visitedTabs.has('utilizadores') && (
          <div className={activeTab === 'utilizadores' ? 'block space-y-8' : 'hidden'}>
            {/* Formulário Novo Utilizador */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 sm:p-8 shadow-sm">
              <h3 className="text-base font-bold font-headline text-on-surface mb-1 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">person_add</span>
                {t.configuracao.addUser}
              </h3>
              <p className="text-xs text-on-surface-variant mb-6">
                {language === 'pt' ? 'Registe credenciais de acesso e atribua perfis regulamentares (Admin, Gestor ou Utilizador de Cliente).' : language === 'es' ? 'Registre credenciales de acceso y asigne perfiles (Admin, Gestor o Usuario de Cliente).' : 'Register access credentials and assign roles (Admin, Manager, or Client User).'}
              </p>

              <form onSubmit={handleSubmitUser} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.userFullName} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={userFullName}
                      onChange={(e) => setUserFullName(e.target.value)}
                      placeholder="Ex: Dr. António Silva"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.userEmail} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="email"
                      value={userEmail}
                      onChange={(e) => setUserEmail(e.target.value)}
                      placeholder="exemplo@sermail.pt"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.userPassword} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={userPassword}
                      onChange={(e) => setUserPassword(e.target.value)}
                      placeholder="Mínimo 6 carateres"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.userRole} <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={userRole}
                      onChange={(e) => setUserRole(e.target.value as UserRole)}
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium"
                      required
                    >
                      <option value="admin">Administrador (Acesso Total)</option>
                      <option value="gestor">Gestor Sermail (Operações Transversais)</option>
                      <option value="user1">Utilizador Cliente Nível 1 (Gestão Avançada)</option>
                      <option value="user2">Utilizador Cliente Nível 2 (Operacional)</option>
                      <option value="user3">Utilizador Cliente Nível 3 (Apenas Leitura)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.userCompany}
                    </label>
                    <input
                      type="text"
                      value={userEmpresa}
                      onChange={(e) => setUserEmpresa(e.target.value)}
                      placeholder="Ex: Sermail, Logística Integrada Lda"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.userClientAssoc} {isClientRole && <span className="text-rose-600">*</span>}
                    </label>
                    <select
                      value={userClientId}
                      onChange={(e) => setUserClientId(e.target.value)}
                      disabled={!isClientRole}
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary disabled:opacity-50"
                      required={isClientRole}
                    >
                      <option value="">-- {t.stocks.filterClient} --</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          [{c.sigla}] {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {language === 'pt' ? 'Idioma Predefinido' : language === 'es' ? 'Idioma Predeterminado' : 'Default Language'} <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={userIdioma}
                      onChange={(e) => setUserIdioma(e.target.value as 'PT' | 'EN' | 'ES')}
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium"
                      required
                    >
                      <option value="PT">PT - Português</option>
                      <option value="ES">ES - Español</option>
                      <option value="EN">EN - English</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-outline-variant/20">
                  <label className="flex items-center gap-2 text-xs text-on-surface font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={userAtivo}
                      onChange={(e) => setUserAtivo(e.target.checked)}
                      className="rounded text-secondary focus:ring-secondary w-4 h-4"
                    />
                    <span>{t.configuracao.userActive}</span>
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className="bg-secondary text-on-secondary hover:bg-secondary/90 px-5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm">person_add</span>
                    {loading ? t.common.loading : t.configuracao.addUser}
                  </button>
                </div>
              </form>
            </div>

            {/* Tabela de Utilizadores Existentes */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 shadow-sm">
              <h3 className="text-base font-bold font-headline text-on-surface mb-4 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">badge</span>
                {t.configuracao.tabUsers} ({users.length})
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container/60 text-on-surface-variant font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 rounded-l-lg">{t.configuracao.userFullName}</th>
                      <th className="py-2.5 px-3">{t.configuracao.userEmail}</th>
                      <th className="py-2.5 px-3">{t.configuracao.userRole}</th>
                      <th className="py-2.5 px-3">{t.configuracao.userCompany}</th>
                      <th className="py-2.5 px-3">Idioma</th>
                      <th className="py-2.5 px-3">{t.common.status}</th>
                      <th className="py-2.5 px-3 text-right rounded-r-lg">{t.common.date}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/10 text-on-surface">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-surface-container/30 transition-colors">
                        <td className="py-3 px-3 font-semibold">
                          <button
                            type="button"
                            onClick={() => setEditingUser({ ...u, password: '' })}
                            className="text-left text-primary hover:underline cursor-pointer font-semibold"
                            title="Clique para editar utilizador"
                          >
                            {u.full_name || 'Utilizador Farma'}
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono text-on-surface-variant">{u.email}</td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase ${u.role === 'admin'
                                ? 'bg-rose-100 text-rose-800'
                                : u.role === 'gestor'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-indigo-100 text-indigo-800'
                              }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-on-surface-variant">{u.empresa || 'Sermail'}</td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {(u.idioma || 'PT').toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`inline-flex items-center gap-1 font-medium ${u.ativo ? 'text-emerald-700' : 'text-slate-500'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${u.ativo ? 'bg-emerald-500' : 'bg-slate-400'}`}></span>
                            {u.ativo ? t.common.active : t.common.inactive}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-on-surface-variant">
                          {u.created_at ? new Date(u.created_at).toLocaleDateString(language === 'en' ? 'en-GB' : 'pt-PT') : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {editingUser && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 w-full max-w-lg shadow-xl space-y-4">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
                    <h4 className="text-base font-bold text-on-surface flex items-center gap-2">
                      <span className="material-symbols-outlined text-sermail-green">manage_accounts</span>
                      Editar Utilizador ({editingUser.full_name || editingUser.email})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">Nome Completo</label>
                      <input
                        type="text"
                        value={editingUser.full_name || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, full_name: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">Email</label>
                      <input
                        type="email"
                        value={editingUser.email}
                        onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Perfil</label>
                      <select
                        value={editingUser.role}
                        onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as UserRole })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="user">user</option>
                        <option value="gestor">gestor</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Cliente Associado</label>
                      <select
                        value={editingUser.cliente_id || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, cliente_id: e.target.value || null })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="">Sem cliente</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.sigla} - {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Nova Password (deixar em branco para manter a atual)
                      </label>
                      <input
                        type="password"
                        value={editingUser.password || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2 pt-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingUser.ativo)}
                          onChange={(e) => setEditingUser({ ...editingUser, ativo: e.target.checked })}
                        />
                        <span>Utilizador Ativo</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={savingEditUser}
                      onClick={async () => {
                        setSavingEditUser(true);
                        try {
                          const res = await atualizarUtilizadorAction({
                            id: editingUser.id,
                            full_name: editingUser.full_name || '',
                            email: editingUser.email,
                            role: editingUser.role,
                            cliente_id: editingUser.cliente_id || null,
                            ativo: Boolean(editingUser.ativo),
                            password: editingUser.password || undefined,
                          });
                          if (res.success && res.user) {
                            setEditingUser(null);
                            router.refresh();
                          } else if (res.error) {
                            alert(res.error);
                          }
                        } finally {
                          setSavingEditUser(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-sermail-green hover:bg-sermail-green-dark text-white cursor-pointer disabled:opacity-50"
                    >
                      {savingEditUser ? 'A guardar...' : 'Guardar Alterações'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA TRANSPORTE */}
        {/* ========================================================================= */}
        {visitedTabs.has('transporte') && (
          <div className={activeTab === 'transporte' ? 'block' : 'hidden'}>
            <ImportacaoTransporteTab trackingData={trackingData} />
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA 2: CLIENTES */}
        {/* ========================================================================= */}
        {visitedTabs.has('clientes') && (
          <div className={activeTab === 'clientes' ? 'block space-y-8' : 'hidden'}>
            {/* Formulário Novo Cliente */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 sm:p-8 shadow-sm">
              <h3 className="text-base font-bold font-headline text-on-surface mb-1 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">add_business</span>
                {t.configuracao.addClient}
              </h3>
              <p className="text-xs text-on-surface-variant mb-6">
                {language === 'pt' ? 'Registe um novo cliente proprietário de stock. A sigla regulamentar deve ter no máximo 4 carateres.' : language === 'es' ? 'Registre un nuevo cliente propietario de stock. La sigla debe tener un máximo de 4 caracteres.' : 'Register a new stock-owning client. The acronym must have a maximum of 4 characters.'}
              </p>

              <form onSubmit={handleSubmitClient} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientName} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Ex: Laboratórios BIAL SA"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientSigla} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={clientSigla}
                      onChange={(e) => setClientSigla(e.target.value.toUpperCase())}
                      placeholder="BIAL"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono font-bold uppercase tracking-wider"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientTipoCliente} <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={clientTipoCliente}
                      onChange={(e) => setClientTipoCliente(e.target.value as TipoCliente)}
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium"
                    >
                      <option value="SF">{t.configuracao.tipoClienteSf}</option>
                      <option value="CF">{t.configuracao.tipoClienteCf}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientPrimaveraCode}
                    </label>
                    <input
                      type="text"
                      value={clientPrimavera}
                      onChange={(e) => setClientPrimavera(e.target.value)}
                      placeholder="Ex: C0001 / BIAL"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientNif}
                    </label>
                    <input
                      type="text"
                      value={clientNif}
                      onChange={(e) => setClientNif(e.target.value)}
                      placeholder="501234567"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientEmail}
                    </label>
                    <input
                      type="email"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="contacto@bial.com"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientPhone}
                    </label>
                    <input
                      type="text"
                      value={clientTelefone}
                      onChange={(e) => setClientTelefone(e.target.value)}
                      placeholder="+351 229866100"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientAddress}
                    </label>
                    <input
                      type="text"
                      value={clientMorada}
                      onChange={(e) => setClientMorada(e.target.value)}
                      placeholder="À Av. da Siderurgia Nacional"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientPostalCode}
                    </label>
                    <input
                      type="text"
                      value={clientCodPostal}
                      onChange={(e) => setClientCodPostal(e.target.value)}
                      placeholder="4745-457"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1">
                      {t.configuracao.clientCity}
                    </label>
                    <input
                      type="text"
                      value={clientLocalidade}
                      onChange={(e) => setClientLocalidade(e.target.value)}
                      placeholder="Coronado (S. Romão)"
                      className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                  </div>
                </div>

                {/* Linha de Preenchimento: Tempos de Validade & Expiração (Dias) por Categoria */}
                <div className="bg-surface-container/40 border border-outline-variant/30 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-secondary text-base">schedule</span>
                      <h4 className="text-xs font-bold font-headline text-on-surface">
                        {t.configuracao.clientTemposTitle}
                      </h4>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-secondary-container/60 text-on-secondary-container border border-secondary/20">
                      <span className="material-symbols-outlined text-xs">tune</span>
                      {t.configuracao.clientTemposBadge}
                    </span>
                  </div>
                  <p className="text-[11px] text-on-surface-variant">
                    {t.configuracao.clientTemposDesc}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
                    {/* MH: Medicamentos Humanos */}
                    <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-3 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1.5">
                        <span className="text-xs font-bold text-on-surface font-mono">VAL-MH / EXP-MH</span>
                        <span className="text-[10px] text-on-surface-variant font-medium truncate max-w-[85px]">Med. Humanos</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientValMh}
                            onChange={(e) => setClientValMh(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientExpMh}
                            onChange={(e) => setClientExpMh(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* MV: Medicamentos Veterinários */}
                    <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-3 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1.5">
                        <span className="text-xs font-bold text-on-surface font-mono">VAL-MV / EXP-MV</span>
                        <span className="text-[10px] text-on-surface-variant font-medium truncate max-w-[85px]">Med. Veterinários</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientValMv}
                            onChange={(e) => setClientValMv(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientExpMv}
                            onChange={(e) => setClientExpMv(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* DM: Dispositivos Médicos */}
                    <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-3 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1.5">
                        <span className="text-xs font-bold text-on-surface font-mono">VAL-DM / EXP-DM</span>
                        <span className="text-[10px] text-on-surface-variant font-medium truncate max-w-[85px]">Disp. Médicos</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientValDm}
                            onChange={(e) => setClientValDm(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientExpDm}
                            onChange={(e) => setClientExpDm(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* DC: Dermocosméticos */}
                    <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-3 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1.5">
                        <span className="text-xs font-bold text-on-surface font-mono">VAL-DC / EXP-DC</span>
                        <span className="text-[10px] text-on-surface-variant font-medium truncate max-w-[85px]">Dermocosméticos</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientValDc}
                            onChange={(e) => setClientValDc(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientExpDc}
                            onChange={(e) => setClientExpDc(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* SA: Suplementos Alimentares */}
                    <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-xl p-3 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1.5">
                        <span className="text-xs font-bold text-on-surface font-mono">VAL-SA / EXP-SA</span>
                        <span className="text-[10px] text-on-surface-variant font-medium truncate max-w-[85px]">Supl. Alimentares</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientValSa}
                            onChange={(e) => setClientValSa(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                          <input
                            type="number"
                            min={0}
                            value={clientExpSa}
                            onChange={(e) => setClientExpSa(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-surface-container border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                            required
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-outline-variant/20">
                  <label className="flex items-center gap-2 text-xs text-on-surface font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clientAtivo}
                      onChange={(e) => setClientAtivo(e.target.checked)}
                      className="rounded text-secondary focus:ring-secondary w-4 h-4"
                    />
                    <span>{t.configuracao.clientActive}</span>
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    className="bg-secondary text-on-secondary hover:bg-secondary/90 px-5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm">add_business</span>
                    {loading ? t.common.loading : t.configuracao.addClient}
                  </button>
                </div>
              </form>
            </div>

            {/* Tabela de Clientes Existentes */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 shadow-sm">
              <h3 className="text-base font-bold font-headline text-on-surface mb-4 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">corporate_fare</span>
                {t.configuracao.tabClients} ({clients.length})
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container/60 text-on-surface-variant font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 rounded-l-lg">{t.configuracao.clientSigla}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientTipoCliente}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientPrimaveraCode}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientName}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientNif}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientEmail}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientPhone}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientAddress}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientPostalCode}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientCity}</th>
                      <th className="py-2.5 px-3">{t.configuracao.clientTemposTitle}</th>
                      <th className="py-2.5 px-3 text-right rounded-r-lg">{t.common.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/10 text-on-surface">
                    {clients.map((c) => {
                      const clientTempo = temposList.find((tp) => tp.id_cliente === c.id);
                      return (
                        <tr key={c.id} className="hover:bg-surface-container/30 transition-colors">
                          <td className="py-3 px-3">
                            <span className="inline-block px-2.5 py-0.5 rounded text-[11px] font-mono font-bold bg-secondary-container text-on-secondary-container">
                              {c.sigla}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold font-mono ${c.tipo_cliente === 'CF'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                  : 'bg-slate-100 text-slate-700 border border-slate-300'
                                }`}
                              title={c.tipo_cliente === 'CF' ? 'Com Faturação (CF)' : 'Sem Faturação (SF)'}
                            >
                              {c.tipo_cliente || 'SF'}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold text-secondary">
                            {c.cli_primavera || '-'}
                          </td>
                          <td className="py-3 px-3 font-semibold">{c.name}</td>
                          <td className="py-3 px-3 font-mono text-on-surface-variant">{c.nif || '-'}</td>
                          <td className="py-3 px-3 text-on-surface-variant">{c.email || '-'}</td>
                          <td className="py-3 px-3 font-mono text-on-surface-variant">{c.telefone || '-'}</td>
                          <td className="py-3 px-3 text-on-surface-variant truncate max-w-[180px]" title={c.morada || ''}>
                            {c.morada || '-'}
                          </td>
                          <td className="py-3 px-3 font-mono text-on-surface-variant">{c.cod_postal || '-'}</td>
                          <td className="py-3 px-3 text-on-surface-variant">{c.localidade || '-'}</td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => handleOpenEditTempos(c, clientTempo)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-surface-container hover:bg-surface-container-high border border-outline-variant/40 text-on-surface transition-colors cursor-pointer group"
                              title="Configurar limites de dias para transferência de armazém"
                            >
                              <span className="material-symbols-outlined text-xs text-secondary group-hover:scale-110 transition-transform">schedule</span>
                              <span className="font-mono">
                                {clientTempo ? `VAL: ${clientTempo.VAL_MH}d | EXP: ${clientTempo.EXP_MH}d` : '180d / 60d'}
                              </span>
                              <span className="material-symbols-outlined text-[11px] text-on-surface-variant group-hover:text-secondary">tune</span>
                            </button>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <span className={`inline-flex items-center gap-1 font-medium ${c.ativo ? 'text-emerald-700' : 'text-slate-500'}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${c.ativo ? 'bg-emerald-500' : 'bg-slate-400'}`}></span>
                              {c.ativo ? t.common.active : t.common.inactive}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {editingUser && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 w-full max-w-lg shadow-xl space-y-4">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
                    <h4 className="text-base font-bold text-on-surface flex items-center gap-2">
                      <span className="material-symbols-outlined text-sermail-green">manage_accounts</span>
                      Editar Utilizador ({editingUser.full_name || editingUser.email})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">Nome Completo</label>
                      <input
                        type="text"
                        value={editingUser.full_name || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, full_name: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">Email</label>
                      <input
                        type="email"
                        value={editingUser.email}
                        onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Perfil</label>
                      <select
                        value={editingUser.role}
                        onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as UserRole })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="user">user</option>
                        <option value="gestor">gestor</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Cliente Associado</label>
                      <select
                        value={editingUser.cliente_id || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, cliente_id: e.target.value || null })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="">Sem cliente</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.sigla} - {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Nova Password (deixar em branco para manter a atual)
                      </label>
                      <input
                        type="password"
                        value={editingUser.password || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2 pt-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingUser.ativo)}
                          onChange={(e) => setEditingUser({ ...editingUser, ativo: e.target.checked })}
                        />
                        <span>Utilizador Ativo</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={savingEditUser}
                      onClick={async () => {
                        setSavingEditUser(true);
                        try {
                          const res = await atualizarUtilizadorAction({
                            id: editingUser.id,
                            full_name: editingUser.full_name || '',
                            email: editingUser.email,
                            role: editingUser.role,
                            cliente_id: editingUser.cliente_id || null,
                            ativo: Boolean(editingUser.ativo),
                            password: editingUser.password || undefined,
                          });
                          if (res.success && res.user) {
                            setEditingUser(null);
                            router.refresh();
                          } else if (res.error) {
                            alert(res.error);
                          }
                        } finally {
                          setSavingEditUser(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-sermail-green hover:bg-sermail-green-dark text-white cursor-pointer disabled:opacity-50"
                    >
                      {savingEditUser ? 'A guardar...' : 'Guardar Alterações'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA 3: ARTIGOS */}
        {/* ========================================================================= */}
        {visitedTabs.has('artigos') && (
          <div className={activeTab === 'artigos' ? 'block space-y-8' : 'hidden'}>
            {/* Filtro de Cliente */}
            <div className="bg-surface-container-lowest border border-outline-variant/25 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-sermail-green">filter_alt</span>
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Filtrar por Cliente
                </span>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <select
                  value={artigosClienteFilter}
                  onChange={(e) => setArtigosClienteFilter(e.target.value)}
                  className="w-full sm:w-72 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-1 focus:ring-sermail-green cursor-pointer"
                >
                  <option value="todos">Todos os Clientes</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.sigla} - {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isSyncingArtigosMovimentos}
                  onClick={async () => {
                    setIsSyncingArtigosMovimentos(true);
                    try {
                      const selectedClient =
                        artigosClienteFilter !== 'todos'
                          ? clients.find((c) => c.id === artigosClienteFilter)
                          : undefined;
                      const res = await criarArtigosAPartirMovimentosLinhasAction(
                        selectedClient?.cli_primavera || undefined
                      );
                      if (res.success) {
                        if (res.artigos && res.artigos.length > 0) {
                          setArtigosList((prev) => [...prev, ...(res.artigos as Artigo[])]);
                        }
                        alert(
                          res.count && res.count > 0
                            ? `${res.count} artigo(s) criado(s) a partir de movimentos_linhas.`
                            : 'Todos os artigos de movimentos_linhas já se encontram registados.'
                        );
                      } else if (res.error) {
                        alert(res.error);
                      }
                    } finally {
                      setIsSyncingArtigosMovimentos(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sermail-green hover:bg-sermail-green-dark text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <span className="material-symbols-outlined text-sm">
                    {isSyncingArtigosMovimentos ? 'hourglass_empty' : 'sync'}
                  </span>
                  <span>
                    {isSyncingArtigosMovimentos ? 'A criar...' : 'Criar Artigos em Falta a partir dos Movimentos'}
                  </span>
                </button>
              </div>
            </div>

            {/* Nova Janela: Artigos em Stock Não Registados na Tabela Artigos */}
            <div className="bg-surface-container-lowest border border-amber-300/70 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-outline-variant/20">
                <div>
                  <h3 className="text-base font-bold font-headline text-on-surface flex items-center gap-2">
                    <span className="material-symbols-outlined text-amber-600">warning</span>
                    Artigos em Stock Não Registados na Tabela Artigos
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      {artigosEmFaltaNoStock.length}
                    </span>
                  </h3>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Artigos com stock ativo que ainda não possuem ficha criada na tabela <code>public.artigos</code>.
                  </p>
                </div>
                {artigosEmFaltaNoStock.length > 0 && (
                  <button
                    type="button"
                    disabled={isRegisteringAllArtigos}
                    onClick={async () => {
                      setIsRegisteringAllArtigos(true);
                      try {
                        const res = await registarTodosArtigosStockAction(
                          artigosEmFaltaNoStock.map((item) => ({
                            artigo_id: item.artigo_id,
                            artigo_cli: item.artigo_cli,
                            descricao: item.descricao,
                          }))
                        );
                        if (res.success && res.artigos) {
                          setArtigosList((prev) => [...prev, ...(res.artigos as Artigo[])]);
                        } else if (!res.success && res.error) {
                          alert(res.error);
                        }
                      } finally {
                        setIsRegisteringAllArtigos(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sermail-green hover:bg-sermail-green-dark text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <span className="material-symbols-outlined text-sm">
                      {isRegisteringAllArtigos ? 'hourglass_empty' : 'playlist_add'}
                    </span>
                    <span>{isRegisteringAllArtigos ? 'A registar...' : 'Registar Todos'}</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto max-h-[340px] rounded-xl border border-outline-variant/30">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Cliente</th>
                      <th className="py-2 px-3">Código Artigo</th>
                      <th className="py-2 px-3">artigo_cli</th>
                      <th className="py-2 px-3">Descrição</th>
                      <th className="py-2 px-3 text-right">Stock</th>
                      <th className="py-2 px-3 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {artigosEmFaltaNoStock.length > 0 ? (
                      artigosEmFaltaNoStock.map((item) => (
                        <tr key={`${item.cliente_sigla}-${item.artigo_id}`} className="hover:bg-amber-50/40 transition-colors">
                          <td className="py-2 px-3">
                            <span className="inline-block px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-slate-100 text-slate-800">
                              {item.cliente_sigla}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono font-bold">{item.artigo_id}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{item.artigo_cli}</td>
                          <td className="py-2 px-3">{item.descricao || '-'}</td>
                          <td className="py-2 px-3 text-right font-mono font-semibold">
                            {item.stockTotal.toLocaleString('pt-PT')} un
                          </td>
                          <td className="py-2 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setArtigoClienteId(item.cliente_id);
                                setArtigoCodigo(item.artigo_id);
                                setArtigoDescricao(item.descricao || '');
                                setShowNovoArtigoForm(true);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sermail-green hover:bg-sermail-green-dark text-white transition-colors cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-sm">add</span>
                              <span>Registar Artigo</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-emerald-700 font-semibold">
                          Todos os artigos em stock já se encontram registados na tabela artigos.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Janela / Formulário Novo Artigo (Colapsável e Compacto para Reduzir Altura) */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-4 sm:p-5 shadow-sm transition-all">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-secondary/10 text-secondary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-lg">add_circle</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold font-headline text-on-surface">
                      {t.configuracao.addArticle}
                    </h3>
                    <p className="text-xs text-on-surface-variant hidden sm:block">
                      {language === 'pt' ? 'Registe um novo artigo manual no catálogo de produtos.' : language === 'es' ? 'Registre un nuevo artículo manual en el catálogo.' : 'Register a new manual article in the catalog.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {!showNovoArtigoForm ? (
                    <button
                      type="button"
                      onClick={() => setShowNovoArtigoForm(true)}
                      className="bg-secondary text-on-secondary hover:bg-secondary/90 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm">add</span>
                      {t.configuracao.addArticle}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowNovoArtigoForm(false)}
                        className="px-3 py-1.5 text-xs font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg transition-all cursor-pointer flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-sm">close</span>
                        {t.common.cancel}
                      </button>
                      <button
                        form="novo-artigo-form"
                        type="submit"
                        disabled={loading}
                        className="bg-secondary text-on-secondary hover:bg-secondary/90 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">check</span>
                        {loading ? t.common.loading : (language === 'pt' ? 'Guardar Artigo' : language === 'es' ? 'Guardar' : 'Save')}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Corpo do Formulário quando expandido */}
              {showNovoArtigoForm && (
                <form id="novo-artigo-form" onSubmit={handleSubmitArtigo} className="mt-4 pt-4 border-t border-outline-variant/20 space-y-4 animate-in fade-in duration-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-semibold text-on-surface mb-1">
                        Cliente <span className="text-rose-600">*</span>
                      </label>
                      <select
                        value={artigoClienteId}
                        onChange={(e) => setArtigoClienteId(e.target.value)}
                        className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary cursor-pointer"
                        required
                      >
                        <option value="">-- Selecionar Cliente --</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.cli_primavera || c.sigla}] {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-1">
                      <label className="block text-[11px] font-semibold text-on-surface mb-1">
                        {t.configuracao.articleCode} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={artigoCodigo}
                        onChange={(e) => setArtigoCodigo(e.target.value.toUpperCase())}
                        placeholder="Ex: BL-001"
                        className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono font-bold uppercase"
                        required
                      />
                    </div>

                    <div className="lg:col-span-1">
                      <label className="block text-[11px] font-semibold text-on-surface mb-1">
                        artigo_cli (Auto)
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={(() => {
                          const c = clients.find((cl) => cl.id === artigoClienteId);
                          const prefix = c?.cli_primavera?.trim() || c?.sigla?.trim() || '';
                          return prefix && artigoCodigo ? `${prefix}-${artigoCodigo}` : artigoCodigo;
                        })()}
                        placeholder="cli_primavera-artigo_id"
                        className="w-full bg-slate-100 border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 font-mono font-bold cursor-not-allowed"
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-semibold text-on-surface mb-1">
                        {t.configuracao.articleDesc} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={artigoDescricao}
                        onChange={(e) => setArtigoDescricao(e.target.value)}
                        placeholder="Ex: Zebinix 800mg Comprimidos Revestidos"
                        className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-2.5 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                        required
                      />
                    </div>

                    <div className="lg:col-span-1">
                      <label className="block text-[11px] font-semibold text-on-surface mb-1">
                        {t.configuracao.articleType} <span className="text-rose-600">*</span>
                      </label>
                      <select
                        value={artigoTipo}
                        onChange={(e) => setArtigoTipo(e.target.value as TipoArtigo)}
                        className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-2 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium"
                        required
                      >
                        <option value="MH">[MH] Humano</option>
                        <option value="MV">[MV] Veterinário</option>
                        <option value="DM">[DM] Disp. Médico</option>
                        <option value="DC">[DC] Cosmético</option>
                        <option value="SC">[SC] Controlada</option>
                        <option value="SA">[SA] Suplemento</option>
                      </select>
                    </div>

                    <div className="lg:col-span-1">
                      <label className="block text-[11px] font-semibold text-on-surface mb-1">
                        {t.configuracao.articleStorage} <span className="text-rose-600">*</span>
                      </label>
                      <select
                        value={artigoArmazenamento}
                        onChange={(e) => setArtigoArmazenamento(e.target.value as TipoArmazenamento)}
                        className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-2 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-medium"
                        required
                      >
                        <option value="TA">[TA] Ambiente</option>
                        <option value="TC">[TC] 15-25 ºC</option>
                        <option value="TF">[TF] 2-8 ºC</option>
                      </select>
                    </div>
                  </div>

                  {/* Segunda linha compacta com PVA e Checkboxes inline */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <div className="flex flex-wrap items-center gap-6">
                      <div className="w-28">
                        <label className="block text-[11px] font-semibold text-on-surface mb-1">
                          {t.configuracao.articlePva}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={artigoPva}
                          onChange={(e) => setArtigoPva(e.target.value)}
                          placeholder="0.00"
                          className="w-full bg-surface-container border border-outline-variant/40 rounded-lg px-2.5 py-1 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary font-mono"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-4 mt-3 sm:mt-4">
                        <label className="flex items-center gap-1.5 text-xs text-on-surface font-medium cursor-pointer bg-surface-container/30 hover:bg-surface-container/60 px-2.5 py-1.5 rounded-lg border border-outline-variant/20 transition-colors">
                          <input
                            type="checkbox"
                            checked={artigoLote}
                            onChange={(e) => setArtigoLote(e.target.checked)}
                            className="rounded text-secondary focus:ring-secondary w-3.5 h-3.5"
                          />
                          <span>{t.stocks.colBatch} ({t.stocks.detailsTitle})</span>
                        </label>

                        <label className="flex items-center gap-1.5 text-xs text-on-surface font-medium cursor-pointer bg-surface-container/30 hover:bg-surface-container/60 px-2.5 py-1.5 rounded-lg border border-outline-variant/20 transition-colors">
                          <input
                            type="checkbox"
                            checked={artigoSerie}
                            onChange={(e) => setArtigoSerie(e.target.checked)}
                            className="rounded text-secondary focus:ring-secondary w-3.5 h-3.5"
                          />
                          <span>Série</span>
                        </label>

                        <label className="flex items-center gap-1.5 text-xs text-on-surface font-medium cursor-pointer bg-surface-container/30 hover:bg-surface-container/60 px-2.5 py-1.5 rounded-lg border border-outline-variant/20 transition-colors">
                          <input
                            type="checkbox"
                            checked={artigoAtivo}
                            onChange={(e) => setArtigoAtivo(e.target.checked)}
                            className="rounded text-secondary focus:ring-secondary w-3.5 h-3.5"
                          />
                          <span>{t.configuracao.articleActive}</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </form>
              )}
            </div>

            {/* Janela de Importação em Lote de Artigos (TXT / XLSX) */}
            <ImportacaoArtigosCard
              clients={clients}
              onClear={() => setConfirmClearArtigosModal(true)}
              clearingLoading={clearingArtigosLoading}
              totalArtigosCount={artigosList.length}
              onSuccess={(importedArtigos) => {
                if (importedArtigos && importedArtigos.length > 0) {
                  setArtigosList((prev) => {
                    const map = new Map<string, Artigo>();
                    prev.forEach((a) => map.set(a.artigo_cli || a.artigo_id, a));
                    importedArtigos.forEach((a: Artigo) => map.set(a.artigo_cli || a.artigo_id, a));
                    return Array.from(map.values()).sort((a, b) => (a.artigo_cli || a.artigo_id).localeCompare(b.artigo_cli || b.artigo_id));
                  });
                }
                router.refresh();
              }}
            />

            {/* Tabela de Artigos Existentes */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <h3 className="text-base font-bold font-headline text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary">medication</span>
                  {t.configuracao.tabArticles} ({filteredArtigosList.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <span className="material-symbols-outlined text-sm text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">
                      search
                    </span>
                    <input
                      type="text"
                      value={artigosSearchTerm}
                      onChange={(e) => setArtigosSearchTerm(e.target.value)}
                      placeholder="Pesquisar por qualquer campo..."
                      className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-sermail-green w-64"
                    />
                  </div>
                  {artigosList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearArtigosModal(true)}
                    disabled={clearingArtigosLoading}
                    className="shrink-0 px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    title="Limpar todos os artigos da base de dados"
                  >
                    <span className="material-symbols-outlined text-sm">delete_sweep</span>
                    Limpar Tabela Artigos
                  </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container/60 text-on-surface-variant font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 rounded-l-lg">Artigo CLI</th>
                      <th className="py-2.5 px-3">{t.configuracao.articleCode}</th>
                      <th className="py-2.5 px-3">{t.configuracao.articleDesc}</th>
                      <th className="py-2.5 px-3">Família</th>
                      <th className="py-2.5 px-3">{t.configuracao.articleType}</th>
                      <th className="py-2.5 px-3">SubFamília</th>
                      <th className="py-2.5 px-3">{t.configuracao.articleStorage}</th>
                      <th className="py-2.5 px-3 text-center">{t.stocks.colBatch}</th>
                      <th className="py-2.5 px-3 text-center">Série</th>
                      <th className="py-2.5 px-3">Cli Primavera</th>
                      <th className="py-2.5 px-3 text-right">{t.common.status}</th>
                      <th className="py-2.5 px-3 text-center rounded-r-lg">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/10 text-on-surface">
                    {artigosList.length > 0 ? (
                      filteredArtigosList.map((a) => {
                        const tipoCod = a.id_tipo_artigo || (a.tipo_artigo ? TIPO_ARTIGO_ID_MAP[a.tipo_artigo] : '80');
                        const tipoLabel = ID_TIPO_ARTIGO_MAP[tipoCod] || a.tipo_artigo || 'MH';
                        return (
                          <tr key={a.artigo_cli || a.artigo_id} className="hover:bg-surface-container/30 transition-colors">
                            <td className="py-3 px-3 font-mono font-bold text-secondary whitespace-nowrap">{a.artigo_cli || a.artigo_id}</td>
                            <td className="py-3 px-3 font-mono font-semibold text-on-surface whitespace-nowrap">{a.artigo_id}</td>
                            <td className="py-3 px-3 font-medium min-w-[200px]">{a.descricao}</td>
                            <td className="py-3 px-3 font-mono text-on-surface-variant whitespace-nowrap">{a.familia || '-'}</td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-surface-container border border-outline-variant/30 text-on-surface">
                                <span className="font-mono text-secondary">{tipoCod}</span>
                                <span className="text-on-surface-variant">({tipoLabel})</span>
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono text-on-surface-variant whitespace-nowrap">{a.subfamilia || '-'}</td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${a.tipo_armazenamento === 'TF'
                                    ? 'bg-cyan-100 text-cyan-800'
                                    : a.tipo_armazenamento === 'TC'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-800'
                                  }`}
                              >
                                <span className="material-symbols-outlined text-[12px]">
                                  {a.tipo_armazenamento === 'TF' ? 'ac_unit' : 'thermostat'}
                                </span>
                                {TIPO_ARMAZENAMENTO_LABELS[a.tipo_armazenamento || 'TA'] || a.tipo_armazenamento || 'TA'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className={`material-symbols-outlined text-sm ${a.tratamento_lote ? 'text-emerald-600' : 'text-slate-300'}`}>
                                {a.tratamento_lote ? 'check_circle' : 'cancel'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className={`material-symbols-outlined text-sm ${a.tratamento_serie ? 'text-emerald-600' : 'text-slate-300'}`}>
                                {a.tratamento_serie ? 'check_circle' : 'cancel'}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono text-on-surface-variant whitespace-nowrap">{a.cli_primavera || '-'}</td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 font-medium ${a.ativo ? 'text-emerald-700' : 'text-slate-500'}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${a.ativo ? 'bg-emerald-500' : 'bg-slate-400'}`}></span>
                                {a.ativo ? t.common.active : t.common.inactive}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingArtigo({ ...a })}
                                  className="p-1.5 rounded-lg text-slate-600 hover:text-sermail-green hover:bg-emerald-50 transition-colors cursor-pointer"
                                  title="Editar artigo"
                                >
                                  <span className="material-symbols-outlined text-base">edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const key = a.artigo_cli || a.artigo_id;
                                    if (!confirm(`Eliminar o artigo ${key}?`)) return;
                                    const res = await eliminarArtigoAction(key);
                                    if (res.success) {
                                      setArtigosList((prev) =>
                                        prev.filter((item) => (item.artigo_cli || item.artigo_id) !== key)
                                      );
                                    } else if (res.error) {
                                      alert(res.error);
                                    }
                                  }}
                                  className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="Eliminar artigo"
                                >
                                  <span className="material-symbols-outlined text-base">delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={12} className="py-12 text-center text-on-surface-variant">
                          <span className="material-symbols-outlined text-4xl text-outline-variant mb-2 block">
                            medication
                          </span>
                          <p className="text-xs font-semibold">{t.common.noRecords}</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal de Confirmação para Limpar Artigos */}
            {editingArtigo && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 w-full max-w-lg shadow-xl space-y-4">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
                    <h4 className="text-base font-bold text-on-surface flex items-center gap-2">
                      <span className="material-symbols-outlined text-sermail-green">edit</span>
                      Editar Artigo ({editingArtigo.artigo_cli || editingArtigo.artigo_id})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingArtigo(null)}
                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Artigo CLI</label>
                      <input
                        type="text"
                        value={editingArtigo.artigo_cli || ''}
                        readOnly
                        className="w-full px-3 py-2 bg-slate-100 border border-slate-300 rounded-xl font-mono text-slate-600 cursor-not-allowed"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Código Artigo</label>
                      <input
                        type="text"
                        value={editingArtigo.artigo_id}
                        onChange={(e) => setEditingArtigo({ ...editingArtigo, artigo_id: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Cli Primavera</label>
                      <input
                        type="text"
                        value={editingArtigo.cli_primavera || ''}
                        onChange={(e) => setEditingArtigo({ ...editingArtigo, cli_primavera: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">Descrição</label>
                      <input
                        type="text"
                        value={editingArtigo.descricao}
                        onChange={(e) => setEditingArtigo({ ...editingArtigo, descricao: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Tipo Artigo</label>
                      <select
                        value={editingArtigo.id_tipo_artigo || '80'}
                        onChange={(e) => setEditingArtigo({ ...editingArtigo, id_tipo_artigo: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="80">80 (MH)</option>
                        <option value="81">81 (DM)</option>
                        <option value="82">82 (DC)</option>
                        <option value="84">84 (SA)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Armazenamento</label>
                      <select
                        value={editingArtigo.tipo_armazenamento || 'TA'}
                        onChange={(e) =>
                          setEditingArtigo({
                            ...editingArtigo,
                            tipo_armazenamento: e.target.value as TipoArmazenamento,
                          })
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="TA">TA (Ambiente)</option>
                        <option value="TC">TC (Controlada)</option>
                        <option value="TF">TF (2-8 ºC)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Família</label>
                      <input
                        type="text"
                        value={editingArtigo.familia || ''}
                        onChange={(e) => setEditingArtigo({ ...editingArtigo, familia: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">SubFamília</label>
                      <input
                        type="text"
                        value={editingArtigo.subfamilia || ''}
                        onChange={(e) => setEditingArtigo({ ...editingArtigo, subfamilia: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">PVA</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editingArtigo.pva ?? 0}
                        onChange={(e) => setEditingArtigo({ ...editingArtigo, pva: Number(e.target.value) })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Valor Unitário</label>
                      <input
                        type="number"
                        step="0.01"
                        value={(editingArtigo as any).valor_unitario ?? 0}
                        onChange={(e) =>
                          setEditingArtigo({ ...editingArtigo, valor_unitario: Number(e.target.value) } as any)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingArtigo.tratamento_lote)}
                          onChange={(e) => setEditingArtigo({ ...editingArtigo, tratamento_lote: e.target.checked })}
                        />
                        <span>Tratamento Lote</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingArtigo.tratamento_serie)}
                          onChange={(e) => setEditingArtigo({ ...editingArtigo, tratamento_serie: e.target.checked })}
                        />
                        <span>Tratamento Série</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingArtigo.ativo)}
                          onChange={(e) => setEditingArtigo({ ...editingArtigo, ativo: e.target.checked })}
                        />
                        <span>Ativo</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => setEditingArtigo(null)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={savingEditArtigo}
                      onClick={async () => {
                        setSavingEditArtigo(true);
                        try {
                          const res = await atualizarArtigoAction({
                            artigo_cli: editingArtigo.artigo_cli || editingArtigo.artigo_id,
                            artigo_id: editingArtigo.artigo_id,
                            descricao: editingArtigo.descricao,
                            id_tipo_artigo: editingArtigo.id_tipo_artigo || '80',
                            tipo_armazenamento: (editingArtigo.tipo_armazenamento || 'TA') as TipoArmazenamento,
                            tratamento_lote: Boolean(editingArtigo.tratamento_lote),
                            tratamento_serie: Boolean(editingArtigo.tratamento_serie),
                            ativo: Boolean(editingArtigo.ativo),
                            familia: editingArtigo.familia,
                            subfamilia: editingArtigo.subfamilia,
                            cli_primavera: editingArtigo.cli_primavera,
                            pva: editingArtigo.pva ?? 0,
                            valor_unitario: (editingArtigo as any).valor_unitario ?? 0,
                          });
                          if (res.success && res.artigo) {
                            setArtigosList((prev) =>
                              prev.map((item) =>
                                (item.artigo_cli || item.artigo_id) ===
                                (editingArtigo.artigo_cli || editingArtigo.artigo_id)
                                  ? (res.artigo as Artigo)
                                  : item
                              )
                            );
                            setEditingArtigo(null);
                          } else if (res.error) {
                            alert(res.error);
                          }
                        } finally {
                          setSavingEditArtigo(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-sermail-green hover:bg-sermail-green-dark text-white cursor-pointer disabled:opacity-50"
                    >
                      {savingEditArtigo ? 'A guardar...' : 'Guardar Alterações'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {confirmClearArtigosModal && (
              <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                      <span className="material-symbols-outlined text-xl">warning</span>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-on-surface">Limpar Tabela Artigos?</h4>
                      <p className="text-xs text-on-surface-variant mt-0.5">{language === 'pt' ? 'Esta ação não pode ser revertida.' : language === 'es' ? 'Esta acción no se puede revertir.' : 'This action cannot be undone.'}</p>
                    </div>
                  </div>

                  <p className="text-xs text-on-surface leading-relaxed">
                    {language === 'pt' ? (
                      <>
                        Tem a certeza de que deseja eliminar permanentemente todos os artigos da tabela{' '}
                        <code className="font-mono font-bold text-rose-700">public.artigos</code>?
                        {artigosList.length > 0 && (
                          <span className="block mt-1 font-semibold text-on-surface">
                            Serão removidos <strong>{artigosList.length}</strong> artigos do catálogo.
                          </span>
                        )}
                      </>
                    ) : language === 'es' ? (
                      '¿Está seguro de que desea eliminar permanentemente todos los artículos de la tabla public.artigos?'
                    ) : (
                      'Are you sure you want to permanently delete all articles from public.artigos table?'
                    )}
                  </p>

                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => setConfirmClearArtigosModal(false)}
                      disabled={clearingArtigosLoading}
                      className="px-4 py-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container/60 rounded-xl transition-all cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearArtigos}
                      disabled={clearingArtigosLoading}
                      className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {clearingArtigosLoading ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                          <span>A limpar...</span>
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-sm">delete_forever</span>
                          <span>Confirmar e Limpar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA: VALIDADES (GESTÃO E CONFIGURAÇÃO) */}
        {/* ========================================================================= */}
        {visitedTabs.has('validades') && (
          <div className={activeTab === 'validades' ? 'block space-y-6' : 'hidden'}>
            {/* Header da Aba Validades */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-200 via-emerald-100 to-teal-200/80 border border-amber-300/60 flex items-center justify-center text-amber-900 shadow-sm shrink-0">
                    <span className="material-symbols-outlined text-2xl text-amber-800">event_available</span>
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold font-headline text-on-surface flex items-center gap-2">
                      {t.configuracao.tabValidades}
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                        Prazos & Alertas
                      </span>
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {language === 'pt'
                        ? 'Parametrização centralizada de prazos de validade (VAL) e expiração (EXP) por cliente e tipo de produto farmacêutico.'
                        : language === 'es'
                        ? 'Parametrización centralizada de plazos de caducidad (VAL) y expiración (EXP) por cliente y tipo de producto farmacéutico.'
                        : 'Centralized configuration of expiry notice (VAL) and expiration (EXP) times per client and product type.'}
                    </p>
                  </div>
                </div>

                {/* Filtro / Pesquisa rápida de clientes */}
                <div className="w-full sm:w-72">
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-base">
                      search
                    </span>
                    <input
                      type="text"
                      value={validadesSearch}
                      onChange={(e) => setValidadesSearch(e.target.value)}
                      placeholder={t.common.search}
                      className="w-full pl-9 pr-3 py-2 text-xs bg-surface-container border border-outline-variant/40 rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary shadow-2xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Painel Informativo sobre Regras Padrão */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-5 shadow-xs flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                  <span className="material-symbols-outlined text-xl">warning</span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-on-surface uppercase tracking-wide">
                    Alerta de Validade (VAL)
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    Dias prévios para acionar alerta preventivo de aproximação do termo de validade (padrão: <strong>180 dias</strong> para Medicamentos Humanos).
                  </p>
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-5 shadow-xs flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-rose-100 text-rose-800 shrink-0">
                  <span className="material-symbols-outlined text-xl">hourglass_bottom</span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-on-surface uppercase tracking-wide">
                    Limite de Expiração (EXP)
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    Dias mínimos de tolerância para expedição ou bloqueio por expiração iminente (padrão: <strong>60 dias</strong>).
                  </p>
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-5 shadow-xs flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800 shrink-0">
                  <span className="material-symbols-outlined text-xl">verified</span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-on-surface uppercase tracking-wide">
                    Critério FEFO Ativo
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    First Expired, First Out aplicado automaticamente nas sugestões de preparação e saídas de stock.
                  </p>
                </div>
              </div>
            </div>

            {/* Tabela de Tempos de Validade por Cliente */}
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-on-surface flex items-center gap-2">
                    <span className="material-symbols-outlined text-secondary text-lg">tune</span>
                    {t.configuracao.clientTemposTitle}
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {t.configuracao.clientTemposDesc}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-outline-variant/20 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-container/60 text-on-surface-variant font-semibold uppercase tracking-wider text-[11px] border-b border-outline-variant/20">
                    <tr>
                      <th className="py-3 px-4">Sigla</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4 text-center">MH (VAL/EXP)</th>
                      <th className="py-3 px-4 text-center">MV (VAL/EXP)</th>
                      <th className="py-3 px-4 text-center">DM (VAL/EXP)</th>
                      <th className="py-3 px-4 text-center">DC (VAL/EXP)</th>
                      <th className="py-3 px-4 text-center">SA (VAL/EXP)</th>
                      <th className="py-3 px-4 text-right">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/10 text-on-surface">
                    {clients
                      .filter((c) => {
                        if (!validadesSearch) return true;
                        const s = validadesSearch.toLowerCase();
                        return (
                          c.sigla.toLowerCase().includes(s) ||
                          c.name.toLowerCase().includes(s)
                        );
                      })
                      .map((c) => {
                        const tempo = temposList.find((t) => t.id_cliente === c.id || t.sigla === c.sigla);
                        return (
                          <tr key={`val-cli-${c.id}`} className="hover:bg-surface-container/30 transition-colors">
                            <td className="py-3 px-4 font-mono font-bold text-secondary">
                              [{c.sigla}]
                            </td>
                            <td className="py-3 px-4 font-semibold">{c.name}</td>
                            <td className="py-3 px-4 text-center font-mono">
                              <span className="text-amber-800 font-bold">{tempo?.VAL_MH ?? 180}d</span> / <span className="text-rose-700 font-bold">{tempo?.EXP_MH ?? 60}d</span>
                            </td>
                            <td className="py-3 px-4 text-center font-mono">
                              <span className="text-amber-800 font-bold">{tempo?.VAL_MV ?? 180}d</span> / <span className="text-rose-700 font-bold">{tempo?.EXP_MV ?? 60}d</span>
                            </td>
                            <td className="py-3 px-4 text-center font-mono">
                              <span className="text-amber-800 font-bold">{tempo?.VAL_DM ?? 180}d</span> / <span className="text-rose-700 font-bold">{tempo?.EXP_DM ?? 60}d</span>
                            </td>
                            <td className="py-3 px-4 text-center font-mono">
                              <span className="text-amber-800 font-bold">{tempo?.VAL_DC ?? 180}d</span> / <span className="text-rose-700 font-bold">{tempo?.EXP_DC ?? 60}d</span>
                            </td>
                            <td className="py-3 px-4 text-center font-mono">
                              <span className="text-amber-800 font-bold">{tempo?.VAL_SA ?? 180}d</span> / <span className="text-rose-700 font-bold">{tempo?.EXP_SA ?? 60}d</span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleOpenEditTempos(c, tempo)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-secondary hover:text-on-secondary text-secondary font-bold text-xs transition-all shadow-2xs cursor-pointer border border-outline-variant/30"
                              >
                                <span className="material-symbols-outlined text-sm">tune</span>
                                {t.configuracao.btnConfigTempos}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            {editingUser && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 w-full max-w-lg shadow-xl space-y-4">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-3">
                    <h4 className="text-base font-bold text-on-surface flex items-center gap-2">
                      <span className="material-symbols-outlined text-sermail-green">manage_accounts</span>
                      Editar Utilizador ({editingUser.full_name || editingUser.email})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">close</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">Nome Completo</label>
                      <input
                        type="text"
                        value={editingUser.full_name || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, full_name: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">Email</label>
                      <input
                        type="email"
                        value={editingUser.email}
                        onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Perfil</label>
                      <select
                        value={editingUser.role}
                        onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as UserRole })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="user">user</option>
                        <option value="gestor">gestor</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-on-surface-variant mb-1">Cliente Associado</label>
                      <select
                        value={editingUser.cliente_id || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, cliente_id: e.target.value || null })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      >
                        <option value="">Sem cliente</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.sigla} - {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-on-surface-variant mb-1">
                        Nova Password (deixar em branco para manter a atual)
                      </label>
                      <input
                        type="password"
                        value={editingUser.password || ''}
                        onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div className="sm:col-span-2 pt-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingUser.ativo)}
                          onChange={(e) => setEditingUser({ ...editingUser, ativo: e.target.checked })}
                        />
                        <span>Utilizador Ativo</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-outline-variant/20">
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={savingEditUser}
                      onClick={async () => {
                        setSavingEditUser(true);
                        try {
                          const res = await atualizarUtilizadorAction({
                            id: editingUser.id,
                            full_name: editingUser.full_name || '',
                            email: editingUser.email,
                            role: editingUser.role,
                            cliente_id: editingUser.cliente_id || null,
                            ativo: Boolean(editingUser.ativo),
                            password: editingUser.password || undefined,
                          });
                          if (res.success && res.user) {
                            setEditingUser(null);
                            router.refresh();
                          } else if (res.error) {
                            alert(res.error);
                          }
                        } finally {
                          setSavingEditUser(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-sermail-green hover:bg-sermail-green-dark text-white cursor-pointer disabled:opacity-50"
                    >
                      {savingEditUser ? 'A guardar...' : 'Guardar Alterações'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA 4: MOVIMENTOS (IMPORTAÇÃO E GESTÃO) */}
        {/* ========================================================================= */}
        {visitedTabs.has('movimentos') && (
          <div className={activeTab === 'movimentos' ? 'block' : 'hidden'}>
            <ImportacaoMovimentosTab
              initialMovimentos={initialMovimentos}
              clients={clients}
              artigos={artigos}
              armazens={armazens}
              onRefresh={() => router.refresh()}
            />
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA: ERP (IMPORTAÇÃO PLAT_MOVIMENTOS & SINCRONIZAÇÃO) */}
        {/* ========================================================================= */}
        {visitedTabs.has('erp') && (
          <div className={activeTab === 'erp' ? 'block' : 'hidden'}>
            <ImportacaoErpTab
              clients={clients}
              onRefresh={() => router.refresh()}
            />
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA: STOCKS (IMPORTAÇÃO TABELA STOCK) */}
        {/* ========================================================================= */}
        {visitedTabs.has('stocks') && (
          <div className={activeTab === 'stocks' ? 'block' : 'hidden'}>
            <ImportacaoStockTab
              clients={clients}
              onRefresh={() => router.refresh()}
            />
          </div>
        )}


        {/* ========================================================================= */}
        {/* ABA 5: EMAIL & RESEND */}
        {/* ========================================================================= */}
        {visitedTabs.has('email') && (
          <div className={activeTab === 'email' ? 'block space-y-8' : 'hidden'}>
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/20 pb-6">
                <div>
                  <h3 className="text-base font-bold font-headline text-on-surface flex items-center gap-2">
                    <span className="material-symbols-outlined text-secondary">mark_email_read</span>
                    {t.configuracao.serverEmail}
                  </h3>
                  <p className="text-xs text-on-surface-variant mt-1">
                    {language === 'pt' ? 'Valide a ligação com o motor Resend e emita emails de teste com a estrutura oficial da Plataforma Farma.' : language === 'es' ? 'Valide la conexión con el motor Resend y emita emails de prueba.' : 'Validate the Resend connection and send test emails with official Plataforma Farma layout.'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    Motor Resend Ativo • platfarma.sermaildev.cloud
                  </span>
                </div>
              </div>

              {/* Secção / Janela: Destinatários do Ficheiro Excel (Template de Pedidos) */}
              <div className="bg-surface-container-lowest border border-emerald-500/30 rounded-2xl p-6 sm:p-7 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant/20 pb-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-700 flex-shrink-0">
                      <span className="material-symbols-outlined text-2xl">table_chart</span>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-on-surface flex items-center gap-2">
                        {language === 'pt' ? 'Destinatários do Ficheiro Excel (Template de Pedidos)' : language === 'es' ? 'Destinatarios del Archivo Excel (Plantilla de Pedidos)' : 'Excel File Recipients (Order Template)'}
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Template-Pedidos.xlsx
                        </span>
                      </h4>
                      <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                        {language === 'pt'
                          ? 'Indique um ou mais endereços de email para envio automático do ficheiro Excel gerado a partir do modelo Template-Pedidos.xlsx.'
                          : language === 'es'
                          ? 'Indique una o más direcciones de correo para el envío automático del archivo Excel generado a partir de Template-Pedidos.xlsx.'
                          : 'Specify one or more email addresses for automated sending of the Excel file generated from Template-Pedidos.xlsx.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-amber-700 text-base mt-0.5 flex-shrink-0">
                    info
                  </span>
                  <div>
                    <strong>{language === 'pt' ? 'Atenção:' : language === 'es' ? 'Atención:' : 'Important notice:'}</strong>{' '}
                    {language === 'pt'
                      ? 'Ao configurar esta lista, o ficheiro Excel do template deixa de ser enviado para o administrador e passa a ser remetido exclusivamente para os endereços aqui indicados.'
                      : language === 'es'
                      ? 'Al configurar esta lista, el archivo Excel de la plantilla deja de enviarse al administrador y pasa a enviarse exclusivamente a las direcciones aquí indicadas.'
                      : 'By setting this list, the template Excel file will no longer be sent to the administrator and will be sent exclusively to the addresses specified here.'}
                  </div>
                </div>

                <form onSubmit={handleSaveTemplateEmails} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5 flex items-center justify-between">
                      <span>{language === 'pt' ? 'Endereços de Email Destinatários:' : language === 'es' ? 'Direcciones de Correo Destinatarios:' : 'Recipient Email Addresses:'}</span>
                      <span className="text-[11px] font-normal text-on-surface-variant">
                        {language === 'pt' ? 'Separe múltiplos emails por vírgula (,) ou nova linha' : language === 'es' ? 'Separe múltiples correos con coma (,) o salto de línea' : 'Separate multiple emails with comma (,) or new line'}
                      </span>
                    </label>
                    <div className="relative">
                      <textarea
                        value={templateEmails}
                        onChange={(e) => setTemplateEmails(e.target.value)}
                        placeholder="exemplo1@empresa.pt, exemplo2@cliente.com"
                        rows={3}
                        className="w-full p-3 text-xs bg-surface-container/30 border border-outline-variant/50 rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/40 font-mono leading-relaxed"
                      />
                    </div>
                  </div>

                  {/* Feedback da Gravação */}
                  {templateEmailsFeedback && (
                    <div
                      className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                        templateEmailsFeedback.type === 'success'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}
                    >
                      <span className="material-symbols-outlined text-base">
                        {templateEmailsFeedback.type === 'success' ? 'check_circle' : 'error'}
                      </span>
                      <span>{templateEmailsFeedback.message}</span>
                    </div>
                  )}

                  {/* Feedback do Teste */}
                  {templateTestFeedback && (
                    <div
                      className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                        templateTestFeedback.type === 'success'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}
                    >
                      <span className="material-symbols-outlined text-base">
                        {templateTestFeedback.type === 'success' ? 'mark_email_read' : 'error'}
                      </span>
                      <span>{templateTestFeedback.message}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={savingTemplateEmails}
                      className="flex items-center gap-2 px-5 py-2.5 bg-secondary text-on-secondary rounded-xl text-xs font-bold shadow-xs hover:bg-secondary/90 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {savingTemplateEmails ? (
                        <>
                          <span className="w-3.5 h-3.5 border-2 border-on-secondary border-t-transparent rounded-full animate-spin"></span>
                          {language === 'pt' ? 'A guardar...' : language === 'es' ? 'Guardando...' : 'Saving...'}
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-sm">save</span>
                          {language === 'pt' ? 'Guardar Destinatários' : language === 'es' ? 'Guardar Destinatarios' : 'Save Recipients'}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleSendTemplateTestEmail}
                      disabled={sendingTemplateTest || savingTemplateEmails}
                      className="flex items-center gap-2 px-4 py-2.5 bg-surface-container border border-outline-variant/60 text-on-surface rounded-xl text-xs font-semibold hover:bg-surface-container-high transition-all cursor-pointer disabled:opacity-50"
                      title={language === 'pt' ? 'Dispara um email de teste com anexo Template-Pedidos.xlsx para a lista configurada' : 'Sends a test email with Template-Pedidos.xlsx attachment'}
                    >
                      {sendingTemplateTest ? (
                        <>
                          <span className="w-3.5 h-3.5 border-2 border-on-surface border-t-transparent rounded-full animate-spin"></span>
                          {language === 'pt' ? 'A enviar teste...' : language === 'es' ? 'Enviando prueba...' : 'Sending test...'}
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-sm text-secondary">send</span>
                          {language === 'pt' ? 'Enviar Teste com Anexo Excel' : language === 'es' ? 'Enviar Prueba con Excel' : 'Send Test with Excel'}
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {/* Secção de Disparo de Teste */}
              <div className="bg-gradient-to-br from-secondary/5 via-primary/5 to-surface-container/50 border border-secondary/20 rounded-2xl p-6 sm:p-7 space-y-5">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-secondary/10 border border-secondary/30 flex items-center justify-center text-secondary flex-shrink-0">
                    <span className="material-symbols-outlined text-2xl">send</span>
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-on-surface">
                      {t.configuracao.testEmail}
                    </h4>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {language === 'pt' ? 'O teste envia um email com template regulamentar de diagnóstico a partir de noreplay@platfarma.sermaildev.cloud.' : language === 'es' ? 'La prueba envía un email de diagnóstico a partir de noreplay@platfarma.sermaildev.cloud.' : 'The test sends a diagnostic email template from noreplay@platfarma.sermaildev.cloud.'}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSendTestEmail} className="space-y-4 pt-2">
                  <div className="max-w-md">
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      {t.configuracao.testEmail}:
                    </label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-3 top-2.5 text-on-surface-variant text-base">
                        alternate_email
                      </span>
                      <input
                        type="text"
                        value={testEmailTarget}
                        onChange={(e) => setTestEmailTarget(e.target.value)}
                        placeholder="jccmmelo@gmail.com, joao.melo@sermail.pt"
                        required
                        className="w-full pl-9 pr-3 py-2 text-xs bg-surface-container-lowest border border-outline-variant/50 rounded-xl text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/40 font-medium"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={testEmailLoading}
                      className="flex items-center gap-2 px-6 py-2.5 bg-secondary text-on-secondary rounded-xl text-xs font-bold shadow-md hover:bg-secondary/90 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {testEmailLoading ? (
                        <>
                          <span className="w-4 h-4 border-2 border-on-secondary border-t-transparent rounded-full animate-spin"></span>
                          {t.configuracao.testEmailSending}
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-sm">forward_to_inbox</span>
                          {t.configuracao.testEmailSend}
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Feedback do Teste */}
                {testEmailFeedback && (
                  <div
                    className={`p-4 rounded-xl text-xs font-medium space-y-1.5 transition-all ${testEmailFeedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : testEmailFeedback.type === 'warning'
                          ? 'bg-amber-50 text-amber-900 border border-amber-200'
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-base">
                        {testEmailFeedback.type === 'success'
                          ? 'verified'
                          : testEmailFeedback.type === 'warning'
                            ? 'warning'
                            : 'error'}
                      </span>
                      <strong className="text-xs">{testEmailFeedback.message}</strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Parâmetros em vigor */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="bg-surface-container/40 border border-outline-variant/30 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-on-surface uppercase tracking-wider">
                    <span className="material-symbols-outlined text-secondary text-sm">settings_suggest</span>
                    Regras de Notificação de Pedidos
                  </div>
                  <ul className="text-xs text-on-surface-variant space-y-2 list-disc list-inside">
                    <li>
                      Disparo automático após criação com sucesso do cabeçalho, linhas e débito <strong>SS</strong>.
                    </li>
                    <li>
                      Envio simultâneo para o <strong>utilizador requerente</strong>, notificação de sistema (<strong>{serverEmailConfig?.notificationEmail || 'jccmmelo@gmail.com'}</strong>) e supervisão (<strong>{serverEmailConfig?.supervisaoEmail || 'joao.melo@sermail.pt'}</strong>).
                    </li>
                    <li>
                      Remetente oficial: <strong>{serverEmailConfig?.fromEmail || 'Plataforma Farma <noreplay@platfarma.sermaildev.cloud>'}</strong>.
                    </li>
                    <li>
                      Ficheiro <strong>Template-Pedidos.xlsx</strong>: enviado exclusivamente para os endereços indicados no painel <strong>Destinatários do Ficheiro Excel</strong>.
                    </li>
                  </ul>
                </div>

                <div className="bg-surface-container/40 border border-outline-variant/30 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-on-surface uppercase tracking-wider">
                      <span className="material-symbols-outlined text-secondary text-sm">tune</span>
                      Parametrização do Servidor (.env.local)
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Ativo & Conectado
                    </span>
                  </div>
                  <div className="text-[11px] font-mono bg-surface-container-lowest border border-outline-variant/40 rounded-lg p-3 text-on-surface space-y-1.5">
                    <div className="flex justify-between items-center py-0.5 border-b border-outline-variant/20">
                      <span className="text-on-surface-variant">API_KEY:</span>
                      <span className="text-emerald-700 font-semibold">{serverEmailConfig?.apiKeyMasked || 're_QtC9ht7m...uHxZ'}</span>
                    </div>
                    <div className="flex justify-between items-center py-0.5 border-b border-outline-variant/20">
                      <span className="text-on-surface-variant">FROM_EMAIL:</span>
                      <span className="text-secondary font-semibold">{serverEmailConfig?.fromEmail || 'Plataforma Farma <noreplay@platfarma.sermaildev.cloud>'}</span>
                    </div>
                    <div className="flex justify-between items-center py-0.5 border-b border-outline-variant/20">
                      <span className="text-on-surface-variant">NOTIFICATION:</span>
                      <span className="text-on-surface font-semibold">{serverEmailConfig?.notificationEmail || 'jccmmelo@gmail.com'}</span>
                    </div>
                    <div className="flex justify-between items-center py-0.5 border-b border-outline-variant/20">
                      <span className="text-on-surface-variant">SUPERVISÃO:</span>
                      <span className="text-on-surface font-semibold">{serverEmailConfig?.supervisaoEmail || 'joao.melo@sermail.pt'}</span>
                    </div>
                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-on-surface-variant">DOMÍNIO:</span>
                      <span className="text-emerald-600 font-bold">platfarma.sermaildev.cloud</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Configurar Tempos do Cliente */}
      {editingClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between border-b border-outline-variant/20 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-secondary-container/50 text-secondary rounded-xl">
                  <span className="material-symbols-outlined text-xl">schedule</span>
                </div>
                <div>
                  <h3 className="text-base font-bold font-headline text-on-surface">
                    {t.configuracao.modalConfigTemposTitle}
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Cliente: <span className="font-mono font-bold text-secondary">[{editingClient.client.sigla}]</span> {editingClient.client.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                className="text-on-surface-variant hover:text-on-surface p-1 rounded-lg hover:bg-surface-container transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveEditingTempos} className="space-y-4">
              <p className="text-xs text-on-surface-variant">
                {t.configuracao.clientTemposDesc}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* MH */}
                <div className="bg-surface-container/50 border border-outline-variant/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1">
                    <span className="text-xs font-bold text-on-surface font-mono">VAL-MH / EXP-MH</span>
                    <span className="text-[10px] text-on-surface-variant font-medium truncate">Med. Humanos</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editValMh}
                        onChange={(e) => setEditValMh(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editExpMh}
                        onChange={(e) => setEditExpMh(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* MV */}
                <div className="bg-surface-container/50 border border-outline-variant/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1">
                    <span className="text-xs font-bold text-on-surface font-mono">VAL-MV / EXP-MV</span>
                    <span className="text-[10px] text-on-surface-variant font-medium truncate">Med. Veterinários</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editValMv}
                        onChange={(e) => setEditValMv(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editExpMv}
                        onChange={(e) => setEditExpMv(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* DM */}
                <div className="bg-surface-container/50 border border-outline-variant/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1">
                    <span className="text-xs font-bold text-on-surface font-mono">VAL-DM / EXP-DM</span>
                    <span className="text-[10px] text-on-surface-variant font-medium truncate">Disp. Médicos</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editValDm}
                        onChange={(e) => setEditValDm(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editExpDm}
                        onChange={(e) => setEditExpDm(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* DC */}
                <div className="bg-surface-container/50 border border-outline-variant/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1">
                    <span className="text-xs font-bold text-on-surface font-mono">VAL-DC / EXP-DC</span>
                    <span className="text-[10px] text-on-surface-variant font-medium truncate">Dermocosméticos</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editValDc}
                        onChange={(e) => setEditValDc(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editExpDc}
                        onChange={(e) => setEditExpDc(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* SA */}
                <div className="bg-surface-container/50 border border-outline-variant/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-outline-variant/20 pb-1">
                    <span className="text-xs font-bold text-on-surface font-mono">VAL-SA / EXP-SA</span>
                    <span className="text-[10px] text-on-surface-variant font-medium truncate">Supl. Alimentares</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-amber-700 uppercase">VAL (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editValSa}
                        onChange={(e) => setEditValSa(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-amber-200 focus:border-amber-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-500 text-center"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-rose-700 uppercase">EXP (dias)</label>
                      <input
                        type="number"
                        min={0}
                        value={editExpSa}
                        onChange={(e) => setEditExpSa(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full bg-surface-container-lowest border border-rose-200 focus:border-rose-400 rounded-lg px-2 py-1 text-xs text-on-surface font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500 text-center"
                        required
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-outline-variant/20">
                <button
                  type="button"
                  onClick={() => setEditingClient(null)}
                  className="px-4 py-2 text-xs font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-xl transition-colors cursor-pointer"
                >
                  {t.configuracao.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingTemposLoading}
                  className="bg-secondary text-on-secondary hover:bg-secondary/90 px-5 py-2 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">save</span>
                  {savingTemposLoading ? t.common.loading : t.configuracao.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      
    
        {/* ========================================================================= */}
        {/* ABA: TEMPO ENTREGA */}
        {/* ========================================================================= */}
        {visitedTabs.has('tempo_entrega') && (
          <div className={activeTab === 'tempo_entrega' ? 'block space-y-8' : 'hidden'}>
            <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 shadow-sm">
              <h3 className="text-base font-bold font-headline text-on-surface mb-4 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">local_shipping</span>
                Lead Time
              </h3>
              <p className="text-sm text-on-surface-variant">Configurações de Lead Time serão disponibilizadas brevemente.</p>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA: LOG */}
        {/* ========================================================================= */}
        {visitedTabs.has('log') && (
          <div className={activeTab === 'log' ? 'block space-y-6' : 'hidden'}>
            <LogTab logs={logs} initialInactivityMinutes={inactivityMinutes} />
          </div>
        )}

        {/* ========================================================================= */}
        {/* ABA: RESET PASSWORD */}
        {/* ========================================================================= */}
        {activeTab === 'reset_password' && (
          <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl p-6 shadow-sm max-w-2xl">
            <h3 className="text-base font-bold font-headline text-on-surface mb-1 flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">lock_reset</span>
              Reset de Password de Utilizador
            </h3>
            <p className="text-xs text-on-surface-variant mb-6">
              Selecione o utilizador, defina ou gere uma nova password (mínimo 8 caracteres) e envie-a automaticamente por email.
            </p>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setFeedback(null);

                const selectedUser = users.find((u) => u.id === resetTargetUserId);
                if (!selectedUser) {
                  setFeedback({ type: 'error', message: 'Selecione um utilizador.' });
                  return;
                }
                if (resetNewPassword.length < 8) {
                  setFeedback({ type: 'error', message: 'A nova password deve ter pelo menos 8 caracteres.' });
                  return;
                }

                setIsResettingPassword(true);
                try {
                  const res = await fetch('/api/admin/reset-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      userId: selectedUser.id,
                      userEmail: selectedUser.email,
                      userName: selectedUser.full_name || '',
                      newPassword: resetNewPassword,
                    }),
                  });

                  const data = await res.json();
                  if (!res.ok) {
                    setFeedback({ type: 'error', message: data?.error || 'Erro ao efetuar reset da password.' });
                  } else if (data?.emailSent === false) {
                    setFeedback({
                      type: 'error',
                      message: data?.warning || 'Password alterada, mas o email não pôde ser enviado.',
                    });
                  } else {
                    setFeedback({
                      type: 'success',
                      message: `Password redefinida com sucesso e enviada por email para ${selectedUser.email}.`,
                    });
                    setResetNewPassword('');
                  }
                } catch (err: any) {
                  setFeedback({ type: 'error', message: err?.message || 'Erro de comunicação ao efetuar reset.' });
                } finally {
                  setIsResettingPassword(false);
                }
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label htmlFor="reset-user-select" className="block text-xs font-bold text-slate-700">
                  Utilizador <span className="text-rose-500">*</span>
                </label>
                <select
                  id="reset-user-select"
                  value={resetTargetUserId}
                  onChange={(e) => setResetTargetUserId(e.target.value)}
                  required
                  disabled={isResettingPassword}
                  className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-secondary"
                >
                  <option value="">-- Selecionar Utilizador --</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name ? `${u.full_name} (${u.email})` : u.email} — [{u.role}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-reset-new-password" className="block text-xs font-bold text-slate-700">
                  Nova Password <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="admin-reset-new-password"
                    type="text"
                    required
                    minLength={8}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    disabled={isResettingPassword}
                    className="flex-1 px-3.5 py-2.5 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-secondary"
                  />
                  <button
                    type="button"
                    disabled={isResettingPassword}
                    onClick={() => {
                      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
                      let pwd = '';
                      for (let i = 0; i < 12; i++) {
                        pwd += chars.charAt(Math.floor(Math.random() * chars.length));
                      }
                      setResetNewPassword(pwd);
                    }}
                    className="px-3.5 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Gerar Aleatória
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isResettingPassword || !resetTargetUserId || resetNewPassword.length < 8}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-secondary hover:bg-secondary/90 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-xl shadow-xs transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">send</span>
                  <span>
                    {isResettingPassword ? 'A redefinir e enviar email...' : 'Executar Reset e Enviar por Email'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}
</main>
  );
}


