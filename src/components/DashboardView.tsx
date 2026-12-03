import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Package,
  Plus,
  TrendingUp,
} from 'lucide-react';
import {
  ActiveTab,
  LancamentoRefugo,
  UnidadeCorreios,
} from '../types/refugo';
import {
  formatDateBR,
  formatMonthLabel,
  getTodayISO,
  normalizeMcu,
  toSafeIdSegment,
} from '../utils/formatters';

interface DashboardViewProps {
  entries: LancamentoRefugo[];
  unidades: UnidadeCorreios[];
  selectedMonth: string;
  loading: boolean;
  isGestorView: boolean;
  scopeLabel: string;
  onOpenNewModal: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

export function DashboardView({
  entries,
  unidades,
  selectedMonth,
  loading,
  isGestorView,
  scopeLabel,
  onOpenNewModal,
  onNavigateTab,
}: DashboardViewProps) {
  const todayISO = getTodayISO();

  const monthEntries = useMemo(
    () => entries.filter((e) => e.mesReferencia === selectedMonth),
    [entries, selectedMonth]
  );

  const metrics = useMemo(() => {
    const totalObjetosMes = monthEntries.reduce((acc, e) => acc + e.quantidade, 0);
    const totalRegistrosMes = monthEntries.length;

    const objetosHoje = entries
      .filter((e) => e.dataRegistro === todayISO)
      .reduce((acc, e) => acc + e.quantidade, 0);

    const uniqueDays = new Set(monthEntries.map((e) => e.dataRegistro));
    const diasComLancamento = uniqueDays.size;
    const mediaDiaria =
      diasComLancamento > 0 ? Math.round(totalObjetosMes / diasComLancamento) : 0;

    const byMotivo = new Map<
      string,
      { nome: string; total: number; dias: Set<string> }
    >();
    for (const item of monthEntries) {
      const curr = byMotivo.get(item.motivoCodigo) ?? {
        nome: item.motivoNome,
        total: 0,
        dias: new Set<string>(),
      };
      curr.total += item.quantidade;
      curr.dias.add(item.dataRegistro);
      byMotivo.set(item.motivoCodigo, curr);
    }

    const sortedMotivos = Array.from(byMotivo.entries())
      .map(([codigo, val]) => ({
        codigo,
        nome: val.nome,
        shortNome: val.nome.length > 26 ? `${val.nome.slice(0, 24)}…` : val.nome,
        total: val.total,
        diasCount: val.dias.size,
      }))
      .sort((a, b) => b.total - a.total);

    const topMotivo = sortedMotivos[0] ?? null;

    return {
      totalObjetosMes,
      totalRegistrosMes,
      objetosHoje,
      diasComLancamento,
      mediaDiaria,
      sortedMotivos,
      topMotivo,
    };
  }, [monthEntries, entries, todayISO]);

  const dailySeries = useMemo(() => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const daysInMonth = new Date(
      parseInt(yearStr, 10),
      parseInt(monthStr, 10),
      0
    ).getDate();

    const map = new Map<string, number>();
    for (let d = 1; d <= daysInMonth; d++) {
      const dayKey = String(d).padStart(2, '0');
      map.set(dayKey, 0);
    }
    for (const item of monthEntries) {
      const dayPart = item.dataRegistro.slice(8, 10);
      map.set(dayPart, (map.get(dayPart) ?? 0) + item.quantidade);
    }

    return Array.from(map.entries()).map(([dia, quantidade]) => ({
      dia,
      quantidade,
    }));
  }, [monthEntries, selectedMonth]);

