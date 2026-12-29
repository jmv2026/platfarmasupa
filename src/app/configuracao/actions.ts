'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { invalidateUserProfileCache } from '@/lib/supabase/session';
import { UserRole, TipoArmazenamento, TipoCliente } from '@/lib/supabase/types';
import { ArtigoImportInput, parseArtigoBoolean } from '@/lib/parse-artigos-file';
import { PlatMovimentoRow, preparePlatMovimentoForDb } from '@/lib/parse-erp-file';
import type { StockImportRow } from '@/lib/parse-stock-file';
import type { FaturaRow } from '@/lib/parse-faturas-file';

// Helper para validar de forma resiliente permissões de Admin e Gestor
function checkUserRole(
  user: { email?: string | null; user_metadata?: Record<string, any>; app_metadata?: Record<string, any> } | null | undefined,
  profile?: { role?: string | null } | null
) {
  const email = user?.email?.trim().toLowerCase() || '';
  const isAdmin =
    email === 'admin@sermail.pt' ||
    profile?.role === 'admin' ||
    user?.app_metadata?.role === 'admin' ||
    user?.user_metadata?.role === 'admin';

  const isGestor =
    profile?.role === 'gestor' ||
    user?.app_metadata?.role === 'gestor' ||
    user?.user_metadata?.role === 'gestor';

  return {
    isAdmin,
    isGestor,
    isManagerOrAdmin: isAdmin || isGestor,
  };
}

// 1. AÇÃO: Criar Utilizador (Acesso restrito a Admin)
export async function criarUtilizadorAction(input: {
  email: string;
  password?: string;
  full_name: string;
  role: UserRole;
  empresa: string;
  cliente_id?: string | null;
  idioma?: 'PT' | 'EN' | 'ES';
  ativo?: boolean;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  // Verificar perfil de administrador
  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem criar utilizadores.' };
  }

  if (!input.email || !input.full_name || !input.role) {
    return { success: false, error: 'Preencha todos os campos obrigatórios do utilizador.' };
  }

  const userPassword = input.password || 'Sermail@2026!';
  if (userPassword.length < 8) {
    return { success: false, error: 'A palavra-passe deve conter pelo menos 8 caracteres para garantir a segurança da conta.' };
  }

  try {
    const idiomaFinal = input.idioma && ['PT', 'EN', 'ES'].includes(input.idioma.toUpperCase())
      ? (input.idioma.toUpperCase() as 'PT' | 'EN' | 'ES')
      : 'PT';

    // 1. Criar utilizador no Supabase Auth
    const { data: authData, error: authErr } = await supabase.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: userPassword,
      options: {
        data: {
          full_name: input.full_name,
          role: input.role,
          empresa: input.empresa || 'Sermail, Logística Integrada Lda',
          idioma: idiomaFinal,
        },
      },
    });

    if (authErr) {
      return { success: false, error: `Erro ao registar credenciais: ${authErr.message}` };
    }

    const createdUserId = authData.user?.id;
    if (!createdUserId) {
      return { success: false, error: 'Erro ao obter ID do novo utilizador.' };
    }

    // 2. Garantir que o perfil na tabela public.users está completo
    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('id', createdUserId)
      .single();

    if (!existingUser) {
      const { error: insertUserErr } = await supabase.from('users').insert({
        id: createdUserId,
        email: input.email.trim().toLowerCase(),
        full_name: input.full_name,
        role: input.role,
        empresa: input.empresa || 'Sermail, Logística Integrada Lda',
        cliente_id: input.cliente_id ?? null,
        idioma: idiomaFinal,
        ativo: input.ativo !== undefined ? input.ativo : true,
      });

      if (insertUserErr) {
        console.error('Erro ao inserir em public.users:', insertUserErr);
      }
    } else {
      await supabase
        .from('users')
        .update({
          full_name: input.full_name,
          role: input.role,
          empresa: input.empresa || 'Sermail, Logística Integrada Lda',
          cliente_id: input.cliente_id ?? null,
          idioma: idiomaFinal,
          ativo: input.ativo !== undefined ? input.ativo : true,
        })
        .eq('id', createdUserId);
    }

    invalidateUserProfileCache(createdUserId);
    revalidatePath('/configuracao');
    revalidatePath('/dashboard');

    return { success: true, userId: createdUserId };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

export interface ClienteTemposInput {
  VAL_MH?: number;
  EXP_MH?: number;
  VAL_MV?: number;
  EXP_MV?: number;
  VAL_DM?: number;
  EXP_DM?: number;
  VAL_DC?: number;
  EXP_DC?: number;
  VAL_SA?: number;
  EXP_SA?: number;
}

