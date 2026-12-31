'use client';

/**
 * Live local-GPU pill for the studio's top control bar (next to Agent /
 * credits / Live), plus a details popover. Hidden unless this server has the
 * local backend enabled and ComfyUI answered at least once this session.
 *
 * Collapsed: GPU short name + load · VRAM · temperature, or "Rendering 0:42"
 * while a job runs. Colour states: idle = calm, rendering = glowing pulse, hot
 * or near-full VRAM = amber, unreachable = red.
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cpu, Fan, Gauge, Layers, Thermometer, Zap, Clock } from 'lucide-react';
import {
    formatClock,
    gpuHealth,
    isHot,
    isVramNearFull,
    jobElapsedMs,
    jobEtaMs,
    type GpuState,
    type LocalGpuStatus,
} from '@/lib/local-models/gpu-shared';
import { serverNow, useLocalGpuStatus } from './useLocalGpuStatus';

const gb = (mb: number | undefined) => (mb === undefined ? '—' : (mb / 1024).toFixed(1));

const DOT: Record<GpuState, string> = {
    idle: 'from-emerald-300 to-emerald-500',
    rendering: 'from-emerald-300 via-cyan-300 to-violet-400',
    hot: 'from-amber-300 to-orange-500',
    error: 'from-red-400 to-rose-600',
};
const DOT_GLOW: Record<GpuState, string> = {
    idle: 'shadow-[0_0_6px_1px_rgba(52,211,153,0.35)]',
    rendering: 'shadow-[0_0_10px_3px_rgba(34,211,238,0.55)]',
    hot: 'shadow-[0_0_8px_2px_rgba(251,191,36,0.5)]',
    error: 'shadow-[0_0_8px_2px_rgba(244,63,94,0.5)]',
};

/** Ticks every 500 ms while `active`, returning the server-clock time. */
function useServerClock(active: boolean): number {
    const [now, setNow] = useState(() => serverNow());
    useEffect(() => {
        if (!active) return;
        const t = setInterval(() => setNow(serverNow()), 500);
        return () => clearInterval(t);
    }, [active]);
    return now;
}

