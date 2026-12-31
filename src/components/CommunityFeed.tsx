'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ZoomIn, Download, Loader2, X, Users, Heart, Share2, Play, Image as ImageIcon, Film, CheckSquare, Square, Trash2, Copy } from 'lucide-react';
import { downloadFile } from '@/lib/download-utils';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';

interface CommunityImage {
    id: string;
    prompt: string;
    imageUrl: string;
    createdAt: string;
    type?: string;
}

interface CommunityFeedProps {
    initialImages?: CommunityImage[];
    variant?: 'default' | 'landing';
}

type MediaFilter = 'all' | 'image' | 'video';

export function CommunityFeed({ initialImages = [], variant = 'default' }: CommunityFeedProps) {
    const [images, setImages] = useState<CommunityImage[]>(initialImages);
    const [filteredImages, setFilteredImages] = useState<CommunityImage[]>(initialImages);
    const [loading, setLoading] = useState(initialImages.length === 0);
    const [previewImage, setPreviewImage] = useState<CommunityImage | null>(null);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [viewerOpen, setViewerOpen] = useState(false);
    const [selectedViewerImages, setSelectedViewerImages] = useState<PhotoViewerImage[]>([]);
    const [selectedViewerIndex, setSelectedViewerIndex] = useState(0);
    const [copied, setCopied] = useState(false);
    
    // Convert community images to PhotoViewer format
    const allViewerImages: PhotoViewerImage[] = filteredImages.map(img => ({
        url: img.imageUrl,
        prompt: img.prompt,
        timestamp: new Date(img.createdAt).getTime(),
        type: img.type === 'video' ? 'video' : 'image',
    }));

    const handleImageClick = (image: CommunityImage) => {
        if (selectMode) {
            toggleSelect(image.id);
            return;
        }
        const globalIndex = filteredImages.findIndex(img => img.id === image.id);
        setSelectedViewerImages(allViewerImages);
        setSelectedViewerIndex(globalIndex);
        setPreviewImage(image);
        setViewerOpen(true);
    };

    const handleViewerClose = () => {
        setViewerOpen(false);
        setPreviewImage(null);
    };

    const handleViewerDownload = () => {
        if (previewImage) {
            handleDownload(previewImage.imageUrl, previewImage.prompt, previewImage.id, previewImage.type);
        }
    };

    const handleCopyPrompt = async () => {
        if (previewImage?.prompt) {
            try {
                await navigator.clipboard.writeText(previewImage.prompt);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            } catch {
                console.error('Failed to copy prompt');
            }
        }
    };
    
    // Filter state
    const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
    
    // Multi-select state
    const [selectMode, setSelectMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isDeleting, setIsDeleting] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);

    useEffect(() => {
        if (initialImages.length === 0) {
            loadCommunityImages();
        }
    }, [initialImages.length]);

    // Apply filters when images or filter changes
    useEffect(() => {
        let filtered = images;
        if (mediaFilter !== 'all') {
            filtered = images.filter(img => img.type === mediaFilter || (mediaFilter === 'image' && !img.type));
        }
        setFilteredImages(filtered);
    }, [images, mediaFilter]);

    const loadCommunityImages = async () => {
        try {
            const response = await fetch('/api/community');
            if (!response.ok) throw new Error('Failed to fetch');
            const data = await response.json();
            let loadedImages = data.images || [];

            // Limit images for landing page to prevent overflow
            if (variant === 'landing') {
                loadedImages = loadedImages.slice(0, 10);
            }

            setImages(loadedImages);
        } catch (error) {
            console.error('Error loading community images:', error);
        } finally {
            setLoading(false);
        }
    };

    const formatTimeAgo = (timestamp: string) => {
        const now = new Date();
        const past = new Date(timestamp);
        const diffInSeconds = Math.floor((now.getTime() - past.getTime()) / 1000);

        if (diffInSeconds < 60) return 'Just now';
        if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
        if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
        if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d ago`;
        return `${Math.floor(diffInSeconds / 604800)}w ago`;
    };

    const handleDownload = async (url: string, prompt: string, id: string, type?: string) => {
        try {
            setDownloadingId(id);
            const safeName = prompt.slice(0, 30).replace(/[^a-zA-Z0-9]/g, '_');
            const result = await downloadFile({
                url,
                filename: `${safeName}.${type === 'video' ? 'mp4' : 'png'}`,
                fallbackExtension: type === 'video' ? 'mp4' : 'png',
            });
            if (!result.success) {
                console.error('Download failed:', result.error);
            }
        } catch (error) {
            console.error('Error downloading:', error);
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
        if (selectedIds.size === filteredImages.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(filteredImages.map(img => img.id)));
        }
    };

    const exitSelectMode = () => {
        setSelectMode(false);
        setSelectedIds(new Set());
    };

    const handleBulkDownload = async () => {
        if (selectedIds.size === 0) return;
        
        setIsDownloading(true);
        const selectedImages = filteredImages.filter(img => selectedIds.has(img.id));
        
        try {
            for (const img of selectedImages) {
                try {
                    await handleDownload(img.imageUrl, img.prompt, img.id, img.type);
                    // Small delay between downloads to not overwhelm browser
                    await new Promise(resolve => setTimeout(resolve, 300));
                } catch (err) {
                    console.error(`Failed to download ${img.id}:`, err);
                }
            }
        } finally {
            setIsDownloading(false);
            exitSelectMode();
        }
    };

    const containerVar = {
        hidden: { opacity: 0 },
        show: {
            opacity: 1,
            transition: {
                staggerChildren: 0.03
            }
        }
    };

    const itemVar = {
        hidden: { opacity: 0, y: 20 },
        show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 50, damping: 15 } }
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-20 space-y-4">
                <div className="relative">
                    <div className="absolute inset-0 bg-purple-500 blur-xl opacity-30 animate-pulse"></div>
                    <Loader2 className="relative w-8 h-8 animate-spin text-purple-400" />
                </div>
                <p className="text-neutral-500 font-mono text-xs hud-label">SYNCING_COMMUNITY_FEED...</p>
            </div>
        );
    }

    if (images.length === 0) {
        return (
            <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center justify-center py-20 rounded-2xl glass-card-light"
            >
                <div className="p-4 bg-white/5 rounded-full mb-4 border border-white/10">
                    <Users className="w-8 h-8 text-neutral-400" />
                </div>
                <h3 className="text-lg font-bold text-white mb-1">No transmissions yet</h3>
                <p className="text-neutral-500 font-mono text-xs">BE_FIRST_TO_BROADCAST</p>
            </motion.div>
        );
    }

    return (
        <>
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
                        <GridIcon size={14} />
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
                                {selectedIds.size === filteredImages.length ? <CheckSquare size={16} /> : <Square size={16} />}
                                {selectedIds.size === filteredImages.length ? 'Deselect All' : 'Select All'}
                            </button>
                            {selectedIds.size > 0 && (
                                <button
                                    onClick={handleBulkDownload}
                                    disabled={isDownloading}
                                    className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-gradient-to-r from-purple-500 to-pink-500 hover:opacity-90 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isDownloading ? (
                                        <Loader2 size={16} className="animate-spin" />
                                    ) : (
                                        <Download size={16} />
                                    )}
                                    Download ({selectedIds.size})
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Results Count */}
            <div className="mb-4 text-sm text-neutral-500">
                Showing {filteredImages.length} {mediaFilter !== 'all' ? mediaFilter : 'items'}
                {selectMode && selectedIds.size > 0 && ` • ${selectedIds.size} selected`}
            </div>

            {/* Masonry Grid - Natural Aspect Ratios */}
            <motion.div
                variants={containerVar}
                initial="hidden"
                animate="show"
                className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-3 md:gap-4"
            >
                {filteredImages.map((image) => {
                    const isVideo = image.type === 'video';
                    const isSelected = selectedIds.has(image.id);
                    
                    return (
                        <motion.div
                            key={image.id}
                            variants={itemVar}
                            className="break-inside-avoid mb-3 md:mb-4"
                        >
                            <motion.div
                                whileHover={!selectMode ? { y: -4 } : undefined}
                                className={`group relative overflow-hidden rounded-xl cursor-pointer glass-card ${
                                    isVideo ? 'border-pink-500/30' : 'border-white/5'
                                } ${isSelected ? 'ring-2 ring-purple-500 border-purple-500' : 'hover:border-purple-500/50'} hover:shadow-[0_0_40px_-10px_rgba(139,92,246,0.4)] transition-all duration-300`}
                                onClick={() => selectMode ? toggleSelect(image.id) : handleImageClick(image)}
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

                                {/* Video or Image - Natural Aspect Ratio */}
                                {isVideo ? (
                                    <>
                                        <video
                                            src={image.imageUrl}
                                            className="w-full h-auto block"
                                            muted
                                            loop
                                            playsInline
                                            autoPlay
                                            preload="metadata"
                                            onMouseEnter={(e) => { e.currentTarget.play().catch(() => {}); }}
                                            onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                                            onLoadedData={(e) => { e.currentTarget.currentTime = 0.1; }}
                                        />
                                        <div className="absolute top-2 left-2 px-2 py-1 bg-pink-600/90 backdrop-blur-sm rounded-md text-[10px] font-bold text-white uppercase tracking-wider flex items-center gap-1 z-10 shadow-lg shadow-pink-500/30">
                                            <Play size={10} />
                                            Video
                                        </div>
                                    </>
                                ) : (
                                    <img
                                        src={image.imageUrl}
                                        alt={image.prompt}
                                        crossOrigin="anonymous"
                                        loading="lazy"
                                        className="w-full h-auto block"
                                        onError={(e) => {
                                            const target = e.target as HTMLImageElement;
                                            target.src = "https://images.unsplash.com/photo-1620641788421-7a1c342ea42e?w=800&auto=format&fit=crop&q=60";
                                        }}
                                    />
                                )}

                                {/* Overlay (hidden in select mode) */}
                                {!selectMode && (
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-3">
                                        <div className="transform translate-y-4 group-hover:translate-y-0 transition-transform duration-300">
                                            <p className="text-white text-xs font-medium line-clamp-2 mb-2">
                                                {image.prompt}
                                            </p>

                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <span className="relative flex h-1.5 w-1.5">
                                                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-400"></span>
                                                    </span>
                                                    <span className="text-[10px] text-neutral-300 font-mono uppercase tracking-wider">
                                                        {formatTimeAgo(image.createdAt)}
                                                    </span>
                                                </div>
                                                <div className="flex gap-1.5">
                                                    <button 
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            // Share functionality
                                                        }}
                                                        className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors backdrop-blur-md"
                                                    >
                                                        <Share2 size={10} />
                                                    </button>
                                                    <button 
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleImageClick(image);
                                                        }}
                                                        className="p-1.5 rounded-full bg-purple-500/80 hover:bg-purple-500 text-white transition-colors backdrop-blur-md"
                                                    >
                                                        <ZoomIn size={10} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        </motion.div>
                    );
                })}
            </motion.div>

            {/* Preview Modal - Using Unified PhotoViewer */}
            <PhotoViewer
                images={selectedViewerImages}
                initialIndex={selectedViewerIndex}
                isOpen={viewerOpen}
                onClose={handleViewerClose}
                variant="community"
                onDownload={() => {
                    if (previewImage) {
                        handleDownload(previewImage.imageUrl, previewImage.prompt, previewImage.id, previewImage.type);
                    }
                }}
                onShare={() => {
                    if (previewImage?.imageUrl) {
                        if (navigator.share) {
                            navigator.share({
                                title: 'FlyPic Community Image',
                                text: previewImage.prompt,
                                url: previewImage.imageUrl,
                            }).catch(() => {});
                        } else {
                            navigator.clipboard.writeText(previewImage.imageUrl);
                        }
                    }
                }}
                onQuickAction={(action) => {
                    // Community variant doesn't support quick actions
                    console.log('Quick action:', action);
                }}
                showQuickActions={false}
            />
        </>
    );
}

// Simple grid icon component
function GridIcon({ size }: { size: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="7" />
            <rect x="14" y="3" width="7" height="7" />
            <rect x="14" y="14" width="7" height="7" />
            <rect x="3" y="14" width="7" height="7" />
        </svg>
    );
}
