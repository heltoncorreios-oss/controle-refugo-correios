import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { FolderPlus, Plus, Power, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CATEGORIAS_MOTIVO,
  CategoriaMotivo,
  LancamentoRefugo,
  MotivoRefugo,
  UserProfile,
  VALIDATION_LIMITS,
} from '../types/refugo';
import { formatMonthLabel } from '../utils/formatters';
import { ConfirmModal } from './ConfirmModal';

interface ReasonsCatalogViewProps {
  motivos: MotivoRefugo[];
  entries: LancamentoRefugo[];
  selectedMonth: string;
  userProfile: UserProfile;
  onToast: (message: string) => void;
}

export function ReasonsCatalogView({
  motivos,
  entries,
  selectedMonth,
  userProfile,
  onToast,
}: ReasonsCatalogViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState<CategoriaMotivo>('Outro');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MotivoRefugo | null>(null);
  const [deleting, setDeleting] = useState(false);

  const countsByMotivo = useMemo(() => {
    const monthMap = new Map<string, number>();
    const totalMap = new Map<string, number>();
    for (const e of entries) {
      totalMap.set(e.motivoCodigo, (totalMap.get(e.motivoCodigo) ?? 0) + e.quantidade);
      if (e.mesReferencia === selectedMonth) {
        monthMap.set(e.motivoCodigo, (monthMap.get(e.motivoCodigo) ?? 0) + e.quantidade);
      }
    }
    return { monthMap, totalMap };
  }, [entries, selectedMonth]);

  async function handleAddCustomReason(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanCodigo = codigo.trim().toUpperCase().replace(/\s+/g, '_');
    const cleanNome = nome.trim();
    const cleanDesc = descricao.trim();

    if (
      cleanCodigo.length < VALIDATION_LIMITS.MOTIVO_CODIGO_MIN ||
      cleanCodigo.length > VALIDATION_LIMITS.MOTIVO_CODIGO_MAX ||
      !VALIDATION_LIMITS.MOTIVO_CODIGO_REGEX.test(cleanCodigo)
    ) {
      setError('Código deve ter 2 a 32 caracteres (apenas letras maiúsculas, números ou _).');
      return;
    }

    if (motivos.some((m) => m.codigo === cleanCodigo)) {
      setError('Já existe um motivo cadastrado com este código.');
      return;
    }

    if (
      cleanNome.length < VALIDATION_LIMITS.MOTIVO_NOME_MIN ||
      cleanNome.length > VALIDATION_LIMITS.MOTIVO_NOME_MAX
    ) {
      setError('Informe um título entre 3 e 100 caracteres.');
      return;
    }

    if (cleanDesc.length > VALIDATION_LIMITS.MOTIVO_DESC_MAX) {
      setError('A descrição excede 300 caracteres.');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'motivos_refugo'), {
        ownerId: userProfile.uid,
        codigo: cleanCodigo,
        nome: cleanNome,
        descricao: cleanDesc || 'Motivo operacional personalizado.',
        categoria,
        ativo: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.CREATE, 'motivos_refugo')
      );

      setCodigo('');
      setNome('');
      setDescricao('');
      setCategoria('Outro');
      setShowAddForm(false);
      onToast(`Motivo "${cleanNome}" adicionado ao catálogo.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar motivo.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAtivo(motivo: MotivoRefugo) {
    if (motivo.isPadrao) return;
    await updateDoc(doc(db, 'motivos_refugo', motivo.id), {
      ativo: !motivo.ativo,
      updatedAt: serverTimestamp(),
    }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `motivos_refugo/${motivo.id}`)
    );
    onToast(
      `Motivo "${motivo.nome}" ${!motivo.ativo ? 'ativado' : 'inativado'}.`
    );
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleteTarget.isPadrao) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'motivos_refugo', deleteTarget.id)).catch((err) =>
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `motivos_refugo/${deleteTarget.id}`
        )
      );
      onToast(`Motivo personalizado "${deleteTarget.nome}" removido.`);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Catálogo de Motivos de Refugo
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Motivos utilizados nos lançamentos diários e na consolidação mensal.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] border border-[#E5BE00] rounded-md transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{showAddForm ? 'Ocultar Formulário' : 'Novo Motivo Personalizado'}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddCustomReason}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FolderPlus className="w-4 h-4 text-[#00416B]" />
            <span>Cadastrar Motivo Personalizado</span>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código *
              </label>
              <input
                type="text"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                placeholder="Ex: CAIXA_POSTAL"
                maxLength={VALIDATION_LIMITS.MOTIVO_CODIGO_MAX}
                required
                className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Título do Motivo *
              </label>
              <input
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Caixa Postal Cancelada"
                maxLength={VALIDATION_LIMITS.MOTIVO_NOME_MAX}
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Categoria *
              </label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as CategoriaMotivo)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              >
                {CATEGORIAS_MOTIVO.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Critério Operacional (Descrição)
            </label>
            <input
              type="text"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Quando utilizar este motivo..."
              maxLength={VALIDATION_LIMITS.MOTIVO_DESC_MAX}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
            />
          </div>

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-bold bg-[#00416B] text-white rounded-md hover:bg-[#003354] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar Motivo'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Motivo de Refugo</th>
                <th className="py-3 px-4">Categoria / Origem</th>
                <th className="py-3 px-4 text-right">
                  Qtd. ({formatMonthLabel(selectedMonth)})
                </th>
                <th className="py-3 px-4 text-right">Acumulado Geral</th>
                <th className="py-3 px-4 text-right">Gerenciar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {motivos.map((m) => {
                const mesQtd = countsByMotivo.monthMap.get(m.codigo) ?? 0;
                const totalQtd = countsByMotivo.totalMap.get(m.codigo) ?? 0;
                return (
                  <tr
                    key={m.id}
                    className={`hover:bg-slate-50/70 transition-colors ${
                      !m.ativo ? 'opacity-55' : ''
                    }`}
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-[#00416B] whitespace-nowrap">
                      {m.codigo}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{m.nome}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {m.descricao}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      <span>{m.categoria}</span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-500">
                        {m.isPadrao ? 'Padrão Correios' : 'Personalizado'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                      {mesQtd.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {totalQtd.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {m.isPadrao ? (
                        <span className="text-[11px] text-slate-400">Fixo</span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleAtivo(m)}
                            title={m.ativo ? 'Inativar motivo' : 'Ativar motivo'}
                            className="p-1.5 text-slate-500 hover:text-[#00416B] hover:bg-sky-50 rounded cursor-pointer"
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(m)}
                            title="Excluir motivo personalizado"
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir Motivo Personalizado"
        description={
          deleteTarget
            ? `Deseja remover o motivo personalizado "${deleteTarget.nome}" (${deleteTarget.codigo})? Os lançamentos já registrados anteriormente permanecerão preservados.`
            : ''
        }
        confirmLabel="Excluir Motivo"
        danger
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
