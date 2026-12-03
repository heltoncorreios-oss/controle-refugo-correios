import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, BarChart3, ClipboardList, FolderCheck, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { CorreiosLogo } from './CorreiosLogo';
import { PWAInstallButton } from './PWAInstallButton';

export function LoginView() {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setLoading(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao autenticar.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('A janela de autenticação foi fechada antes da conclusão.');
      } else {
        setErrorMsg('Não foi possível entrar com a conta Google. Tente novamente.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col lg:flex-row">
      {/* Left Institutional Panel */}
      <div className="lg:w-7/12 bg-[#003B6F] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5 mb-12">
            <CorreiosLogo className="w-11 h-11 shrink-0" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">
                CONTROLE DE REFUGO
              </h1>
              <p className="text-xs text-sky-200 font-medium">
                Operação Postal · Correios
              </p>
            </div>
          </div>

          <div className="max-w-xl">
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight mb-4 [text-wrap:balance]">
              Gestão e acompanhamento de objetos destinados a refugo.
            </h2>
            <p className="text-base text-sky-100/90 leading-relaxed mb-10">
              Substitua a planilha física diária por um registro digital auditável,
              com classificação padronizada de motivos e apuração automática dos
              totais mensais por modalidade e unidade.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-white/15 pt-8">
              <div>
                <ClipboardList className="w-5 h-5 text-[#FFD400] mb-2.5" />
                <h3 className="text-sm font-semibold text-white mb-1">
                  Lançamento Diário
                </h3>
                <p className="text-xs text-sky-200 leading-relaxed">
                  Registro ágil de quantidades diárias por cada motivo.
                </p>
              </div>
              <div>
                <FolderCheck className="w-5 h-5 text-[#FFD400] mb-2.5" />
                <h3 className="text-sm font-semibold text-white mb-1">
                  Motivos Padronizados
                </h3>
                <p className="text-xs text-sky-200 leading-relaxed">
                  Enquadramento oficial dos motivos de devolução e refugo.
                </p>
              </div>
              <div>
                <BarChart3 className="w-5 h-5 text-[#FFD400] mb-2.5" />
                <h3 className="text-sm font-semibold text-white mb-1">
                  Totais Mensais
                </h3>
                <p className="text-xs text-sky-200 leading-relaxed">
                  Consolidação automática por motivo, CSV e fechamento mensal.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/15 flex items-center gap-2.5 text-xs text-sky-200">
          <ShieldCheck className="w-4 h-4 text-[#FFD400] shrink-0" />
          <span>Dados persistidos com segurança no Google Cloud Firestore.</span>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:w-5/12 flex items-center justify-center p-8 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8">
          <div className="mb-7">
            <h2 className="text-2xl font-bold text-slate-900 mb-2">
              Acesso ao Sistema
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Entre com sua conta Google autenticada para registrar quantidades diárias
              e consultar os totais mensais por motivo.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-5 py-3 bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] font-bold text-sm rounded-md border border-[#E5BE00] transition-colors cursor-pointer disabled:opacity-60"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#00274D"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{loading ? 'Conectando...' : 'Entrar com Conta Google'}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          <div className="mt-4">
            <PWAInstallButton variant="card" />
          </div>

          <p className="mt-6 text-xs text-slate-500 text-center leading-relaxed">
            Autenticação protegida via Firebase Authentication.
          </p>
        </div>
      </div>
    </div>
  );
}
