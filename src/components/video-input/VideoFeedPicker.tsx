'use client';

/**
 * "Use from feed" for video inputs: the user's own video generations,
 * newest first. Picks one public URL.
 */
import React, { useEffect, useState } from 'react';
import { Film, Loader2, X } from 'lucide-react';

interface FeedVideo {
    id: string;
    imageUrl: string;
    prompt?: string | null;
}

interface VideoFeedPickerProps {
    isOpen: boolean;
    onClose: () => void;
    onSelect: (video: { url: string; label: string }) => void;
}

export function VideoFeedPicker({ isOpen, onClose, onSelect }: VideoFeedPickerProps) {
    const [videos, setVideos] = useState<FeedVideo[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setLoading(true);
        setError(null);
        fetch('/api/generations/history?limit=24&mediaType=video')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
            .then((d) => {
                if (!cancelled) setVideos((d.generations || []).filter((g: FeedVideo) => !!g.imageUrl));
            })
            .catch(() => !cancelled && setError("Couldn't load your videos."))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            onClick={onClose}
            data-testid="video-feed-picker"
        >
            <div
                className="w-full max-w-2xl max-h-[80vh] overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                    <span className="text-sm font-semibold text-white flex items-center gap-2">
                        <Film className="w-4 h-4 text-pink-400" /> Use a video from your feed
                    </span>
                    <button onClick={onClose} aria-label="Close">
                        <X className="w-4 h-4 text-neutral-400 hover:text-white" />
                    </button>
                </div>
                <div className="p-4 overflow-y-auto">
                    {loading ? (
                        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-neutral-400" /></div>
                    ) : error ? (
                        <p className="text-sm text-red-400 text-center py-8">{error}</p>
                    ) : videos.length === 0 ? (
                        <p className="text-sm text-neutral-400 text-center py-8">No videos in your feed yet.</p>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            {videos.map((v) => (
                                <button
                                    key={v.id}
                                    onClick={() => onSelect({ url: v.imageUrl, label: v.prompt?.slice(0, 40) || 'Feed video' })}
                                    className="group relative aspect-video overflow-hidden rounded-lg border border-white/10 bg-black hover:border-pink-500/50"
                                >
                                    <video src={v.imageUrl} className="h-full w-full object-cover" muted playsInline preload="metadata" />
                                    {v.prompt && (
                                        <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-2 py-1 text-left text-[10px] text-neutral-300">
                                            {v.prompt}
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
