'use client';

import React, { useState, useCallback } from 'react';
import Image from 'next/image';
import { MoreHorizontal, Play, ZoomIn, CheckSquare, Square, X, Trash2, Download, Loader2, Scissors } from 'lucide-react';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';
import { VideoTrimmerModal, type TrimmedVideo } from './video-trim/VideoTrimmerModal';

interface Generation {
    id: string;
    imageUrl: string;
    originalUrl?: string;
    prompt: string;
    createdAt: Date;
    type?: string;
}

interface DashboardGalleryProps {
    generations: Generation[];
    onDeleted?: (ids: string[]) => void;
    /** A trimmed copy of a video was saved to the library. */
    onCreated?: (gen: Generation) => void;
}

export const DashboardGallery: React.FC<DashboardGalleryProps> = ({ generations, onDeleted, onCreated }) => {
    const [trimTarget, setTrimTarget] = useState<Generation | null>(null);
    const handleTrimmed = useCallback((item: TrimmedVideo) => {
        onCreated?.({ id: item.id, imageUrl: item.url, prompt: item.prompt, createdAt: new Date(item.createdAt), type: 'video' });
    }, [onCreated]);
    const [viewerOpen, setViewerOpen] = useState(false);
    const [selectedIndex, setSelectedIndex] = useState(0);
    
    // Multi-select state
    const [selectMode, setSelectMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isDeleting, setIsDeleting] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);

    const images: PhotoViewerImage[] = generations.filter(g => g.type !== 'video').map(gen => ({
        url: gen.imageUrl,
        originalUrl: gen.originalUrl,
        prompt: gen.prompt,
        timestamp: new Date(gen.createdAt).getTime(),
    }));

    const handleImageClick = (index: number, isVideo: boolean) => {
        if (selectMode) {
            const gen = generations[index];
            if (gen) toggleSelect(gen.id);
            return;
        }
        if (isVideo) return;
        setSelectedIndex(index);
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
        if (selectedIds.size === generations.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(generations.map(g => g.id)));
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

    const handleBulkDownload = async () => {
        if (selectedIds.size === 0) return;
        
        setIsDownloading(true);
        const selectedGens = generations.filter(g => selectedIds.has(g.id));
        
        try {
            // Download each file sequentially to avoid overwhelming the browser
            for (const gen of selectedGens) {
                try {
                    const response = await fetch(gen.imageUrl);
                    const blob = await response.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `nanocanvas-${gen.id.slice(0, 8)}.png`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    
                    // Small delay to prevent browser throttling
                    await new Promise(resolve => setTimeout(resolve, 100));
                } catch (err) {
                    console.error(`Failed to download ${gen.id}:`, err);
                }
            }
        } finally {
            setIsDownloading(false);
        }
    };

    const handleSingleDownload = async (e: React.MouseEvent, imageUrl: string, id: string) => {
        e.stopPropagation();
        try {
            const response = await fetch(imageUrl);
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `nanocanvas-${id.slice(0, 8)}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Download failed:', error);
            // Fallback: try direct download via anchor (works for same-origin, may trigger browser download dialog for cross-origin)
            const a = document.createElement('a');
            a.href = imageUrl;
            a.download = `nanocanvas-${id.slice(0, 8)}.png`;
            a.target = '_blank';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        }
    };

    const handleViewerDelete = (index: number) => {
        const gen = generations[index];
        if (!gen) return;
        handleSingleDelete({ stopPropagation: () => {} } as React.MouseEvent, gen.id);
        setViewerOpen(false);
    };

    return (
        <>
            {/* Selection Toolbar */}
            <div className="flex items-center gap-3 mb-4">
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
                            {selectedIds.size === generations.length ? <CheckSquare size={16} /> : <Square size={16} />}
                            {selectedIds.size === generations.length ? 'Deselect All' : 'Select All'}
                        </button>
                        {selectedIds.size > 0 && (
                            <>
                                <button
                                    onClick={handleBulkDownload}
                                    disabled={isDownloading}
                                    className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isDownloading ? (
                                        <Loader2 size={16} className="animate-spin" />
                                    ) : (
                                        <Download size={16} />
                                    )}
                                    {isDownloading ? 'Downloading...' : `Download (${selectedIds.size})`}
                                </button>
                                <button
                                    onClick={handleBatchDelete}
                                    disabled={isDeleting}
                                    className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {isDeleting ? (
                                        <Loader2 size={16} className="animate-spin" />
                                    ) : (
                                        <Trash2 size={16} />
                                    )}
                                    {isDeleting ? 'Deleting...' : `Delete (${selectedIds.size})`}
                                </button>
                            </>
                        )}
                    </>
                )}
            </div>

            {/* Masonry Grid */}
            <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 gap-3 md:gap-4">
                {generations.map((gen, index) => {
                    const isVideo = gen.type === 'video';
                    const isSelected = selectedIds.has(gen.id);
                    
                    return (
                        <div
                            key={gen.id}
                            className="break-inside-avoid mb-3 md:mb-4"
                        >
                            <div
                                className={`group relative bg-neutral-900 rounded-2xl overflow-hidden border transition-all duration-300 cursor-pointer ${
                                    isSelected
                                        ? 'border-indigo-500 ring-2 ring-indigo-500/40'
                                        : isVideo
                                            ? 'border-pink-500/30 hover:border-pink-500/50'
                                            : 'border-white/5 hover:border-purple-500/50 hover:shadow-[0_0_40px_-10px_rgba(139,92,246,0.3)]'
                                }`}
                                onClick={() => handleImageClick(index, isVideo)}
                            >
                                {isVideo ? (
                                    <>
                                        <video
                                            src={gen.imageUrl}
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
                                        <div className="absolute top-3 left-3 px-2 py-1 bg-pink-600/90 backdrop-blur-sm rounded-md text-[10px] font-bold text-white uppercase tracking-wider flex items-center gap-1 shadow-lg shadow-pink-500/30">
                                            <Play size={10} />
                                            Video
                                        </div>
                                    </>
                                ) : (
                                    <img
                                        src={gen.imageUrl}
                                        alt={gen.prompt}
                                        loading="lazy"
                                        className="w-full h-auto block transition-transform duration-700 group-hover:scale-105"
                                    />
                                )}
                                
                                {/* Selection checkbox (only in select mode) */}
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
                                
                                {/* Hover Overlay (hidden in select mode) */}
                                {!selectMode && (
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-4">
                                        <div className="transform translate-y-4 group-hover:translate-y-0 transition-transform duration-300">
                                            <p className="text-white font-medium line-clamp-2 mb-3 text-sm leading-relaxed">{gen.prompt}</p>
                                            <div className="flex items-center justify-between text-xs text-neutral-400 border-t border-white/10 pt-3">
                                                <span className="font-mono text-[10px] uppercase tracking-wider">{new Date(gen.createdAt).toLocaleDateString()}</span>
                                                <div className="flex items-center gap-2">
                                                    {!isVideo && (
                                                        <button
                                                            className="p-1.5 hover:bg-white/20 rounded-full transition-colors text-white backdrop-blur-sm bg-white/10"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleImageClick(index, isVideo);
                                                            }}
                                                        >
                                                            <ZoomIn size={14} />
                                                        </button>
                                                    )}
                                                    {isVideo && (
                                                        <button
                                                            className="p-1.5 hover:bg-white/20 rounded-full transition-colors text-white backdrop-blur-sm bg-white/10"
                                                            onClick={(e) => { e.stopPropagation(); setTrimTarget(gen); }}
                                                            title="Trim"
                                                            aria-label="Trim video"
                                                        >
                                                            <Scissors size={14} />
                                                        </button>
                                                    )}
                                                    <button
                                                        className="p-1.5 hover:bg-white/20 rounded-full transition-colors text-white backdrop-blur-sm bg-white/10"
                                                        onClick={(e) => handleSingleDownload(e, gen.imageUrl, gen.id)}
                                                        title="Download"
                                                    >
                                                        <Download size={14} />
                                                    </button>
                                                    <button
                                                        className="p-1.5 hover:bg-red-500/20 rounded-full transition-colors text-red-400 backdrop-blur-sm bg-white/10"
                                                        onClick={(e) => handleSingleDelete(e, gen.id)}
                                                        title="Delete"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            <PhotoViewer
                images={images}
                initialIndex={selectedIndex}
                isOpen={viewerOpen}
                onClose={() => setViewerOpen(false)}
                onDelete={handleViewerDelete}
            />
            <VideoTrimmerModal
                isOpen={!!trimTarget}
                source={trimTarget ? { libraryId: trimTarget.id, url: trimTarget.imageUrl, label: trimTarget.prompt } : null}
                onClose={() => setTrimTarget(null)}
                onTrimmed={handleTrimmed}
            />
        </>
    );
};

export default DashboardGallery;
