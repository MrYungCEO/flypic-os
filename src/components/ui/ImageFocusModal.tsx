'use client';

import React, { useEffect, useCallback, useState } from 'react';
import {
    X,
    Heart,
    Download,
    Share2,
    Copy,
    Play,
    ExternalLink,
    Trash2,
    Check,
    ChevronDown,
    ChevronUp,
} from 'lucide-react';

// ── Prompt section with copy + expand ──────────────────────────
function PromptSection({ prompt, showCopy, onCopyPrompt }: { prompt: string; showCopy: boolean; onCopyPrompt?: () => void }) {
    const [copied, setCopied] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const needsTruncation = prompt.length > 200;

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(prompt);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
            if (onCopyPrompt) onCopyPrompt();
        } catch {}
    };

    return (
        <div className="mb-4 sm:mb-6">
            <div className="flex items-center justify-between mb-2 sm:mb-3">
                <span className="text-[10px] sm:text-[11px] uppercase tracking-widest text-violet-400/80 font-semibold">
                    Prompt
                </span>
                {showCopy && (
                    <button
                        onClick={handleCopy}
                        className="flex items-center gap-1.5 text-[11px] font-medium transition-all duration-200 px-2 py-1 rounded-lg"
                        style={{
                            color: copied ? '#86efac' : 'rgba(168, 85, 247, 0.9)',
                            background: copied ? 'rgba(134, 239, 172, 0.1)' : 'transparent',
                        }}
                    >
                        {copied ? <><Check className="w-3.5 h-3.5" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
                    </button>
                )}
            </div>
            <p className={`text-xs sm:text-sm text-neutral-300 leading-relaxed whitespace-pre-wrap ${!expanded && needsTruncation ? 'line-clamp-3 sm:line-clamp-4' : ''}`}>
                {expanded ? prompt : (needsTruncation ? prompt.slice(0, 200) + '...' : prompt)}
            </p>
            {needsTruncation && (
                <button
                    onClick={() => setExpanded(!expanded)}
                    className="mt-2 flex items-center gap-1 text-[11px] text-violet-400 hover:text-violet-300 transition-colors font-medium"
                >
                    {expanded ? <><span>Show less</span> <ChevronUp className="w-3 h-3" /></> : <><span>Show more</span> <ChevronDown className="w-3 h-3" /></>}
                </button>
            )}
        </div>
    );
}

interface ImageFocusModalUser {
    displayName?: string | null;
    avatarUrl?: string | null;
}

interface ImageFocusModalTag {
    tag: string;
}

export interface ImageFocusModalImage {
    id: string;
    imageUrl: string;
    prompt: string;
    type?: string;
    createdAt: string;
    likeCount?: number;
    userId?: string;
    user?: ImageFocusModalUser | null;
    tags?: ImageFocusModalTag[];
    isLiked?: boolean;
}

interface ImageFocusModalProps {
    image: ImageFocusModalImage;
    onClose: () => void;
    onLike?: () => void;
    onCopyPrompt?: () => void;
    onDelete?: () => void;
    onDownload?: () => void;
    onShare?: () => void;
    showActions?: {
        like?: boolean;
        copyPrompt?: boolean;
        delete?: boolean;
        download?: boolean;
        share?: boolean;
        openExternal?: boolean;
    };
    variant?: 'community' | 'history' | 'default';
}

