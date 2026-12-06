import React, { useEffect, useState } from 'react';
import { Building2, X } from 'lucide-react';
import { OperadorConfig, VALIDATION_LIMITS } from '../types/refugo';

interface ProfileModalProps {
  open: boolean;
  operadorConfig: OperadorConfig;
  onSave: (config: OperadorConfig) => void;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

export function ProfileModal({
  open,
  operadorConfig,
  onSave,
  onClose,
  onSuccess,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(operadorConfig.displayName);
  const [matricula, setMatricula] = useState(operadorConfig.matricula ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDisplayName(operadorConfig.displayName);
    setMatricula(operadorConfig.matricula ?? '');
    setError(null);
  }, [open, operadorConfig]);

  if (!open) return null;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = displayName.trim();
    const cleanMatricula = matricula.trim();

    if (cleanName.length < 1 || cleanName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
      setError('Informe um nome válido.');
      return;
    }
    if (cleanMatricula.length > VALIDATION_LIMITS.MATRICULA_MAX) {
      setError('Matrícula excede o limite de caracteres.');
      return;
    }

    onSave({
      ...operadorConfig,
      displayName: cleanName,
      matricula: cleanMatricula,
      isGestor: false,
    });
    onSuccess('Dados do operador atualizados neste dispositivo.');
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
              Identificação do Operador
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
              Nome do Operador *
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

          <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50 space-y-1">
            <p className="text-xs font-bold text-slate-700">Unidade Ativa na Sessão</p>
            <p className="text-xs text-slate-900 font-semibold">
              {operadorConfig.unidadeMcu
                ? `MCU ${operadorConfig.unidadeMcu} — ${operadorConfig.unidadeOperacional}`
                : operadorConfig.unidadeOperacional}
            </p>
            <p className="text-[11px] text-slate-500">
              Para consultar ou alterar outra unidade, use o botão Trocar Unidade na entrada do sistema.
            </p>
          </div>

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
