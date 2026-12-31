'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
    Search, Filter, Grid3X3, List, Plus, Play, Copy, Eye, Heart,
    Sparkles, Wand2, Image as ImageIcon, Zap, Settings, ChevronDown,
    User, Clock, TrendingUp, X, ExternalLink
} from 'lucide-react';
import Image from 'next/image';

interface Template {
    id: string;
    title: string;
    description: string | null;
    thumbnailUrl: string | null;
    thumbnailType: 'image' | 'video';
    isPublic: boolean;
    category: string;
    tags: string[];
    usageCount: number;
    createdAt: string;
    user: {
        id: string;
        displayName: string | null;
        avatarUrl: string | null;
    };
    workflow: {
        id: string;
        name: string;
        nodes: any;
    };
}

const CATEGORIES = [
    { id: 'all', label: 'All Templates', icon: Grid3X3 },
    { id: 'generation', label: 'Image Generation', icon: ImageIcon },
    { id: 'editing', label: 'Image Editing', icon: Wand2 },
    { id: 'enhancement', label: 'Enhancement', icon: Sparkles },
    { id: 'automation', label: 'Automation', icon: Zap },
    { id: 'general', label: 'General', icon: Settings },
];

export default function TemplatesPage() {
    const router = useRouter();
    const [templates, setTemplates] = useState<Template[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('all');
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
    const [showMine, setShowMine] = useState(false);
    const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
    const [cloning, setCloning] = useState<string | null>(null);
    // Category pills start collapsed on mobile; desktop shows them via md:flex override.
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

    useEffect(() => {
        loadTemplates();
    }, [category, search, showMine]);

    const loadTemplates = async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (category !== 'all') params.set('category', category);
            if (search) params.set('search', search);
            if (showMine) params.set('mine', 'true');

            const res = await fetch(`/api/templates?${params}`);
            if (res.ok) {
                const data = await res.json();
                setTemplates(data.templates || []);
            }
        } catch (error) {
            console.error('Failed to load templates:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleClone = async (template: Template) => {
        setCloning(template.id);
        try {
            const res = await fetch(`/api/templates/${template.id}/clone`, { method: 'POST' });
            if (res.ok) {
                const data = await res.json();
                router.push(`/workflows?id=${data.workflow.id}`);
            } else {
                alert('Failed to clone template');
            }
        } catch (error) {
            console.error('Clone failed:', error);
            alert('Failed to clone template');
        } finally {
            setCloning(null);
        }
    };

    const getNodeCount = (nodes: any) => {
        try {
            return Array.isArray(nodes) ? nodes.length : Object.keys(nodes || {}).length;
        } catch {
            return 0;
        }
    };

    return (
        <div className="min-h-screen bg-black text-white">
            {/* Header — compact on mobile */}
            <div className="sticky top-0 z-10 bg-black/80 backdrop-blur-xl border-b border-white/10">
                <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 sm:py-4">
                    <div className="flex items-center justify-between mb-2 sm:mb-4 gap-2">
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-2xl font-bold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent truncate">
                                Workflow Templates
                            </h1>
                            <p className="hidden sm:block text-sm text-neutral-400">
                                Discover and clone community workflows
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                            <button
                                onClick={() => setShowMine(!showMine)}
                                className={`px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
                                    showMine
                                        ? 'bg-purple-600 text-white'
                                        : 'bg-white/5 text-neutral-400 hover:bg-white/10'
                                }`}
                            >
                                <span className="sm:hidden">Mine</span>
                                <span className="hidden sm:inline">My Templates</span>
                            </button>
                            <button
                                onClick={() => router.push('/workflows')}
                                className="px-2.5 sm:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg text-xs sm:text-sm font-medium hover:opacity-90 whitespace-nowrap"
                            >
                                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 inline sm:mr-1" />
                                <span className="hidden sm:inline">Create Workflow</span>
                                <span className="sm:hidden">New</span>
                            </button>
                        </div>
                    </div>

                    {/* Search row */}
                    <div className="flex items-center gap-2 sm:gap-4">
                        <div className="relative flex-1 sm:max-w-md">
                            <Search className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 sm:w-4 sm:h-4 text-neutral-500" />
                            <input
                                type="text"
                                placeholder="Search templates…"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full pl-8 sm:pl-10 pr-3 sm:pr-4 py-1.5 sm:py-2 bg-white/5 border border-white/10 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                            />
                        </div>

                        {/* Mobile filter toggle — collapsed by default */}
                        <button
                            onClick={() => setMobileFiltersOpen((o) => !o)}
                            className={`md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap border ${
                                category !== 'all' || mobileFiltersOpen
                                    ? 'bg-purple-600/20 text-purple-300 border-purple-500/30'
                                    : 'bg-white/5 text-neutral-400 border-white/10 hover:bg-white/10'
                            }`}
                        >
                            <Filter className="w-3.5 h-3.5" />
                            {category === 'all' ? 'Filter' : CATEGORIES.find((c) => c.id === category)?.label?.split(' ')[0] || 'Filter'}
                            <ChevronDown className={`w-3 h-3 transition-transform ${mobileFiltersOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {/* Desktop category pills — always visible on md+ */}
                        <div className="hidden md:flex items-center gap-1 bg-white/5 rounded-lg p-1">
                            {CATEGORIES.map((cat) => (
                                <button
                                    key={cat.id}
                                    onClick={() => setCategory(cat.id)}
                                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 ${
                                        category === cat.id
                                            ? 'bg-purple-600 text-white'
                                            : 'text-neutral-400 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    <cat.icon className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">{cat.label}</span>
                                </button>
                            ))}
                        </div>

                        {/* View mode toggle — hidden on mobile to save space */}
                        <div className="hidden sm:flex items-center gap-1 bg-white/5 rounded-lg p-1">
                            <button
                                onClick={() => setViewMode('grid')}
                                className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white/10' : ''}`}
                            >
                                <Grid3X3 className="w-4 h-4" />
                            </button>
                            <button
                                onClick={() => setViewMode('list')}
                                className={`p-1.5 rounded ${viewMode === 'list' ? 'bg-white/10' : ''}`}
                            >
                                <List className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* Collapsible category pills — only on mobile when toggled */}
                    {mobileFiltersOpen && (
                        <div className="md:hidden mt-2 -mx-1 overflow-x-auto">
                            <div className="flex items-center gap-1 bg-white/5 rounded-lg p-1 w-max min-w-full">
                                {CATEGORIES.map((cat) => (
                                    <button
                                        key={cat.id}
                                        onClick={() => { setCategory(cat.id); setMobileFiltersOpen(false); }}
                                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
                                            category === cat.id
                                                ? 'bg-purple-600 text-white'
                                                : 'text-neutral-400 hover:text-white hover:bg-white/5'
                                        }`}
                                    >
                                        <cat.icon className="w-3.5 h-3.5" />
                                        {cat.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Templates Grid */}
            <div className="max-w-7xl mx-auto px-4 py-8">
                {loading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {[...Array(8)].map((_, i) => (
                            <div key={i} className="bg-white/5 rounded-xl h-64 animate-pulse" />
                        ))}
                    </div>
                ) : templates.length === 0 ? (
                    <div className="text-center py-20">
                        <Sparkles className="w-12 h-12 mx-auto text-neutral-600 mb-4" />
                        <h3 className="text-lg font-medium text-neutral-400">No templates found</h3>
                        <p className="text-sm text-neutral-500 mt-1">
                            {showMine ? 'Create your first template by publishing a workflow!' : 'Be the first to share a template!'}
                        </p>
                    </div>
                ) : (
                    <div className={viewMode === 'grid' 
                        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
                        : 'flex flex-col gap-3'
                    }>
                        {templates.map((template) => (
                            <div
                                key={template.id}
                                className={`group bg-white/5 border border-white/10 rounded-xl overflow-hidden hover:border-purple-500/50 transition-all cursor-pointer ${
                                    viewMode === 'list' ? 'flex items-center' : ''
                                }`}
                                onClick={() => setSelectedTemplate(template)}
                            >
                                {/* Thumbnail */}
                                <div className={`relative ${viewMode === 'list' ? 'w-32 h-20 flex-shrink-0' : 'aspect-video'}`}>
                                    {template.thumbnailUrl ? (
                                        template.thumbnailType === 'video' ? (
                                            <video
                                                src={template.thumbnailUrl}
                                                className="w-full h-full object-cover"
                                                muted
                                                loop
                                                onMouseEnter={(e) => { e.currentTarget.play().catch(() => {}); }}
                                                onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                                            />
                                        ) : (
                                            <Image
                                                src={template.thumbnailUrl}
                                                alt={template.title}
                                                fill
                                                className="object-cover"
                                            />
                                        )
                                    ) : (
                                        <div className="w-full h-full bg-gradient-to-br from-purple-900/50 to-pink-900/50 flex items-center justify-center">
                                            <Sparkles className="w-8 h-8 text-purple-400/50" />
                                        </div>
                                    )}
                                    
                                    {/* Overlay on hover */}
                                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                        <button
                                            onClick={(e) => { e.stopPropagation(); handleClone(template); }}
                                            disabled={cloning === template.id}
                                            className="px-3 py-1.5 bg-purple-600 rounded-lg text-xs font-medium flex items-center gap-1 hover:bg-purple-500 disabled:opacity-50"
                                        >
                                            <Copy className="w-3.5 h-3.5" />
                                            {cloning === template.id ? 'Cloning...' : 'Clone'}
                                        </button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setSelectedTemplate(template); }}
                                            className="px-3 py-1.5 bg-white/10 rounded-lg text-xs font-medium flex items-center gap-1 hover:bg-white/20"
                                        >
                                            <Eye className="w-3.5 h-3.5" />
                                            Preview
                                        </button>
                                    </div>
                                </div>

                                {/* Info */}
                                <div className={`p-3 ${viewMode === 'list' ? 'flex-1 flex items-center justify-between' : ''}`}>
                                    <div>
                                        <h3 className="font-medium text-sm line-clamp-1">{template.title}</h3>
                                        {template.description && viewMode === 'grid' && (
                                            <p className="text-xs text-neutral-400 line-clamp-2 mt-1">{template.description}</p>
                                        )}
                                    </div>
                                    
                                    <div className={`flex items-center gap-3 text-xs text-neutral-500 ${viewMode === 'grid' ? 'mt-2' : ''}`}>
                                        <span className="flex items-center gap-1">
                                            <User className="w-3 h-3" />
                                            {template.user.displayName || 'Anonymous'}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <Copy className="w-3 h-3" />
                                            {template.usageCount}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <Zap className="w-3 h-3" />
                                            {getNodeCount(template.workflow.nodes)} nodes
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Template Detail Modal */}
            {selectedTemplate && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80" onClick={() => setSelectedTemplate(null)}>
                    <div className="bg-neutral-900 border border-white/10 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
                        {/* Thumbnail */}
                        <div className="relative aspect-video">
                            {selectedTemplate.thumbnailUrl ? (
                                selectedTemplate.thumbnailType === 'video' ? (
                                    <video src={selectedTemplate.thumbnailUrl} className="w-full h-full object-cover" controls />
                                ) : (
                                    <Image src={selectedTemplate.thumbnailUrl} alt={selectedTemplate.title} fill className="object-cover" />
                                )
                            ) : (
                                <div className="w-full h-full bg-gradient-to-br from-purple-900/50 to-pink-900/50 flex items-center justify-center">
                                    <Sparkles className="w-16 h-16 text-purple-400/50" />
                                </div>
                            )}
                            <button
                                onClick={() => setSelectedTemplate(null)}
                                className="absolute top-4 right-4 p-2 bg-black/50 rounded-full hover:bg-black/70"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6">
                            <div className="flex items-start justify-between mb-4">
                                <div>
                                    <h2 className="text-xl font-bold">{selectedTemplate.title}</h2>
                                    <div className="flex items-center gap-2 mt-1 text-sm text-neutral-400">
                                        <span>by {selectedTemplate.user.displayName || 'Anonymous'}</span>
                                        <span>•</span>
                                        <span>{selectedTemplate.usageCount} uses</span>
                                        <span>•</span>
                                        <span>{getNodeCount(selectedTemplate.workflow.nodes)} nodes</span>
                                    </div>
                                </div>
                                <span className="px-2 py-1 bg-purple-500/20 text-purple-300 rounded text-xs capitalize">
                                    {selectedTemplate.category}
                                </span>
                            </div>

                            {selectedTemplate.description && (
                                <p className="text-neutral-300 mb-4">{selectedTemplate.description}</p>
                            )}

                            {selectedTemplate.tags.length > 0 && (
                                <div className="flex flex-wrap gap-2 mb-6">
                                    {selectedTemplate.tags.map((tag) => (
                                        <span key={tag} className="px-2 py-0.5 bg-white/5 rounded text-xs text-neutral-400">
                                            #{tag}
                                        </span>
                                    ))}
                                </div>
                            )}

                            <div className="flex gap-3">
                                <button
                                    onClick={() => handleClone(selectedTemplate)}
                                    disabled={cloning === selectedTemplate.id}
                                    className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl font-medium flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50"
                                >
                                    <Copy className="w-4 h-4" />
                                    {cloning === selectedTemplate.id ? 'Cloning...' : 'Clone to My Workflows'}
                                </button>
                                <button
                                    onClick={() => window.open(`/workflows?preview=${selectedTemplate.workflow.id}`, '_blank')}
                                    className="px-4 py-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 flex items-center gap-2"
                                >
                                    <ExternalLink className="w-4 h-4" />
                                    Preview
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
