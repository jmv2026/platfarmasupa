import { redirect } from 'next/navigation';
import { getAuthContext } from '@/lib/supabase/session';
import { fetchAllRowsFast } from '@/lib/supabase/pagination';
import AppHeader from '@/components/navigation/app-header';
import ValorizacaoView from './valorizacao-view';

export const dynamic = 'force-dynamic';
export const revalidate = 30;

export const metadata = {
  title: 'Valorização | PlatFarma',
};

export default async function ValorizacaoPage() {
  const { supabase, user, profile, isManagerOrAdmin, userClientId } = await getAuthContext();

  if (!user) {
    redirect('/login');
  }

  let clientsQuery = supabase.from('clientes').select('id, name, sigla, cli_primavera, ativo').eq('ativo', true).order('name');
  if (!isManagerOrAdmin && userClientId) {
    clientsQuery = clientsQuery.eq('id', userClientId);
  }

  const fetchArtigos = () =>
    fetchAllRowsFast<any>((from, to, countMode) => {
      const q = supabase
        .from('artigos')
        .select('artigo_id, artigo_cli, descricao, cli_primavera, valor_unitario', countMode ? { count: countMode } : undefined)
        .order('artigo_id', { ascending: true })
        .range(from, to);
      return q;
    }, 2000);

  const fetchStockAtual = () =>
    fetchAllRowsFast<any>((from, to, countMode) => {
      let q = supabase
        .from('vw_stock_atual')
        .select('cliente_id, cliente_sigla, artigo_id, tipo_armazem, stock', countMode ? { count: countMode } : undefined)
        .range(from, to);
      if (!isManagerOrAdmin && userClientId) {
        q = q.eq('cliente_id', userClientId);
      }
      return q;
    }, 2000);

  const [{ data: clients }, artigosRaw, stockRaw] = await Promise.all([
    clientsQuery,
    fetchArtigos(),
    fetchStockAtual(),
  ]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <AppHeader userProfile={profile} userEmail={user.email} activeTab="valorizacao" />
      <ValorizacaoView
        clients={clients || []}
        artigos={artigosRaw || []}
        stockAtual={stockRaw || []}
        isManagerOrAdmin={isManagerOrAdmin}
        userClientId={userClientId}
      />
    </div>
  );
}
