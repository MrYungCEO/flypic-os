'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { History, Loader2, Image as ImageIcon, Trash2, Download, ExternalLink, Search, Grid, List, Sparkles, RefreshCw } from 'lucide-react';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import { PhotoViewer, PhotoViewerImage, type QuickAction } from './ui/PhotoViewer';
import { useHistoryHighlight } from '@/lib/agent-autonomy/history-highlight';
import { FeedVideo } from './gallery/FeedVideo';
import { RetryImg } from './gallery/RetryImg';
import { generationToMeta, type Generation as FeedGeneration } from './HistoryMasonryPreview';
import { describeModel, formatPlayback, formatRelativeTime } from '@/lib/generation-meta';
import { Play } from 'lucide-react';

type Generation = FeedGeneration;

interface HistoryPageProps {
    theme?: Theme;
    /** Reuse an item in the studio (edit / start frame …). Omitted on flypic.ai's own history page. */
    onQuickAction?: (action: QuickAction) => void;
}

export function HistoryPage({ theme = DEFAULT_THEME, onQuickAction }: HistoryPageProps) {
    const [generations, setGenerations] = useState<Generation[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [selectedImage, setSelectedImage] = useState<Generation | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
    const [hasMore, setHasMore] = useState(true);
    const [nextCursor, setNextCursor] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const [mediaById, setMediaById] = useState<Record<string, { durationSec: number; width: number; height: number }>>({});

    const loadMoreRef = useRef<HTMLDivElement>(null);
    const observerRef = useRef<IntersectionObserver | null>(null);

    const fetchHistory = useCallback(async (cursor?: string | null, append = false) => {
        try {
            if (append) {
                setIsLoadingMore(true);
            } else {
                setIsLoading(true);
            }
            setError(null);

            const params = new URLSearchParams({ limit: '24' });
            if (cursor) params.set('cursor', cursor);

            const res = await fetch(`/api/generations/history?${params}`);
            if (!res.ok) throw new Error('Failed to fetch');

            const data = await res.json();
            
            if (append) {
                setGenerations(prev => [...prev, ...(data.generations || [])]);
            } else {
                setGenerations(data.generations || []);
            }
            
            setHasMore(data.hasMore || false);
            setNextCursor(data.nextCursor || null);
        } catch (err) {
            console.error('Failed to fetch history:', err);
            setError('Failed to load history. Please try again.');
        } finally {
            setIsLoading(false);
            setIsLoadingMore(false);
        }
    }, []);

    // Initial load
    useEffect(() => {
        fetchHistory();
    }, [fetchHistory]);

    // Infinite scroll
    const loadMore = useCallback(() => {
        if (isLoadingMore || !hasMore || isLoading || !nextCursor) return;
        fetchHistory(nextCursor, true);
    }, [isLoadingMore, hasMore, isLoading, nextCursor, fetchHistory]);

    useEffect(() => {
        observerRef.current = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !isLoading && !isLoadingMore) {
                    loadMore();
                }
            },
            { threshold: 0.5 }
        );

        if (loadMoreRef.current) {
            observerRef.current.observe(loadMoreRef.current);
        }

        return () => {
            if (observerRef.current) {
                observerRef.current.disconnect();
            }
        };
    }, [loadMore, hasMore, isLoading, isLoadingMore]);

    const handleDelete = async (id: string) => {
        try {
            const res = await fetch(`/api/generations/${id}`, { method: 'DELETE' });
            if (res.ok) {
                setGenerations(prev => prev.filter(g => g.id !== id));
                if (selectedImage?.id === id) setSelectedImage(null);
            }
        } catch (error) {
            console.error('Failed to delete:', error);
        }
    };

    const handleCopyPrompt = (prompt: string) => {
        // Already copied in PhotoViewer, this is just for any additional handling
        console.log('Prompt copied:', prompt);
    };

    const handleShare = async (imageUrl: string) => {
        const shareData = {
            title: 'My AI Generation',
            text: selectedImage?.prompt ? `Created with prompt: "${selectedImage.prompt}"` : 'Check out this AI-generated image!',
            url: imageUrl,
        };

        if (navigator.share) {
            try {
                await navigator.share(shareData);
            } catch (err) {
                // User cancelled or share failed, fallback to clipboard
                navigator.clipboard.writeText(imageUrl);
            }
        } else {
            // Fallback: copy to clipboard
            navigator.clipboard.writeText(imageUrl);
        }
    };

    const filteredGenerations = generations.filter(g =>
        g.prompt?.toLowerCase().includes(searchQuery.toLowerCase())
    );

    // Autopilot integration — highlight + preview by generation id.
    useHistoryHighlight({
        source: 'history-page',
        onPreview: (generationId: string) => {
            const match = generations.find((g) => g.id === generationId);
            if (!match) return false;
            setSelectedImage(match);
            return true;
        },
    });

    if (isLoading && generations.length === 0) {
        return (
            <div className="flex items-center justify-center h-full min-h-[400px]">
                <div className="relative">
                    <div className="absolute inset-0 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 blur-xl opacity-50 animate-pulse" />
                    <div className="relative glass-card rounded-2xl p-8 flex flex-col items-center gap-4">
                        <Loader2 className="w-10 h-10 animate-spin text-purple-400" />
                        <p className="text-neutral-400 text-sm">Loading your creations...</p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-full space-y-6 pb-20">
            {/* Header - Glassmorphism HUD */}
            <div className="relative group px-4 sm:px-6 lg:px-8">
                <div className="absolute -inset-1 bg-gradient-to-r from-purple-500/20 via-pink-500/20 to-cyan-500/20 rounded-3xl blur-xl opacity-70 group-hover:opacity-100 transition-opacity" />
                
                <div className="relative glass-card rounded-2xl p-6">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-purple-500/10 rounded-full blur-[80px] -mr-32 -mt-32 pointer-events-none" />
                    
                    <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <div className="relative">
                                <div className="absolute inset-0 bg-gradient-to-br from-purple-500 to-pink-500 rounded-2xl blur-lg opacity-50" />
                                <div className={`relative p-3 rounded-2xl bg-gradient-to-br ${theme.uiColors.buttonGradient} shadow-lg shadow-purple-500/25 border border-white/10`}>
                                    <History className="w-6 h-6 text-white" />
                                </div>
                            </div>
                            <div>
                                <h1 className="text-2xl font-bold text-current flex items-center gap-2">
                                    Generation History
                                    <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400 font-medium">
                                        {generations.length}
                                    </span>
                                </h1>
                                <p className="text-sm text-neutral-500">Your AI-generated masterpieces</p>
                            </div>
                        </div>

                        {/* Search & Controls */}
                        <div className="flex items-center gap-3">
                            <div data-tour="history-search" className="relative group/search">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500 group-focus-within/search:text-purple-400 transition-colors" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Search prompts..."
                                    className="w-48 md:w-64 pl-10 pr-4 py-2.5 rounded-xl glass-card text-white placeholder-neutral-600 focus:border-purple-500/50 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all"
                                />
                            </div>

                            {/* Refresh button */}
                            <button
                                onClick={() => fetchHistory()}
                                disabled={isLoading}
                                className="p-2.5 rounded-xl glass-button text-neutral-400 hover:text-white transition-all disabled:opacity-50"
                            >
                                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                            </button>

                            {/* View Toggle */}
                            <div data-tour="history-filters" className="flex rounded-xl glass-card p-1">
                                <button
                                    onClick={() => setViewMode('grid')}
                                    className={`p-2 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-purple-500/20 text-purple-400' : 'text-neutral-500 hover:text-white'}`}
                                >
                                    <Grid className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={() => setViewMode('list')}
                                    className={`p-2 rounded-lg transition-all ${viewMode === 'list' ? 'bg-purple-500/20 text-purple-400' : 'text-neutral-500 hover:text-white'}`}
                                >
                                    <List className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Error State */}
            {error && (
                <div className="glass-card rounded-2xl p-4 border-red-500/30 bg-red-500/10">
                    <p className="text-red-400 text-sm">{error}</p>
                    <button 
                        onClick={() => fetchHistory()}
                        className="mt-2 text-sm text-purple-400 hover:text-purple-300"
                    >
                        Try again
                    </button>
                </div>
            )}

            {filteredGenerations.length === 0 && !isLoading ? (
                <div className="glass-card rounded-3xl p-12 text-center">
                    <div className="relative inline-flex mb-6">
                        <div className="absolute inset-0 bg-purple-500/20 rounded-full blur-xl" />
                        <div className="relative w-20 h-20 rounded-full glass-card flex items-center justify-center">
                            <ImageIcon className="w-10 h-10 text-neutral-600" />
                        </div>
                    </div>
                    <h3 className="text-xl font-semibold text-current mb-2">
                        {searchQuery ? 'No matching results' : 'No generations yet'}
                    </h3>
                    <p className="text-neutral-500 max-w-sm mx-auto">
                        {searchQuery 
                            ? 'Try a different search term' 
                            : 'Start creating to see your masterpieces appear here'}
                    </p>
                </div>
            ) : (
                <>
                    {/* Masonry Grid */}
                    <div data-tour="history-gallery" className={`${
                        viewMode === 'grid'
                            ? 'columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-4 space-y-4'
                            : 'grid grid-cols-1 gap-4'
                    }`}>
                        {filteredGenerations.map((gen, idx) => (
                            <div
                                key={gen.id}
                                data-gen-id={gen.id}
                                data-kind={gen.type === 'video' ? 'video' : 'image'}
                                className="group relative animate-fade-in-up break-inside-avoid mb-4"
                                style={{ animationDelay: `${(idx % 12) * 50}ms` }}
                            >
                                {/* Hover glow */}
                                <div className="absolute -inset-1 rounded-2xl bg-gradient-to-br from-purple-500/30 to-pink-500/30 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                                
                                <div
                                    className={`relative rounded-2xl overflow-hidden glass-card hover:border-purple-500/50 transition-all duration-300 cursor-pointer group-hover:-translate-y-1 ${
                                        viewMode === 'list' ? 'flex gap-4 p-3' : ''
                                    }`}
                                    onClick={() => setSelectedImage(gen)}
                                    onMouseEnter={() => setHoveredId(gen.id)}
                                    onMouseLeave={() => setHoveredId(null)}
                                >
                                    {(() => {
                                        const isVideo = gen.type === 'video';
                                        const media = mediaById[gen.id];
                                        const w = gen.width || media?.width;
                                        const h = gen.height || media?.height;
                                        const box = viewMode === 'list'
                                            ? 'relative w-20 h-20 flex-shrink-0 rounded-xl overflow-hidden'
                                            : 'relative w-full overflow-hidden';
                                        const aspect = viewMode === 'grid'
                                            ? (w && h ? `${w} / ${h}` : gen.aspectRatio && /^\d+:\d+$/.test(gen.aspectRatio) ? gen.aspectRatio.replace(':', ' / ') : isVideo ? '16 / 9' : undefined)
                                            : undefined;
                                        return (
                                            <div className={box} style={{ aspectRatio: aspect }}>
                                                {isVideo ? (
                                                    <FeedVideo
                                                        src={gen.imageUrl}
                                                        active={hoveredId === gen.id}
                                                        hideBadge
                                                        className="absolute inset-0"
                                                        onMetadata={(info) => setMediaById((m) => (m[gen.id] ? m : { ...m, [gen.id]: info }))}
                                                    />
                                                ) : (
                                                    <RetryImg
                                                        src={gen.imageUrl}
                                                        alt={gen.prompt}
                                                        className={viewMode === 'list' || aspect ? 'absolute inset-0 w-full h-full object-cover' : 'w-full h-auto object-contain'}
                                                    />
                                                )}
                                                {isVideo && viewMode === 'grid' && (
                                                    <span className="pointer-events-none absolute left-2 top-2 z-10 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-md">
                                                        <Play className="h-2.5 w-2.5 fill-current" />
                                                        {formatPlayback(media?.durationSec) ?? 'Video'}
                                                    </span>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {viewMode === 'grid' && (
                                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                            <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-4">
                                                <p className="text-xs text-white/90 line-clamp-2 font-medium">{gen.prompt}</p>
                                                <div className="mt-1.5 flex items-center justify-between gap-2">
                                                    <span className="min-w-0 truncate text-[10px] font-semibold tracking-wide text-white/80">
                                                        {describeModel(gen.model, gen.modelName, gen.modelProvider)?.name ?? (gen.type === 'video' ? 'Video' : 'Image')}
                                                    </span>
                                                    <span className="flex-shrink-0 font-mono text-[10px] text-white/50">{formatRelativeTime(gen.createdAt)}</span>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {viewMode === 'list' && (
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm text-white font-medium line-clamp-2 mb-1">{gen.prompt}</p>
                                            <p className="text-xs text-neutral-500">
                                                {describeModel(gen.model, gen.modelName, gen.modelProvider)?.name ?? (gen.type === 'video' ? 'Video' : 'Image')}
                                                {' · '}{formatRelativeTime(gen.createdAt)}
                                            </p>
                                        </div>
                                    )}
                                    
                                    {/* Action buttons */}
                                    <div className={`absolute top-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300 ${viewMode === 'list' ? 'relative top-0 right-0' : ''}`}>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); handleDelete(gen.id); }}
                                            className="p-2 rounded-xl bg-red-500/80 hover:bg-red-500 text-white transition-all backdrop-blur-sm border border-red-400/30"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Load more trigger */}
                    {hasMore && (
                        <div ref={loadMoreRef} className="flex justify-center py-8">
                            {isLoadingMore && (
                                <div className="glass-card rounded-2xl px-6 py-3 flex items-center gap-3">
                                    <div className="relative w-5 h-5">
                                        <div className="absolute inset-0 rounded-full border-2 border-purple-500/30" />
                                        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-purple-500 animate-spin" />
                                    </div>
                                    <span className="text-sm text-neutral-400">Loading more...</span>
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}

            {/* Image Focus Modal - PhotoViewer */}
            <PhotoViewer
                images={selectedImage ? [{
                    id: selectedImage.id,
                    url: selectedImage.imageUrl,
                    prompt: selectedImage.prompt,
                    timestamp: new Date(selectedImage.createdAt).getTime(),
                    type: selectedImage.type === 'video' ? 'video' : 'image',
                    meta: { ...generationToMeta(selectedImage), playbackSec: mediaById[selectedImage.id]?.durationSec ?? null },
                }] : []}
                initialIndex={0}
                isOpen={!!selectedImage}
                onClose={() => setSelectedImage(null)}
                onDelete={() => selectedImage && handleDelete(selectedImage.id)}
                onCopyPrompt={handleCopyPrompt}
                onShare={handleShare}
                {...(onQuickAction ? { onQuickAction: (action: QuickAction) => { setSelectedImage(null); onQuickAction(action); }, showQuickActions: true } : {})}
                variant="history"
            />
        </div>
    );
}

export default HistoryPage;

