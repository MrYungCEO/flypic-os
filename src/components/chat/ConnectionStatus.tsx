'use client';

import { Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

export type ConnectionState = 'online' | 'offline' | 'reconnecting';

interface ConnectionStatusProps {
  status?: ConnectionState;
  showWhenOnline?: boolean;
}

export default function ConnectionStatus({
  status: externalStatus,
  showWhenOnline = false,
}: ConnectionStatusProps) {
  const [internalStatus, setInternalStatus] = useState<ConnectionState>('online');

  // Use external status if provided, otherwise track browser online/offline
  const status = externalStatus ?? internalStatus;

  useEffect(() => {
    if (externalStatus !== undefined) return;

    const handleOnline = () => setInternalStatus('online');
    const handleOffline = () => setInternalStatus('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Set initial state
    setInternalStatus(navigator.onLine ? 'online' : 'offline');

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [externalStatus]);

  // Don't show when online unless explicitly requested
  if (status === 'online' && !showWhenOnline) {
    return null;
  }

  const configs = {
    online: {
      icon: <Wifi className="w-3 h-3" />,
      text: 'Connected',
      bg: 'bg-green-500/10',
      border: 'border-green-500/20',
      text_color: 'text-green-400',
      dot: 'bg-green-500',
      glow: 'shadow-green-500/30',
    },
    offline: {
      icon: <WifiOff className="w-3 h-3" />,
      text: 'Offline',
      bg: 'bg-red-500/10',
      border: 'border-red-500/20',
      text_color: 'text-red-400',
      dot: 'bg-red-500',
      glow: 'shadow-red-500/30',
    },
    reconnecting: {
      icon: <RefreshCw className="w-3 h-3 animate-spin" />,
      text: 'Reconnecting...',
      bg: 'bg-yellow-500/10',
      border: 'border-yellow-500/20',
      text_color: 'text-yellow-400',
      dot: 'bg-yellow-500',
      glow: 'shadow-yellow-500/30',
    },
  };

  const config = configs[status];

  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${config.bg} ${config.border} ${config.text_color} animate-in fade-in slide-in-from-top-2 duration-300`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${config.dot} shadow-lg ${config.glow}`}
        style={{
          animation: status === 'online' ? 'pulse 2s infinite' : status === 'reconnecting' ? 'pulse 1s infinite' : 'none',
        }}
      />
      {config.icon}
      <span>{config.text}</span>
    </div>
  );
}
