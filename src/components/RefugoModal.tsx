import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { PackagePlus, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  LancamentoRefugo,
  MotivoRefugo,
  OperadorConfig,
  UnidadeCorreios,
  VALIDATION_LIMITS,
} from '../types/refugo';
import {
  formatDateBR,
  getTodayISO,
  normalizeMcu,
  toSafeIdSegment,
} from '../utils/formatters';

interface RefugoModalProps {
  open: boolean;
  editingEntry: LancamentoRefugo | null;
  entries: LancamentoRefugo[];
  motivos: MotivoRefugo[];
  unidades: UnidadeCorreios[];
  operadorConfig: OperadorConfig;
  defaultMonth: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function RefugoModal({
  open,
  editingEntry,
  entries,
  motivos,
  unidades,
  operadorConfig,
  defaultMonth,
  onClose,
  onSuccess,
}: RefugoModalProps) {
  const activeMotivos = motivos.filter((m) => m.ativo);
  const fallbackMotivo = activeMotivos[0] ?? motivos[0];
  const activeUnidades = useMemo(
    () =>
      unidades
        .filter((u) => u.ativa)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [unidades]
  );

  const [motivoCodigo, setMotivoCodigo] = useState(fallbackMotivo?.codigo ?? 'MUDOU_SE');
  const [dataRegistro, setDataRegistro] = useState(getTodayISO());
  const [quantidade, setQuantidade] = useState('1');
  const [modoConflito, setModoConflito] = useState<'somar' | 'substituir'>('somar');
  const [unidadeMcu, setUnidadeMcu] = useState(operadorConfig.unidadeMcu ?? '');
  const [unidadeOperacional, setUnidadeOperacional] = useState(
    operadorConfig.unidadeOperacional || 'CDD Centro'
  );
  const [observacao, setObservacao] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setModoConflito('somar');
    if (editingEntry) {
      setMotivoCodigo(editingEntry.motivoCodigo);
      setDataRegistro(editingEntry.dataRegistro);
      setQuantidade(String(editingEntry.quantidade));
      setUnidadeMcu(editingEntry.unidadeMcu ?? '');
      setUnidadeOperacional(editingEntry.unidadeOperacional);
      setObservacao(editingEntry.observacao ?? '');
    } else {
      const today = getTodayISO();
      const initialDate = today.startsWith(defaultMonth) ? today : `${defaultMonth}-01`;
      setMotivoCodigo(fallbackMotivo?.codigo ?? 'MUDOU_SE');
      setDataRegistro(initialDate);
      setQuantidade('1');
      setUnidadeMcu(operadorConfig.unidadeMcu ?? '');
      setUnidadeOperacional(operadorConfig.unidadeOperacional || 'CDD Centro');
      setObservacao('');
    }
  }, [
    open,
    editingEntry,
    operadorConfig.unidadeMcu,
    operadorConfig.unidadeOperacional,
    defaultMonth,
    fallbackMotivo?.codigo,
  ]);

  const existingSameDayReason = useMemo(() => {
    if (editingEntry) return null;
    const cleanMcu = unidadeMcu ? normalizeMcu(unidadeMcu) : '';
    const unitKey = toSafeIdSegment(unidadeOperacional);
    return (
      entries.find((e) => {
        if (e.dataRegistro !== dataRegistro || e.motivoCodigo !== motivoCodigo) {
          return false;
        }
        if (cleanMcu && e.unidadeMcu) {
          return e.unidadeMcu === cleanMcu;
        }
        return toSafeIdSegment(e.unidadeOperacional) === unitKey;
      }) ?? null
    );
  }, [editingEntry, entries, dataRegistro, motivoCodigo, unidadeMcu, unidadeOperacional]);

  if (!open) return null;

  function handleSelectRegisteredUnit(mcuCode: string) {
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleanMcu = unidadeMcu ? normalizeMcu(unidadeMcu) : '';
    const cleanUnidade = unidadeOperacional.trim();
    const cleanObs = observacao.trim();
    const qtyInput = parseInt(quantidade, 10);

    if (!VALIDATION_LIMITS.DATE_REGEX.test(dataRegistro)) {
      setFormError('Data de registro inválida.');
      return;
    }

    if (
      Number.isNaN(qtyInput) ||
      qtyInput < VALIDATION_LIMITS.QUANTIDADE_MIN ||
      qtyInput > VALIDATION_LIMITS.QUANTIDADE_MAX
    ) {
      setFormError(
        `A quantidade deve ser um número inteiro entre ${VALIDATION_LIMITS.QUANTIDADE_MIN} e ${VALIDATION_LIMITS.QUANTIDADE_MAX}.`
      );
      return;
    }

    if (
      cleanMcu &&
      (cleanMcu.length < VALIDATION_LIMITS.MCU_MIN ||
        cleanMcu.length > VALIDATION_LIMITS.MCU_MAX ||
        !VALIDATION_LIMITS.MCU_REGEX.test(cleanMcu))
    ) {
      setFormError('Código MCU inválido.');
      return;
    }

    if (
      cleanUnidade.length < VALIDATION_LIMITS.UNIDADE_MIN ||
      cleanUnidade.length > VALIDATION_LIMITS.UNIDADE_MAX
    ) {
      setFormError('Informe a unidade operacional (mínimo 2 caracteres).');
      return;
    }

    if (cleanObs.length > VALIDATION_LIMITS.OBSERVACAO_MAX) {
      setFormError(
        `A observação deve ter no máximo ${VALIDATION_LIMITS.OBSERVACAO_MAX} caracteres.`
      );
      return;
    }

    const selectedMotivo = motivos.find((m) => m.codigo === motivoCodigo);
    if (!selectedMotivo) {
      setFormError('Selecione um motivo de refugo válido.');
      return;
    }

    const mesReferencia = dataRegistro.slice(0, 7);
    const responsavel = (operadorConfig.displayName || 'Operador Correios').slice(
      0,
      VALIDATION_LIMITS.DISPLAY_NAME_MAX
    );
    setSaving(true);

    try {
      if (editingEntry) {
        const ref = doc(db, 'lancamentos_refugo', editingEntry.id);
        await updateDoc(ref, {
          registradoPorNome: responsavel,
          motivoCodigo: selectedMotivo.codigo,
          motivoNome: selectedMotivo.nome.slice(0, 100),
          dataRegistro,
          mesReferencia,
          quantidade: qtyInput,
          unidadeMcu: cleanMcu,
          unidadeOperacional: cleanUnidade,
          observacao: cleanObs,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(
            err,
            OperationType.UPDATE,
            `lancamentos_refugo/${editingEntry.id}`
          )
        );
        onSuccess(`Lançamento de ${selectedMotivo.nome} atualizado para ${qtyInput} un.`);
      } else if (existingSameDayReason) {
        const finalQty =
          modoConflito === 'somar'
            ? existingSameDayReason.quantidade + qtyInput
            : qtyInput;

        if (finalQty > VALIDATION_LIMITS.QUANTIDADE_MAX) {
          setFormError(
            `Quantidade total excede o limite de ${VALIDATION_LIMITS.QUANTIDADE_MAX}.`
          );
          setSaving(false);
          return;
        }

        const ref = doc(db, 'lancamentos_refugo', existingSameDayReason.id);
        await updateDoc(ref, {
          registradoPorNome: responsavel,
          motivoCodigo: selectedMotivo.codigo,
          motivoNome: selectedMotivo.nome.slice(0, 100),
          quantidade: finalQty,
          unidadeMcu: cleanMcu,
          unidadeOperacional: cleanUnidade,
          observacao: cleanObs || existingSameDayReason.observacao || '',
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(
            err,
            OperationType.UPDATE,
            `lancamentos_refugo/${existingSameDayReason.id}`
          )
        );
        onSuccess(
          `${selectedMotivo.nome} em ${formatDateBR(dataRegistro)} atualizado para ${finalQty} un.`
        );
      } else {
        const docId = `${toSafeIdSegment(cleanMcu || cleanUnidade)}_${dataRegistro}_${selectedMotivo.codigo}`;
        await setDoc(doc(db, 'lancamentos_refugo', docId), {
          registradoPorNome: responsavel,
          motivoCodigo: selectedMotivo.codigo,
          motivoNome: selectedMotivo.nome.slice(0, 100),
          dataRegistro,
          mesReferencia,
          quantidade: qtyInput,
          unidadeMcu: cleanMcu,
          unidadeOperacional: cleanUnidade,
          observacao: cleanObs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `lancamentos_refugo/${docId}`
          )
        );
        onSuccess(
          `${selectedMotivo.nome}: ${qtyInput} un. registrada(s) em ${formatDateBR(dataRegistro)}.`
        );
      }
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível salvar o lançamento.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="refugo-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden my-4">
        <div className="flex items-center justify-between px-6 py-4 bg-[#003B6F] text-white">
          <div className="flex items-center gap-2.5">
            <PackagePlus className="w-5 h-5 text-[#FFD400] shrink-0" />
            <h2 id="refugo-modal-title" className="text-base font-bold">
              {editingEntry
                ? 'Editar Quantidade Diária'
                : 'Lançamento Rápido por Motivo'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1 text-sky-200 hover:text-white rounded transition-colors cursor-pointer"
            aria-label="Fechar janela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {formError && (
            <div
              role="alert"
              className="p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
            >
              {formError}
            </div>
          )}

          {activeUnidades.length > 0 && (
            <div>
              <label
                htmlFor="modal-unit-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Unidade Cadastrada (MCU)
              </label>
              <select
                id="modal-unit-select"
                value={
                  activeUnidades.some((u) => u.mcu === unidadeMcu) ? unidadeMcu : ''
                }
                onChange={(e) => handleSelectRegisteredUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              >
                <option value="">Informar manualmente abaixo</option>
                {activeUnidades.map((u) => (
                  <option key={u.id} value={u.mcu}>
                    MCU {u.mcu} — {u.nome} (Gestor: {u.gestorNome})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="modal-data"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Data *
              </label>
              <input
                id="modal-data"
                type="date"
                value={dataRegistro}
                onChange={(e) => setDataRegistro(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            <div>
              <label
                htmlFor="modal-mcu"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                MCU
              </label>
              <input
                id="modal-mcu"
                type="text"
                value={unidadeMcu}
                onChange={(e) => setUnidadeMcu(normalizeMcu(e.target.value))}
                placeholder="Ex: 00123456"
                maxLength={VALIDATION_LIMITS.MCU_MAX}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            <div>
              <label
                htmlFor="modal-unidade"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Unidade *
              </label>
              <input
                id="modal-unidade"
                type="text"
                value={unidadeOperacional}
                onChange={(e) => setUnidadeOperacional(e.target.value)}
                placeholder="Ex: CDD Centro"
                maxLength={VALIDATION_LIMITS.UNIDADE_MAX}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="modal-motivo"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Motivo do Refugo *
              </label>
              <select
                id="modal-motivo"
                value={motivoCodigo}
                onChange={(e) => setMotivoCodigo(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              >
                {activeMotivos.map((m) => (
                  <option key={m.id} value={m.codigo}>
                    {m.nome}
                  </option>
                ))}
                {editingEntry &&
                  !activeMotivos.some((m) => m.codigo === editingEntry.motivoCodigo) && (
                    <option value={editingEntry.motivoCodigo}>
                      {editingEntry.motivoNome}
                    </option>
                  )}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-quantidade"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Quantidade *
              </label>
              <input
                id="modal-quantidade"
                type="number"
                min={VALIDATION_LIMITS.QUANTIDADE_MIN}
                max={VALIDATION_LIMITS.QUANTIDADE_MAX}
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono font-bold tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>
          </div>

          {existingSameDayReason && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-md space-y-2">
              <p className="text-xs font-semibold text-amber-900">
                Já existem{' '}
                <span className="font-mono font-bold">
                  {existingSameDayReason.quantidade}
                </span>{' '}
                unidade(s) registradas para "{existingSameDayReason.motivoNome}" em{' '}
                {formatDateBR(dataRegistro)}.
              </p>
              <div className="flex flex-wrap gap-4 text-xs text-amber-900">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="modoConflito"
                    checked={modoConflito === 'somar'}
                    onChange={() => setModoConflito('somar')}
                    className="text-[#00416B] focus:ring-[#00416B]"
                  />
                  <span>
                    Somar (+{parseInt(quantidade, 10) || 0} ={' '}
                    {existingSameDayReason.quantidade + (parseInt(quantidade, 10) || 0)})
                  </span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="modoConflito"
                    checked={modoConflito === 'substituir'}
                    onChange={() => setModoConflito('substituir')}
                    className="text-[#00416B] focus:ring-[#00416B]"
                  />
                  <span>Substituir por {parseInt(quantidade, 10) || 0}</span>
                </label>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="modal-obs"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Observação (Opcional)
            </label>
            <textarea
              id="modal-obs"
              rows={2}
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              maxLength={VALIDATION_LIMITS.OBSERVACAO_MAX}
              placeholder="Anotação adicional sobre o turno ou lote..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B] resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-bold bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] border border-[#E5BE00] rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving
                ? 'Salvando...'
                : editingEntry
                  ? 'Salvar Alteração'
                  : 'Confirmar Lançamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
