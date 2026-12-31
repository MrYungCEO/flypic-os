'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import {
  X, Sparkles, Download, Wand2, Copy, Clock, Loader2, ZoomIn, ZoomOut,
  Grid, ImageIcon, Video, Play, CheckSquare, Square, Trash2,
  ChevronLeft, ChevronRight, Heart, Share2, ExternalLink, Maximize2
} from 'lucide-react';
import { PhotoViewer, QuickAction } from './ui/PhotoViewer';
import { VideoTrimmerModal, type TrimmedVideo } from './video-trim/VideoTrimmerModal';
import { useHistoryHighlight } from '@/lib/agent-autonomy/history-highlight';
import { FeedVideo } from './gallery/FeedVideo';
import { RetryImg } from './gallery/RetryImg';
import { describeModel, formatPlayback, formatRelativeTime, formatTook, cssAspect, qualityLabel, resolutionLabel } from '@/lib/generation-meta';

export interface Generation {
  id: string;
  imageUrl: string;
  prompt: string;
  createdAt: string;
  model?: string;
  aspectRatio?: string;
  type?: 'image' | 'video';
  width?: number;
  height?: number;
  quality?: string | null;
  /** Generation time in ms (not playback length). */
  duration?: number | null;
  creditsUsed?: number | null;
  keySource?: string | null;
  modelName?: string | null;
  modelProvider?: string | null;
}

/** Feed row → focus-view inspector metadata. */
export function generationToMeta(g: Generation) {
  return {
    model: g.model ?? null,
    modelName: g.modelName ?? null,
    modelProvider: g.modelProvider ?? null,
    aspectRatio: g.aspectRatio ?? null,
    width: g.width ?? null,
    height: g.height ?? null,
    quality: g.quality ?? null,
    generationMs: g.duration ?? null,
    creditsUsed: g.creditsUsed ?? null,
    keySource: g.keySource ?? null,
    status: 'completed' as const,
  };
}

type MediaFilter = 'all' | 'image' | 'video';

interface HistoryMasonryPreviewProps {
  onUseAsReference?: (imageUrl: string) => void;
  onUsePrompt?: (prompt: string) => void;
  onQuickAction?: (action: QuickAction) => void;
  refreshTrigger?: number;
  maxItems?: number;
  fullPage?: boolean;
  faded?: boolean;
  showLoadMore?: boolean;
  infiniteScroll?: boolean;
  zoomLevel?: number;
  onZoomChange?: (level: number) => void;
  showZoomControl?: boolean;
  newImageIds?: string[];
  showMediaFilter?: boolean;
  defaultMediaFilter?: MediaFilter;
}

