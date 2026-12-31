'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Flame,
  Globe,
  Loader2,
  RefreshCw,
  Shield,
  Users,
  Webhook,
  XCircle,
  Zap,
} from 'lucide-react';
import type { DashboardData } from '@/lib/monitoring/dashboard';
import type { HealthCheck, HealthReport, HealthStatus } from '@/lib/monitoring/health';

interface Props {
  initialData: DashboardData;
  initialHealth: HealthReport;
}

const STATUS_COLORS: Record<HealthStatus, string> = {
  operational: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  degraded: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  partial_outage: 'text-orange-400 bg-orange-500/10 border-orange-500/20',
  major_outage: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
  maintenance: 'text-violet-400 bg-violet-500/10 border-violet-500/20',
  unknown: 'text-neutral-400 bg-neutral-500/10 border-neutral-500/20',
};

const STATUS_LABELS: Record<HealthStatus, string> = {
  operational: 'Operational',
  degraded: 'Degraded',
  partial_outage: 'Partial outage',
  major_outage: 'Outage',
  maintenance: 'Maintenance',
  unknown: 'Unknown',
};

const LEVEL_COLORS: Record<string, string> = {
  fatal: 'bg-rose-500/15 text-rose-300 border-rose-500/20',
  error: 'bg-orange-500/15 text-orange-300 border-orange-500/20',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
  info: 'bg-blue-500/15 text-blue-300 border-blue-500/20',
  debug: 'bg-neutral-500/15 text-neutral-300 border-neutral-500/20',
};

