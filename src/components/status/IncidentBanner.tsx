'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Wrench, X } from 'lucide-react';
import { IMPACT_COLORS } from '@/lib/status/constants';

interface Incident {
  id: string;
  title: string;
  impact: string;
  status: string;
  isMaintenance: boolean;
}

interface Snapshot {
  activeIncidents: Incident[];
  scheduledMaintenance: Incident[];
}

const DISMISS_KEY = 'flypic.status.dismissedIncidentIds';

// Site-wide notice that surfaces active incidents and in-progress maintenance.
// Polls the public status API and respects per-incident dismissal.
export default function IncidentBanner() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DISMISS_KEY);
      if (raw) setDismissed(new Set(JSON.parse(raw)));
    } catch {}
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/status/current?days=1', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setSnapshot({
            activeIncidents: data.activeIncidents ?? [],
            scheduledMaintenance: (data.scheduledMaintenance ?? []).filter(
              (m: any) => m.status === 'in_progress',
            ),
          });
        }
      } catch {}
    }
    load();
    const id = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  if (!snapshot) return null;

  const toShow = [
    ...snapshot.activeIncidents,
    ...snapshot.scheduledMaintenance,
  ].filter((inc) => !dismissed.has(inc.id));

  if (toShow.length === 0) return null;

  // Show the highest-impact incident first.
  const priority: Record<string, number> = {
    critical: 4,
    major: 3,
    minor: 2,
    maintenance: 1,
    none: 0,
  };
  const sorted = [...toShow].sort((a, b) => (priority[b.impact] ?? 0) - (priority[a.impact] ?? 0));
  const inc = sorted[0];
  const impactColor = IMPACT_COLORS[inc.impact as keyof typeof IMPACT_COLORS] || '#6b7280';

  function dismiss(id: string) {
    const next = new Set(dismissed);
    next.add(id);
    setDismissed(next);
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify(Array.from(next)));
    } catch {}
  }

  return (
    <div
      className="w-full text-sm border-b"
      style={{
        background: impactColor + '18',
        borderColor: impactColor + '44',
        color: '#fafafa',
      }}
      role="status"
    >
      <div className="max-w-7xl mx-auto px-4 py-2 flex items-center gap-3">
        {inc.isMaintenance ? (
          <Wrench className="w-4 h-4 shrink-0" style={{ color: impactColor }} />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: impactColor }} />
        )}
        <div className="flex-1 min-w-0">
          <span className="font-medium mr-2">
            {inc.isMaintenance ? 'Maintenance in progress:' : 'Incident:'}
          </span>
          <span className="text-zinc-100">{inc.title}</span>
          {sorted.length > 1 && (
            <span className="text-zinc-400 ml-2">
              (+{sorted.length - 1} more)
            </span>
          )}
        </div>
        <Link
          href={`/status/incident/${inc.id}`}
          className="text-xs underline underline-offset-2 hover:text-white"
        >
          Details
        </Link>
        <Link
          href="/status"
          className="text-xs text-zinc-300 hover:text-white"
        >
          Status page
        </Link>
        <button
          onClick={() => dismiss(inc.id)}
          className="p-1 rounded hover:bg-white/10"
          aria-label="Dismiss"
          title="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
