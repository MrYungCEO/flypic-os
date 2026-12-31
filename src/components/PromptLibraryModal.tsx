'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { X, Search, Sparkles, Folder, Copy, Check, Heart, Users, User, Star } from 'lucide-react';

interface PromptTemplate {
    id: string;
    title: string;
    prompt: string;
    description: string | null;
    negativePrompt: string | null;
    thumbnail: string | null;
    category: string;
    tags: string[];
    aspectRatio: string | null;
    recommendedModel: string | null;
    isPublic: boolean;
    useCount: number;
    likeCount: number;
    isFavorited: boolean;
    user?: { displayName: string | null; avatarUrl: string | null };
}

interface PromptLibraryModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSelectPrompt: (prompt: string) => void;
}

const CATEGORIES = [
    { id: 'all', name: 'All', icon: '✦' },
    { id: 'general', name: 'General', icon: '🎨' },
    { id: 'portrait', name: 'Portrait', icon: '👤' },
    { id: 'product', name: 'Product', icon: '📦' },
    { id: 'social_media', name: 'Social Media', icon: '📱' },
    { id: 'landscape', name: 'Landscape', icon: '🌄' },
    { id: 'anime', name: 'Anime', icon: '✨' },
    { id: 'abstract', name: 'Abstract', icon: '🔮' },
    { id: 'editorial', name: 'Editorial', icon: '📰' },
    { id: 'branding', name: 'Branding', icon: '💎' },
];

type Tab = 'community' | 'mine' | 'favorites';

