import { useEffect, useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  CalendarCheck,
  Download,
  Edit2,
  FilterX,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  LancamentoRefugo,
  MotivoRefugo,
  OperadorConfig,
  UnidadeCorreios,
  VALIDATION_LIMITS,
} from '../types/refugo';
import {
  exportLancamentosToCSV,
  formatDateBR,
  formatMonthLabel,
  getTodayISO,
  normalizeMcu,
  toSafeIdSegment,
} from '../utils/formatters';
import { ConfirmModal } from './ConfirmModal';

interface DailyLogViewProps {
  entries: LancamentoRefugo[];
  motivos: MotivoRefugo[];
  unidades: UnidadeCorreios[];
  selectedMonth: string;
  operadorConfig: OperadorConfig;
  loading: boolean;
  onEdit: (entry: LancamentoRefugo) => void;
  onToast: (message: string) => void;
}

export function DailyLogView({
  entries,
  motivos,
  unidades,
  selectedMonth,
  operadorConfig,
  loading,
  onEdit,
  onToast,
}: DailyLogViewProps) {
  const activeMotivos = useMemo(() => motivos.filter((m) => m.ativo), [motivos]);
  const activeUnidades = useMemo(
    () =>
      unidades
        .filter((u) => u.ativa)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [unidades]
  );

  const [entryDate, setEntryDate] = useState(() => {
    const today = getTodayISO();
    return today.startsWith(selectedMonth) ? today : `${selectedMonth}-01`;
  });
  const [unidadeMcu, setUnidadeMcu] = useState(operadorConfig.unidadeMcu ?? '');
  const [unidadeOperacional, setUnidadeOperacional] = useState(
    operadorConfig.unidadeOperacional || 'CDD Centro'
  );
  const [dailyQtyMap, setDailyQtyMap] = useState<Record<string, string>>({});
  const [savingBatch, setSavingBatch] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterMotivo, setFilterMotivo] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<LancamentoRefugo | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setUnidadeMcu(operadorConfig.unidadeMcu ?? '');
    setUnidadeOperacional(operadorConfig.unidadeOperacional || 'CDD Centro');
  }, [operadorConfig.unidadeMcu, operadorConfig.unidadeOperacional]);

  useEffect(() => {
    if (!entryDate.startsWith(selectedMonth)) {
      const today = getTodayISO();
      setEntryDate(today.startsWith(selectedMonth) ? today : `${selectedMonth}-01`);
    }
  }, [selectedMonth, entryDate]);

  const existingForEntryDate = useMemo(() => {
    const map = new Map<string, LancamentoRefugo>();
    const cleanMcu = unidadeMcu ? normalizeMcu(unidadeMcu) : '';
    const unitKey = toSafeIdSegment(unidadeOperacional);
    for (const e of entries) {
      if (e.dataRegistro !== entryDate) continue;
      const matchesUnit =
        cleanMcu && e.unidadeMcu
          ? e.unidadeMcu === cleanMcu
          : toSafeIdSegment(e.unidadeOperacional) === unitKey;
      if (matchesUnit) {
        map.set(e.motivoCodigo, e);
      }
    }
    return map;
  }, [entries, entryDate, unidadeMcu, unidadeOperacional]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const m of activeMotivos) {
      const found = existingForEntryDate.get(m.codigo);
      next[m.codigo] = found ? String(found.quantidade) : '0';
    }
    setDailyQtyMap(next);
    setBatchError(null);
  }, [activeMotivos, existingForEntryDate]);

  const dailySheetTotal = useMemo(() => {
    return activeMotivos.reduce((acc, m) => {
      const n = parseInt(dailyQtyMap[m.codigo] || '0', 10);
      return acc + (Number.isNaN(n) || n < 0 ? 0 : n);
    }, 0);
  }, [activeMotivos, dailyQtyMap]);

  function handleQtyChange(codigo: string, value: string) {
    if (value === '' || /^\d+$/.test(value)) {
      setDailyQtyMap((prev) => ({ ...prev, [codigo]: value }));
    }
  }

  function handleStepQty(codigo: string, delta: number) {
    setDailyQtyMap((prev) => {
      const curr = parseInt(prev[codigo] || '0', 10) || 0;
      const next = Math.max(0, Math.min(VALIDATION_LIMITS.QUANTIDADE_MAX, curr + delta));
      return { ...prev, [codigo]: String(next) };
    });
  }

  function handleSelectUnit(mcuCode: string) {
    if (!mcuCode) {
      setUnidadeMcu('');
      return;
    }
    const found = unidades.find((u) => u.mcu === mcuCode);
    if (found) {
      setUnidadeMcu(found.mcu);
      setUnidadeOperacional(found.nome);
    }
  }

  async function handleSaveDailyBatch() {
    setBatchError(null);
    const cleanMcu = unidadeMcu ? normalizeMcu(unidadeMcu) : '';
    const cleanUnidade = unidadeOperacional.trim();
    if (!VALIDATION_LIMITS.DATE_REGEX.test(entryDate)) {
      setBatchError('Informe uma data válida.');
      return;
    }
    if (
      cleanMcu &&
      (cleanMcu.length < VALIDATION_LIMITS.MCU_MIN ||
        cleanMcu.length > VALIDATION_LIMITS.MCU_MAX ||
        !VALIDATION_LIMITS.MCU_REGEX.test(cleanMcu))
    ) {
      setBatchError('Código MCU inválido.');
      return;
    }
    if (
      cleanUnidade.length < VALIDATION_LIMITS.UNIDADE_MIN ||
      cleanUnidade.length > VALIDATION_LIMITS.UNIDADE_MAX
    ) {
      setBatchError('Informe a unidade operacional (mínimo 2 caracteres).');
      return;
    }

    for (const m of activeMotivos) {
      const raw = dailyQtyMap[m.codigo] || '0';
      const val = parseInt(raw, 10);
      if (Number.isNaN(val) || val < 0 || val > VALIDATION_LIMITS.QUANTIDADE_MAX) {
        setBatchError(
          `Quantidade inválida para "${m.nome}". Deve ser entre 0 e ${VALIDATION_LIMITS.QUANTIDADE_MAX}.`
        );
        return;
      }
    }

    setSavingBatch(true);
    try {
      const batch = writeBatch(db);
      const mesRef = entryDate.slice(0, 7);
      const unitSeg = toSafeIdSegment(cleanMcu || cleanUnidade);
      const responsavel = (operadorConfig.displayName || 'Operador Correios').slice(
        0,
        VALIDATION_LIMITS.DISPLAY_NAME_MAX
      );
      let operationsCount = 0;

      for (const m of activeMotivos) {
        const val = parseInt(dailyQtyMap[m.codigo] || '0', 10) || 0;
        const existing = existingForEntryDate.get(m.codigo);

        if (val > 0 && existing) {
          if (
            existing.quantidade !== val ||
            (existing.unidadeMcu || '') !== cleanMcu ||
            existing.unidadeOperacional !== cleanUnidade ||
            existing.motivoNome !== m.nome
          ) {
            batch.update(doc(db, 'lancamentos_refugo', existing.id), {
              registradoPorNome: responsavel,
              motivoCodigo: m.codigo,
              motivoNome: m.nome.slice(0, 100),
              dataRegistro: entryDate,
              mesReferencia: mesRef,
              quantidade: val,
              unidadeMcu: cleanMcu,
              unidadeOperacional: cleanUnidade,
              updatedAt: serverTimestamp(),
            });
            operationsCount++;
          }
        } else if (val > 0 && !existing) {
          const docId = `${unitSeg}_${entryDate}_${m.codigo}`;
          batch.set(doc(db, 'lancamentos_refugo', docId), {
            registradoPorNome: responsavel,
            motivoCodigo: m.codigo,
            motivoNome: m.nome.slice(0, 100),
            dataRegistro: entryDate,
            mesReferencia: mesRef,
            quantidade: val,
            unidadeMcu: cleanMcu,
            unidadeOperacional: cleanUnidade,
            observacao: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          operationsCount++;
        } else if (val === 0 && existing) {
          batch.delete(doc(db, 'lancamentos_refugo', existing.id));
          operationsCount++;
        }
      }

      if (operationsCount === 0) {
        onToast(`Nenhuma alteração pendente para ${formatDateBR(entryDate)}.`);
        setSavingBatch(false);
        return;
      }

      await batch.commit().catch((err) =>
        handleFirestoreError(err, OperationType.WRITE, 'lancamentos_refugo')
      );

      onToast(
        `Lançamento diário de ${formatDateBR(entryDate)} salvo (${dailySheetTotal} objetos no dia).`
      );
    } catch (err) {
      setBatchError(
        err instanceof Error ? err.message : 'Falha ao salvar lançamentos do dia.'
      );
    } finally {
      setSavingBatch(false);
    }
  }

  const monthEntries = useMemo(
    () => entries.filter((e) => e.mesReferencia === selectedMonth),
    [entries, selectedMonth]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthEntries
      .filter((item) => {
        if (filterDate && item.dataRegistro !== filterDate) return false;
        if (filterMotivo && item.motivoCodigo !== filterMotivo) return false;
        if (q) {
          const hay = [
            item.motivoNome,
            item.motivoCodigo,
            item.unidadeMcu ?? '',
            item.unidadeOperacional,
            item.observacao ?? '',
            item.registradoPorNome,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const byDate = b.dataRegistro.localeCompare(a.dataRegistro);
        if (byDate !== 0) return byDate;
        return b.quantidade - a.quantidade;
      });
  }, [monthEntries, filterDate, filterMotivo, search]);

  const totalObjetosFiltrados = useMemo(
    () => filtered.reduce((acc, item) => acc + item.quantidade, 0),
    [filtered]
  );

  const hasFilters = Boolean(search || filterDate || filterMotivo);

  function clearFilters() {
    setSearch('');
    setFilterDate('');
    setFilterMotivo('');
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'lancamentos_refugo', deleteTarget.id)).catch((err) =>
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `lancamentos_refugo/${deleteTarget.id}`
        )
      );
      onToast(
        `Lançamento "${deleteTarget.motivoNome}" (${formatDateBR(deleteTarget.dataRegistro)}) removido.`
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden no-print">
        <div className="px-5 py-4 bg-[#003B6F] text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarCheck className="w-5 h-5 text-[#FFD400] shrink-0" />
            <div>
              <h2 className="text-sm font-bold">
                Planilha de Lançamento Diário por Motivo
              </h2>
              <p className="text-xs text-sky-200">
                Informe a quantidade de cada motivo no dia (ex: Mudou-se 10, Desconhecido 2) e salve de uma vez.
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <span className="block text-[11px] text-sky-200">Total do dia selecionado</span>
            <span className="text-lg font-bold font-mono tabular-nums text-[#FFD400]">
              {dailySheetTotal.toLocaleString('pt-BR')} un.
            </span>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {batchError && (
            <div
              role="alert"
              className="p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
            >
              {batchError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pb-4 border-b border-slate-200">
            <div>
              <label
                htmlFor="sheet-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Data do Lançamento *
              </label>
              <input
                id="sheet-date"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            {activeUnidades.length > 0 && (
              <div>
                <label
                  htmlFor="sheet-unit-select"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Unidade Cadastrada (MCU)
                </label>
                <select
                  id="sheet-unit-select"
                  value={
                    activeUnidades.some((u) => u.mcu === unidadeMcu) ? unidadeMcu : ''
                  }
                  onChange={(e) => handleSelectUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                >
                  <option value="">Informar manualmente</option>
                  {activeUnidades.map((u) => (
                    <option key={u.id} value={u.mcu}>
                      {u.mcu} — {u.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="sheet-mcu"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Código MCU
              </label>
              <input
                id="sheet-mcu"
                type="text"
                value={unidadeMcu}
                onChange={(e) => setUnidadeMcu(normalizeMcu(e.target.value))}
                maxLength={VALIDATION_LIMITS.MCU_MAX}
                placeholder="Ex: 00123456"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            <div className={activeUnidades.length > 0 ? '' : 'sm:col-span-2'}>
              <label
                htmlFor="sheet-unit"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Unidade Operacional *
              </label>
              <input
                id="sheet-unit"
                type="text"
                value={unidadeOperacional}
                onChange={(e) => setUnidadeOperacional(e.target.value)}
                maxLength={VALIDATION_LIMITS.UNIDADE_MAX}
                placeholder="Ex: CDD Centro"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {activeMotivos.map((m) => {
              const rawVal = dailyQtyMap[m.codigo] ?? '0';
              const numVal = parseInt(rawVal || '0', 10) || 0;
              return (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-md border transition-colors flex items-center justify-between gap-3 ${
                    numVal > 0
                      ? 'bg-sky-50/60 border-[#00416B]/40'
                      : 'bg-slate-50/50 border-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <label
                      htmlFor={`qty-${m.codigo}`}
                      className="block text-sm font-semibold text-slate-900 truncate cursor-pointer"
                      title={m.nome}
                    >
                      {m.nome}
                    </label>
                    <span className="block text-[11px] font-mono text-slate-500">
                      {m.codigo}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStepQty(m.codigo, -1)}
                      disabled={numVal <= 0}
                      className="w-7 h-8 flex items-center justify-center text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      aria-label={`Diminuir ${m.nome}`}
                    >
                      -
                    </button>
                    <input
                      id={`qty-${m.codigo}`}
                      type="text"
                      inputMode="numeric"
                      value={rawVal}
                      onChange={(e) => handleQtyChange(m.codigo, e.target.value)}
                      onFocus={(e) => e.target.select()}
                      className="w-16 h-8 px-2 text-center text-sm font-mono font-bold tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                    />
                    <button
                      type="button"
                      onClick={() => handleStepQty(m.codigo, 1)}
                      className="w-7 h-8 flex items-center justify-center text-xs font-bold text-[#00416B] bg-white border border-slate-300 rounded hover:bg-sky-50 cursor-pointer"
                      aria-label={`Aumentar ${m.nome}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-slate-200">
            <p className="text-xs text-slate-500">
              Motivos com quantidade <strong className="font-mono">0</strong> não geram registro na base mensal.
            </p>
            <button
              type="button"
              onClick={handleSaveDailyBatch}
              disabled={savingBatch}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] border border-[#E5BE00] rounded-md transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingBatch
                  ? 'Salvando...'
                  : `Salvar Lançamento de ${formatDateBR(entryDate)}`}
              </span>
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Registros Diários Lançados — {formatMonthLabel(selectedMonth)}
            </h3>
            <p className="text-xs text-slate-500">
              Conferência, edição ou exclusão de quantidades por dia e motivo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                exportLancamentosToCSV(
                  filtered,
                  `lancamentos_refugo_${selectedMonth}.csv`
                )
              }
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por motivo, MCU, unidade ou observação..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
            />
          </div>

          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            aria-label="Filtrar por dia"
            className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
          />

          <div className="flex items-center gap-2">
            <select
              value={filterMotivo}
              onChange={(e) => setFilterMotivo(e.target.value)}
              aria-label="Filtrar por motivo"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
            >
              <option value="">Todos os motivos</option>
              {motivos.map((m) => (
                <option key={m.id} value={m.codigo}>
                  {m.nome}
                </option>
              ))}
            </select>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                title="Limpar filtros"
                className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer shrink-0"
              >
                <FilterX className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="hidden print:block mb-4 border-b border-slate-300 pb-3">
        <h1 className="text-lg font-bold text-slate-900">
          CONTROLE DE REFUGO – CORREIOS | Lançamentos Diários ({formatMonthLabel(selectedMonth)})
        </h1>
        <p className="text-xs text-slate-600">
          Registros: {filtered.length} · Total de objetos: {totalObjetosFiltrados}
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-700 mb-1">
              {hasFilters
                ? 'Nenhum lançamento encontrado para os filtros aplicados.'
                : `Nenhum lançamento registrado em ${formatMonthLabel(selectedMonth)}.`}
            </p>
            <p className="text-xs text-slate-500">
              {hasFilters
                ? 'Limpe os filtros para visualizar outros registros.'
                : 'Preencha as quantidades na planilha acima e clique em Salvar.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Motivo de Refugo</th>
                  <th className="py-3 px-4">Unidade</th>
                  <th className="py-3 px-4">Responsável</th>
                  <th className="py-3 px-4 text-right">Quantidade</th>
                  <th className="py-3 px-4 text-right no-print">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateBR(item.dataRegistro)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-xs font-semibold text-slate-900">
                        {item.motivoNome}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {item.motivoCodigo}
                        {item.observacao ? ` · ${item.observacao}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      <div className="font-medium text-slate-800">{item.unidadeOperacional}</div>
                      {item.unidadeMcu && (
                        <div className="text-[11px] font-mono text-slate-400">
                          MCU {item.unidadeMcu}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {item.registradoPorNome}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-sm font-bold text-[#00416B] text-right tabular-nums">
                      {item.quantidade.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap no-print">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          title="Editar quantidade ou observação"
                          className="p-1.5 text-slate-500 hover:text-[#00416B] hover:bg-sky-50 rounded transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Excluir lançamento"
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900">
                  <td colSpan={4} className="py-3 px-4">
                    Total da Visualização ({filtered.length} lançamento{filtered.length === 1 ? '' : 's'})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sm text-[#00416B]">
                    {totalObjetosFiltrados.toLocaleString('pt-BR')}
                  </td>
                  <td className="py-3 px-4 no-print" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir Lançamento Diário"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover o lançamento "${deleteTarget.motivoNome}" (${deleteTarget.quantidade} un.) de ${formatDateBR(deleteTarget.dataRegistro)}? Os totais mensais serão atualizados automaticamente.`
            : ''
        }
        confirmLabel="Excluir Registro"
        danger
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
