'use client';

import React, { useState, useMemo } from 'react';
import { useLanguage } from '@/lib/i18n/context';
import { guardarValoresUnitariosAction } from './actions';

interface ClientItem {
  id: string;
  name: string;
  sigla: string;
  cli_primavera?: string | null;
}

interface ArtigoItem {
  artigo_id: string;
  artigo_cli: string;
  descricao?: string | null;
  cli_primavera?: string | null;
  valor_unitario?: number | string | null;
}

interface StockItem {
  cliente_id: string;
  cliente_sigla?: string | null;
  artigo_id: string;
  tipo_armazem?: string | null;
  stock: number;
}

interface ValorizacaoViewProps {
  clients: ClientItem[];
  artigos: ArtigoItem[];
  stockAtual: StockItem[];
  isManagerOrAdmin: boolean;
  userClientId: string | null;
}

export default function ValorizacaoView({
  clients,
  artigos,
  stockAtual,
  isManagerOrAdmin,
  userClientId,
}: ValorizacaoViewProps) {
  const { language } = useLanguage();

  const labels = useMemo(() => {
    if (language === 'en') {
      return {
        title: 'Stock Valuation',
        subtitle: 'View all client articles and set the unit value of each article to calculate total stock valuation.',
        totalArticles: 'Total Articles',
        unitsInStock: 'Units in Stock',
        totalStockValue: 'Total Stock Value',
      };
    }
    if (language === 'es') {
      return {
        title: 'Valoración de Stock',
        subtitle: 'Consulte todos los artículos del cliente y defina el valor unitario de cada artículo para calcular la valoración total del stock.',
        totalArticles: 'Total de Artículos',
        unitsInStock: 'Unidades en Stock',
        totalStockValue: 'Valor Total del Stock',
      };
    }
    return {
      title: 'Valorização de Stock',
      subtitle: 'Consulte todos os artigos do cliente e defina o valor unitário de cada artigo para calcular a valorização total do stock.',
      totalArticles: 'Total de Artigos',
      unitsInStock: 'Unidades em Stock',
      totalStockValue: 'Valor Total do Stock',
    };
  }, [language]);

  const [selectedClientId, setSelectedClientId] = useState<string>(
    !isManagerOrAdmin && userClientId ? userClientId : 'todos'
  );
  const [selectedArmazem, setSelectedArmazem] = useState<string>('todos');
  const [searchTerm, setSearchTerm] = useState('');
  const [valoresMap, setValoresMap] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    artigos.forEach((a) => {
      initial[a.artigo_cli] = a.valor_unitario !== null && a.valor_unitario !== undefined ? String(a.valor_unitario) : '0';
    });
    return initial;
  });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [savedAll, setSavedAll] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Mapa de clientes por sigla e cli_primavera
  const clientsByKey = useMemo(() => {
    const map = new Map<string, ClientItem>();
    clients.forEach((c) => {
      if (c.sigla) map.set(c.sigla.trim().toUpperCase(), c);
      if (c.cli_primavera) map.set(c.cli_primavera.trim().toUpperCase(), c);
    });
    return map;
  }, [clients]);

  // Stock total por (cliente_id + artigo_id), filtrando por armazém se selecionado
  const stockByClientArtigo = useMemo(() => {
    const map = new Map<string, number>();
    stockAtual.forEach((s) => {
      if (selectedArmazem !== 'todos' && String(s.tipo_armazem || '').trim() !== selectedArmazem) {
        return;
      }
      const key = `${s.cliente_id}__${String(s.artigo_id || '').trim().toLowerCase()}`;
      map.set(key, (map.get(key) || 0) + (Number(s.stock) || 0));
    });
    return map;
  }, [stockAtual, selectedArmazem]);

  const rows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return artigos
      .map((a) => {
        const cliKey = String(a.cli_primavera || '').trim().toUpperCase();
        const prefixKey = a.artigo_cli && a.artigo_cli.includes('-') ? a.artigo_cli.split('-')[0].trim().toUpperCase() : '';
        const clientObj = clientsByKey.get(cliKey) || clientsByKey.get(prefixKey) || null;
        const clienteId = clientObj?.id || '';
        const stockKey = `${clienteId}__${String(a.artigo_id || '').trim().toLowerCase()}`;
        const stockQtd = stockByClientArtigo.get(stockKey) || 0;
        const valorUnit = Number(valoresMap[a.artigo_cli] ?? a.valor_unitario ?? 0) || 0;
        const valorTotal = stockQtd * valorUnit;

        return {
          ...a,
          clienteId,
          clienteSigla: clientObj?.sigla || a.cli_primavera || '-',
          clienteNome: clientObj?.name || '-',
          stockQtd,
          valorUnit,
          valorTotal,
        };
      })
      .filter((r) => {
        if (selectedClientId !== 'todos' && r.clienteId !== selectedClientId) {
          return false;
        }
        if (q) {
          const matchCod = r.artigo_id?.toLowerCase().includes(q);
          const matchDesc = r.descricao?.toLowerCase().includes(q);
          const matchCli = r.clienteSigla?.toLowerCase().includes(q);
          if (!matchCod && !matchDesc && !matchCli) return false;
        }
        return true;
      });
  }, [artigos, clientsByKey, stockByClientArtigo, valoresMap, selectedClientId, searchTerm]);

  const totais = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        acc.artigos += 1;
        acc.unidades += r.stockQtd;
        acc.valor += r.valorTotal;
        return acc;
      },
      { artigos: 0, unidades: 0, valor: 0 }
    );
  }, [rows]);

  const handleSaveValor = async (artigoCli: string) => {
    setErrorMsg(null);
    setSavingId(artigoCli);
    const numVal = Math.max(0, Number(valoresMap[artigoCli] ?? 0) || 0);

    try {
      const res = await guardarValoresUnitariosAction([
        { artigo_cli: artigoCli, valor_unitario: numVal },
      ]);

      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao guardar valor.');
      } else {
        setSavedId(artigoCli);
        setTimeout(() => {
          setSavedId((prev) => (prev === artigoCli ? null : prev));
        }, 2000);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao guardar valor.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveAllValors = async () => {
    if (rows.length === 0) return;
    setErrorMsg(null);
    setSavingAll(true);
    try {
      const payload = rows.map((r) => ({
        artigo_cli: r.artigo_cli,
        valor_unitario: Math.max(0, Number(valoresMap[r.artigo_cli] ?? 0) || 0),
      }));
      const res = await guardarValoresUnitariosAction(payload);
      if (!res.success) {
        setErrorMsg(res.error || 'Erro ao guardar todos os valores.');
      } else {
        setSavedAll(true);
        setTimeout(() => setSavedAll(false), 2500);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao guardar todos os valores.');
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <main className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 flex-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold font-headline text-sermail-green-dark flex items-center gap-2">
            <span className="material-symbols-outlined text-2xl text-sermail-green">euro</span>
            {labels.title}
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {labels.subtitle}
          </p>
        </div>
      </div>

      {/* KPIs de Valorização */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sermail-card p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{labels.totalArticles}</p>
            <p className="text-2xl font-extrabold font-headline text-slate-900 mt-1">
              {totais.artigos.toLocaleString('pt-PT')}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <span className="material-symbols-outlined">category</span>
          </div>
        </div>

        <div className="sermail-card p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{labels.unitsInStock}</p>
            <p className="text-2xl font-extrabold font-headline text-slate-900 mt-1">
              {totais.unidades.toLocaleString('pt-PT')} <span className="text-xs font-normal text-slate-500">un</span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
            <span className="material-symbols-outlined">inventory_2</span>
          </div>
        </div>

        <div className="sermail-card p-4 flex items-center justify-between border-lime-400/70 bg-gradient-to-r from-white to-lime-50/40">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-sermail-green-dark">{labels.totalStockValue}</p>
            <p className="text-2xl font-extrabold font-headline text-sermail-green-dark mt-1">
              {totais.valor.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sermail-green/10 text-sermail-green-dark flex items-center justify-center">
            <span className="material-symbols-outlined">payments</span>
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs flex flex-wrap items-center gap-3">
        {isManagerOrAdmin && (
          <div className="flex items-center gap-2">
            <label htmlFor="val-client-select" className="text-xs font-bold text-slate-700">
              Cliente:
            </label>
            <select
              id="val-client-select"
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sermail-green cursor-pointer"
            >
              <option value="todos">-- Todos os Clientes --</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.sigla}] {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-2">
          <label htmlFor="val-armazem-select" className="text-xs font-bold text-slate-700">
            Armazém:
          </label>
          <select
            id="val-armazem-select"
            value={selectedArmazem}
            onChange={(e) => setSelectedArmazem(e.target.value)}
            className="w-52 sm:w-60 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sermail-green cursor-pointer"
          >
            <option value="todos">Todos</option>
            <option value="01">01 - Venda</option>
            <option value="02">02 - Quarentena</option>
            <option value="03">03 - Bloqueado</option>
            <option value="04">04 - Devoluções</option>
            <option value="05">05 - Amostras</option>
            <option value="06">06 - Obsoletos</option>
            <option value="07">07 - Reservas</option>
            <option value="08">08 - Outros</option>
            <option value="09">09 - Validade</option>
            <option value="10">10 - MIA</option>
          </select>
        </div>

        <div className="flex-1 min-w-[180px] max-w-md relative">
          <span className="material-symbols-outlined text-base text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Pesquisar por código ou descrição do artigo..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sermail-green focus:bg-white"
          />
        </div>
        <button
          type="button"
          onClick={handleSaveAllValors}
          disabled={savingAll || rows.length === 0}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-sermail-green hover:bg-sermail-green-dark text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <span className="material-symbols-outlined text-sm">
            {savingAll ? 'hourglass_empty' : savedAll ? 'check_circle' : 'save'}
          </span>
          <span>
            {savingAll ? 'A guardar...' : savedAll ? 'Todos Guardados' : 'Guardar Todos'}
          </span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      {/* Tabela de Artigos */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto max-h-[650px]">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 font-bold uppercase tracking-wider text-xs border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Cliente</th>
                <th className="py-2.5 px-3">Artigo</th>
                <th className="py-2.5 px-3">Descrição</th>
                <th className="py-2.5 px-3 text-right">Stock Atual</th>
                <th className="py-2.5 px-3 text-right">Valor Unitário (€)</th>
                <th className="py-2.5 px-3 text-right">Valor Total (€)</th>
                <th className="py-2.5 px-3 text-center">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {rows.length > 0 ? (
                rows.map((r) => (
                  <tr key={r.artigo_cli} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2 px-3">
                      <span className="inline-block px-1.5 py-0.5 rounded text-xs font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        {r.clienteSigla}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold">{r.artigo_id}</td>
                    <td className="py-2 px-3">{r.descricao || '-'}</td>
                    <td className="py-2 px-3 text-right font-mono text-base font-semibold">
                      {r.stockQtd.toLocaleString('pt-PT')} <span className="text-xs text-slate-400">un</span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={valoresMap[r.artigo_cli] ?? '0'}
                        onChange={(e) =>
                          setValoresMap((prev) => ({
                            ...prev,
                            [r.artigo_cli]: e.target.value,
                          }))
                        }
                        className="w-28 px-2.5 py-1 text-right font-mono text-base bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sermail-green"
                      />
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-base font-bold text-sermail-green-dark">
                      {r.valorTotal.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleSaveValor(r.artigo_cli)}
                        disabled={savingId === r.artigo_cli}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          savedId === r.artigo_cli
                            ? 'bg-emerald-600 text-white'
                            : 'bg-sermail-green hover:bg-sermail-green-dark text-white'
                        } disabled:opacity-50`}
                      >
                        <span className="material-symbols-outlined text-sm">
                          {savedId === r.artigo_cli ? 'check' : 'save'}
                        </span>
                        <span>{savingId === r.artigo_cli ? '...' : savedId === r.artigo_cli ? 'Guardado' : 'Guardar'}</span>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Nenhum artigo encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
