'use client';

/**
 * Simple video trimmer: preview, a scrubber with draggable Start / End
 * handles, a big "selected length" readout and one "Trim & Save" button.
 * Saving calls POST /api/video/trim (free server-side cut) and the new,
 * shorter clip lands in the user's library.
 *
 * Source can be a library item (`libraryId`), a URL already in FlyPic
 * storage, or a local File (uploaded first, then trimmed).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Pause, Play, Scissors, X } from 'lucide-react';
import { upload } from '@/lib/storage-client';
import { formatClock, roundSec, TRIM_MIN_LENGTH_SEC } from '@/lib/video-trim';

export interface TrimmedVideo {
    id: string;
    url: string;
    type: 'video';
    prompt: string;
    durationSec: number;
    startSec: number;
    endSec: number;
    createdAt: string;
}

export interface VideoTrimSource {
    /** Playable URL (library / storage). */
    url?: string;
    /** Library (Generation) id — preferred when known. */
    libraryId?: string;
    /** Local file not uploaded yet. */
    file?: File;
    label?: string;
}

interface VideoTrimmerModalProps {
    isOpen: boolean;
    source: VideoTrimSource | null;
    onClose: () => void;
    onTrimmed: (item: TrimmedVideo) => void;
    /** Longest length that fits the chosen model — the selection starts at this length. */
    fitSec?: number | null;
    /** Short plain-language reason for `fitSec`, e.g. "Wan 3.0 takes up to 25s here". */
    fitLabel?: string;
}

const STEP = 0.1;

