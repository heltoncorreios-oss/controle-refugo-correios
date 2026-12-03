import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg border border-amber-700 no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Sem conexão — exibindo dados em cache</span>
    </div>
  );
}