// 2. AÇÃO: Criar Cliente (Validação de Sigla <= 4 carateres e criação de tempos)
export async function criarClienteAction(input: {
  name: string;
  sigla: string;
  tipo_cliente?: TipoCliente;
  cli_primavera?: string;
  nif?: string;
  email?: string;
  telefone?: string;
  morada?: string;
  cod_postal?: string;
  localidade?: string;
  ativo?: boolean;
  tempos?: ClienteTemposInput;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  // Verificar perfil de administrador
  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem criar clientes.' };
  }

  if (!input.name || !input.sigla) {
    return { success: false, error: 'Nome e Sigla são obrigatórios.' };
  }

  const siglaFormatada = input.sigla.trim().toUpperCase();
  if (siglaFormatada.length > 4) {
    return {
      success: false,
      error: 'A Sigla regulamentar do cliente não pode exceder 4 carateres (ex: PFIZ, NOVA, BAYR).',
    };
  }

  try {
    const { data: client, error: clientErr } = await supabase
      .from('clientes')
      .insert({
        name: input.name.trim(),
        sigla: siglaFormatada,
        tipo_cliente: input.tipo_cliente || 'SF',
        cli_primavera: input.cli_primavera?.trim() || null,
        nif: input.nif?.trim() || null,
        email: input.email?.trim().toLowerCase() || null,
        telefone: input.telefone?.trim() || null,
        morada: input.morada?.trim() || null,
        cod_postal: input.cod_postal?.trim() || null,
        localidade: input.localidade?.trim() || null,
        ativo: input.ativo !== undefined ? input.ativo : true,
      })
      .select()
      .single();

    if (clientErr) {
      if (clientErr.code === '23505') {
        return { success: false, error: `Já existe um cliente com a sigla '${siglaFormatada}'.` };
      }
      return { success: false, error: `Erro ao criar cliente: ${clientErr.message}` };
    }

    // Registar tempos de validade e expiração para este cliente na tabela public.tempos
    const valMh = Number.isFinite(input.tempos?.VAL_MH) ? Number(input.tempos?.VAL_MH) : 180;
    const expMh = Number.isFinite(input.tempos?.EXP_MH) ? Number(input.tempos?.EXP_MH) : 60;
    const valMv = Number.isFinite(input.tempos?.VAL_MV) ? Number(input.tempos?.VAL_MV) : 180;
    const expMv = Number.isFinite(input.tempos?.EXP_MV) ? Number(input.tempos?.EXP_MV) : 60;
    const valDm = Number.isFinite(input.tempos?.VAL_DM) ? Number(input.tempos?.VAL_DM) : 180;
    const expDm = Number.isFinite(input.tempos?.EXP_DM) ? Number(input.tempos?.EXP_DM) : 60;
    const valDc = Number.isFinite(input.tempos?.VAL_DC) ? Number(input.tempos?.VAL_DC) : 180;
    const expDc = Number.isFinite(input.tempos?.EXP_DC) ? Number(input.tempos?.EXP_DC) : 60;
    const valSa = Number.isFinite(input.tempos?.VAL_SA) ? Number(input.tempos?.VAL_SA) : 180;
    const expSa = Number.isFinite(input.tempos?.EXP_SA) ? Number(input.tempos?.EXP_SA) : 60;

    const { error: temposErr } = await supabase.from('tempos').insert({
      id_cliente: client.id,
      sigla: siglaFormatada,
      VAL_MH: valMh,
      EXP_MH: expMh,
      VAL_MV: valMv,
      EXP_MV: expMv,
      VAL_DM: valDm,
      EXP_DM: expDm,
      VAL_DC: valDc,
      EXP_DC: expDc,
      VAL_SA: valSa,
      EXP_SA: expSa,
    });

    if (temposErr) {
      console.error('Erro ao registar tempos na criação do cliente:', temposErr);
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/stocks');
    revalidatePath('/dashboard');

    return { success: true, client };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

// 2.1 AÇÃO: Atualizar Tempos de Armazém de um Cliente
export async function atualizarTemposClienteAction(input: {
  id_cliente: string;
  sigla?: string;
  tempos: ClienteTemposInput;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);
  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores ou gestores podem configurar tempos.' };
  }

  if (!input.id_cliente) {
    return { success: false, error: 'ID do cliente é obrigatório.' };
  }

  try {
    const valMh = Number.isFinite(input.tempos.VAL_MH) ? Number(input.tempos.VAL_MH) : 180;
    const expMh = Number.isFinite(input.tempos.EXP_MH) ? Number(input.tempos.EXP_MH) : 60;
    const valMv = Number.isFinite(input.tempos.VAL_MV) ? Number(input.tempos.VAL_MV) : 180;
    const expMv = Number.isFinite(input.tempos.EXP_MV) ? Number(input.tempos.EXP_MV) : 60;
    const valDm = Number.isFinite(input.tempos.VAL_DM) ? Number(input.tempos.VAL_DM) : 180;
    const expDm = Number.isFinite(input.tempos.EXP_DM) ? Number(input.tempos.EXP_DM) : 60;
    const valDc = Number.isFinite(input.tempos.VAL_DC) ? Number(input.tempos.VAL_DC) : 180;
    const expDc = Number.isFinite(input.tempos.EXP_DC) ? Number(input.tempos.EXP_DC) : 60;
    const valSa = Number.isFinite(input.tempos.VAL_SA) ? Number(input.tempos.VAL_SA) : 180;
    const expSa = Number.isFinite(input.tempos.EXP_SA) ? Number(input.tempos.EXP_SA) : 60;

    const { data: updated, error } = await supabase
      .from('tempos')
      .upsert(
        {
          id_cliente: input.id_cliente,
          sigla: input.sigla || null,
          VAL_MH: valMh,
          EXP_MH: expMh,
          VAL_MV: valMv,
          EXP_MV: expMv,
          VAL_DM: valDm,
          EXP_DM: expDm,
          VAL_DC: valDc,
          EXP_DC: expDc,
          VAL_SA: valSa,
          EXP_SA: expSa,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id_cliente' }
      )
      .select()
      .single();

    if (error) {
      return { success: false, error: `Erro ao atualizar tempos: ${error.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/stocks');
    revalidatePath('/dashboard');

    return { success: true, tempos: updated };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

// 3. AÇÃO: Criar Artigo (Validação de Tipos Regulamentares)
export async function criarArtigoAction(input: {
  artigo_id: string;
  artigo_cli?: string;
  descricao: string;
  id_tipo_artigo: string;
  tipo_armazenamento: TipoArmazenamento;
  tratamento_lote?: boolean;
  tratamento_serie?: boolean;
  pva?: number;
  pvp?: number;
  ativo?: boolean;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  // Verificar perfil de administrador
  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem criar artigos.' };
  }

  if (!input.artigo_id || !input.descricao || !input.id_tipo_artigo || !input.tipo_armazenamento) {
    return { success: false, error: 'Preencha todos os campos obrigatórios do artigo.' };
  }

  const codigoFormatado = input.artigo_id.trim().toUpperCase();

  try {
    const { data: artigo, error: artigoErr } = await supabase
      .from('artigos')
      .insert({
        artigo_id: codigoFormatado,
        artigo_cli: input.artigo_cli ? input.artigo_cli.trim().toUpperCase() : codigoFormatado,
        descricao: input.descricao.trim(),
        id_tipo_artigo: input.id_tipo_artigo,
        tipo_armazenamento: input.tipo_armazenamento,
        tratamento_lote: input.tratamento_lote !== undefined ? input.tratamento_lote : true,
        tratamento_serie: input.tratamento_serie !== undefined ? input.tratamento_serie : false,
        pva: (input.pva !== undefined && input.pva !== null)
          ? Number(input.pva)
          : (input.pvp !== undefined && input.pvp !== null ? Number(input.pvp) : 0.00),
        ativo: input.ativo !== undefined ? input.ativo : true,
      })
      .select()
      .single();

    if (artigoErr) {
      if (artigoErr.code === '23505') {
        return { success: false, error: `Já existe um artigo com o código '${codigoFormatado}'.` };
      }
      return { success: false, error: `Erro ao criar artigo: ${artigoErr.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/dashboard');

    return { success: true, artigo };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

export async function registarTodosArtigosStockAction(
  items: {
    artigo_id: string;
    artigo_cli?: string;
    descricao?: string;
    cli_primavera?: string;
  }[]
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem registar artigos.' };
  }

  if (!items || items.length === 0) {
    return { success: false, error: 'Não existem artigos para registar.' };
  }

  const rows = items
    .map((item) => {
      const codigo = item.artigo_id.trim().toUpperCase();
      if (!codigo) return null;
      return {
        artigo_id: codigo,
        artigo_cli: item.artigo_cli ? item.artigo_cli.trim().toUpperCase() : codigo,
        descricao: (item.descricao || codigo).trim(),
        id_tipo_artigo: '80',
        tipo_armazenamento: 'TA' as TipoArmazenamento,
        tratamento_lote: true,
        tratamento_serie: false,
        pva: 0.0,
        ativo: true,
        cli_primavera: item.cli_primavera || null,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  try {
    const { data, error } = await supabase
      .from('artigos')
      .upsert(rows, { onConflict: 'artigo_cli', ignoreDuplicates: true })
      .select();

    if (error) {
      return { success: false, error: `Erro ao registar artigos: ${error.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/dashboard');

    return { success: true, count: data?.length ?? rows.length, artigos: data || [] };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

export async function criarArtigosAPartirMovimentosLinhasAction(cliPrimaveraFilter?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem criar artigos.' };
  }

  try {
    let query = supabase
      .from('movimentos_linhas')
      .select('artigo_id, artigo_cli, descricao, tipo_artigo, familia, sub_familia, cli_primavera')
      .not('artigo_id', 'is', null);

    if (cliPrimaveraFilter && cliPrimaveraFilter.trim() !== '') {
      query = query.eq('cli_primavera', cliPrimaveraFilter.trim());
    }

    const { data: movLinhas, error: movErr } = await query;
    if (movErr) {
      return { success: false, error: `Erro ao ler movimentos_linhas: ${movErr.message}` };
    }

    if (!movLinhas || movLinhas.length === 0) {
      return { success: true, count: 0, artigos: [] };
    }

    const { data: tiposValidos } = await supabase
      .from('tipos_artigo')
      .select('id_tipo_artigo');
    const validTipoSet = new Set(
      (tiposValidos || []).map((t) => String(t.id_tipo_artigo).trim())
    );
    const defaultTipo = validTipoSet.has('80')
      ? '80'
      : Array.from(validTipoSet)[0] || '80';

    const uniqueMap = new Map<string, {
      artigo_id: string;
      artigo_cli: string;
      descricao: string;
      id_tipo_artigo: string;
      tipo_armazenamento: TipoArmazenamento;
      tratamento_lote: boolean;
      tratamento_serie: boolean;
      pva: number;
      ativo: boolean;
      cli_primavera: string | null;
      familia: string | null;
      subfamilia: string | null;
    }>();

    for (const row of movLinhas) {
      const artigoId = String(row.artigo_id || '').trim().toUpperCase();
      if (!artigoId) continue;
      const cliPrim = String(row.cli_primavera || '').trim();
      const rawCli = String(row.artigo_cli || '').trim().toUpperCase();
      const artigoCli = rawCli || `${cliPrim || '0000'}-${artigoId}`;

      if (!uniqueMap.has(artigoCli)) {
        const rawTipo = String(row.tipo_artigo || '').trim().toUpperCase();
        const mappedTipo =
          rawTipo === 'MH' ? '80' : rawTipo === 'DM' ? '81' : rawTipo === 'DC' ? '82' : rawTipo === 'SA' ? '84' : rawTipo;
        const idTipoArtigo = validTipoSet.has(mappedTipo) ? mappedTipo : defaultTipo;

        uniqueMap.set(artigoCli, {
          artigo_id: artigoId,
          artigo_cli: artigoCli,
          descricao: String(row.descricao || artigoId).trim(),
          id_tipo_artigo: idTipoArtigo,
          tipo_armazenamento: 'TA',
          tratamento_lote: true,
          tratamento_serie: false,
          pva: 0.0,
          ativo: true,
          cli_primavera: cliPrim || null,
          familia: row.familia ? String(row.familia).trim() : null,
          subfamilia: row.sub_familia ? String(row.sub_familia).trim() : null,
        });
      }
    }

    const rows = Array.from(uniqueMap.values());
    if (rows.length === 0) {
      return { success: true, count: 0, artigos: [] };
    }

    const { data: inserted, error: upsertErr } = await supabase
      .from('artigos')
      .upsert(rows, { onConflict: 'artigo_cli', ignoreDuplicates: true })
      .select();

    if (upsertErr) {
      return { success: false, error: `Erro ao criar artigos: ${upsertErr.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/dashboard');

    return { success: true, count: inserted?.length ?? 0, artigos: inserted || [] };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

export async function atualizarArtigoAction(input: {
  artigo_cli: string;
  artigo_id: string;
  descricao: string;
  id_tipo_artigo: string;
  tipo_armazenamento: TipoArmazenamento;
  tratamento_lote: boolean;
  tratamento_serie: boolean;
  ativo: boolean;
  familia?: string | null;
  subfamilia?: string | null;
  cli_primavera?: string | null;
  pva?: number | null;
  valor_unitario?: number | null;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem editar artigos.' };
  }

  try {
    const { data, error } = await supabase
      .from('artigos')
      .update({
        artigo_id: input.artigo_id.trim().toUpperCase(),
        descricao: input.descricao.trim(),
        id_tipo_artigo: input.id_tipo_artigo,
        tipo_armazenamento: input.tipo_armazenamento,
        tratamento_lote: input.tratamento_lote,
        tratamento_serie: input.tratamento_serie,
        ativo: input.ativo,
        familia: input.familia?.trim() || null,
        subfamilia: input.subfamilia?.trim() || null,
        cli_primavera: input.cli_primavera?.trim() || null,
        pva: input.pva !== undefined && input.pva !== null ? Number(input.pva) : 0,
        valor_unitario:
          input.valor_unitario !== undefined && input.valor_unitario !== null
            ? Number(input.valor_unitario)
            : 0,
        updated_at: new Date().toISOString(),
      })
      .eq('artigo_cli', input.artigo_cli)
      .select()
      .single();

    if (error) {
      return { success: false, error: `Erro ao atualizar artigo: ${error.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/dashboard');

    return { success: true, artigo: data };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

export async function eliminarArtigoAction(artigoCli: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem eliminar artigos.' };
  }

  try {
    const { error } = await supabase
      .from('artigos')
      .delete()
      .eq('artigo_cli', artigoCli);

    if (error) {
      if (error.code === '23503') {
        return {
          success: false,
          error: 'Não é possível eliminar este artigo porque já tem movimentos ou linhas de pedidos associados.',
        };
      }
      return { success: false, error: `Erro ao eliminar artigo: ${error.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/dashboard');

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

export async function atualizarUtilizadorAction(input: {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  cliente_id?: string | null;
  ativo: boolean;
  password?: string;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores podem editar utilizadores.' };
  }

  if (input.password && input.password.trim().length > 0 && input.password.trim().length < 6) {
    return { success: false, error: 'A nova password deve ter pelo menos 6 caracteres.' };
  }

  try {
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (input.password && input.password.trim().length >= 6 && !serviceRoleKey) {
      return {
        success: false,
        error: 'Para alterar a password de outro utilizador é necessário configurar SUPABASE_SERVICE_ROLE_KEY no .env.local.',
      };
    }

    if (serviceRoleKey) {
      const supabaseAdmin = createSupabaseAdmin(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        serviceRoleKey,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const authUpdatePayload: {
        email?: string;
        password?: string;
        user_metadata?: { full_name: string; role: UserRole };
      } = {
        email: input.email.trim(),
        user_metadata: {
          full_name: input.full_name.trim(),
          role: input.role,
        },
      };
      if (input.password && input.password.trim().length >= 6) {
        authUpdatePayload.password = input.password.trim();
      }

      const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(
        input.id,
        authUpdatePayload
      );
      if (authErr) {
        return { success: false, error: `Erro ao atualizar autenticação: ${authErr.message}` };
      }
    }

    const dbClient = serviceRoleKey
      ? createSupabaseAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : supabase;

    const { data: updatedUser, error: dbErr } = await dbClient
      .from('users')
      .update({
        full_name: input.full_name.trim(),
        email: input.email.trim(),
        role: input.role,
        cliente_id: input.cliente_id || null,
        ativo: input.ativo,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.id)
      .select()
      .single();

    if (dbErr) {
      return { success: false, error: `Erro ao atualizar utilizador: ${dbErr.message}` };
    }

    revalidatePath('/configuracao');
    return { success: true, user: updatedUser };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado';
    return { success: false, error: msg };
  }
}

// 3.1 AÇÃO: Limpar Todos os Artigos (Acesso restrito a Administradores e Gestores)
export async function limparArtigosAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);

  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem limpar o catálogo de artigos.' };
  }

  try {
    const { error: deleteErr, count } = await supabase
      .from('artigos')
      .delete({ count: 'exact' })
      .neq('artigo_id', '');

    if (deleteErr) {
      if (deleteErr.code === '23503') {
        return {
          success: false,
          error: 'Não é possível limpar o catálogo de artigos pois existem movimentos de stock ou linhas de pedidos associados a estes artigos.',
        };
      }
      console.error('Erro ao limpar artigos:', deleteErr);
      return { success: false, error: `Erro ao limpar artigos: ${deleteErr.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/dashboard');
    revalidatePath('/stocks');

    return { success: true, count: count ?? 0 };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado ao limpar artigos';
    return { success: false, error: msg };
  }
}

// 3.2 AÇÃO: Importar Catálogo de Artigos em Lote (Upsert na tabela artigos)
export async function importarArtigosAction(rows: ArtigoImportInput[], fallbackSigla?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);

  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem importar artigos.' };
  }

  if (!rows || rows.length === 0) {
    return { success: false, error: 'O ficheiro não contém artigos válidos para importar.' };
  }

  try {
    // 1. Garantir deduplicação estrita de artigo_cli para evitar erro de concorrência do Postgres (código 21000)
    const uniqueMap = new Map<string, ArtigoImportInput>();
    for (const r of rows) {
      const code = (r.artigo_id || '').trim().toUpperCase();
      if (code) {
        let cli = r.artigo_cli ? r.artigo_cli.trim() : '';
        const cliprim = r.cli_primavera ? r.cli_primavera.trim() : '';
        if (!cli && cliprim) {
          cli = cliprim + '-' + code;
        } else if (!cli && fallbackSigla) {
          cli = fallbackSigla + '-' + code;
        } else if (!cli) {
          cli = code; // Fallback se não houver sigla
        }

        uniqueMap.set(cli, {
          ...r,
          artigo_id: code,
          descricao: (r.descricao || '').trim() || code,
          artigo_cli: cli,
          cli_primavera: cliprim || undefined,
          familia: (r.familia || '').trim() || undefined,
          sub_familia: (r.sub_familia || r.subfamilia || '').trim() || undefined,
        });
      }
    }

    const uniqueRows = Array.from(uniqueMap.values());
    if (uniqueRows.length === 0) {
      return { success: false, error: 'Nenhum código de artigo válido encontrado.' };
    }

    const BATCH_SIZE = 250;
    let totalUpserted = 0;
    const allUpsertedData: any[] = [];

    for (let i = 0; i < uniqueRows.length; i += BATCH_SIZE) {
      const batch = uniqueRows.slice(i, i + BATCH_SIZE).map((r) => ({
        artigo_id: r.artigo_id,
        artigo_cli: r.artigo_cli,
        descricao: r.descricao,
        id_tipo_artigo: r.id_tipo_artigo || '80',
        tipo_armazenamento: r.tipo_armazenamento || 'TA',
        tratamento_lote: parseArtigoBoolean(r.tratamento_lote, true),
        tratamento_serie: parseArtigoBoolean(r.tratamento_serie, false),
        familia: r.familia || null,
        subfamilia: r.sub_familia || r.subfamilia || null,
        cli_primavera: r.cli_primavera || null,
        pva: r.pva !== undefined && r.pva !== null
          ? Number(r.pva)
          : (r.pvp !== undefined && r.pvp !== null ? Number(r.pvp) : 0.00),
        ativo: parseArtigoBoolean(r.ativo, true),
      }));

      const { data: upsertedBatch, error: upsertErr } = await supabase
        .from('artigos')
        .upsert(batch, { onConflict: 'artigo_cli' })
        .select();

      if (upsertErr) {
        console.error('Erro ao importar lote em artigos:', upsertErr);
        return {
          success: false,
          error: `Erro na gravação (lote ${Math.floor(i / BATCH_SIZE) + 1}): ${upsertErr.message}`,
        };
      }

      if (upsertedBatch) {
        allUpsertedData.push(...upsertedBatch);
      }
      totalUpserted += batch.length;
    }

    revalidatePath('/configuracao');
    revalidatePath('/pedidos');
    revalidatePath('/dashboard');
    revalidatePath('/stocks');

    return { success: true, count: totalUpserted, artigos: allUpsertedData };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado na importação de artigos';
    return { success: false, error: msg };
  }
}

// 4. AÇÃO: Enviar Email de Teste para o Administrador (Aba Email)
export async function enviarEmailTesteConfigAction(destinatarioCustom?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, recipients: [] as string[], error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  // Verificar perfil de administrador
  const { data: profile } = await supabase
    .from('users')
    .select('role, full_name, email')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, recipients: [] as string[], error: 'Acesso negado: Apenas administradores podem disparar emails de teste.' };
  }

  const { enviarEmailTesteAdmin } = await import('@/lib/email');

  const rawInput = destinatarioCustom?.trim() || profile?.email || user.email || 'jccmmelo@gmail.com, joao.melo@sermail.pt';
  const listaDestinatarios = rawInput.split(/[,;\s]+/).map((e: string) => e.trim()).filter(Boolean);

  const result = await enviarEmailTesteAdmin({
    destinatarios: listaDestinatarios,
    solicitanteNome: profile?.full_name || 'Administrador Farma',
    solicitanteEmail: user.email || profile?.email || 'admin@sermail.pt',
  });

  return result;
}

// 8. AÇÃO: Limpar Registos das tabelas movimentos e movimentos_linhas
export async function limparMovimentosAction(clienteId?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão para continuar.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);
  if (!isManagerOrAdmin) {
    return {
      success: false,
      error: 'Acesso negado: Apenas administradores e gestores podem limpar as tabelas de movimentos.',
    };
  }

  try {
    let totalCount = 0;

    if (clienteId && clienteId !== 'todos') {
      const { data: clientObj } = await supabase
        .from('clientes')
        .select('sigla')
        .eq('id', clienteId)
        .single();
      
      const sigla = clientObj?.sigla;

      const { error: deleteMovErr, count } = await supabase
        .from('movimentos')
        .delete({ count: 'exact' })
        .eq('cliente_id', clienteId);

      if (deleteMovErr) {
        console.error('Erro ao limpar movimentos por cliente:', deleteMovErr);
        return { success: false, error: `Erro ao limpar movimentos: ${deleteMovErr.message}` };
      }
      totalCount = count ?? 0;

      // Limpar também eventuais linhas em movimentos_linhas associadas à sigla do cliente
      if (sigla) {
        await supabase
          .from('movimentos_linhas')
          .delete()
          .or(`sigla.eq.${sigla},cliente_ser.eq.${sigla}`);
      }
    } else {
      // Limpeza de ambas as tabelas (movimentos_linhas e movimentos)
      const { error: deleteLinhasErr } = await supabase
        .from('movimentos_linhas')
        .delete()
        .neq('doc_linha', '');

      if (deleteLinhasErr) {
        console.error('Erro ao limpar movimentos_linhas:', deleteLinhasErr);
      }

      const { error: deleteMovErr, count } = await supabase
        .from('movimentos')
        .delete({ count: 'exact' })
        .neq('documento_ref', '');

      if (deleteMovErr) {
        console.error('Erro ao limpar movimentos:', deleteMovErr);
        return { success: false, error: `Erro ao limpar movimentos: ${deleteMovErr.message}` };
      }
      totalCount = count ?? 0;
    }

    revalidatePath('/configuracao');
    revalidatePath('/stocks');
    revalidatePath('/dashboard');
    revalidatePath('/pedidos');
    revalidatePath('/historico-pedidos');
    return { success: true, count: totalCount };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado ao limpar movimentos';
    return { success: false, error: msg };
  }
}


// 12. AÇÃO: Importar Movimentos ERP para plat_movimentos
export async function importarPlatMovimentosAction(
  rows: PlatMovimentoRow[],
  defaultClientId?: string
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador ou Gestor.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role, cliente_id')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);
  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem importar movimentos ERP.' };
  }

  if (!rows || rows.length === 0) {
    return { success: false, error: 'Nenhum registo de movimentos ERP fornecido para importação.' };
  }

  try {
    const { data: clientsData } = await supabase.from('clientes').select('id, sigla, name');
    const clientMapBySigla = new Map<string, string>();
    const clientMapById = new Map<string, string>();

    (clientsData || []).forEach((c) => {
      if (c.sigla) clientMapBySigla.set(c.sigla.toUpperCase(), c.id);
      if (c.id) clientMapById.set(c.id, c.sigla);
    });

    const fallbackClientId = defaultClientId || profile?.cliente_id;

    const BATCH_SIZE = 250;
    let totalInserted = 0;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows
        .slice(i, i + BATCH_SIZE)
        .map((r) => preparePlatMovimentoForDb(r, fallbackClientId, clientMapBySigla, clientMapById));

      const { error: insertErr } = await supabase
        .from('plat_movimentos')
        .upsert(batch, { onConflict: 'doc_linha' });

      if (insertErr) {
        console.error('Erro ao gravar lote em plat_movimentos:', insertErr);
        return {
          success: false,
          error: `Erro na gravação (lote ${Math.floor(i / BATCH_SIZE) + 1}): ${insertErr.message}`,
        };
      }
      totalInserted += batch.length;
    }

    revalidatePath('/configuracao');
    return { success: true, count: totalInserted };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado na importação de plat_movimentos';
    return { success: false, error: msg };
  }
}

// 13. AÇÃO: Limpar Registos de plat_movimentos
export async function limparPlatMovimentosAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Apenas administradores podem limpar a tabela plat_movimentos.' };
  }

  try {
    const { error } = await supabase.from('plat_movimentos').delete().neq('doc_linha', '');
    if (error) {
      return { success: false, error: error.message };
    }
    revalidatePath('/configuracao');
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao limpar plat_movimentos';
    return { success: false, error: msg };
  }
}




// 15. AÇÃO: Transferir de plat_movimentos para movimentos (1º Passo: Cabeçalhos/Documentos)
export async function transferirPlatMovimentosParaMovimentosAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão para continuar.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);
  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem executar esta ação.' };
  }

  try {
    const { data, error } = await supabase.rpc('transferir_plat_movimentos_para_movimentos');
    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/configuracao');
    revalidatePath('/stocks');
    revalidatePath('/dashboard');
    revalidatePath('/pedidos');

    const linhas = typeof data === 'object' && data !== null 
      ? Number((data as any).linhas ?? (data as any).count ?? 0) 
      : (typeof data === 'number' ? data : 0);
    const documentos = typeof data === 'object' && data !== null 
      ? Number((data as any).documentos ?? 0) 
      : 0;
    const ignoradas = typeof data === 'object' && data !== null
      ? Number((data as any).linhas_existentes_ignoradas ?? 0)
      : 0;

    return { 
      success: true, 
      count: linhas,
      linhas,
      documentos,
      ignoradas,
      data 
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao transferir movimentos';
    return { success: false, error: msg };
  }
}

// 10. AÇÃO: Criar artigos a partir da tabela plat_movimentos
export async function criarArtigosAPartirPlatMovimentosAction(clientId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  try {
    const { data: client, error: clientErr } = await supabase
      .from('clientes')
      .select('sigla, cli_primavera')
      .eq('id', clientId)
      .single();

    if (clientErr || !client) {
      return { success: false, error: 'Cliente não encontrado.' };
    }

    const clientSigla = client.sigla.toUpperCase();
    const clientCliPrimavera = client.cli_primavera || null;

    // Buscar artigos distintos da plat_movimentos
    const { data: movimentos, error: movErr } = await supabase
      .from('plat_movimentos')
      .select('artigo_id, artigo_cli, descricao, tipo_artigo, familia, sub_familia, cli_primavera')
      .not('artigo_id', 'is', null);

    if (movErr || !movimentos) {
      return { success: false, error: 'Erro ao ler plat_movimentos.' };
    }

    // Remover duplicados por artigo_cli ou artigo_id
    const artigosMap = new Map<string, any>();
    movimentos.forEach((m: any) => {
      const artId = (m.artigo_id || '').trim().toUpperCase();
      if (!artId) return;

      const fallbackPrefix = clientCliPrimavera || m.cli_primavera || clientSigla;
      const artCli = m.artigo_cli?.trim() || `${fallbackPrefix}-${artId}`;
      const key = artCli.toUpperCase();

      if (!artigosMap.has(key)) {
        artigosMap.set(key, { ...m, artigo_id: artId, artigo_cli: artCli });
      }
    });

    const uniqueArtigos = Array.from(artigosMap.values());
    if (uniqueArtigos.length === 0) {
      return { success: false, error: 'Nenhum artigo encontrado em plat_movimentos.' };
    }

    const batch = uniqueArtigos.map((r: any) => {
      const tipoArt = (r.tipo_artigo || r.tipoartigo || '').trim().toUpperCase();
      return {
        artigo_id: r.artigo_id,
        artigo_cli: r.artigo_cli,
        descricao: r.descricao?.trim() || r.artigo_id,
        tipo_artigo: ['MH', 'MV', 'DM', 'DC', 'SC', '80', '84'].includes(tipoArt) ? tipoArt : 'MH',
        tipo_armazenamento: 'TA',
        familia: r.familia?.trim() || null,
        subfamilia: (r.sub_familia || r.subfamilia || '').trim() || null,
        cli_primavera: r.cli_primavera?.trim() || clientCliPrimavera || null,
        ativo: true
      };
    });

    // Inserir os artigos, ignorando duplicados
    const { error: insertErr } = await supabase.from('artigos').upsert(batch, { onConflict: 'artigo_cli' });

    if (insertErr) {
      console.error('Erro ao inserir artigos de plat_movimentos:', insertErr);
      return { success: false, error: 'Erro ao inserir artigos: ' + insertErr.message };
    }

    revalidatePath('/configuracao');
    revalidatePath('/dashboard');
    return { success: true, count: batch.length };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado ao criar artigos.';
    return { success: false, error: msg };
  }
}

// 12. AÇÃO: Importar ficheiro de Transporte (Torrestir) para a tabela torrestir_status
export async function importarTransporteAction(rows: any[]) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);

  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem importar transporte.' };
  }

  if (!rows || rows.length === 0) {
    return { success: false, error: 'O ficheiro não contém linhas de transporte válidas para importar.' };
  }

  try {
    const BATCH_SIZE = 500;
    let totalInserted = 0;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      const { error: insertErr } = await supabase.from('torrestir_status').insert(batch);

      if (insertErr) {
        console.error('Erro ao inserir lote em torrestir_status:', insertErr);
        return { success: false, error: `Erro na gravação (lote ${Math.floor(i / BATCH_SIZE) + 1}): ${insertErr.message}` };
      }
      totalInserted += batch.length;
    }

    revalidatePath('/configuracao');
    return { success: true, count: totalInserted };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado na importação de transporte';
    return { success: false, error: msg };
  }
}

// 13. AÇÃO: Importar registos para a tabela public.stock
export async function importarStockAction(rows: StockImportRow[], defaultCliente?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador ou Gestor.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);

  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem importar stock.' };
  }

  if (!rows || rows.length === 0) {
    return { success: false, error: 'Nenhum registo de stock válido para importar.' };
  }

  try {
    const BATCH_SIZE = 500;
    let totalUpserted = 0;

    // Normalizar registos
    const preparedRows = rows.map((r) => {
      let cleanId = r.id?.trim();
      if (cleanId && cleanId.startsWith('{') && cleanId.endsWith('}')) {
        cleanId = cleanId.slice(1, -1).trim();
      }
      const artigoId = (r.artigo_id || r.artigo || '').trim();
      return {
        id: cleanId || undefined,
        cliente_ser: (r.cliente_ser || defaultCliente || '').trim(),
        entidade: r.entidade ? r.entidade.trim() : null,
        sigla: r.sigla ? r.sigla.trim() : (r.cliente_ser ? r.cliente_ser.trim() : null),
        artigo_id: artigoId,
        descricao: r.descricao ? r.descricao.trim() : null,
        armazem: (r.armazem || '').trim(),
        localizacao: r.localizacao ? r.localizacao.trim() : null,
        lote: r.lote ? r.lote.trim() : null,
        stock: Number(r.stock) || 0,
        data_stock: r.data_stock || null,
        validade: r.validade || null,
        data_fabrico: r.data_fabrico || null,
      };
    }).filter((r) => r.cliente_ser && r.artigo_id && r.armazem);

    if (preparedRows.length === 0) {
      return { success: false, error: 'Nenhum registo continha os campos obrigatórios (cliente_ser, artigo_id, armazem).' };
    }

    for (let i = 0; i < preparedRows.length; i += BATCH_SIZE) {
      const batch = preparedRows.slice(i, i + BATCH_SIZE);
      const { error: upsertErr } = await supabase
        .from('stock')
        .upsert(batch, { onConflict: 'id' });

      if (upsertErr) {
        console.error('Erro ao gravar lote na tabela stock:', upsertErr);
        return {
          success: false,
          error: `Erro na gravação (lote ${Math.floor(i / BATCH_SIZE) + 1}): ${upsertErr.message}`,
        };
      }
      totalUpserted += batch.length;
    }

    revalidatePath('/configuracao');
    revalidatePath('/stocks');
    return { success: true, count: totalUpserted };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado na gravação de stock';
    return { success: false, error: msg };
  }
}

// 14. AÇÃO: Limpar registos da tabela public.stock
export async function limparStockAction(cliente_ser?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);

  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem limpar a tabela de stock.' };
  }

  try {
    let query = supabase.from('stock').delete();
    if (cliente_ser && cliente_ser !== 'all') {
      query = query.eq('cliente_ser', cliente_ser);
    } else {
      query = query.neq('id', '00000000-0000-0000-0000-000000000000');
    }

    const { error: delErr } = await query;
    if (delErr) {
      return { success: false, error: `Erro ao limpar tabela stock: ${delErr.message}` };
    }

    revalidatePath('/configuracao');
    revalidatePath('/stocks');
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao limpar tabela stock';
    return { success: false, error: msg };
  }
}

// 15. AÇÃO: Obter resumo estatístico da tabela public.stock
export async function obterStockStatsAction() {
  const supabase = await createClient();
  try {
    const { count, error } = await supabase
      .from('stock')
      .select('*', { count: 'exact', head: true });

    if (error) throw error;
    return { success: true, count: count ?? 0 };
  } catch (err: unknown) {
    return { success: false, count: 0 };
  }
}

// 16. AÇÃO: Importar Faturas para public.faturas
export async function importarFaturasAction(rows: FaturaRow[]) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador ou Gestor.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);
  if (!isManagerOrAdmin) {
    return { success: false, error: 'Acesso negado: Apenas administradores e gestores podem importar faturas.' };
  }

  if (!rows || rows.length === 0) {
    return { success: false, error: 'Nenhum registo de fatura fornecido para importação.' };
  }

  try {
    const BATCH_SIZE = 200;
    let totalInserted = 0;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE).map((r) => ({
        documento_ref: r.documento_ref.trim(),
        data: r.data || null,
        entidade: r.entidade ? r.entidade.trim() : null,
        tipo_doc: r.tipo_doc ? r.tipo_doc.trim() : null,
        num_doc: r.num_doc ? r.num_doc.trim() : null,
        documento: r.documento ? r.documento.trim() : null,
        requisicao: r.requisicao ? r.requisicao.trim() : null,
        num_contribuinte: r.num_contribuinte ? r.num_contribuinte.trim() : null,
        total_iva: Number(r.total_iva) || 0,
        total_merc: Number(r.total_merc) || 0,
        total_outros: Number(r.total_outros) || 0,
        total_desc: Number(r.total_desc) || 0,
        nome: r.nome ? r.nome.trim() : null,
        morada: r.morada ? r.morada.trim() : null,
        localidade: r.localidade ? r.localidade.trim() : null,
        cod_postal: r.cod_postal ? r.cod_postal.trim() : null,
        cod_postal_localidade: r.cod_postal_localidade ? r.cod_postal_localidade.trim() : null,
        pais: r.pais ? r.pais.trim() : null,
        nome_entrega: r.nome_entrega ? r.nome_entrega.trim() : null,
        morada_entrega: r.morada_entrega ? r.morada_entrega.trim() : null,
        cod_postal_localidade_entrega: r.cod_postal_localidade_entrega ? r.cod_postal_localidade_entrega.trim() : null,
        cod_postal_entrega: r.cod_postal_entrega ? r.cod_postal_entrega.trim() : null,
        localidade_entrega: r.localidade_entrega ? r.localidade_entrega.trim() : null,
        entidade_entrega: r.entidade_entrega ? r.entidade_entrega.trim() : null,
        cli_primavera: r.cli_primavera ? r.cli_primavera.trim() : null,
        sigla: r.sigla ? r.sigla.trim() : null,
        cliente_ser: r.cliente_ser ? r.cliente_ser.trim() : null,
        num_linha: r.num_linha ?? null,
        doc_linha: r.doc_linha ? r.doc_linha.trim() : null,
        artigo: r.artigo ? r.artigo.trim() : null,
        descricao: r.descricao ? r.descricao.trim() : null,
        lote: r.lote ? r.lote.trim() : null,
        valor_unitario: Number(r.valor_unitario) || 0,
        valor_adicional: Number(r.valor_adicional) || 0,
        valor_abater: Number(r.valor_abater) || 0,
        quantidade: Number(r.quantidade) || 0,
      }));

      const dedupedMap = new Map<string, any>();
      for (let idx = 0; idx < batch.length; idx++) {
        const item = batch[idx];
        const key = item?.doc_linha || (item?.documento_ref ? `${item.documento_ref}-${item.num_linha ?? idx + 1}` : null);
        if (key) {
          dedupedMap.set(key, { ...item, doc_linha: key });
        }
      }
      const dedupedBatch = Array.from(dedupedMap.values());

      const { error: insertErr } = await supabase
        .from('faturas')
        .upsert(dedupedBatch, { onConflict: 'doc_linha' });

      if (insertErr) {
        console.error('Erro ao gravar lote em faturas:', insertErr);
        return {
          success: false,
          error: `Erro na gravação (lote ${Math.floor(i / BATCH_SIZE) + 1}): ${insertErr.message}`,
        };
      }
      totalInserted += batch.length;
    }

    revalidatePath('/configuracao');
    revalidatePath('/dashboard');
    return { success: true, count: totalInserted };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado na importação de faturas';
    return { success: false, error: msg };
  }
}

// 17. AÇÃO: Limpar Registos da tabela public.faturas
export async function limparFaturasAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isAdmin } = checkUserRole(user, profile);
  if (!isAdmin) {
    return { success: false, error: 'Apenas administradores podem limpar a tabela faturas.' };
  }

  try {
    const { error } = await supabase.from('faturas').delete().neq('documento_ref', '');
    if (error) {
      return { success: false, error: error.message };
    }
    revalidatePath('/configuracao');
    revalidatePath('/dashboard');
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao limpar faturas';
    return { success: false, error: msg };
  }
}

// 18. AÇÃO: Obter resumo estatístico da tabela public.faturas
export async function obterFaturasStatsAction() {
  const supabase = await createClient();
  try {
    const { count, error } = await supabase
      .from('faturas')
      .select('*', { count: 'exact', head: true });

    if (error) throw error;
    return { success: true, count: count ?? 0 };
  } catch (err: unknown) {
    return { success: false, count: 0 };
  }
}

// 19. AÇÃO: Guardar Parâmetro de Configuração
export async function guardarConfiguracaoAction(chave: string, valor: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão expirada. Inicie sessão como Administrador ou Gestor.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);
  if (!isManagerOrAdmin) {
    return { success: false, error: 'Apenas administradores e gestores podem alterar configurações.' };
  }

  if (!chave?.trim()) {
    return { success: false, error: 'Chave de configuração inválida.' };
  }

  const cleanChave = chave.trim();
  const cleanValor = valor?.trim() || '';

  // Validação específica se for lista de emails do template de pedidos
  if (cleanChave === 'email_template_pedidos_destinatarios' && cleanValor) {
    const emails = cleanValor
      .split(/[,;\n\r\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmails = emails.filter((e) => !emailRegex.test(e));
    if (invalidEmails.length > 0) {
      return {
        success: false,
        error: `Os seguintes endereços de email são inválidos: ${invalidEmails.join(', ')}`,
      };
    }
  }

  // Validação específica para tempo de inatividade (mínimo 1 minuto)
  if (cleanChave === 'tempo_inatividade_minutos') {
    const mins = Number(cleanValor);
    if (!Number.isInteger(mins) || mins < 1 || mins > 1440) {
      return {
        success: false,
        error: 'O tempo de inatividade deve ser um número inteiro entre 1 e 1440 minutos.',
      };
    }
  }

  try {
    const { error } = await supabase
      .from('configuracoes')
      .upsert({
        chave: cleanChave,
        valor: cleanValor,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      });

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/configuracao');
    if (cleanChave === 'tempo_inatividade_minutos') {
      revalidatePath('/', 'layout');
    }
    return { success: true, valor: cleanValor };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao guardar configuração.';
    return { success: false, error: msg };
  }
}

// 20. AÇÃO: Obter Parâmetro de Configuração
export async function obterConfiguracaoAction(chave: string) {
  const supabase = await createClient();
  try {
    const { data, error } = await supabase
      .from('configuracoes')
      .select('chave, valor, descricao, updated_at')
      .eq('chave', chave)
      .maybeSingle();

    if (error) throw error;
    return { success: true, data };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao consultar configuração' };
  }
}

// 21. AÇÃO: Enviar Email de Teste com o Template de Pedidos (Excel)
export async function enviarEmailTesteTemplateAction(destinatariosCustom?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, recipients: [] as string[], error: 'Sessão expirada. Inicie sessão como Administrador ou Gestor.' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role, full_name, email')
    .eq('id', user.id)
    .single();

  const { isManagerOrAdmin } = checkUserRole(user, profile);
  if (!isManagerOrAdmin) {
    return { success: false, recipients: [] as string[], error: 'Apenas administradores e gestores podem disparar emails de teste.' };
  }

  const { enviarEmailTemplatePedidoAdmin, obterDestinatariosTemplatePedidos } = await import('@/lib/email');

  let recipients: string[] = [];
  if (destinatariosCustom && destinatariosCustom.trim()) {
    recipients = destinatariosCustom
      .split(/[,;\n\r\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e && e.includes('@'));
  } else {
    recipients = await obterDestinatariosTemplatePedidos();
  }

  if (recipients.length === 0) {
    return { success: false, recipients: [] as string[], error: 'Nenhum destinatário válido indicado para o envio de teste.' };
  }

  const dadosMock = {
    nr_pedido: 'TESTE-TEMPLATE',
    ref_documento: 'REF-DIAGNOSTICO',
    cliente_nome: 'Farmácia de Demonstração',
    cliente_sigla: 'DEMO',
    cliente_nif: '501234567',
    nome_destinatario: 'Farmácia Central de Teste',
    morada: 'Avenida Principal, Lote 1',
    codigo_postal: '1000-001',
    localidade: 'Lisboa',
    pais: 'Portugal',
    data_pedido: new Date().toISOString().split('T')[0],
    observacoes: 'Email de teste enviado a partir da configuração do Servidor de Email.',
    utilizador_nome: profile?.full_name || 'Administrador Farma',
    utilizador_email: user.email || 'admin@sermail.pt',
    linhas: [
      {
        artigo_id: 'ART-001',
        descricao: 'Artigo Demonstração Teste A',
        lote: 'LOTE-TESTE-1',
        validade: '2027-12-31',
        quantidade: 10,
        armazem: 'DEMO01',
        tipo_artigo: '80',
        familia: 'MED',
        sub_familia: 'FARMA',
      },
    ],
  };

  const result = await enviarEmailTemplatePedidoAdmin(dadosMock, recipients);
  return result;
}
