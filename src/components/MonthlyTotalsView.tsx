import { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Download,
  FileText,
  Lock,
  Printer,
  Unlock,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  FechamentoMensal,
  LancamentoRefugo,
  MotivoRefugo,
  OperadorConfig,
  UnidadeCorreios,
  VALIDATION_LIMITS,
} from '../types/refugo';
import {
  exportTotaisPorMotivoCSV,
  exportTotaisPorUnidadeCSV,
  formatDateBR,
  formatMonthLabel,
  formatMonthShort,
  getLastNMonths,
  normalizeMcu,
  toSafeIdSegment,
} from '../utils/formatters';
import { exportMonthlyPlanilhaPDF } from '../utils/pdfExport';

interface MonthlyTotalsViewProps {
  entries: LancamentoRefugo[];
  motivos: MotivoRefugo[];
  unidades: UnidadeCorreios[];
  fechamentos: FechamentoMensal[];
  selectedMonth: string;
  operadorConfig: OperadorConfig;
  isGestorView: boolean;
  scopeLabel: string;
  onToast: (message: string) => void;
}

export function MonthlyTotalsView({
  entries,
  motivos,
  unidades,
  fechamentos,
  selectedMonth,
  operadorConfig,
  isGestorView,
  scopeLabel,
  onToast,
}: MonthlyTotalsViewProps) {
  const [closingObs, setClosingObs] = useState('');
  const [savingClose, setSavingClose] = useState(false);

  const monthEntries = useMemo(
    () => entries.filter((e) => e.mesReferencia === selectedMonth),
    [entries, selectedMonth]
  );

  const totalObjetosMes = useMemo(
    () => monthEntries.reduce((acc, e) => acc + e.quantidade, 0),
    [monthEntries]
  );

  const totalsByMotivo = useMemo(() => {
    const map = new Map<
      string,
      { codigo: string; nome: string; total: number; dias: Set<string> }
    >();

    for (const m of motivos) {
      map.set(m.codigo, {
        codigo: m.codigo,
        nome: m.nome,
        total: 0,
        dias: new Set<string>(),
      });
    }

    for (const e of monthEntries) {
      let item = map.get(e.motivoCodigo);
      if (!item) {
        item = {
          codigo: e.motivoCodigo,
          nome: e.motivoNome,
          total: 0,
          dias: new Set<string>(),
        };
        map.set(e.motivoCodigo, item);
      }
      item.total += e.quantidade;
      item.dias.add(e.dataRegistro);
    }

    return Array.from(map.values())
      .map((item) => ({
        codigo: item.codigo,
        nome: item.nome,
        diasComRegistro: item.dias.size,
        total: item.total,
        percentual:
          totalObjetosMes > 0
            ? ((item.total / totalObjetosMes) * 100).toFixed(1)
            : '0.0',
      }))
      .sort((a, b) => b.total - a.total);
  }, [monthEntries, motivos, totalObjetosMes]);

  const dailyMatrix = useMemo(() => {
    const activeColumns = motivos.filter(
      (m) => m.ativo || monthEntries.some((e) => e.motivoCodigo === m.codigo)
    );
    const reasonColumns = activeColumns.filter((c) => c.codigo !== 'REFUGO');
    const refugoColumn = activeColumns.find((c) => c.codigo === 'REFUGO') ?? null;

    const byDate = new Map<string, Record<string, number>>();
    for (const e of monthEntries) {
      const row = byDate.get(e.dataRegistro) ?? {};
      row[e.motivoCodigo] = (row[e.motivoCodigo] ?? 0) + e.quantidade;
      byDate.set(e.dataRegistro, row);
    }

    const sortedDates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
    const rows = sortedDates.map((dateStr) => {
      const counts = byDate.get(dateStr) ?? {};
      const dayTotal = reasonColumns.reduce(
        (acc, col) => acc + (counts[col.codigo] ?? 0),
        0
      );
      return { dateStr, counts, dayTotal };
    });

    const colTotals: Record<string, number> = {};
    for (const col of activeColumns) colTotals[col.codigo] = 0;
    for (const r of rows) {
      for (const col of activeColumns) {
        colTotals[col.codigo] += r.counts[col.codigo] ?? 0;
      }
    }
    const reasonGrandTotal = reasonColumns.reduce(
      (acc, col) => acc + (colTotals[col.codigo] ?? 0),
      0
    );

    return {
      activeColumns,
      reasonColumns,
      refugoColumn,
      rows,
      colTotals,
      reasonGrandTotal,
    };
  }, [monthEntries, motivos]);

  const sixMonthSeries = useMemo(() => {
    const months = getLastNMonths(selectedMonth, 6);
    return months.map((m) => {
      const mEntries = entries.filter((e) => e.mesReferencia === m);
      const total = mEntries.reduce((acc, e) => acc + e.quantidade, 0);
      return {
        mes: m,
        label: formatMonthShort(m),
        total,
      };
    });
  }, [entries, selectedMonth]);

  const totalsByUnit = useMemo(() => {
    const unitMap = new Map<
      string,
      {
        mcu: string;
        unidade: string;
        tipo: string;
        gestor: string;
        total: number;
        dias: Set<string>;
      }
    >();

    for (const u of unidades) {
      unitMap.set(`MCU:${u.mcu}`, {
        mcu: u.mcu,
        unidade: u.nome,
        tipo: u.tipoUnidade,
        gestor: u.gestorNome,
        total: 0,
        dias: new Set<string>(),
      });
    }

    for (const e of monthEntries) {
      const mcuClean = e.unidadeMcu ? normalizeMcu(e.unidadeMcu) : '';
      let matchedKey: string | null = null;

      if (mcuClean && unitMap.has(`MCU:${mcuClean}`)) {
        matchedKey = `MCU:${mcuClean}`;
      } else {
        const nameSeg = toSafeIdSegment(e.unidadeOperacional);
        const byName = unidades.find((u) => toSafeIdSegment(u.nome) === nameSeg);
        if (byName && !mcuClean) {
          matchedKey = `MCU:${byName.mcu}`;
        } else {
          matchedKey = mcuClean ? `MCU:${mcuClean}` : `NAME:${nameSeg}`;
        }
      }

      let row = unitMap.get(matchedKey);
      if (!row) {
        row = {
          mcu: mcuClean,
          unidade: e.unidadeOperacional,
          tipo: '-',
          gestor: '-',
          total: 0,
          dias: new Set<string>(),
        };
        unitMap.set(matchedKey, row);
      }
      row.total += e.quantidade;
      row.dias.add(e.dataRegistro);
    }

    return Array.from(unitMap.values())
      .filter((r) => r.total > 0 || (isGestorView && r.mcu !== ''))
      .map((item) => ({
        mcu: item.mcu,
        unidade: item.unidade,
        tipo: item.tipo,
        gestor: item.gestor,
        diasComRegistro: item.dias.size,
        total: item.total,
        percentual:
          totalObjetosMes > 0
            ? ((item.total / totalObjetosMes) * 100).toFixed(1)
            : '0.0',
      }))
      .sort((a, b) => b.total - a.total);
  }, [unidades, monthEntries, totalObjetosMes, isGestorView]);

  const currentFechamento = useMemo(() => {
    const targetSeg = isGestorView
      ? 'CONSOLIDADO_GESTOR'
      : toSafeIdSegment(operadorConfig.unidadeMcu || operadorConfig.unidadeOperacional);
    return (
      fechamentos.find((f) => {
        if (f.mesReferencia !== selectedMonth) return false;
        const fSeg = toSafeIdSegment(f.unidadeMcu || f.unidadeOperacional);
        return fSeg === targetSeg;
      }) ??
      (!isGestorView
        ? fechamentos.find(
            (f) =>
              f.mesReferencia === selectedMonth &&
              toSafeIdSegment(f.unidadeOperacional) ===
                toSafeIdSegment(operadorConfig.unidadeOperacional)
          )
        : undefined)
    );
  }, [
    fechamentos,
    selectedMonth,
    isGestorView,
    operadorConfig.unidadeMcu,
    operadorConfig.unidadeOperacional,
  ]);

  function handleGeneratePDF() {
    exportMonthlyPlanilhaPDF({
      monthEntries,
      motivos,
      selectedMonth,
      scopeLabel,
    });
    onToast(`PDF da planilha de ${formatMonthLabel(selectedMonth)} gerado com sucesso.`);
  }

  function exportDailyMatrixCSV() {
    const headers = [
      'Data',
      ...dailyMatrix.reasonColumns.map((c) => c.nome),
      'Total do Dia',
      ...(dailyMatrix.refugoColumn ? [dailyMatrix.refugoColumn.nome] : []),
    ];
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;

    const lines = dailyMatrix.rows.map((r) =>
      [
        formatDateBR(r.dateStr),
        ...dailyMatrix.reasonColumns.map((c) => r.counts[c.codigo] ?? 0),
        r.dayTotal,
        ...(dailyMatrix.refugoColumn
          ? [r.counts[dailyMatrix.refugoColumn.codigo] ?? 0]
          : []),
      ]
        .map(escapeCsv)
        .join(';')
    );

    const totalLine = [
      'TOTAL DO MÊS',
      ...dailyMatrix.reasonColumns.map((c) => dailyMatrix.colTotals[c.codigo] ?? 0),
      dailyMatrix.reasonGrandTotal,
      ...(dailyMatrix.refugoColumn
        ? [dailyMatrix.colTotals[dailyMatrix.refugoColumn.codigo] ?? 0]
        : []),
    ]
      .map(escapeCsv)
      .join(';');

    const csv =
      '\uFEFF' + [headers.map(escapeCsv).join(';'), ...lines, totalLine].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `planilha_mensal_dias_motivos_${selectedMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleSaveFechamento(newStatus: 'Aberto' | 'Fechado') {
    setSavingClose(true);
    const targetMcu = isGestorView
      ? ''
      : operadorConfig.unidadeMcu
        ? normalizeMcu(operadorConfig.unidadeMcu)
        : '';
    const targetUnitName = isGestorView
      ? 'Consolidado (Gestor)'
      : operadorConfig.unidadeOperacional;
    const docId =
      currentFechamento?.id ??
      `${isGestorView ? 'CONSOLIDADO_GESTOR' : toSafeIdSegment(targetMcu || targetUnitName)}_${selectedMonth}`;
    const cleanObs = (closingObs || currentFechamento?.observacao || '')
      .trim()
      .slice(0, VALIDATION_LIMITS.OBSERVACAO_MAX);

    try {
      if (currentFechamento) {
        await updateDoc(doc(db, 'fechamentos_mensais', docId), {
          totalObjetos: totalObjetosMes,
          totalRegistros: monthEntries.length,
          unidadeMcu: targetMcu,
          unidadeOperacional: targetUnitName,
          responsavelNome: operadorConfig.displayName,
          status: newStatus,
          observacao: cleanObs,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `fechamentos_mensais/${docId}`)
        );
      } else {
        await setDoc(doc(db, 'fechamentos_mensais', docId), {
          mesReferencia: selectedMonth,
          unidadeMcu: targetMcu,
          unidadeOperacional: targetUnitName,
          totalObjetos: totalObjetosMes,
          totalRegistros: monthEntries.length,
          responsavelNome: operadorConfig.displayName,
          status: newStatus,
          observacao: cleanObs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.CREATE, `fechamentos_mensais/${docId}`)
        );
      }

      onToast(
        newStatus === 'Fechado'
          ? `Fechamento mensal de ${formatMonthLabel(selectedMonth)} consolidado.`
          : `Competência ${formatMonthLabel(selectedMonth)} reaberta.`
      );
    } finally {
      setSavingClose(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-slate-900">
              Consulta de Totais do Mês por Motivo — {formatMonthLabel(selectedMonth)}
            </h2>
            {currentFechamento && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded border ${
                  currentFechamento.status === 'Fechado'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {currentFechamento.status === 'Fechado' ? (
                  <Lock className="w-3 h-3" />
                ) : (
                  <Unlock className="w-3 h-3" />
                )}
                <span>{currentFechamento.status}</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Escopo: <strong className="text-slate-700">{scopeLabel}</strong> · Somatório automático das quantidades diárias lançadas em cada motivo de refugo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGeneratePDF}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] border border-[#E5BE00] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Gerar PDF Mensal</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportTotaisPorMotivoCSV(
                totalsByMotivo,
                totalObjetosMes,
                `totais_por_motivo_${selectedMonth}.csv`
              )
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Totais (CSV)</span>
          </button>
          <button
            type="button"
            onClick={exportDailyMatrixCSV}
            disabled={dailyMatrix.rows.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Planilha Dias × Motivos</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      <div className="hidden print:block border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          CONTROLE DE REFUGO – CORREIOS | Total do Mês por Motivo ({formatMonthLabel(selectedMonth)})
        </h1>
        <p className="text-xs text-slate-600">
          Escopo: {scopeLabel} · Total Geral Consolidado: {totalObjetosMes} objeto(s)
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Total Consolidado por Motivo de Refugo
            </h3>
            <p className="text-xs text-slate-500">
              Visão direta dos quantitativos mensais acumulados por cada motivo
            </p>
          </div>
          <div className="text-right">
            <span className="text-xs text-slate-500 block">Total Geral do Mês</span>
            <span className="text-xl font-bold font-mono tabular-nums text-[#00416B]">
              {totalObjetosMes.toLocaleString('pt-BR')} un.
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Motivo de Refugo</th>
                <th className="py-3 px-4 text-right">Dias c/ Ocorrência</th>
                <th className="py-3 px-4 text-right">Total do Mês</th>
                <th className="py-3 px-4 text-right">% Participação</th>
                <th className="py-3 px-4 w-48 hidden sm:table-cell">Proporção</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {totalsByMotivo.map((row) => {
                const pctNum = parseFloat(row.percentual);
                return (
                  <tr key={row.codigo} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {row.codigo}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 text-sm">
                      {row.nome}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {row.diasComRegistro}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-sm font-bold tabular-nums text-[#00416B]">
                      {row.total.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.percentual}%
                    </td>
                    <td className="py-3 px-4 hidden sm:table-cell">
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#00416B] rounded-full"
                          style={{ width: `${Math.min(100, pctNum)}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#003B6F] text-white text-xs font-bold">
                <td colSpan={3} className="py-3 px-4">
                  TOTAL GERAL CONSOLIDADO ({formatMonthLabel(selectedMonth).toUpperCase()})
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FFD400] text-base">
                  {totalObjetosMes.toLocaleString('pt-BR')}
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {totalObjetosMes > 0 ? '100.0%' : '0.0%'}
                </td>
                <td className="py-3 px-4 hidden sm:table-cell" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {(isGestorView || totalsByUnit.length > 1) && totalsByUnit.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Totais do Mês por Unidade (MCU e Gestor)
              </h3>
              <p className="text-xs text-slate-500">
                Visão gerencial consolidada do volume de refugo por código MCU em{' '}
                {formatMonthLabel(selectedMonth)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportTotaisPorUnidadeCSV(
                  totalsByUnit,
                  totalObjetosMes,
                  `totais_por_unidade_mcu_${selectedMonth}.csv`
                )
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto no-print"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Totais por MCU (CSV)</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">MCU</th>
                  <th className="py-3 px-4">Unidade Operacional</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4">Gestor Responsável</th>
                  <th className="py-3 px-4 text-right">Dias c/ Registro</th>
                  <th className="py-3 px-4 text-right">Total no Mês</th>
                  <th className="py-3 px-4 text-right">% Part.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {totalsByUnit.map((row, idx) => (
                  <tr
                    key={`${row.mcu || row.unidade}-${idx}`}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-[#00416B] whitespace-nowrap">
                      {row.mcu || '—'}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 text-sm">
                      {row.unidade}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {row.tipo}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {row.gestor}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {row.diasComRegistro}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-sm font-bold tabular-nums text-[#00416B]">
                      {row.total.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.percentual}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Planilha Detalhada: Dias do Mês × Motivos
            </h3>
            <p className="text-xs text-slate-500">
              Espelho digital da planilha mensal de controle diário por motivo (modelo Planilha1)
            </p>
          </div>
          <button
            type="button"
            onClick={handleGeneratePDF}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold bg-[#003B6F] hover:bg-[#00274D] text-white rounded-md transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto no-print"
          >
            <FileText className="w-3.5 h-3.5 text-[#FFD400]" />
            <span>Baixar PDF (1 a 31 × Motivos)</span>
          </button>
        </div>

        {dailyMatrix.rows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Nenhum lançamento diário registrado em {formatMonthLabel(selectedMonth)}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">Data</th>
                  {dailyMatrix.reasonColumns.map((col) => (
                    <th
                      key={col.codigo}
                      className="py-2.5 px-2.5 text-right whitespace-nowrap max-w-[110px] truncate"
                      title={col.nome}
                    >
                      {col.nome}
                    </th>
                  ))}
                  <th className="py-2.5 px-4 text-right bg-slate-100 text-slate-900 whitespace-nowrap">
                    Total Dia
                  </th>
                  {dailyMatrix.refugoColumn && (
                    <th
                      className="py-2.5 px-3 text-right bg-amber-50/70 text-[#003B6F] whitespace-nowrap"
                      title={dailyMatrix.refugoColumn.nome}
                    >
                      {dailyMatrix.refugoColumn.nome}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {dailyMatrix.rows.map((r) => {
                  const refugoVal = dailyMatrix.refugoColumn
                    ? (r.counts[dailyMatrix.refugoColumn.codigo] ?? 0)
                    : 0;
                  return (
                    <tr key={r.dateStr} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2 px-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {formatDateBR(r.dateStr)}
                      </td>
                      {dailyMatrix.reasonColumns.map((col) => {
                        const val = r.counts[col.codigo] ?? 0;
                        return (
                          <td
                            key={col.codigo}
                            className={`py-2 px-2.5 text-right font-mono tabular-nums ${
                              val > 0 ? 'text-slate-900 font-semibold' : 'text-slate-300'
                            }`}
                          >
                            {val}
                          </td>
                        );
                      })}
                      <td className="py-2 px-4 text-right font-mono font-bold tabular-nums bg-slate-50 text-[#00416B]">
                        {r.dayTotal}
                      </td>
                      {dailyMatrix.refugoColumn && (
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums bg-amber-50/30 ${
                            refugoVal > 0
                              ? 'text-[#003B6F] font-bold'
                              : 'text-slate-300'
                          }`}
                        >
                          {refugoVal}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t border-slate-300 text-xs font-bold text-slate-900">
                  <td className="py-2.5 px-4 whitespace-nowrap">TOTAL MÊS</td>
                  {dailyMatrix.reasonColumns.map((col) => (
                    <td
                      key={col.codigo}
                      className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#00416B]"
                    >
                      {dailyMatrix.colTotals[col.codigo] ?? 0}
                    </td>
                  ))}
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums bg-[#003B6F] text-[#FFD400]">
                    {dailyMatrix.reasonGrandTotal}
                  </td>
                  {dailyMatrix.refugoColumn && (
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums bg-amber-100/70 text-[#003B6F]">
                      {dailyMatrix.colTotals[dailyMatrix.refugoColumn.codigo] ?? 0}
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              Comparativo Mensal (Últimos 6 Meses)
            </h3>
            <p className="text-xs text-slate-500">
              Evolução da soma mensal de refugo em todos os motivos
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sixMonthSeries}
                margin={{ top: 8, right: 12, left: -14, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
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
                  formatter={(value) => [`${value} objeto(s)`, 'Total Mensal']}
                />
                <Bar dataKey="total" fill="#00416B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 no-print flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle2 className="w-4 h-4 text-[#00416B]" />
              <h3 className="text-sm font-bold text-slate-900">
                Fechamento da Competência
              </h3>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Grave o fechamento oficial do mês no Firestore para registro da unidade.
            </p>
          </div>

          {currentFechamento?.status === 'Fechado' ? (
            <div className="space-y-3">
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900">
                <p className="font-semibold">
                  Competência fechada por {currentFechamento.responsavelNome}
                </p>
                <p className="mt-1 tabular-nums">
                  Total arquivado: {currentFechamento.totalObjetos} objeto(s) em{' '}
                  {currentFechamento.totalRegistros} registro(s).
                </p>
                {currentFechamento.observacao && (
                  <p className="mt-1.5 text-emerald-800">
                    Obs: {currentFechamento.observacao}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={savingClose}
                onClick={() => handleSaveFechamento('Aberto')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Reabrir Competência</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={3}
                value={closingObs}
                onChange={(e) => setClosingObs(e.target.value)}
                maxLength={VALIDATION_LIMITS.OBSERVACAO_MAX}
                placeholder="Observação de encerramento do mês (opcional)..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B] resize-none"
              />
              <button
                type="button"
                disabled={savingClose}
                onClick={() => handleSaveFechamento('Fechado')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold bg-[#00416B] hover:bg-[#003354] text-white rounded-md transition-colors cursor-pointer disabled:opacity-60"
              >
                <Lock className="w-3.5 h-3.5 text-[#FFD400]" />
                <span>
                  {savingClose
                    ? 'Consolidando...'
                    : `Consolidar e Fechar ${formatMonthLabel(selectedMonth)}`}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
