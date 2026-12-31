'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    AlertTriangle, Activity, RefreshCw, Loader2, ExternalLink, Zap,
    CheckCircle, XCircle, Clock, TrendingDown, Server, X, Copy, ChevronRight,
    User as UserIcon, Code2, Hash, Fingerprint,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────

interface ErrorEntry {
    id: string;
    action: string;
    error: string;
    errorName: string | null;
    model: string | null;
    provider: string | null;
    level: string;
    statusCode: number | null;
    fingerprint: string;
    endpoint: string | null;
    time: string;
    userId: string | null;
}

interface TopIssue {
    fingerprint: string;
    count: number;
    firstSeen: string | null;
    lastSeen: string | null;
    affectedUsers: number;
    sample: {
        id: string;
        surface: string;
        level: string;
        message: string;
        errorName: string | null;
        provider: string | null;
        model: string | null;
        statusCode: number | null;
    } | null;
}

interface ModelHealth {
    model: string;
    total: number;
    failed: number;
    rate: number;
    lastErrorId: string | null;
    lastError: string | null;
    lastErrorName: string | null;
    lastErrorStatus: number | null;
    lastErrorTime: string | null;
}

interface TopUser {
    userId: string | null;
    count: number;
    email: string | null;
    displayName: string | null;
}

interface HealthData {
    range: string;
    generatedAt: string;
    errorRate: number;
    totalErrors: number;
    totalRequests: number;
    successRate: number;
    errorsByAction: { action: string; count: number }[];
    errorsByProvider: { provider: string | null; count: number }[];
    errorsByModel: { model: string | null; count: number }[];
    errorsByLevel: { level: string; count: number }[];
    errorsByName: { name: string | null; count: number }[];
    byStatusCode: { bucket: string; count: number }[];
    topUsers: TopUser[];
    topIssues: TopIssue[];
    recentErrors: ErrorEntry[];
    modelHealth: ModelHealth[];
    hourlyErrors: { hour: string; errors: number; total: number }[];
}

interface ErrorDetail {
    event: {
        id: string;
        surface: string;
        level: string;
        message: string;
        fingerprint: string;
        errorName: string | null;
        stack: string | null;
        userId: string | null;
        provider: string | null;
        model: string | null;
        eventType: string | null;
        endpoint: string | null;
        statusCode: number | null;
        tags: Record<string, unknown>;
        extras: Record<string, unknown>;
        environment: string | null;
        release: string | null;
        createdAt: string;
    };
    fingerprintStats: {
        totalOccurrences: number;
        firstSeen: string | null;
        lastSeen: string | null;
        uniqueUsers: number;
    };
    siblings: Array<{
        id: string;
        createdAt: string;
        level: string;
        statusCode: number | null;
        userId: string | null;
        model: string | null;
        provider: string | null;
    }>;
    user: {
        id: string;
        email: string;
        displayName: string | null;
        credits: number;
        subscriptionStatus: string;
        createdAt: Date | string;
    } | null;
}

// ══════════════════════════════════════════════════════════════════
// MAIN
// ══════════════════════════════════════════════════════════════════

