'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
    Shield, RefreshCw, Loader2, ChevronDown, Clock, User, Cpu, Settings,
    CreditCard, Wand2, UserPlus, Search, Filter, List, LayoutGrid, X,
    DollarSign, Image as ImageIcon, AlertTriangle, ExternalLink,
} from 'lucide-react';

interface AuditEntry {
    id: string;
    adminId: string;
    adminEmail: string;
    action: string;
    entityType: string;
    entityId?: string;
    oldValue?: any;
    newValue?: any;
    metadata?: any;
    createdAt: string;
}

interface ActionCount {
    type: string;
    count: number;
}

// ── Action config ───────────────────────────────────────────
const ACTION_CONFIG: Record<string, { icon: any; label: string; color: string; bg: string; border: string }> = {
    'user.signup': { icon: UserPlus, label: 'User Signed Up', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
    'user.credits.update': { icon: CreditCard, label: 'Credits Changed', color: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/20' },
    'user.role.update': { icon: Shield, label: 'Role Changed', color: 'text-violet-400', bg: 'bg-violet-500/10', border: 'border-violet-500/20' },
    'user.plan.update': { icon: User, label: 'Plan Changed', color: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
    'config.update': { icon: Settings, label: 'Config Updated', color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20' },
    'model.delete': { icon: Cpu, label: 'Model Deleted', color: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/20' },
    'generation.created': { icon: Wand2, label: 'Generation', color: 'text-pink-400', bg: 'bg-pink-500/10', border: 'border-pink-500/20' },
    'payment.subscription': { icon: DollarSign, label: 'New Subscription', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
    'payment.renewal': { icon: DollarSign, label: 'Payment Renewal', color: 'text-green-400', bg: 'bg-green-500/10', border: 'border-green-500/20' },
    'payment.credit_pack': { icon: CreditCard, label: 'Credit Pack Purchase', color: 'text-yellow-400', bg: 'bg-yellow-500/10', border: 'border-yellow-500/20' },
};

const ENTITY_CONFIG: Record<string, { icon: any; color: string; bg: string; border: string }> = {
    user: { icon: User, color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
    config: { icon: Settings, color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20' },
    model: { icon: Cpu, color: 'text-violet-400', bg: 'bg-violet-500/10', border: 'border-violet-500/20' },
    generation: { icon: ImageIcon, color: 'text-pink-400', bg: 'bg-pink-500/10', border: 'border-pink-500/20' },
    payment: { icon: DollarSign, color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
};

function getActionConfig(action: string) {
    return ACTION_CONFIG[action] || { icon: AlertTriangle, label: action, color: 'text-neutral-400', bg: 'bg-neutral-500/10', border: 'border-neutral-500/20' };
}

function getEntityConfig(entityType: string) {
    return ENTITY_CONFIG[entityType] || { icon: AlertTriangle, color: 'text-neutral-400', bg: 'bg-neutral-500/10', border: 'border-neutral-500/20' };
}

function formatTime(iso: string) {
    const d = new Date(iso);
    const now = new Date();
    const diff = (now.getTime() - d.getTime()) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function renderValue(val: any): React.ReactNode {
    if (val === null || val === undefined) return <span className="text-neutral-700">—</span>;
    if (typeof val === 'object') {
        return (
            <div className="space-y-0.5">
                {Object.entries(val).map(([k, v]) => (
                    <div key={k} className="flex items-center gap-2">
                        <span className="text-neutral-600 min-w-[70px]">{k}:</span>
                        <span className="text-neutral-300 font-mono">{String(v)}</span>
                    </div>
                ))}
            </div>
        );
    }
    return <span className="text-neutral-300 font-mono">{String(val)}</span>;
}

// ── Main Component ──────────────────────────────────────────

export default function AuditLogViewer() {
    const [logs, setLogs] = useState<AuditEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [cursor, setCursor] = useState<string | null>(null);
    const [hasMore, setHasMore] = useState(false);
    const [totalCount, setTotalCount] = useState(0);
    const [actionCounts, setActionCounts] = useState<ActionCount[]>([]);
    const [filterEntity, setFilterEntity] = useState<string>('');
    const [searchTerm, setSearchTerm] = useState('');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<'timeline' | 'table'>('timeline');
    const [error, setError] = useState<string | null>(null);

    const fetchLogs = async (reset: boolean) => {
        if (reset) setLoading(true); else setLoadingMore(true);
        setError(null);
        try {
            const params = new URLSearchParams({ limit: '50' });
            if (!reset && cursor) params.set('cursor', cursor);
            if (filterEntity) params.set('entityType', filterEntity);
            if (searchTerm.trim()) params.set('search', searchTerm.trim());

            const res = await fetch(`/api/admin/audit-log?${params}`);
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error || `HTTP ${res.status}`);
            }
            const data = await res.json();

            if (reset) {
                setLogs(data.logs || []);
            } else {
                setLogs(prev => [...prev, ...(data.logs || [])]);
            }
            setCursor(data.nextCursor || null);
            setHasMore(data.hasMore || false);
            setTotalCount(data.totalCount || 0);
            if (data.actionCounts) setActionCounts(data.actionCounts);
        } catch (err: any) {
            setError(err.message || 'Failed to load');
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    };

    useEffect(() => { fetchLogs(true); }, [filterEntity]);

    const handleSearch = () => { setCursor(null); fetchLogs(true); };

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-gradient-to-br from-amber-500/15 to-orange-500/15 border border-amber-500/15">
                        <Shield className="w-5 h-5 text-amber-400" />
                    </div>
                    <div>
                        <h2 className="text-lg font-bold text-white">Activity Log</h2>
                        <p className="text-[11px] text-neutral-500">{totalCount.toLocaleString()} events tracked</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {/* View Toggle */}
                    <div className="flex rounded-lg border border-white/[0.06] overflow-hidden">
                        <button onClick={() => setViewMode('timeline')} className={`p-2 transition-colors ${viewMode === 'timeline' ? 'bg-white/[0.08] text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>
                            <List className="w-4 h-4" />
                        </button>
                        <button onClick={() => setViewMode('table')} className={`p-2 transition-colors ${viewMode === 'table' ? 'bg-white/[0.08] text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>
                            <LayoutGrid className="w-4 h-4" />
                        </button>
                    </div>
                    <button onClick={() => { setCursor(null); fetchLogs(true); }} disabled={loading} className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] transition-colors">
                        <RefreshCw className={`w-4 h-4 text-neutral-400 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="flex items-center gap-2 flex-wrap">
                {/* Search */}
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-600" />
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSearch()}
                        placeholder="Search emails, actions..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-sm text-neutral-300 focus:outline-none focus:border-violet-500/40 placeholder:text-neutral-600"
                    />
                    {searchTerm && (
                        <button onClick={() => { setSearchTerm(''); setCursor(null); fetchLogs(true); }} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-white/[0.06] rounded">
                            <X className="w-3 h-3 text-neutral-500" />
                        </button>
                    )}
                </div>

                {/* Entity Filter Pills */}
                <button onClick={() => { setFilterEntity(''); setCursor(null); }} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${!filterEntity ? 'bg-white/[0.1] text-white border border-white/[0.12]' : 'bg-white/[0.03] text-neutral-500 border border-white/[0.04] hover:text-neutral-300'}`}>
                    All
                    {!filterEntity && <span className="ml-1.5 text-neutral-500">{totalCount}</span>}
                </button>
                {actionCounts.map(ac => {
                    const cfg = getEntityConfig(ac.type);
                    return (
                        <button
                            key={ac.type}
                            onClick={() => { setFilterEntity(filterEntity === ac.type ? '' : ac.type); setCursor(null); }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${filterEntity === ac.type ? `${cfg.bg} ${cfg.color} border ${cfg.border}` : 'bg-white/[0.03] text-neutral-500 border border-white/[0.04] hover:text-neutral-300'}`}
                        >
                            {ac.type}
                            <span className="text-[10px] opacity-60">{ac.count}</span>
                        </button>
                    );
                })}
            </div>

            {/* Error */}
            {error && (
                <div className="p-4 rounded-2xl bg-red-500/8 border border-red-500/15 text-sm text-red-400 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    {error}
                </div>
            )}

            {/* Loading */}
            {loading && logs.length === 0 ? (
                <div className="flex items-center justify-center py-16">
                    <div className="flex flex-col items-center gap-3">
                        <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
                        <span className="text-sm text-neutral-500">Loading activity log...</span>
                    </div>
                </div>
            ) : logs.length === 0 && !error ? (
                <div className="text-center py-16">
                    <div className="w-16 h-16 rounded-3xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mx-auto mb-4">
                        <Shield className="w-8 h-8 text-neutral-700" />
                    </div>
                    <p className="text-neutral-500 text-sm mb-1">No activity logged yet</p>
                    <p className="text-neutral-600 text-xs">Events will appear as users and admins interact with the platform</p>
                </div>
            ) : viewMode === 'table' ? (
                /* ═══ TABLE VIEW ═══ */
                <div className="rounded-2xl border border-white/[0.06] overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="bg-white/[0.02] border-b border-white/[0.04]">
                                    <th className="text-left py-3 px-4 text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Event</th>
                                    <th className="text-left py-3 px-4 text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">User</th>
                                    <th className="text-left py-3 px-4 text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Details</th>
                                    <th className="text-left py-3 px-4 text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Changes</th>
                                    <th className="text-right py-3 px-4 text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.map((log, i) => {
                                    const cfg = getActionConfig(log.action);
                                    const Icon = cfg.icon;
                                    const tableImageUrl = log.action === 'generation.created' ? log.metadata?.imageUrl : null;
                                    const tablePrompt = log.action === 'generation.created' ? log.metadata?.prompt : null;
                                    return (
                                        <motion.tr
                                            key={log.id}
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ delay: Math.min(i * 0.015, 0.15) }}
                                            className="border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors"
                                        >
                                            <td className="py-3 px-4">
                                                <div className="flex items-center gap-2">
                                                    {tableImageUrl ? (
                                                        <div className="relative w-8 h-8 rounded-md overflow-hidden flex-shrink-0 border border-white/[0.08]">
                                                            <img src={tableImageUrl} alt="" className="w-full h-full object-cover" />
                                                        </div>
                                                    ) : (
                                                        <div className={`p-1 rounded-md ${cfg.bg} border ${cfg.border}`}>
                                                            <Icon className={`w-3 h-3 ${cfg.color}`} />
                                                        </div>
                                                    )}
                                                    <span className="text-white text-xs font-medium">{cfg.label}</span>
                                                </div>
                                            </td>
                                            <td className="py-3 px-4">
                                                <span className="text-neutral-400 text-xs font-mono">{log.adminEmail === 'system' ? log.metadata?.userEmail || 'system' : log.adminEmail}</span>
                                            </td>
                                            <td className="py-3 px-4">
                                                <div className="text-[11px] text-neutral-500 max-w-[200px] truncate">
                                                    {tablePrompt ? <span className="text-neutral-400">{tablePrompt}</span> : log.entityId ? <span className="font-mono">{log.entityId.slice(0, 12)}...</span> : log.metadata?.userEmail && <span>{log.metadata.userEmail}</span>}
                                                </div>
                                            </td>
                                            <td className="py-3 px-4">
                                                {log.oldValue && <span className="text-red-400/60 text-[10px] font-mono mr-2 line-through">{JSON.stringify(log.oldValue).slice(0, 30)}</span>}
                                                {log.newValue && <span className="text-emerald-400/60 text-[10px] font-mono">{JSON.stringify(log.newValue).slice(0, 40)}</span>}
                                            </td>
                                            <td className="py-3 px-4 text-right">
                                                <span className="text-[10px] text-neutral-600 whitespace-nowrap">{formatTime(log.createdAt)}</span>
                                            </td>
                                        </motion.tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                /* ═══ TIMELINE VIEW ═══ */
                <div className="relative">
                    {logs.length > 0 && (
                        <div className="absolute left-[19px] top-4 bottom-4 w-px bg-gradient-to-b from-violet-500/20 via-white/[0.04] to-transparent" />
                    )}
                    <div className="space-y-2">
                        {logs.map((log, i) => {
                            const cfg = getActionConfig(log.action);
                            const Icon = cfg.icon;
                            const isExpanded = expandedId === log.id;
                            const isSystem = log.adminEmail === 'system';
                            const displayEmail = isSystem ? (log.metadata?.userEmail || log.newValue?.email || 'system') : log.adminEmail;
                            const generationImageUrl = log.action === 'generation.created' ? log.metadata?.imageUrl : null;
                            const generationPrompt = log.action === 'generation.created' ? log.metadata?.prompt : null;

                            return (
                                <motion.div
                                    key={log.id}
                                    initial={{ opacity: 0, x: -8 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ duration: 0.25, delay: Math.min(i * 0.015, 0.15) }}
                                    className="relative pl-12"
                                >
                                    {/* Timeline dot */}
                                    <div className={`absolute left-[11px] top-[18px] w-[16px] h-[16px] rounded-full ${cfg.bg} border-2 ${cfg.border} z-10 flex items-center justify-center`}>
                                        <div className={`w-1.5 h-1.5 rounded-full ${cfg.color.replace('text-', 'bg-')}`} />
                                    </div>

                                    <div className={`rounded-xl border overflow-hidden transition-all ${isExpanded ? 'border-white/[0.1] bg-white/[0.03]' : 'border-white/[0.04] bg-white/[0.015] hover:border-white/[0.08]'}`}>
                                        <button
                                            onClick={() => setExpandedId(isExpanded ? null : log.id)}
                                            className="w-full px-4 py-3 flex items-center gap-3 text-left"
                                        >
                                            {/* Thumbnail for generation events */}
                                            {generationImageUrl ? (
                                                <div className="relative w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 border border-white/[0.08]">
                                                    <img src={generationImageUrl} alt="" className="w-full h-full object-cover" />
                                                </div>
                                            ) : (
                                                <div className={`p-1.5 rounded-lg ${cfg.bg} border ${cfg.border} flex-shrink-0`}>
                                                    <Icon className={`w-3.5 h-3.5 ${cfg.color}`} />
                                                </div>
                                            )}
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-[13px] font-medium text-white">{cfg.label}</span>
                                                    {isSystem && <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/15">user</span>}
                                                    {!isSystem && <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/15">admin</span>}
                                                </div>
                                                <span className="text-[11px] text-neutral-500 truncate block">{generationPrompt ? generationPrompt : displayEmail}</span>
                                            </div>
                                            <div className="flex items-center gap-2 flex-shrink-0">
                                                <span className="text-[10px] text-neutral-600 flex items-center gap-1">
                                                    <Clock className="w-3 h-3" />
                                                    {formatTime(log.createdAt)}
                                                </span>
                                                <ChevronDown className={`w-3.5 h-3.5 text-neutral-600 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                            </div>
                                        </button>

                                        {isExpanded && (
                                            <div className="px-4 pb-4 border-t border-white/[0.04]">
                                                <div className="pt-3 space-y-3">
                                                    {/* Generated Image Preview */}
                                                    {generationImageUrl && (
                                                        <div className="space-y-2">
                                                            <div className="relative rounded-xl overflow-hidden border border-white/[0.08] bg-black/20">
                                                                <img
                                                                    src={generationImageUrl}
                                                                    alt={generationPrompt || 'Generated image'}
                                                                    className="w-full max-h-[300px] object-contain"
                                                                />
                                                                <a
                                                                    href={generationImageUrl}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 border border-white/[0.1] hover:bg-black/80 transition-colors"
                                                                >
                                                                    <ExternalLink className="w-3.5 h-3.5 text-white/70" />
                                                                </a>
                                                            </div>
                                                            {generationPrompt && (
                                                                <div className="p-3 rounded-lg bg-pink-500/5 border border-pink-500/10">
                                                                    <span className="text-[9px] font-bold uppercase text-pink-400/60 tracking-wider">Prompt</span>
                                                                    <p className="mt-1 text-xs text-neutral-300 leading-relaxed">{generationPrompt}</p>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Detail Grid */}
                                                    <div className="grid grid-cols-[90px_1fr] gap-y-2 text-xs">
                                                        <span className="text-neutral-600">Action</span>
                                                        <span className="text-neutral-300 font-mono">{log.action}</span>

                                                        <span className="text-neutral-600">Type</span>
                                                        <span className="text-neutral-300 capitalize">{log.entityType}</span>

                                                        {log.entityId && (
                                                            <>
                                                                <span className="text-neutral-600">Entity ID</span>
                                                                <span className="text-neutral-400 font-mono text-[11px] break-all">{log.entityId}</span>
                                                            </>
                                                        )}

                                                        <span className="text-neutral-600">Actor</span>
                                                        <span className="text-neutral-300">{log.adminEmail}</span>

                                                        {generationImageUrl && displayEmail && (
                                                            <>
                                                                <span className="text-neutral-600">User</span>
                                                                <span className="text-neutral-300">{displayEmail}</span>
                                                            </>
                                                        )}

                                                        <span className="text-neutral-600">Timestamp</span>
                                                        <span className="text-neutral-400 font-mono text-[11px]">{new Date(log.createdAt).toLocaleString()}</span>
                                                    </div>

                                                    {/* Old → New Values */}
                                                    {(log.oldValue || log.newValue) && (
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                            {log.oldValue && (
                                                                <div className="p-3 rounded-lg bg-red-500/5 border border-red-500/10">
                                                                    <span className="text-[9px] font-bold uppercase text-red-400/60 tracking-wider">Before</span>
                                                                    <div className="mt-1 text-xs">{renderValue(log.oldValue)}</div>
                                                                </div>
                                                            )}
                                                            {log.newValue && (
                                                                <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/10">
                                                                    <span className="text-[9px] font-bold uppercase text-emerald-400/60 tracking-wider">After</span>
                                                                    <div className="mt-1 text-xs">{renderValue(log.newValue)}</div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Metadata (hide imageUrl/prompt since they're shown above) */}
                                                    {log.metadata && Object.keys(log.metadata).length > 0 && (() => {
                                                        const filtered = Object.fromEntries(
                                                            Object.entries(log.metadata).filter(([k]) => k !== 'imageUrl' && k !== 'prompt')
                                                        );
                                                        return Object.keys(filtered).length > 0 ? (
                                                            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                                                                <span className="text-[9px] font-bold uppercase text-neutral-500 tracking-wider">Metadata</span>
                                                                <div className="mt-1 text-xs">{renderValue(filtered)}</div>
                                                            </div>
                                                        ) : null;
                                                    })()}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Load More */}
            {hasMore && (
                <div className="flex justify-center pt-2">
                    <button
                        onClick={() => fetchLogs(false)}
                        disabled={loadingMore}
                        className="px-5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] text-sm text-neutral-400 transition-colors disabled:opacity-50 flex items-center gap-2"
                    >
                        {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Load More'}
                    </button>
                </div>
            )}
        </div>
    );
}
