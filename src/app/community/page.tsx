'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
    Heart, 
    Download, 
    Loader2, 
    X, 
    Play, 
    Share2, 
    Flame, 
    Clock, 
    Sparkles,
    ChevronDown,
    Volume2,
    VolumeX,
    Signal,
    Users,
    Zap,
    Image as ImageIcon,
    Film,
    CheckSquare,
    Square,
    Grid
} from 'lucide-react';
import { useUser } from '@clerk/nextjs';
import ShareModal from '@/components/ui/ShareModal';

interface FeedItem {
    id: string;
    prompt: string;
    imageUrl: string;
    type: string;
    createdAt: string;
    likeCount: number;
    userId: string;
    width?: number | null;
    height?: number | null;
    aspectRatio?: string | null;
    user: {
        displayName: string | null;
        avatarUrl: string | null;
    };
    tags: { tag: string }[];
}

function feedItemAspectRatio(item: FeedItem): string | undefined {
    if (item.width && item.height && item.width > 0 && item.height > 0) {
        return `${item.width} / ${item.height}`;
    }
    if (item.aspectRatio && /^\d+:\d+$/.test(item.aspectRatio)) {
        return item.aspectRatio.replace(':', ' / ');
    }
    return undefined;
}

type SortType = 'recommended' | 'latest' | 'popular';
type MediaFilter = 'all' | 'image' | 'video';