export default function ErrorsDashboard() {
    const [data, setData] = useState<HealthData | null>(null);
    const [loading, setLoading] = useState(true);
    const [activeView, setActiveView] = useState<'overview' | 'issues' | 'models' | 'log' | 'sentry' | 'alerts'>('overview');
    const [timeRange, setTimeRange] = useState('24h');
    const [selectedErrorId, setSelectedErrorId] = useState<string | null>(null);
    const [filterSurface, setFilterSurface] = useState<string | null>(null);
    const [filterLevel, setFilterLevel] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/errors?range=${timeRange}`);
            if (res.ok) setData(await res.json());
        } finally {
            setLoading(false);
        }
    }, [timeRange]);

    useEffect(() => { load(); }, [load]);

    const filteredRecent = data?.recentErrors.filter((e) => {
        if (filterSurface && e.action !== filterSurface) return false;
        if (filterLevel && e.level !== filterLevel) return false;
        return true;
    }) ?? [];

    if (loading && !data) {
        return <div className="flex items-center justify-center py-20"><Loader2 className="animate-spin text-white/40" size={24} /></div>;
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500/20 to-orange-500/20 border border-red-500/20 flex items-center justify-center">
                        <Activity className="w-5 h-5 text-red-400" />
                    </div>
                    <div>
                        <h2 className="text-lg font-bold text-white">Errors & System Health</h2>
                        <p className="text-xs text-neutral-500">
                            Real-time error tracking. Click any row for full stack + user context.
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {['1h', '24h', '7d', '30d'].map((r) => (
                        <button key={r} onClick={() => setTimeRange(r)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${timeRange === r ? 'bg-red-500/15 text-red-300 border border-red-500/20' : 'text-neutral-500 hover:text-white hover:bg-white/[0.04]'}`}>
                            {r}
                        </button>
                    ))}
                    <button onClick={load} className="p-2 rounded-lg bg-white/5 border border-white/10 text-neutral-400 hover:text-white transition-all" title="Refresh">
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* Sub-tabs */}
            <div className="flex gap-1 bg-white/[0.03] rounded-xl p-1 border border-white/[0.06] flex-wrap">
                {([
                    { id: 'overview' as const, label: 'Overview', icon: <Activity size={14} /> },
                    { id: 'issues' as const, label: 'Top Issues', icon: <Fingerprint size={14} /> },
                    { id: 'models' as const, label: 'Model Health', icon: <Server size={14} /> },
                    { id: 'log' as const, label: 'Error Log', icon: <AlertTriangle size={14} /> },
                    { id: 'sentry' as const, label: 'Sentry', icon: <ExternalLink size={14} /> },
                    { id: 'alerts' as const, label: 'Alert Settings', icon: <Zap size={14} /> },
                ]).map((t) => (
                    <button key={t.id} onClick={() => setActiveView(t.id)}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeView === t.id ? 'bg-red-500/15 text-red-300 border border-red-500/20' : 'text-neutral-500 hover:text-white hover:bg-white/[0.04]'}`}>
                        {t.icon} {t.label}
                    </button>
                ))}
            </div>

            {/* ─── OVERVIEW ──────────────────────────────────────── */}
            {data && activeView === 'overview' && (
                <div className="space-y-6">
                    {/* KPI cards */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <KpiCard label="Error Rate" value={`${data.errorRate}%`} color={data.errorRate > 5 ? 'red' : data.errorRate > 2 ? 'amber' : 'emerald'} icon={<TrendingDown size={16} />} />
                        <KpiCard label="Total Errors" value={data.totalErrors.toString()} color="red" icon={<XCircle size={16} />} />
                        <KpiCard label="Success Rate" value={`${data.successRate}%`} color="emerald" icon={<CheckCircle size={16} />} />
                        <KpiCard label="Total Requests" value={data.totalRequests.toLocaleString()} color="blue" icon={<Zap size={16} />} />
                    </div>

                    {/* Breakdown row: level + status + provider */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <BreakdownCard
                            title="By Level"
                            rows={data.errorsByLevel.map((l) => ({ label: l.level, count: l.count, color: l.level === 'fatal' ? 'red' : l.level === 'error' ? 'red' : l.level === 'warning' ? 'amber' : 'blue' }))}
                        />
                        <BreakdownCard
                            title="By HTTP Status"
                            rows={data.byStatusCode.map((s) => ({
                                label: s.bucket,
                                count: s.count,
                                color: s.bucket.includes('5') ? 'red' : s.bucket.includes('429') ? 'amber' : s.bucket.includes('4') ? 'amber' : 'neutral',
                            }))}
                        />
                        <BreakdownCard
                            title="By Upstream Provider"
                            rows={data.errorsByProvider.map((p) => ({ label: p.provider || 'n/a', count: p.count, color: 'red' }))}
                        />
                    </div>

                    {/* Errors by surface + hourly chart */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Panel title="Errors by Surface">
                            {data.errorsByAction.length > 0 ? (
                                <div className="space-y-2.5">
                                    {data.errorsByAction.map((e) => {
                                        const max = Math.max(...data.errorsByAction.map((x) => x.count));
                                        const pct = max > 0 ? (e.count / max) * 100 : 0;
                                        return (
                                            <button
                                                key={e.action}
                                                onClick={() => { setFilterSurface(e.action); setActiveView('log'); }}
                                                className="w-full text-left hover:bg-white/[0.02] px-2 -mx-2 py-1 rounded-lg transition-colors"
                                            >
                                                <div className="flex justify-between text-xs mb-1">
                                                    <span className="text-neutral-300">{e.action}</span>
                                                    <span className="text-red-400 font-semibold tabular-nums">{e.count}</span>
                                                </div>
                                                <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                                                    <div className="h-full bg-gradient-to-r from-red-500 to-orange-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : <p className="text-sm text-neutral-600 text-center py-4">No errors in this period</p>}
                        </Panel>

                        <Panel title="Error Trend">
                            {data.hourlyErrors.length > 0 ? (
                                <div className="flex items-end gap-1 h-32">
                                    {data.hourlyErrors.slice(-24).map((h, i) => {
                                        const maxE = Math.max(...data.hourlyErrors.map((x) => x.errors), 1);
                                        const height = (h.errors / maxE) * 100;
                                        return (
                                            <div key={i} className="flex-1 flex flex-col items-center gap-1" title={`${new Date(h.hour).toLocaleString()}: ${h.errors} errors / ${h.total} total`}>
                                                <div className="w-full bg-neutral-800 rounded-t relative" style={{ height: '100%' }}>
                                                    <div className={`absolute bottom-0 w-full rounded-t transition-all ${h.errors > 0 ? 'bg-gradient-to-t from-red-500 to-orange-500' : 'bg-neutral-700/30'}`}
                                                        style={{ height: `${Math.max(height, h.errors > 0 ? 8 : 2)}%` }} />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : <p className="text-sm text-neutral-600 text-center py-4">No data</p>}
                        </Panel>
                    </div>

                    {/* Top affected users + error-name breakdown */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Panel title="Most Affected Users">
                            {data.topUsers.length > 0 ? (
                                <div className="space-y-1.5">
                                    {data.topUsers.map((u) => (
                                        <div key={u.userId} className="flex items-center justify-between py-1.5 text-xs border-b border-white/[0.02] last:border-0">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <UserIcon size={12} className="text-neutral-500 shrink-0" />
                                                <div className="min-w-0">
                                                    <p className="text-neutral-300 truncate">{u.displayName || u.email || u.userId?.slice(0, 16)}</p>
                                                    {u.email && u.displayName && <p className="text-[10px] text-neutral-600 truncate">{u.email}</p>}
                                                </div>
                                            </div>
                                            <span className="text-red-400 font-semibold tabular-nums">{u.count}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : <p className="text-sm text-neutral-600 text-center py-4">No user-tied errors</p>}
                        </Panel>

                        <Panel title="Top Error Types">
                            {data.errorsByName.length > 0 ? (
                                <div className="space-y-1.5">
                                    {data.errorsByName.map((e) => (
                                        <div key={e.name} className="flex items-center justify-between py-1.5 text-xs border-b border-white/[0.02] last:border-0">
                                            <code className="text-neutral-300 truncate">{e.name}</code>
                                            <span className="text-red-400 font-semibold tabular-nums">{e.count}</span>
                                        </div>
                                    ))}
                                </div>
                            ) : <p className="text-sm text-neutral-600 text-center py-4">—</p>}
                        </Panel>
                    </div>

                    {/* Latest errors preview */}
                    <Panel
                        title="Latest Errors"
                        action={<button onClick={() => setActiveView('log')} className="text-xs text-violet-400 hover:text-violet-300">View all &rarr;</button>}
                    >
                        <div className="space-y-2 max-h-64 overflow-y-auto scrollbar-styled">
                            {data.recentErrors.slice(0, 8).map((e) => (
                                <ErrorRow key={e.id} error={e} onClick={() => setSelectedErrorId(e.id)} />
                            ))}
                            {data.recentErrors.length === 0 && <p className="text-sm text-neutral-600 text-center py-4">No errors</p>}
                        </div>
                    </Panel>
                </div>
            )}

            {/* ─── TOP ISSUES ────────────────────────────────────── */}
            {data && activeView === 'issues' && (
                <div className="space-y-3">
                    <p className="text-xs text-neutral-500">
                        Grouped by fingerprint (surface + error type + message). Click any issue to see the full drill-down.
                    </p>
                    {data.topIssues.length === 0 && (
                        <p className="text-sm text-neutral-600 text-center py-8">No recurring issues in this period</p>
                    )}
                    {data.topIssues.map((issue) => (
                        <button
                            key={issue.fingerprint}
                            onClick={() => issue.sample && setSelectedErrorId(issue.sample.id)}
                            className="w-full text-left bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] rounded-2xl p-4 transition-all"
                        >
                            <div className="flex items-start justify-between gap-3 mb-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <LevelBadge level={issue.sample?.level ?? 'error'} />
                                    <span className="px-2 py-0.5 rounded-md bg-white/5 text-[10px] font-semibold text-neutral-300 uppercase">{issue.sample?.surface}</span>
                                    {issue.sample?.errorName && (
                                        <code className="text-[10px] text-neutral-400">{issue.sample.errorName}</code>
                                    )}
                                    {issue.sample?.statusCode && <StatusChip code={issue.sample.statusCode} />}
                                    {issue.sample?.provider && <code className="text-[10px] text-neutral-500">provider: {issue.sample.provider}</code>}
                                    {issue.sample?.model && <code className="text-[10px] text-neutral-500">model: {issue.sample.model}</code>}
                                </div>
                                <ChevronRight size={14} className="text-neutral-600 shrink-0 mt-0.5" />
                            </div>
                            <p className="text-xs text-neutral-300 line-clamp-2">{issue.sample?.message || '—'}</p>
                            <div className="flex items-center gap-4 mt-2 text-[10px] text-neutral-500">
                                <span><strong className="text-red-400 font-semibold tabular-nums">{issue.count}</strong> occurrences</span>
                                <span>{issue.affectedUsers} users</span>
                                {issue.firstSeen && <span>first: {new Date(issue.firstSeen).toLocaleString()}</span>}
                                {issue.lastSeen && <span>last: {new Date(issue.lastSeen).toLocaleString()}</span>}
                                <span className="font-mono">#{issue.fingerprint.slice(0, 8)}</span>
                            </div>
                        </button>
                    ))}
                </div>
            )}

            {/* ─── MODEL HEALTH ──────────────────────────────────── */}
            {data && activeView === 'models' && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {data.modelHealth.map((m) => (
                            <div key={m.model} className={`p-4 rounded-2xl border transition-all ${m.rate > 10 ? 'bg-red-500/[0.04] border-red-500/15' : m.rate > 0 ? 'bg-amber-500/[0.04] border-amber-500/10' : 'bg-white/[0.02] border-white/[0.06]'}`}>
                                <div className="flex items-center justify-between mb-2 gap-2">
                                    <span className="text-sm font-semibold text-white truncate">{m.model}</span>
                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${m.rate === 0 ? 'bg-emerald-500/15 text-emerald-300' : m.rate > 10 ? 'bg-red-500/15 text-red-300' : 'bg-amber-500/15 text-amber-300'}`}>
                                        {m.rate === 0 ? 'Healthy' : `${m.rate}% fail`}
                                    </span>
                                </div>
                                <div className="flex items-center gap-3 text-xs text-neutral-500 mb-2">
                                    <span>{m.total} req</span>
                                    <span>{m.failed} failed</span>
                                    {m.lastErrorStatus && <StatusChip code={m.lastErrorStatus} />}
                                </div>
                                {m.lastError && (
                                    <button
                                        onClick={() => m.lastErrorId && setSelectedErrorId(m.lastErrorId)}
                                        className="text-left w-full text-[11px] text-red-400/80 hover:text-red-300 line-clamp-2 mt-1"
                                    >
                                        {m.lastErrorName && <code className="text-neutral-500 mr-1">{m.lastErrorName}:</code>}
                                        {m.lastError}
                                    </button>
                                )}
                            </div>
                        ))}
                        {data.modelHealth.length === 0 && <p className="text-sm text-neutral-600 col-span-3 text-center py-8">No model data in this period</p>}
                    </div>
                </div>
            )}

            {/* ─── ERROR LOG ─────────────────────────────────────── */}
            {data && activeView === 'log' && (
                <div className="space-y-3">
                    {/* Filters */}
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-neutral-500">Filter:</span>
                        <select
                            value={filterSurface ?? ''}
                            onChange={(e) => setFilterSurface(e.target.value || null)}
                            className="px-2 py-1 text-xs rounded-lg bg-white/5 border border-white/10 text-white"
                        >
                            <option value="">All surfaces</option>
                            {data.errorsByAction.map((a) => (
                                <option key={a.action} value={a.action}>{a.action} ({a.count})</option>
                            ))}
                        </select>
                        <select
                            value={filterLevel ?? ''}
                            onChange={(e) => setFilterLevel(e.target.value || null)}
                            className="px-2 py-1 text-xs rounded-lg bg-white/5 border border-white/10 text-white"
                        >
                            <option value="">All levels</option>
                            {data.errorsByLevel.map((l) => (
                                <option key={l.level} value={l.level}>{l.level} ({l.count})</option>
                            ))}
                        </select>
                        {(filterSurface || filterLevel) && (
                            <button
                                onClick={() => { setFilterSurface(null); setFilterLevel(null); }}
                                className="px-2 py-1 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20"
                            >
                                Clear
                            </button>
                        )}
                        <span className="text-xs text-neutral-500 ml-auto">{filteredRecent.length} entries</span>
                    </div>

                    <Panel title="Full Error Log">
                        <div className="space-y-2 max-h-[600px] overflow-y-auto scrollbar-styled">
                            {filteredRecent.map((e) => (
                                <ErrorRow key={e.id} error={e} expanded onClick={() => setSelectedErrorId(e.id)} />
                            ))}
                            {filteredRecent.length === 0 && <p className="text-sm text-neutral-600 text-center py-8">No errors match your filter</p>}
                        </div>
                    </Panel>
                </div>
            )}

            {/* ─── SENTRY LINKS ──────────────────────────────────── */}
            {activeView === 'sentry' && (
                <div className="space-y-4">
                    <div className="bg-white/[0.02] p-6 rounded-2xl border border-white/[0.06] text-center">
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 border border-violet-500/20 flex items-center justify-center mx-auto mb-4">
                            <AlertTriangle className="w-7 h-7 text-violet-400" />
                        </div>
                        <h3 className="text-lg font-bold text-white mb-2">Sentry Error Tracking</h3>
                        <p className="text-sm text-neutral-400 max-w-md mx-auto mb-6">
                            Sentry captures client-side React crashes, server-side API failures, and edge middleware errors with full stack traces, breadcrumbs, and user context.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-lg mx-auto mb-6">
                            <a href="https://kinglykreationz.sentry.io/issues/?statsPeriod=24h" target="_blank" rel="noopener noreferrer"
                                className="p-4 rounded-xl bg-red-500/[0.06] border border-red-500/15 hover:bg-red-500/10 transition-all">
                                <XCircle className="w-5 h-5 text-red-400 mx-auto mb-2" />
                                <div className="text-sm font-semibold text-white">Issues</div>
                                <div className="text-[10px] text-neutral-500">Unresolved errors</div>
                            </a>
                            <a href="https://kinglykreationz.sentry.io/performance/?statsPeriod=24h" target="_blank" rel="noopener noreferrer"
                                className="p-4 rounded-xl bg-amber-500/[0.06] border border-amber-500/15 hover:bg-amber-500/10 transition-all">
                                <Activity className="w-5 h-5 text-amber-400 mx-auto mb-2" />
                                <div className="text-sm font-semibold text-white">Performance</div>
                                <div className="text-[10px] text-neutral-500">Response times</div>
                            </a>
                            <a href="https://kinglykreationz.sentry.io/alerts/rules/" target="_blank" rel="noopener noreferrer"
                                className="p-4 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/15 hover:bg-emerald-500/10 transition-all">
                                <Zap className="w-5 h-5 text-emerald-400 mx-auto mb-2" />
                                <div className="text-sm font-semibold text-white">Alerts</div>
                                <div className="text-[10px] text-neutral-500">Alert rules</div>
                            </a>
                        </div>
                        <a href="https://kinglykreationz.sentry.io/" target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-semibold hover:opacity-90 transition-all">
                            Open Sentry Dashboard <ExternalLink size={14} />
                        </a>
                    </div>
                </div>
            )}

            {/* ─── ALERT SETTINGS ───────────────────────────────── */}
            {activeView === 'alerts' && <AlertSettingsPanel />}

            {/* ─── DRILL-DOWN MODAL ──────────────────────────────── */}
            {selectedErrorId && (
                <ErrorDetailModal id={selectedErrorId} onClose={() => setSelectedErrorId(null)} onPick={(id) => setSelectedErrorId(id)} />
            )}
        </div>
    );
}