export const PromptLibraryModal: React.FC<PromptLibraryModalProps> = ({ isOpen, onClose, onSelectPrompt }) => {
    const [templates, setTemplates] = useState<PromptTemplate[]>([]);
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [activeTab, setActiveTab] = useState<Tab>('community');
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(true);
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const fetchTemplates = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (searchQuery) params.set('search', searchQuery);
            if (selectedCategory !== 'all') params.set('category', selectedCategory);
            if (activeTab === 'mine') params.set('mine', 'true');
            if (activeTab === 'favorites') params.set('favorites', 'true');
            params.set('sort', 'popular');
            params.set('limit', '50');

            const res = await fetch(`/api/prompt-templates?${params}`);
            const data = await res.json();
            if (data.templates) {
                setTemplates(data.templates);
            }
        } catch (err) {
            console.error("Failed to fetch prompt templates", err);
        } finally {
            setLoading(false);
        }
    }, [searchQuery, selectedCategory, activeTab]);

    useEffect(() => {
        if (isOpen) fetchTemplates();
    }, [isOpen, fetchTemplates]);

    const handleCopy = (e: React.MouseEvent, text: string, id: string) => {
        e.stopPropagation();
        navigator.clipboard.writeText(text);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
    };

    const handleFavorite = async (e: React.MouseEvent, templateId: string) => {
        e.stopPropagation();
        try {
            await fetch('/api/prompt-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'favorite', templateId }),
            });
            setTemplates(prev => prev.map(t =>
                t.id === templateId
                    ? { ...t, isFavorited: !t.isFavorited, likeCount: t.isFavorited ? t.likeCount - 1 : t.likeCount + 1 }
                    : t
            ));
        } catch {}
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-5xl h-[80vh] bg-[#0a0a0a] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
                {/* Header */}
                <div className="flex items-center justify-between p-4 sm:p-6 border-b border-white/5 bg-black/20">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-purple-500/10 rounded-lg text-purple-400">
                            <BookOpenIcon className="w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-white">Prompt Library</h2>
                            <p className="text-xs text-neutral-400">Browse and use community prompts</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors text-neutral-400 hover:text-white">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Tabs + Search */}
                <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-white/5 bg-black/10 space-y-3">
                    <div className="flex items-center gap-4">
                        {/* Tabs */}
                        <div className="flex gap-1 bg-white/5 rounded-lg p-0.5">
                            {([
                                { id: 'community' as Tab, label: 'Community', icon: <Users className="w-3.5 h-3.5" /> },
                                { id: 'mine' as Tab, label: 'My Prompts', icon: <User className="w-3.5 h-3.5" /> },
                                { id: 'favorites' as Tab, label: 'Favorites', icon: <Star className="w-3.5 h-3.5" /> },
                            ]).map(tab => (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                                        activeTab === tab.id
                                            ? 'bg-purple-500/20 text-purple-300'
                                            : 'text-neutral-400 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    {tab.icon}
                                    <span className="hidden sm:inline">{tab.label}</span>
                                </button>
                            ))}
                        </div>
                        {/* Search */}
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                            <input
                                type="text"
                                placeholder="Search prompts..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full bg-white/5 border border-white/10 rounded-lg py-2 pl-9 pr-3 text-sm text-white focus:outline-none focus:border-purple-500/50 transition-colors"
                            />
                        </div>
                    </div>
                    {/* Category pills */}
                    <div className="flex gap-1.5 overflow-x-auto scrollbar-styled pb-1">
                        {CATEGORIES.map(cat => (
                            <button
                                key={cat.id}
                                onClick={() => setSelectedCategory(cat.id)}
                                className={`flex-shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                                    selectedCategory === cat.id
                                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                        : 'bg-white/5 text-neutral-400 border border-white/10 hover:bg-white/10'
                                }`}
                            >
                                {cat.icon} {cat.name}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Grid */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 scrollbar-styled">
                    {loading ? (
                        <div className="flex items-center justify-center h-full">
                            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-purple-500" />
                        </div>
                    ) : templates.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-neutral-500">
                            <Folder className="w-12 h-12 mb-4 opacity-20" />
                            <p>{activeTab === 'mine' ? 'No prompts yet — create one in the Prompt Library page' : 'No prompts found'}</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {templates.map((t) => (
                                <div
                                    key={t.id}
                                    className="group relative bg-white/5 border border-white/5 hover:border-purple-500/30 rounded-xl p-4 transition-all duration-300 hover:bg-white/[0.07] hover:-translate-y-1 hover:shadow-xl cursor-pointer flex flex-col"
                                    onClick={() => { onSelectPrompt(t.prompt); onClose(); }}
                                >
                                    {/* Thumbnail */}
                                    {t.thumbnail && (
                                        <div className="w-full h-24 rounded-lg overflow-hidden mb-3 bg-white/5">
                                            <img src={t.thumbnail} alt="" className="w-full h-full object-cover" />
                                        </div>
                                    )}
                                    <div className="flex items-start justify-between mb-2">
                                        <h3 className="font-semibold text-white group-hover:text-purple-300 transition-colors line-clamp-1 pr-8 text-sm">{t.title}</h3>
                                        <div className="absolute top-4 right-4 flex gap-1">
                                            <button
                                                onClick={(e) => handleFavorite(e, t.id)}
                                                className={`p-1.5 rounded-lg transition-colors ${
                                                    t.isFavorited
                                                        ? 'bg-pink-500/20 text-pink-400'
                                                        : 'bg-black/20 hover:bg-pink-500/20 text-neutral-400 hover:text-pink-300 opacity-0 group-hover:opacity-100'
                                                }`}
                                                title="Favorite"
                                            >
                                                <Heart className="w-3.5 h-3.5" fill={t.isFavorited ? 'currentColor' : 'none'} />
                                            </button>
                                            <button
                                                onClick={(e) => handleCopy(e, t.prompt, t.id)}
                                                className="p-1.5 rounded-lg bg-black/20 hover:bg-purple-500/20 text-neutral-400 hover:text-purple-300 transition-colors opacity-0 group-hover:opacity-100"
                                                title="Copy"
                                            >
                                                {copiedId === t.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                            </button>
                                        </div>
                                    </div>
                                    <p className="text-xs text-neutral-300 mb-3 line-clamp-3 leading-relaxed flex-1 opacity-80 group-hover:opacity-100 font-light">
                                        {t.prompt}
                                    </p>
                                    <div className="mt-auto pt-2 border-t border-white/5 flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            {t.tags.slice(0, 2).map(tag => (
                                                <span key={tag} className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/5 text-neutral-500">{tag}</span>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-2 text-[10px] text-neutral-600">
                                            {t.likeCount > 0 && (
                                                <span className="flex items-center gap-0.5">
                                                    <Heart className="w-3 h-3" /> {t.likeCount}
                                                </span>
                                            )}
                                            {t.useCount > 0 && (
                                                <span>{t.useCount} uses</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

function BookOpenIcon(props: any) {
    return (
        <svg
            {...props}
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </svg>
    );
}