export function LocalGpuPill({ isLight = false }: { isLight?: boolean }) {
    const store = useLocalGpuStatus();
    const [open, setOpen] = useState(false);
    const btnRef = useRef<HTMLButtonElement>(null);
    const s = store.status;
    const { state, headline } = gpuHealth(s, { stale: store.stale });
    const job = s?.job ?? null;
    const now = useServerClock(!!job);

    if (store.disabled || !store.everReachable) return null;

    const g = s?.gpu;
    const elapsed = job ? formatClock(jobElapsedMs(job, now)) : null;
    const rendering = state === 'rendering';
    const shortLabel = rendering
        ? `${job?.status === 'queued' ? 'Queued' : 'Rendering'}${elapsed ? ` ${elapsed}` : ''}`
        : state === 'error' ? 'Offline' : null;

    const shell = isLight
        ? 'bg-white border border-slate-200 hover:shadow-md'
        : 'bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/[0.08] backdrop-blur-xl hover:shadow-[0_0_20px_-4px_rgba(139,92,246,0.3)]';
    const stateRing = {
        idle: '',
        rendering: isLight ? '!border-emerald-400/60 shadow-[0_0_18px_-4px_rgba(16,185,129,0.55)]' : '!border-emerald-400/35 shadow-[0_0_22px_-4px_rgba(34,211,238,0.55)]',
        hot: '!border-amber-400/40',
        error: '!border-rose-500/45',
    }[state];
    const text = isLight ? 'text-slate-700' : 'text-white/85';
    const muted = isLight ? 'text-slate-500' : 'text-white/50';
    const amber = isLight ? 'text-amber-600' : 'text-amber-300';

    return (
        <>
            <button
                ref={btnRef}
                type="button"
                data-gpu-pill={state}
                onClick={() => setOpen(v => !v)}
                title={`${g?.name ?? 'Local GPU'} — ${headline}`}
                aria-label={`Local GPU: ${headline}`}
                aria-expanded={open}
                className={`relative flex items-center gap-2 px-3 lg:px-3.5 py-2.5 rounded-xl transition-all duration-300 overflow-hidden ${shell} ${stateRing}`}
            >
                {!isLight && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />}
                {rendering && !isLight && (
                    <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/10 via-cyan-400/10 to-violet-500/10 animate-pulse pointer-events-none" />
                )}
                <div className="relative z-10 flex-shrink-0">
                    <div className={`w-2.5 h-2.5 rounded-full bg-gradient-to-br ${DOT[state]} ${DOT_GLOW[state]}`} />
                    {(rendering || state === 'error') && (
                        <div className={`absolute inset-0 w-2.5 h-2.5 rounded-full bg-gradient-to-br ${DOT[state]} animate-ping opacity-40`} />
                    )}
                </div>
                <Cpu className={`relative z-10 w-3.5 h-3.5 flex-shrink-0 md:hidden ${muted}`} />
                <span className={`relative z-10 hidden md:inline text-sm font-semibold whitespace-nowrap ${text}`}>{g?.shortName ?? 'GPU'}</span>
                {shortLabel ? (
                    <span data-gpu-pill-label className={`relative z-10 text-xs font-semibold tabular-nums whitespace-nowrap ${state === 'error' ? (isLight ? 'text-rose-600' : 'text-rose-300') : isLight ? 'text-emerald-700' : 'text-emerald-200'}`}>
                        {shortLabel}
                    </span>
                ) : g ? (
                    <span data-gpu-pill-label className={`relative z-10 flex items-center gap-1.5 text-xs tabular-nums whitespace-nowrap ${muted}`}>
                        {g.loadPct !== undefined && <span className={text}>{g.loadPct}%</span>}
                        <span className={`hidden xl:inline ${isVramNearFull(g) ? amber : ''}`}>
                            <span className={isLight ? 'text-slate-300' : 'text-white/20'}>· </span>{gb(g.vramUsedMb)}/{gb(g.vramTotalMb)} GB
                        </span>
                        {g.tempC !== undefined && (
                            <span className={`hidden md:inline ${isHot(g) ? amber : ''}`}>
                                <span className={isLight ? 'text-slate-300' : 'text-white/20'}>· </span>{g.tempC}°C
                            </span>
                        )}
                        {g.loadPct === undefined && g.tempC === undefined && <span className="md:hidden">{gb(g.vramUsedMb)} GB</span>}
                    </span>
                ) : null}
            </button>
            {open && (
                <GpuPopover
                    anchorRef={btnRef}
                    status={s}
                    state={state}
                    headline={headline}
                    now={now}
                    stale={store.stale}
                    onClose={() => setOpen(false)}
                />
            )}
        </>
    );
}