// ══════════════════════════════════════════════════════════════════
// SUBCOMPONENTS
// ══════════════════════════════════════════════════════════════════

function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className="bg-white/[0.02] p-5 rounded-2xl border border-white/[0.06]">
            <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-white">{title}</h3>
                {action}
            </div>
            {children}
        </div>
    );
}

function KpiCard({ label, value, color, icon }: { label: string; value: string; color: string; icon: React.ReactNode }) {
    const colors: Record<string, string> = {
        red: 'text-red-400 bg-red-500/10 border-red-500/15',
        amber: 'text-amber-400 bg-amber-500/10 border-amber-500/15',
        emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/15',
        blue: 'text-blue-400 bg-blue-500/10 border-blue-500/15',
    };
    return (
        <div className={`p-4 rounded-2xl border ${colors[color] || colors.blue}`}>
            <div className={`${colors[color]?.split(' ')[0]} mb-2`}>{icon}</div>
            <div className="text-2xl font-bold text-white tabular-nums">{value}</div>
            <div className="text-[10px] text-neutral-500 mt-1 uppercase tracking-wider">{label}</div>
        </div>
    );
}

function BreakdownCard({ title, rows }: { title: string; rows: Array<{ label: string; count: number; color: string }> }) {
    const colorMap: Record<string, string> = {
        red: 'text-red-400', amber: 'text-amber-400', emerald: 'text-emerald-400', blue: 'text-blue-400', neutral: 'text-neutral-400',
    };
    const total = rows.reduce((s, r) => s + r.count, 0);
    return (
        <div className="bg-white/[0.02] p-4 rounded-2xl border border-white/[0.06]">
            <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-semibold text-white uppercase tracking-wider">{title}</h4>
                <span className="text-[10px] text-neutral-500 tabular-nums">{total}</span>
            </div>
            {rows.length > 0 ? (
                <div className="space-y-1.5">
                    {rows.slice(0, 6).map((r) => (
                        <div key={r.label} className="flex items-center justify-between text-xs">
                            <span className="text-neutral-300 truncate">{r.label}</span>
                            <span className={`tabular-nums font-semibold ${colorMap[r.color] || colorMap.neutral}`}>{r.count}</span>
                        </div>
                    ))}
                </div>
            ) : <p className="text-[11px] text-neutral-600">—</p>}
        </div>
    );
}

