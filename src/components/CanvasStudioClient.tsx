'use client';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
    PenTool, Users, Layers, ChevronDown, Loader2, Heart, Search, X,
    Image as ImageIcon, ArrowRight, Hexagon, FolderOpen, Globe, Maximize2, Minimize2,
    Plus, Settings2, Palette, RectangleHorizontal, FileDown, Ban, Film,
    MousePointer2, Hand, Edit3, Spline, Square, Circle, Minus, ZoomIn, ZoomOut, Scan,
    Filter, Sparkles
} from 'lucide-react';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import { dispatchOnboardingComplete } from '@/lib/onboarding-events';

/* ═══════ Types ═══════ */

type LeftPanel = 'assets' | 'community' | null;
type DockPanel = 'canvas-settings' | null;
type MediaFilter = 'all' | 'image' | 'video' | 'vector';

interface HistoryItem { id: string; imageUrl: string; prompt: string; createdAt: Date; type?: string; }
interface CommunityItem extends HistoryItem { likeCount?: number; user?: { displayName: string | null; avatarUrl: string | null }; }
interface CanvasState { width: number; height: number; bg: string; paths: number; zoom: number; tool: string; traced: boolean; }
interface Props { initialHistory: HistoryItem[]; initialHistoryHasMore: boolean; initialCommunity: CommunityItem[]; initialCommunityHasMore: boolean; theme?: Theme; }

const SIZE_PRESETS = [
    { label: 'HD', w: 1920, h: 1080 }, { label: 'Square', w: 1080, h: 1080 },
    { label: 'Story', w: 1080, h: 1920 }, { label: 'OG', w: 1200, h: 630 },
    { label: '4K', w: 3840, h: 2160 }, { label: '512', w: 512, h: 512 },
];
const BG_COLORS = [
    { label: 'White', value: '#ffffff' }, { label: 'Black', value: '#000000' }, { label: 'Gray', value: '#f5f5f5' },
];
const MEDIA_FILTERS: { id: MediaFilter; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'All', icon: <Layers size={11} /> },
    { id: 'image', label: 'Image', icon: <ImageIcon size={11} /> },
    { id: 'video', label: 'Video', icon: <Film size={11} /> },
    { id: 'vector', label: 'Vector', icon: <PenTool size={11} /> },
];

/* ═══════ Theme helper ═══════ */

function useThemeColors(theme: Theme) {
    return useMemo(() => {
        const [r, g, b] = theme.colors;
        const ri = Math.round(r * 255), gi = Math.round(g * 255), bi = Math.round(b * 255);
        const rgb = `${ri},${gi},${bi}`;
        return { rgb, glow: (o: number) => `rgba(${rgb},${o})`, shadow: (s: number, o: number) => `0 0 ${s}px -4px rgba(${rgb},${o})`,
            gradient: theme.uiColors.buttonGradient, text: theme.uiColors.textPrimary, textSec: theme.uiColors.textSecondary,
            icon: theme.uiColors.icon, ring: theme.uiColors.ring, border: theme.uiColors.border, isLight: !!theme.isLight };
    }, [theme]);
}

/* ═══════ Main ═══════ */

