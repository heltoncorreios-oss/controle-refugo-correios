import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Building2, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { UserProfile, VALIDATION_LIMITS } from '../types/refugo';

interface ProfileModalProps {
  open: boolean;
  userProfile: UserProfile;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

export function ProfileModal({
  open,
  userProfile,
  onClose,
  onSuccess,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [matricula, setMatricula] = useState(userProfile.matricula ?? '');
  const [unidadeOperacional, setUnidadeOperacional] = useState(
    userProfile.unidadeOperacional
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDisplayName(userProfile.displayName);
    setMatricula(userProfile.matricula ?? '');
    setUnidadeOperacional(userProfile.unidadeOperacional);
    setError(null);
  }, [open, userProfile]);

  if (!open) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = displayName.trim();
    const cleanUnidade = unidadeOperacional.trim();
    const cleanMatricula = matricula.trim();

    if (cleanName.length < 1 || cleanName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
      setError('Informe um nome válido.');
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

    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', userProfile.uid), {
        displayName: cleanName,
        matricula: cleanMatricula,
        unidadeOperacional: cleanUnidade,
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        handleFirestoreError(err, OperationType.UPDATE, `users/${userProfile.uid}`)
      );
      onSuccess('Dados da unidade e operador atualizados.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar perfil.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-[#003B6F] text-white">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#FFD400] shrink-0" />
            <h2 id="profile-modal-title" className="text-base font-bold">
              Configuração do Operador e Unidade
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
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
              Unidade Operacional Padrão *
            </label>
            <input
              type="text"
              value={unidadeOperacional}
              onChange={(e) => setUnidadeOperacional(e.target.value)}
              placeholder="Ex: CDD Centro, CEE Sul, AC Matriz"
              maxLength={VALIDATION_LIMITS.UNIDADE_MAX}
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

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>E-mail: {userProfile.email}</span>
            <span>Perfil: {userProfile.role === 'admin' ? 'Administrador' : 'Operador'}</span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-bold bg-[#00416B] text-white rounded-md hover:bg-[#003354] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar Perfil'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
