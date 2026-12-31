'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CircleDollarSign,
  Clock,
  Mail,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldX,
  TrendingUp,
  XCircle,
} from 'lucide-react';

interface Analytics {
  atRiskMrrUsd: number;
  openFailures: number;
  inGrace: number;
  retrying: number;
  suspended: number;
  recoveredInPeriod: number;
  abandonedInPeriod: number;
  suspendedInPeriod: number;
  recoveryRatePct: number;
  avgAttemptsToRecover: number;
  avgTimeToRecoverHours: number;
  totalRecoveredRevenueUsd: number;
  failureByReason: Array<{ reason: string; count: number; recoveredPct: number }>;
  failureByPlan: Array<{ planId: string; count: number; recoveredPct: number; amountUsd: number }>;
  dailyVolume: Array<{ date: string; failures: number; recovered: number; suspended: number }>;
  periodDays: number;
}

interface FailedPaymentRow {
  id: string;
  provider: string;
  planId: string | null;
  planName: string | null;
  amountCents: number;
  status: string;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastAttemptAt: string | null;
  firstFailedAt: string;
  failureCode: string | null;
  failureMessage: string | null;
  resolvedAt: string | null;
  user: {
    id: string;
    email: string;
    displayName: string | null;
    subscriptionStatus: string;
    suspendedAt: string | null;
  };
  attempts: Array<{
    id: string;
    attemptNumber: number;
    scheduledFor: string;
    executedAt: string | null;
    outcome: string;
  }>;
  emails: Array<{
    id: string;
    emailType: string;
    subject: string;
    sentAt: string;
    status: string;
  }>;
}

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'retrying', label: 'Retrying' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'recovered', label: 'Recovered' },
  { value: 'abandoned', label: 'Abandoned' },
];

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
    retrying: 'text-orange-300 bg-orange-500/10 border-orange-500/20',
    suspended: 'text-red-300 bg-red-500/10 border-red-500/20',
    recovered: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
    abandoned: 'text-neutral-400 bg-neutral-500/10 border-neutral-500/20',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${styles[status] || styles.abandoned}`}>
      {status}
    </span>
  );
}

function KpiCard({ icon, label, value, sub, tone = 'neutral' }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  tone?: 'neutral' | 'danger' | 'warn' | 'good';
}) {
  const tones = {
    neutral: 'border-white/10 bg-white/[0.02]',
    danger: 'border-rose-500/20 bg-rose-500/[0.05]',
    warn: 'border-amber-500/20 bg-amber-500/[0.05]',
    good: 'border-emerald-500/20 bg-emerald-500/[0.05]',
  };
  return (
    <div className={`rounded-2xl border ${tones[tone]} p-4`}>
      <div className="flex items-center gap-2 text-xs text-neutral-400">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-2 text-2xl font-bold text-white tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-neutral-500">{sub}</p>}
    </div>
  );
}

function fmtUsd(n: number) {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
}

function fmtDateTime(s: string | null): string {
  if (!s) return '—';
  const d = new Date(s);
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function relativeFromNow(s: string | null): string {
  if (!s) return '';
  const ms = new Date(s).getTime() - Date.now();
  const abs = Math.abs(ms);
  const days = Math.floor(abs / (86_400_000));
  const hrs = Math.floor((abs % 86_400_000) / 3_600_000);
  const mins = Math.floor((abs % 3_600_000) / 60_000);
  const parts = days ? `${days}d ${hrs}h` : hrs ? `${hrs}h ${mins}m` : `${mins}m`;
  return ms >= 0 ? `in ${parts}` : `${parts} ago`;
}

export function DunningAdminClient() {
  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [status, setStatus] = useState('pending');
  const [rows, setRows] = useState<FailedPaymentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [loadingRows, setLoadingRows] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (d: number) => {
    setLoadingAnalytics(true);
    try {
      const res = await fetch(`/api/admin/dunning/analytics?days=${d}`);
      if (res.ok) setAnalytics(await res.json());
    } catch (err) {
      console.error('[dunning-admin] analytics load failed', err);
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  const loadRows = useCallback(async (s: string) => {
    setLoadingRows(true);
    try {
      const res = await fetch(`/api/admin/dunning/failed-payments?status=${encodeURIComponent(s)}&limit=100`);
      if (res.ok) {
        const data = await res.json();
        setRows(data.rows || []);
        setTotal(data.total || 0);
      }
    } catch (err) {
      console.error('[dunning-admin] rows load failed', err);
    } finally {
      setLoadingRows(false);
    }
  }, []);

  useEffect(() => { loadAnalytics(days); }, [days, loadAnalytics]);
  useEffect(() => { loadRows(status); }, [status, loadRows]);

  const onRetry = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/dunning/${id}/retry`, { method: 'POST' });
      if (!res.ok) alert('Retry failed — check console');
      else await Promise.all([loadRows(status), loadAnalytics(days)]);
    } finally {
      setBusyId(null);
    }
  };

  const onAbandon = async (id: string) => {
    const reason = prompt('Reason for closing this dunning record (for audit log):', 'admin_close');
    if (reason === null) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/dunning/${id}/abandon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) alert('Abandon failed — check console');
      else await Promise.all([loadRows(status), loadAnalytics(days)]);
    } finally {
      setBusyId(null);
    }
  };

  const maxDaily = useMemo(() => {
    if (!analytics) return 1;
    return Math.max(1, ...analytics.dailyVolume.map(d => d.failures + d.recovered + d.suspended));
  }, [analytics]);

  return (
    <div className="min-h-screen bg-[#0B0B12] text-white">
      <div className="max-w-7xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3">
              <Link href="/admin" className="text-xs text-neutral-500 hover:text-neutral-300">← Admin</Link>
            </div>
            <h1 className="mt-1 text-2xl font-bold">Dunning &amp; Failed Payments</h1>
            <p className="text-xs text-neutral-500 mt-1">
              Failed-charge recovery, retry schedule, account suspension, and recovery analytics.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {[7, 30, 90].map(d => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  days === d
                    ? 'bg-violet-500/15 text-violet-300 border border-violet-500/25'
                    : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
                }`}
              >
                {d}d
              </button>
            ))}
            <button
              onClick={() => { loadAnalytics(days); loadRows(status); }}
              disabled={loadingAnalytics || loadingRows}
              className="p-2 rounded-lg hover:bg-white/[0.04] text-neutral-400"
            >
              <RefreshCw className={`w-4 h-4 ${loadingAnalytics || loadingRows ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiCard
            icon={<CircleDollarSign className="w-4 h-4 text-rose-400" />}
            label="At-risk MRR"
            value={analytics ? fmtUsd(analytics.atRiskMrrUsd) : '—'}
            sub={analytics ? `${analytics.openFailures} open failures` : undefined}
            tone="danger"
          />
          <KpiCard
            icon={<TrendingUp className="w-4 h-4 text-emerald-400" />}
            label="Recovery rate"
            value={analytics ? `${analytics.recoveryRatePct}%` : '—'}
            sub={analytics ? `${analytics.recoveredInPeriod} recovered / ${analytics.recoveredInPeriod + analytics.suspendedInPeriod + analytics.abandonedInPeriod} closed` : undefined}
            tone="good"
          />
          <KpiCard
            icon={<ShieldX className="w-4 h-4 text-amber-400" />}
            label="Suspended (period)"
            value={analytics ? String(analytics.suspendedInPeriod) : '—'}
            sub={analytics ? `${analytics.suspended} currently suspended` : undefined}
            tone="warn"
          />
          <KpiCard
            icon={<Clock className="w-4 h-4 text-cyan-400" />}
            label="Avg time to recover"
            value={analytics ? `${analytics.avgTimeToRecoverHours}h` : '—'}
            sub={analytics ? `${analytics.avgAttemptsToRecover} avg attempts` : undefined}
          />
        </div>

        {/* Daily chart */}
        {analytics && analytics.dailyVolume.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <h3 className="text-sm font-semibold mb-3">Daily volume — last {analytics.periodDays} days</h3>
            <div className="flex items-end gap-[3px] h-24">
              {analytics.dailyVolume.map(d => {
                const total = d.failures + d.recovered + d.suspended;
                const h = (total / maxDaily) * 100;
                return (
                  <div
                    key={d.date}
                    className="flex-1 flex flex-col justify-end relative group"
                    title={`${d.date} — failed ${d.failures}, recovered ${d.recovered}, suspended ${d.suspended}`}
                  >
                    <div className="w-full flex flex-col" style={{ height: `${h}%` }}>
                      {d.failures > 0 && <div className="bg-rose-500/70" style={{ flex: d.failures }} />}
                      {d.suspended > 0 && <div className="bg-amber-500/70" style={{ flex: d.suspended }} />}
                      {d.recovered > 0 && <div className="bg-emerald-500/70" style={{ flex: d.recovered }} />}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-4 text-[10px] text-neutral-500">
              <span className="flex items-center gap-1"><span className="w-2 h-2 bg-rose-500 rounded" /> Failed (opened)</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 bg-amber-500 rounded" /> Suspended</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 bg-emerald-500 rounded" /> Recovered</span>
            </div>
          </div>
        )}

        {/* Reason + plan breakdown */}
        {analytics && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
              <h3 className="text-sm font-semibold mb-3">Failures by reason</h3>
              {analytics.failureByReason.length === 0 ? (
                <p className="text-xs text-neutral-500 italic">No failures in period.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/5 text-neutral-500">
                      <th className="text-left py-2">Reason</th>
                      <th className="text-right py-2">Count</th>
                      <th className="text-right py-2">Recovered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.failureByReason.map(r => (
                      <tr key={r.reason} className="border-b border-white/[0.03]">
                        <td className="py-2 text-neutral-300 font-mono">{r.reason}</td>
                        <td className="py-2 text-right text-white tabular-nums">{r.count}</td>
                        <td className="py-2 text-right">
                          <span className={r.recoveredPct >= 50 ? 'text-emerald-400' : r.recoveredPct >= 20 ? 'text-amber-400' : 'text-rose-400'}>
                            {r.recoveredPct}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
              <h3 className="text-sm font-semibold mb-3">Failures by plan</h3>
              {analytics.failureByPlan.length === 0 ? (
                <p className="text-xs text-neutral-500 italic">No failures in period.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/5 text-neutral-500">
                      <th className="text-left py-2">Plan</th>
                      <th className="text-right py-2">Count</th>
                      <th className="text-right py-2">At risk</th>
                      <th className="text-right py-2">Recovered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.failureByPlan.map(p => (
                      <tr key={p.planId} className="border-b border-white/[0.03]">
                        <td className="py-2 text-neutral-300 capitalize">{p.planId}</td>
                        <td className="py-2 text-right text-white tabular-nums">{p.count}</td>
                        <td className="py-2 text-right text-amber-400 tabular-nums">{fmtUsd(p.amountUsd)}</td>
                        <td className="py-2 text-right">
                          <span className={p.recoveredPct >= 50 ? 'text-emerald-400' : p.recoveredPct >= 20 ? 'text-amber-400' : 'text-rose-400'}>
                            {p.recoveredPct}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* Failed payments table */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Failed payments <span className="text-neutral-500 font-normal">({total})</span>
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">Per-user retry history. Trigger manual retries or close dunning from here.</p>
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {STATUS_FILTERS.map(s => (
                <button
                  key={s.value}
                  onClick={() => setStatus(s.value)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    status === s.value
                      ? 'bg-violet-500/15 text-violet-300 border border-violet-500/25'
                      : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-white/5 text-neutral-500">
                  <th className="text-left px-4 py-2">User</th>
                  <th className="text-left px-4 py-2">Plan</th>
                  <th className="text-right px-4 py-2">Amount</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th className="text-left px-4 py-2">Attempts</th>
                  <th className="text-left px-4 py-2">Next retry</th>
                  <th className="text-left px-4 py-2">Opened</th>
                  <th className="text-right px-4 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && !loadingRows && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-neutral-500 italic">
                      No failed payments match this filter.
                    </td>
                  </tr>
                )}
                {rows.map(row => {
                  const isOpen = expanded === row.id;
                  const canRetry = row.status === 'pending' || row.status === 'retrying' || row.status === 'suspended';
                  const canAbandon = row.status === 'pending' || row.status === 'retrying';
                  return (
                    <React.Fragment key={row.id}>
                      <tr
                        className="border-b border-white/[0.03] hover:bg-white/[0.02] cursor-pointer"
                        onClick={() => setExpanded(isOpen ? null : row.id)}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-white truncate max-w-[180px]">{row.user.displayName || row.user.email}</div>
                          <div className="text-neutral-500 truncate max-w-[180px]">{row.user.email}</div>
                        </td>
                        <td className="px-4 py-2.5 capitalize text-neutral-300">{row.planId || '—'}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-white">{fmtUsd(row.amountCents / 100)}</td>
                        <td className="px-4 py-2.5"><StatusBadge status={row.status} /></td>
                        <td className="px-4 py-2.5 text-neutral-300 tabular-nums">{row.attemptCount}/{row.maxAttempts}</td>
                        <td className="px-4 py-2.5 text-neutral-400">
                          {row.nextRetryAt ? (
                            <>
                              <div>{fmtDateTime(row.nextRetryAt)}</div>
                              <div className="text-[10px] text-neutral-500">{relativeFromNow(row.nextRetryAt)}</div>
                            </>
                          ) : (
                            <span className="text-neutral-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-neutral-400">
                          {fmtDateTime(row.firstFailedAt)}
                          <div className="text-[10px] text-neutral-500">{relativeFromNow(row.firstFailedAt)}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            {canRetry && (
                              <button
                                onClick={() => onRetry(row.id)}
                                disabled={busyId === row.id}
                                className="px-2 py-1 rounded-md text-[11px] bg-violet-500/15 text-violet-300 hover:bg-violet-500/25 border border-violet-500/25 disabled:opacity-50"
                                title="Run retry attempt now"
                              >
                                <PlayCircle className="w-3 h-3 inline mr-1" />
                                Retry
                              </button>
                            )}
                            {canAbandon && (
                              <button
                                onClick={() => onAbandon(row.id)}
                                disabled={busyId === row.id}
                                className="px-2 py-1 rounded-md text-[11px] bg-neutral-500/10 text-neutral-400 hover:bg-neutral-500/20 border border-neutral-500/20 disabled:opacity-50"
                                title="Stop dunning, do not suspend"
                              >
                                <XCircle className="w-3 h-3 inline mr-1" />
                                Close
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-white/[0.015] border-b border-white/[0.03]">
                          <td colSpan={8} className="px-4 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div>
                                <div className="flex items-center gap-2 text-neutral-400 mb-2">
                                  <Clock className="w-3 h-3" />
                                  <span className="font-semibold">Attempt history</span>
                                </div>
                                {row.attempts.length === 0 ? (
                                  <p className="text-neutral-500 italic">No attempts yet.</p>
                                ) : (
                                  <ul className="space-y-1">
                                    {row.attempts.map(a => (
                                      <li key={a.id} className="flex items-center gap-2 text-neutral-400">
                                        <span className="font-mono text-neutral-500">#{a.attemptNumber}</span>
                                        <span>{fmtDateTime(a.executedAt || a.scheduledFor)}</span>
                                        <span className="text-neutral-600">—</span>
                                        <span className="text-neutral-300">{a.outcome}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {row.failureCode && (
                                  <p className="mt-2 text-neutral-500">
                                    <span className="font-semibold text-neutral-300">Reason:</span>{' '}
                                    <span className="font-mono">{row.failureCode}</span>
                                    {row.failureMessage && <span className="text-neutral-600"> — {row.failureMessage}</span>}
                                  </p>
                                )}
                                {row.user.suspendedAt && (
                                  <p className="mt-2 text-rose-400 flex items-center gap-1">
                                    <PauseCircle className="w-3 h-3" />
                                    Account suspended {fmtDateTime(row.user.suspendedAt)}
                                  </p>
                                )}
                              </div>
                              <div>
                                <div className="flex items-center gap-2 text-neutral-400 mb-2">
                                  <Mail className="w-3 h-3" />
                                  <span className="font-semibold">Recent dunning emails</span>
                                </div>
                                {row.emails.length === 0 ? (
                                  <p className="text-neutral-500 italic">None sent yet.</p>
                                ) : (
                                  <ul className="space-y-1">
                                    {row.emails.map(e => (
                                      <li key={e.id} className="flex items-center gap-2">
                                        <span className="font-mono text-[10px] text-neutral-500">{e.emailType}</span>
                                        <span className="text-neutral-500">·</span>
                                        <span className="text-neutral-400">{fmtDateTime(e.sentAt)}</span>
                                        <span className={`ml-auto text-[10px] ${e.status === 'sent' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                          {e.status}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