export function VideoTrimmerModal({ isOpen, source, onClose, onTrimmed, fitSec, fitLabel }: VideoTrimmerModalProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const trackRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<'start' | 'end' | null>(null);

    const [duration, setDuration] = useState<number | null>(null);
    const [start, setStart] = useState(0);
    const [end, setEnd] = useState(0);
    const [current, setCurrent] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [saving, setSaving] = useState<null | 'uploading' | 'trimming'>(null);
    const [error, setError] = useState<string | null>(null);
    const [loadError, setLoadError] = useState(false);

    // Keyed on the file / url (not the source object) so a parent that
    // rebuilds `source` each render doesn't reset the trimmer.
    const srcFile = source?.file ?? null;
    const srcUrl = source?.url ?? null;
    const previewUrl = useMemo(() => {
        if (!isOpen) return null;
        if (srcFile) return URL.createObjectURL(srcFile);
        return srcUrl;
    }, [isOpen, srcFile, srcUrl]);

    useEffect(() => {
        return () => {
            if (srcFile && previewUrl) URL.revokeObjectURL(previewUrl);
        };
    }, [srcFile, previewUrl]);

    // Reset whenever a new source opens.
    useEffect(() => {
        if (!isOpen) return;
        setDuration(null);
        setStart(0);
        setEnd(0);
        setCurrent(0);
        setPlaying(false);
        setSaving(null);
        setError(null);
        setLoadError(false);
    }, [isOpen, previewUrl]);

    const fit = fitSec != null && fitSec > 0 ? fitSec : null;
    const length = roundSec(Math.max(0, end - start));
    const overBy = fit != null ? roundSec(length - fit) : 0;
    const fits = fit == null || overBy <= 0.05;

    const onLoaded = useCallback(() => {
        const v = videoRef.current;
        if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
        const d = roundSec(v.duration);
        setDuration(d);
        setStart(0);
        setEnd(fit != null ? Math.min(d, fit) : d);
        setCurrent(0);
    }, [fit]);

    // Keep preview playback inside the selection.
    const onTimeUpdate = useCallback(() => {
        const v = videoRef.current;
        if (!v) return;
        if (v.currentTime >= end - 0.02 || v.currentTime < start - 0.25) {
            v.currentTime = start;
        }
        setCurrent(v.currentTime);
    }, [start, end]);

    const seek = useCallback((t: number) => {
        const v = videoRef.current;
        if (v) v.currentTime = t;
        setCurrent(t);
    }, []);

    const togglePlay = useCallback(() => {
        const v = videoRef.current;
        if (!v) return;
        if (v.paused) {
            if (v.currentTime < start || v.currentTime >= end - 0.05) v.currentTime = start;
            v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        } else {
            v.pause();
            setPlaying(false);
        }
    }, [start, end]);

    const setHandle = useCallback(
        (which: 'start' | 'end', t: number) => {
            if (duration == null) return;
            if (which === 'start') {
                const s = roundSec(Math.min(Math.max(0, t), end - TRIM_MIN_LENGTH_SEC));
                setStart(s);
                seek(s);
            } else {
                const e = roundSec(Math.max(Math.min(duration, t), start + TRIM_MIN_LENGTH_SEC));
                setEnd(e);
                seek(Math.max(start, e - 1));
            }
        },
        [duration, start, end, seek],
    );

    const timeAt = useCallback(
        (clientX: number) => {
            const el = trackRef.current;
            if (!el || duration == null) return 0;
            const r = el.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
            return ratio * duration;
        },
        [duration],
    );

    const onHandleDown = (which: 'start' | 'end') => (e: React.PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragRef.current = which;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        videoRef.current?.pause();
        setPlaying(false);
    };
    const onHandleMove = (e: React.PointerEvent) => {
        if (!dragRef.current) return;
        setHandle(dragRef.current, timeAt(e.clientX));
    };
    const onHandleUp = (e: React.PointerEvent) => {
        dragRef.current = null;
        (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    };
    const onHandleKey = (which: 'start' | 'end') => (e: React.KeyboardEvent) => {
        const step = e.shiftKey ? 1 : STEP;
        const base = which === 'start' ? start : end;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            setHandle(which, base - step);
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            setHandle(which, base + step);
        }
    };

    const fitToLimit = useCallback(() => {
        if (fit == null || duration == null) return;
        const e = roundSec(Math.min(duration, start + fit));
        setEnd(e);
        if (e - start < fit && duration >= fit) setStart(roundSec(Math.max(0, e - fit)));
    }, [fit, duration, start]);

    const save = useCallback(async () => {
        if (!source || duration == null || saving) return;
        setError(null);
        videoRef.current?.pause();
        setPlaying(false);
        try {
            const body: Record<string, unknown> = { startSec: start, endSec: end };
            if (source.libraryId) {
                body.libraryId = source.libraryId;
            } else if (source.file) {
                setSaving('uploading');
                const safe = source.file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
                const res = await upload(`uploads/trim-sources/${Date.now()}-${safe}`, source.file, {
                    access: 'public',
                    handleUploadUrl: '/api/upload/token',
                    contentType: source.file.type || undefined,
                });
                body.sourceUrl = res.url;
            } else if (source.url) {
                body.sourceUrl = source.url;
            }
            setSaving('trimming');
            const res = await fetch('/api/video/trim', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.item) throw new Error(data?.error || `Trim failed (HTTP ${res.status}).`);
            onTrimmed(data.item as TrimmedVideo);
            onClose();
        } catch (err) {
            setError((err as Error)?.message || 'Trim failed — please try again.');
        } finally {
            setSaving(null);
        }
    }, [source, duration, saving, start, end, onTrimmed, onClose]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !saving) onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, saving, onClose]);

    if (!isOpen || !source || typeof document === 'undefined') return null;

    const pct = (t: number) => (duration ? `${(t / duration) * 100}%` : '0%');
    const ready = duration != null;

    return createPortal(
        <div
            className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => !saving && onClose()}
            data-testid="video-trimmer"
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Trim video"
                className="w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl border border-white/10 bg-neutral-900/95 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between px-4 pt-4 pb-2">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-pink-500/15 flex items-center justify-center">
                            <Scissors className="w-4 h-4 text-pink-300" />
                        </div>
                        <div>
                            <h2 className="text-sm font-semibold text-white">Trim video</h2>
                            <p className="text-[11px] text-neutral-400">Drag the two handles to keep only the part you want.</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} disabled={!!saving} aria-label="Close" className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-40">
                        <X className="w-4 h-4 text-neutral-300" />
                    </button>
                </div>

                <div className="px-4">
                    <div className="relative rounded-xl overflow-hidden bg-black aspect-video">
                        {previewUrl && (
                            <video
                                ref={videoRef}
                                src={previewUrl}
                                className="w-full h-full object-contain"
                                playsInline
                                preload="metadata"
                                onLoadedMetadata={onLoaded}
                                onTimeUpdate={onTimeUpdate}
                                onPause={() => setPlaying(false)}
                                onPlay={() => setPlaying(true)}
                                onError={() => setLoadError(true)}
                                onClick={togglePlay}
                            />
                        )}
                        {!ready && !loadError && (
                            <div className="absolute inset-0 flex items-center justify-center">
                                <Loader2 className="w-6 h-6 text-white/60 animate-spin" />
                            </div>
                        )}
                        {loadError && (
                            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-red-300">
                                This video couldn&apos;t be loaded for preview.
                            </div>
                        )}
                    </div>

                    {/* Scrubber */}
                    <div className="mt-4 select-none px-2.5">
                        <div
                            ref={trackRef}
                            className="relative h-10 rounded-lg bg-white/[0.06] cursor-pointer touch-none"
                            onPointerDown={(e) => ready && seek(Math.min(end, Math.max(start, timeAt(e.clientX))))}
                            data-testid="trim-track"
                        >
                            {/* dimmed outside the selection */}
                            <div className="absolute inset-y-0 left-0 bg-black/40 rounded-l-lg" style={{ width: pct(start) }} />
                            <div className="absolute inset-y-0 right-0 bg-black/40 rounded-r-lg" style={{ left: pct(end) }} />
                            {/* selection */}
                            <div
                                className={`absolute inset-y-0 border-y-2 ${fits ? 'border-pink-400 bg-pink-500/20' : 'border-amber-400 bg-amber-500/15'}`}
                                style={{ left: pct(start), width: duration ? `${((end - start) / duration) * 100}%` : '0%' }}
                            />
                            {/* playhead */}
                            {ready && <div className="absolute inset-y-0 w-0.5 bg-white/90 pointer-events-none" style={{ left: pct(current) }} />}
                            {/* handles */}
                            {(['start', 'end'] as const).map((which) => {
                                const t = which === 'start' ? start : end;
                                return (
                                    <div
                                        key={which}
                                        role="slider"
                                        tabIndex={ready ? 0 : -1}
                                        aria-label={which === 'start' ? 'Start' : 'End'}
                                        aria-valuemin={0}
                                        aria-valuemax={duration ?? 0}
                                        aria-valuenow={t}
                                        aria-valuetext={`${which === 'start' ? 'Start' : 'End'} ${formatClock(t)}`}
                                        data-testid={`trim-handle-${which}`}
                                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-12 w-5 rounded-md cursor-ew-resize flex items-center justify-center shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                                            fits ? 'bg-pink-400' : 'bg-amber-400'
                                        }`}
                                        style={{ left: pct(t) }}
                                        onPointerDown={onHandleDown(which)}
                                        onPointerMove={onHandleMove}
                                        onPointerUp={onHandleUp}
                                        onPointerCancel={onHandleUp}
                                        onKeyDown={onHandleKey(which)}
                                    >
                                        <div className="w-0.5 h-5 bg-black/40 rounded" />
                                    </div>
                                );
                            })}
                        </div>
                        <div className="mt-2 flex justify-between text-[11px] font-mono text-neutral-400">
                            <span>Start {formatClock(start)}</span>
                            <span>End {formatClock(end)}</span>
                        </div>
                    </div>

                    {/* Readout */}
                    <div className="mt-3 flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
                        <div>
                            <div className="text-[10px] uppercase tracking-wider text-neutral-500">New clip length</div>
                            <div className="text-2xl font-semibold text-white whitespace-nowrap" data-testid="trim-length">
                                {ready ? `${length.toFixed(1)}s` : '—'}
                                {ready && duration != null && <span className="ml-2 text-xs font-normal text-neutral-500">of {duration.toFixed(1)}s</span>}
                            </div>
                        </div>
                        {fit != null && ready && (
                            <div className={`text-left sm:text-right text-xs ${fits ? 'text-emerald-300' : 'text-amber-300'}`} data-testid="trim-fit">
                                {fits ? (
                                    <span className="inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Fits ({fit.toFixed(1)}s max)</span>
                                ) : (
                                    <>
                                        <div>{overBy.toFixed(1)}s too long</div>
                                        <button type="button" onClick={fitToLimit} className="mt-1 underline underline-offset-2 hover:text-amber-200">
                                            Make it {fit.toFixed(1)}s
                                        </button>
                                    </>
                                )}
                                {fitLabel && <div className="mt-0.5 text-[10px] text-neutral-500">{fitLabel}</div>}
                            </div>
                        )}
                    </div>

                    {error && <p className="mt-2 text-xs text-red-400" role="alert">{error}</p>}
                </div>

                <div className="flex items-center gap-2 px-4 pt-4" style={{ paddingBottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 0.5rem))' }}>
                    <button
                        type="button"
                        onClick={togglePlay}
                        disabled={!ready}
                        className="flex items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-40"
                    >
                        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        {playing ? 'Pause' : 'Play selection'}
                    </button>
                    <button
                        type="button"
                        onClick={save}
                        disabled={!ready || !!saving || length < TRIM_MIN_LENGTH_SEC}
                        className="ml-auto flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg disabled:opacity-50"
                        data-testid="trim-save"
                    >
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scissors className="w-4 h-4" />}
                        {saving === 'uploading' ? 'Uploading…' : saving === 'trimming' ? 'Trimming…' : `Trim & Save${ready ? ` (${length.toFixed(1)}s)` : ''}`}
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
