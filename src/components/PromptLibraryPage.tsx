'use client';

import { useState, useEffect } from 'react';
import {
    BookOpen, Search, Plus, Trash2, Globe, Lock, Loader2, X,
    Copy, Check, Sparkles, Zap, Edit3, Eye, EyeOff, ChevronDown,
    Coins, Heart, Image as ImageIcon, Tag, SortAsc, Star, Upload,
    TrendingUp, Clock, Filter,
} from 'lucide-react';

interface PromptTemplate {
    id: string;
    userId: string;
    title: string;
    description: string | null;
    prompt: string;
    negativePrompt: string | null;
    thumbnail: string | null;
    variables: string[];
    category: string;
    tags: string[];
    aspectRatio: string | null;
    recommendedModel: string | null;
    isPublic: boolean;
    useCount: number;
    likeCount: number;
    isFavorited: boolean;
    createdAt: string;
    user?: { displayName: string | null; avatarUrl: string | null };
}

type TabType = 'community' | 'mine' | 'favorites';
type SortType = 'popular' | 'newest' | 'most-used' | 'most-liked';

const CATEGORIES = ['general', 'portrait', 'product', 'social_media', 'landscape', 'anime', 'abstract', 'editorial', 'branding'];
const CAT_ICONS: Record<string, string> = { general: '🎨', portrait: '👤', product: '📦', social_media: '📱', landscape: '🌄', anime: '🎌', abstract: '🌀', editorial: '📰', branding: '🏷️' };
const ASPECT_RATIOS = [
    { value: '1:1', label: '1:1 Square' }, { value: '16:9', label: '16:9 Wide' }, { value: '9:16', label: '9:16 Tall' },
    { value: '4:3', label: '4:3 Standard' }, { value: '3:4', label: '3:4 Portrait' }, { value: '4:5', label: '4:5 Instagram' },
    { value: '3:2', label: '3:2 Photo' }, { value: '2:3', label: '2:3 Poster' }, { value: '21:9', label: '21:9 Ultra Wide' },
];
const MODELS = [
    { value: 'Nano Banana Pro', label: 'Nano Banana Pro' }, { value: 'FLUX Pro', label: 'FLUX Pro' },
    { value: 'FLUX Schnell', label: 'FLUX Schnell' }, { value: 'FLUX Dev', label: 'FLUX Dev' }, { value: 'DALL-E 3', label: 'DALL-E 3' },
];