function LevelBadge({ level }: { level: string }) {
    const map: Record<string, string> = {
        fatal: 'bg-red-600/20 text-red-300 border-red-500/30',
        error: 'bg-red-500/15 text-red-300 border-red-500/20',
        warning: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
        info: 'bg-blue-500/15 text-blue-300 border-blue-500/20',
        debug: 'bg-neutral-600/20 text-neutral-400 border-neutral-600/20',
    };
    return (
        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${map[level] || map.error}`}>
            {level}
        </span>
    );
}

function StatusChip({ code }: { code: number }) {
    const tone =
        code >= 500 ? 'bg-red-500/15 text-red-300 border-red-500/20'
        : code === 429 ? 'bg-amber-500/15 text-amber-300 border-amber-500/20'
        : code === 401 || code === 403 ? 'bg-violet-500/15 text-violet-300 border-violet-500/20'
        : code >= 400 ? 'bg-amber-500/15 text-amber-300 border-amber-500/20'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20';
    return <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${tone}`}>HTTP {code}</span>;
}

function ErrorRow({ error, expanded, onClick }: { error: ErrorEntry; expanded?: boolean; onClick?: () => void }) {
    return (
        <button
            onClick={onClick}
            className="w-full text-left bg-neutral-800/40 hover:bg-neutral-800/70 p-3 rounded-xl border border-white/[0.03] transition-all group"
        >
            <div className="flex items-center justify-between mb-1.5 gap-2">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <LevelBadge level={error.level} />
                    <span className="px-2 py-0.5 rounded-md bg-white/5 text-[10px] font-bold text-neutral-300 uppercase">{error.action}</span>
                    {error.errorName && <code className="text-[10px] text-neutral-500">{error.errorName}</code>}
                    {error.statusCode && <StatusChip code={error.statusCode} />}
                    {error.model && <span className="text-[10px] text-neutral-500 truncate">{error.model}</span>}
                    {error.provider && <span className="text-[10px] text-neutral-600">{error.provider}</span>}
                </div>
                <span className="text-[10px] text-neutral-600 flex items-center gap-1 shrink-0">
                    <Clock size={10} />
                    {new Date(error.time).toLocaleString()}
                </span>
            </div>
            <p className={`text-xs text-neutral-400 ${expanded ? '' : 'line-clamp-2'}`}>{error.error || 'Unknown error'}</p>
            <div className="flex items-center gap-2 mt-1.5 text-[10px] text-neutral-600 opacity-0 group-hover:opacity-100 transition-opacity">
                <Hash size={10} />
                <span className="font-mono">#{error.fingerprint.slice(0, 8)}</span>
                <ChevronRight size={10} className="ml-auto" />
            </div>
        </button>
    );
}

