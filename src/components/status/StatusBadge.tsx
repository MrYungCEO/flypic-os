'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { STATUS_COLORS, STATUS_LABELS, type ServiceStatus } from '@/lib/status/constants';

interface Snapshot {
  overall: ServiceStatus;
  overallUptime: number;
}

// Compact status indicator for headers, footers, and dashboard chrome.
// Polls /api/status/current every 60s and links to the public status page.
export function StatusBadge({
  className = '',
  showLabel = true,
}: {
  className?: string;
  showLabel?: boolean;
}) {
  const [snap, setSnap] = useState<Snapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/status/current?days=30', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setSnap({ overall: data.overall, overallUptime: data.overallUptime });
      } catch {}
    }
    load();
    const id = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const status = snap?.overall ?? 'operational';
  const color = STATUS_COLORS[status];
  const label = STATUS_LABELS[status];

  return (
    <Link
      href="/status"
      className={`inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors ${className}`}
      title={label}
    >
      <span className="relative flex h-2 w-2">
        {status === 'operational' && (
          <span
            className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping"
            style={{ background: color }}
          />
        )}
        <span className="relative inline-flex rounded-full h-2 w-2" style={{ background: color }} />
      </span>
      {showLabel && <span>{label}</span>}
    </Link>
  );
}

export default StatusBadge;
