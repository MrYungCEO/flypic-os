'use client';

import React, { useEffect, useCallback, useState, useRef, useMemo } from 'react';
import {
  X, Download, Copy, ChevronLeft, ChevronRight, Check, Loader2,
  Shuffle, Play, Flag, Trash2, Wand2, Info, AlertCircle,
  ChevronUp, ChevronDown, Maximize2, ImageOff, Heart, Share2, ExternalLink, Eraser, Sparkles, BookmarkPlus, Scissors
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import { dispatchOnboardingComplete } from '@/lib/onboarding-events';
import type { GenerationMeta } from '@/lib/generation-meta';
import { ViewerInspector, type LiveMediaInfo } from './ViewerInspector';
import { thumbUrl } from '@/lib/media-thumb';

export interface PhotoViewerImage {
  url: string;
  id?: string;
  prompt?: string;
  timestamp?: number;
  type?: 'image' | 'video';
  /** Provider original (download fallback). */
  originalUrl?: string;
  /** Generation metadata shown in the inspector (model, params, timing). */
  meta?: GenerationMeta;
  /** Like count for community/gallery images */
  likeCount?: number;
  /** Whether current user has liked this image */
  isLiked?: boolean;
  /** Tags for community images */
  tags?: string[];
  /** User info for community images */
  user?: {
    displayName?: string | null;
    avatarUrl?: string | null;
  };
}

export interface QuickAction {
  type: 'start_frame' | 'end_frame' | 'motion_transfer' | 'face_swap' | 'crop' | 'edit' | 'upscale' | 'bg_remove' | 'skin_enhance';
  imageUrl: string;
  prompt?: string;
}

// Error state interface
interface ViewerError {
  type: 'load' | 'download' | 'copy' | 'delete';
  message: string;
  recoverable: boolean;
}

interface PhotoViewerProps {
  images: PhotoViewerImage[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
  onNavigate?: (direction: 'prev' | 'next') => void;
  onQuickAction?: (action: QuickAction) => void;
  onDelete?: (index: number) => void;
  /** Open the trimmer for the video at this index (button shows only for videos). */
  onTrim?: (index: number) => void;
  onShare?: (imageUrl: string) => void;
  onSaveToProject?: (imageUrl: string) => void;
  /** Callback for liking an image (community/history) */
  onLike?: (imageId: string) => void;
  /** Callback for copying prompt text */
  onCopyPrompt?: (prompt: string) => void;
  /** Callback for saving prompt to library */
  onSavePrompt?: (prompt: string, thumbnailUrl: string) => void;
  /** Callback to open image externally */
  onOpenExternal?: (imageUrl: string) => void;
  showQuickActions?: boolean;
  /** Variant for different page contexts */
  variant?: 'generate' | 'history' | 'community';
  /** Optional bottom spacing offset (in pixels) to account for fixed UI elements like docks */
  bottomOffset?: number;
}

export const PhotoViewer: React.FC<PhotoViewerProps> = ({
  images,
  initialIndex = 0,
  isOpen,
  onClose,
  onNavigate,
  onQuickAction,
  onDelete,
  onTrim,
  onShare,
  onSaveToProject,
  onLike,
  onCopyPrompt,
  onSavePrompt,
  onOpenExternal,
  showQuickActions = true,
  variant = 'generate',
  bottomOffset = 0,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const [showActions, setShowActions] = useState(true);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
  const [isMobile, setIsMobile] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  const [error, setError] = useState<ViewerError | null>(null);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoAttempt, setVideoAttempt] = useState(0);
  const [liveInfo, setLiveInfo] = useState<LiveMediaInfo>({});
  const [thumbFailed, setThumbFailed] = useState(false);
  // Portal target: render on document.body so no ancestor stacking context
  // (the studio's z-10 scroll column, transformed motion parents) can trap
  // the viewer underneath the generate dock or app chrome.
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);

  const currentImage = images[currentIndex];
  const hasMultiple = images.length > 1;

  // Responsive detection with debounce
  useEffect(() => {
    const checkResponsive = () => {
      const width = window.innerWidth;
      setIsMobile(width < 640); // sm breakpoint
      setIsTablet(width >= 640 && width < 1024); // md-lg breakpoint
    };

    checkResponsive();
    let resizeTimer: ReturnType<typeof setTimeout>;

    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(checkResponsive, 100);
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(resizeTimer);
    };
  }, []);

  // Reset index when images or isOpen changes
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(initialIndex);
      setImageLoaded(false);
      setImageError(false);
      setPromptExpanded(false);
      setShowActions(true);
      setError(null);
    }
  }, [isOpen, initialIndex]);

  // Reset states when image changes
  useEffect(() => {
    setImageLoaded(false);
    setImageError(false);
    setPromptExpanded(false);
    setVideoReady(false);
    setVideoError(false);
    setLiveInfo({});
    setThumbFailed(false);
  }, [currentIndex, isOpen]);

  // Estimate the frame rate of the playing video from presented frames
  // (requestVideoFrameCallback; silently skipped where unsupported).
  useEffect(() => {
    const v = videoRef.current as (HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number, m: { presentedFrames: number; mediaTime: number }) => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    }) | null;
    if (!v || !videoReady || typeof v.requestVideoFrameCallback !== 'function') return;
    // Use the shortest media-time step between presented frames: dropped
    // frames (a busy device) make steps longer, never shorter.
    let last: number | null = null;
    let minStep = Infinity;
    let elapsed = 0;
    let id = 0;
    let done = false;
    const tick = (_now: number, m: { presentedFrames: number; mediaTime: number }) => {
      if (done) return;
      if (last != null) {
        const step = m.mediaTime - last;
        if (step > 1 / 121 && step < minStep) minStep = step;
        if (step > 0) elapsed += step;
      }
      last = m.mediaTime;
      if (elapsed >= 1.5 && Number.isFinite(minStep)) {
        const raw = 1 / minStep;
        const common = [24, 25, 30, 48, 50, 60];
        const snapped = common.find((c) => Math.abs(c - raw) <= 1.5) ?? Math.round(raw);
        setLiveInfo((prev) => ({ ...prev, fps: snapped }));
        done = true;
        return;
      }
      id = v.requestVideoFrameCallback!(tick);
    };
    id = v.requestVideoFrameCallback(tick);
    return () => {
      done = true;
      v.cancelVideoFrameCallback?.(id);
    };
  }, [videoReady, currentIndex]);

  // Clear error after 5 seconds
  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  // Keyboard navigation with accessibility
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isOpen) return;

      // Never intercept keyboard events targeting inputs, textareas, or contenteditable
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;

      // Prevent scrolling when modal is open
      if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
        e.preventDefault();
      }

      switch (e.key) {
        case 'Escape':
          onClose();
          break;
        case 'ArrowLeft':
          if (hasMultiple) {
            if (onNavigate) onNavigate('prev');
            else setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
          }
          break;
        case 'ArrowRight':
          if (hasMultiple) {
            if (onNavigate) onNavigate('next');
            else setCurrentIndex((prev) => (prev + 1) % images.length);
          }
          break;
        case ' ':
          setShowActions((prev) => !prev);
          break;
      }
    },
    [isOpen, onClose, hasMultiple, images.length, onNavigate]
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Body scroll lock with cleanup
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    const originalPaddingRight = document.body.style.paddingRight;

    if (isOpen) {
      // Account for scrollbar width to prevent layout shift
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }
    }

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
    };
  }, [isOpen]);

  // Touch swipe handling for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null || !hasMultiple) return;

    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;
    const minSwipeDistance = 50;

    if (Math.abs(diff) > minSwipeDistance) {
      if (diff > 0) {
        // Swiped left - next
        if (onNavigate) onNavigate('next');
        else setCurrentIndex((prev) => (prev + 1) % images.length);
      } else {
        // Swiped right - prev
        if (onNavigate) onNavigate('prev');
        else setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
      }
    }
    setTouchStartX(null);
  };

  // Download with error handling
  const handleDownload = async () => {
    const downloadUrl = currentImage?.originalUrl || currentImage?.url;
    if (!downloadUrl) {
      setError({ type: 'download', message: 'No image URL available', recoverable: false });
      return;
    }

    setIsDownloading(true);
    setError(null);

    try {
      const response = await fetch(downloadUrl, {
        mode: 'cors',
        headers: { 'Accept': 'image/*,video/*,*/*' }
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `flypic-${Date.now()}.${currentImage.type === 'video' ? 'mp4' : 'png'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      dispatchOnboardingComplete('getting-started', 'download-creation');
    } catch (error) {
      console.error('Download failed:', error);
      // Fallback: open in new tab
      try {
        window.open(downloadUrl, '_blank');
      } catch {
        setError({ type: 'download', message: 'Download failed. Try right-clicking the image.', recoverable: true });
      }
    } finally {
      setIsDownloading(false);
    }
  };

  // Copy with error handling
  const handleCopy = async () => {
    if (!currentImage?.url) {
      setError({ type: 'copy', message: 'No image URL available', recoverable: false });
      return;
    }

    try {
      // Try to fetch and copy as image
      const response = await fetch(currentImage.url, { mode: 'cors' });
      const blob = await response.blob();
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (clipboardError) {
      // Fallback: copy URL as text
      try {
        await navigator.clipboard.writeText(currentImage.url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        setError({ type: 'copy', message: 'Copy failed. Please try downloading instead.', recoverable: true });
      }
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
    setLiveInfo({ width: img.naturalWidth, height: img.naturalHeight });
    setImageLoaded(true);
    setImageError(false);
  };

  const handleImageError = () => {
    setImageLoaded(false);
    setImageError(true);
    setError({ type: 'load', message: 'Failed to load image. It may have been deleted or moved.', recoverable: true });
  };

  const handleDelete = () => {
    if (!onDelete) return;

    // More accessible confirmation
    const confirmed = window.confirm('Delete this item? This cannot be undone.');
    if (confirmed) {
      try {
        onDelete(currentIndex);
      } catch (err) {
        setError({ type: 'delete', message: 'Failed to delete. Please try again.', recoverable: true });
      }
    }
  };

  const handleCopyPrompt = async () => {
    if (!currentImage?.prompt) {
      setError({ type: 'copy', message: 'No prompt to copy', recoverable: false });
      return;
    }

    try {
      await navigator.clipboard.writeText(currentImage.prompt);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2000);
      // Also call the prop callback if provided
      if (onCopyPrompt) onCopyPrompt(currentImage.prompt);
    } catch {
      setError({ type: 'copy', message: 'Failed to copy prompt', recoverable: true });
    }
  };

  // Prompt handling
  const promptText = currentImage?.prompt || '';
  const promptNeedsTruncation = promptText.length > (isMobile ? 100 : 200);
  const displayPrompt = promptExpanded
    ? promptText
    : promptText.slice(0, isMobile ? 100 : 200) + (promptText.length > (isMobile ? 100 : 200) ? '...' : '');

  // Memoize animations for performance
  const backdropVariants = useMemo(() => ({
    hidden: { opacity: 0 },
    visible: { opacity: 1 },
  }), []);

  const contentVariants = useMemo(() => ({
    hidden: { scale: 0.9, opacity: 0 },
    visible: { scale: 1, opacity: 1 },
  }), []);

  if (!isOpen || !currentImage || !portalReady) return null;

  const viewer = (
    <motion.div
      ref={containerRef}
      initial="hidden"
      animate="visible"
      exit="hidden"
      variants={backdropVariants}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      className="fixed inset-0 z-[9999] flex items-center justify-center isolate"
      data-flypic-viewer=""
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
    >
      {/* Enhanced Glass Backdrop */}
      <motion.div
        className="absolute inset-0 backdrop-blur-md saturate-[160%]"
        style={{
          background: 'linear-gradient(135deg, rgba(5, 5, 10, 0.92) 0%, rgba(10, 10, 20, 0.88) 50%, rgba(5, 5, 10, 0.92) 100%)',
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      />

      {/* Animated Ambient Lighting Effects */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <motion.div
          className="absolute -top-[60%] -left-[30%] w-[80%] h-[80%] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(139, 92, 246, 0.12) 0%, transparent 65%)',
            filter: 'blur(120px)',
          }}
          animate={{
            scale: [1, 1.1, 1],
            opacity: [0.5, 0.8, 0.5],
          }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute -bottom-[60%] -right-[30%] w-[80%] h-[80%] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(236, 72, 153, 0.1) 0%, transparent 65%)',
            filter: 'blur(100px)',
          }}
          animate={{
            scale: [1.1, 1, 1.1],
            opacity: [0.6, 0.3, 0.6],
          }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
        />
        {/* Top highlight line */}
        <div
          className="absolute top-0 left-0 right-0 h-px opacity-30"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.3) 20%, rgba(139, 92, 246, 0.4) 50%, rgba(255, 255, 255, 0.3) 80%, transparent 100%)',
          }}
        />
      </div>

      {/* Error Toast */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="absolute top-20 left-1/2 -translate-x-1/2 z-[10000] max-w-md mx-4"
          >
            <div
              className="flex items-center gap-3 px-6 py-4 rounded-2xl backdrop-blur-xl border"
              style={{
                background: 'rgba(220, 38, 38, 0.15)',
                borderColor: 'rgba(220, 38, 38, 0.3)',
                boxShadow: '0 10px 40px rgba(220, 38, 38, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
              }}
              role="alert"
            >
              <AlertCircle className="w-5 h-5 flex-shrink-0" style={{ color: '#fca5a5' }} />
              <p className="text-sm font-medium" style={{ color: '#fee2e2' }}>{error.message}</p>
              <button
                onClick={() => setError(null)}
                className="ml-2 p-1 hover:bg-white/10 rounded-full transition-colors"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" style={{ color: '#fca5a5' }} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Container */}
      <motion.div
        initial="hidden"
        animate="visible"
        exit="hidden"
        variants={contentVariants}
        transition={{ type: 'spring', damping: 30, stiffness: 350 }}
        className="relative w-full h-full flex flex-col"
        style={{
          paddingBottom: bottomOffset > 0 ? bottomOffset + 16 : 0,
        }}
      >
        {/* Top Floating Glass HUD */}
        <motion.div
          initial={{ y: -50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.1, type: 'spring', damping: 25, stiffness: 300 }}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-0 left-0 right-0 z-50 p-3 sm:p-4 lg:p-6"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            {/* Left: Navigation & Info */}
            <div className="flex items-center gap-2 sm:gap-3">
              {hasMultiple && (
                <div
                  className="hidden sm:flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-full backdrop-blur-xl border transition-all duration-300"
                  style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <button
                    onClick={() => onNavigate ? onNavigate('prev') : setCurrentIndex((p) => (p - 1 + images.length) % images.length)}
                    className="p-1.5 sm:p-2 hover:bg-white/10 rounded-full transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
                    style={{ color: 'rgba(255, 255, 255, 0.6)' }}
                    disabled={images.length <= 1}
                    aria-label="Previous image"
                  >
                    <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                  <span
                    className="text-[10px] sm:text-xs font-medium min-w-[2.5rem] sm:min-w-[3rem] text-center"
                    style={{ color: 'rgba(255, 255, 255, 0.7)' }}
                  >
                    {currentIndex + 1} / {images.length}
                  </span>
                  <button
                    onClick={() => onNavigate ? onNavigate('next') : setCurrentIndex((p) => (p + 1) % images.length)}
                    className="p-1.5 sm:p-2 hover:bg-white/10 rounded-full transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
                    style={{ color: 'rgba(255, 255, 255, 0.6)' }}
                    disabled={images.length <= 1}
                    aria-label="Next image"
                  >
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                </div>
              )}

              {/* Dimensions Badge - Enhanced Glass */}
              {imageLoaded && currentImage.type !== 'video' && (
                <div
                  className="hidden md:flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-full text-[9px] sm:text-[10px] backdrop-blur-xl border transition-all duration-300 hover:border-white/15"
                  style={{
                    background: 'rgba(255, 255, 255, 0.03)',
                    borderColor: 'rgba(255, 255, 255, 0.06)',
                    color: 'rgba(255, 255, 255, 0.5)',
                  }}
                >
                  <Info className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span className="font-mono">{imageDimensions.width} × {imageDimensions.height}</span>
                </div>
              )}
            </div>

            {/* Right: Close Button - Premium Glass */}
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={onClose}
              className="group p-2 sm:p-3 rounded-xl sm:rounded-2xl backdrop-blur-xl border transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                borderColor: 'rgba(255, 255, 255, 0.1)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.12)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.2)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
              }}
              aria-label="Close viewer"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6 transition-colors group-hover:text-white" style={{ color: 'rgba(255, 255, 255, 0.7)' }} />
            </motion.button>
          </div>
        </motion.div>

        {/* Main Content - Side by Side Layout */}
        <div
          data-viewer-scroll=""
          className="flex-1 flex flex-col lg:flex-row items-center justify-start lg:justify-center px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24 lg:pt-20 pb-28 sm:pb-24 lg:pb-12 min-h-0 gap-5 lg:gap-8 overflow-y-auto lg:overflow-visible overscroll-contain"
          style={{
            maxHeight: bottomOffset > 0 ? `calc(100dvh - ${bottomOffset}px)` : '100dvh',
          }}
        >
          {/* Left: Image/Video Display Area — clicks on sides close modal */}
          <div
            className="relative flex flex-shrink-0 lg:flex-shrink items-center justify-center w-full lg:flex-1 lg:max-w-[62%] xl:max-w-[66%] min-h-0"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={currentIndex}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.02 }}
                transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                className="relative max-w-full max-h-full"
                data-viewer-media=""
                onClick={(e) => e.stopPropagation()}
              >
                {currentImage.type === 'video' ? (
                  <div className="relative">
                    <video
                      key={`${currentImage.url}-${videoAttempt}`}
                      ref={videoRef}
                      src={currentImage.url}
                      controls
                      autoPlay
                      muted
                      loop
                      playsInline
                      preload="auto"
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        setLiveInfo((prev) => ({ ...prev, width: v.videoWidth, height: v.videoHeight, durationSec: Number.isFinite(v.duration) ? v.duration : undefined }));
                      }}
                      onLoadedData={(e) => {
                        setVideoReady(true);
                        setVideoError(false);
                        // React doesn't reflect `muted` as an attribute, which can make
                        // the browser refuse autoplay; start the muted preview explicitly.
                        const v = e.currentTarget;
                        v.muted = true;
                        if (v.paused) v.play().catch(() => { /* user can press play */ });
                      }}
                      onError={() => { setVideoError(true); setVideoReady(false); }}
                      className={`block max-w-full max-h-[52dvh] lg:max-h-[78dvh] object-contain rounded-xl sm:rounded-2xl bg-black transition-opacity duration-300 ${videoReady ? 'opacity-100' : 'opacity-0'} ${videoError ? 'hidden' : ''}`}
                      style={{
                        minWidth: videoReady ? undefined : 'min(72vw, 640px)',
                        aspectRatio: videoReady ? undefined : (currentImage.meta?.width && currentImage.meta?.height ? `${currentImage.meta.width} / ${currentImage.meta.height}` : '16 / 9'),
                        boxShadow: '0 30px 80px -20px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.06)',
                      }}
                    />
                    {!videoReady && !videoError && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-hidden rounded-xl sm:rounded-2xl border border-white/[0.06] bg-gradient-to-br from-white/[0.05] via-white/[0.02] to-white/[0.05]">
                        <div className="absolute inset-0 animate-[feedShimmer_1.6s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                        <div className="w-10 h-10 sm:w-12 sm:h-12 border-2 border-purple-500/30 border-t-purple-400 rounded-full animate-spin" />
                        <span className="text-[10px] uppercase tracking-[0.2em] text-white/45">Loading video</span>
                      </div>
                    )}
                    {videoError && (
                      <div className="flex w-[min(80vw,560px)] aspect-video flex-col items-center justify-center gap-3 rounded-xl sm:rounded-2xl border border-rose-500/20 bg-[rgba(20,20,30,0.85)]">
                        <AlertCircle className="w-10 h-10 text-rose-300/70" />
                        <p className="text-sm text-white/70">This video couldn&apos;t be loaded</p>
                        <div className="flex gap-2">
                          <button
                            onClick={() => { setVideoError(false); setVideoAttempt((a) => a + 1); }}
                            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-white/10"
                          >
                            Try again
                          </button>
                          <a
                            href={currentImage.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-white/10"
                          >
                            Open file
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Full-res still loading over the thumbnail placeholder */}
                    {!imageLoaded && !imageError && !thumbFailed && thumbUrl(currentImage.url, 640) !== currentImage.url && (
                      <div className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-black/60 px-3 py-1.5 text-[10px] uppercase tracking-[0.16em] text-white/70 backdrop-blur-md">
                        <Loader2 className="h-3 w-3 animate-spin" /> Loading full resolution
                      </div>
                    )}

                    {/* Loading Skeleton (no placeholder available) */}
                    {!imageLoaded && !imageError && (thumbFailed || thumbUrl(currentImage.url, 640) === currentImage.url) && (
                      <div
                        className="absolute inset-0 flex items-center justify-center rounded-xl sm:rounded-2xl animate-pulse"
                        style={{
                          background: 'linear-gradient(135deg, rgba(30, 27, 75, 0.5) 0%, rgba(63, 58, 109, 0.3) 50%, rgba(30, 27, 75, 0.5) 100%)',
                          backgroundSize: '200% 100%',
                          animation: 'shimmer 1.5s ease-in-out infinite',
                        }}
                      >
                        <div className="w-8 h-8 sm:w-12 sm:h-12 border-2 border-purple-500/30 border-t-purple-500 rounded-full animate-spin" />
                      </div>
                    )}

                    {/* Error State */}
                    {imageError && (
                      <div
                        className="w-full h-[40vh] lg:h-[50vh] flex flex-col items-center justify-center rounded-xl sm:rounded-2xl border backdrop-blur-xl"
                        style={{
                          background: 'rgba(20, 20, 30, 0.8)',
                          borderColor: 'rgba(220, 38, 38, 0.2)',
                        }}
                      >
                        <ImageOff className="w-12 h-12 sm:w-16 sm:h-16 mb-4" style={{ color: 'rgba(255, 255, 255, 0.3)' }} />
                        <p className="text-sm sm:text-base" style={{ color: 'rgba(255, 255, 255, 0.6)' }}>Failed to load image</p>
                      </div>
                    )}

                    {/* Instant placeholder: the feed's already-cached thumbnail,
                        shown until the full-resolution original arrives. */}
                    {(() => {
                      const thumb = thumbUrl(currentImage.url, 640);
                      const showThumb = !imageLoaded && !imageError && !thumbFailed && thumb !== currentImage.url;
                      return showThumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt=""
                          aria-hidden="true"
                          onError={() => setThumbFailed(true)}
                          className="block max-w-full max-h-[52dvh] lg:max-h-[78dvh] object-contain rounded-xl sm:rounded-2xl"
                          style={{ boxShadow: '0 30px 80px -20px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.06)' }}
                          draggable={false}
                        />
                      ) : null;
                    })()}

                    {/* Actual Image */}
                    <img
                      ref={imageRef}
                      src={currentImage.url}
                      alt={currentImage.prompt || 'Image'}
                      onLoad={handleImageLoad}
                      onError={handleImageError}
                      className={`${!imageLoaded && !thumbFailed && thumbUrl(currentImage.url, 640) !== currentImage.url ? 'absolute inset-0 w-full h-full' : 'block max-w-full max-h-[52dvh] lg:max-h-[78dvh]'} object-contain rounded-xl sm:rounded-2xl transition-opacity duration-300 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
                      style={{
                        boxShadow: imageLoaded ? '0 30px 80px -20px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.06)' : undefined,
                      }}
                      draggable={false}
                      loading="eager"
                    />
                  </>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Side Navigation - Shows on all sizes with responsive positioning */}
            {hasMultiple && (
              <>
                <motion.button
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3, type: 'spring', damping: 25 }}
                  onClick={() => onNavigate ? onNavigate('prev') : setCurrentIndex((p) => (p - 1 + images.length) % images.length)}
                  className="flex absolute left-1 sm:left-2 lg:left-0 xl:-left-4 top-1/2 -translate-y-1/2 p-2 sm:p-3 rounded-xl backdrop-blur-xl border transition-all duration-300 group focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                  style={{
                    background: 'rgba(255, 255, 255, 0.04)',
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                    color: 'rgba(255, 255, 255, 0.5)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
                    e.currentTarget.style.color = 'white';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
                    e.currentTarget.style.color = 'rgba(255, 255, 255, 0.5)';
                  }}
                  aria-label="Previous image"
                >
                  <ChevronLeft className="w-5 h-5 transition-transform group-hover:scale-110" />
                </motion.button>
                <motion.button
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3, type: 'spring', damping: 25 }}
                  onClick={() => onNavigate ? onNavigate('next') : setCurrentIndex((p) => (p + 1) % images.length)}
                  className="flex absolute right-1 sm:right-2 lg:right-0 xl:-right-4 top-1/2 -translate-y-1/2 p-2 sm:p-3 rounded-xl backdrop-blur-xl border transition-all duration-300 group focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                  style={{
                    background: 'rgba(255, 255, 255, 0.04)',
                    borderColor: 'rgba(255, 255, 255, 0.08)',
                    color: 'rgba(255, 255, 255, 0.5)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
                    e.currentTarget.style.color = 'white';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
                    e.currentTarget.style.color = 'rgba(255, 255, 255, 0.5)';
                  }}
                  aria-label="Next image"
                >
                  <ChevronRight className="w-5 h-5 transition-transform group-hover:scale-110" />
                </motion.button>
              </>
            )}
          </div>

          {/* Right: Controls Panel - Glass HUD — stop propagation so interactions work */}
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2, type: 'spring', damping: 25, stiffness: 300 }}
            className="w-full max-w-xl lg:w-[380px] xl:w-[420px] lg:max-w-none flex-shrink-0 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              data-viewer-inspector=""
              className="relative rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-6 backdrop-blur-[30px] border transition-all duration-300 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto scrollbar-styled"
              style={{
                background: 'linear-gradient(160deg, rgba(24, 22, 40, 0.92) 0%, rgba(14, 13, 24, 0.88) 55%, rgba(10, 10, 18, 0.9) 100%)',
                borderColor: 'rgba(255, 255, 255, 0.08)',
                boxShadow: '0 30px 80px -24px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(139, 92, 246, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
              }}
            >
              {/* Top Shine Line */}
              <div
                className="absolute top-0 left-4 sm:left-6 right-4 sm:right-6 h-px"
                style={{
                  background: 'linear-gradient(90deg, transparent 0%, rgba(139, 92, 246, 0.3) 20%, rgba(236, 72, 153, 0.3) 50%, rgba(139, 92, 246, 0.3) 80%, transparent 100%)',
                }}
              />

              {/* Inspector — model, status, parameters, timing */}
              <div className="mb-4 sm:mb-5">
                <ViewerInspector
                  kind={currentImage.type === 'video' ? 'video' : 'image'}
                  meta={currentImage.meta}
                  live={liveInfo}
                  timestamp={currentImage.timestamp}
                  compact={isMobile}
                />
              </div>

              {/* Prompt Section */}
              {promptText && (
                <div className="mb-4 sm:mb-5 rounded-2xl border border-white/[0.06] bg-black/20 p-3 sm:p-4">
                  <div className="flex items-center justify-between mb-2">
                    <p
                      className="text-[10px] sm:text-xs uppercase tracking-[0.15em]"
                      style={{ color: 'rgba(255, 255, 255, 0.4)' }}
                    >
                      Prompt
                    </p>
                    {<>
                      <motion.button
                        onClick={handleCopyPrompt}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        className="flex items-center gap-1.5 text-[10px] sm:text-xs font-medium transition-all duration-200 px-2 py-1 rounded-lg"
                        style={{
                          color: promptCopied ? '#86efac' : 'rgba(168, 85, 247, 0.9)',
                          background: promptCopied ? 'rgba(134, 239, 172, 0.1)' : 'transparent',
                          border: promptCopied ? '1px solid rgba(134, 239, 172, 0.3)' : 'none',
                        }}
                      >
                        {promptCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </motion.button>
                    </>}
                  </div>
                  <div
                    className={`relative ${promptExpanded ? 'max-h-[150px] lg:max-h-[200px]' : 'max-h-[4.5rem] sm:max-h-[5.5rem]'} overflow-hidden transition-all duration-300`}
                  >
                    <p
                      className={`text-xs sm:text-sm lg:text-base leading-relaxed font-light ${promptExpanded ? 'overflow-y-auto pr-2 custom-scrollbar' : 'line-clamp-3'}`}
                      style={{ color: 'rgba(255, 255, 255, 0.9)' }}
                    >
                      &ldquo;{displayPrompt}&rdquo;
                    </p>
                  </div>

                  {promptNeedsTruncation && (
                    <button
                      onClick={() => setPromptExpanded(!promptExpanded)}
                      className="mt-2 flex items-center gap-1 text-[10px] sm:text-xs uppercase tracking-wider transition-colors duration-200 hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50 rounded px-2 py-1"
                      style={{ color: 'rgba(168, 85, 247, 0.9)' }}
                      aria-expanded={promptExpanded}
                      aria-label={promptExpanded ? 'Collapse prompt' : 'Expand prompt'}
                    >
                      {promptExpanded ? (
                        <><span>Show less</span> <ChevronUp className="w-3 h-3" /></>
                      ) : (
                        <><span>Show more</span> <ChevronDown className="w-3 h-3" /></>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Divider */}
              <div
                className="h-px mb-4 sm:mb-5"
                style={{ background: 'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.08) 20%, rgba(255, 255, 255, 0.08) 80%, transparent 100%)' }}
              />

              {/* Main Actions Row — stop propagation so buttons don't close modal */}
              <div className="flex flex-wrap lg:flex-col xl:flex-row items-center lg:items-stretch justify-center gap-2 sm:gap-3" onClick={(e) => e.stopPropagation()}>
                {/* Download Button - Premium Purple Gradient */}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleDownload}
                  disabled={isDownloading || imageError}
                  className="group flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 font-semibold rounded-xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
                  style={{
                    background: 'linear-gradient(135deg, #7c3aed 0%, #a855f7 50%, #c084fc 100%)',
                    color: 'white',
                    boxShadow: '0 4px 16px rgba(139, 92, 246, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
                    border: '1px solid rgba(168, 85, 247, 0.5)',
                  }}
                  onMouseEnter={(e) => {
                    if (!isDownloading) {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #6d28d9 0%, #9333ea 50%, #a855f7 100%)';
                      e.currentTarget.style.boxShadow = '0 6px 24px rgba(139, 92, 246, 0.4)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, #7c3aed 0%, #a855f7 50%, #c084fc 100%)';
                    e.currentTarget.style.boxShadow = '0 4px 16px rgba(139, 92, 246, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                  }}
                  aria-label="Download image"
                >
                  {isDownloading ? (
                    <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 sm:w-5 sm:h-5 transition-transform group-hover:scale-110 drop-shadow-sm" />
                  )}
                  <span className="text-xs sm:text-sm drop-shadow-sm">Download</span>
                </motion.button>

                {/* Trim (videos only) */}
                {onTrim && currentImage?.type === 'video' && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onTrim(currentIndex)}
                    className="group flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 font-semibold rounded-xl transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/50 text-white"
                    style={{
                      background: 'linear-gradient(135deg, #be185d 0%, #db2777 50%, #ec4899 100%)',
                      boxShadow: '0 4px 16px rgba(236, 72, 153, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
                      border: '1px solid rgba(236, 72, 153, 0.5)',
                    }}
                    aria-label="Trim video"
                    data-testid="viewer-trim"
                  >
                    <Scissors className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow-sm" />
                    <span className="text-xs sm:text-sm drop-shadow-sm">Trim</span>
                  </motion.button>
                )}

                {/* Copy Button - Premium Silver Gradient */}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleCopy}
                  disabled={imageError}
                  className="group flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-medium transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/50"
                  style={{
                    background: 'linear-gradient(135deg, #475569 0%, #64748b 50%, #94a3b8 100%)',
                    color: 'white',
                    boxShadow: '0 4px 16px rgba(100, 116, 139, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
                    border: '1px solid rgba(148, 163, 184, 0.4)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, #334155 0%, #475569 50%, #64748b 100%)';
                    e.currentTarget.style.boxShadow = '0 6px 24px rgba(148, 163, 184, 0.3)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, #475569 0%, #64748b 50%, #94a3b8 100%)';
                    e.currentTarget.style.boxShadow = '0 4px 16px rgba(100, 116, 139, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                  }}
                  aria-label={copied ? 'Copied' : 'Copy to clipboard'}
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 sm:w-5 sm:h-5" style={{ color: '#86efac' }} />
                      <span className="text-xs sm:text-sm" style={{ color: '#86efac' }}>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 sm:w-5 sm:h-5 transition-transform group-hover:scale-110 drop-shadow-sm" />
                      <span className="text-xs sm:text-sm drop-shadow-sm">Copy</span>
                    </>
                  )}
                </motion.button>

                {/* Like Button - Pink Gradient for Community/History */}
                {onLike && currentImage?.id && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onLike(currentImage.id!)}
                    className={`group flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/50 ${
                      currentImage.isLiked
                        ? 'bg-gradient-to-br from-pink-600 to-pink-700 text-white border border-pink-500'
                        : ''
                    }`}
                    style={{
                      background: currentImage.isLiked
                        ? undefined
                        : 'linear-gradient(135deg, #db2777 0%, #ec4899 50%, #f472b6 100%)',
                      color: 'white',
                      boxShadow: currentImage.isLiked
                        ? '0 4px 16px rgba(236, 72, 153, 0.4)'
                        : '0 4px 16px rgba(236, 72, 153, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
                      border: currentImage.isLiked
                        ? '1px solid rgba(236, 72, 153, 0.6)'
                        : '1px solid rgba(236, 72, 153, 0.5)',
                    }}
                    onMouseEnter={(e) => {
                      if (!currentImage.isLiked) {
                        e.currentTarget.style.background = 'linear-gradient(135deg, #be185d 0%, #db2777 50%, #ec4899 100%)';
                        e.currentTarget.style.boxShadow = '0 6px 24px rgba(236, 72, 153, 0.35)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!currentImage.isLiked) {
                        e.currentTarget.style.background = 'linear-gradient(135deg, #db2777 0%, #ec4899 50%, #f472b6 100%)';
                        e.currentTarget.style.boxShadow = '0 4px 16px rgba(236, 72, 153, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                      }
                    }}
                    aria-label={currentImage.isLiked ? 'Unlike image' : 'Like image'}
                  >
                    <Heart className={`w-4 h-4 sm:w-5 sm:h-5 transition-transform group-hover:scale-110 drop-shadow-sm ${currentImage.isLiked ? 'fill-current' : ''}`} />
                    <span className="text-xs sm:text-sm drop-shadow-sm">
                      {currentImage.likeCount !== undefined ? currentImage.likeCount : 'Like'}
                    </span>
                  </motion.button>
                )}

                {/* Share Button - Icon Only */}
                {onShare && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onShare(currentImage.url)}
                    className="p-2.5 sm:p-3 rounded-xl transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50"
                    style={{
                      background: 'linear-gradient(135deg, #4c1d95 0%, #6d28d9 50%, #8b5cf6 100%)',
                      boxShadow: '0 4px 16px rgba(124, 58, 237, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
                      border: '1px solid rgba(139, 92, 246, 0.4)',
                      color: 'white',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #5b21b6 0%, #7c3aed 50%, #a78bfa 100%)';
                      e.currentTarget.style.boxShadow = '0 6px 24px rgba(124, 58, 237, 0.35)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #4c1d95 0%, #6d28d9 50%, #8b5cf6 100%)';
                      e.currentTarget.style.boxShadow = '0 4px 16px rgba(124, 58, 237, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)';
                    }}
                    aria-label="Share image"
                  >
                    <Share2 className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow-sm" />
                  </motion.button>
                )}

                {/* Open External Button - Icon Only */}
                {(variant === 'history' || variant === 'community' || onOpenExternal) && (
                  <motion.a
                    href={currentImage.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="p-2.5 sm:p-3 rounded-xl transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50"
                    style={{
                      background: 'linear-gradient(135deg, #0e7490 0%, #06b6d4 50%, #22d3ee 100%)',
                      boxShadow: '0 4px 16px rgba(6, 182, 212, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
                      border: '1px solid rgba(34, 211, 238, 0.4)',
                      color: 'white',
                    }}
                    onMouseEnter={(e: React.MouseEvent<HTMLAnchorElement>) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #155e75 0%, #0891b2 50%, #67e8f9 100%)';
                      e.currentTarget.style.boxShadow = '0 6px 24px rgba(6, 182, 212, 0.35)';
                    }}
                    onMouseLeave={(e: React.MouseEvent<HTMLAnchorElement>) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #0e7490 0%, #06b6d4 50%, #22d3ee 100%)';
                      e.currentTarget.style.boxShadow = '0 4px 16px rgba(6, 182, 212, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)';
                    }}
                    aria-label="Open image in new tab"
                  >
                    <ExternalLink className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow-sm" />
                  </motion.a>
                )}

                {/* Edit Button - Premium Gold Gradient */}
                {onQuickAction && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      onQuickAction({ type: 'edit', imageUrl: currentImage.url, prompt: currentImage.prompt });
                    }}
                    disabled={imageError}
                    className="group flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-semibold transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500/50"
                    style={{
                      background: 'linear-gradient(135deg, #ca8a04 0%, #eab308 50%, #facc15 100%)',
                      color: '#1a1a1a',
                      boxShadow: '0 4px 16px rgba(234, 179, 8, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.3)',
                      border: '1px solid rgba(250, 204, 21, 0.5)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #a16207 0%, #ca8a04 50%, #eab308 100%)';
                      e.currentTarget.style.boxShadow = '0 6px 24px rgba(234, 179, 8, 0.35)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #ca8a04 0%, #eab308 50%, #facc15 100%)';
                      e.currentTarget.style.boxShadow = '0 4px 16px rgba(234, 179, 8, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.3)';
                    }}
                    aria-label="Edit image"
                  >
                    <Wand2 className="w-4 h-4 sm:w-5 sm:h-5 transition-transform group-hover:rotate-12 drop-shadow-sm" />
                    <span className="text-xs sm:text-sm drop-shadow-sm">Edit</span>
                  </motion.button>
                )}

                {/* Save Prompt Button - Premium Violet Gradient */}
                {onSavePrompt && currentImage?.prompt && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onSavePrompt(currentImage.prompt!, currentImage.url)}
                    className="p-2.5 sm:p-3 rounded-xl transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50"
                    style={{
                      background: 'linear-gradient(135deg, #5b21b6 0%, #7c3aed 50%, #a78bfa 100%)',
                      boxShadow: '0 4px 16px rgba(124, 58, 237, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
                      border: '1px solid rgba(139, 92, 246, 0.4)',
                      color: 'white',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #4c1d95 0%, #6d28d9 50%, #7c3aed 100%)';
                      e.currentTarget.style.boxShadow = '0 6px 24px rgba(124, 58, 237, 0.35)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #5b21b6 0%, #7c3aed 50%, #a78bfa 100%)';
                      e.currentTarget.style.boxShadow = '0 4px 16px rgba(124, 58, 237, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)';
                    }}
                    aria-label="Save prompt to library"
                    title="Save prompt to library"
                  >
                    <BookmarkPlus className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow-sm" />
                  </motion.button>
                )}

                {/* Delete Button - Premium Red/Silver Gradient */}
                {onDelete && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={handleDelete}
                    className="p-2.5 sm:p-3 rounded-xl transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
                    style={{
                      background: 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 50%, #dc2626 100%)',
                      boxShadow: '0 4px 16px rgba(220, 38, 38, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
                      border: '1px solid rgba(239, 68, 68, 0.4)',
                      color: 'white',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #991b1b 0%, #dc2626 50%, #ef4444 100%)';
                      e.currentTarget.style.boxShadow = '0 6px 24px rgba(239, 68, 68, 0.3)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'linear-gradient(135deg, #7f1d1d 0%, #991b1b 50%, #dc2626 100%)';
                      e.currentTarget.style.boxShadow = '0 4px 16px rgba(220, 38, 38, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.15)';
                    }}
                    aria-label="Delete image"
                  >
                    <Trash2 className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow-sm" />
                  </motion.button>
                )}
              </div>

              {/* Quick Actions Section */}
              {showQuickActions && onQuickAction && (
                <div onClick={(e) => e.stopPropagation()}>
                  <div
                    className="h-px my-4 sm:my-5"
                    style={{ background: 'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.06) 20%, rgba(255, 255, 255, 0.06) 80%, transparent 100%)' }}
                  />
                  <div>
                    <p
                      className="text-[10px] sm:text-xs uppercase tracking-[0.15em] mb-3"
                      style={{ color: 'rgba(255, 255, 255, 0.4)' }}
                    >
                      Quick Actions
                    </p>
                    <div className="flex flex-wrap lg:flex-col xl:flex-wrap items-center lg:items-stretch justify-center gap-2">
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          onQuickAction({ type: 'start_frame', imageUrl: currentImage.url, prompt: currentImage.prompt });
                        }}
                        disabled={imageError}
                        className="flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg border text-xs font-medium min-h-[44px] sm:min-h-0 transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500/50"
                        style={{
                          background: 'linear-gradient(135deg, rgba(34, 197, 94, 0.1) 0%, rgba(52, 211, 153, 0.1) 100%)',
                          borderColor: 'rgba(34, 197, 94, 0.3)',
                          color: 'rgba(134, 239, 172, 1)',
                        }}
                      >
                        <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Start Frame
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          onQuickAction({ type: 'end_frame', imageUrl: currentImage.url, prompt: currentImage.prompt });
                        }}
                        disabled={imageError}
                        className="flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg border text-xs font-medium min-h-[44px] sm:min-h-0 transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/50"
                        style={{
                          background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.1) 0%, rgba(251, 146, 60, 0.1) 100%)',
                          borderColor: 'rgba(239, 68, 68, 0.3)',
                          color: 'rgba(252, 165, 165, 1)',
                        }}
                      >
                        <Flag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        End Frame
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          onQuickAction({ type: 'face_swap', imageUrl: currentImage.url, prompt: currentImage.prompt });
                        }}
                        disabled={imageError}
                        className="flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg border text-xs font-medium min-h-[44px] sm:min-h-0 transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
                        style={{
                          background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.1) 0%, rgba(103, 232, 249, 0.1) 100%)',
                          borderColor: 'rgba(59, 130, 246, 0.3)',
                          color: 'rgba(147, 197, 253, 1)',
                        }}
                      >
                        <Shuffle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Face Swap
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          onQuickAction({ type: 'upscale', imageUrl: currentImage.url, prompt: currentImage.prompt });
                        }}
                        disabled={imageError}
                        className="flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg border text-xs font-medium min-h-[44px] sm:min-h-0 transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
                        style={{
                          background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.1) 0%, rgba(192, 132, 252, 0.1) 100%)',
                          borderColor: 'rgba(139, 92, 246, 0.3)',
                          color: 'rgba(196, 181, 253, 1)',
                        }}
                      >
                        <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Upscale
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          onQuickAction({ type: 'bg_remove', imageUrl: currentImage.url, prompt: currentImage.prompt });
                        }}
                        disabled={imageError}
                        className="flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg border text-xs font-medium min-h-[44px] sm:min-h-0 transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                        style={{
                          background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(52, 211, 153, 0.1) 100%)',
                          borderColor: 'rgba(16, 185, 129, 0.3)',
                          color: 'rgba(110, 231, 183, 1)',
                        }}
                      >
                        <Eraser className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Remove BG
                      </motion.button>

                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          onQuickAction({ type: 'skin_enhance', imageUrl: currentImage.url, prompt: currentImage.prompt });
                        }}
                        disabled={imageError}
                        className="flex-1 lg:flex-none xl:flex-1 flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg border text-xs font-medium min-h-[44px] sm:min-h-0 transition-all duration-200 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
                        style={{
                          background: 'linear-gradient(135deg, rgba(244, 63, 94, 0.1) 0%, rgba(251, 113, 133, 0.1) 100%)',
                          borderColor: 'rgba(244, 63, 94, 0.3)',
                          color: 'rgba(251, 113, 133, 1)',
                        }}
                      >
                        <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        Skin Enhance
                      </motion.button>
                    </div>
                  </div>
                </div>
              )}

              {/* Gallery Dots Indicator (only for short sets — long feeds use the counter) */}
              {hasMultiple && images.length <= 12 && (
                <>
                  <div
                    className="h-px my-4 sm:my-5"
                    style={{ background: 'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.06) 20%, rgba(255, 255, 255, 0.06) 80%, transparent 100%)' }}
                  />
                  <div className="flex items-center justify-center gap-2">
                    {images.map((_, idx) => (
                      <button
                        key={idx}
                        onClick={() => setCurrentIndex(idx)}
                        className="transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50 rounded-full"
                        style={{
                          width: idx === currentIndex ? '1.5rem' : '0.5rem',
                          height: '0.5rem',
                          background: idx === currentIndex ? 'linear-gradient(90deg, #a855f7, #ec4899)' : 'rgba(255, 255, 255, 0.2)',
                          boxShadow: idx === currentIndex ? '0 0 10px rgba(168, 85, 247, 0.5)' : undefined,
                        }}
                        onMouseEnter={(e) => {
                          if (idx !== currentIndex) {
                            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.4)';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (idx !== currentIndex) {
                            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.2)';
                          }
                        }}
                        aria-label={`Go to image ${idx + 1}`}
                        aria-current={idx === currentIndex ? 'true' : 'false'}
                      />
                    ))}
                  </div>
                </>
              )}

            </div>
          </motion.div>
        </div>

        {/* Mobile Navigation - Bottom Glass dots */}
        {hasMultiple && isMobile && (
          <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-3 px-4 z-50">
            <button
              onClick={() => onNavigate ? onNavigate('prev') : setCurrentIndex((p) => (p - 1 + images.length) % images.length)}
              className="p-3 rounded-full backdrop-blur-xl border transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
              style={{
                background: 'rgba(0, 0, 0, 0.5)',
                borderColor: 'rgba(255, 255, 255, 0.1)',
                color: 'rgba(255, 255, 255, 0.8)',
              }}
              aria-label="Previous image"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span
              className="px-4 py-2 rounded-full backdrop-blur-xl border text-sm font-medium flex items-center"
              style={{
                background: 'rgba(0, 0, 0, 0.5)',
                borderColor: 'rgba(255, 255, 255, 0.1)',
                color: 'rgba(255, 255, 255, 0.9)',
              }}
            >
              {currentIndex + 1} / {images.length}
            </span>
            <button
              onClick={() => onNavigate ? onNavigate('next') : setCurrentIndex((p) => (p + 1) % images.length)}
              className="p-3 rounded-full backdrop-blur-xl border transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
              style={{
                background: 'rgba(0, 0, 0, 0.5)',
                borderColor: 'rgba(255, 255, 255, 0.1)',
                color: 'rgba(255, 255, 255, 0.8)',
              }}
              aria-label="Next image"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Keyboard Hint - Hidden on Mobile */}
        <div className="absolute bottom-2 right-2 hidden lg:block opacity-0 lg:opacity-30 pointer-events-none">
          <span
            className="text-[9px] font-mono"
            style={{ color: 'rgba(255, 255, 255, 0.3)' }}
          >
            ← → Navigate · ESC Close
          </span>
        </div>
      </motion.div>
    </motion.div>
  );

  return createPortal(viewer, document.body);
};

export default PhotoViewer;
