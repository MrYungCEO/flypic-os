'use client';

import React, { useState, useMemo } from 'react';
import Image from 'next/image';
import { Download, Share2, Trash2, Play, CheckSquare, Square, X, Image as ImageIcon, Film, Grid } from 'lucide-react';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';
import { downloadFile } from '@/lib/download-utils';
import ShareModal from '@/components/ui/ShareModal';

interface Generation {
    id: string;
    imageUrl: string;
    originalUrl?: string;
    prompt: string;
    createdAt: Date;
    type?: string; // 'image' or 'video'
}

interface HistoryGalleryProps {
    groupedGenerations: { [key: string]: Generation[] };
    onDeleted?: (ids: string[]) => void;
}

type MediaFilter = 'all' | 'image' | 'video';

export const HistoryGallery: React.FC<HistoryGalleryProps> = ({ groupedGenerations, onDeleted }) => {
    const [viewerOpen, setViewerOpen] = useState(false);
    const [selectedImages, setSelectedImages] = useState<PhotoViewerImage[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [selectMode, setSelectMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isDeleting, setIsDeleting] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);
    const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
    const [shareItemId, setShareItemId] = useState<string | null>(null);

    // Filter and flatten all generations
    const allGenerations = useMemo(() => {
        const all = Object.values(groupedGenerations).flat();
        if (mediaFilter === 'all') return all;
        return all.filter(gen => {
            if (mediaFilter === 'video') return gen.type === 'video';
            return !gen.type || gen.type === 'image';
        });
    }, [groupedGenerations, mediaFilter]);

    // Filter grouped generations for display
    const filteredGroupedGenerations = useMemo(() => {
        const result: { [key: string]: Generation[] } = {};
        Object.entries(groupedGenerations).forEach(([date, generations]) => {
            const filtered = generations.filter(gen => {
                if (mediaFilter === 'all') return true;
                if (mediaFilter === 'video') return gen.type === 'video';
                return !gen.type || gen.type === 'image';
            });
            if (filtered.length > 0) {
                result[date] = filtered;
            }
        });
        return result;
    }, [groupedGenerations, mediaFilter]);

    const allImages: PhotoViewerImage[] = allGenerations.map(gen => ({
        url: gen.imageUrl,
        originalUrl: gen.originalUrl,
        prompt: gen.prompt,
        timestamp: new Date(gen.createdAt).getTime(),
    }));

    const handleImageClick = (gen: Generation) => {
        if (selectMode) {
            toggleSelect(gen.id);
            return;
        }
        const isVideo = gen.type === 'video';
        if (isVideo) return;
        const globalIndex = allGenerations.findIndex(g => g.id === gen.id);
        setSelectedImages(allImages);
        setSelectedIndex(globalIndex);
        setViewerOpen(true);
    };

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
        if (selectedIds.size === allGenerations.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(allGenerations.map(g => g.id)));
        }
    };

    const exitSelectMode = () => {
        setSelectMode(false);
        setSelectedIds(new Set());
    };

    const handleBatchDelete = async () => {
        if (selectedIds.size === 0) return;
        const count = selectedIds.size;
        if (!confirm(`Delete ${count} item${count > 1 ? 's' : ''}? This cannot be undone.`)) return;

        setIsDeleting(true);
        try {
            const res = await fetch('/api/generations/delete-batch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: Array.from(selectedIds) }),
            });
            if (!res.ok) throw new Error('Delete failed');
            const deletedIds = Array.from(selectedIds);
            exitSelectMode();
            onDeleted?.(deletedIds);
        } catch (error) {
            console.error('Batch delete failed:', error);
            alert('Failed to delete selected items.');
        } finally {
            setIsDeleting(false);
        }
    };

    const handleBulkDownload = async () => {
        if (selectedIds.size === 0) return;
        
        setIsDownloading(true);
        const selectedGens = allGenerations.filter(g => selectedIds.has(g.id));
        
        try {
            for (const gen of selectedGens) {
                try {
                    const response = await fetch(gen.imageUrl);
                    const blob = await response.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `nanocanvas-${gen.id.slice(0, 8)}.${gen.type === 'video' ? 'mp4' : 'png'}`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    await new Promise(resolve => setTimeout(resolve, 200));
                } catch (err) {
                    console.error(`Failed to download ${gen.id}:`, err);
                }
            }
        } finally {
            setIsDownloading(false);
            exitSelectMode();
        }
    };

    const handleSingleDelete = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        if (!confirm('Delete this item? This cannot be undone.')) return;
        try {
            const res = await fetch(`/api/generations/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Delete failed');
            onDeleted?.([id]);
        } catch (error) {
            console.error('Delete failed:', error);
            alert('Failed to delete item.');
        }
    };

    const handleViewerDelete = async (index: number) => {
        const gen = allGenerations[index];
        if (!gen) return;
        try {
            const res = await fetch(`/api/generations/${gen.id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Delete failed');
            onDeleted?.([gen.id]);
            if (allGenerations.length <= 1) {
                setViewerOpen(false);
            }
        } catch (error) {
            console.error('Delete failed:', error);
            alert('Failed to delete item.');
        }
    };

    const handleDownload = async (e: React.MouseEvent, imageUrl: string, id: string, type?: string) => {
        e.stopPropagation();
        try {
            const response = await fetch(imageUrl);
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `nanocanvas-${id.slice(0, 8)}.${type === 'video' ? 'mp4' : 'png'}`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Download failed:', error);
            const a = document.createElement('a');
            a.href = imageUrl;
            a.download = `nanocanvas-${id.slice(0, 8)}.${type === 'video' ? 'mp4' : 'png'}`;
            a.target = '_blank';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }
    };

    const handleShare = (e: React.MouseEvent, generationId: string) => {
        e.stopPropagation();
        setShareItemId(generationId);
    };

    return (
        <>
            {/* Filter & Selection Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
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
                                {selectedIds.size === allGenerations.length ? <CheckSquare size={16} /> : <Square size={16} />}
                                {selectedIds.size === allGenerations.length ? 'Deselect All' : 'Select All'}
                            </button>
                            {selectedIds.size > 0 && (
                                <>
                                    <button
                                        onClick={handleBulkDownload}
                                        disabled={isDownloading}
                                        className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-gradient-to-r from-purple-500 to-pink-500 hover:opacity-90 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Download size={16} />
                                        {isDownloading ? 'Downloading...' : `Download (${selectedIds.size})`}
                                    </button>
                                    <button
                                        onClick={handleBatchDelete}
                                        disabled={isDeleting}
                                        className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Trash2 size={16} />
                                        {isDeleting ? 'Deleting...' : `Delete (${selectedIds.size})`}
                                    </button>
                                </>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Results Count */}
            <div className="mb-4 text-sm text-neutral-500">
                Showing {allGenerations.length} {mediaFilter !== 'all' ? mediaFilter + 's' : 'items'}
                {selectMode && selectedIds.size > 0 && ` • ${selectedIds.size} selected`}
            </div>

            <div className="space-y-12">
                {Object.entries(filteredGroupedGenerations).map(([date, generations]) => (
                    <section key={date}>
                        <h3 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider mb-6 sticky top-20 bg-[#030303]/95 backdrop-blur-md py-4 z-10 border-b border-white/5">
                            {date}
                        </h3>
                        <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-4">
                            {generations.map((gen, genIdx) => {
                                const isVideo = gen.type === 'video';
                                const isSelected = selectedIds.has(gen.id);
                                const isEager = genIdx < 8;
                                return (
                                    <div
                                        key={gen.id}
                                        className={`group relative break-inside-avoid mb-4 bg-neutral-900 rounded-2xl overflow-hidden border ${
                                            isSelected
                                                ? 'border-indigo-500 ring-2 ring-indigo-500/40'
                                                : isVideo
                                                ? 'border-pink-500/30'
                                                : 'border-white/5'
                                        } hover:border-indigo-500/50 transition-all duration-300 hover:shadow-2xl hover:shadow-indigo-500/10 cursor-pointer`}
                                        onClick={() => handleImageClick(gen)}
                                    >
                                        {/* Selection checkbox */}
                                        {selectMode && (
                                            <div
                                                className="absolute top-3 right-3 z-20"
                                                onClick={(e) => { e.stopPropagation(); toggleSelect(gen.id); }}
                                            >
                                                {isSelected ? (
                                                    <CheckSquare size={24} className="text-indigo-400 drop-shadow-lg" />
                                                ) : (
                                                    <Square size={24} className="text-white/60 drop-shadow-lg" />
                                                )}
                                            </div>
                                        )}

                                        {isVideo ? (
                                            <>
                                                <video
                                                    src={`${gen.imageUrl}#t=0.1`}
                                                    className="w-full h-auto object-contain bg-black transition-transform duration-700 group-hover:scale-105"
                                                    muted
                                                    loop
                                                    playsInline
                                                    preload="metadata"
                                                    crossOrigin="anonymous"
                                                    onMouseEnter={(e) => { e.currentTarget.play().catch(() => {}); }}
                                                    onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                                                />
                                                <div className="absolute top-3 left-3 px-2 py-1 bg-pink-600/80 backdrop-blur-sm rounded-md text-[10px] font-bold text-white uppercase tracking-wider flex items-center gap-1">
                                                    <Play size={10} />
                                                    Video
                                                </div>
                                            </>
                                        ) : (
                                            <Image
                                                src={gen.imageUrl}
                                                alt={gen.prompt}
                                                width={400}
                                                height={400}
                                                loading={isEager ? 'eager' : 'lazy'}
                                                priority={isEager}
                                                decoding="async"
                                                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                                                className="w-full h-auto object-contain opacity-0 transition-[opacity,transform] duration-500 group-hover:scale-105"
                                                style={{ width: '100%', height: 'auto' }}
                                                onLoadingComplete={(img) => { img.style.opacity = '1'; }}
                                                onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '1'; }}
                                            />
                                        )}

                                        {/* Overlay */}
                                        {!selectMode && (
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-between p-4">
                                                <div className="flex justify-end gap-2 transform -translate-y-4 group-hover:translate-y-0 transition-transform duration-300 delay-75">
                                                    <button
                                                        onClick={(e) => handleDownload(e, gen.imageUrl, gen.id, gen.type)}
                                                        className="p-2 bg-black/50 backdrop-blur-md rounded-full text-white hover:bg-white hover:text-black transition-colors"
                                                        title="Download"
                                                    >
                                                        <Download size={16} />
                                                    </button>
                                                    <button
                                                        onClick={(e) => handleShare(e, gen.id)}
                                                        className="p-2 bg-black/50 backdrop-blur-md rounded-full text-white hover:bg-white hover:text-black transition-colors"
                                                        title="Share"
                                                    >
                                                        <Share2 size={16} />
                                                    </button>
                                                </div>

                                                <div className="transform translate-y-4 group-hover:translate-y-0 transition-transform duration-300">
                                                    <p className="text-white font-medium line-clamp-3 mb-3 text-sm leading-relaxed text-shadow-sm">{gen.prompt}</p>
                                                    <div className="flex items-center justify-between text-xs text-neutral-400 border-t border-white/10 pt-3">
                                                        <span>{new Date(gen.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                        <button
                                                            onClick={(e) => handleSingleDelete(e, gen.id)}
                                                            className="p-1.5 hover:bg-red-500/20 hover:text-red-400 rounded-full transition-colors text-neutral-400"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>

            <PhotoViewer
                images={selectedImages}
                initialIndex={selectedIndex}
                isOpen={viewerOpen}
                onClose={() => setViewerOpen(false)}
                onDelete={handleViewerDelete}
                variant="history"
            />

            {shareItemId && (
                <ShareModal
                    generationId={shareItemId}
                    type={allGenerations.find((g: any) => g.id === shareItemId)?.type}
                    onClose={() => setShareItemId(null)}
                />
            )}
        </>
    );
};
