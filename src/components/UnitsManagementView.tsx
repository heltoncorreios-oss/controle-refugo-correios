import React, { useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Building2,
  Check,
  Edit2,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  LancamentoRefugo,
  OperadorConfig,
  TIPOS_UNIDADE,
  TipoUnidade,
  UnidadeCorreios,
  VALIDATION_LIMITS,
} from '../types/refugo';
import {
  formatMonthLabel,
  normalizeMcu,
  normalizeSto,
  toSafeIdSegment,
} from '../utils/formatters';
import { ConfirmModal } from './ConfirmModal';

interface UnitsManagementViewProps {
  unidades: UnidadeCorreios[];
  entries: LancamentoRefugo[];
  selectedMonth: string;
  operadorConfig: OperadorConfig;
  onSelectUnit: (unit: UnidadeCorreios) => void;
  onToggleGestor: (enabled: boolean) => void;
  onToast: (message: string) => void;
}

export function UnitsManagementView({
  unidades,
  entries,
  selectedMonth,
  operadorConfig,
  onSelectUnit,
  onToggleGestor,
  onToast,
}: UnitsManagementViewProps) {
  const [editingUnit, setEditingUnit] = useState<UnidadeCorreios | null>(null);
  const [mcu, setMcu] = useState('');
  const [sto, setSto] = useState('');
  const [nome, setNome] = useState('');
  const [tipoUnidade, setTipoUnidade] = useState<TipoUnidade>('CDD');
  const [gestorNome, setGestorNome] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<UnidadeCorreios | null>(null);
  const [deleting, setDeleting] = useState(false);

  const monthlyTotalsByUnit = useMemo(() => {
    const totals = new Map<string, number>();
    const monthEntries = entries.filter((e) => e.mesReferencia === selectedMonth);

    for (const u of unidades) {
      let sum = 0;
      const nameSeg = toSafeIdSegment(u.nome);
      for (const e of monthEntries) {
        if (e.unidadeMcu) {
          if (e.unidadeMcu === u.mcu) sum += e.quantidade;
        } else if (toSafeIdSegment(e.unidadeOperacional) === nameSeg) {
          sum += e.quantidade;
        }
      }
      totals.set(u.id, sum);
    }
    return totals;
  }, [unidades, entries, selectedMonth]);

  const sortedUnidades = useMemo(
    () =>
      [...unidades].sort((a, b) => {
        if (a.ativa !== b.ativa) return a.ativa ? -1 : 1;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      }),
    [unidades]
  );

  function resetForm() {
    setEditingUnit(null);
    setMcu('');
    setSto('');
    setNome('');
    setTipoUnidade('CDD');
    setGestorNome('');
    setFormError(null);
  }

  function handleStartEdit(unit: UnidadeCorreios) {
    setEditingUnit(unit);
    setMcu(unit.mcu);
    setSto(unit.sto || '');
    setNome(unit.nome);
    setTipoUnidade(unit.tipoUnidade);
    setGestorNome(unit.gestorNome);
    setFormError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleanMcu = normalizeMcu(mcu);
    const cleanSto = normalizeSto(sto).trim();
    const cleanNome = nome.trim();
    const cleanGestor = gestorNome.trim();

    if (
      cleanMcu.length < VALIDATION_LIMITS.MCU_MIN ||
      cleanMcu.length > VALIDATION_LIMITS.MCU_MAX ||
      !VALIDATION_LIMITS.MCU_REGEX.test(cleanMcu)
    ) {
      setFormError(
        `O código MCU deve ter entre ${VALIDATION_LIMITS.MCU_MIN} e ${VALIDATION_LIMITS.MCU_MAX} caracteres (apenas letras maiúsculas, números e hífen).`
      );
      return;
    }

    if (
      cleanSto.length > VALIDATION_LIMITS.STO_MAX ||
      !VALIDATION_LIMITS.STO_REGEX.test(cleanSto)
    ) {
      setFormError('Código STO inválido (use letras, números, hífen ou parênteses).');
      return;
    }

    if (
      cleanNome.length < VALIDATION_LIMITS.UNIDADE_MIN ||
      cleanNome.length > VALIDATION_LIMITS.UNIDADE_MAX
    ) {
      setFormError(
        `O nome da unidade deve ter entre ${VALIDATION_LIMITS.UNIDADE_MIN} e ${VALIDATION_LIMITS.UNIDADE_MAX} caracteres.`
      );
      return;
    }

    if (
      cleanGestor.length < VALIDATION_LIMITS.GESTOR_NOME_MIN ||
      cleanGestor.length > VALIDATION_LIMITS.GESTOR_NOME_MAX
    ) {
      setFormError(
        `Informe o nome do gestor responsável (entre ${VALIDATION_LIMITS.GESTOR_NOME_MIN} e ${VALIDATION_LIMITS.GESTOR_NOME_MAX} caracteres).`
      );
      return;
    }

    if (!editingUnit) {
      const duplicate = unidades.some((u) => u.mcu === cleanMcu);
      if (duplicate) {
        setFormError(`Já existe uma unidade cadastrada com o MCU "${cleanMcu}".`);
        return;
      }
    }

    setSaving(true);
    try {
      if (editingUnit) {
        await updateDoc(doc(db, 'unidades', editingUnit.id), {
          sto: cleanSto,
          nome: cleanNome,
          tipoUnidade,
          gestorNome: cleanGestor,
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `unidades/${editingUnit.id}`)
        );
        onToast(`Unidade "${cleanNome}" (MCU ${cleanMcu}) atualizada.`);
      } else {
        const docId = cleanMcu;
        await setDoc(doc(db, 'unidades', docId), {
          mcu: cleanMcu,
          sto: cleanSto,
          nome: cleanNome,
          tipoUnidade,
          gestorNome: cleanGestor,
          ativa: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          handleFirestoreError(err, OperationType.CREATE, `unidades/${docId}`)
        );
        onToast(`Unidade "${cleanNome}" cadastrada com MCU ${cleanMcu}.`);
      }
      resetForm();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível salvar a unidade.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAtiva(unit: UnidadeCorreios) {
    try {
      await updateDoc(doc(db, 'unidades', unit.id), {
        ativa: !unit.ativa,
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `unidades/${unit.id}`)
      );
      onToast(
        `Unidade MCU ${unit.mcu} ${!unit.ativa ? 'ativada' : 'desativada'}.`
      );
    } catch {
      // handled by handleFirestoreError
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'unidades', deleteTarget.id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `unidades/${deleteTarget.id}`)
      );
      onToast(`Unidade "${deleteTarget.nome}" (MCU ${deleteTarget.mcu}) removida.`);
      if (editingUnit?.id === deleteTarget.id) {
        resetForm();
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Gestor Banner */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-md bg-[#003B6F] text-[#FFD400] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cadastro de Unidades (MCU) e Gestão
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cadastre cada unidade operacional pelo código MCU e defina seu gestor responsável. No Modo Gestor você acompanha todas as unidades consolidadas.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onToggleGestor(!operadorConfig.isGestor)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
              operadorConfig.isGestor
                ? 'bg-[#003B6F] text-[#FFD400] border-[#00274D]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>
              {operadorConfig.isGestor
                ? 'Modo Gestor Ativo (Todas Unidades)'
                : 'Ativar Modo Gestor'}
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Form Card */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden self-start">
          <div className="px-5 py-4 bg-[#003B6F] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#FFD400]" />
              <h3 className="text-sm font-bold">
                {editingUnit ? `Editar MCU ${editingUnit.mcu}` : 'Cadastrar Nova Unidade'}
              </h3>
            </div>
            {editingUnit && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-sky-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {formError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="unit-mcu"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Código MCU *
                </label>
                <input
                  id="unit-mcu"
                  type="text"
                  value={mcu}
                  onChange={(e) => setMcu(normalizeMcu(e.target.value))}
                  disabled={Boolean(editingUnit)}
                  maxLength={VALIDATION_LIMITS.MCU_MAX}
                  placeholder="Ex: 00437351"
                  required
                  className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B] disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="unit-sto"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Código STO (Opcional)
                </label>
                <input
                  id="unit-sto"
                  type="text"
                  value={sto}
                  onChange={(e) => setSto(normalizeSto(e.target.value))}
                  maxLength={VALIDATION_LIMITS.STO_MAX}
                  placeholder="Ex: 00437351 (SPI)"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-400 -mt-2">
              Identificador único da unidade nos Correios (letras maiúsculas, números ou hífen).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="unit-nome"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nome da Unidade *
                </label>
                <input
                  id="unit-nome"
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  maxLength={VALIDATION_LIMITS.UNIDADE_MAX}
                  placeholder="Ex: CDD Centro"
                  required
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                />
              </div>

              <div>
                <label
                  htmlFor="unit-tipo"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Tipo *
                </label>
                <select
                  id="unit-tipo"
                  value={tipoUnidade}
                  onChange={(e) => setTipoUnidade(e.target.value as TipoUnidade)}
                  className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                >
                  {TIPOS_UNIDADE.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="unit-gestor"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Gestor Responsável *
              </label>
              <input
                id="unit-gestor"
                type="text"
                value={gestorNome}
                onChange={(e) => setGestorNome(e.target.value)}
                maxLength={VALIDATION_LIMITS.GESTOR_NOME_MAX}
                placeholder="Nome completo do gestor da unidade"
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] border border-[#E5BE00] rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>
                {saving
                  ? 'Salvando...'
                  : editingUnit
                    ? 'Salvar Alterações'
                    : 'Cadastrar Unidade (MCU)'}
              </span>
            </button>
          </form>
        </div>

        {/* Units Table */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Unidades Cadastradas ({unidades.length})
              </h3>
              <p className="text-xs text-slate-500">
                Volume mensal referente a {formatMonthLabel(selectedMonth)}
              </p>
            </div>
          </div>

          {sortedUnidades.length === 0 ? (
            <div className="p-10 text-center">
              <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700 mb-1">
                Nenhuma unidade cadastrada por MCU ainda
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Use o formulário ao lado para cadastrar as unidades (CDD, CEE, AC, CTCE) com seu código MCU e gestor responsável.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">MCU</th>
                    <th className="py-3 px-4">Unidade / Tipo</th>
                    <th className="py-3 px-4">Gestor Responsável</th>
                    <th className="py-3 px-4 text-right">Refugo no Mês</th>
                    <th className="py-3 px-4 text-center">Situação</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {sortedUnidades.map((u) => {
                    const isCurrentUnit =
                      operadorConfig.unidadeMcu === u.mcu ||
                      (!operadorConfig.unidadeMcu &&
                        toSafeIdSegment(operadorConfig.unidadeOperacional) ===
                          toSafeIdSegment(u.nome));
                    const totalMes = monthlyTotalsByUnit.get(u.id) ?? 0;

                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          isCurrentUnit ? 'bg-sky-50/50' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          <div className="font-bold text-[#00416B]">{u.mcu}</div>
                          {u.sto && (
                            <div className="text-[11px] text-slate-500">STO: {u.sto}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 text-sm">
                            {u.nome}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Tipo: {u.tipoUnidade}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {u.gestorNome}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-sm font-bold tabular-nums text-[#00416B]">
                          {totalMes.toLocaleString('pt-BR')}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleAtiva(u)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer transition-colors ${
                              u.ativa
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            {u.ativa ? 'Ativa' : 'Inativa'}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectUnit(u)}
                              title="Definir como unidade ativa deste dispositivo"
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors cursor-pointer ${
                                isCurrentUnit
                                  ? 'bg-[#003B6F] text-[#FFD400] border-[#00274D]'
                                  : 'bg-white text-[#00416B] border-slate-300 hover:bg-sky-50'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              <span>{isCurrentUnit ? 'Ativa' : 'Selecionar'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEdit(u)}
                              title="Editar unidade"
                              className="p-1.5 text-slate-500 hover:text-[#00416B] hover:bg-sky-50 rounded transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(u)}
                              title="Excluir unidade"
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir Unidade (MCU)"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover a unidade "${deleteTarget.nome}" (MCU ${deleteTarget.mcu})? Os lançamentos já registrados anteriormente não serão apagados.`
            : ''
        }
        confirmLabel="Excluir Unidade"
        danger
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