export default function CommunityFeedPage() {
    const { user, isSignedIn } = useUser();
    const [items, setItems] = useState<FeedItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [cursor, setCursor] = useState<string | null>(null);
    const [hasMore, setHasMore] = useState(true);
    const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
    const [sort, setSort] = useState<SortType>('recommended');
    const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
    const [previewItem, setPreviewItem] = useState<FeedItem | null>(null);
    const [shareItemId, setShareItemId] = useState<string | null>(null);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [likingId, setLikingId] = useState<string | null>(null);
    const [muted, setMuted] = useState(true);
    
    // Multi-select state
    const [selectMode, setSelectMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isDownloading, setIsDownloading] = useState(false);
    
    const observerRef = useRef<IntersectionObserver | null>(null);
    const loadMoreRef = useRef<HTMLDivElement>(null);

    // Filter items based on media type
    const filteredItems = useMemo(() => {
        if (mediaFilter === 'all') return items;
        return items.filter(item => item.type === mediaFilter);
    }, [items, mediaFilter]);

    // Fetch feed items
    const fetchFeed = useCallback(async (reset = false) => {
        try {
            if (reset) {
                setLoading(true);
                setCursor(null);
            } else {
                setLoadingMore(true);
            }

            const params = new URLSearchParams({
                limit: '24',
                sort,
                ...(cursor && !reset ? { cursor } : {}),
            });

            const response = await fetch(`/api/community/feed?${params}`);
            const data = await response.json();

            if (reset) {
                setItems(data.items || []);
            } else {
                setItems((prev) => [...prev, ...(data.items || [])]);
            }
            
            setCursor(data.nextCursor);
            setHasMore(data.hasMore);

            // Fetch like status for these items
            if (isSignedIn && data.items?.length) {
                const ids = data.items.map((i: FeedItem) => i.id).join(',');
                const likesRes = await fetch(`/api/community/like?ids=${ids}`);
                const likesData = await likesRes.json();
                setLikedIds((prev) => new Set([...prev, ...likesData.likes]));
            }
        } catch (error) {
            console.error('Error fetching feed:', error);
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, [cursor, sort, isSignedIn]);

    // Initial load and sort change
    useEffect(() => {
        fetchFeed(true);
    }, [sort]);

    // Infinite scroll observer
    useEffect(() => {
        if (observerRef.current) observerRef.current.disconnect();

        observerRef.current = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
                    fetchFeed();
                }
            },
            { threshold: 0.1 }
        );

        if (loadMoreRef.current) {
            observerRef.current.observe(loadMoreRef.current);
        }

        return () => observerRef.current?.disconnect();
    }, [hasMore, loadingMore, loading, fetchFeed]);

    // Toggle like
    const toggleLike = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!isSignedIn) return;

        setLikingId(id);
        const wasLiked = likedIds.has(id);

        // Optimistic update
        setLikedIds((prev) => {
            const next = new Set(prev);
            if (wasLiked) next.delete(id);
            else next.add(id);
            return next;
        });
        setItems((prev) =>
            prev.map((item) =>
                item.id === id
                    ? { ...item, likeCount: item.likeCount + (wasLiked ? -1 : 1) }
                    : item
            )
        );

        try {
            await fetch('/api/community/like', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ generationId: id }),
            });
        } catch (error) {
            // Revert on error
            setLikedIds((prev) => {
                const next = new Set(prev);
                if (wasLiked) next.add(id);
                else next.delete(id);
                return next;
            });
            setItems((prev) =>
                prev.map((item) =>
                    item.id === id
                        ? { ...item, likeCount: item.likeCount + (wasLiked ? 1 : -1) }
                        : item
                )
            );
        } finally {
            setLikingId(null);
        }
    };

    // Download
    const downloadItem = async (item: FeedItem, e: React.MouseEvent) => {
        e.stopPropagation();
        setDownloadingId(item.id);
        try {
            const response = await fetch(item.imageUrl);
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            const ext = item.type === 'video' ? 'mp4' : 'png';
            link.download = `${item.prompt.slice(0, 30).replace(/[^a-zA-Z0-9]/g, '_')}.${ext}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Download error:', error);
        } finally {
            setDownloadingId(null);
        }
    };

    // Multi-select handlers
    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const handleSelectAll = () => {
        if (selectedIds.size === filteredItems.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(filteredItems.map(item => item.id)));
        }
    };

    const exitSelectMode = () => {
        setSelectMode(false);
        setSelectedIds(new Set());
    };

    const handleBulkDownload = async () => {
        if (selectedIds.size === 0) return;
        
        setIsDownloading(true);
        const selectedItems = filteredItems.filter(item => selectedIds.has(item.id));
        
        try {
            for (const item of selectedItems) {
                try {
                    const response = await fetch(item.imageUrl);
                    const blob = await response.blob();
                    const url = window.URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    const ext = item.type === 'video' ? 'mp4' : 'png';
                    link.download = `${item.prompt.slice(0, 30).replace(/[^a-zA-Z0-9]/g, '_')}.${ext}`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    window.URL.revokeObjectURL(url);
                    await new Promise(resolve => setTimeout(resolve, 200));
                } catch (err) {
                    console.error(`Failed to download ${item.id}:`, err);
                }
            }
        } finally {
            setIsDownloading(false);
            exitSelectMode();
        }
    };

    const formatTimeAgo = (timestamp: string) => {
        const now = new Date();
        const past = new Date(timestamp);
        const diffInSeconds = Math.floor((now.getTime() - past.getTime()) / 1000);
        if (diffInSeconds < 60) return 'Just now';
        if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m`;
        if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h`;
        if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d`;
        return `${Math.floor(diffInSeconds / 604800)}w`;
    };

    const sortOptions: { value: SortType; label: string; icon: React.ReactNode }[] = [
        { value: 'recommended', label: 'For You', icon: <Sparkles size={16} /> },
        { value: 'latest', label: 'Latest', icon: <Clock size={16} /> },
        { value: 'popular', label: 'Popular', icon: <Flame size={16} /> },
    ];

    return (
        <div className="min-h-screen bg-[#030303]">
            {/* Ambient Background */}
            <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden">
                <div className="absolute inset-0 opacity-[0.012]"
                    style={{
                        backgroundImage: `
                            linear-gradient(rgba(139, 92, 246, 0.3) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(139, 92, 246, 0.3) 1px, transparent 1px)
                        `,
                        backgroundSize: '80px 80px'
                    }}
                />
                <div className="absolute top-0 left-1/4 w-[600px] h-[600px] bg-purple-500/8 rounded-full blur-[150px] animate-pulse-slow" />
                <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-pink-500/6 rounded-full blur-[120px] animate-pulse-slow" style={{ animationDelay: '1.5s' }} />
                <div className="absolute top-1/2 right-0 w-[400px] h-[400px] bg-cyan-500/5 rounded-full blur-[100px] animate-float" />
            </div>

            {/* Header - Full Width Glass HUD */}
            <div className="sticky top-0 z-40 glass-panel border-b border-white/5">
                <div className="w-full px-4 sm:px-6 lg:px-8 py-4">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <div className="p-2.5 bg-gradient-to-br from-purple-500/20 to-pink-500/20 rounded-xl border border-purple-500/20 glow-purple">
                                <Users size={22} className="text-purple-400" />
                            </div>
                            <div>
                                <h1 className="text-2xl font-bold text-white flex items-center gap-3">
                                    Community Feed
                                    <div className="flex items-center gap-1.5 glass-card-light px-2.5 py-1 rounded-full">
                                        <span className="relative flex h-2 w-2">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                                            <span className="relative inline-flex rounded-full h-2 w-2 bg-green-400"></span>
                                        </span>
                                        <span className="hud-label text-green-400">LIVE</span>
                                    </div>
                                </h1>
                                <p className="text-xs text-neutral-500 font-mono mt-0.5">NETWORK_FEED.PUBLIC_BROADCAST</p>
                            </div>
                        </div>

                        {/* Sort Tabs - Glass HUD Style */}
                        <div className="flex items-center gap-1 p-1 glass-card rounded-xl">
                            {sortOptions.map((option) => (
                                <button
                                    key={option.value}
                                    onClick={() => setSort(option.value)}
                                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                                        sort === option.value
                                            ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-lg shadow-purple-500/25'
                                            : 'text-neutral-400 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    {option.icon}
                                    <span className="hidden sm:inline">{option.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Feed Content - FULL WIDTH */}
            <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
                {/* Filter & Selection Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                    {/* Media Type Filter */}
                    <div className="flex items-center gap-1 bg-white/[0.03] backdrop-blur-xl rounded-xl p-1 border border-white/10">
                        <button
                            onClick={() => setMediaFilter('all')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                mediaFilter === 'all'
                                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30 shadow-lg shadow-violet-500/10'
                                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                            }`}
                        >
                            <Grid size={14} />
                            <span>All</span>
                        </button>
                        <button
                            onClick={() => setMediaFilter('image')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                mediaFilter === 'image'
                                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30 shadow-lg shadow-violet-500/10'
                                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                            }`}
                        >
                            <ImageIcon size={14} />
                            <span>Images</span>
                        </button>
                        <button
                            onClick={() => setMediaFilter('video')}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                mediaFilter === 'video'
                                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30 shadow-lg shadow-violet-500/10'
                                    : 'text-neutral-400 hover:text-white hover:bg-white/5'
                            }`}
                        >
                            <Film size={14} />
                            <span>Videos</span>
                        </button>
                    </div>

                    {/* Selection Controls */}
                    <div className="flex items-center gap-2">
                        {!selectMode ? (
                            <button
                                onClick={() => setSelectMode(true)}
                                className="flex items-center gap-2 px-4 py-2 text-sm text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-colors border border-white/10"
                            >
                                <CheckSquare size={16} />
                                Select
                            </button>
                        ) : (
                            <>
                                <button
                                    onClick={exitSelectMode}
                                    className="flex items-center gap-2 px-4 py-2 text-sm text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-colors border border-white/10"
                                >
                                    <X size={16} />
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSelectAll}
                                    className="flex items-center gap-2 px-4 py-2 text-sm text-neutral-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-colors border border-white/10"
                                >
                                    {selectedIds.size === filteredItems.length ? <CheckSquare size={16} /> : <Square size={16} />}
                                    {selectedIds.size === filteredItems.length ? 'Deselect All' : 'Select All'}
                                </button>
                                {selectedIds.size > 0 && (
                                    <button
                                        onClick={handleBulkDownload}
                                        disabled={isDownloading}
                                        className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-gradient-to-r from-purple-500 to-pink-500 hover:opacity-90 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Download size={16} />
                                        {isDownloading ? 'Downloading...' : `Download (${selectedIds.size})`}
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                </div>

                {/* Results Count */}
                <div className="mb-4 text-sm text-neutral-500">
                    Showing {filteredItems.length} {mediaFilter !== 'all' ? mediaFilter + 's' : 'items'}
                    {selectMode && selectedIds.size > 0 && ` • ${selectedIds.size} selected`}
                </div>

                {loading ? (
                    <div className="flex flex-col items-center justify-center py-32 space-y-4">
                        <div className="relative">
                            <div className="absolute inset-0 bg-purple-500 blur-xl opacity-30 animate-pulse"></div>
                            <Loader2 className="relative w-10 h-10 animate-spin text-purple-400" />
                        </div>
                        <p className="text-neutral-500 font-mono text-sm hud-label">SYNCING_FEED_DATA...</p>
                    </div>
                ) : filteredItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-32 glass-panel rounded-3xl hud-corners">
                        <div className="p-6 bg-white/5 rounded-full mb-6 border border-white/10">
                            <Sparkles className="w-10 h-10 text-neutral-400" />
                        </div>
                        <h3 className="text-2xl font-bold text-white mb-2">No transmissions yet</h3>
                        <p className="text-neutral-500 font-mono text-sm">BE_FIRST_TO_BROADCAST</p>
                    </div>
                ) : (
                    <>
                        {/* Masonry Grid - Full Width with Preserved Aspect Ratios */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 3xl:columns-8 gap-3 md:gap-4"
                        >
                            {filteredItems.map((item, idx) => {
                                const isVideo = item.type === 'video';
                                const isLiked = likedIds.has(item.id);
                                const isSelected = selectedIds.has(item.id);
                                const aspectRatio = feedItemAspectRatio(item);
                                const isEager = idx < 6;

                                return (
                                    <motion.div
                                        key={item.id}
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: Math.min(idx, 12) * 0.02, duration: 0.3 }}
                                        className="break-inside-avoid mb-3 md:mb-4"
                                    >
                                        <div
                                            style={aspectRatio ? { aspectRatio } : undefined}
                                            className={`group relative overflow-hidden rounded-xl cursor-pointer glass-card bg-gradient-to-br from-white/[0.04] to-white/[0.02] ${
                                                isVideo ? 'border-pink-500/30' : 'border-white/5'
                                            } ${isSelected ? 'ring-2 ring-purple-500 border-purple-500' : 'hover:border-purple-500/50'} hover:shadow-[0_0_40px_-10px_rgba(139,92,246,0.4)] transition-all duration-300`}
                                            onClick={() => selectMode ? toggleSelect(item.id) : setPreviewItem(item)}
                                        >
                                            {/* Selection Checkbox (visible in select mode) */}
                                            {selectMode && (
                                                <div className="absolute top-2 right-2 z-20">
                                                    {isSelected ? (
                                                        <div className="w-6 h-6 rounded-full bg-purple-500 flex items-center justify-center shadow-lg">
                                                            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                            </svg>
                                                        </div>
                                                    ) : (
                                                        <div className="w-6 h-6 rounded-full border-2 border-white/30 bg-black/50" />
                                                    )}
                                                </div>
                                            )}

                                            {/* Media - reserves aspect ratio when known */}
                                            {isVideo ? (
                                                <>
                                                    <video
                                                        src={`${item.imageUrl}#t=0.1`}
                                                        className="w-full h-auto block bg-black"
                                                        muted
                                                        loop
                                                        playsInline
                                                        preload="metadata"
                                                        onMouseEnter={(e) => { e.currentTarget.play().catch(() => {}); }}
                                                        onMouseLeave={(e) => {
                                                            e.currentTarget.pause();
                                                            e.currentTarget.currentTime = 0;
                                                        }}
                                                    />
                                                    {!selectMode && (
                                                        <div className="absolute top-2 left-2 px-2 py-1 bg-pink-600/90 backdrop-blur-sm rounded-md text-[10px] font-bold text-white uppercase tracking-wider flex items-center gap-1 z-10 shadow-lg shadow-pink-500/30">
                                                            <Play size={10} />
                                                            Video
                                                        </div>
                                                    )}
                                                </>
                                            ) : (
                                                <img
                                                    src={item.imageUrl}
                                                    alt={item.prompt}
                                                    loading={isEager ? 'eager' : 'lazy'}
                                                    decoding="async"
                                                    // @ts-expect-error - fetchpriority is a valid html attribute
                                                    fetchpriority={isEager ? 'high' : 'auto'}
                                                    className="w-full h-auto block opacity-0 transition-opacity duration-500"
                                                    onLoad={(e) => { e.currentTarget.style.opacity = '1'; }}
                                                    onError={(e) => { e.currentTarget.style.opacity = '1'; }}
                                                />
                                            )}

                                            {/* Like Button - Always Visible (hidden in select mode) */}
                                            {!selectMode && (
                                                <>
                                                    <button
                                                        onClick={(e) => toggleLike(item.id, e)}
                                                        disabled={likingId === item.id}
                                                        className={`absolute top-2 right-2 p-2 rounded-full backdrop-blur-md transition-all z-10 ${
                                                            isLiked
                                                                ? 'bg-red-500 text-white shadow-lg shadow-red-500/30'
                                                                : 'bg-black/50 text-white hover:bg-black/70'
                                                        }`}
                                                    >
                                                        <Heart
                                                            size={14}
                                                            className={isLiked ? 'fill-current' : ''}
                                                        />
                                                    </button>

                                                    {/* Creator Bar - Always Visible */}
                                                    <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 to-transparent pt-6 pb-2 px-2.5">
                                                        <div className="flex items-center gap-2">
                                                            {item.user.avatarUrl ? (
                                                                <img src={item.user.avatarUrl} alt="" loading="lazy" decoding="async" className="w-5 h-5 rounded-full object-cover border border-white/20 flex-shrink-0" />
                                                            ) : (
                                                                <div className="w-5 h-5 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-[8px] font-bold text-white flex-shrink-0">
                                                                    {(item.user.displayName || 'A')[0].toUpperCase()}
                                                                </div>
                                                            )}
                                                            <span className="text-[10px] text-white/80 font-medium truncate">
                                                                {item.user.displayName || 'Anonymous'}
                                                            </span>
                                                            <div className="ml-auto flex items-center gap-1.5 text-white/50">
                                                                <Heart size={9} className={isLiked ? 'fill-red-500 text-red-500' : ''} />
                                                                <span className="text-[9px] font-mono">{item.likeCount}</span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Hover Overlay */}
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-3">
                                                        {/* Creator Info */}
                                                        <div className="flex items-center gap-2 mb-2">
                                                            {item.user.avatarUrl ? (
                                                                <img src={item.user.avatarUrl} alt="" loading="lazy" decoding="async" className="w-7 h-7 rounded-full object-cover border border-white/20" />
                                                            ) : (
                                                                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-[10px] font-bold text-white">
                                                                    {(item.user.displayName || 'A')[0].toUpperCase()}
                                                                </div>
                                                            )}
                                                            <div className="min-w-0">
                                                                <span className="text-xs text-white font-semibold block truncate">{item.user.displayName || 'Anonymous'}</span>
                                                                <span className="text-[9px] text-neutral-500">{formatTimeAgo(item.createdAt)}</span>
                                                            </div>
                                                        </div>
                                                        <p className="text-white text-[11px] line-clamp-2 mb-2">
                                                            {item.prompt}
                                                        </p>
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-2 text-neutral-300">
                                                                <Heart size={10} className={isLiked ? 'fill-red-500 text-red-500' : ''} />
                                                                <span className="text-[10px] font-mono">{item.likeCount}</span>
                                                            </div>
                                                            <div className="flex items-center gap-1">
                                                                <button
                                                                    onClick={(e) => { e.stopPropagation(); setShareItemId(item.id); }}
                                                                    className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                                                                >
                                                                    <Share2 size={10} />
                                                                </button>
                                                                <button
                                                                    onClick={(e) => downloadItem(item, e)}
                                                                    className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                                                                >
                                                                    <Download size={10} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </motion.div>

                        {/* Load More Trigger */}
                        <div ref={loadMoreRef} className="flex justify-center py-12">
                            {loadingMore && (
                                <div className="flex items-center gap-3 glass-card-light px-4 py-2 rounded-full">
                                    <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                                    <span className="text-sm text-neutral-400 font-mono hud-label">LOADING_MORE...</span>
                                </div>
                            )}
                            {!hasMore && items.length > 0 && (
                                <div className="glass-card-light px-4 py-2 rounded-full">
                                    <p className="text-neutral-500 text-sm font-mono hud-label">END_OF_FEED ✨</p>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>

            {/* Preview Modal - HUD Style */}
            <AnimatePresence>
                {previewItem && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4"
                        onClick={() => setPreviewItem(null)}
                    >
                        <div className="absolute inset-0 bg-black/95 backdrop-blur-xl"></div>

                        <motion.div
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="relative w-full max-w-6xl max-h-[90vh] grid grid-cols-1 lg:grid-cols-[1fr_350px] glass-panel rounded-2xl overflow-hidden hud-corners"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Close */}
                            <button
                                onClick={() => setPreviewItem(null)}
                                className="absolute top-4 right-4 z-50 p-2 rounded-full glass-card text-white lg:hidden"
                            >
                                <X size={20} />
                            </button>

                            {/* Media */}
                            <div className="relative h-[50vh] lg:h-[80vh] bg-black/50 flex items-center justify-center p-4 lg:p-8">
                                <div className="absolute inset-0 bg-gradient-to-br from-purple-900/10 via-transparent to-pink-900/10"></div>
                                {previewItem.type === 'video' ? (
                                    <div className="relative w-full h-full flex items-center justify-center">
                                        <video
                                            src={previewItem.imageUrl}
                                            className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
                                            controls
                                            autoPlay
                                            loop
                                            muted={muted}
                                        />
                                        <button
                                            onClick={() => setMuted(!muted)}
                                            className="absolute bottom-4 right-4 p-2 rounded-full glass-card text-white"
                                        >
                                            {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
                                        </button>
                                    </div>
                                ) : (
                                    <img
                                        src={previewItem.imageUrl}
                                        alt={previewItem.prompt}
                                        className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
                                    />
                                )}
                            </div>

                            {/* Details Panel */}
                            <div className="h-full bg-[#0a0a0a]/80 border-t lg:border-t-0 lg:border-l border-white/5 p-6 flex flex-col backdrop-blur-xl">
                                <div className="flex items-center justify-between mb-6">
                                    <div className="flex items-center gap-3">
                                        {previewItem.user.avatarUrl ? (
                                            <img
                                                src={previewItem.user.avatarUrl}
                                                alt=""
                                                className="w-10 h-10 rounded-full border border-white/10"
                                            />
                                        ) : (
                                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold">
                                                {(previewItem.user.displayName || 'A')[0].toUpperCase()}
                                            </div>
                                        )}
                                        <div>
                                            <div className="text-white font-medium">
                                                {previewItem.user.displayName || 'Anonymous'}
                                            </div>
                                            <div className="text-neutral-500 text-xs font-mono">
                                                {formatTimeAgo(previewItem.createdAt)}
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => setPreviewItem(null)}
                                        className="hidden lg:block p-2 rounded-full hover:bg-white/5 text-neutral-400"
                                    >
                                        <X size={20} />
                                    </button>
                                </div>

                                {/* Prompt */}
                                <div className="flex-grow overflow-y-auto space-y-4">
                                    <div>
                                        <h4 className="hud-label text-purple-400 mb-2">PROMPT</h4>
                                        <p className="text-neutral-200 text-sm leading-relaxed border-l-2 border-purple-500/50 pl-4">
                                            {previewItem.prompt}
                                        </p>
                                    </div>

                                    {/* Tags */}
                                    {previewItem.tags.length > 0 && (
                                        <div>
                                            <h4 className="hud-label text-purple-400 mb-2">TAGS</h4>
                                            <div className="flex flex-wrap gap-2">
                                                {previewItem.tags.map(({ tag }) => (
                                                    <span
                                                        key={tag}
                                                        className="px-2 py-1 glass-card-light rounded-md text-xs text-neutral-300 font-mono"
                                                    >
                                                        #{tag}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Stats */}
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="p-3 rounded-lg glass-card-light">
                                            <div className="hud-label text-neutral-500 mb-1">LIKES</div>
                                            <div className="text-lg text-white font-bold flex items-center gap-2 hud-value">
                                                <Heart size={16} className={likedIds.has(previewItem.id) ? 'fill-red-500 text-red-500' : ''} />
                                                {previewItem.likeCount}
                                            </div>
                                        </div>
                                        <div className="p-3 rounded-lg glass-card-light">
                                            <div className="hud-label text-neutral-500 mb-1">TYPE</div>
                                            <div className="text-lg text-white font-bold capitalize hud-value">
                                                {previewItem.type}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Actions */}
                                <div className="pt-4 mt-4 border-t border-white/10 space-y-3">
                                    <div className="flex gap-3">
                                        <button
                                            onClick={(e) => toggleLike(previewItem.id, e)}
                                            disabled={likingId === previewItem.id}
                                            className={`flex-1 py-3 font-medium rounded-xl transition-colors flex items-center justify-center gap-2 ${
                                                likedIds.has(previewItem.id)
                                                    ? 'bg-red-500 text-white'
                                                    : 'glass-button text-white'
                                            }`}
                                        >
                                            <Heart size={18} className={likedIds.has(previewItem.id) ? 'fill-current' : ''} />
                                            {likedIds.has(previewItem.id) ? 'Liked' : 'Like'}
                                        </button>
                                        <button
                                            onClick={(e) => downloadItem(previewItem, e)}
                                            disabled={downloadingId === previewItem.id}
                                            className="flex-1 py-3 bg-gradient-to-r from-purple-500 to-pink-500 text-white font-medium rounded-xl hover:opacity-90 transition-all flex items-center justify-center gap-2 shadow-lg shadow-purple-500/25"
                                        >
                                            {downloadingId === previewItem.id ? (
                                                <Loader2 className="w-5 h-5 animate-spin" />
                                            ) : (
                                                <Download size={18} />
                                            )}
                                            Download
                                        </button>
                                    </div>
                                    <button
                                        onClick={() => setShareItemId(previewItem.id)}
                                        className="w-full py-3 glass-button text-white font-medium rounded-xl transition-colors flex items-center justify-center gap-2"
                                    >
                                        <Share2 size={18} />
                                        Share
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Share Modal */}
            {shareItemId && (
                <ShareModal
                    generationId={shareItemId}
                    type={items.find(i => i.id === shareItemId)?.type}
                    onClose={() => setShareItemId(null)}
                />
            )}
        </div>
    );
}