export function PromptLibraryPage() {
    const [templates, setTemplates] = useState<PromptTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<TabType>('community');
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [sort, setSort] = useState<SortType>('popular');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [copied, setCopied] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<string | null>(null);

    // Create/Edit modal
    const [showCreate, setShowCreate] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<PromptTemplate | null>(null);
    const [createTitle, setCreateTitle] = useState('');
    const [createDesc, setCreateDesc] = useState('');
    const [createPrompt, setCreatePrompt] = useState('');
    const [createNegative, setCreateNegative] = useState('');
    const [createCategory, setCreateCategory] = useState('general');
    const [createTags, setCreateTags] = useState('');
    const [createPublic, setCreatePublic] = useState(false);
    const [createAR, setCreateAR] = useState('');
    const [createModel, setCreateModel] = useState('');
    const [createThumb, setCreateThumb] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => { loadTemplates(); }, [tab, search, category, sort]);

    const loadTemplates = async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (tab === 'mine') params.set('mine', 'true');
            if (tab === 'favorites') params.set('favorites', 'true');
            if (search) params.set('search', search);
            if (category) params.set('category', category);
            params.set('sort', sort);
            params.set('limit', '50');

            const res = await fetch(`/api/prompt-templates?${params}`);
            const data = await res.json();
            setTemplates(data.templates || []);
        } catch (e) {
            console.error('Failed to load templates:', e);
        } finally {
            setLoading(false);
        }
    };

    const handleCopy = (prompt: string, id: string) => {
        navigator.clipboard.writeText(prompt);
        setCopied(id);
        setTimeout(() => setCopied(null), 2000);
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Delete this template?')) return;
        setDeleting(id);
        try {
            await fetch(`/api/prompt-templates?id=${id}`, { method: 'DELETE' });
            setTemplates(prev => prev.filter(t => t.id !== id));
        } finally { setDeleting(null); }
    };

    const handleFavorite = async (id: string) => {
        try {
            const res = await fetch('/api/prompt-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'favorite', templateId: id }),
            });
            const data = await res.json();
            if (data.success) {
                setTemplates(prev => prev.map(t =>
                    t.id === id ? { ...t, isFavorited: data.favorited, likeCount: t.likeCount + (data.favorited ? 1 : -1) } : t
                ));
            }
        } catch (e) { console.error('Favorite failed:', e); }
    };

    const openEditModal = (t: PromptTemplate) => {
        setEditingTemplate(t);
        setCreateTitle(t.title);
        setCreateDesc(t.description || '');
        setCreatePrompt(t.prompt);
        setCreateNegative(t.negativePrompt || '');
        setCreateCategory(t.category);
        setCreateTags(t.tags.join(', '));
        setCreatePublic(t.isPublic);
        setCreateAR(t.aspectRatio || '');
        setCreateModel(t.recommendedModel || '');
        setCreateThumb(t.thumbnail || '');
        setShowCreate(true);
    };

    const resetModal = () => {
        setShowCreate(false);
        setEditingTemplate(null);
        setCreateTitle(''); setCreateDesc(''); setCreatePrompt(''); setCreateNegative('');
        setCreateCategory('general'); setCreateTags(''); setCreatePublic(false);
        setCreateAR(''); setCreateModel(''); setCreateThumb('');
    };

    const handleSave = async () => {
        if (!createTitle.trim() || !createPrompt.trim()) return;
        setSaving(true);
        try {
            const payload = {
                title: createTitle, description: createDesc || null, prompt: createPrompt,
                negativePrompt: createNegative || null, category: createCategory,
                tags: createTags ? createTags.split(',').map(t => t.trim()).filter(Boolean) : [],
                aspectRatio: createAR || null, recommendedModel: createModel || null,
                thumbnail: createThumb || null, isPublic: createPublic,
            };

            const res = editingTemplate
                ? await fetch('/api/prompt-templates', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: editingTemplate.id, ...payload }),
                })
                : await fetch('/api/prompt-templates', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });

            if (res.ok) {
                resetModal();
                loadTemplates();
            }
        } finally { setSaving(false); }
    };

    const highlightVars = (text: string) => text.split(/(\{\{\w+\}\})/).map((part, i) =>
        part.match(/^\{\{\w+\}\}$/)
            ? <span key={i} className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[11px]">{part}</span>
            : <span key={i}>{part}</span>
    );

    const tabConfig = [
        { key: 'community' as TabType, icon: Globe, label: 'Community' },
        { key: 'mine' as TabType, icon: Lock, label: 'My Templates' },
        { key: 'favorites' as TabType, icon: Heart, label: 'Favorites' },
    ];

    const sortConfig = [
        { key: 'popular' as SortType, icon: TrendingUp, label: 'Popular' },
        { key: 'newest' as SortType, icon: Clock, label: 'Newest' },
        { key: 'most-used' as SortType, icon: Zap, label: 'Most Used' },
        { key: 'most-liked' as SortType, icon: Heart, label: 'Most Liked' },
    ];

    return (
        <div className="h-full flex flex-col overflow-hidden relative">
            {/* Ambient */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[10%] left-[15%] w-[500px] h-[500px] bg-amber-600/[0.03] rounded-full blur-[180px]" />
                <div className="absolute bottom-[20%] right-[10%] w-[400px] h-[400px] bg-violet-500/[0.025] rounded-full blur-[150px]" />
            </div>

            {/* Header */}
            <div className="relative shrink-0 p-6 lg:p-8">
                <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl font-bold text-current tracking-tight">Prompt Library</h1>
                        <p className="text-neutral-500 mt-1 text-sm">Save, share, and reuse prompt templates</p>
                    </div>
                    <button onClick={() => setShowCreate(true)} className="group/btn relative flex items-center gap-2 px-5 py-2.5 rounded-xl overflow-hidden text-white text-sm font-semibold transition-all duration-300 hover:scale-[1.02]">
                        <div className="absolute inset-0 bg-gradient-to-r from-amber-500 to-orange-500 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                        <Plus className="w-4 h-4 relative z-10" /><span className="relative z-10">New Template</span>
                    </button>
                </div>
            </div>

            {/* Tabs + Search + Sort */}
            <div className="relative shrink-0 px-6 lg:px-8 py-4 flex flex-col lg:flex-row gap-3 items-start lg:items-center">
                <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.04] to-transparent" />
                {/* Tabs */}
                <div className="p-1 rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] flex gap-1">
                    {tabConfig.map(t => (
                        <button key={t.key} onClick={() => setTab(t.key)} className={`relative px-4 py-2 rounded-lg text-xs font-semibold transition-all duration-300 overflow-hidden flex items-center gap-1.5 ${tab === t.key ? 'bg-gradient-to-b from-white/[0.1] to-white/[0.04] text-white border border-white/[0.1] shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-300 border border-transparent'}`}>
                            {tab === t.key && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/30 to-transparent" />}
                            <t.icon className="w-3 h-3" />{t.label}
                        </button>
                    ))}
                </div>
                {/* Sort */}
                <div className="flex items-center gap-1.5 p-0.5 rounded-lg border border-white/[0.04] bg-white/[0.02]">
                    {sortConfig.map(s => (
                        <button key={s.key} onClick={() => setSort(s.key)} className={`px-2.5 py-1.5 rounded-md text-[10px] font-semibold transition-all flex items-center gap-1 ${sort === s.key ? 'bg-white/[0.08] text-white border border-white/[0.08]' : 'text-neutral-600 hover:text-neutral-400'}`}>
                            <s.icon className="w-2.5 h-2.5" />{s.label}
                        </button>
                    ))}
                </div>
                {/* Search + Category */}
                <div className="flex gap-2 ml-auto">
                    <div className="relative w-56">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-600" />
                        <input type="text" placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full bg-gradient-to-b from-white/[0.04] to-white/[0.01] border border-white/[0.06] rounded-xl py-2 pl-10 pr-4 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-violet-500/30 transition-all duration-300" />
                    </div>
                    <select value={category} onChange={(e) => setCategory(e.target.value)} className="bg-gradient-to-b from-white/[0.04] to-white/[0.01] border border-white/[0.06] rounded-xl px-3 py-2 text-xs text-neutral-400 focus:outline-none transition-all">
                        <option value="" className="bg-[#0a0a0e]">All</option>
                        {CATEGORIES.map(c => <option key={c} value={c} className="bg-[#0a0a0e]">{CAT_ICONS[c] || '📁'} {c.replace('_', ' ')}</option>)}
                    </select>
                </div>
            </div>

            {/* Grid */}
            <div className="relative flex-1 overflow-y-auto p-6 lg:p-8">
                {loading ? (
                    <div className="flex items-center justify-center h-40"><Loader2 className="w-8 h-8 text-amber-400 animate-spin" /></div>
                ) : templates.length === 0 ? (
                    <div className="text-center py-20">
                        <div className="relative w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.06] flex items-center justify-center">
                            <BookOpen className="w-7 h-7 text-neutral-600" />
                        </div>
                        <p className="text-neutral-500 text-sm">{tab === 'favorites' ? 'No favorites yet. Heart a template to save it here.' : tab === 'mine' ? 'No templates yet.' : 'No templates found.'}</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {templates.map(t => {
                            const isExpanded = expandedId === t.id;
                            const vars = (t.variables as string[]) || [];
                            return (
                                <div key={t.id} className="group relative rounded-2xl overflow-hidden border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 hover:shadow-[0_0_25px_-8px_rgba(245,158,11,0.15)]" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.035), rgba(255,255,255,0.008))' }}>
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

                                    {/* Thumbnail */}
                                    {t.thumbnail && (
                                        <div className="relative h-36 bg-black/30 border-b border-white/[0.04] overflow-hidden">
                                            <img src={t.thumbnail} alt="" className="w-full h-full object-cover opacity-70 group-hover:opacity-90 group-hover:scale-105 transition-all duration-500" />
                                            <div className="absolute inset-0 bg-gradient-to-t from-[rgba(8,8,12,0.9)] via-transparent to-transparent" />
                                            {/* Floating category badge */}
                                            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg text-[9px] uppercase tracking-widest font-bold bg-black/40 backdrop-blur-sm text-white/80 border border-white/10">
                                                {CAT_ICONS[t.category] || '📁'} {t.category.replace('_', ' ')}
                                            </span>
                                            {/* Favorite button on thumbnail */}
                                            <button onClick={() => handleFavorite(t.id)} className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-black/40 backdrop-blur-sm border border-white/10 hover:border-pink-500/30 transition-all">
                                                <Heart className={`w-3.5 h-3.5 ${t.isFavorited ? 'text-pink-400 fill-pink-400' : 'text-white/50 hover:text-pink-400'} transition-colors`} />
                                            </button>
                                        </div>
                                    )}

                                    <div className="p-4">
                                        {/* Title + Favorite */}
                                        <div className="flex items-start justify-between gap-2 mb-1.5">
                                            <div className="flex-1 min-w-0">
                                                <h3 className="font-semibold text-white text-sm truncate group-hover:text-amber-200 transition-colors">{t.title}</h3>
                                                {t.description && <p className="text-[11px] text-neutral-500 mt-0.5 line-clamp-2">{t.description}</p>}
                                            </div>
                                            {!t.thumbnail && (
                                                <button onClick={() => handleFavorite(t.id)} className="p-1.5 rounded-lg hover:bg-white/[0.06] transition-all flex-shrink-0">
                                                    <Heart className={`w-3.5 h-3.5 ${t.isFavorited ? 'text-pink-400 fill-pink-400' : 'text-neutral-600 hover:text-pink-400'} transition-colors`} />
                                                </button>
                                            )}
                                        </div>

                                        {/* Author */}
                                        {t.user?.displayName && (
                                            <div className="flex items-center gap-1.5 mb-2">
                                                {t.user.avatarUrl ? (
                                                    <img src={t.user.avatarUrl} className="w-4 h-4 rounded-full" alt="" />
                                                ) : (
                                                    <div className="w-4 h-4 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-[7px] text-white font-bold">{(t.user.displayName || '?')[0]}</div>
                                                )}
                                                <span className="text-[10px] text-neutral-600">{t.user.displayName}</span>
                                            </div>
                                        )}

                                        {/* Tags */}
                                        {t.tags.length > 0 && (
                                            <div className="flex flex-wrap gap-1 mb-2.5">
                                                {t.tags.slice(0, 4).map((tag, i) => (
                                                    <span key={i} className="px-1.5 py-0.5 rounded text-[9px] bg-white/[0.04] border border-white/[0.06] text-neutral-500 hover:text-white hover:border-white/[0.12] cursor-pointer transition-all" onClick={() => setSearch(tag)}>#{tag}</span>
                                                ))}
                                                {t.tags.length > 4 && <span className="text-[9px] text-neutral-700">+{t.tags.length - 4}</span>}
                                            </div>
                                        )}

                                        {/* Meta row */}
                                        <div className="flex items-center gap-2 flex-wrap mb-2.5">
                                            {!t.thumbnail && <span className="px-2 py-0.5 rounded text-[9px] uppercase tracking-widest font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">{t.category.replace('_', ' ')}</span>}
                                            {vars.length > 0 && <span className="px-2 py-0.5 rounded text-[9px] text-violet-400 bg-violet-500/10 border border-violet-500/20 font-medium">{vars.length} var{vars.length !== 1 ? 's' : ''}</span>}
                                            {t.isPublic ? <Globe className="w-3 h-3 text-cyan-400/50" /> : <Lock className="w-3 h-3 text-neutral-700" />}
                                            <div className="ml-auto flex items-center gap-3 text-[10px] text-neutral-600">
                                                <span className="flex items-center gap-1"><Zap className="w-2.5 h-2.5" />{t.useCount}</span>
                                                <span className="flex items-center gap-1"><Heart className="w-2.5 h-2.5" />{t.likeCount}</span>
                                            </div>
                                        </div>

                                        {/* Prompt preview */}
                                        <div className={`relative rounded-lg bg-black/30 border border-white/[0.04] p-3 text-[11px] text-neutral-400 leading-relaxed font-mono ${isExpanded ? 'max-h-60 overflow-y-auto' : 'max-h-20 overflow-hidden'}`}>
                                            {highlightVars(t.prompt)}
                                            {!isExpanded && <div className="absolute bottom-0 inset-x-0 h-8 bg-gradient-to-t from-[rgba(10,10,14,0.95)] to-transparent" />}
                                        </div>

                                        {/* Variable badges */}
                                        {vars.length > 0 && (
                                            <div className="flex flex-wrap gap-1 mt-2">
                                                {vars.map((v, i) => (
                                                    <span key={i} className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400/70 text-[9px] font-bold border border-amber-500/15">{`{{${v}}}`}</span>
                                                ))}
                                            </div>
                                        )}

                                        {/* Actions */}
                                        <div className="flex items-center gap-2 mt-3">
                                            <button onClick={() => setExpandedId(isExpanded ? null : t.id)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] text-neutral-400 hover:text-white transition-all bg-gradient-to-b from-white/[0.04] to-white/[0.01] border border-white/[0.06] hover:border-white/[0.12]">
                                                <Eye className="w-3 h-3" /> {isExpanded ? 'Less' : 'More'}
                                            </button>
                                            <button onClick={() => handleCopy(t.prompt, t.id)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] text-neutral-400 hover:text-white transition-all bg-gradient-to-b from-white/[0.04] to-white/[0.01] border border-white/[0.06] hover:border-white/[0.12]">
                                                {copied === t.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />} {copied === t.id ? 'Copied' : 'Copy'}
                                            </button>
                                            {tab === 'mine' && (
                                                <div className="flex items-center gap-1.5 ml-auto">
                                                    <button onClick={() => openEditModal(t)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] text-violet-400/60 hover:text-violet-400 transition-all bg-violet-500/5 border border-violet-500/10 hover:border-violet-500/20">
                                                        <Edit3 className="w-3 h-3" /> Edit
                                                    </button>
                                                    <button onClick={() => handleDelete(t.id)} disabled={deleting === t.id} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] text-red-400/60 hover:text-red-400 transition-all bg-red-500/5 border border-red-500/10 hover:border-red-500/20 disabled:opacity-50">
                                                        {deleting === t.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        {/* Expanded details */}
                                        {isExpanded && (
                                            <div className="mt-3 pt-3 border-t border-white/[0.04] space-y-2">
                                                {t.negativePrompt && (
                                                    <div>
                                                        <p className="text-[9px] text-neutral-600 uppercase tracking-widest font-semibold mb-1">Negative Prompt</p>
                                                        <p className="text-[11px] text-neutral-500 font-mono">{t.negativePrompt}</p>
                                                    </div>
                                                )}
                                                <div className="flex gap-2 flex-wrap">
                                                    {t.aspectRatio && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9px] font-bold bg-white/[0.04] border border-white/[0.06] text-neutral-400">
                                                            <span className={`inline-block border border-neutral-600 rounded-sm ${t.aspectRatio === '1:1' ? 'w-2.5 h-2.5' : t.aspectRatio.includes('16') ? 'w-3.5 h-2' : 'w-2 h-3'}`} />
                                                            {t.aspectRatio}
                                                        </span>
                                                    )}
                                                    {t.recommendedModel && (
                                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9px] font-bold border ${t.recommendedModel.toLowerCase().includes('nano') ? 'bg-violet-500/10 border-violet-500/20 text-violet-400' : 'bg-white/[0.04] border-white/[0.06] text-neutral-400'}`}>
                                                            <Zap className="w-2.5 h-2.5" />{t.recommendedModel}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Create Modal */}
            {showCreate && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={resetModal}>
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-2xl" />
                    <div className="relative w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-white/[0.08] backdrop-blur-3xl p-6 space-y-4" style={{ background: 'linear-gradient(to bottom, rgba(14,14,20,0.97), rgba(8,8,12,0.97))' }} onClick={e => e.stopPropagation()}>
                        <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${editingTemplate ? 'via-violet-400/20' : 'via-amber-400/20'} to-transparent`} />
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className={`relative p-1.5 rounded-lg bg-gradient-to-br ${editingTemplate ? 'from-violet-400 to-purple-500' : 'from-amber-400 to-orange-500'}`}>
                                    <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                    {editingTemplate ? <Edit3 className="w-3.5 h-3.5 text-white relative z-10" /> : <Plus className="w-3.5 h-3.5 text-white relative z-10" />}
                                </div>
                                <h3 className="text-lg font-bold text-white">{editingTemplate ? 'Edit Template' : 'New Template'}</h3>
                            </div>
                            <button onClick={resetModal} className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all"><X className="w-4 h-4 text-neutral-500" /></button>
                        </div>

                        <div>
                            <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Title *</label>
                            <input value={createTitle} onChange={e => setCreateTitle(e.target.value)} placeholder="e.g., Cinematic Portrait" className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500/30 transition-all" />
                        </div>

                        <div>
                            <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Description</label>
                            <input value={createDesc} onChange={e => setCreateDesc(e.target.value)} placeholder="Brief description of what this template creates" className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500/30 transition-all" />
                        </div>

                        <div>
                            <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Prompt Template *</label>
                            <p className="text-[10px] text-neutral-600 mb-2">Use {'{{VARIABLE}}'} for dynamic parts</p>
                            <textarea value={createPrompt} onChange={e => setCreatePrompt(e.target.value)} placeholder="A {{STYLE}} portrait of {{SUBJECT}}..." rows={5} className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500/30 transition-all resize-none font-mono" />
                        </div>

                        <div>
                            <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Negative Prompt</label>
                            <input value={createNegative} onChange={e => setCreateNegative(e.target.value)} placeholder="low quality, blurry..." className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500/30 transition-all" />
                        </div>

                        <div>
                            <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Thumbnail URL</label>
                            <input value={createThumb} onChange={e => setCreateThumb(e.target.value)} placeholder="https://... (paste an image URL)" className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500/30 transition-all" />
                            {createThumb && <img src={createThumb} alt="Preview" className="mt-2 w-full h-24 object-cover rounded-lg border border-white/[0.06] opacity-70" />}
                        </div>

                        <div>
                            <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Tags</label>
                            <input value={createTags} onChange={e => setCreateTags(e.target.value)} placeholder="portrait, cinematic, celebrity (comma-separated)" className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-amber-500/30 transition-all" />
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                            <div>
                                <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Category</label>
                                <select value={createCategory} onChange={e => setCreateCategory(e.target.value)} className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none transition-all">
                                    {CATEGORIES.map(c => <option key={c} value={c} className="bg-[#0a0a0e]">{CAT_ICONS[c]} {c.replace('_', ' ')}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Aspect Ratio</label>
                                <select value={createAR} onChange={e => setCreateAR(e.target.value)} className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none transition-all">
                                    <option value="" className="bg-[#0a0a0e]">Auto</option>
                                    {ASPECT_RATIOS.map(ar => <option key={ar.value} value={ar.value} className="bg-[#0a0a0e]">{ar.label}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-[10px] text-neutral-500 uppercase tracking-widest font-semibold mb-1.5 block">Model</label>
                                <select value={createModel} onChange={e => setCreateModel(e.target.value)} className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none transition-all">
                                    <option value="" className="bg-[#0a0a0e]">Auto</option>
                                    {MODELS.map(m => <option key={m.value} value={m.value} className="bg-[#0a0a0e]">{m.label}</option>)}
                                </select>
                            </div>
                        </div>

                        <label className="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" checked={createPublic} onChange={e => setCreatePublic(e.target.checked)} className="sr-only" />
                            <div className={`w-8 h-5 rounded-full transition-colors ${createPublic ? 'bg-amber-500' : 'bg-white/10'} relative`}>
                                <div className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${createPublic ? 'translate-x-3' : ''}`} />
                            </div>
                            <span className="text-xs text-neutral-400">{createPublic ? 'Public — visible to everyone' : 'Private — only you'}</span>
                        </label>

                        <button onClick={handleSave} disabled={!createTitle.trim() || !createPrompt.trim() || saving} className="group/btn relative w-full py-3 rounded-xl overflow-hidden text-white font-bold text-sm transition-all hover:scale-[1.01] disabled:opacity-50">
                            <div className={`absolute inset-0 bg-gradient-to-r ${editingTemplate ? 'from-violet-500 to-purple-600' : 'from-amber-500 to-orange-500'} opacity-80 group-hover/btn:opacity-100 transition-opacity`} />
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                            <span className="relative z-10 flex items-center justify-center gap-2">
                                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingTemplate ? <Check className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
                                {saving ? 'Saving...' : editingTemplate ? 'Save Changes' : 'Create Template'}
                            </span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
