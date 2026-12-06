import React, { useEffect, useMemo, useState } from 'react';
import { Building2, ShieldCheck, X } from 'lucide-react';
import {
  OperadorConfig,
  UnidadeCorreios,
  VALIDATION_LIMITS,
} from '../types/refugo';
import { normalizeMcu, normalizeSto } from '../utils/formatters';

interface ProfileModalProps {
  open: boolean;
  operadorConfig: OperadorConfig;
  unidades: UnidadeCorreios[];
  onSave: (config: OperadorConfig) => void;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

export function ProfileModal({
  open,
  operadorConfig,
  unidades,
  onSave,
  onClose,
  onSuccess,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(operadorConfig.displayName);
  const [matricula, setMatricula] = useState(operadorConfig.matricula ?? '');
  const [unidadeMcu, setUnidadeMcu] = useState(operadorConfig.unidadeMcu ?? '');
  const [unidadeSto, setUnidadeSto] = useState(operadorConfig.unidadeSto ?? '');
  const [unidadeOperacional, setUnidadeOperacional] = useState(
    operadorConfig.unidadeOperacional
  );
  const [isGestor, setIsGestor] = useState(Boolean(operadorConfig.isGestor));
  const [error, setError] = useState<string | null>(null);

  const activeUnidades = useMemo(
    () =>
      unidades
        .filter((u) => u.ativa)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [unidades]
  );

  useEffect(() => {
    if (!open) return;
    setDisplayName(operadorConfig.displayName);
    setMatricula(operadorConfig.matricula ?? '');
    setUnidadeMcu(operadorConfig.unidadeMcu ?? '');
    setUnidadeSto(operadorConfig.unidadeSto ?? '');
    setUnidadeOperacional(operadorConfig.unidadeOperacional);
    setIsGestor(Boolean(operadorConfig.isGestor));
    setError(null);
  }, [open, operadorConfig]);

  if (!open) return null;

  function handleSelectRegisteredUnit(mcuCode: string) {
    if (!mcuCode) {
      setUnidadeMcu('');
      setUnidadeSto('');
      return;
    }
    const found = unidades.find((u) => u.mcu === mcuCode);
    if (found) {
      setUnidadeMcu(found.mcu);
      setUnidadeSto(found.sto ?? '');
      setUnidadeOperacional(found.nome);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = displayName.trim();
    const cleanUnidade = unidadeOperacional.trim();
    const cleanMatricula = matricula.trim();
    const cleanMcu = unidadeMcu ? normalizeMcu(unidadeMcu) : '';

    if (cleanName.length < 1 || cleanName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
      setError('Informe um nome válido.');
      return;
    }
    if (
      cleanMcu &&
      (cleanMcu.length < VALIDATION_LIMITS.MCU_MIN ||
        cleanMcu.length > VALIDATION_LIMITS.MCU_MAX ||
        !VALIDATION_LIMITS.MCU_REGEX.test(cleanMcu))
    ) {
      setError('Código MCU inválido (use letras maiúsculas, números ou hífen).');
      return;
    }
    if (
      cleanUnidade.length < VALIDATION_LIMITS.UNIDADE_MIN ||
      cleanUnidade.length > VALIDATION_LIMITS.UNIDADE_MAX
    ) {
      setError('Informe a unidade operacional (mínimo 2 caracteres).');
      return;
    }
    if (cleanMatricula.length > VALIDATION_LIMITS.MATRICULA_MAX) {
      setError('Matrícula excede o limite de caracteres.');
      return;
    }

    onSave({
      displayName: cleanName,
      matricula: cleanMatricula,
      unidadeMcu: cleanMcu,
      unidadeSto: unidadeSto ? normalizeSto(unidadeSto).trim() : '',
      unidadeOperacional: cleanUnidade,
      isGestor,
    });
    onSuccess(
      isGestor
        ? 'Perfil atualizado com Modo Gestor ativado.'
        : 'Dados do operador e da unidade atualizados neste dispositivo.'
    );
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-4 bg-[#003B6F] text-white">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#FFD400] shrink-0" />
            <h2 id="profile-modal-title" className="text-base font-bold">
              Identificação, Unidade (MCU) e Perfil
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-sky-200 hover:text-white rounded cursor-pointer"
            aria-label="Fechar janela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nome do Operador / Gestor *
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
            />
          </div>

          {activeUnidades.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Selecionar Unidade Cadastrada (MCU)
              </label>
              <select
                value={
                  activeUnidades.some((u) => u.mcu === unidadeMcu) ? unidadeMcu : ''
                }
                onChange={(e) => handleSelectRegisteredUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              >
                <option value="">Informar manualmente abaixo</option>
                {activeUnidades.map((u) => (
                  <option key={u.id} value={u.mcu}>
                    MCU {u.mcu} — {u.nome} ({u.tipoUnidade})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código MCU
              </label>
              <input
                type="text"
                value={unidadeMcu}
                onChange={(e) => setUnidadeMcu(normalizeMcu(e.target.value))}
                placeholder="Ex: 00123456"
                maxLength={VALIDATION_LIMITS.MCU_MAX}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unidade Operacional *
              </label>
              <input
                type="text"
                value={unidadeOperacional}
                onChange={(e) => setUnidadeOperacional(e.target.value)}
                placeholder="Ex: CDD Centro"
                maxLength={VALIDATION_LIMITS.UNIDADE_MAX}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Matrícula (Opcional)
            </label>
            <input
              type="text"
              value={matricula}
              onChange={(e) => setMatricula(e.target.value)}
              placeholder="Ex: 8.123.456-7"
              maxLength={VALIDATION_LIMITS.MATRICULA_MAX}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00416B]"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-md border border-slate-200 bg-slate-50 cursor-pointer hover:bg-sky-50/40 transition-colors">
            <input
              type="checkbox"
              checked={isGestor}
              onChange={(e) => setIsGestor(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#00416B] focus:ring-[#00416B]"
            />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-[#00416B]" />
                <span>Opção de Gestor</span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Habilita a visão consolidada de todas as unidades por MCU e o filtro comparativo entre unidades no painel e nos totais mensais.
              </p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-bold bg-[#00416B] text-white rounded-md hover:bg-[#003354] cursor-pointer"
            >
              Salvar Dados
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
