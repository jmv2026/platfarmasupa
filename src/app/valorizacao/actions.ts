'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';

export async function guardarValoresUnitariosAction(
  items: { artigo_cli: string; valor_unitario: number }[]
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Utilizador não autenticado.' };
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const dbClient = serviceRoleKey
    ? createSupabaseAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : supabase;

  try {
    const results = await Promise.all(
      items.map((item) =>
        dbClient
          .from('artigos')
          .update({ valor_unitario: Math.max(0, Number(item.valor_unitario) || 0) })
          .eq('artigo_cli', item.artigo_cli)
      )
    );

    const firstErr = results.find((r) => r.error)?.error;
    if (firstErr) {
      return { success: false, error: firstErr.message };
    }

    revalidatePath('/valorizacao');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao guardar valores.' };
  }
}