export function ImageFocusModal({
    image,
    onClose,
    onLike,
    onCopyPrompt,
    onDelete,
    onDownload,
    onShare,
    showActions = {},
    variant = 'default',
}: ImageFocusModalProps) {
    // Default visibility based on variant
    const actions = {
        like: variant === 'community',
        copyPrompt: variant === 'community',
        delete: variant === 'history',
        download: true,
        share: variant === 'community',
        openExternal: variant === 'history',
        ...showActions,
    };

    // Handle escape key
    const handleKeyDown = useCallback(
        (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        },
        [onClose]
    );

    useEffect(() => {
        document.addEventListener('keydown', handleKeyDown);
        // Prevent body scroll when modal is open
        document.body.style.overflow = 'hidden';
        
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = '';
        };
    }, [handleKeyDown]);

    // Determine if it's a video
    const isVideo = image.type === 'video' || image.imageUrl?.match(/\.(mp4|webm|mov|avi)$/i);

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-labelledby="image-focus-title"
        >
            {/* Backdrop with glass morphism */}
            <div className="absolute inset-0 bg-black/85 backdrop-blur-xl" />

            {/* Ambient background effects */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-violet-600/8 rounded-full blur-[150px]" />
                <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-purple-700/6 rounded-full blur-[120px]" />
            </div>

            {/* Modal Container - True centering with safe margins */}
            <div
                className="relative w-full max-w-[calc(100vw-1rem)] sm:max-w-[90vw] max-h-[92vh] sm:max-h-[90vh] mx-auto sm:mx-6 lg:mx-8 rounded-2xl sm:rounded-3xl overflow-hidden bg-[rgba(12,12,18,0.95)] border border-violet-500/20 shadow-2xl shadow-black/50"
                style={{
                    marginTop: 'env(safe-area-inset-top, 8px)',
                    marginBottom: 'env(safe-area-inset-bottom, 8px)',
                    marginLeft: 'env(safe-area-inset-left, 8px)',
                    marginRight: 'env(safe-area-inset-right, 8px)',
                }}
            >
                {/* Close button - Positioned outside on larger screens */}
                <button
                    onClick={onClose}
                    className="absolute top-3 right-3 sm:top-6 sm:right-6 z-20 p-2 sm:p-3 rounded-xl sm:rounded-2xl bg-black/70 sm:bg-black/40 backdrop-blur-md border border-white/10 text-white/80 hover:text-white hover:bg-white/10 hover:border-white/20 transition-all duration-200 shadow-lg"
                    aria-label="Close modal"
                >
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>

                {/* Content Layout */}
                <div className="flex flex-col lg:flex-row h-full max-h-[92vh] sm:max-h-[90vh]">
                    {/* Image/Video Section - Click empty space to close */}
                    <div
                        className="flex-1 flex items-center justify-center bg-black/60 min-h-[40vh] lg:min-h-[50vh] p-2 sm:p-6 lg:p-8 cursor-pointer"
                        onClick={onClose}
                    >
                        <div
                            className="relative flex items-center justify-center"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {isVideo ? (
                                <video
                                    src={image.imageUrl}
                                    className="max-w-full max-h-[45vh] sm:max-h-[75vh] object-contain rounded-xl sm:rounded-2xl shadow-2xl"
                                    controls
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                />
                            ) : (
                                <img
                                    src={image.imageUrl}
                                    alt={image.prompt}
                                    className="max-w-full max-h-[45vh] sm:max-h-[75vh] object-contain rounded-xl sm:rounded-2xl shadow-2xl"
                                />
                            )}

                            {/* Video badge */}
                            {isVideo && (
                                <div className="absolute top-2 left-2 sm:top-4 sm:left-4 px-2 py-1 sm:px-3 sm:py-1.5 rounded-full bg-pink-600/90 backdrop-blur-sm border border-white/20 flex items-center gap-1.5 sm:gap-2">
                                    <Play className="w-3 h-3 text-white fill-white" />
                                    <span className="text-[9px] sm:text-[10px] text-white font-bold tracking-wider uppercase">Video</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Details Sidebar */}
                    <div className="w-full lg:w-[360px] xl:w-[400px] flex flex-col border-t lg:border-t-0 lg:border-l border-white/5 bg-[rgba(10,10,15,0.8)] backdrop-blur-sm" onClick={(e) => e.stopPropagation()}>
                        {/* Scrollable content area */}
                        <div className="flex-1 overflow-y-auto p-3 sm:p-6 custom-scrollbar">
                            {/* Author Section - Only show if user data exists */}
                            {image.user && (
                                <div className="flex items-center gap-2.5 sm:gap-3 mb-4 sm:mb-6 pb-4 sm:pb-6 border-b border-white/5">
                                    {image.user.avatarUrl ? (
                                        <img
                                            src={image.user.avatarUrl}
                                            alt=""
                                            className="w-9 h-9 sm:w-12 sm:h-12 rounded-full border-2 border-white/10 shadow-lg"
                                        />
                                    ) : (
                                        <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-gradient-to-br from-violet-600 to-purple-700 border-2 border-white/10 shadow-lg flex items-center justify-center">
                                            <span className="text-white text-base sm:text-lg font-medium">
                                                {(image.user.displayName || 'A').charAt(0).toUpperCase()}
                                            </span>
                                        </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm sm:text-base font-semibold text-white truncate">
                                            {image.user.displayName || 'Anonymous'}
                                        </p>
                                        <p className="text-[11px] sm:text-xs text-neutral-400">
                                            {new Date(image.createdAt).toLocaleDateString(undefined, {
                                                year: 'numeric',
                                                month: 'short',
                                                day: 'numeric',
                                            })}
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* Prompt Section */}
                            <PromptSection
                                prompt={image.prompt}
                                showCopy={actions.copyPrompt !== false}
                                onCopyPrompt={onCopyPrompt}
                            />

                            {/* Tags Section - Only show if tags exist */}
                            {image.tags && image.tags.length > 0 && (
                                <div className="mb-4 sm:mb-6">
                                    <span className="text-[10px] sm:text-[11px] uppercase tracking-widest text-violet-400/80 font-semibold mb-2 sm:mb-3 block">
                                        Tags
                                    </span>
                                    <div className="flex flex-wrap gap-1.5 sm:gap-2">
                                        {image.tags.map((t, i) => (
                                            <span
                                                key={i}
                                                className="px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-violet-500/10 border border-violet-500/20 text-[10px] sm:text-xs text-violet-300 hover:bg-violet-500/20 transition-colors cursor-pointer"
                                            >
                                                {t.tag}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Metadata - Creation Date (if no user section) */}
                            {!image.user && (
                                <div className="mb-6">
                                    <span className="text-[11px] uppercase tracking-widest text-violet-400/80 font-semibold mb-2 block">
                                        Created
                                    </span>
                                    <p className="text-sm text-neutral-400">
                                        {new Date(image.createdAt).toLocaleDateString(undefined, {
                                            year: 'numeric',
                                            month: 'long',
                                            day: 'numeric',
                                        })}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Actions Footer - Always at bottom */}
                        <div className="p-3 sm:p-6 border-t border-white/5 bg-[rgba(8,8,12,0.6)]">
                            <div className="flex items-center gap-1.5 sm:gap-3">
                                {/* Like Button */}
                                {actions.like && onLike && (
                                    <button
                                        onClick={onLike}
                                        className={`flex-1 min-w-0 flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-2 sm:py-3 sm:px-4 rounded-lg sm:rounded-xl font-medium transition-all duration-200 ${
                                            image.isLiked
                                                ? 'bg-pink-500/20 text-pink-400 border border-pink-500/40 hover:bg-pink-500/30'
                                                : 'bg-white/5 text-white hover:bg-pink-500/20 hover:text-pink-400 border border-white/10 hover:border-pink-500/30'
                                        }`}
                                    >
                                        <Heart
                                            className={`w-4 h-4 ${
                                                image.isLiked ? 'fill-current' : ''
                                            } transition-transform active:scale-90`}
                                        />
                                        <span className="text-xs sm:text-sm">
                                            {image.likeCount !== undefined ? image.likeCount : 'Like'}
                                        </span>
                                    </button>
                                )}

                                {/* Download Button */}
                                {actions.download && onDownload && (
                                    <button
                                        onClick={onDownload}
                                        className="flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-3 sm:py-3 sm:px-4 rounded-lg sm:rounded-xl bg-gradient-to-r from-violet-600 to-purple-700 text-white font-medium hover:opacity-90 transition-all duration-200 shadow-lg shadow-violet-600/25 hover:shadow-violet-600/40"
                                    >
                                        <Download className="w-4 h-4" />
                                        <span className="text-xs sm:text-sm hidden sm:inline">Download</span>
                                    </button>
                                )}

                                {/* Share Button */}
                                {actions.share && onShare && (
                                    <button
                                        onClick={onShare}
                                        className="p-2.5 sm:p-3 rounded-lg sm:rounded-xl bg-white/5 text-white hover:bg-white/10 border border-white/10 transition-colors"
                                        aria-label="Share"
                                    >
                                        <Share2 className="w-4 h-4" />
                                    </button>
                                )}

                                {/* Open External Button */}
                                {actions.openExternal && (
                                    <a
                                        href={image.imageUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-2.5 sm:p-3 rounded-lg sm:rounded-xl bg-white/5 text-white hover:bg-white/10 border border-white/10 transition-colors flex items-center justify-center"
                                        aria-label="Open in new tab"
                                    >
                                        <ExternalLink className="w-4 h-4" />
                                    </a>
                                )}

                                {/* Delete Button */}
                                {actions.delete && onDelete && (
                                    <button
                                        onClick={onDelete}
                                        className="p-2.5 sm:p-3 rounded-lg sm:rounded-xl bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30 transition-colors"
                                        aria-label="Delete"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default ImageFocusModal;
