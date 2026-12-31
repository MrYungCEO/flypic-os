'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
    ChevronLeft, ChevronRight, Search, Loader2, Eye, EyeOff,
    Image as ImageIcon, Video, Globe, Lock, X, Filter, Heart,
    Download, Trash2, Copy, User, Coins, Clock, Play, Share2, Cpu,
} from 'lucide-react';
import { useRouter } from 'next/navigation';

interface Generation {
    id: string;
    prompt: string;
    imageUrl: string;
    type: string;
    isPublic: boolean;
    model: string | null;
    quality: string | null;
    creditsUsed: number | null;
    createdAt: string;
    likeCount: number;
    aspectRatio: string | null;
    user: {
        id: string;
        email: string;
        displayName: string | null;
        avatarUrl: string | null;
        subscriptionStatus: string;
    };
}

export default function AdminGenerationsPage() {
    const router = useRouter();
    const [generations, setGenerations] = useState<Generation[]>([]);
    const [loading, setLoading] = useState(true);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [focusedGen, setFocusedGen] = useState<Generation | null>(null);

    // Filters
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [visibility, setVisibility] = useState('all');
    const [mediaType, setMediaType] = useState('all');

    useEffect(() => {
        const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 300);
        return () => clearTimeout(t);
    }, [searchInput]);

    const fetchGenerations = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ page: String(page), limit: '60', visibility, mediaType });
            if (search) params.set('search', search);
            const res = await fetch(`/api/admin/generations?${params}`);
            if (!res.ok) throw new Error('Failed');
            const data = await res.json();
            setGenerations(data.generations);
            setTotal(data.total);
            setTotalPages(data.totalPages);
        } catch { console.error('Failed to load generations'); }
        finally { setLoading(false); }
    }, [page, search, visibility, mediaType]);

    useEffect(() => { fetchGenerations(); }, [fetchGenerations]);

    const toggleVisibility = async (gen: Generation, e?: React.MouseEvent) => {
        e?.stopPropagation();
        setTogglingId(gen.id);
        try {
            const res = await fetch('/api/admin/generations', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ generationId: gen.id, isPublic: !gen.isPublic }),
            });
            if (res.ok) {
                setGenerations(prev => prev.map(g => g.id === gen.id ? { ...g, isPublic: !g.isPublic } : g));
                if (focusedGen?.id === gen.id) setFocusedGen({ ...gen, isPublic: !gen.isPublic });
            }
        } catch { }
        finally { setTogglingId(null); }
    };

    const deleteGeneration = async (gen: Generation) => {
        if (!confirm(`Delete this generation? This cannot be undone.`)) return;
        setDeletingId(gen.id);
        try {
            const res = await fetch(`/api/generations/${gen.id}`, { method: 'DELETE' });
            if (res.ok) {
                setGenerations(prev => prev.filter(g => g.id !== gen.id));
                setFocusedGen(null);
                setTotal(t => t - 1);
            }
        } catch { }
        finally { setDeletingId(null); }
    };

    const copyPrompt = (prompt: string) => {
        navigator.clipboard.writeText(prompt);
    };

    return (
        <div className="min-h-screen bg-[#050508] text-neutral-200 font-sans relative overflow-hidden">
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute -top-32 left-[15%] w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[200px]" />
                <div className="absolute bottom-[10%] right-[10%] w-[400px] h-[400px] bg-fuchsia-600/8 rounded-full blur-[200px]" />
            </div>

            <div className="relative z-10 max-w-[1800px] mx-auto px-4 lg:px-8 py-6">
                {/* Header */}
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                        <button onClick={() => router.push('/admin')} className="p-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] rounded-xl transition-colors">
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <div>
                            <h1 className="text-xl font-bold text-white">Generations</h1>
                            <p className="text-[11px] text-neutral-500">{total.toLocaleString()} total</p>
                        </div>
                    </div>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-2 mb-5">
                    <div className="relative flex-1 max-w-sm">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-600" />
                        <input
                            type="text"
                            placeholder="Search prompts, emails..."
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 bg-white/[0.03] border border-white/[0.06] rounded-xl text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-violet-500/40"
                        />
                    </div>

                    <div className="flex bg-white/[0.03] border border-white/[0.06] rounded-xl p-0.5">
                        {(['all', 'public', 'private'] as const).map(v => (
                            <button key={v} onClick={() => { setVisibility(v); setPage(1); }}
                                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all capitalize ${visibility === v ? 'bg-white/[0.08] text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>
                                {v === 'public' && <Globe className="w-3 h-3" />}
                                {v === 'private' && <Lock className="w-3 h-3" />}
                                {v}
                            </button>
                        ))}
                    </div>

                    <div className="flex bg-white/[0.03] border border-white/[0.06] rounded-xl p-0.5">
                        {(['all', 'image', 'video'] as const).map(t => (
                            <button key={t} onClick={() => { setMediaType(t); setPage(1); }}
                                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all capitalize ${mediaType === t ? 'bg-white/[0.08] text-white' : 'text-neutral-500 hover:text-neutral-300'}`}>
                                {t === 'image' && <ImageIcon className="w-3 h-3" />}
                                {t === 'video' && <Video className="w-3 h-3" />}
                                {t}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Masonry Grid */}
                {loading ? (
                    <div className="flex items-center justify-center py-20">
                        <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
                    </div>
                ) : generations.length === 0 ? (
                    <div className="text-center py-20 text-neutral-500">
                        <Filter className="w-10 h-10 mx-auto mb-3 opacity-50" />
                        <p className="text-sm">No generations found</p>
                    </div>
                ) : (
                    <>
                        <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-3">
                            {generations.map(gen => {
                                const isVideo = gen.type === 'video';
                                return (
                                    <div
                                        key={gen.id}
                                        className="break-inside-avoid mb-3 group relative rounded-xl overflow-hidden border border-white/[0.06] bg-white/[0.02] cursor-pointer hover:border-white/[0.12] transition-all"
                                        onClick={() => setFocusedGen(gen)}
                                    >
                                        {isVideo ? (
                                            <video src={gen.imageUrl} className="w-full h-auto block" muted playsInline preload="metadata"
                                                onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                                                onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                                            />
                                        ) : (
                                            <img src={gen.imageUrl} alt="" className="w-full h-auto block" loading="lazy" />
                                        )}

                                        {/* Badges */}
                                        <div className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[8px] font-bold uppercase flex items-center gap-0.5 ${gen.isPublic ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/20 text-red-400 border border-red-500/20'}`}>
                                            {gen.isPublic ? <Globe className="w-2.5 h-2.5" /> : <Lock className="w-2.5 h-2.5" />}
                                        </div>
                                        {isVideo && (
                                            <div className="absolute top-1.5 left-1.5 p-1 rounded-md bg-pink-500/20 text-pink-400 border border-pink-500/20">
                                                <Play className="w-2.5 h-2.5" />
                                            </div>
                                        )}

                                        {/* Creator bar */}
                                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent pt-5 pb-2 px-2">
                                            <div className="flex items-center gap-1.5">
                                                {gen.user.avatarUrl ? (
                                                    <img src={gen.user.avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover border border-white/20" />
                                                ) : (
                                                    <div className="w-4 h-4 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-[7px] font-bold text-white">
                                                        {(gen.user.displayName || gen.user.email)[0]?.toUpperCase()}
                                                    </div>
                                                )}
                                                <span className="text-[9px] text-white/70 truncate">{gen.user.displayName || gen.user.email.split('@')[0]}</span>
                                                <div className="ml-auto flex items-center gap-1 text-white/40">
                                                    <Heart className="w-2.5 h-2.5" />
                                                    <span className="text-[8px] font-mono">{gen.likeCount}</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Hover overlay with quick actions */}
                                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                            <button onClick={(e) => toggleVisibility(gen, e)} disabled={togglingId === gen.id}
                                                className={`p-2 rounded-xl backdrop-blur-sm transition-colors ${gen.isPublic ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' : 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'}`}>
                                                {togglingId === gen.id ? <Loader2 className="w-4 h-4 animate-spin" /> : gen.isPublic ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                            </button>
                                            <button onClick={(e) => { e.stopPropagation(); deleteGeneration(gen); }} disabled={deletingId === gen.id}
                                                className="p-2 rounded-xl bg-red-500/20 text-red-400 hover:bg-red-500/30 backdrop-blur-sm transition-colors">
                                                {deletingId === gen.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Pagination */}
                        {totalPages > 1 && (
                            <div className="flex items-center justify-between mt-6">
                                <p className="text-xs text-neutral-600">Page {page} of {totalPages} ({total.toLocaleString()} total)</p>
                                <div className="flex gap-2">
                                    <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
                                        className="px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] disabled:opacity-30 rounded-lg text-sm transition-colors">
                                        <ChevronLeft className="w-4 h-4" />
                                    </button>
                                    <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
                                        className="px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] disabled:opacity-30 rounded-lg text-sm transition-colors">
                                        <ChevronRight className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* ═══ Focus Modal with Admin Controls ═══ */}
            {focusedGen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setFocusedGen(null)}>
                    <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
                    <div className="relative w-full max-w-5xl max-h-[90vh] flex flex-col lg:flex-row rounded-2xl overflow-hidden border border-white/[0.08] bg-[rgba(8,8,14,0.97)]" onClick={e => e.stopPropagation()}>
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-500/20 to-transparent" />

                        {/* Media */}
                        <div className="flex-1 bg-black flex items-center justify-center min-h-[300px] lg:min-h-0 relative">
                            {focusedGen.type === 'video' ? (
                                <video src={focusedGen.imageUrl} controls autoPlay loop muted playsInline className="max-w-full max-h-[75vh] object-contain" />
                            ) : (
                                <img src={focusedGen.imageUrl} alt="" className="max-w-full max-h-[75vh] object-contain" />
                            )}
                        </div>

                        {/* Sidebar */}
                        <div className="lg:w-[380px] flex flex-col border-l border-white/[0.04] overflow-y-auto">
                            {/* Header */}
                            <div className="flex items-center justify-between p-4 border-b border-white/[0.04]">
                                <span className="text-sm font-semibold text-white">Details</span>
                                <button onClick={() => setFocusedGen(null)} className="p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors">
                                    <X className="w-4 h-4 text-neutral-500" />
                                </button>
                            </div>

                            <div className="flex-1 p-4 space-y-4">
                                {/* Creator */}
                                <div className="flex items-center gap-3">
                                    {focusedGen.user.avatarUrl ? (
                                        <img src={focusedGen.user.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover border border-white/10" />
                                    ) : (
                                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-sm font-bold text-white">
                                            {(focusedGen.user.displayName || focusedGen.user.email)[0]?.toUpperCase()}
                                        </div>
                                    )}
                                    <div className="flex-1 min-w-0">
                                        <div className="text-sm font-medium text-white truncate">{focusedGen.user.displayName || focusedGen.user.email.split('@')[0]}</div>
                                        <div className="text-[10px] text-neutral-500 truncate">{focusedGen.user.email}</div>
                                    </div>
                                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase ${focusedGen.user.subscriptionStatus === 'free' ? 'bg-neutral-500/10 text-neutral-400 border border-neutral-500/20' : 'bg-violet-500/10 text-violet-400 border border-violet-500/20'}`}>
                                        {focusedGen.user.subscriptionStatus}
                                    </span>
                                </div>

                                {/* Prompt */}
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">Prompt</span>
                                        <button onClick={() => copyPrompt(focusedGen.prompt)} className="p-1 hover:bg-white/[0.06] rounded transition-colors" title="Copy prompt">
                                            <Copy className="w-3 h-3 text-neutral-500" />
                                        </button>
                                    </div>
                                    <p className="text-xs text-neutral-300 leading-relaxed">{focusedGen.prompt}</p>
                                </div>

                                {/* Metadata Grid */}
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <Cpu className="w-3 h-3 text-cyan-400" />
                                            <span className="text-[9px] text-neutral-500 uppercase">Model</span>
                                        </div>
                                        <span className="text-[11px] text-white font-medium truncate block">{focusedGen.model?.split('/').pop() || 'unknown'}</span>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <Coins className="w-3 h-3 text-yellow-400" />
                                            <span className="text-[9px] text-neutral-500 uppercase">Credits</span>
                                        </div>
                                        <span className="text-[11px] text-white font-medium">{focusedGen.creditsUsed?.toFixed(1) || '—'}</span>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <Clock className="w-3 h-3 text-neutral-400" />
                                            <span className="text-[9px] text-neutral-500 uppercase">Created</span>
                                        </div>
                                        <span className="text-[11px] text-white font-medium">{new Date(focusedGen.createdAt).toLocaleDateString()}</span>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                                        <div className="flex items-center gap-1.5 mb-1">
                                            <Heart className="w-3 h-3 text-red-400" />
                                            <span className="text-[9px] text-neutral-500 uppercase">Likes</span>
                                        </div>
                                        <span className="text-[11px] text-white font-medium">{focusedGen.likeCount}</span>
                                    </div>
                                </div>

                                {/* Status */}
                                <div className="flex items-center gap-2">
                                    <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${focusedGen.isPublic ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                                        {focusedGen.isPublic ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                                        {focusedGen.isPublic ? 'Public' : 'Private'}
                                    </span>
                                    {focusedGen.type === 'video' && (
                                        <span className="flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-500/10 text-pink-400 border border-pink-500/20 text-[10px] font-bold uppercase">
                                            <Video className="w-3 h-3" /> Video
                                        </span>
                                    )}
                                    {focusedGen.quality && (
                                        <span className="px-2 py-1 rounded-lg bg-white/[0.04] text-neutral-400 border border-white/[0.06] text-[10px] capitalize">{focusedGen.quality}</span>
                                    )}
                                </div>

                                {/* IDs */}
                                <div className="text-[10px] text-neutral-600 space-y-1 font-mono">
                                    <div>ID: {focusedGen.id}</div>
                                    <div>User: {focusedGen.user.id}</div>
                                </div>
                            </div>

                            {/* Admin Actions */}
                            <div className="p-4 border-t border-white/[0.04] space-y-2">
                                <button
                                    onClick={() => toggleVisibility(focusedGen)}
                                    disabled={togglingId === focusedGen.id}
                                    className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium transition-colors ${focusedGen.isPublic
                                        ? 'bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20'
                                        : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'}`}
                                >
                                    {togglingId === focusedGen.id ? <Loader2 className="w-4 h-4 animate-spin" /> : focusedGen.isPublic ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    {focusedGen.isPublic ? 'Make Private' : 'Make Public'}
                                </button>
                                <div className="flex gap-2">
                                    <a href={focusedGen.imageUrl} target="_blank" rel="noopener noreferrer"
                                        className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-sm text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors">
                                        <Download className="w-4 h-4" /> Download
                                    </a>
                                    <button
                                        onClick={() => deleteGeneration(focusedGen)}
                                        disabled={deletingId === focusedGen.id}
                                        className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-500/5 border border-red-500/10 text-sm text-red-400 hover:bg-red-500/15 transition-colors">
                                        {deletingId === focusedGen.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                        Delete
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