export const HistoryMasonryPreview: React.FC<HistoryMasonryPreviewProps> = ({
  onUseAsReference,
  onUsePrompt,
  onQuickAction,
  refreshTrigger = 0,
  maxItems = 12,
  fullPage = false,
  faded = false,
  showLoadMore = false,
  infiniteScroll = false,
  zoomLevel = 3,
  onZoomChange,
  showZoomControl = false,
  newImageIds = [],
  showMediaFilter = false,
  defaultMediaFilter = 'all',
}) => {
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [selectedGen, setSelectedGen] = useState<Generation | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>(defaultMediaFilter);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  // Facts learned from the loaded <video> (playback length, real pixel size).
  const [mediaById, setMediaById] = useState<Record<string, { durationSec: number; width: number; height: number }>>({});

  const sentinelRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Detect mobile for optimizations
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Lock body scroll
  useEffect(() => {
    if (selectedGen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [selectedGen]);

  useEffect(() => {
    if (newImageIds.length > 0 && containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [newImageIds]);

  // Use fewer items on mobile for faster initial load
  const effectiveMaxItems = isMobile ? Math.min(maxItems, 12) : maxItems;

  const fetchGenerations = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: String(effectiveMaxItems) });
      if (mediaFilter !== 'all') params.set('mediaType', mediaFilter);

      const response = await fetch(`/api/generations/history?${params}`);
      const data = await response.json();
      const gens = data.generations || [];
      setGenerations(gens);
      setHasMore(data.hasMore || false);
      setCursor(data.nextCursor || null);
      setLoadMoreFailed(false);
    } catch (error) {
      console.error('Failed to fetch generations:', error);
    } finally {
      setLoading(false);
    }
  }, [effectiveMaxItems, mediaFilter]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;

    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ limit: String(effectiveMaxItems) });
      if (cursor) params.set('cursor', cursor);
      if (mediaFilter !== 'all') params.set('mediaType', mediaFilter);

      const response = await fetch(`/api/generations/history?${params}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();

      if (data.generations) {
        setGenerations((prev) => [...prev, ...data.generations]);
        setHasMore(data.hasMore || false);
        setCursor(data.nextCursor || null);
      }
    } catch (error) {
      // Stop auto-loading: the sentinel is still on screen, so without this the
      // observer re-fires immediately and re-requests the same page forever.
      setLoadMoreFailed(true);
      console.error('Failed to load more generations:', error);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, hasMore, loadingMore, effectiveMaxItems, mediaFilter]);

  useEffect(() => {
    fetchGenerations();
  }, [fetchGenerations, refreshTrigger]);

  // Infinite scroll
  useEffect(() => {
    if (!infiniteScroll || !hasMore || loadingMore || loadMoreFailed || faded) return;

    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry.isIntersecting && hasMore && !loadingMore) {
          loadMore();
        }
      },
      {
        root: containerRef.current,
        rootMargin: isMobile ? '400px' : '200px',
        threshold: 0.1,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [infiniteScroll, hasMore, loadingMore, loadMoreFailed, loadMore, faded]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === generations.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(generations.map((g) => g.id)));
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
      setGenerations((prev) => prev.filter((g) => !selectedIds.has(g.id)));
      exitSelectMode();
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
    const selectedGens = generations.filter((g) => selectedIds.has(g.id));

    try {
      for (const gen of selectedGens) {
        try {
          const response = await fetch(gen.imageUrl);
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `flypic-${gen.id.slice(0, 8)}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          await new Promise((resolve) => setTimeout(resolve, 100));
        } catch (err) {
          console.error(`Failed to download ${gen.id}:`, err);
        }
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSingleDelete = async (id: string) => {
    if (!confirm('Delete this item? This cannot be undone.')) return;
    try {
      const res = await fetch(`/api/generations/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setGenerations((prev) => prev.filter((g) => g.id !== id));
      setSelectedGen(null);
    } catch (error) {
      console.error('Delete failed:', error);
    }
  };

  // Trim → a new, shorter video item at the top of the history.
  const [trimTarget, setTrimTarget] = useState<Generation | null>(null);
  const handleTrimmed = useCallback((item: TrimmedVideo) => {
    setGenerations((prev) => [
      { id: item.id, imageUrl: item.url, prompt: item.prompt, createdAt: item.createdAt, model: 'video-trim', type: 'video' },
      ...prev,
    ]);
    setViewerIndex(0);
  }, []);

  const handleQuickAction = (action: QuickAction) => {
    if (onQuickAction) {
      onQuickAction(action);
      setSelectedGen(null);
    }
  };

  const openViewer = (gen: Generation, index: number) => {
    setSelectedGen(gen);
    setViewerIndex(index);
  };

  // Autopilot integration — handle highlightHistory / previewHistory commands
  useHistoryHighlight({
    source: 'masonry-preview',
    onPreview: (generationId: string) => {
      const index = generations.findIndex((g) => g.id === generationId);
      if (index < 0) return false;
      openViewer(generations[index], index);
      return true;
    },
  });

  const navigateViewer = (direction: 'prev' | 'next') => {
    const newIndex = direction === 'next'
      ? (viewerIndex + 1) % generations.length
      : (viewerIndex - 1 + generations.length) % generations.length;
    setViewerIndex(newIndex);
    setSelectedGen(generations[newIndex]);
  };

  // Get column count for masonry - responsive to screen size
  const getColumnCount = useMemo(() => {
    if (isMobile) {
      // Mobile: always 2 columns regardless of zoom
      return 2;
    }
    switch (zoomLevel) {
      case 1: return fullPage ? 5 : 3;
      case 2: return fullPage ? 6 : 4;
      case 3: return fullPage ? 7 : 5;
      case 4: return fullPage ? 8 : 6;
      case 5: return fullPage ? 10 : 7;
      default: return fullPage ? 7 : 5;
    }
  }, [zoomLevel, fullPage, isMobile]);

  const isNewImage = (id: string) => newImageIds.includes(id);

  if (loading) {
    if (fullPage) {
      return (
        <div className="w-full h-full flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-full border-2 border-purple-500/30 border-t-purple-500 animate-spin" />
            <span className="text-[10px] uppercase tracking-[0.2em] text-white/40">Loading gallery...</span>
          </div>
        </div>
      );
    }
    return null;
  }

  if (generations.length === 0) {
    return null;
  }

  return (
    <>
      <div className={`${fullPage ? 'w-full h-full flex flex-col px-2 sm:px-4 lg:px-6' : 'w-full max-w-7xl mx-auto px-2 sm:px-4 mt-8 mb-4'} ${faded ? 'pointer-events-none' : ''}`}>
        {/* Header */}
        <div className={`flex flex-wrap items-center gap-2 mb-3 sm:mb-4 transition-opacity ${faded ? 'opacity-20' : 'opacity-60 hover:opacity-80'}`}>
          <Clock className="w-3.5 h-3.5 text-white/50 hidden sm:block" />
          <span className="text-[10px] uppercase tracking-[0.2em] text-white/50 font-medium hidden sm:block">Recent Creations</span>

          {showMediaFilter && !faded && (
            <div className="flex items-center gap-1 bg-white/5 rounded-full p-0.5 border border-white/10">
              <button
                onClick={() => setMediaFilter('all')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium transition-all ${
                  mediaFilter === 'all'
                    ? 'bg-purple-500/80 text-white shadow-lg shadow-purple-500/30'
                    : 'text-white/50 hover:text-white/80 hover:bg-white/5'
                }`}
              >
                <Grid className="w-3 h-3" />
                All
              </button>
              <button
                onClick={() => setMediaFilter('image')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium transition-all ${
                  mediaFilter === 'image'
                    ? 'bg-blue-500/80 text-white shadow-lg shadow-blue-500/30'
                    : 'text-white/50 hover:text-white/80 hover:bg-white/5'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                Images
              </button>
              <button
                onClick={() => setMediaFilter('video')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium transition-all ${
                  mediaFilter === 'video'
                    ? 'bg-pink-500/80 text-white shadow-lg shadow-pink-500/30'
                    : 'text-white/50 hover:text-white/80 hover:bg-white/5'
                }`}
              >
                <Video className="w-3 h-3" />
                Videos
              </button>
            </div>
          )}

          {!faded && (
            <div className="ml-auto flex items-center gap-2">
              {!selectMode ? (
                <button
                  onClick={() => setSelectMode(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all text-[10px] font-medium text-white/60 hover:text-white"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  Select
                </button>
              ) : (
                <>
                  <button
                    onClick={exitSelectMode}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all text-[10px] font-medium text-white/60 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                  <button
                    onClick={handleSelectAll}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all text-[10px] font-medium text-white/60 hover:text-white"
                  >
                    {selectedIds.size === generations.length ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                    {selectedIds.size === generations.length ? 'Deselect All' : 'Select All'}
                  </button>
                  {selectedIds.size > 0 && (
                    <>
                      <button
                        onClick={handleBulkDownload}
                        disabled={isDownloading}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600/80 hover:bg-blue-600 border border-blue-500/30 rounded-full transition-all text-[10px] font-medium text-white disabled:opacity-50"
                      >
                        {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        {selectedIds.size}
                      </button>
                      <button
                        onClick={handleBatchDelete}
                        disabled={isDeleting}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600/80 hover:bg-red-600 border border-red-500/30 rounded-full transition-all text-[10px] font-medium text-white disabled:opacity-50"
                      >
                        {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        {selectedIds.size}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {showZoomControl && onZoomChange && !faded && !isMobile && (
            <div className="ml-auto flex items-center gap-3 bg-white/5 rounded-full px-3 py-1.5 border border-white/10">
              <ZoomOut className="w-3.5 h-3.5 text-white/40" />
              <input
                type="range"
                min="1"
                max="5"
                value={zoomLevel}
                onChange={(e) => onZoomChange(Number(e.target.value))}
                className="w-20 h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-purple-500"
              />
              <ZoomIn className="w-3.5 h-3.5 text-white/40" />
            </div>
          )}
        </div>

        {/* True Masonry Grid with Aspect Ratio Preservation */}
        <div 
          ref={containerRef} 
          className={`${fullPage ? 'flex-1 overflow-y-auto scrollbar-styled' : ''}`}
        >
          {/* CSS Columns Masonry - images flow naturally with their aspect ratios */}
          <div
            className="gap-2 sm:gap-3 space-y-2 sm:space-y-3 transition-all duration-300"
            style={{ columnCount: getColumnCount }}
          >
            <AnimatePresence mode="popLayout">
              {generations.map((gen, index) => {
                const isSelected = selectedIds.has(gen.id);
                const isNew = isNewImage(gen.id);

                return (
                  <motion.div
                    key={gen.id}
                    data-gen-id={gen.id}
                    data-kind={gen.type === 'video' ? 'video' : 'image'}
                    layout
                    initial={isMobile ? { opacity: 0 } : isNew ? { opacity: 0, scale: 0.5 } : { opacity: 0, y: 20 }}
                    animate={{
                      opacity: isSelected ? 0.7 : 1,
                      scale: isSelected ? 0.98 : 1,
                      y: 0,
                    }}
                    exit={{ opacity: 0 }}
                    transition={
                      isMobile
                        ? { duration: 0.15 }
                        : isNew
                        ? { type: 'spring', stiffness: 400, damping: 30, delay: index * 0.05 }
                        : { delay: Math.min(index * 0.02, 0.3), duration: 0.3 }
                    }
                    className={`relative break-inside-avoid mb-2 sm:mb-3 ${
                      selectMode || faded ? '' : 'cursor-pointer'
                    } group ${isSelected ? 'ring-2 ring-indigo-400 z-10 rounded-2xl' : ''} ${
                      isNew ? 'ring-2 ring-purple-400/80 shadow-[0_0_30px_rgba(168,85,247,0.4)] rounded-2xl' : ''
                    }`}
                    onMouseEnter={() => !isMobile && !faded && !selectMode && setHoveredId(gen.id)}
                    onMouseLeave={() => !isMobile && !faded && !selectMode && setHoveredId(null)}
                    onClick={() => {
                      if (selectMode) toggleSelect(gen.id);
                      else if (!faded) {
                        const itemIndex = generations.findIndex((g) => g.id === gen.id);
                        openViewer(gen, itemIndex);
                      }
                    }}
                  >
                    {/* Selection Checkbox */}
                    {selectMode && (
                      <div
                        className="absolute top-2 right-2 z-30"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(gen.id);
                        }}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-6 h-6 text-indigo-400 drop-shadow-lg" />
                        ) : (
                          <Square className="w-6 h-6 text-white/60 drop-shadow-lg" />
                        )}
                      </div>
                    )}

                    {(() => {
                      const isVideo = gen.type === 'video';
                      const hovered = hoveredId === gen.id && !selectMode;
                      const model = describeModel(gen.model, gen.modelName, gen.modelProvider);
                      const media = mediaById[gen.id];
                      const aspect = cssAspect(gen.width || media?.width, gen.height || media?.height, gen.aspectRatio) ?? (isVideo ? '16 / 9' : undefined);
                      const playback = media?.durationSec;
                      // Landscape tiles in narrow columns are too short for the prompt line.
                      const tw = gen.width || media?.width;
                      const th = gen.height || media?.height;
                      const wideTile = tw && th ? th / tw < 0.8 : isVideo;
                      const took = formatTook(gen.duration);
                      const tier = resolutionLabel(gen.width, gen.height) === '4K' ? '4K' : qualityLabel(gen.quality) === 'HD' || qualityLabel(gen.quality) === 'Ultra' ? qualityLabel(gen.quality) : null;
                      return (
                        <div
                          className={`relative w-full overflow-hidden rounded-2xl transition-[transform,box-shadow,opacity,filter] duration-300 ease-out ${
                            faded ? 'opacity-15 grayscale blur-[1px]' : ''
                          } ${hovered ? '-translate-y-0.5' : ''}`}
                          style={{
                            aspectRatio: aspect,
                            background: 'linear-gradient(145deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.015) 100%)',
                            boxShadow: hovered
                              ? '0 18px 40px -16px rgba(0,0,0,0.85), 0 0 0 1px rgba(168,85,247,0.45), 0 0 28px -6px rgba(168,85,247,0.35)'
                              : '0 8px 24px -14px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.06)',
                          }}
                        >
                          {isVideo ? (
                            <FeedVideo
                              src={gen.imageUrl}
                              active={hovered}
                              hideBadge
                              className={aspect ? 'absolute inset-0' : 'aspect-video'}
                              onMetadata={(info) => {
                                setMediaById((m) => (m[gen.id] ? m : { ...m, [gen.id]: info }));
                              }}
                            />
                          ) : (
                            <RetryImg
                              src={gen.imageUrl}
                              alt={gen.prompt}
                              className={`${aspect ? 'absolute inset-0 h-full object-cover' : 'h-auto object-contain'} w-full ${hovered ? 'scale-[1.03]' : ''}`}
                              eager={index < 8}
                              highPriority={index < 4}
                            />
                          )}

                          {/* Top chips */}
                          {!selectMode && (
                            <div className="pointer-events-none absolute left-2 right-2 top-2 z-10 flex items-start justify-between gap-1">
                              <div className="flex flex-wrap items-center gap-1">
                                {isNew ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow-lg">
                                    <Sparkles className="h-2.5 w-2.5" /> New
                                  </span>
                                ) : null}
                                {isVideo && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-md">
                                    <Play className="h-2.5 w-2.5 fill-current" />
                                    {formatPlayback(playback) ?? 'Video'}
                                  </span>
                                )}
                              </div>
                              {tier && (
                                <span className="rounded-full border border-amber-200/20 bg-black/55 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-amber-100/90 backdrop-blur-md">
                                  {tier}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Meta footer: always on touch, on hover with pointer */}
                          {!selectMode && !faded && (
                            <div
                              className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 transition-opacity duration-300 ${
                                hovered || isMobile ? 'opacity-100' : 'opacity-0'
                              }`}
                            >
                              <div className="bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pb-2 pt-8 sm:px-3 sm:pb-2.5">
                                {hovered && gen.prompt && !wideTile && (
                                  <p className="mb-1.5 line-clamp-2 text-[11px] font-light leading-snug text-white/85">{gen.prompt}</p>
                                )}
                                <div className="flex items-center justify-between gap-2">
                                  <span className="min-w-0 truncate text-[10px] font-semibold tracking-wide text-white/90 sm:text-[11px]" title={model?.provider}>
                                    {model?.name ?? (isVideo ? 'Video' : 'Image')}
                                  </span>
                                  <span className="flex-shrink-0 font-mono text-[9px] text-white/50 sm:text-[10px]">
                                    {hovered && took ? `${took} · ` : ''}{formatRelativeTime(gen.createdAt)}
                                  </span>
                                </div>
                                {hovered && model?.provider && (
                                  <span className="mt-0.5 block truncate text-[9px] uppercase tracking-[0.14em] text-white/40">{model.provider}</span>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Open hint */}
                          {!selectMode && (
                            <div
                              className={`pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 transition-all duration-300 ${
                                hovered ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
                              }`}
                            >
                              <div className="rounded-full border border-white/20 bg-black/40 p-2.5 backdrop-blur-md">
                                <Maximize2 className="h-4 w-4 text-white" />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* Infinite Scroll Sentinel */}
          {infiniteScroll && (
            <>
              {loadingMore && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-center items-center gap-3 py-8">
                  <div className="w-8 h-8 rounded-full border-2 border-purple-500/30 border-t-purple-500 animate-spin" />
                  <span className="text-[10px] uppercase tracking-[0.2em] text-white/40">Loading more...</span>
                </motion.div>
              )}

              {hasMore && !loadingMore && !loadMoreFailed && <div ref={sentinelRef} className="w-full h-4 mt-4" aria-hidden="true" />}

              {hasMore && !loadingMore && loadMoreFailed && (
                <div className="flex justify-center py-6">
                  <button
                    onClick={() => { setLoadMoreFailed(false); loadMore(); }}
                    className="px-4 py-2 rounded-xl text-xs text-white/70 bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] hover:text-white transition-colors"
                  >
                    Couldn&apos;t load more — retry
                  </button>
                </div>
              )}

              {!hasMore && generations.length > 0 && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center justify-center py-8 gap-2">
                  <div className="w-12 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                  <span className="text-[10px] uppercase tracking-[0.2em] text-white/30">End of gallery</span>
                </motion.div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Integrated PhotoViewer - Floating Glassmorphism HUD */}
      <PhotoViewer
        images={generations.map((g) => ({
          url: g.imageUrl,
          prompt: g.prompt,
          timestamp: new Date(g.createdAt).getTime(),
          type: g.type,
          meta: { ...generationToMeta(g), playbackSec: mediaById[g.id]?.durationSec ?? null },
        }))}
        initialIndex={viewerIndex}
        isOpen={!!selectedGen}
        onClose={() => setSelectedGen(null)}
        onNavigate={navigateViewer}
        onQuickAction={handleQuickAction}
        onDelete={(index) => handleSingleDelete(generations[index]?.id)}
        onTrim={(index) => {
          const gen = generations[index];
          if (!gen) return;
          setSelectedGen(null);
          setTrimTarget(gen);
        }}
        showQuickActions={true}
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

export default HistoryMasonryPreview;