function GpuPopover({
    anchorRef, status: s, state, headline, now, stale, onClose,
}: {
    anchorRef: React.RefObject<HTMLButtonElement | null>;
    status: LocalGpuStatus | null;
    state: GpuState;
    headline: string;
    now: number;
    stale: boolean;
    onClose: () => void;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

    // Portal + fixed position from the pill's rect: the top bar's backdrop-filter
    // would otherwise re-base (and clip) a fixed/absolute child.
    useLayoutEffect(() => {
        const place = () => {
            const anchor = anchorRef.current;
            if (!anchor) return;
            const r = anchor.getBoundingClientRect();
            const width = Math.min(360, window.innerWidth - 16);
            const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
            setPos({ top: r.bottom + 8, left, width });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
    }, [anchorRef]);

    useEffect(() => {
        const onDown = (e: PointerEvent) => {
            const t = e.target as Node;
            if (!ref.current?.contains(t) && !anchorRef.current?.contains(t)) onClose();
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('pointerdown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [anchorRef, onClose]);

    if (!pos || typeof document === 'undefined') return null;
    const g = s?.gpu;
    const job = s?.job ?? null;
    const eta = job ? jobEtaMs(job, now) : undefined;
    const vramTotal = g?.vramTotalMb ?? 0;
    const pct = (mb: number | undefined) => (vramTotal > 0 && mb ? Math.min(100, (mb / vramTotal) * 100) : 0);
    const split = g?.vramComfyMb !== undefined && g.vramOtherMb !== undefined;
    const tone = {
        idle: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
        rendering: 'text-cyan-200 bg-cyan-500/10 border-cyan-400/30',
        hot: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
        error: 'text-rose-300 bg-rose-500/10 border-rose-500/30',
    }[state];

    return createPortal(
        <div
            ref={ref}
            data-gpu-popover
            role="dialog"
            aria-label="Local GPU details"
            style={{ top: pos.top, left: pos.left, width: pos.width }}
            className="fixed z-[200] rounded-2xl backdrop-blur-2xl bg-[#0b0b0f]/95 border border-white/10 shadow-2xl shadow-black/60 text-left text-white overflow-hidden"
        >
            {/* Header */}
            <div className="px-4 pt-3.5 pb-3 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-white/60 flex-shrink-0" />
                    <span className="text-sm font-semibold truncate">{g?.name ?? 'Local GPU'}</span>
                    <span className="ml-auto text-[10px] text-white/35 whitespace-nowrap">{stale ? 'last known' : 'live · 2 s'}</span>
                </div>
                <div data-gpu-headline className={`mt-2 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs font-medium ${tone}`}>
                    {headline}
                </div>
            </div>

            {/* Current job */}
            {job && (
                <div className="px-4 py-3 border-b border-white/[0.06] bg-white/[0.02]">
                    <div className="flex items-center gap-2 text-xs">
                        <Clock className="w-3.5 h-3.5 text-cyan-300/80" />
                        <span className="text-white/80 truncate">{job.mine ? 'Your render' : 'A Flypic render'} · {job.stage}</span>
                        <span data-gpu-job-timer className="ml-auto font-semibold tabular-nums text-white">{formatClock(jobElapsedMs(job, now))}</span>
                    </div>
                    {job.step && (
                        <div className="mt-2 flex gap-0.5">
                            {Array.from({ length: job.step.max }, (_, i) => (
                                <div key={i} className={`h-1 flex-1 rounded-full ${i < job.step!.value ? 'bg-cyan-300/80' : 'bg-white/10'}`} />
                            ))}
                        </div>
                    )}
                    <div className="mt-1.5 text-[10.5px] text-white/40 tabular-nums">
                        {job.width && job.height ? `${job.width}×${job.height} · ${job.frames} frames` : ''}
                        {eta !== undefined ? ` · about ${formatClock(eta)} left` : ''}
                    </div>
                </div>
            )}

            <div className="px-4 py-3 flex flex-col gap-3">
                {/* Load */}
                <Row icon={Gauge} label="GPU load" value={g?.loadPct !== undefined ? `${g.loadPct}%` : '—'}>
                    <Bar parts={[{ pct: g?.loadPct ?? 0, cls: 'bg-gradient-to-r from-emerald-400 to-cyan-400' }]} />
                </Row>

                {/* VRAM */}
                <Row
                    icon={Layers} label="Video memory"
                    value={g ? `${gb(g.vramUsedMb)} / ${gb(g.vramTotalMb)} GB` : '—'}
                    warn={isVramNearFull(g)}
                >
                    <Bar
                        parts={split
                            ? [
                                { pct: pct(g!.vramComfyMb), cls: 'bg-gradient-to-r from-violet-500 to-fuchsia-500' },
                                { pct: pct(g!.vramOtherMb), cls: 'bg-amber-400/70' },
                            ]
                            : [{ pct: pct(g?.vramUsedMb), cls: 'bg-gradient-to-r from-violet-500 to-fuchsia-500' }]}
                    />
                    {split && (
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-white/45 tabular-nums">
                            <span><span className="inline-block w-2 h-2 rounded-sm bg-violet-500 mr-1 align-middle" />ComfyUI {gb(g!.vramComfyMb)} GB</span>
                            <span><span className="inline-block w-2 h-2 rounded-sm bg-amber-400/70 mr-1 align-middle" />Other apps {gb(g!.vramOtherMb)} GB</span>
                            <span><span className="inline-block w-2 h-2 rounded-sm bg-white/10 mr-1 align-middle" />Free {gb(Math.max(0, vramTotal - (g!.vramUsedMb ?? 0)))} GB</span>
                        </div>
                    )}
                </Row>

                {/* Sensors */}
                {g?.source === 'nvidia-smi' && (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                        <Stat icon={Thermometer} label="Temperature" warn={isHot(g)}
                            value={g.tempC !== undefined ? `${g.tempC}°C` : '—'}
                            sub={g.tempMarginC !== undefined ? `${g.tempMarginC}° before slowdown` : undefined} />
                        <Stat icon={Zap} label="Power"
                            value={g.powerW !== undefined ? `${Math.round(g.powerW)} W` : '—'}
                            sub={g.powerLimitW !== undefined ? `of ${Math.round(g.powerLimitW)} W limit` : undefined} />
                        <Stat icon={Fan} label="Fan" value={g.fanPct !== undefined ? `${g.fanPct}%` : '—'} sub={g.pstate ? `power state ${g.pstate}` : undefined} />
                        <Stat icon={Gauge} label="Clocks"
                            value={g.clockCoreMhz !== undefined ? `${g.clockCoreMhz} MHz` : '—'}
                            sub={g.clockMemMhz !== undefined ? `memory ${g.clockMemMhz} MHz` : undefined} />
                    </div>
                )}
            </div>

            {/* Footer: software */}
            <div className="px-4 py-2.5 border-t border-white/[0.06] bg-white/[0.015] grid grid-cols-2 gap-x-4 gap-y-1 text-[10.5px] text-white/45 tabular-nums">
                <span>ComfyUI {s?.comfy?.version ?? '—'}</span>
                <span data-gpu-queue>Queue {s?.comfy ? `${s.comfy.queueRunning} running · ${s.comfy.queuePending} waiting` : '—'}</span>
                <span>Driver {g?.driver ?? '—'}</span>
                <span>CUDA {g?.cuda ?? '—'}{s?.comfy?.pytorch?.includes('+cu') ? ` · torch ${s.comfy.pytorch.split('+')[1]}` : ''}</span>
                {g?.source === 'comfyui' && (
                    <span className="col-span-2 text-amber-300/80">nvidia-smi isn’t available — showing ComfyUI’s memory numbers only.</span>
                )}
            </div>
        </div>,
        document.body,
    );
}

function Row({ icon: Icon, label, value, warn, children }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: string;
    warn?: boolean;
    children: React.ReactNode;
}) {
    return (
        <div>
            <div className="flex items-center gap-1.5 mb-1.5 text-xs">
                <Icon className="w-3.5 h-3.5 text-white/45" />
                <span className="text-white/70">{label}</span>
                <span className={`ml-auto font-semibold tabular-nums ${warn ? 'text-amber-300' : 'text-white/90'}`}>{value}</span>
            </div>
            {children}
        </div>
    );
}

function Bar({ parts }: { parts: { pct: number; cls: string }[] }) {
    return (
        <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden flex">
            {parts.map((p, i) => (
                <div key={i} className={`h-full ${p.cls} transition-[width] duration-700 ease-out`} style={{ width: `${Math.max(0, p.pct)}%` }} />
            ))}
        </div>
    );
}

function Stat({ icon: Icon, label, value, sub, warn }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: string;
    sub?: string;
    warn?: boolean;
}) {
    return (
        <div className="min-w-0">
            <div className="flex items-center gap-1 text-[10.5px] text-white/45"><Icon className="w-3 h-3" />{label}</div>
            <div className={`text-sm font-semibold tabular-nums ${warn ? 'text-amber-300' : 'text-white/90'}`}>{value}</div>
            {sub && <div className="text-[10px] text-white/35 truncate">{sub}</div>}
        </div>
    );
}
