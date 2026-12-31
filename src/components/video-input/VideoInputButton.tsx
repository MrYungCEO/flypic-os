'use client';

/**
 * Source/reference video input for models whose API takes one (see
 * `videoInputFor`). Upload (direct to public storage) or "use from feed";
 * type / size / length are checked against the model's limits before
 * anything is uploaded. Render it ONLY when the model has a capability.
 */
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Film, Loader2, Upload, History as HistoryIcon, Scissors, X } from 'lucide-react';
import { upload } from '@/lib/storage-client';
import {
    describeVideoLimits,
    validateVideoFile,
    videoAcceptAttr,
    type VideoInputCapability,
} from '@/lib/video-input';
import { referenceFitSec } from '@/lib/video-trim';
import { VideoFeedPicker } from './VideoFeedPicker';
import { VideoTrimmerModal, type TrimmedVideo, type VideoTrimSource } from '@/components/video-trim/VideoTrimmerModal';

export interface VideoInputValue {
    url: string;
    /** Seconds, when known (from the <video> metadata). */
    durationSec: number | null;
    mimeType: string | null;
    label: string;
}

/** Length of a local or remote video from its metadata (null if unreadable). */
export function readVideoDuration(src: string, timeoutMs = 8000): Promise<number | null> {
    return new Promise((resolve) => {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.muted = true;
        const done = (d: number | null) => {
            clearTimeout(t);
            v.removeAttribute('src');
            v.load();
            resolve(d);
        };
        const t = setTimeout(() => done(null), timeoutMs);
        v.onloadedmetadata = () => done(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
        v.onerror = () => done(null);
        v.src = src;
    });
}

interface VideoInputButtonProps {
    capability: VideoInputCapability;
    value: VideoInputValue | null;
    onChange: (value: VideoInputValue | null) => void;
    onError?: (message: string | null) => void;
    /** Storage prefix — must be allowed by /api/upload/token. */
    uploadPrefix?: string;
    /** Selected output length (seconds) — models with a combined reference+output budget use it. */
    outputDurationSec?: number | null;
}

/** Plain-language reason for the trim target. */
function fitReason(cap: VideoInputCapability, fit: number, outputSec?: number | null): string {
    if (cap.combinedMaxSec != null && outputSec && fit < (cap.maxDurationSec ?? Infinity)) {
        return `With a ${outputSec}s video, the reference can be up to ${fit}s.`;
    }
    return `This model takes clips up to ${fit}s.`;
}

export function VideoInputButton({ capability, value, onChange, onError, uploadPrefix = 'uploads/video-inputs/', outputDurationSec }: VideoInputButtonProps) {
    const [open, setOpen] = useState(false);
    const [feedOpen, setFeedOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // A clip that is too long for the model, waiting to be trimmed.
    const [pendingTrim, setPendingTrim] = useState<VideoTrimSource | null>(null);
    const [trimOpen, setTrimOpen] = useState(false);
    const fit = referenceFitSec(capability, outputDurationSec);
    const tooLong = (d: number | null | undefined) => fit != null && d != null && Number.isFinite(d) && d > fit + 0.05;
    const valueTooLong = !!value && tooLong(value.durationSec);
    const inputRef = useRef<HTMLInputElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    // Toolbars that hold this button scroll/clip horizontally, so the popover
    // is portalled to <body> and placed above the button.
    const [anchor, setAnchor] = useState<{ left: number; bottom: number } | null>(null);
    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const r = buttonRef.current?.getBoundingClientRect();
            if (!r) return;
            const width = Math.min(288, window.innerWidth - 16);
            setAnchor({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), bottom: window.innerHeight - r.top + 12 });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
    }, [open]);

    const fail = useCallback((msg: string | null) => {
        setError(msg);
        onError?.(msg);
    }, [onError]);

    const handleFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const local = URL.createObjectURL(file);
        try {
            const durationSec = await readVideoDuration(local);
            const problem = validateVideoFile(capability, { type: file.type, name: file.name, size: file.size, durationSec });
            if (tooLong(durationSec) && (!problem || problem.startsWith('Video is too long'))) {
                setPendingTrim({ file, label: file.name });
                return fail(`This clip is ${durationSec!.toFixed(1)}s — too long for this model (up to ${fit}s). Trim it to fit.`);
            }
            if (problem) return fail(problem);
            setPendingTrim(null);
            fail(null);
            setBusy(true);
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
            const res = await upload(`${uploadPrefix}${Date.now()}-${safeName}`, file, {
                access: 'public',
                handleUploadUrl: '/api/upload/token',
                contentType: file.type || undefined,
            });
            onChange({ url: res.url, durationSec, mimeType: file.type || null, label: file.name });
            setOpen(false);
        } catch (err) {
            fail((err as Error)?.message || 'Upload failed — try again.');
        } finally {
            URL.revokeObjectURL(local);
            setBusy(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [capability, fail, onChange, uploadPrefix, fit]);

    const handleFeed = useCallback(async ({ url, label }: { url: string; label: string }) => {
        setFeedOpen(false);
        setBusy(true);
        try {
            const durationSec = await readVideoDuration(url);
            const problem = validateVideoFile(capability, { name: url, durationSec });
            if (tooLong(durationSec) && (!problem || problem.startsWith('Video is too long'))) {
                setPendingTrim({ url, label });
                return fail(`This clip is ${durationSec!.toFixed(1)}s — too long for this model (up to ${fit}s). Trim it to fit.`);
            }
            if (problem) return fail(problem);
            setPendingTrim(null);
            fail(null);
            onChange({ url, durationSec, mimeType: null, label });
            setOpen(false);
        } finally {
            setBusy(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [capability, fail, onChange, fit]);

    const openTrim = useCallback((src: VideoTrimSource) => {
        setPendingTrim(src);
        setTrimOpen(true);
    }, []);

    const handleTrimmed = useCallback((item: TrimmedVideo) => {
        const label = pendingTrim?.label ? `${pendingTrim.label} (trimmed)` : 'Trimmed clip';
        onChange({ url: item.url, durationSec: item.durationSec, mimeType: 'video/mp4', label });
        setPendingTrim(null);
        fail(null);
        setOpen(false);
    }, [pendingTrim, onChange, fail]);

    const required = capability.mode === 'required';

    return (
        <div className="relative" data-testid="video-input" data-mode={capability.mode}>
            <input ref={inputRef} type="file" accept={videoAcceptAttr(capability)} className="hidden" onChange={handleFile} data-testid="video-input-file" />
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((o) => !o)}
                title={`Source video${required ? ' (required)' : ' (optional)'} — ${describeVideoLimits(capability)}`}
                className={`flex items-center gap-2 px-2 py-1.5 rounded-xl transition-all ${
                    value ? 'bg-pink-500/15 border border-pink-500/40' : 'hover:bg-white/[0.08] border border-transparent'
                }`}
            >
                {value ? (
                    <video src={value.url} className="w-8 h-8 rounded-lg object-cover" muted playsInline preload="metadata" />
                ) : (
                    <div className="w-8 h-8 rounded-lg bg-pink-500/10 flex items-center justify-center">
                        {busy ? <Loader2 className="w-4 h-4 text-pink-400 animate-spin" /> : <Film className="w-4 h-4 text-pink-400/70" />}
                    </div>
                )}
                <span className={`text-[10px] font-medium uppercase tracking-wider ${valueTooLong ? 'text-amber-300' : value ? 'text-pink-300' : 'text-white/40'}`}>
                    Video{required && !value ? '*' : ''}
                </span>
            </button>
            {valueTooLong && value && (
                <button
                    type="button"
                    onClick={() => openTrim({ url: value.url, label: value.label })}
                    title={`This clip is ${value.durationSec!.toFixed(1)}s — too long for this model. Trim it to ${fit}s or less.`}
                    aria-label="Trim this clip"
                    className="absolute -bottom-1 -left-1 w-4 h-4 bg-amber-500 hover:bg-amber-400 rounded-full flex items-center justify-center z-20"
                    data-testid="video-input-trim-inline"
                >
                    <Scissors className="w-2.5 h-2.5 text-black" />
                </button>
            )}
            {value && (
                <button
                    type="button"
                    aria-label="Remove video"
                    onClick={(e) => { e.stopPropagation(); onChange(null); }}
                    className="absolute -top-1 -right-1 w-4 h-4 bg-pink-500 hover:bg-pink-400 rounded-full flex items-center justify-center z-20"
                >
                    <X className="w-2.5 h-2.5 text-white" />
                </button>
            )}

            {open && anchor && typeof document !== 'undefined' && createPortal(
                <div
                    style={{ position: 'fixed', left: anchor.left, bottom: anchor.bottom, zIndex: 70, maxWidth: 'calc(100vw - 1rem)' }}
                    className="w-72 rounded-xl border border-white/10 bg-neutral-900/95 p-3 shadow-2xl backdrop-blur-xl"
                    data-testid="video-input-popover"
                >
                    <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold text-white">Source video {required ? '(required)' : '(optional)'}</span>
                        <button type="button" onClick={() => setOpen(false)} aria-label="Close"><X className="w-3 h-3 text-neutral-400" /></button>
                    </div>
                    <p className="text-[11px] text-neutral-400">{describeVideoLimits(capability)}</p>
                    {capability.note && <p className="mt-1 text-[11px] text-neutral-500">{capability.note}</p>}
                    {error && <p className="mt-2 text-[11px] text-red-400" role="alert">{error}</p>}
                    {(pendingTrim || valueTooLong) && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => openTrim(pendingTrim ?? { url: value!.url, label: value!.label })}
                            className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg bg-amber-500/15 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                            data-testid="video-input-trim"
                        >
                            <Scissors className="w-3.5 h-3.5" /> Trim this clip{fit != null ? ` to ${fit}s` : ''}
                        </button>
                    )}
                    <div className="mt-3 flex gap-2">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => inputRef.current?.click()}
                            className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-white/5 py-2 text-xs font-medium text-pink-300 hover:bg-white/10 disabled:opacity-50"
                        >
                            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                            {value ? 'Replace' : 'Upload'}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => setFeedOpen(true)}
                            className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-white/5 py-2 text-xs font-medium text-purple-300 hover:bg-white/10 disabled:opacity-50"
                        >
                            <HistoryIcon className="w-3 h-3" /> From feed
                        </button>
                    </div>
                </div>,
                document.body
            )}
            <VideoFeedPicker isOpen={feedOpen} onClose={() => setFeedOpen(false)} onSelect={handleFeed} />
            <VideoTrimmerModal
                isOpen={trimOpen}
                source={pendingTrim}
                onClose={() => setTrimOpen(false)}
                onTrimmed={handleTrimmed}
                fitSec={fit}
                fitLabel={fit != null ? fitReason(capability, fit, outputDurationSec) : undefined}
            />
        </div>
    );
}
