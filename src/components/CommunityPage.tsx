'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    Users,
    Heart,
    MessageCircle,
    Share2,
    Download,
    Eye,
    Sparkles,
    TrendingUp,
    Clock,
    Filter,
    Search,
    Loader2,
    Play,
    Bookmark,
    MoreHorizontal,
    Copy,
    ExternalLink,
    Flag,
} from 'lucide-react';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';

interface CommunityImage {
    id: string;
    imageUrl: string;
    prompt: string;
    type: string;
    createdAt: string;
    likeCount: number;
    userId: string;
    user: {
        displayName: string | null;
        avatarUrl: string | null;
    };
    tags: { tag: string }[];
    isLiked?: boolean;
}

type SortOption = 'recommended' | 'latest' | 'popular';

export function CommunityPage() {
    const [images, setImages] = useState<CommunityImage[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [nextCursor, setNextCursor] = useState<string | null>(null);
    const [sortBy, setSortBy] = useState<SortOption>('recommended');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedImage, setSelectedImage] = useState<CommunityImage | null>(null);
    const [showFilters, setShowFilters] = useState(false);

    const observerRef = useRef<IntersectionObserver | null>(null);
    const loadMoreRef = useRef<HTMLDivElement>(null);

    // Fetch images
    const fetchImages = useCallback(async (cursor?: string, reset?: boolean) => {
        try {
            if (reset) {
                setIsLoading(true);
            } else {
                setIsLoadingMore(true);
            }

            const params = new URLSearchParams({
                limit: '20',
                sort: sortBy,
            });
            if (cursor) params.set('cursor', cursor);
            if (searchQuery) params.set('q', searchQuery);

            const res = await fetch(`/api/community/feed?${params}`);
            if (res.ok) {
                const data = await res.json();
                const newImages = data.items || [];

                if (reset) {
                    setImages(newImages);
                } else {
                    setImages(prev => [...prev, ...newImages]);
                }

                setNextCursor(data.nextCursor);
                setHasMore(data.hasMore);
            }
        } catch (error) {
            console.error('Failed to fetch community images:', error);
        } finally {
            setIsLoading(false);
            setIsLoadingMore(false);
        }
    }, [sortBy, searchQuery]);

    // Initial load
    useEffect(() => {
        fetchImages(undefined, true);
    }, [sortBy]);

    // Infinite scroll observer
    useEffect(() => {
        if (observerRef.current) observerRef.current.disconnect();

        observerRef.current = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !isLoadingMore && nextCursor) {
                    fetchImages(nextCursor);
                }
            },
            { threshold: 0.1 }
        );

        if (loadMoreRef.current) {
            observerRef.current.observe(loadMoreRef.current);
        }

        return () => {
            if (observerRef.current) observerRef.current.disconnect();
        };
    }, [hasMore, isLoadingMore, nextCursor, fetchImages]);

    // Handle like
    const handleLike = async (imageId: string) => {
        try {
            const res = await fetch('/api/community/like', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ generationId: imageId }),
            });

            if (res.ok) {
                const data = await res.json();
                setImages(prev => prev.map(img =>
                    img.id === imageId
                        ? { ...img, likeCount: data.likeCount, isLiked: data.liked }
                        : img
                ));
            }
        } catch (error) {
            console.error('Failed to like:', error);
        }
    };

    // Copy prompt
    const copyPrompt = (prompt: string) => {
        navigator.clipboard.writeText(prompt);
    };

    // Share image
    const handleShare = async (imageUrl: string) => {
        const shareData = {
            title: 'Check out this AI generation!',
            text: selectedImage?.prompt ? `"${selectedImage.prompt}" - created on FlyPic` : 'Amazing AI-generated image from FlyPic!',
            url: imageUrl,
        };

        if (navigator.share) {
            try {
                await navigator.share(shareData);
            } catch (err) {
                // Fallback to clipboard
                navigator.clipboard.writeText(imageUrl);
            }
        } else {
            navigator.clipboard.writeText(imageUrl);
        }
    };

    return (
        <div className="min-h-full relative">
            {/* Ambient Background */}
            <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
                <div className="absolute top-1/4 left-1/4 w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] lg:w-[500px] lg:h-[500px] bg-violet-600/6 rounded-full blur-[150px]" />
                <div className="absolute bottom-1/4 right-1/4 w-[250px] h-[250px] sm:w-[300px] sm:h-[300px] lg:w-[400px] lg:h-[400px] bg-purple-700/5 rounded-full blur-[120px]" />
            </div>

            <div className="max-w-none mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
                {/* Header */}
                <header className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="relative">
                            <div className="absolute inset-0 bg-gradient-to-br from-violet-600 to-purple-700 rounded-xl blur-lg opacity-40" />
                            <div className="relative p-2.5 rounded-xl bg-gradient-to-br from-violet-600/90 to-purple-700/90 border border-white/20">
                                <Users className="w-5 h-5 text-white" />
                            </div>
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold text-current">Community Gallery</h1>
                            <p className="text-sm text-neutral-400">Explore creations from the community</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                        <span className="text-sm text-emerald-400 font-medium">Live</span>
                    </div>
                </header>

                {/* Filters Bar */}
                <div className="flex flex-col sm:flex-row gap-3">
                    {/* Search */}
                    <div className="flex-1 relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                        <input
                            type="text"
                            placeholder="Search prompts, tags, creators..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && fetchImages(undefined, true)}
                            className="w-full pl-10 pr-4 py-3 rounded-xl bg-[rgba(8,8,12,0.8)] backdrop-blur-xl border border-white/5 focus:border-violet-500/30 text-white placeholder-neutral-500 text-sm outline-none transition-colors"
                        />
                    </div>

                    {/* Sort Buttons */}
                    <div data-tour="community-sort" className="flex items-center gap-2">
                        {[
                            { value: 'recommended', label: 'For You', icon: Sparkles },
                            { value: 'latest', label: 'Latest', icon: Clock },
                            { value: 'popular', label: 'Popular', icon: TrendingUp },
                        ].map(option => (
                            <button
                                key={option.value}
                                onClick={() => setSortBy(option.value as SortOption)}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
                                    sortBy === option.value
                                        ? 'bg-gradient-to-r from-violet-600 to-purple-700 text-white shadow-lg shadow-violet-600/20'
                                        : 'bg-white/5 text-neutral-400 hover:bg-white/10 hover:text-white border border-white/5'
                                }`}
                            >
                                <option.icon className="w-4 h-4" />
                                <span className="hidden sm:inline">{option.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Image Grid */}
                {isLoading ? (
                    <div className="flex items-center justify-center py-20">
                        <div className="relative">
                            <div className="absolute inset-0 rounded-full bg-gradient-to-r from-violet-600 to-purple-700 blur-xl opacity-30 animate-pulse" />
                            <Loader2 className="relative w-10 h-10 animate-spin text-violet-400" />
                        </div>
                    </div>
                ) : images.length > 0 ? (
                    <>
                        <div data-tour="community-gallery" className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 3xl:columns-8 gap-3">
                            {images.map((image, index) => (
                                <ImageCard
                                    key={`${image.id}-${index}`}
                                    image={image}
                                    onLike={() => handleLike(image.id)}
                                    onSelect={() => setSelectedImage(image)}
                                    onCopyPrompt={() => copyPrompt(image.prompt)}
                                />
                            ))}
                        </div>

                        {/* Load More Trigger */}
                        <div ref={loadMoreRef} className="flex items-center justify-center py-8">
                            {isLoadingMore && (
                                <div className="flex items-center gap-3 text-neutral-500">
                                    <Loader2 className="w-5 h-5 animate-spin text-violet-400" />
                                    <span className="text-sm">Loading more...</span>
                                </div>
                            )}
                            {!hasMore && images.length > 0 && (
                                <p className="text-sm text-neutral-500">You've reached the end</p>
                            )}
                        </div>
                    </>
                ) : (
                    <div className="flex flex-col items-center justify-center py-20">
                        <div className="w-16 h-16 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center mb-4">
                            <Users className="w-8 h-8 text-violet-400/50" />
                        </div>
                        <h3 className="text-lg font-medium text-white mb-2">No images found</h3>
                        <p className="text-sm text-neutral-500">Be the first to share your creations!</p>
                    </div>
                )}
            </div>
            
            {/* Image Focus Modal - PhotoViewer */}
            <PhotoViewer
                images={selectedImage ? [{
                    id: selectedImage.id,
                    url: selectedImage.imageUrl,
                    prompt: selectedImage.prompt,
                    timestamp: new Date(selectedImage.createdAt).getTime(),
                    type: selectedImage.type === 'video' ? 'video' : 'image',
                    likeCount: selectedImage.likeCount,
                    isLiked: selectedImage.isLiked,
                    user: selectedImage.user,
                    tags: selectedImage.tags?.map((t: { tag: string }) => t.tag) || []
                }] : []}
                initialIndex={0}
                isOpen={!!selectedImage}
                onClose={() => setSelectedImage(null)}
                onLike={handleLike}
                onCopyPrompt={(prompt) => copyPrompt(prompt)}
                onShare={handleShare}
                variant="community"
            />
        </div>
    );
}

// Image Card Component
function ImageCard({
    image,
    onLike,
    onSelect,
    onCopyPrompt
}: {
    image: CommunityImage;
    onLike: () => void;
    onSelect: () => void;
    onCopyPrompt: () => void;
}) {
    const [isHovered, setIsHovered] = useState(false);

    return (
        <div
            className="group relative break-inside-avoid mb-3 rounded-2xl overflow-hidden bg-[rgba(8,8,12,0.8)] border border-white/5 hover:border-violet-500/30 transition-all duration-300 cursor-pointer"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onClick={onSelect}
        >
            {/* Image or Video */}
            <div className="relative overflow-hidden">
                {image.type === 'video' ? (
                    <>
                        <video
                            src={image.imageUrl}
                            className="w-full h-auto object-contain group-hover:scale-105 transition-transform duration-500"
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            onMouseEnter={(e) => { e.currentTarget.play().catch(() => {}); }}
                            onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                        />
                        <div className="absolute top-2 right-2 p-1.5 rounded-lg bg-pink-600/80 backdrop-blur-sm border border-white/10 flex items-center gap-1">
                            <Play className="w-3 h-3 text-white fill-white" />
                            <span className="text-[9px] text-white font-bold">VIDEO</span>
                        </div>
                    </>
                ) : (
                    <img
                        src={image.imageUrl}
                        alt={image.prompt}
                        className="w-full h-auto object-contain group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                    />
                )}

                {/* Hover overlay */}
                <div className={`absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent transition-opacity duration-300 ${isHovered ? 'opacity-100' : 'opacity-0'}`}>
                    {/* Top actions */}
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                        <button
                            onClick={(e) => { e.stopPropagation(); onCopyPrompt(); }}
                            className="p-2 rounded-lg bg-black/50 backdrop-blur-sm border border-white/10 text-white/70 hover:text-white hover:bg-violet-600/50 transition-all"
                            title="Copy prompt"
                        >
                            <Copy className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {/* Bottom info */}
                    <div className="absolute bottom-0 left-0 right-0 p-3">
                        <p className="text-xs text-white/80 line-clamp-2 mb-2">{image.prompt}</p>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                {image.user?.avatarUrl ? (
                                    <img src={image.user.avatarUrl} alt="" className="w-5 h-5 rounded-full" />
                                ) : (
                                    <div className="w-5 h-5 rounded-full bg-violet-500/30" />
                                )}
                                <span className="text-[10px] text-white/60">@{image.user?.displayName || 'Anonymous'}</span>
                            </div>
                            <button
                                onClick={(e) => { e.stopPropagation(); onLike(); }}
                                className={`flex items-center gap-1 text-xs transition-colors ${
                                    image.isLiked ? 'text-pink-400' : 'text-white/60 hover:text-pink-400'
                                }`}
                            >
                                <Heart className={`w-3.5 h-3.5 ${image.isLiked ? 'fill-current' : ''}`} />
                                {image.likeCount}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default CommunityPage;