  const unitSummary = useMemo(() => {
    if (!isGestorView) return [];
    const map = new Map<
      string,
      { mcu: string; nome: string; gestor: string; total: number }
    >();
    for (const u of unidades) {
      map.set(`MCU:${u.mcu}`, {
        mcu: u.mcu,
        nome: u.nome,
        gestor: u.gestorNome,
        total: 0,
      });
    }
    for (const e of monthEntries) {
      const mcuClean = e.unidadeMcu ? normalizeMcu(e.unidadeMcu) : '';
      let key: string;
      if (mcuClean && map.has(`MCU:${mcuClean}`)) {
        key = `MCU:${mcuClean}`;
      } else {
        const seg = toSafeIdSegment(e.unidadeOperacional);
        const byName = unidades.find((u) => toSafeIdSegment(u.nome) === seg);
        key = byName && !mcuClean ? `MCU:${byName.mcu}` : mcuClean ? `MCU:${mcuClean}` : `NAME:${seg}`;
      }
      const row = map.get(key) ?? {
        mcu: mcuClean,
        nome: e.unidadeOperacional,
        gestor: '—',
        total: 0,
      };
      row.total += e.quantidade;
      map.set(key, row);
    }
    return Array.from(map.values())
      .filter((r) => r.total > 0 || r.mcu !== '')
      .sort((a, b) => b.total - a.total);
  }, [isGestorView, unidades, monthEntries]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-white border border-slate-200 rounded-lg p-5 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
          <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="text-xs text-slate-600">
          Escopo em exibição:{' '}
          <strong className="text-slate-900">{scopeLabel}</strong>
        </div>
        {isGestorView && (
          <button
            type="button"
            onClick={() => onNavigateTab('unidades')}
            className="text-xs font-semibold text-[#00416B] hover:text-[#00274D] inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto"
          >
            <span>Gerenciar unidades (MCU)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Total do Mês ({formatMonthLabel(selectedMonth)})</span>
            <Package className="w-4 h-4 text-[#00416B]" />
          </div>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {metrics.totalObjetosMes.toLocaleString('pt-BR')}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {metrics.diasComLancamento} dia(s) com lançamento
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Lançado Hoje ({formatDateBR(todayISO)})</span>
            <Calendar className="w-4 h-4 text-[#00416B]" />
          </div>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {metrics.objetosHoje.toLocaleString('pt-BR')}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            Somatório de todos os motivos do dia
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Média por Dia Lançado</span>
            <TrendingUp className="w-4 h-4 text-[#00416B]" />
          </div>
          <p className="text-3xl font-bold text-slate-900 font-mono tabular-nums">
            {metrics.mediaDiaria.toLocaleString('pt-BR')}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            Objetos por dia na competência
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 mb-2">
            <span>Principal Motivo no Mês</span>
            <AlertTriangle className="w-4 h-4 text-[#00416B]" />
          </div>
          {metrics.topMotivo ? (
            <>
              <p
                className="text-lg font-bold text-slate-900 truncate"
                title={metrics.topMotivo.nome}
              >
                {metrics.topMotivo.nome}
              </p>
              <p className="text-xs text-slate-500 mt-2 tabular-nums">
                {metrics.topMotivo.total.toLocaleString('pt-BR')} un. ·{' '}
                {metrics.totalObjetosMes > 0
                  ? Math.round((metrics.topMotivo.total / metrics.totalObjetosMes) * 100)
                  : 0}
                % do mês
              </p>
            </>
          ) : (
            <>
              <p className="text-lg font-semibold text-slate-400">Sem registros</p>
              <p className="text-xs text-slate-400 mt-2">
                Nenhum lançamento na competência
              </p>
            </>
          )}
        </div>
      </div>

      {/* Empty state */}
      {monthEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-900 mb-1.5">
            Nenhum lançamento em {formatMonthLabel(selectedMonth)}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
            Informe as quantidades diárias por motivo (ex: Mudou-se, Desconhecido, Recusado) para gerar automaticamente os gráficos e o total mensal por motivo.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('diario')}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] font-bold text-sm rounded-md border border-[#E5BE00] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Abrir Planilha do Dia</span>
            </button>
            <button
              type="button"
              onClick={onOpenNewModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-md border border-slate-300 transition-colors cursor-pointer"
            >
              <span>Lançamento Rápido</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Charts Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Total do Mês por Motivo
                </h3>
                <p className="text-xs text-slate-500">
                  Comparativo de quantidades acumuladas em {formatMonthLabel(selectedMonth)}
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={metrics.sortedMotivos}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortNome"
                      width={150}
                      tick={{ fontSize: 11, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#F1F5F9' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value} objeto(s)`, 'Total no Mês']}
                    />
                    <Bar dataKey="total" radius={[0, 3, 3, 0]}>
                      {metrics.sortedMotivos.map((_, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={index === 0 ? '#FFD400' : '#00416B'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
              <div className="mb-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Evolução Diária de Quantidades
                </h3>
                <p className="text-xs text-slate-500">
                  Soma diária de todos os motivos em {formatMonthLabel(selectedMonth)}
                </p>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dailySeries}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="dia"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickLine={false}
                      axisLine={{ stroke: '#CBD5E1' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#F1F5F9' }}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${value} objeto(s)`, 'Total do Dia']}
                      labelFormatter={(label) => `Dia ${label}/${selectedMonth.slice(5, 7)}`}
                    />
                    <Bar dataKey="quantidade" fill="#005CA9" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Monthly Totals by Reason Quick Summary */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Resumo Mensal por Motivo — {formatMonthLabel(selectedMonth)}
                </h3>
                <p className="text-xs text-slate-500">
                  Consolidado automático das quantidades diárias lançadas no mês
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('mensal')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00416B] hover:text-[#00274D] cursor-pointer whitespace-nowrap"
              >
                <span>Ver consulta mensal completa</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Código</th>
                    <th className="py-2.5 px-4">Motivo de Refugo</th>
                    <th className="py-2.5 px-4 text-right">Dias c/ Registro</th>
                    <th className="py-2.5 px-4 text-right">Total no Mês</th>
                    <th className="py-2.5 px-4 text-right">Participação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {metrics.sortedMotivos.map((item) => {
                    const pct =
                      metrics.totalObjetosMes > 0
                        ? (item.total / metrics.totalObjetosMes) * 100
                        : 0;
                    return (
                      <tr key={item.codigo} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {item.codigo}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-semibold text-slate-900">
                          {item.nome}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 text-right tabular-nums">
                          {item.diasCount}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-sm font-bold text-[#00416B] text-right tabular-nums">
                          {item.total.toLocaleString('pt-BR')}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 text-right tabular-nums">
                          {pct.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900">
                    <td colSpan={3} className="py-3 px-4">
                      TOTAL CONSOLIDADO DO MÊS
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-sm text-[#00416B]">
                      {metrics.totalObjetosMes.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      100.0%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {isGestorView && unitSummary.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Consolidado por Unidade (MCU) — Visão Gestor
                  </h3>
                  <p className="text-xs text-slate-500">
                    Comparativo do volume mensal entre as unidades cadastradas
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('unidades')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00416B] hover:text-[#00274D] cursor-pointer whitespace-nowrap"
                >
                  <span>Cadastro MCU</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">MCU</th>
                      <th className="py-2.5 px-4">Unidade</th>
                      <th className="py-2.5 px-4">Gestor Responsável</th>
                      <th className="py-2.5 px-4 text-right">Total no Mês</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {unitSummary.map((u, i) => (
                      <tr key={`${u.mcu || u.nome}-${i}`} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono font-bold text-[#00416B] whitespace-nowrap">
                          {u.mcu || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">
                          {u.nome}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{u.gestor}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#00416B]">
                          {u.total.toLocaleString('pt-BR')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
