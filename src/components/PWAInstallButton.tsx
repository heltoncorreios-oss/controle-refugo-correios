import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'card';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  async function handleClick() {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  }

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold text-[#00274D] bg-[#FFD400] hover:bg-[#F0C600] rounded-md transition-colors cursor-pointer whitespace-nowrap'
      : 'w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#00416B] bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md transition-colors cursor-pointer whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClasses}>
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>
          {isInstallable
            ? 'Instalar Aplicativo'
            : isIOS
              ? 'Instalar no iPhone / iPad'
              : 'Instalar como Aplicativo'}
        </span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-slate-900">
            <div className="flex items-center justify-between px-5 py-4 bg-[#003B6F] text-white">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#FFD400] shrink-0" />
                <h2 id="pwa-guide-title" className="text-sm font-bold">
                  Instalar CONTROLE DE REFUGO
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 text-sky-200 hover:text-white rounded cursor-pointer"
                aria-label="Fechar instruções"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-600 leading-relaxed">
              {isIOS ? (
                <div className="space-y-2.5">
                  <p className="font-semibold text-slate-900">
                    Para instalar no iPhone ou iPad (Safari):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Toque no botão{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                        <Share className="w-3.5 h-3.5 inline" /> Compartilhar
                      </span>{' '}
                      na barra do Safari.
                    </li>
                    <li>
                      Role para baixo e toque em{' '}
                      <strong className="text-slate-900">
                        Adicionar à Tela de Início
                      </strong>
                      .
                    </li>
                    <li>
                      Confirme tocando em{' '}
                      <strong className="text-slate-900">Adicionar</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="font-semibold text-slate-900">
                    Para instalar no Android, Windows ou Mac (Chrome / Edge):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Caso esteja visualizando dentro do editor, abra o link do
                      aplicativo diretamente em uma nova aba do navegador.
                    </li>
                    <li>
                      No computador, clique no ícone de instalação na barra de
                      endereços (ou menu <strong className="text-slate-900">⋮</strong>{' '}
                      → <strong className="text-slate-900">Instalar aplicativo</strong>).
                    </li>
                    <li>
                      No celular Android, toque no menu <strong className="text-slate-900">⋮</strong>{' '}
                      do Chrome e selecione{' '}
                      <strong className="text-slate-900">Instalar aplicativo</strong> ou{' '}
                      <strong className="text-slate-900">Adicionar à tela inicial</strong>.
                    </li>
                  </ol>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="px-4 py-2 text-xs font-bold bg-[#00416B] text-white rounded-md hover:bg-[#003354] cursor-pointer"
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