// ══════════════════════════════════════════════════════════════════
// DRILL-DOWN MODAL
// ══════════════════════════════════════════════════════════════════

function ErrorDetailModal({ id, onClose, onPick }: { id: string; onClose: () => void; onPick: (id: string) => void }) {
    const [detail, setDetail] = useState<ErrorDetail | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        setDetail(null);
        fetch(`/api/admin/errors/${id}`)
            .then((r) => r.json())
            .then((d) => { if (!d.error) setDetail(d); })
            .finally(() => setLoading(false));
    }, [id]);

    const copy = (s: string) => navigator.clipboard.writeText(s).catch(() => {});

    return (
        <div className="fixed inset-0 z-[100] flex items-start justify-center p-4 sm:p-8 overflow-y-auto">
            <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
            <div className="relative w-full max-w-3xl bg-[#0c0c12] border border-white/10 rounded-2xl shadow-2xl my-8">
                <div className="sticky top-0 bg-[#0c0c12]/95 backdrop-blur-xl border-b border-white/10 px-5 py-4 flex items-center justify-between z-10 rounded-t-2xl">
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        <h3 className="text-sm font-bold text-white truncate">Error detail</h3>
                    </div>
                    <button onClick={onClose} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white">
                        <X size={16} />
                    </button>
                </div>

                {loading && (
                    <div className="p-12 flex items-center justify-center">
                        <Loader2 className="animate-spin text-white/40" size={20} />
                    </div>
                )}

                {detail && !loading && (
                    <div className="p-5 space-y-5 text-xs">
                        {/* Meta strip */}
                        <div className="flex items-center gap-2 flex-wrap">
                            <LevelBadge level={detail.event.level} />
                            <span className="px-2 py-0.5 rounded-md bg-white/5 text-[10px] font-bold text-neutral-300 uppercase">{detail.event.surface}</span>
                            {detail.event.errorName && <code className="text-[10px] text-neutral-400">{detail.event.errorName}</code>}
                            {detail.event.statusCode && <StatusChip code={detail.event.statusCode} />}
                            <span className="text-[10px] text-neutral-500 ml-auto">{new Date(detail.event.createdAt).toLocaleString()}</span>
                        </div>

                        {/* Message */}
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Message</h4>
                                <button onClick={() => copy(detail.event.message)} className="text-[10px] text-neutral-500 hover:text-white flex items-center gap-1">
                                    <Copy size={10} /> copy
                                </button>
                            </div>
                            <pre className="whitespace-pre-wrap break-words bg-black/40 border border-white/5 rounded-lg p-3 text-neutral-300 text-[11px] leading-relaxed">
                                {detail.event.message || '—'}
                            </pre>
                        </div>

                        {/* Fingerprint stats */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                            <MiniStat label="Occurrences" value={detail.fingerprintStats.totalOccurrences.toString()} tone="red" />
                            <MiniStat label="Unique users" value={detail.fingerprintStats.uniqueUsers.toString()} tone="neutral" />
                            <MiniStat label="First seen" value={detail.fingerprintStats.firstSeen ? new Date(detail.fingerprintStats.firstSeen).toLocaleString() : '—'} tone="neutral" small />
                            <MiniStat label="Last seen" value={detail.fingerprintStats.lastSeen ? new Date(detail.fingerprintStats.lastSeen).toLocaleString() : '—'} tone="neutral" small />
                        </div>

                        {/* Context grid */}
                        <div className="grid grid-cols-2 gap-2">
                            <MetaKV label="Provider" value={detail.event.provider || '—'} />
                            <MetaKV label="Model" value={detail.event.model || '—'} />
                            <MetaKV label="Event type" value={detail.event.eventType || '—'} />
                            <MetaKV label="Endpoint" value={detail.event.endpoint || '—'} mono />
                            <MetaKV label="Environment" value={detail.event.environment || '—'} />
                            <MetaKV label="Release" value={detail.event.release || '—'} mono />
                            <MetaKV label="Fingerprint" value={detail.event.fingerprint} mono copyable onCopy={() => copy(detail.event.fingerprint)} />
                            <MetaKV label="Event ID" value={detail.event.id} mono copyable onCopy={() => copy(detail.event.id)} />
                        </div>

                        {/* User */}
                        {detail.user && (
                            <Panel title="Affected user">
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                    <MetaKV label="Email" value={detail.user.email} />
                                    <MetaKV label="Display name" value={detail.user.displayName || '—'} />
                                    <MetaKV label="Plan" value={detail.user.subscriptionStatus} />
                                    <MetaKV label="Credits" value={String(detail.user.credits)} />
                                    <MetaKV label="User ID" value={detail.user.id} mono />
                                </div>
                            </Panel>
                        )}
                        {!detail.user && detail.event.userId && (
                            <p className="text-[11px] text-neutral-500">User ID recorded but user record not found: <code className="text-neutral-300">{detail.event.userId}</code></p>
                        )}

                        {/* Tags + extras */}
                        {detail.event.tags && Object.keys(detail.event.tags).length > 0 && (
                            <div>
                                <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">Tags</h4>
                                <div className="flex flex-wrap gap-1.5">
                                    {Object.entries(detail.event.tags).map(([k, v]) => (
                                        <span key={k} className="px-2 py-0.5 rounded-md bg-white/5 border border-white/5 text-[10px] font-mono text-neutral-300">
                                            <span className="text-neutral-500">{k}:</span> {String(v)}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {detail.event.extras && Object.keys(detail.event.extras).length > 0 && (
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Extras</h4>
                                    <button onClick={() => copy(JSON.stringify(detail.event.extras, null, 2))} className="text-[10px] text-neutral-500 hover:text-white flex items-center gap-1">
                                        <Copy size={10} /> copy JSON
                                    </button>
                                </div>
                                <pre className="whitespace-pre-wrap break-words bg-black/40 border border-white/5 rounded-lg p-3 text-neutral-300 text-[10px] font-mono max-h-60 overflow-auto leading-relaxed">
                                    {JSON.stringify(detail.event.extras, null, 2)}
                                </pre>
                            </div>
                        )}

                        {/* Stack */}
                        {detail.event.stack && (
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold flex items-center gap-1">
                                        <Code2 size={10} /> Stack trace
                                    </h4>
                                    <button onClick={() => copy(detail.event.stack || '')} className="text-[10px] text-neutral-500 hover:text-white flex items-center gap-1">
                                        <Copy size={10} /> copy
                                    </button>
                                </div>
                                <pre className="whitespace-pre-wrap break-words bg-black/60 border border-white/5 rounded-lg p-3 text-red-300/70 text-[10px] font-mono max-h-80 overflow-auto leading-relaxed">
                                    {detail.event.stack}
                                </pre>
                            </div>
                        )}

                        {/* Sibling occurrences */}
                        {detail.siblings.length > 0 && (
                            <div>
                                <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">
                                    Other recent occurrences of this fingerprint ({detail.siblings.length})
                                </h4>
                                <div className="space-y-1.5 max-h-40 overflow-auto">
                                    {detail.siblings.map((s) => (
                                        <button
                                            key={s.id}
                                            onClick={() => onPick(s.id)}
                                            className="w-full text-left flex items-center justify-between gap-3 px-2 py-1.5 rounded-lg hover:bg-white/5 text-[11px]"
                                        >
                                            <div className="flex items-center gap-2">
                                                <LevelBadge level={s.level} />
                                                {s.statusCode && <StatusChip code={s.statusCode} />}
                                                {s.model && <span className="text-neutral-500 text-[10px]">{s.model}</span>}
                                            </div>
                                            <span className="text-neutral-600 text-[10px]">{new Date(s.createdAt).toLocaleString()}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

function MiniStat({ label, value, tone, small }: { label: string; value: string; tone: 'red' | 'neutral'; small?: boolean }) {
    return (
        <div className={`p-2.5 rounded-xl border ${tone === 'red' ? 'bg-red-500/[0.06] border-red-500/15' : 'bg-white/[0.02] border-white/[0.06]'}`}>
            <p className="text-[10px] text-neutral-500 uppercase tracking-wider">{label}</p>
            <p className={`font-semibold text-white ${small ? 'text-[11px]' : 'text-base'} tabular-nums mt-0.5`}>{value}</p>
        </div>
    );
}

function MetaKV({ label, value, mono, copyable, onCopy }: { label: string; value: string; mono?: boolean; copyable?: boolean; onCopy?: () => void }) {
    return (
        <div className="bg-white/[0.02] border border-white/5 rounded-lg p-2.5">
            <div className="flex items-center justify-between">
                <p className="text-[10px] text-neutral-500 uppercase tracking-wider">{label}</p>
                {copyable && (
                    <button onClick={onCopy} className="text-neutral-500 hover:text-white">
                        <Copy size={10} />
                    </button>
                )}
            </div>
            <p className={`text-neutral-200 mt-0.5 break-all ${mono ? 'font-mono text-[11px]' : 'text-xs'}`}>{value}</p>
        </div>
    );
}

// ══════════════════════════════════════════════════════════════════
// ALERT SETTINGS PANEL
// ══════════════════════════════════════════════════════════════════

function AlertSettingsPanel() {
    const [config, setConfig] = useState({ alertEmail: '', openrouterThreshold: 50, errorSpikeThreshold: 20, enabled: true });
    const [status, setStatus] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    useEffect(() => {
        fetch('/api/admin/alerts').then(r => r.json()).then(d => {
            if (d.config) setConfig(d.config);
            if (d.status) setStatus(d.status);
        }).finally(() => setLoading(false));
    }, []);

    const save = async () => {
        setSaving(true); setSaved(false);
        await fetch('/api/admin/alerts', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config),
        });
        setSaving(false); setSaved(true);
        setTimeout(() => setSaved(false), 3000);
    };

    if (loading) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-white/30" size={20} /></div>;

    return (
        <div className="space-y-6">
            {/* Provider Status Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* OpenRouter */}
                <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
                    <div className="flex items-center gap-2 mb-3">
                        <div className="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-500/20 flex items-center justify-center">
                            <Code2 className="w-4 h-4 text-violet-400" />
                        </div>
                        <div>
                            <div className="text-sm font-semibold text-white">OpenRouter</div>
                            <div className="text-[10px] text-neutral-500">AI model gateway</div>
                        </div>
                    </div>
                    {status?.openrouter ? (
                        <div className="grid grid-cols-2 gap-3">
                            <div className="bg-neutral-800/40 p-3 rounded-xl">
                                <div className="text-lg font-bold text-amber-400 tabular-nums">${status.openrouter.usage?.toFixed(2)}</div>
                                <div className="text-[9px] text-neutral-500 uppercase">Total usage</div>
                            </div>
                            <div className="bg-neutral-800/40 p-3 rounded-xl">
                                <div className="text-lg font-bold text-white tabular-nums">${status.openrouter.usageDaily?.toFixed(2)}</div>
                                <div className="text-[9px] text-neutral-500 uppercase">Today</div>
                            </div>
                            <div className="bg-neutral-800/40 p-3 rounded-xl">
                                <div className="text-lg font-bold text-white tabular-nums">${status.openrouter.usageMonthly?.toFixed(2)}</div>
                                <div className="text-[9px] text-neutral-500 uppercase">This month</div>
                            </div>
                            <div className="bg-neutral-800/40 p-3 rounded-xl">
                                <div className={`text-lg font-bold tabular-nums ${status.openrouter.remaining !== null && status.openrouter.remaining < 10 ? 'text-red-400' : 'text-emerald-400'}`}>
                                    {status.openrouter.limit ? `$${status.openrouter.remaining?.toFixed(2)}` : 'No limit'}
                                </div>
                                <div className="text-[9px] text-neutral-500 uppercase">Remaining</div>
                            </div>
                        </div>
                    ) : <p className="text-xs text-neutral-600">Not configured</p>}
                </div>

                {/* Error Rate */}
                <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
                    <div className="flex items-center gap-2 mb-3">
                        <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/20 flex items-center justify-center">
                            <AlertTriangle className="w-4 h-4 text-red-400" />
                        </div>
                        <div>
                            <div className="text-sm font-semibold text-white">Error Monitoring</div>
                            <div className="text-[10px] text-neutral-500">Spike detection</div>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-neutral-800/40 p-3 rounded-xl">
                            <div className={`text-lg font-bold tabular-nums ${status?.errors30m > 10 ? 'text-red-400' : 'text-emerald-400'}`}>{status?.errors30m ?? 0}</div>
                            <div className="text-[9px] text-neutral-500 uppercase">Last 30 min</div>
                        </div>
                        <div className="bg-neutral-800/40 p-3 rounded-xl">
                            <div className="text-lg font-bold text-white tabular-nums">{status?.errors24h ?? 0}</div>
                            <div className="text-[9px] text-neutral-500 uppercase">Last 24h</div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Settings */}
            <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-4">
                <h3 className="text-sm font-semibold text-white">Alert Configuration</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">Alert Email</label>
                        <input value={config.alertEmail} onChange={e => setConfig(p => ({ ...p, alertEmail: e.target.value }))}
                            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500/50" />
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">OpenRouter Threshold ($)</label>
                        <input type="number" value={config.openrouterThreshold} onChange={e => setConfig(p => ({ ...p, openrouterThreshold: Number(e.target.value) }))}
                            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500/50" />
                        <p className="text-[10px] text-neutral-600 mt-1">Alert when total usage exceeds this amount</p>
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">Error Spike Threshold</label>
                        <input type="number" value={config.errorSpikeThreshold} onChange={e => setConfig(p => ({ ...p, errorSpikeThreshold: Number(e.target.value) }))}
                            className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500/50" />
                        <p className="text-[10px] text-neutral-600 mt-1">Alert when errors in 30 min exceed this count</p>
                    </div>
                    <div className="flex items-center gap-3 pt-5">
                        <label className="flex items-center gap-3 cursor-pointer">
                            <div className={`w-10 h-5 rounded-full transition-colors relative ${config.enabled ? 'bg-violet-500' : 'bg-white/10'}`}
                                onClick={() => setConfig(p => ({ ...p, enabled: !p.enabled }))}>
                                <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${config.enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                            </div>
                            <span className="text-sm text-white/60">Alerts {config.enabled ? 'enabled' : 'disabled'}</span>
                        </label>
                    </div>
                </div>

                <div className="flex items-center gap-3 pt-2">
                    <button onClick={save} disabled={saving}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-semibold disabled:opacity-50 hover:opacity-90 transition-all">
                        {saving ? <Loader2 className="animate-spin" size={14} /> : <CheckCircle size={14} />}
                        {saved ? 'Saved!' : 'Save Settings'}
                    </button>
                    <p className="text-[10px] text-neutral-600">Alerts check every 30 minutes via cron</p>
                </div>
            </div>
        </div>
    );
}
