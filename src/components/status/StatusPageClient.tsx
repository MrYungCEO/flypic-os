'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Activity, AlertTriangle, Bell, CheckCircle2, Clock, Wrench } from 'lucide-react';
import { STATUS_COLORS, STATUS_LABELS, IMPACT_COLORS, type ServiceStatus } from '@/lib/status/constants';
import type { PublicStatusSnapshot } from '@/lib/status/service';
import StatusSubscribeForm from './StatusSubscribeForm';

const OVERALL_HEADLINE: Record<ServiceStatus, string> = {
  operational: 'All systems operational',
  maintenance: 'Maintenance in progress',
  degraded: 'Degraded performance',
  partial_outage: 'Partial outage',
  major_outage: 'Major outage',
};

export default function StatusPageClient({ snapshot }: { snapshot: PublicStatusSnapshot }) {
  const searchParams = useSearchParams();
  const toast = buildToast(searchParams);
  const [showSubscribe, setShowSubscribe] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof snapshot.services>();
    for (const s of snapshot.services) {
      const key = s.group || 'General';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return Array.from(map.entries());
  }, [snapshot.services]);

  const overallColor = STATUS_COLORS[snapshot.overall];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2 font-semibold">
            <Activity className="w-5 h-5 text-emerald-400" />
            FlyPic status
          </a>
          <button
            onClick={() => setShowSubscribe(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-sm"
          >
            <Bell className="w-4 h-4" />
            Subscribe
          </button>
        </div>
      </header>

      {toast && (
        <div className="max-w-5xl mx-auto px-4 pt-4">
          <div
            className={`rounded-md border px-4 py-2.5 text-sm ${
              toast.tone === 'success'
                ? 'border-emerald-700 bg-emerald-900/30 text-emerald-200'
                : 'border-rose-700 bg-rose-900/30 text-rose-200'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}

      <main className="max-w-5xl mx-auto px-4 py-10 space-y-10">
        <section
          className="rounded-xl border border-zinc-800 p-6 flex items-center gap-4"
          style={{ background: `linear-gradient(135deg, ${overallColor}18, transparent 60%)` }}
        >
          <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: overallColor + '33' }}>
            {snapshot.overall === 'operational' ? (
              <CheckCircle2 className="w-7 h-7" style={{ color: overallColor }} />
            ) : snapshot.overall === 'maintenance' ? (
              <Wrench className="w-7 h-7" style={{ color: overallColor }} />
            ) : (
              <AlertTriangle className="w-7 h-7" style={{ color: overallColor }} />
            )}
          </div>
          <div className="flex-1">
            <h1 className="text-xl font-semibold">{OVERALL_HEADLINE[snapshot.overall]}</h1>
            <p className="text-sm text-zinc-400 mt-0.5">
              90-day uptime · {snapshot.overallUptime}%
            </p>
          </div>
          <div className="text-xs text-zinc-500 text-right">
            Updated<br />
            {new Date(snapshot.generatedAt).toLocaleString()}
          </div>
        </section>

        {snapshot.activeIncidents.length > 0 && (
          <section>
            <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-400 mb-3">
              Active incidents
            </h2>
            <div className="space-y-3">
              {snapshot.activeIncidents.map((inc) => (
                <IncidentCard key={inc.id} incident={inc} />
              ))}
            </div>
          </section>
        )}

        {snapshot.scheduledMaintenance.length > 0 && (
          <section>
            <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-400 mb-3">
              Scheduled maintenance
            </h2>
            <div className="space-y-3">
              {snapshot.scheduledMaintenance.map((inc) => (
                <IncidentCard key={inc.id} incident={inc} isMaintenance />
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-400 mb-3">
            Services
          </h2>
          <div className="space-y-6">
            {grouped.map(([group, services]) => (
              <div key={group}>
                <div className="text-xs text-zinc-500 mb-2">{group}</div>
                <div className="rounded-lg border border-zinc-800 divide-y divide-zinc-800 bg-zinc-900/40">
                  {services.map((s) => (
                    <ServiceRow key={s.id} service={s} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {snapshot.recentIncidents.length > 0 && (
          <section>
            <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-400 mb-3">
              Incident history
            </h2>
            <div className="space-y-3">
              {snapshot.recentIncidents.map((inc) => (
                <IncidentCard key={inc.id} incident={inc} collapsed />
              ))}
            </div>
          </section>
        )}

        <footer className="pt-8 pb-12 text-xs text-zinc-500 flex items-center justify-between border-t border-zinc-800">
          <span>Uptime calculated over the last 90 days of automated probe checks.</span>
          <a href="/api/status/current" target="_blank" className="hover:text-zinc-300">
            JSON API ↗
          </a>
        </footer>
      </main>

      {showSubscribe && (
        <StatusSubscribeForm services={snapshot.services} onClose={() => setShowSubscribe(false)} />
      )}
    </div>
  );
}

function ServiceRow({ service }: { service: PublicStatusSnapshot['services'][number] }) {
  const color = STATUS_COLORS[service.status];
  const label = STATUS_LABELS[service.status];
  return (
    <div className="p-3">
      <div className="flex items-center gap-3">
        <span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />
        <div className="flex-1 min-w-0">
          <div className="font-medium text-sm">{service.name}</div>
          {service.description && (
            <div className="text-xs text-zinc-500 truncate">{service.description}</div>
          )}
        </div>
        <span className="text-xs font-medium" style={{ color }}>
          {label}
        </span>
      </div>
      <UptimeBars uptime={service.uptime} />
      <div className="flex items-center justify-between text-[10px] text-zinc-600 mt-1">
        <span>90 days ago</span>
        <span>
          {service.uptime.length > 0
            ? `${averageUptime(service.uptime).toFixed(2)}% uptime`
            : 'no data'}
        </span>
        <span>Today</span>
      </div>
    </div>
  );
}

function UptimeBars({ uptime }: { uptime: PublicStatusSnapshot['services'][number]['uptime'] }) {
  return (
    <div className="flex gap-[2px] mt-3 h-8 items-end">
      {uptime.map((d) => {
        const s = d.status as ServiceStatus | 'no_data';
        const color = s === 'no_data' ? '#2a2a2e' : STATUS_COLORS[s as ServiceStatus];
        return (
          <div
            key={d.date}
            title={`${d.date}: ${s === 'no_data' ? 'no data' : d.uptimePct + '% uptime'}`}
            className="flex-1 min-w-[2px] rounded-sm"
            style={{ background: color, height: s === 'no_data' ? 10 : 28 }}
          />
        );
      })}
    </div>
  );
}

function averageUptime(uptime: PublicStatusSnapshot['services'][number]['uptime']) {
  const withData = uptime.filter((d) => d.status !== 'no_data');
  if (withData.length === 0) return 100;
  const sum = withData.reduce((acc, d) => acc + d.uptimePct, 0);
  return sum / withData.length;
}

function IncidentCard({
  incident,
  collapsed,
  isMaintenance,
}: {
  incident: any;
  collapsed?: boolean;
  isMaintenance?: boolean;
}) {
  const [open, setOpen] = useState(!collapsed);
  const impactColor = IMPACT_COLORS[incident.impact as keyof typeof IMPACT_COLORS] || '#6b7280';
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full p-4 text-left flex items-start gap-3"
      >
        <span
          className="mt-1 w-2 h-2 rounded-full flex-shrink-0"
          style={{ background: impactColor }}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium">{incident.title}</span>
            <span
              className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded"
              style={{ background: impactColor + '22', color: impactColor }}
            >
              {incident.impact}
            </span>
            {isMaintenance && (
              <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-900/30 text-indigo-300">
                maintenance
              </span>
            )}
          </div>
          <div className="text-xs text-zinc-500 mt-1 flex flex-wrap items-center gap-2">
            <Clock className="w-3.5 h-3.5" />
            {new Date(incident.startedAt).toLocaleString()}
            {incident.resolvedAt && (
              <>· resolved {new Date(incident.resolvedAt).toLocaleString()}</>
            )}
            <span>·</span>
            <span>
              {incident.services.map((s: any) => s.service.name).join(', ') || 'flypic'}
            </span>
          </div>
        </div>
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2">
          {incident.updates.map((u: any) => (
            <div key={u.id} className="border-l-2 border-zinc-700 pl-3">
              <div className="text-xs text-zinc-500 flex items-center gap-2">
                <span className="capitalize font-medium text-zinc-300">
                  {u.status.replace('_', ' ')}
                </span>
                <span>· {new Date(u.createdAt).toLocaleString()}</span>
              </div>
              <div className="text-sm text-zinc-200 whitespace-pre-wrap mt-1">{u.message}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function buildToast(params: { get(name: string): string | null }): { tone: 'success' | 'error'; message: string } | null {
  const sub = params.get('subscribe');
  if (sub === 'confirmed') return { tone: 'success', message: 'Subscription confirmed — you will be notified of incidents.' };
  if (sub === 'invalid') return { tone: 'error', message: 'Invalid or expired confirmation link.' };
  const unsub = params.get('unsubscribe');
  if (unsub === 'done') return { tone: 'success', message: 'You have been unsubscribed from status notifications.' };
  if (unsub === 'invalid') return { tone: 'error', message: 'Invalid unsubscribe link.' };
  return null;
}