function StatusPill({ status }: { status: HealthStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${STATUS_COLORS[status]}`}
    >
      {status === 'operational' ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
      {STATUS_LABELS[status]}
    </span>
  );
}

function Card({
  title,
  icon,
  children,
  right,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
      <div className="px-5 py-3 border-b border-white/[0.04] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-violet-500/10 border border-violet-500/15">{icon}</div>
          <h3 className="text-sm font-bold text-white">{title}</h3>
        </div>
        {right}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone = 'default',
  icon,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: 'default' | 'danger' | 'warning' | 'ok';
  icon?: React.ReactNode;
}) {
  const toneCls =
    tone === 'danger'
      ? 'text-rose-300'
      : tone === 'warning'
        ? 'text-amber-300'
        : tone === 'ok'
          ? 'text-emerald-300'
          : 'text-white';
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-neutral-500 mb-1.5">
        <span>{label}</span>
        {icon}
      </div>
      <div className={`text-2xl font-bold tabular-nums ${toneCls}`}>{value}</div>
      {hint && <div className="text-[11px] text-neutral-500 mt-1">{hint}</div>}
    </div>
  );
}

function Sparkline({ points }: { points: number[] }) {
  if (!points.length) return null;
  const max = Math.max(1, ...points);
  const w = 320;
  const h = 60;
  const step = w / Math.max(points.length - 1, 1);
  const path = points
    .map((p, i) => {
      const x = i * step;
      const y = h - (p / max) * h;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPath = `${path} L${w},${h} L0,${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-16" preserveAspectRatio="none">
      <defs>
        <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgb(244 63 94)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="rgb(244 63 94)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#spark)" />
      <path d={path} fill="none" stroke="rgb(244 63 94)" strokeWidth="1.5" />
    </svg>
  );
}

function Bar({ value, max, color = 'bg-violet-500' }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div className="h-1.5 bg-white/[0.05] rounded-full overflow-hidden">
      <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function formatDuration(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function MonitoringDashboard({ initialData, initialHealth }: Props) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [health, setHealth] = useState<HealthReport>(initialHealth);
  const [hours, setHours] = useState(24);
  const [loading, setLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [autoRefresh, setAutoRefresh] = useState(false);

  const refresh = useCallback(async (nextHours?: number) => {
    setLoading(true);
    try {
      const h = nextHours ?? hours;
      const [dataRes, healthRes] = await Promise.all([
        fetch(`/api/admin/monitoring/data?hours=${h}`, { cache: 'no-store' }),
        fetch('/api/admin/monitoring/health', { cache: 'no-store' }),
      ]);
      if (dataRes.ok) setData(await dataRes.json());
      if (healthRes.ok) setHealth(await healthRes.json());
    } finally {
      setLoading(false);
    }
  }, [hours]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => refresh(), 30_000);
    return () => clearInterval(id);
  }, [autoRefresh, refresh]);

  const runAlertEval = () => {
    startTransition(async () => {
      await fetch('/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'evaluate' }),
      });
      await refresh();
    });
  };

  const acknowledgeAlert = (alertId: string) => {
    startTransition(async () => {
      await fetch('/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'acknowledge', alertId }),
      });
      await refresh();
    });
  };

  const resolveAlert = (alertId: string) => {
    startTransition(async () => {
      await fetch('/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve', alertId }),
      });
      await refresh();
    });
  };

  const timelinePoints = data.timeline.map((p) => p.count);
  const windowLabel = `${hours}h`;

  return (
    <div className="min-h-screen bg-black text-neutral-100 p-6 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Activity className="w-6 h-6 text-violet-400" />
              Error monitoring
            </h1>
            <p className="text-sm text-neutral-400 mt-1">
              Real-time error tracking, API health, and alert state — backed by Sentry + Postgres.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.06] bg-white/[0.02] p-1">
              {[1, 6, 24, 72, 168].map((h) => (
                <button
                  key={h}
                  onClick={() => {
                    setHours(h);
                    refresh(h);
                  }}
                  className={`px-2.5 py-1 text-xs rounded-md transition ${
                    hours === h ? 'bg-violet-500/20 text-violet-200' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {h < 24 ? `${h}h` : `${h / 24}d`}
                </button>
              ))}
            </div>
            <button
              onClick={() => setAutoRefresh((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs border transition inline-flex items-center gap-1.5 ${
                autoRefresh
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                  : 'bg-white/[0.02] border-white/[0.06] text-neutral-400 hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {autoRefresh ? 'Live' : 'Auto-refresh'}
            </button>
            <button
              onClick={() => refresh()}
              disabled={loading}
              className="px-3 py-2 rounded-lg text-xs border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Refresh
            </button>
            <button
              onClick={runAlertEval}
              disabled={isPending}
              className="px-3 py-2 rounded-lg text-xs border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-violet-200 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
              Re-evaluate alerts
            </button>
          </div>
        </header>

        {/* System banner */}
        <div
          className={`rounded-2xl border p-4 flex items-center justify-between ${
            health.overall === 'operational'
              ? 'bg-emerald-500/5 border-emerald-500/20'
              : health.overall === 'degraded' || health.overall === 'maintenance'
                ? 'bg-amber-500/5 border-amber-500/20'
                : 'bg-rose-500/5 border-rose-500/20'
          }`}
        >
          <div className="flex items-center gap-3">
            {health.overall === 'operational' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            )}
            <div>
              <div className="text-sm font-semibold">
                {health.overall === 'operational'
                  ? 'All systems operational'
                  : health.overall === 'degraded'
                    ? 'Some systems degraded'
                    : 'Major outage in progress'}
              </div>
              <div className="text-xs text-neutral-400">
                {health.openAlerts} open alert{health.openAlerts === 1 ? '' : 's'} · generated{' '}
                {formatDuration(health.generatedAt)}
              </div>
            </div>
          </div>
          <StatusPill status={health.overall} />
        </div>

        {/* Top stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
          <Stat
            label={`Errors ${windowLabel}`}
            value={data.totals.errors.toLocaleString()}
            icon={<XCircle className="w-3.5 h-3.5 text-orange-400" />}
            tone={data.totals.errors > 0 ? 'warning' : 'ok'}
          />
          <Stat
            label={`Fatals ${windowLabel}`}
            value={data.totals.fatals.toLocaleString()}
            icon={<Flame className="w-3.5 h-3.5 text-rose-400" />}
            tone={data.totals.fatals > 0 ? 'danger' : 'ok'}
          />
          <Stat
            label="Last 5m"
            value={health.errorRate.last5m}
            hint="events in past 5 minutes"
            tone={health.errorRate.last5m > 10 ? 'danger' : 'default'}
            icon={<Zap className="w-3.5 h-3.5 text-violet-400" />}
          />
          <Stat
            label="Affected users"
            value={data.totals.affectedUsers}
            icon={<Users className="w-3.5 h-3.5 text-blue-400" />}
          />
          <Stat
            label="Unique issues"
            value={data.totals.uniqueFingerprints}
            icon={<Shield className="w-3.5 h-3.5 text-emerald-400" />}
          />
        </div>

        {/* Health checks */}
        <Card
          title="API health"
          icon={<Globe className="w-3.5 h-3.5 text-violet-400" />}
          right={<span className="text-[11px] text-neutral-500">{health.checks.length} checks</span>}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {health.checks.map((c: HealthCheck) => (
              <div
                key={c.key}
                className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-semibold text-white">{c.label}</div>
                  <div className="text-[11px] text-neutral-500 mt-0.5">
                    {c.latencyMs != null ? `${c.latencyMs}ms` : '—'}
                    {c.statusCode ? ` · HTTP ${c.statusCode}` : ''}
                    {c.error ? ` · ${c.error}` : ''}
                  </div>
                </div>
                <StatusPill status={c.status} />
              </div>
            ))}
          </div>
        </Card>

        {/* Alerts */}
        {data.openAlerts.length > 0 && (
          <Card
            title="Open alerts"
            icon={<Bell className="w-3.5 h-3.5 text-rose-400" />}
            right={<span className="text-[11px] text-rose-300">{data.openAlerts.length} triggering</span>}
          >
            <div className="space-y-2">
              {data.openAlerts.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-rose-500/20 bg-rose-500/[0.04] p-3 flex items-start justify-between gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          a.severity === 'critical'
                            ? 'bg-rose-500/20 text-rose-200'
                            : a.severity === 'warning'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-blue-500/20 text-blue-200'
                        }`}
                      >
                        {a.severity}
                      </span>
                      <span className="text-sm font-semibold text-white">{a.title}</span>
                      <span className="text-[11px] text-neutral-500">· {a.rule}</span>
                    </div>
                    {a.description && <div className="text-xs text-neutral-400 mt-1">{a.description}</div>}
                    <div className="text-[11px] text-neutral-500 mt-1.5">
                      <strong className="text-rose-300">{a.count}</strong> events in {a.windowMinutes}m
                      (threshold {a.threshold}) · first seen {formatDuration(a.firstSeenAt)} · last{' '}
                      {formatDuration(a.lastSeenAt)}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <button
                      onClick={() => acknowledgeAlert(a.id)}
                      disabled={isPending}
                      className="px-2 py-1 rounded-md text-[11px] border border-white/[0.08] hover:bg-white/[0.05] disabled:opacity-50"
                    >
                      Ack
                    </button>
                    <button
                      onClick={() => resolveAlert(a.id)}
                      disabled={isPending}
                      className="px-2 py-1 rounded-md text-[11px] border border-emerald-500/20 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Timeline + breakdowns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <Card
              title={`Error timeline (${windowLabel})`}
              icon={<Activity className="w-3.5 h-3.5 text-rose-400" />}
            >
              <Sparkline points={timelinePoints} />
              <div className="flex justify-between text-[10px] text-neutral-500 mt-2">
                <span>{hours}h ago</span>
                <span>now</span>
              </div>
            </Card>
          </div>
          <Card
            title="By level"
            icon={<AlertTriangle className="w-3.5 h-3.5 text-amber-400" />}
          >
            <div className="space-y-2">
              {data.byLevel.length === 0 && (
                <div className="text-xs text-neutral-500">No events in window.</div>
              )}
              {data.byLevel.map((l) => (
                <div key={l.level} className="flex items-center justify-between">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      LEVEL_COLORS[l.level] || LEVEL_COLORS.info
                    }`}
                  >
                    {l.level}
                  </span>
                  <span className="text-sm font-semibold text-white tabular-nums">{l.count}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* By surface / provider */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card
            title="Errors by surface"
            icon={<Shield className="w-3.5 h-3.5 text-violet-400" />}
          >
            {data.bySurface.length === 0 ? (
              <div className="text-xs text-neutral-500">No events captured in this window.</div>
            ) : (
              <div className="space-y-2.5">
                {data.bySurface.map((s) => {
                  const max = data.bySurface[0].count;
                  return (
                    <div key={s.surface}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-neutral-300 font-mono">{s.surface}</span>
                        <span className="text-neutral-400 tabular-nums">
                          {s.count}
                          {s.fatals > 0 && (
                            <span className="text-rose-300 ml-1">· {s.fatals} fatal</span>
                          )}
                        </span>
                      </div>
                      <Bar
                        value={s.count}
                        max={max}
                        color={s.fatals > 0 ? 'bg-rose-500' : 'bg-violet-500'}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          <Card
            title="External provider errors"
            icon={<Globe className="w-3.5 h-3.5 text-blue-400" />}
          >
            {data.byProvider.length === 0 ? (
              <div className="text-xs text-neutral-500">No provider-tagged errors.</div>
            ) : (
              <div className="space-y-2.5">
                {data.byProvider.map((p) => {
                  const max = data.byProvider[0].count;
                  return (
                    <div key={p.provider}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-neutral-300 font-mono">{p.provider}</span>
                        <span className="text-neutral-400 tabular-nums">{p.count}</span>
                      </div>
                      <Bar value={p.count} max={max} color="bg-blue-500" />
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Generation + webhook breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card
            title={`Generation failures (${data.generationFailures.total})`}
            icon={<Zap className="w-3.5 h-3.5 text-violet-400" />}
          >
            <div className="text-[10px] uppercase tracking-wider text-neutral-500 mb-2">By model</div>
            {data.generationFailures.byModel.length === 0 ? (
              <div className="text-xs text-neutral-500">No generation failures in this window.</div>
            ) : (
              <div className="space-y-2.5 mb-4">
                {data.generationFailures.byModel.map((m) => {
                  const max = data.generationFailures.byModel[0].count;
                  return (
                    <div key={m.model}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-neutral-300 font-mono truncate mr-2">{m.model}</span>
                        <span className="text-neutral-400 tabular-nums">{m.count}</span>
                      </div>
                      <Bar value={m.count} max={max} color="bg-violet-500" />
                    </div>
                  );
                })}
              </div>
            )}
            <div className="text-[10px] uppercase tracking-wider text-neutral-500 mb-2">By provider</div>
            {data.generationFailures.byProvider.length === 0 ? (
              <div className="text-xs text-neutral-500">—</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.generationFailures.byProvider.map((p) => (
                  <span
                    key={p.provider}
                    className="px-2 py-1 rounded-full text-[11px] bg-white/[0.03] border border-white/[0.06] text-neutral-300"
                  >
                    {p.provider}
                    <span className="text-rose-300 ml-1 font-semibold">{p.count}</span>
                  </span>
                ))}
              </div>
            )}
          </Card>

          <Card
            title={`Webhook failures (${data.webhookFailures.total})`}
            icon={<Webhook className="w-3.5 h-3.5 text-amber-400" />}
          >
            <div className="text-[10px] uppercase tracking-wider text-neutral-500 mb-2">By provider</div>
            {data.webhookFailures.byProvider.length === 0 ? (
              <div className="text-xs text-neutral-500">No webhook failures in this window.</div>
            ) : (
              <div className="space-y-2.5 mb-4">
                {data.webhookFailures.byProvider.map((p) => {
                  const max = data.webhookFailures.byProvider[0].count;
                  return (
                    <div key={p.provider}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-neutral-300 font-mono">{p.provider}</span>
                        <span className="text-neutral-400 tabular-nums">{p.count}</span>
                      </div>
                      <Bar value={p.count} max={max} color="bg-amber-500" />
                    </div>
                  );
                })}
              </div>
            )}
            <div className="text-[10px] uppercase tracking-wider text-neutral-500 mb-2">By event type</div>
            {data.webhookFailures.byEventType.length === 0 ? (
              <div className="text-xs text-neutral-500">—</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.webhookFailures.byEventType.map((e) => (
                  <span
                    key={e.eventType}
                    className="px-2 py-1 rounded-full text-[11px] bg-white/[0.03] border border-white/[0.06] text-neutral-300"
                  >
                    {e.eventType}
                    <span className="text-rose-300 ml-1 font-semibold">{e.count}</span>
                  </span>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Top issues */}
        <Card
          title="Top issues"
          icon={<Flame className="w-3.5 h-3.5 text-rose-400" />}
          right={<span className="text-[11px] text-neutral-500">grouped by fingerprint</span>}
        >
          {data.topFingerprints.length === 0 ? (
            <div className="text-xs text-neutral-500">No issues in this window — nice.</div>
          ) : (
            <div className="space-y-2">
              {data.topFingerprints.map((f) => (
                <div key={f.fingerprint} className="rounded-xl border border-white/[0.04] bg-white/[0.015] p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-neutral-400">
                          {f.surface}
                        </span>
                        {f.errorName && (
                          <span className="text-[11px] font-semibold text-rose-300">{f.errorName}</span>
                        )}
                      </div>
                      <div className="text-sm text-white truncate" title={f.message}>
                        {f.message}
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-1">
                        first {formatDuration(f.firstSeenAt)} · last {formatDuration(f.lastSeenAt)}
                        {f.affectedUsers > 0 && ` · ${f.affectedUsers} user${f.affectedUsers === 1 ? '' : 's'}`}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold text-rose-300 tabular-nums">{f.count}</div>
                      <div className="text-[10px] text-neutral-500">events</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Recent errors feed */}
        <Card
          title="Recent events"
          icon={<Clock className="w-3.5 h-3.5 text-blue-400" />}
          right={<span className="text-[11px] text-neutral-500">{data.recentErrors.length} shown</span>}
        >
          {data.recentErrors.length === 0 ? (
            <div className="text-xs text-neutral-500">Nothing captured in this window.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/[0.04] text-neutral-500">
                    <th className="text-left py-2 px-2 font-medium">Time</th>
                    <th className="text-left py-2 px-2 font-medium">Level</th>
                    <th className="text-left py-2 px-2 font-medium">Surface</th>
                    <th className="text-left py-2 px-2 font-medium">Message</th>
                    <th className="text-left py-2 px-2 font-medium">Provider</th>
                    <th className="text-left py-2 px-2 font-medium">User</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentErrors.map((e) => (
                    <tr key={e.id} className="border-b border-white/[0.02] hover:bg-white/[0.02]">
                      <td className="py-2 px-2 text-neutral-400 whitespace-nowrap font-mono">
                        {new Date(e.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            LEVEL_COLORS[e.level] || LEVEL_COLORS.info
                          }`}
                        >
                          {e.level}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-neutral-300 font-mono">{e.surface}</td>
                      <td className="py-2 px-2 text-neutral-200 max-w-md truncate" title={e.message}>
                        {e.message}
                      </td>
                      <td className="py-2 px-2 text-neutral-400 font-mono">
                        {e.provider ?? '—'}
                        {e.statusCode ? ` (${e.statusCode})` : ''}
                      </td>
                      <td className="py-2 px-2 text-neutral-400 font-mono">
                        {e.userId ? `${e.userId.slice(0, 10)}…` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
