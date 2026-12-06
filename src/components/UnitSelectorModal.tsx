import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  Hash,
  PlusCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  OperadorConfig,
  TIPOS_UNIDADE,
  TipoUnidade,
  UnidadeCorreios,
  VALIDATION_LIMITS,
} from '../types/refugo';
import { normalizeMcu, normalizeSto } from '../utils/formatters';

interface UnitSelectorModalProps {
  open: boolean;
  unidades: UnidadeCorreios[];
  operadorConfig: OperadorConfig;
  onSelectUnit: (unit: UnidadeCorreios) => void;
  onEnterSystem: () => void;
  onEnterAsGestor: () => void;
  onToast: (msg: string) => void;
  onClose?: () => void;
}

export function UnitSelectorModal({
  open,
  unidades,
  operadorConfig,
  onSelectUnit,
  onEnterSystem,
  onEnterAsGestor,
  onToast,
  onClose,
}: UnitSelectorModalProps) {
  const [lookupCode, setLookupCode] = useState('');
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [newMcu, setNewMcu] = useState('');
  const [newSto, setNewSto] = useState('');
  const [newNome, setNewNome] = useState('');
  const [newTipo, setNewTipo] = useState<TipoUnidade>('CDD');
  const [newGestor, setNewGestor] = useState('');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const activeUnidades = useMemo(
    () =>
      unidades
        .filter((u) => u.ativa)
        .sort((a, b) => {
          const aIsCurrent = operadorConfig.unidadeMcu && a.mcu === operadorConfig.unidadeMcu;
          const bIsCurrent = operadorConfig.unidadeMcu && b.mcu === operadorConfig.unidadeMcu;
          if (aIsCurrent && !bIsCurrent) return -1;
          if (!aIsCurrent && bIsCurrent) return 1;
          return a.nome.localeCompare(b.nome, 'pt-BR');
        }),
    [unidades, operadorConfig.unidadeMcu]
  );

  useEffect(() => {
    if (!open) return;
    setLookupMessage(null);
    setCreateError(null);
  }, [open]);

  if (!open) return null;

  function findUnitByCode(rawInput: string): UnidadeCorreios | undefined {
    const trimmed = rawInput.trim().toUpperCase();
    if (!trimmed) return undefined;
    const normalizedMcu = normalizeMcu(trimmed);
    const normalizedStoInput = normalizeSto(trimmed).trim();

    return unidades.find((u) => {
      const unitMcu = u.mcu.toUpperCase();
      const unitSto = (u.sto || '').toUpperCase().trim();
      const unitStoCompact = unitSto.replace(/\s+/g, '');
      const inputCompact = trimmed.replace(/\s+/g, '');

      return (
        unitMcu === normalizedMcu ||
        unitMcu === trimmed ||
        (unitSto !== '' &&
          (unitSto === normalizedStoInput ||
            unitSto === trimmed ||
            unitStoCompact === inputCompact))
      );
    });
  }

  function handleAccessByCode(e: React.FormEvent) {
    e.preventDefault();
    setLookupMessage(null);

    const raw = lookupCode.trim();
    if (!raw) {
      setLookupMessage('Informe o código MCU ou STO da unidade para acessar.');
      return;
    }

    const found = findUnitByCode(raw);
    if (found) {
      if (!found.ativa) {
        setLookupMessage(
          `A unidade "${found.nome}" (MCU ${found.mcu}) está marcada como inativa. Reative-a em Unidades (MCU) ou selecione outra unidade.`
        );
        return;
      }
      onSelectUnit(found);
      onEnterSystem();
      return;
    }

    const suggestedMcu = normalizeMcu(raw);
    setNewMcu(suggestedMcu);
    setNewSto(normalizeSto(raw));
    setShowCreateForm(true);
    setLookupMessage(
      `Nenhuma unidade encontrada com o código "${raw}". Preencha os dados abaixo para cadastrar e acessar em segundos.`
    );
  }

  async function handleCreateUnit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);

    const cleanMcu = normalizeMcu(newMcu);
    const cleanSto = normalizeSto(newSto).trim();
    const cleanNome = newNome.trim();
    const cleanGestor = newGestor.trim();

    if (
      cleanMcu.length < VALIDATION_LIMITS.MCU_MIN ||
      cleanMcu.length > VALIDATION_LIMITS.MCU_MAX ||
      !VALIDATION_LIMITS.MCU_REGEX.test(cleanMcu)
    ) {
      setCreateError(
        `O código MCU deve ter entre ${VALIDATION_LIMITS.MCU_MIN} e ${VALIDATION_LIMITS.MCU_MAX} caracteres (letras maiúsculas, números ou hífen).`
      );
      return;
    }

    if (
      cleanSto.length > VALIDATION_LIMITS.STO_MAX ||
      !VALIDATION_LIMITS.STO_REGEX.test(cleanSto)
    ) {
      setCreateError('Código STO inválido.');
      return;
    }

    if (
      cleanNome.length < VALIDATION_LIMITS.UNIDADE_MIN ||
      cleanNome.length > VALIDATION_LIMITS.UNIDADE_MAX
    ) {
      setCreateError(
        `O nome da unidade deve ter entre ${VALIDATION_LIMITS.UNIDADE_MIN} e ${VALIDATION_LIMITS.UNIDADE_MAX} caracteres.`
      );
      return;
    }

    if (
      cleanGestor.length < VALIDATION_LIMITS.GESTOR_NOME_MIN ||
      cleanGestor.length > VALIDATION_LIMITS.GESTOR_NOME_MAX
    ) {
      setCreateError(
        `Informe o gestor responsável (entre ${VALIDATION_LIMITS.GESTOR_NOME_MIN} e ${VALIDATION_LIMITS.GESTOR_NOME_MAX} caracteres).`
      );
      return;
    }

    const duplicate = unidades.find((u) => u.mcu === cleanMcu);
    if (duplicate) {
      setCreateError(`Já existe uma unidade cadastrada com o MCU "${cleanMcu}".`);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        mcu: cleanMcu,
        sto: cleanSto,
        nome: cleanNome,
        tipoUnidade: newTipo,
        gestorNome: cleanGestor,
        ativa: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'unidades', cleanMcu), payload).catch((err) =>
        handleFirestoreError(err, OperationType.CREATE, `unidades/${cleanMcu}`)
      );

      const createdUnit: UnidadeCorreios = {
        id: cleanMcu,
        mcu: cleanMcu,
        sto: cleanSto || undefined,
        nome: cleanNome,
        tipoUnidade: newTipo,
        gestorNome: cleanGestor,
        ativa: true,
      };

      onToast(`Unidade "${cleanNome}" (MCU ${cleanMcu}) cadastrada com sucesso.`);
      onSelectUnit(createdUnit);
      setShowCreateForm(false);
      setNewMcu('');
      setNewSto('');
      setNewNome('');
      setNewGestor('');
      onEnterSystem();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Não foi possível cadastrar a unidade.'
      );
    } finally {
      setSaving(false);
    }
  }

  const activeUnitObj = unidades.find((u) => u.mcu === operadorConfig.unidadeMcu);
  const activeEnvironmentLabel = operadorConfig.isGestor
    ? `Modo Gestor — Todas as Unidades${
        operadorConfig.unidadeMcu ? ` (Base: MCU ${operadorConfig.unidadeMcu})` : ''
      }`
    : operadorConfig.unidadeMcu
      ? `${activeUnitObj?.nome || operadorConfig.unidadeOperacional} (MCU: ${operadorConfig.unidadeMcu})`
      : `${operadorConfig.unidadeOperacional}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unit-selector-title"
    >
      <div className="w-full max-w-[540px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-4 relative">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar seleção de unidade"
            className="absolute top-3 right-3 p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="p-6 sm:p-7 space-y-5">
          {/* Info Banner */}
          <div className="bg-sky-50/90 border border-sky-200 rounded-xl p-4 pr-8">
            <h2 id="unit-selector-title" className="sr-only">
              Selecionar Unidade por MCU ou Código STO
            </h2>
            <p className="text-[13px] leading-relaxed text-[#003B6F]">
              <strong className="font-bold">Controle Unificado por MCU:</strong> Cada
              unidade postal (CDD, AC, CEE) possui seu código MCU exclusivo. Ao informar o
              MCU, o sistema carrega os lançamentos e totais daquela unidade. Se ainda não
              houver cadastro, você poderá criá-lo em segundos!
            </p>
          </div>

          {/* MCU / STO Lookup Form */}
          <form onSubmit={handleAccessByCode} className="space-y-2.5">
            <label
              htmlFor="mcu-sto-lookup"
              className="block text-xs font-extrabold tracking-wide text-slate-800 uppercase"
            >
              INFORME O MCU OU CÓDIGO STO DA SUA UNIDADE:
            </label>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Hash className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="mcu-sto-lookup"
                  type="text"
                  value={lookupCode}
                  onChange={(e) => {
                    setLookupCode(e.target.value.toUpperCase());
                    if (lookupMessage) setLookupMessage(null);
                  }}
                  placeholder="EX: 00437351"
                  maxLength={32}
                  autoFocus
                  className="w-full pl-10 pr-4 py-3 text-sm font-mono font-bold text-slate-900 placeholder:text-slate-400 bg-white border-2 border-slate-900 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                />
              </div>

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold bg-[#FFE66D] hover:bg-[#FFD400] text-[#003B6F] rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Acessar</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] text-slate-500">
                Dica: Informe o <strong className="text-slate-700">MCU</strong> ou{' '}
                <strong className="text-slate-700">STO</strong> da unidade (ex:{' '}
                <strong className="text-slate-700">00437351</strong>).
              </p>

              <button
                type="button"
                onClick={() => {
                  setShowCreateForm((prev) => !prev);
                  setCreateError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00416B] hover:text-[#00274D] cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span>
                  {showCreateForm ? 'Ocultar Cadastro' : 'Cadastrar Nova Unidade / Agência'}
                </span>
              </button>
            </div>

            {lookupMessage && (
              <div
                role="status"
                className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs text-[#003B6F]"
              >
                {lookupMessage}
              </div>
            )}
          </form>

          {/* Quick Inline Registration Form */}
          {showCreateForm && (
            <form
              onSubmit={handleCreateUnit}
              className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#003B6F]">
                  Cadastro Rápido de Unidade (MCU)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Fechar
                </button>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                >
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Código MCU *
                  </label>
                  <input
                    type="text"
                    value={newMcu}
                    onChange={(e) => setNewMcu(normalizeMcu(e.target.value))}
                    placeholder="Ex: 00437351"
                    maxLength={VALIDATION_LIMITS.MCU_MAX}
                    required
                    className="w-full px-3 py-2 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Código STO (Opcional)
                  </label>
                  <input
                    type="text"
                    value={newSto}
                    onChange={(e) => setNewSto(normalizeSto(e.target.value))}
                    placeholder="Ex: 00437351 (SPI)"
                    maxLength={VALIDATION_LIMITS.STO_MAX}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Nome da Unidade *
                  </label>
                  <input
                    type="text"
                    value={newNome}
                    onChange={(e) => setNewNome(e.target.value)}
                    placeholder="Ex: CDD SÃO MANUEL"
                    maxLength={VALIDATION_LIMITS.UNIDADE_MAX}
                    required
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tipo *
                  </label>
                  <select
                    value={newTipo}
                    onChange={(e) => setNewTipo(e.target.value as TipoUnidade)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00416B]"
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
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Gestor Responsável *
                </label>
                <input
                  type="text"
                  value={newGestor}
                  onChange={(e) => setNewGestor(e.target.value)}
                  placeholder="Nome do gestor da unidade"
                  maxLength={VALIDATION_LIMITS.GESTOR_NOME_MAX}
                  required
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00416B]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 px-4 text-xs font-bold bg-[#00416B] hover:bg-[#003152] text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Cadastrando...' : 'Cadastrar Unidade e Entrar'}
              </button>
            </form>
          )}

          {/* Active Environment Amber Card */}
          <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-900">Ambiente Ativo:</p>
              <p className="text-xs font-semibold text-amber-800 truncate mt-0.5">
                {activeEnvironmentLabel}
              </p>
            </div>

            <button
              type="button"
              onClick={onEnterSystem}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-[#00416B] hover:bg-[#003152] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5 text-[#FFD400]" />
              <span>Entrar no Sistema</span>
            </button>
          </div>

          <div className="border-t border-slate-200" />

          {/* Registered Units List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold tracking-wide text-slate-800 uppercase">
                OU SELECIONE UMA UNIDADE JÁ CADASTRADA:
              </p>
              <button
                type="button"
                onClick={onEnterAsGestor}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#00416B] hover:underline cursor-pointer shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Visão Gestor</span>
              </button>
            </div>

            {activeUnidades.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center">
                <Building2 className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">
                  Nenhuma unidade cadastrada ainda
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Informe o código MCU acima ou clique em{' '}
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="font-bold text-[#00416B] hover:underline cursor-pointer"
                  >
                    Cadastrar Nova Unidade / Agência
                  </button>
                  .
                </p>
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto pr-1 space-y-2.5">
                {activeUnidades.map((u) => {
                  const isCurrent =
                    !operadorConfig.isGestor && operadorConfig.unidadeMcu === u.mcu;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        onSelectUnit(u);
                        onEnterSystem();
                      }}
                      className={`w-full text-left rounded-xl px-4 py-3 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                        isCurrent
                          ? 'border-2 border-[#00416B] bg-sky-50/35'
                          : 'border border-slate-200 bg-white hover:border-[#00416B]/50 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#00416B] flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {u.nome}
                          </p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            MCU: <strong className="text-slate-700">{u.mcu}</strong>
                            {u.sto ? (
                              <>
                                {' '}
                                · STO: <span className="text-slate-600">{u.sto}</span>
                              </>
                            ) : (
                              <> · {u.tipoUnidade}</>
                            )}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#00416B] shrink-0">
                        <span>Entrar</span>
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