export default function CanvasStudioClient({ initialHistory, initialHistoryHasMore, initialCommunity, initialCommunityHasMore, theme }: Props) {
    const t = theme || DEFAULT_THEME;
    const tc = useThemeColors(t);

    // Left sidebar panel state
    const [leftPanel, setLeftPanel] = useState<LeftPanel>(null);
    const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
    // Bottom dock panel state
    const [dockPanel, setDockPanel] = useState<DockPanel>(null);

    const [history, setHistory] = useState(initialHistory);
    const [historyHasMore, setHistoryHasMore] = useState(initialHistoryHasMore);
    const [historyCursor, setHistoryCursor] = useState<string | null>(initialHistory.length > 0 ? initialHistory[initialHistory.length - 1].id : null);
    const [community, setCommunity] = useState(initialCommunity);
    const [communityHasMore, setCommunityHasMore] = useState(initialCommunityHasMore);
    const [communityCursor, setCommunityCursor] = useState<string | null>(initialCommunity.length > 0 ? initialCommunity[initialCommunity.length - 1].id : null);
    const [loading, setLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchDebounced, setSearchDebounced] = useState('');
    const [selectedImage, setSelectedImage] = useState<string | null>(null);
    const [importingId, setImportingId] = useState<string | null>(null);
    const [vecmasterReady, setVecmasterReady] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [canvasState, setCanvasState] = useState<CanvasState>({ width: 0, height: 0, bg: '#ffffff', paths: 0, zoom: 100, tool: 'pan', traced: false });
    const [sizeW, setSizeW] = useState('800');
    const [sizeH, setSizeH] = useState('600');
    const [customBg, setCustomBg] = useState('#ffffff');
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const searchTimerRef = useRef<NodeJS.Timeout>();
    const canvasOnboardingReady = useRef(false);
    const prevPathsRef = useRef(0);
    const prevToolRef = useRef('pan');

    const postToVec = useCallback((msg: any) => { iframeRef.current?.contentWindow?.postMessage(msg, '*'); }, []);

    // Wait for canvas to settle before tracking onboarding actions
    useEffect(() => {
        const timer = setTimeout(() => {
            prevPathsRef.current = canvasState.paths;
            prevToolRef.current = canvasState.tool;
            canvasOnboardingReady.current = true;
        }, 2500);
        return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Onboarding: detect element added (paths count increases after baseline)
    useEffect(() => {
        if (!canvasOnboardingReady.current) return;
        if (canvasState.paths > prevPathsRef.current) {
            dispatchOnboardingComplete('canvas-studio', 'add-element');
        }
        prevPathsRef.current = canvasState.paths;
    }, [canvasState.paths]);

    // Onboarding: detect layers interaction (user switches to select tool while elements exist)
    useEffect(() => {
        if (!canvasOnboardingReady.current) return;
        if (canvasState.tool === 'select' && canvasState.tool !== prevToolRef.current && canvasState.paths > 0) {
            dispatchOnboardingComplete('canvas-studio', 'use-layers');
        }
        prevToolRef.current = canvasState.tool;
    }, [canvasState.tool, canvasState.paths]);

    // Initial fetch
    useEffect(() => {
        if (initialHistory.length === 0) fetchItems('history', 'all', '');
        if (initialCommunity.length === 0) fetchItems('community', 'all', '');
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Refetch when filter or search changes
    const fetchItems = useCallback(async (tab: 'history' | 'community', filter: MediaFilter, search: string, cursor?: string | null) => {
        const params = new URLSearchParams({ tab, limit: '20' });
        if (filter !== 'all') params.set('mediaType', filter);
        if (search) params.set('search', search);
        if (cursor) params.set('cursor', cursor);
        const res = await fetch(`/api/canvas?${params}`);
        return res.json();
    }, []);

    // When filter/search changes, reload from scratch
    useEffect(() => {
        const tab = leftPanel;
        if (!tab) return;
        setLoading(true);
        fetchItems(tab, mediaFilter, searchDebounced).then(data => {
            if (tab === 'assets') {
                // 'assets' maps to 'history' tab
            }
            if (leftPanel === 'assets') { setHistory(data.items || []); setHistoryHasMore(data.hasMore || false); setHistoryCursor(data.nextCursor || null); }
            else { setCommunity(data.items || []); setCommunityHasMore(data.hasMore || false); setCommunityCursor(data.nextCursor || null); }
        }).catch(() => {}).finally(() => setLoading(false));
    }, [mediaFilter, searchDebounced]); // eslint-disable-line react-hooks/exhaustive-deps

    // Search debounce
    const handleSearch = useCallback((val: string) => {
        setSearchQuery(val);
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        searchTimerRef.current = setTimeout(() => setSearchDebounced(val), 300);
    }, []);

    // Theme bridge
    const sendThemeToIframe = useCallback(() => { postToVec({ type: 'setTheme', colors: t.colors, isLight: !!t.isLight }); }, [t.colors, t.isLight, postToVec]);

    useEffect(() => {
        const handler = (e: MessageEvent) => {
            if (!e.data?.type) return;
            if (e.data.type === 'vecmaster:loaded') { setVecmasterReady(true); sendThemeToIframe(); }
            if (e.data.type === 'vecmaster:ready') { setImportingId(null); if (e.data.width) setCanvasState(s => ({ ...s, width: e.data.width, height: e.data.height, bg: e.data.bg || s.bg })); }
            if (e.data.type === 'vecmaster:error') setImportingId(null);
            if (e.data.type === 'vecmaster:state') setCanvasState({ width: e.data.width, height: e.data.height, bg: e.data.bg || '#ffffff', paths: e.data.paths, zoom: e.data.zoom || 100, tool: e.data.tool || 'pan', traced: e.data.traced });
        };
        window.addEventListener('message', handler);
        return () => window.removeEventListener('message', handler);
    }, [sendThemeToIframe]);
    useEffect(() => { if (vecmasterReady) sendThemeToIframe(); }, [vecmasterReady, sendThemeToIframe]);

    const toggleFullscreen = useCallback(() => { if (!containerRef.current) return; if (!document.fullscreenElement) containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {}); else document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {}); }, []);
    useEffect(() => { const h = () => setIsFullscreen(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h); }, []);

    const importToCanvas = useCallback((imageUrl: string, id: string) => { setImportingId(id); postToVec({ type: 'loadImage', url: imageUrl }); }, [postToVec]);

    const loadMore = useCallback(async (tab: 'history' | 'community') => {
        if (loading) return; setLoading(true);
        try {
            const cursor = tab === 'history' ? historyCursor : communityCursor;
            const data = await fetchItems(tab, mediaFilter, searchDebounced, cursor);
            if (tab === 'history') { setHistory(prev => [...prev, ...data.items]); setHistoryHasMore(data.hasMore); setHistoryCursor(data.nextCursor); }
            else { setCommunity(prev => [...prev, ...data.items]); setCommunityHasMore(data.hasMore); setCommunityCursor(data.nextCursor); }
        } catch { /* */ } finally { setLoading(false); }
    }, [loading, historyCursor, communityCursor, mediaFilter, searchDebounced, fetchItems]);

    const toggleLeftPanel = useCallback((panel: LeftPanel) => { setLeftPanel(prev => prev === panel ? null : panel); setSearchQuery(''); setSearchDebounced(''); setMediaFilter('all'); }, []);
    const toggleDockPanel = useCallback((panel: DockPanel) => { setDockPanel(prev => prev === panel ? null : panel); }, []);

    const applySize = useCallback(() => { const w = Math.max(10, Math.min(4000, parseInt(sizeW) || 800)); const h = Math.max(10, Math.min(4000, parseInt(sizeH) || 600)); postToVec({ type: 'newCanvas', width: w, height: h, bg: canvasState.bg }); }, [sizeW, sizeH, canvasState.bg, postToVec]);
    const applyBg = useCallback((bg: string) => { if (bg !== 'transparent') setCustomBg(bg); postToVec({ type: 'setBackground', bg }); }, [postToVec]);
    const applyPresetSize = useCallback((w: number, h: number) => { setSizeW(String(w)); setSizeH(String(h)); postToVec({ type: 'newCanvas', width: w, height: h, bg: canvasState.bg }); }, [canvasState.bg, postToVec]);
    const requestExport = useCallback(() => { postToVec({ type: 'exportSVG' }); }, [postToVec]);

    // Glass styles
    const gs = useMemo(() => ({
        dock: { background: tc.isLight ? 'rgba(255,255,255,0.75)' : 'rgba(8,8,14,0.65)', backdropFilter: 'blur(40px) saturate(180%)', WebkitBackdropFilter: 'blur(40px) saturate(180%)', borderColor: tc.isLight ? 'rgba(0,0,0,0.08)' : `rgba(${tc.rgb},0.12)`, boxShadow: `0 8px 60px -12px rgba(0,0,0,${tc.isLight ? '0.15' : '0.8'}), 0 0 0 1px ${tc.isLight ? 'rgba(255,255,255,0.8)' : `rgba(${tc.rgb},0.06)`} inset, 0 0 50px -20px rgba(${tc.rgb},0.15)` } as React.CSSProperties,
        panel: { background: tc.isLight ? 'rgba(255,255,255,0.82)' : 'rgba(8,8,14,0.72)', backdropFilter: 'blur(48px) saturate(200%)', WebkitBackdropFilter: 'blur(48px) saturate(200%)', borderColor: tc.isLight ? 'rgba(0,0,0,0.06)' : `rgba(${tc.rgb},0.1)`, boxShadow: `0 4px 60px -12px rgba(0,0,0,${tc.isLight ? '0.1' : '0.8'}), 0 0 0 1px ${tc.isLight ? 'rgba(255,255,255,0.9)' : `rgba(${tc.rgb},0.05)`} inset, 0 0 60px -20px rgba(${tc.rgb},0.12)` } as React.CSSProperties,
        glow: { background: `linear-gradient(90deg, transparent, rgba(${tc.rgb},0.3), transparent)` } as React.CSSProperties,
        glowSoft: { background: `linear-gradient(90deg, transparent, rgba(${tc.rgb},0.12), transparent)` } as React.CSSProperties,
        sideL: { background: `linear-gradient(180deg, rgba(${tc.rgb},0.15), transparent, rgba(${tc.rgb},0.08))` } as React.CSSProperties,
        sideR: { background: `linear-gradient(180deg, rgba(${tc.rgb},0.08), transparent, rgba(${tc.rgb},0.15))` } as React.CSSProperties,
        dash: { background: `linear-gradient(90deg, rgba(${tc.rgb},0.4), transparent)` } as React.CSSProperties,
    }), [tc]);

    const tp = tc.isLight ? 'text-slate-900' : 'text-white';
    const tm = tc.isLight ? 'text-slate-500' : 'text-neutral-500';
    const td = tc.isLight ? 'text-slate-400' : 'text-neutral-600';
    const ibg = tc.isLight ? 'bg-slate-100/80 border-slate-200 focus:border-slate-300' : 'bg-white/[0.03] border-white/[0.06] focus:border-white/[0.12]';

    const activeItems = leftPanel === 'assets' ? history : community;
    const activeHasMore = leftPanel === 'assets' ? historyHasMore : communityHasMore;
    const activeTab = leftPanel === 'assets' ? 'history' : 'community';

    return (
        <div ref={containerRef} className={`relative w-full h-full ${tc.isLight ? 'bg-slate-50' : 'bg-[#030305]'}`} style={{ minHeight: isFullscreen ? '100vh' : 'calc(100vh - 64px)' }}>

            {/* Canvas iframe */}
            <iframe data-tour="canvas-workspace" ref={iframeRef} src="/vecmaster.html" className="absolute inset-0 w-full h-full border-0 bg-[#050508] z-0" title="VecMaster Canvas" sandbox="allow-scripts allow-same-origin allow-downloads" />

            {/* Loading */}
            {!vecmasterReady && (
                <div className="absolute inset-0 flex items-center justify-center z-50" style={{ background: tc.isLight ? 'rgba(248,250,252,0.85)' : 'rgba(3,3,5,0.85)', backdropFilter: 'blur(16px)' }}>
                    <div className="flex flex-col items-center gap-5">
                        <div className="relative">
                            <div className="w-20 h-20 rounded-3xl border flex items-center justify-center" style={gs.panel}><Hexagon size={32} className={tc.icon} /></div>
                            <div className="absolute -inset-3 rounded-3xl animate-ping opacity-20" style={{ border: `1px solid rgba(${tc.rgb},0.2)` }} />
                        </div>
                        <p className={`text-sm font-semibold ${tp}`}>Initializing Canvas</p>
                        <div className={`w-36 h-[3px] rounded-full ${tc.isLight ? 'bg-slate-200' : 'bg-white/[0.04]'} overflow-hidden`}><div className={`h-full w-1/2 bg-gradient-to-r ${tc.gradient} rounded-full animate-shimmer`} /></div>
                    </div>
                </div>
            )}

            {/* ═══════ LEFT SIDEBAR PANEL ═══════ */}
            <div className={`absolute top-2 left-2 bottom-14 z-30 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${leftPanel ? 'w-[300px] sm:w-[340px] opacity-100 translate-x-0' : 'w-0 opacity-0 -translate-x-4'} overflow-hidden pointer-events-none`}>
                {leftPanel && (
                    <div className="pointer-events-auto w-[300px] sm:w-[340px] h-full flex flex-col rounded-2xl border overflow-hidden relative" style={gs.panel}>
                        <div className="absolute inset-x-0 top-0 h-px rounded-t-2xl" style={gs.glow} />
                        <div className="absolute left-0 top-0 bottom-0 w-px rounded-l-2xl" style={gs.sideL} />
                        <div className="absolute right-0 top-0 bottom-0 w-px rounded-r-2xl" style={gs.sideR} />

                        {/* Header */}
                        <div className={`relative flex items-center justify-between px-4 py-3 border-b ${tc.isLight ? 'border-slate-200/60' : 'border-white/[0.05]'} shrink-0`}>
                            <div className="flex items-center gap-2">
                                <div className={`w-6 h-6 rounded-lg bg-gradient-to-br ${tc.gradient} opacity-20 flex items-center justify-center relative`}>
                                    <div className="absolute inset-0 rounded-lg flex items-center justify-center">
                                        {leftPanel === 'assets' ? <FolderOpen size={11} className={tc.icon} /> : <Globe size={11} className={tc.icon} />}
                                    </div>
                                </div>
                                <span className={`text-[11px] font-semibold ${tp}`}>{leftPanel === 'assets' ? 'My Assets' : 'Community'}</span>
                                <span className={`text-[8px] font-mono ${td}`}>{activeItems.length}</span>
                            </div>
                            <button onClick={() => setLeftPanel(null)} className={`w-6 h-6 rounded-lg ${tc.isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-400' : 'bg-white/[0.04] hover:bg-white/[0.08] text-neutral-500'} border ${tc.isLight ? 'border-slate-200' : 'border-white/[0.06]'} flex items-center justify-center hover:text-white transition-all`}>
                                <X size={11} />
                            </button>
                        </div>

                        {/* Filter bar */}
                        <div className={`px-3 pt-2.5 pb-1.5 flex items-center gap-1 shrink-0 border-b ${tc.isLight ? 'border-slate-100' : 'border-white/[0.03]'}`}>
                            {MEDIA_FILTERS.map(f => (
                                <button key={f.id} onClick={() => setMediaFilter(f.id)}
                                    className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[9px] font-medium transition-all border ${
                                        mediaFilter === f.id
                                            ? `${tp} border-transparent`
                                            : `${tm} border-transparent hover:${tc.isLight ? 'bg-slate-100' : 'bg-white/[0.04]'}`
                                    }`}
                                    style={mediaFilter === f.id ? { background: `rgba(${tc.rgb},0.1)`, borderColor: `rgba(${tc.rgb},0.15)` } : {}}>
                                    {f.icon}
                                    {f.label}
                                </button>
                            ))}
                        </div>

                        {/* Search */}
                        <div className="px-3 py-2 shrink-0">
                            <div className="relative">
                                <Search size={12} className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${td}`} />
                                <input type="text" placeholder="Search prompts..." value={searchQuery} onChange={e => handleSearch(e.target.value)}
                                    className={`w-full pl-7 pr-3 py-1.5 rounded-lg ${ibg} text-[11px] ${tp} placeholder-neutral-500 focus:outline-none transition-all border`} />
                            </div>
                        </div>

                        {/* Grid */}
                        <div className="flex-1 overflow-y-auto px-3 pb-3 custom-scrollbar min-h-0">
                            {loading && activeItems.length === 0 ? (
                                <div className="flex justify-center py-12"><Loader2 size={18} className={`${tc.icon} animate-spin`} /></div>
                            ) : activeItems.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-12 text-center">
                                    <div className={`w-10 h-10 rounded-xl ${tc.isLight ? 'bg-slate-100' : 'bg-white/[0.03]'} border ${tc.isLight ? 'border-slate-200' : 'border-white/[0.05]'} flex items-center justify-center mb-2`}>
                                        {leftPanel === 'assets' ? <ImageIcon size={16} className={td} /> : <Globe size={16} className={td} />}
                                    </div>
                                    <p className={`text-[10px] ${tm}`}>{mediaFilter !== 'all' ? `No ${mediaFilter} items` : 'No items found'}</p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {activeItems.map(item => {
                                            const ci = item as CommunityItem;
                                            const isVector = item.type === 'vector';
                                            return (
                                                <div key={item.id} className={`group relative rounded-lg overflow-hidden border ${tc.isLight ? 'border-slate-200 bg-white hover:border-slate-300' : 'border-white/[0.04] bg-white/[0.015] hover:border-white/[0.1]'} transition-all duration-200 cursor-pointer`}
                                                    onMouseEnter={e => (e.currentTarget.style.boxShadow = `0 0 16px -4px rgba(${tc.rgb},0.15)`)}
                                                    onMouseLeave={e => (e.currentTarget.style.boxShadow = 'none')}>
                                                    <div className="aspect-square relative overflow-hidden" onClick={() => setSelectedImage(item.imageUrl)}>
                                                        <img src={item.imageUrl} alt="" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.05]" loading="lazy" />
                                                        {/* Hover import */}
                                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-200 flex items-end p-1">
                                                            <button onClick={e => { e.stopPropagation(); importToCanvas(item.imageUrl, item.id); }} disabled={importingId === item.id}
                                                                className={`w-full py-1.5 rounded-md bg-gradient-to-r ${tc.gradient} text-white text-[8px] font-bold hover:brightness-110 transition-all disabled:opacity-50 relative overflow-hidden`}
                                                                style={{ boxShadow: tc.shadow(12, 0.4) }}>
                                                                {importingId === item.id ? <Loader2 size={8} className="animate-spin mx-auto" /> : 'Import'}
                                                            </button>
                                                        </div>
                                                        {/* Type badge */}
                                                        {item.type && item.type !== 'image' && (
                                                            <div className="absolute top-1 left-1 flex items-center gap-0.5 px-1 py-0.5 rounded border text-[6px] font-bold uppercase" style={gs.dock}>
                                                                {isVector ? <PenTool size={6} /> : <Film size={6} />}
                                                                {item.type}
                                                            </div>
                                                        )}
                                                        {/* Likes */}
                                                        {leftPanel === 'community' && (ci.likeCount ?? 0) > 0 && (
                                                            <div className="absolute top-1 right-1 flex items-center gap-0.5 px-1 py-0.5 rounded border" style={gs.dock}>
                                                                <Heart size={6} className="text-pink-400 fill-pink-400" />
                                                                <span className="text-[6px] font-mono text-neutral-300">{ci.likeCount}</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {activeHasMore && (
                                        <button onClick={() => loadMore(activeTab as 'history' | 'community')} disabled={loading}
                                            className={`w-full flex items-center justify-center gap-1 py-2 rounded-lg border text-[9px] ${tm} hover:text-white transition-all ${tc.isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.02] border-white/[0.04]'}`}>
                                            {loading ? <Loader2 size={9} className="animate-spin" /> : <ChevronDown size={9} />}
                                            Load more
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* ═══════ TOP-RIGHT HUD ═══════ */}
            <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
                {canvasState.width > 0 && (
                    <div className="hidden sm:flex items-center gap-2.5 px-3.5 py-2 rounded-2xl border relative" style={gs.dock}>
                        <div className="absolute inset-x-0 top-0 h-px rounded-t-2xl" style={gs.glow} />
                        <RectangleHorizontal size={10} className={`${tc.icon} opacity-60`} />
                        <span className={`text-[9px] font-mono ${tc.isLight ? 'text-slate-600' : 'text-neutral-300/80'}`}>{canvasState.width}<span className={td}>&times;</span>{canvasState.height}</span>
                        <div className={`w-px h-3 ${tc.isLight ? 'bg-slate-200' : 'bg-white/[0.06]'}`} />
                        <span className={`text-[9px] font-mono ${tm}`}>{canvasState.zoom}%</span>
                        <div className={`w-px h-3 ${tc.isLight ? 'bg-slate-200' : 'bg-white/[0.06]'}`} />
                        <span data-tour="canvas-layers" className="flex items-center gap-1">
                        <Layers size={9} className={`${tc.icon} opacity-40`} />
                        <span className={`text-[9px] font-mono ${tm}`}>{canvasState.paths}</span>
                        </span>
                    </div>
                )}
                <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-2xl border relative" style={gs.dock}>
                    <div className={`w-[6px] h-[6px] rounded-full ${vecmasterReady ? 'bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.5)]' : 'bg-amber-400 animate-pulse'}`} />
                    <span className={`text-[9px] font-mono ${tm} uppercase tracking-widest hidden sm:inline`}>{vecmasterReady ? 'Ready' : 'Init'}</span>
                </div>
                <button onClick={toggleFullscreen} className="w-8 h-8 rounded-2xl border flex items-center justify-center transition-all relative" style={gs.dock}>
                    <span className={tm}>{isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}</span>
                </button>
            </div>

            {/* ═══════ BOTTOM CENTER UNIFIED DOCK ═══════ */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2.5 pointer-events-none">

                {/* Canvas settings popover */}
                <div className={`pointer-events-auto transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] origin-bottom ${dockPanel ? 'max-h-[60vh] opacity-100 scale-100 translate-y-0' : 'max-h-0 opacity-0 scale-[0.97] translate-y-3'} overflow-hidden`}>
                    {dockPanel === 'canvas-settings' && (
                        <div className="w-[380px] max-h-[50vh] flex flex-col rounded-2xl border overflow-hidden relative" style={gs.panel}>
                            <div className="absolute inset-x-0 top-0 h-px rounded-t-2xl" style={gs.glow} />
                            <div className={`flex items-center justify-between px-4 py-2.5 border-b ${tc.isLight ? 'border-slate-200/60' : 'border-white/[0.05]'} shrink-0`}>
                                <div className="flex items-center gap-2">
                                    <Settings2 size={12} className={tc.icon} />
                                    <span className={`text-[11px] font-semibold ${tp}`}>Canvas Settings</span>
                                </div>
                                <button onClick={() => setDockPanel(null)} className={`w-5 h-5 rounded ${tc.isLight ? 'text-slate-400 hover:text-slate-600' : 'text-neutral-500 hover:text-white'} transition-all`}><X size={10} /></button>
                            </div>
                            <CanvasSettingsPanel canvasState={canvasState} sizeW={sizeW} sizeH={sizeH} setSizeW={setSizeW} setSizeH={setSizeH} customBg={customBg} onApplySize={applySize} onApplyBg={applyBg} onPresetSize={applyPresetSize} tc={tc} gs={gs} ibg={ibg} tp={tp} tm={tm} td={td} />
                        </div>
                    )}
                </div>

                {/* Dock */}
                <div className="pointer-events-auto relative flex items-center gap-[3px] px-2 py-[6px] rounded-[20px] border" style={gs.dock}>
                    <div className="absolute inset-x-4 top-0 h-px rounded-t-full" style={gs.glow} />
                    <div className="absolute inset-x-8 bottom-0 h-px" style={gs.glowSoft} />

                    {/* Drawing tools */}
                    <DB i={<MousePointer2 size={14} />} l="Select" a={canvasState.tool === 'select'} o={() => postToVec({ type: 'setTool', tool: 'select' })} tc={tc} gs={gs} c />
                    <DB i={<Hand size={14} />} l="Pan" a={canvasState.tool === 'pan'} o={() => postToVec({ type: 'setTool', tool: 'pan' })} tc={tc} gs={gs} c />
                    <DB i={<Edit3 size={14} />} l="Edit" a={canvasState.tool === 'edit'} o={() => postToVec({ type: 'setTool', tool: 'edit' })} tc={tc} gs={gs} c />
                    <DB i={<Spline size={14} />} l="Pen" a={canvasState.tool === 'pen'} o={() => postToVec({ type: 'setTool', tool: 'pen' })} tc={tc} gs={gs} c />
                    <DS tc={tc} />
                    <div data-tour="canvas-add-button" className="flex items-center gap-[3px]">
                    <DB i={<Square size={14} />} l="Rect" a={canvasState.tool === 'rect'} o={() => postToVec({ type: 'setTool', tool: 'rect' })} tc={tc} gs={gs} c />
                    <DB i={<Circle size={14} />} l="Ellipse" a={canvasState.tool === 'ellipse'} o={() => postToVec({ type: 'setTool', tool: 'ellipse' })} tc={tc} gs={gs} c />
                    <DB i={<Minus size={14} />} l="Line" a={canvasState.tool === 'line'} o={() => postToVec({ type: 'setTool', tool: 'line' })} tc={tc} gs={gs} c />
                    </div>
                    <DS tc={tc} />
                    <DB i={<ZoomIn size={14} />} l="Zoom+" a={false} o={() => postToVec({ type: 'setTool', tool: 'zoomin' })} tc={tc} gs={gs} c />
                    <DB i={<ZoomOut size={14} />} l="Zoom-" a={false} o={() => postToVec({ type: 'setTool', tool: 'zoomout' })} tc={tc} gs={gs} c />
                    <DB i={<Scan size={14} />} l="Fit" a={false} o={() => postToVec({ type: 'setTool', tool: 'fit' })} tc={tc} gs={gs} c />
                    <DS tc={tc} />

                    {/* Panels */}
                    <DB i={<FolderOpen size={14} />} l="Assets" a={leftPanel === 'assets'} o={() => toggleLeftPanel('assets')} tc={tc} gs={gs} b={history.length || undefined} />
                    <DB i={<Globe size={14} />} l="Community" a={leftPanel === 'community'} o={() => toggleLeftPanel('community')} tc={tc} gs={gs} />
                    <DB i={<Settings2 size={14} />} l="Canvas" a={dockPanel === 'canvas-settings'} o={() => toggleDockPanel('canvas-settings')} tc={tc} gs={gs} />
                    <DS tc={tc} />
                    <DB i={<Plus size={14} />} l="New" a={false} o={() => postToVec({ type: 'newCanvas', width: 800, height: 600, bg: '#ffffff' })} tc={tc} gs={gs} />
                    <DB i={<FileDown size={14} />} l="Export" a={false} o={requestExport} tc={tc} gs={gs} ac />
                    <DB i={isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />} l="Full" a={isFullscreen} o={toggleFullscreen} tc={tc} gs={gs} />
                </div>
            </div>

            {/* Preview modal */}
            {selectedImage && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-xl" onClick={() => setSelectedImage(null)}>
                    <div className="relative max-w-3xl max-h-[80vh] rounded-3xl overflow-hidden border" style={gs.panel} onClick={e => e.stopPropagation()}>
                        <div className="absolute inset-x-0 top-0 h-px rounded-t-3xl" style={gs.glow} />
                        <div className="absolute top-3 left-3 right-3 z-10 flex justify-between">
                            <button onClick={() => { importToCanvas(selectedImage, 'preview'); setSelectedImage(null); }} className={`flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r ${tc.gradient} text-white text-xs font-semibold hover:brightness-110 transition-all`} style={{ boxShadow: tc.shadow(20, 0.4) }}>
                                <ArrowRight size={12} /> Import to Canvas
                            </button>
                            <button onClick={() => setSelectedImage(null)} className="w-8 h-8 rounded-xl border flex items-center justify-center text-white hover:bg-white/10 transition-all" style={gs.dock}><X size={14} /></button>
                        </div>
                        <img src={selectedImage} alt="Preview" className="max-w-full max-h-[80vh] object-contain" />
                    </div>
                </div>
            )}
        </div>
    );
}

/* ═══════ Dock Button (compact) ═══════ */

function DB({ i, l, a, o, b, ac, c, tc, gs }: {
    i: React.ReactNode; l: string; a: boolean; o: () => void;
    b?: number; ac?: boolean; c?: boolean;
    tc: ReturnType<typeof useThemeColors>; gs: any;
}) {
    const sz = c ? 'w-[30px] h-[30px]' : 'h-[30px]';
    const px = c ? 'px-0 justify-center' : a ? 'px-2.5' : 'px-2';
    return (
        <button onClick={o} title={l} className={`group/b relative ${sz} ${px} rounded-[10px] flex items-center gap-1 transition-all duration-150 border ${a ? (tc.isLight ? 'text-slate-900' : 'text-white') : ac ? `${tc.icon} border-transparent` : `${tc.isLight ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100' : 'text-neutral-500 hover:text-white hover:bg-white/[0.05]'} border-transparent`}`}
            style={a ? { background: tc.isLight ? `rgba(${tc.rgb},0.08)` : `rgba(${tc.rgb},0.12)`, borderColor: `rgba(${tc.rgb},0.18)`, boxShadow: `0 0 14px -4px rgba(${tc.rgb},0.3)` } : ac ? { borderColor: `rgba(${tc.rgb},0.1)` } : {}}>
            {a && <div className="absolute inset-x-1 top-0 h-px" style={gs.glow} />}
            <span className="relative z-10">{i}</span>
            {!c && <span className="relative z-10 text-[9px] font-medium hidden sm:inline">{l}</span>}
            {b != null && b > 0 && <div className={`absolute -top-1 -right-1 min-w-[12px] h-[12px] px-0.5 rounded-full bg-gradient-to-br ${tc.gradient} flex items-center justify-center`} style={{ borderWidth: '1.5px', borderColor: tc.isLight ? 'white' : 'rgba(8,8,14,0.9)' }}><span className="text-[6px] font-bold text-white">{b > 99 ? '99+' : b}</span></div>}
            <div className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md border text-[8px] font-medium whitespace-nowrap opacity-0 group-hover/b:opacity-100 transition-opacity pointer-events-none" style={gs.dock}><span className={tc.isLight ? 'text-slate-700' : 'text-neutral-300'}>{l}</span></div>
        </button>
    );
}

function DS({ tc }: { tc: ReturnType<typeof useThemeColors> }) {
    return <div className="w-px h-4 mx-0.5 shrink-0" style={{ background: tc.isLight ? 'rgba(0,0,0,0.06)' : `linear-gradient(180deg, transparent, rgba(${tc.rgb},0.1), transparent)` }} />;
}

/* ═══════ Canvas Settings Panel ═══════ */

function CanvasSettingsPanel({ canvasState, sizeW, sizeH, setSizeW, setSizeH, customBg, onApplySize, onApplyBg, onPresetSize, tc, gs, ibg, tp, tm, td }: {
    canvasState: CanvasState; sizeW: string; sizeH: string; setSizeW: (v: string) => void; setSizeH: (v: string) => void;
    customBg: string; onApplySize: () => void; onApplyBg: (bg: string) => void; onPresetSize: (w: number, h: number) => void;
    tc: ReturnType<typeof useThemeColors>; gs: any; ibg: string; tp: string; tm: string; td: string;
}) {
    return (
        <div className="p-4 space-y-4 overflow-y-auto custom-scrollbar">
            <div>
                <label className={`text-[8px] font-semibold ${tm} uppercase tracking-[0.15em] mb-2 flex items-center gap-2`}><div className="w-3 h-px" style={gs.dash} />Presets</label>
                <div className="grid grid-cols-3 gap-1.5">
                    {SIZE_PRESETS.map(p => {
                        const act = canvasState.width === p.w && canvasState.height === p.h;
                        return (<button key={p.label} onClick={() => onPresetSize(p.w, p.h)} className={`py-1.5 px-2 rounded-lg text-center transition-all border ${!act ? (tc.isLight ? 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-900' : 'bg-white/[0.02] border-white/[0.05] text-neutral-500 hover:text-white') : tp}`}
                            style={act ? { background: `rgba(${tc.rgb},0.08)`, borderColor: `rgba(${tc.rgb},0.2)`, boxShadow: tc.shadow(10, 0.2) } : {}}>
                            <span className="text-[9px] font-semibold block">{p.label}</span>
                            <span className={`text-[7px] font-mono ${td} block mt-0.5`}>{p.w}&times;{p.h}</span>
                        </button>);
                    })}
                </div>
            </div>
            <div>
                <label className={`text-[8px] font-semibold ${tm} uppercase tracking-[0.15em] mb-2 flex items-center gap-2`}><div className="w-3 h-px" style={gs.dash} />Custom</label>
                <div className="flex items-end gap-1.5">
                    <div className="flex-1"><label className={`text-[7px] ${td} mb-0.5 block font-mono`}>W</label><input type="number" value={sizeW} onChange={e => setSizeW(e.target.value)} min={10} max={4000} className={`w-full px-2 py-1.5 rounded-lg ${ibg} text-[10px] ${tp} font-mono focus:outline-none transition-all border`} /></div>
                    <span className={`${td} text-[10px] pb-1.5`}>&times;</span>
                    <div className="flex-1"><label className={`text-[7px] ${td} mb-0.5 block font-mono`}>H</label><input type="number" value={sizeH} onChange={e => setSizeH(e.target.value)} min={10} max={4000} className={`w-full px-2 py-1.5 rounded-lg ${ibg} text-[10px] ${tp} font-mono focus:outline-none transition-all border`} /></div>
                    <button onClick={onApplySize} className={`h-[28px] px-3 rounded-lg bg-gradient-to-r ${tc.gradient} text-white text-[9px] font-semibold hover:brightness-110 transition-all shrink-0`} style={{ boxShadow: tc.shadow(14, 0.3) }}>Apply</button>
                </div>
            </div>
            <div>
                <label className={`text-[8px] font-semibold ${tm} uppercase tracking-[0.15em] mb-2 flex items-center gap-2`}><div className="w-3 h-px" style={gs.dash} />Background</label>
                <div className="flex items-center gap-2">
                    <button onClick={() => onApplyBg('transparent')} title="Transparent" className="relative w-8 h-8 rounded-lg overflow-hidden transition-all"
                        style={{ background: 'repeating-conic-gradient(#444 0% 25%, #666 0% 50%) 50% / 8px 8px', outline: canvasState.bg === 'transparent' ? `2px solid rgba(${tc.rgb},1)` : `1px solid ${tc.isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.08)'}`, outlineOffset: '1px', boxShadow: canvasState.bg === 'transparent' ? `0 0 12px -3px rgba(${tc.rgb},0.5)` : 'none', transform: canvasState.bg === 'transparent' ? 'scale(1.08)' : 'scale(1)' }}>
                        <div className="absolute inset-0 flex items-center justify-center"><Ban size={12} className={`${canvasState.bg === 'transparent' ? tc.icon : 'text-white/30'} drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]`} /></div>
                    </button>
                    {BG_COLORS.map(bg => (<button key={bg.value} onClick={() => onApplyBg(bg.value)} title={bg.label} className="w-8 h-8 rounded-lg transition-all"
                        style={{ background: bg.value, outline: canvasState.bg === bg.value ? `2px solid rgba(${tc.rgb},1)` : `1px solid ${tc.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'}`, outlineOffset: '1px', boxShadow: canvasState.bg === bg.value ? `0 0 12px -3px rgba(${tc.rgb},0.5)` : 'none', transform: canvasState.bg === bg.value ? 'scale(1.08)' : 'scale(1)' }}>
                        {canvasState.bg === bg.value && <div className="w-full h-full rounded-lg flex items-center justify-center"><div className="w-1.5 h-1.5 rounded-full" style={{ background: `rgba(${tc.rgb},1)`, boxShadow: `0 0 6px rgba(${tc.rgb},0.8)` }} /></div>}
                    </button>))}
                    <div className="relative"><input type="color" value={customBg} onChange={e => onApplyBg(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" />
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center transition-all" style={{ background: customBg, outline: !BG_COLORS.some(b => b.value === canvasState.bg) && canvasState.bg !== 'transparent' ? `2px solid rgba(${tc.rgb},1)` : `1px solid ${tc.isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'}`, outlineOffset: '1px' }}>
                            <Palette size={11} className="text-white/50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                        </div>
                    </div>
                </div>
            </div>
            {canvasState.width > 0 && (
                <div className={`pt-2 border-t ${tc.isLight ? 'border-slate-200/40' : 'border-white/[0.03]'}`}>
                    <div className={`flex items-center justify-between text-[7px] font-mono ${td}`}>
                        <span>CURRENT</span><span>{canvasState.width}&times;{canvasState.height} &bull; {canvasState.paths}p &bull; {canvasState.zoom}%</span>
                    </div>
                </div>
            )}
        </div>
    );
}
