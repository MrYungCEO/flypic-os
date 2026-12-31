'use client';

/**
 * "Upscale" section of the local Quality panels (video + image). Off by
 * default; when on: target (2K / 4K / 2× / 3× / 4×), method, and — for images —
 * the upscaler look and "How much new detail". A read-out shows the final size,
 * the extra time and any warnings. Technical node/model names sit in muted
 * mono text, like the rest of the panels.
 */

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Info, Maximize2 } from 'lucide-react';
import type { Theme } from '@/lib/themes';
import {
    IMAGE_UPSCALE_METHODS,
    UPSCALE_LIMITS,
    UPSCALE_MODELS,
    UPSCALE_TARGETS,
    VIDEO_UPSCALE_METHODS,
    type ImageUpscaleSettings,
    type UpscaleEstimate,
    type VideoUpscaleSettings,
} from '@/lib/local-models/upscale/spec';

export interface UpscaleCapabilities {
    image: boolean;
    seedvr2: boolean;
    rtx: boolean;
    imageModels: string[];
}

let capsCache: Promise<UpscaleCapabilities | null> | null = null;

/** What this server's ComfyUI can upscale with (null = unknown → offer everything; the server re-checks). */
export function useUpscaleCapabilities(): UpscaleCapabilities | null {
    const [caps, setCaps] = useState<UpscaleCapabilities | null>(null);
    useEffect(() => {
        let alive = true;
        capsCache ??= fetch('/api/local/status', { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then((s: { upscale?: UpscaleCapabilities } | null) => s?.upscale ?? null)
            .catch(() => null);
        void capsCache.then(c => { if (alive) setCaps(c); });
        return () => { alive = false; };
    }, []);
    return caps;
}

type Props = {
    theme: Theme;
    estimate: (UpscaleEstimate & { width: number; height: number }) | null;
    /** Rendered size, for the "from → to" read-out. */
    renderSize: { width: number; height: number };
    caps: UpscaleCapabilities | null;
} & (
    | { kind: 'video'; settings: VideoUpscaleSettings; onChange: (next: Partial<VideoUpscaleSettings>) => void }
    | { kind: 'image'; settings: ImageUpscaleSettings; onChange: (next: Partial<ImageUpscaleSettings>) => void }
);

export function UpscaleSection(props: Props) {
    const { theme, estimate, renderSize, caps, kind } = props;
    const s = props.settings;
    const seg = (active: boolean, disabled = false) =>
        `px-2 py-1 rounded-lg text-[11px] font-medium transition-all duration-200 whitespace-nowrap ${
            disabled ? 'text-white/20 cursor-not-allowed'
                : active ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-md` : 'text-white/55 hover:text-white hover:bg-white/[0.08]'
        }`;
    const methodAvailable = (id: string) => {
        if (!caps) return true;
        if (kind === 'video') return id === 'rtx' ? caps.rtx : caps.seedvr2;
        return caps.image;
    };
    const noneAvailable = !!caps && (kind === 'video' ? !caps.rtx && !caps.seedvr2 : !caps.image);

    return (
        <div data-upscale-section={kind} className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center gap-2">
                <Maximize2 className="w-3.5 h-3.5 text-white/55 flex-shrink-0" />
                <span className="text-[11.5px] font-semibold text-white/85">Upscale the finished {kind}</span>
                <button
                    role="switch" aria-checked={s.enabled} data-upscale-toggle
                    disabled={noneAvailable}
                    onClick={() => props.onChange({ enabled: !s.enabled } as never)}
                    className={`ml-auto relative w-9 h-5 rounded-full transition-colors border flex-shrink-0 disabled:opacity-30 ${s.enabled ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} border-transparent` : 'bg-white/[0.06] border-white/[0.1]'}`}
                    title={noneAvailable ? 'No upscaler is installed on this ComfyUI' : s.enabled ? 'Upscaling is on' : 'Off — keeps the rendered size'}
                >
                    <span className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${s.enabled ? 'translate-x-4' : ''}`} />
                </button>
            </div>
            <p className="text-[10.5px] leading-snug text-white/40 -mt-1.5">
                {kind === 'video'
                    ? 'Renders at the model’s native size, then enlarges the finished clip. The soundtrack is kept as is.'
                    : 'Renders at the model’s native size, then enlarges the finished picture.'}
            </p>

            {s.enabled && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3">
                    <div className="flex flex-col gap-1 min-w-0">
                        <span className="text-[11px] font-semibold text-white/80">Target size</span>
                        <div className="flex flex-wrap gap-1">
                            {UPSCALE_TARGETS.map(t => (
                                <button key={t.id} data-upscale-target={t.id} onClick={() => props.onChange({ target: t.id } as never)} className={seg(s.target === t.id)} title={t.hint}>
                                    {t.label}
                                </button>
                            ))}
                        </div>
                        <p className="text-[9px] font-mono text-white/20 truncate">{UPSCALE_TARGETS.find(t => t.id === s.target)?.hint}</p>
                    </div>

                    <div className="flex flex-col gap-1 min-w-0">
                        <span className="text-[11px] font-semibold text-white/80">Method</span>
                        <div className="flex flex-wrap gap-1">
                            {(kind === 'video' ? VIDEO_UPSCALE_METHODS : IMAGE_UPSCALE_METHODS).map(m => {
                                const ok = methodAvailable(m.id);
                                return (
                                    <button
                                        key={m.id} data-upscale-method={m.id} disabled={!ok}
                                        onClick={() => props.onChange({ method: m.id } as never)}
                                        className={seg(s.method === m.id, !ok)}
                                        title={ok ? m.hint : 'Not installed on this ComfyUI'}
                                    >
                                        {m.label}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-[10.5px] leading-snug text-white/40">
                            {(kind === 'video' ? VIDEO_UPSCALE_METHODS : IMAGE_UPSCALE_METHODS).find(m => m.id === s.method)?.hint}
                        </p>
                        <p className="text-[9px] font-mono text-white/20 truncate">
                            {kind === 'video'
                                ? s.method === 'rtx' ? 'RTXVideoSuperResolution (ULTRA, ≤4×) → ImageScale' : 'SeedVR2 3B int8 · TemporalChunk(auto) · lab colour match'
                                : s.method === 'detail' ? 'ImageUpscaleWithModel → SplitImageToTileList 1024 → low-denoise sampler → ImageMergeTileList' : 'UpscaleModelLoader → ImageUpscaleWithModel → ImageScale'}
                        </p>
                    </div>

                    {props.kind === 'image' && (
                        <div className="flex flex-col gap-1 min-w-0">
                            <span className="text-[11px] font-semibold text-white/80">Upscaler look</span>
                            <div className="flex flex-wrap gap-1">
                                {UPSCALE_MODELS.map(m => {
                                    const ok = !caps || caps.imageModels.includes(m.id);
                                    return (
                                        <button
                                            key={m.id} data-upscale-model={m.id} disabled={!ok}
                                            onClick={() => props.onChange({ model: m.id })}
                                            className={seg(props.settings.model === m.id, !ok)}
                                            title={ok ? m.hint : 'Not installed on this ComfyUI'}
                                        >
                                            {m.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <p className="text-[10.5px] leading-snug text-white/40">{UPSCALE_MODELS.find(m => m.id === props.settings.model)?.hint}</p>
                            <p className="text-[9px] font-mono text-white/20 truncate">{UPSCALE_MODELS.find(m => m.id === props.settings.model)?.file}</p>
                        </div>
                    )}

                    {props.kind === 'image' && props.settings.method === 'detail' && (
                        <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-baseline justify-between gap-2">
                                <span className="text-[11px] font-semibold text-white/80">How much new detail</span>
                                <span className="text-[11px] text-white/55 tabular-nums">{props.settings.detail.toFixed(2)}</span>
                            </div>
                            <input
                                type="range" min={UPSCALE_LIMITS.minDetail} max={UPSCALE_LIMITS.maxDetail} step={0.05} value={props.settings.detail}
                                data-upscale-detail
                                onChange={(e) => props.onChange({ detail: parseFloat(e.target.value) })}
                                className="w-full h-1 rounded-lg appearance-none cursor-pointer accent-purple-500 bg-white/10
                                    [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
                            />
                            <div className="flex justify-between text-[9px] text-white/30"><span>Stay faithful</span><span>Reinvent texture</span></div>
                            <p className="text-[10.5px] leading-snug text-white/40">Low keeps the picture as is and sharpens it; high invents more texture (and can alter faces or text).</p>
                            <p className="text-[9px] font-mono text-white/20 truncate">denoise of the tiled re-draw (same model, same prompt)</p>
                        </div>
                    )}
                </div>
            )}

            {s.enabled && estimate && (
                <div className="flex flex-col gap-1 pt-0.5">
                    <div data-upscale-readout className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] tabular-nums">
                        <span className="px-1.5 py-0.5 rounded-md border border-cyan-400/25 bg-cyan-500/10 text-cyan-200 font-semibold">
                            {renderSize.width}×{renderSize.height} → {estimate.width}×{estimate.height}
                        </span>
                        <span className="text-white/45">adds {estimate.label} (rough, RTX 5090)</span>
                    </div>
                    {estimate.warnings.map(w => (
                        <p key={w.text} className={`flex items-start gap-1.5 text-[10.5px] leading-snug ${w.level === 'warn' ? 'text-amber-300/90' : 'text-white/45'}`}>
                            {w.level === 'warn' ? <AlertTriangle className="w-3 h-3 mt-px flex-shrink-0" /> : <Info className="w-3 h-3 mt-px flex-shrink-0" />}
                            <span>{w.text}</span>
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
}
