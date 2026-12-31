'use client';

import React, { useEffect, useState } from 'react';
import { Check, Cpu, Loader2, Timer, X } from 'lucide-react';
import type { LocalJobView } from '@/lib/local-models/client-runner';
import { formatClock, formatDurationWords, JOB_PHASES, jobElapsedMs, jobEtaMs, jobPhase } from '@/lib/local-models/gpu-shared';
import { serverNow } from './useLocalGpuStatus';

/** Server-clock time, ticking every 500 ms — so a reload mid-job shows the true elapsed time. */
function useServerClock(): number {
    const [now, setNow] = useState(() => serverNow());
    useEffect(() => {
        const t = setInterval(() => setNow(serverNow()), 500);
        return () => clearInterval(t);
    }, []);
    return now;
}

/**
 * Live progress card for a local ComfyUI job (replaces the generic "Rendering video…" pill):
 * stage, elapsed timer (server timestamps), ETA once the step rate is known, and a stage track.
 */
export function LocalProgressOverlay({ job, onCancel }: { job: LocalJobView | null; onCancel?: () => void }) {
    const now = useServerClock();

    const pct = Math.round((job?.progress ?? 0) * 100);
    const stage = job?.stage ?? 'Preparing inputs';
    const phase = job ? jobPhase(job) : null;
    const timing = job ? { ...job, frames: job.summary.frames, width: job.summary.width, height: job.summary.height } : null;
    const elapsed = timing ? jobElapsedMs(timing, now) : null;
    // The step-rate ETA doesn't know about an upscale pass after the render — show % there instead.
    const eta = timing && !job?.summary.upscale ? jobEtaMs(timing, now) : undefined;
    const detail = !job
        ? 'Uploading references to the local GPU'
        : job.status === 'queued'
            ? job.queuePosition ? `${job.queuePosition} job${job.queuePosition === 1 ? '' : 's'} ahead in ComfyUI` : 'Waiting for the GPU'
            : `${job.summary.width}×${job.summary.height}${job.summary.upscale ? ` → ${job.summary.upscale.width}×${job.summary.upscale.height}` : ''}`
                + (job.summary.frames > 1 ? ` · ${job.summary.frames} frames` : '');
    // "Upscaling" only shows on jobs that upscale.
    const phases = JOB_PHASES.filter(p => p.id !== 'upscaling' || !!job?.summary.upscale);

    return (
        <div data-local-progress className="flex flex-col gap-2.5 w-[min(92vw,400px)] px-5 py-4 rounded-2xl backdrop-blur-2xl bg-black/65 border border-white/10 shadow-2xl shadow-emerald-500/10 pointer-events-auto">
            <div className="flex items-center gap-3">
                <div className="relative w-9 h-9 flex-shrink-0 flex items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                    <Loader2 className="absolute w-9 h-9 text-emerald-400/40 animate-spin" strokeWidth={1.25} />
                    <Cpu className="w-4 h-4 text-emerald-300" />
                </div>
                <div className="flex-1 min-w-0 text-left">
                    <div className="text-white font-medium text-sm tracking-wide truncate">{stage}</div>
                    <div className="text-emerald-200/50 text-[11px] truncate">{detail}</div>
                </div>
                <div className="flex flex-col items-end flex-shrink-0">
                    <span data-local-timer className="text-white text-base font-semibold tabular-nums leading-none">
                        {elapsed !== null ? formatClock(elapsed) : '0:00'}
                    </span>
                    <span data-local-eta className="mt-1 text-[10px] text-white/45 tabular-nums whitespace-nowrap">
                        {eta !== undefined ? `~${formatClock(eta)} left` : `${pct}%`}
                    </span>
                </div>
                {onCancel && (
                    <button
                        onClick={onCancel}
                        className="p-1.5 flex-shrink-0 rounded-lg bg-white/[0.05] hover:bg-red-500/20 border border-white/10 hover:border-red-500/30 text-white/50 hover:text-red-300 transition-all"
                        title="Cancel generation"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                )}
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-purple-500 transition-[width] duration-500 ease-out"
                    style={{ width: `${Math.max(2, pct)}%` }}
                />
            </div>
            {job?.step && job.status === 'running' && (
                <div className="flex gap-0.5">
                    {Array.from({ length: job.step.max }, (_, i) => (
                        <div key={i} className={`h-1 flex-1 rounded-full ${i < job.step!.value ? 'bg-emerald-400/80' : 'bg-white/10'}`} />
                    ))}
                </div>
            )}
            {/* Stage track: queued › loading › generating › decoding › saving */}
            <div className="flex items-center gap-1 text-[10px]">
                {phases.map((p, i) => {
                    const at = phase ? phases.findIndex(x => x.id === phase) : -1;
                    const done = at > i;
                    const current = at === i;
                    return (
                        <React.Fragment key={p.id}>
                            {i > 0 && <span className={`h-px flex-1 ${done || current ? 'bg-emerald-400/40' : 'bg-white/10'}`} />}
                            <span
                                data-local-phase={p.id}
                                data-current={current || undefined}
                                className={`whitespace-nowrap ${current ? 'text-emerald-200 font-semibold' : done ? 'text-white/45' : 'text-white/25'}`}
                            >
                                {p.label}
                            </span>
                        </React.Fragment>
                    );
                })}
            </div>
        </div>
    );
}

/** "Rendered in 1m 24s · 3840×2160" chip shown on a finished local result. */
export function LocalRenderedBadge({ ms, width, height }: { ms: number; width?: number; height?: number }) {
    return (
        <div
            data-local-rendered
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg backdrop-blur-xl bg-black/60 border border-emerald-400/25 text-[11px] font-medium text-emerald-100 shadow-lg pointer-events-none"
            title="GPU time for this render on your local ComfyUI"
        >
            <Check className="w-3 h-3 text-emerald-300" />
            <Timer className="w-3 h-3 text-emerald-300/80" />
            Rendered in {formatDurationWords(ms)}
            {width && height ? <span data-local-resolution className="text-white/85 tabular-nums">· {width}×{height}</span> : null}
            <span className="text-emerald-200/50">· local GPU</span>
        </div>
    );
}
