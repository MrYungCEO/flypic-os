'use client';

/**
 * "Quality settings" for MiniMax H3 (Local): every ComfyUI knob the graph
 * exposes, in plain language. Each field shows a one-line helper and, muted
 * underneath, the technical ComfyUI name for power users.
 *
 * Presets (Draft / Balanced / Full, on the Local bar) fill in the first two
 * columns; editing anything there flips the bar to "Custom" until "Reset to
 * preset". The last column (variation #, length, soundtrack) is the creator's
 * own choice and presets leave it alone.
 */

import React, { useState } from 'react';
import {
    AlertTriangle, Dices, Gauge, Info, Lock, RotateCcw, SlidersHorizontal, Unlock, Volume2, VolumeX, X, History,
} from 'lucide-react';
import type { Theme } from '@/lib/themes';
import {
    alignFrameCount,
    estimateMiniMaxH3Cost,
    framesToSeconds,
    MINIMAX_H3_FILE_QUALITIES,
    MINIMAX_H3_LIMITS,
    MINIMAX_H3_QUALITIES,
    MINIMAX_H3_SAMPLER_PICKS,
    MINIMAX_H3_SAMPLERS,
    MINIMAX_H3_SCHEDULER_PICKS,
    MINIMAX_H3_SCHEDULERS,
    resolveDimensions,
    snapDimension,
    type MiniMaxH3Choice,
    type MiniMaxH3CostEstimate,
    type MiniMaxH3Quality,
} from '@/lib/local-models/minimax-h3/spec';
import { durationToFrames, effectiveDimensions, randomUiSeed, toH3Aspect, type MiniMaxH3Controls } from './useMiniMaxH3';
import { UpscaleSection, useUpscaleCapabilities } from './UpscaleSection';
import { estimateVideoUpscale, videoUpscaleRequest } from '@/lib/local-models/upscale/spec';

interface Props {
    h3: MiniMaxH3Controls;
    theme: Theme;
    aspectRatio: string;
    durationSec: string;
    onClose: () => void;
}

const SIZE_NAMES: Record<MiniMaxH3Quality, string> = { draft: 'Small', balanced: 'Medium', full: 'Large' };
const PRESET_NAMES: Record<MiniMaxH3Quality, string> = { draft: 'Draft', balanced: 'Balanced', full: 'Full' };

/** The cost read-out for the current settings; shared with the Local bar's warning dot. */
export function h3CostEstimate(h3: MiniMaxH3Controls, aspectRatio: string, durationSec: string): MiniMaxH3CostEstimate & { width: number; height: number; frames: number } {
    const { width, height } = effectiveDimensions(h3.settings, aspectRatio);
    const frames = h3.customLength ?? durationToFrames(durationSec);
    const usesRefImages = (h3.mode === 'ref2v' || h3.mode === 'lipsync' || h3.mode === 'camera') && h3.refImages.length > 0;
    const est = estimateMiniMaxH3Cost({
        width, height, frames,
        steps: h3.settings.steps,
        loraStrength: h3.settings.loraStrength,
        refImageSize: h3.settings.refImageSize,
        tiledDecode: h3.settings.tiledDecode,
        usesRefImages,
    });
    return { ...est, width, height, frames: alignFrameCount(frames) };
}

export function MiniMaxH3QualityPanel({ h3, theme, aspectRatio, durationSec, onClose }: Props) {
    const s = h3.settings;
    const set = h3.updateSetting;
    const cost = h3CostEstimate(h3, aspectRatio, durationSec);
    const aspect = toH3Aspect(aspectRatio);
    const durationFrames = durationToFrames(durationSec);
    const usesRefs = h3.mode === 'ref2v' || h3.mode === 'lipsync' || h3.mode === 'camera';
    const presetName = PRESET_NAMES[h3.quality];
    const upscaleCaps = useUpscaleCapabilities();
    const upscaleReq = videoUpscaleRequest(h3.videoUpscale);
    const upscaleEst = upscaleReq
        ? estimateVideoUpscale({ srcW: cost.width, srcH: cost.height, frames: cost.frames, upscale: upscaleReq })
        : null;

    const seg = (active: boolean) =>
        `px-2 py-1 rounded-lg text-[11px] font-medium transition-all duration-200 whitespace-nowrap ${
            active ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-md` : 'text-white/55 hover:text-white hover:bg-white/[0.08]'
        }`;

    const speedTone = {
        fast: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
        moderate: 'text-sky-300 bg-sky-500/10 border-sky-500/25',
        slow: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
        'very-slow': 'text-red-300 bg-red-500/10 border-red-500/25',
    }[cost.speed];

    return (
        <div
            data-h3-quality-panel
            className="w-full max-w-5xl rounded-2xl backdrop-blur-2xl bg-[#0a0a0a]/90 border border-white/10 shadow-2xl text-left overflow-hidden"
        >
            {/* ─── Header ─── */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 lg:px-4 pt-2.5 pb-2 border-b border-white/[0.06]">
                <div className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-white/60 flex-shrink-0" />
                    <span className="text-xs font-semibold text-white/90">Quality settings</span>
                    <span
                        data-h3-preset-state={h3.isCustom ? 'custom' : h3.quality}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium border ${
                            h3.isCustom ? 'text-amber-200 bg-amber-500/10 border-amber-500/25' : 'text-white/60 bg-white/[0.04] border-white/[0.08]'
                        }`}
                    >
                        {h3.isCustom ? `Custom · based on ${presetName}` : `${presetName} preset`}
                    </span>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        data-h3-reset-preset
                        onClick={h3.resetToPreset}
                        disabled={!h3.isCustom}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-white/60 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none"
                        title={`Put every quality setting back to the ${presetName} preset`}
                    >
                        <RotateCcw className="w-3 h-3" /> Reset to {presetName}
                    </button>
                    <button onClick={onClose} className="p-1 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.08]" title="Close">
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>

            {/* ─── Speed / memory read-out ─── */}
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3 lg:px-4 py-2 border-b border-white/[0.06] bg-white/[0.015]">
                <span data-h3-speed={cost.speed} className={`flex-shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${speedTone}`}>
                    <Gauge className="w-3 h-3" /> {cost.speedLabel}
                </span>
                <span className="flex-shrink-0 text-[10px] text-white/40 tabular-nums pt-0.5">
                    {cost.width}×{cost.height} · {cost.frames} frames · {framesToSeconds(cost.frames).toFixed(1)}s · {s.steps} passes
                </span>
                {cost.warnings.length > 0 && (
                    <ul className="basis-full flex flex-col gap-0.5">
                        {cost.warnings.map((w) => (
                            <li key={w.text} data-h3-warning={w.level} className={`flex items-start gap-1.5 text-[10.5px] leading-snug ${w.level === 'warn' ? 'text-amber-300/90' : 'text-white/50'}`}>
                                {w.level === 'warn' ? <AlertTriangle className="w-3 h-3 mt-px flex-shrink-0" /> : <Info className="w-3 h-3 mt-px flex-shrink-0" />}
                                <span>{w.text}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* ─── Fields ─── */}
            {/* Height = viewport minus the dock below it (taller under lg, where the bottom nav shows). */}
            <div className="max-h-[max(160px,calc(100vh_-_610px))] md:max-h-[max(200px,calc(100vh_-_570px))] lg:max-h-[min(600px,calc(100vh_-_440px))] overflow-y-auto scrollbar-styled px-3 lg:px-4 py-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-4">
                {/* Column 1 — look & detail */}
                <Section title="Look & detail">
                    <Field
                        label="Detail passes" value={`${s.steps}`}
                        help="More passes refine the picture further but take longer."
                        tech="steps · BasicScheduler"
                    >
                        <Slider
                            name="steps" min={MINIMAX_H3_LIMITS.minSteps} max={MINIMAX_H3_LIMITS.maxSteps} step={1} value={s.steps}
                            onChange={(v) => set('steps', v)} ends={['Faster', 'More refined']}
                        />
                    </Field>
                    <Field
                        label="Speed boost (turbo) strength" value={s.loraStrength.toFixed(2)}
                        help="Lets the model finish in about 8 passes. Lower it when you add many passes."
                        tech="strength_model · LoraLoaderModelOnly (fl2v turbo 8-step)"
                    >
                        <Slider
                            name="loraStrength" min={MINIMAX_H3_LIMITS.minLoraStrength} max={MINIMAX_H3_LIMITS.maxLoraStrength} step={0.05} value={s.loraStrength}
                            onChange={(v) => set('loraStrength', v)} ends={['Off · ~20 passes', 'Full · ~8 passes']}
                        />
                    </Field>
                    <Field
                        label="Rendering method" value={pickLabel(MINIMAX_H3_SAMPLER_PICKS, s.sampler)}
                        help="How each pass is worked out. Standard suits most videos."
                        tech={`sampler_name = ${s.sampler} · KSamplerSelect`}
                    >
                        <ChoicePicker
                            name="sampler" picks={MINIMAX_H3_SAMPLER_PICKS} all={MINIMAX_H3_SAMPLERS} value={s.sampler}
                            onChange={(v) => set('sampler', v)} seg={seg} allLabel="All rendering methods"
                        />
                    </Field>
                    <Field
                        label="Noise pattern" value={pickLabel(MINIMAX_H3_SCHEDULER_PICKS, s.scheduler)}
                        help="How the work is spread across the passes."
                        tech={`scheduler = ${s.scheduler} · BasicScheduler`}
                    >
                        <ChoicePicker
                            name="scheduler" picks={MINIMAX_H3_SCHEDULER_PICKS} all={MINIMAX_H3_SCHEDULERS} value={s.scheduler}
                            onChange={(v) => set('scheduler', v)} seg={seg} allLabel="All noise patterns"
                        />
                    </Field>
                </Section>

                {/* Column 2 — motion, size & references */}
                <Section title="Motion, size & memory">
                    <Field
                        label="Motion vs. detail balance" value={fmtShift(s.shiftVideo)}
                        help="Higher keeps motion and layout steady; lower spends more effort on fine detail."
                        tech="shift_video · MiniMaxH3SigmaShift"
                    >
                        <Slider
                            name="shiftVideo" min={MINIMAX_H3_LIMITS.minShift} max={MINIMAX_H3_LIMITS.maxShift} step={0.5} value={s.shiftVideo}
                            onChange={(v) => set('shiftVideo', v)} ends={['Finer detail', 'Steadier motion']}
                        />
                    </Field>
                    <Field
                        label="Sound balance" value={fmtShift(s.shiftAudio)}
                        help="The same balance for the soundtrack: higher is cleaner and more stable, lower is more textured."
                        tech="shift_audio · MiniMaxH3SigmaShift"
                    >
                        <Slider
                            name="shiftAudio" min={MINIMAX_H3_LIMITS.minShift} max={MINIMAX_H3_LIMITS.maxShift} step={0.5} value={s.shiftAudio}
                            onChange={(v) => set('shiftAudio', v)} ends={['More texture', 'Cleaner']}
                        />
                    </Field>
                    <Field
                        label="Video size" value={`${cost.width}×${cost.height}`}
                        help={s.size === 'custom' ? 'Exact size, in steps of 32. The aspect buttons don’t apply.' : 'Bigger looks sharper but is slower. Follows the aspect buttons.'}
                        tech="width × height · MiniMaxH3*ToVideo (multiples of 32)"
                    >
                        <div className="flex flex-wrap gap-1">
                            {MINIMAX_H3_QUALITIES.map((q) => {
                                const d = resolveDimensions(aspect, q.id);
                                return (
                                    <button key={q.id} data-h3-size={q.id} onClick={() => set('size', q.id)} className={seg(s.size === q.id)} title={`${d.width}×${d.height}${q.id === 'full' ? ' — the size the model was trained on' : ''}`}>
                                        {SIZE_NAMES[q.id]}
                                    </button>
                                );
                            })}
                            <button
                                data-h3-size="custom"
                                onClick={() => {
                                    // Start the exact size from what's rendering now.
                                    if (s.size !== 'custom') {
                                        set('width', cost.width);
                                        set('height', cost.height);
                                    }
                                    set('size', 'custom');
                                }}
                                className={seg(s.size === 'custom')}
                            >
                                Exact
                            </button>
                        </div>
                        {s.size === 'custom' && (
                            <div className="flex items-center gap-1.5 mt-1.5">
                                <NumberInput name="width" value={s.width} onCommit={(v) => set('width', snapDimension(v))} label="Width" />
                                <span className="text-white/30 text-xs">×</span>
                                <NumberInput name="height" value={s.height} onCommit={(v) => set('height', snapDimension(v))} label="Height" />
                                <span className="text-[10px] text-white/30">px</span>
                            </div>
                        )}
                    </Field>
                    <Field
                        label="Reference image detail" value={s.refImageSize === 'max' ? 'Max' : 'Fast'}
                        help={usesRefs ? 'Max keeps faces and products truer to your images but can be several times slower.' : 'Used by the Reference, Lip-sync and Camera modes.'}
                        tech="ref_image_size · MiniMaxH3ReferenceToVideo"
                        dim={!usesRefs}
                    >
                        <div className="flex flex-wrap gap-1">
                            <button data-h3-refsize="match" onClick={() => set('refImageSize', 'match')} className={seg(s.refImageSize === 'match')} title="match — refs scaled to the video's pixel area">Fast</button>
                            <button data-h3-refsize="max" onClick={() => set('refImageSize', 'max')} className={seg(s.refImageSize === 'max')} title="max — refs at 2048 px short edge">Max identity</button>
                        </div>
                    </Field>
                    <Field
                        label="Low-memory decoding" value={s.tiledDecode ? 'On' : 'Off'}
                        help="Builds the frames in pieces so big or long videos don’t run out of GPU memory. A little slower."
                        tech="VAEDecodeTiled (512 px tiles · 64 frames) vs VAEDecode"
                    >
                        <Toggle name="tiledDecode" on={s.tiledDecode} onChange={(v) => set('tiledDecode', v)} theme={theme} />
                    </Field>
                </Section>

                {/* Column 3 — output + the creator's own choices */}
                <Section title="Output">
                    <Field
                        label="Video file quality" value={fileQualityLabel(s.videoCrf)}
                        help="How much the finished mp4 is compressed."
                        tech={`crf ${s.videoCrf} · h264 · VHS_VideoCombine`}
                    >
                        <div className="flex flex-wrap gap-1">
                            {MINIMAX_H3_FILE_QUALITIES.map((f) => (
                                <button key={f.crf} data-h3-crf={f.crf} onClick={() => set('videoCrf', f.crf)} className={seg(s.videoCrf === f.crf)} title={`${f.hint} (crf ${f.crf})`}>
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </Field>
                    <div className="flex items-center gap-2 pt-1">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-500 whitespace-nowrap">Your choices</span>
                        <div className="h-px flex-1 bg-white/[0.06]" />
                        <span className="text-[9px] text-white/30 whitespace-nowrap">presets don’t change these</span>
                    </div>

                    <Field
                        label="Variation #" value={h3.seedLocked ? `#${h3.seed}` : 'New each time'}
                        help="Same number + same settings = the same video. Lock it to change one thing at a time."
                        tech="noise_seed · RandomNoise"
                    >
                        <div className="flex flex-wrap items-center gap-1">
                            <button
                                data-h3-seed-lock
                                onClick={() => h3.setSeedLocked(!h3.seedLocked)}
                                className={seg(h3.seedLocked) + ' flex items-center gap-1'}
                                title={h3.seedLocked ? 'Locked — every render uses this number' : 'A new random number each render'}
                            >
                                {h3.seedLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                                {h3.seedLocked ? 'Locked' : 'Lock'}
                            </button>
                            <NumberInput
                                name="seed" value={h3.seedLocked ? h3.seed : null} wide label="Variation number" placeholder="random"
                                onCommit={(v) => { h3.setSeed(Math.min(MINIMAX_H3_LIMITS.maxSeed, Math.max(0, Math.round(v)))); h3.setSeedLocked(true); }}
                            />
                            <button
                                onClick={() => { h3.setSeed(randomUiSeed()); h3.setSeedLocked(true); }}
                                className="p-1.5 rounded-lg text-white/55 hover:text-white hover:bg-white/[0.08]"
                                title="Roll a new number and lock it"
                            >
                                <Dices className="w-3.5 h-3.5" />
                            </button>
                            <button
                                data-h3-seed-reuse
                                onClick={h3.reuseLastSeed}
                                disabled={h3.lastSeed === null}
                                className="flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] text-white/55 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none"
                                title={h3.lastSeed === null ? 'No render yet' : `Lock the last render's number (#${h3.lastSeed})`}
                            >
                                <History className="w-3 h-3" /> Reuse last
                            </button>
                        </div>
                    </Field>
                    <Field
                        label="Length" value={`${framesToSeconds(cost.frames).toFixed(2)}s`}
                        help={h3.customLength === null ? 'Follows the duration buttons below.' : 'Exact frame count — snaps to the model’s 17-frame steps (22, 39, 56 … 362).'}
                        tech="length · frames at 24 fps (17k+5)"
                    >
                        <div className="flex flex-wrap items-center gap-1">
                            <button data-h3-length="duration" onClick={() => h3.setCustomLength(null)} className={seg(h3.customLength === null)}>
                                Match duration
                            </button>
                            <button
                                data-h3-length="exact"
                                onClick={() => h3.setCustomLength(h3.customLength ?? durationFrames)}
                                className={seg(h3.customLength !== null)}
                            >
                                Exact frames
                            </button>
                            {h3.customLength !== null && (
                                <NumberInput
                                    name="length" value={h3.customLength} label="Frames"
                                    onCommit={(v) => h3.setCustomLength(alignFrameCount(Math.min(MINIMAX_H3_LIMITS.maxLength, Math.max(MINIMAX_H3_LIMITS.minLength, v))))}
                                />
                            )}
                        </div>
                    </Field>
                    <Field
                        label="Soundtrack" value={h3.generateAudio ? 'On' : 'Off'}
                        help="Generate matching sound with the video, or export a silent mp4."
                        tech="VAEDecodeAudio → AAC in the mp4"
                    >
                        <button
                            data-h3-audio-toggle
                            onClick={() => h3.setGenerateAudio(!h3.generateAudio)}
                            className={seg(h3.generateAudio) + ' flex items-center gap-1'}
                        >
                            {h3.generateAudio ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                            {h3.generateAudio ? 'With sound' : 'Silent'}
                        </button>
                    </Field>
                </Section>

                {/* Full width — Upscale (off by default; runs after the render) */}
                <div className="md:col-span-2 xl:col-span-3 pt-3 border-t border-white/[0.06]">
                    <UpscaleSection
                        kind="video" theme={theme} caps={upscaleCaps}
                        settings={h3.videoUpscale} onChange={h3.updateVideoUpscale}
                        estimate={upscaleEst} renderSize={{ width: cost.width, height: cost.height }}
                    />
                </div>
            </div>
        </div>
    );
}

// ─── Building blocks ────────────────────────────────────────────────────────

function pickLabel(picks: MiniMaxH3Choice[], value: string): string {
    return picks.find(p => p.id === value)?.label ?? value;
}

function fileQualityLabel(crf: number): string {
    return MINIMAX_H3_FILE_QUALITIES.find(f => f.crf === crf)?.label ?? `crf ${crf}`;
}

function fmtShift(v: number): string {
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-3.5 min-w-0">
            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">{title}</span>
            {children}
        </div>
    );
}

function Field({
    label, value, help, tech, dim, children,
}: {
    label: string;
    value?: string;
    help: string;
    tech: string;
    dim?: boolean;
    children: React.ReactNode;
}) {
    return (
        <div className={`flex flex-col gap-1 min-w-0 ${dim ? 'opacity-50' : ''}`}>
            <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-white/85" title={tech}>{label}</span>
                {value !== undefined && <span className="text-[11px] text-white/55 tabular-nums truncate">{value}</span>}
            </div>
            {children}
            <p className="text-[10.5px] leading-snug text-white/40">{help}</p>
            <p className="text-[9px] font-mono text-white/20 truncate" title={tech}>{tech}</p>
        </div>
    );
}

function Slider({
    name, min, max, step, value, onChange, ends,
}: {
    name: string;
    min: number;
    max: number;
    step: number;
    value: number;
    onChange: (v: number) => void;
    ends: [string, string];
}) {
    const pct = ((value - min) / (max - min)) * 100;
    return (
        <div className="flex flex-col gap-0.5">
            <input
                type="range" min={min} max={max} step={step} value={value} data-h3-setting={name}
                onChange={(e) => onChange(parseFloat(e.target.value))}
                style={{ background: `linear-gradient(to right, rgba(168,85,247,0.75) ${pct}%, rgba(255,255,255,0.1) ${pct}%)` }}
                className="w-full h-1 rounded-lg appearance-none cursor-pointer accent-purple-500
                    [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow [&::-webkit-slider-thumb]:shadow-purple-500/40
                    [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
            />
            <div className="flex justify-between text-[9px] text-white/30">
                <span>{ends[0]}</span>
                <span>{ends[1]}</span>
            </div>
        </div>
    );
}

function ChoicePicker({
    name, picks, all, value, onChange, seg, allLabel,
}: {
    name: string;
    picks: MiniMaxH3Choice[];
    all: readonly string[];
    value: string;
    onChange: (v: string) => void;
    seg: (active: boolean) => string;
    allLabel: string;
}) {
    const inPicks = picks.some(p => p.id === value);
    return (
        <div className="flex flex-col gap-1">
            <div className="flex flex-wrap gap-1">
                {picks.map((p) => (
                    <button key={p.id} data-h3-choice={`${name}:${p.id}`} onClick={() => onChange(p.id)} className={seg(value === p.id)} title={`${p.hint} (${p.id})`}>
                        {p.label}
                    </button>
                ))}
            </div>
            <select
                data-h3-setting={name}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className={`h-7 w-full px-2 rounded-lg bg-white/[0.04] border text-[11px] focus:outline-none focus:border-purple-500/40 cursor-pointer ${
                    inPicks ? 'border-white/[0.08] text-white/45' : 'border-purple-500/40 text-white'
                }`}
                title={allLabel}
            >
                {!inPicks ? null : <option value={value} className="bg-neutral-900">{allLabel}…</option>}
                {all.map((id) => (
                    <option key={id} value={id} className="bg-neutral-900 text-white">
                        {id}{picks.some(p => p.id === id) ? ` — ${pickLabel(picks, id)}` : ''}
                    </option>
                ))}
            </select>
        </div>
    );
}

function Toggle({ name, on, onChange, theme }: { name: string; on: boolean; onChange: (v: boolean) => void; theme: Theme }) {
    return (
        <button
            role="switch" aria-checked={on} data-h3-setting={name}
            onClick={() => onChange(!on)}
            className={`relative w-9 h-5 rounded-full transition-colors border ${on ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} border-transparent` : 'bg-white/[0.06] border-white/[0.1]'}`}
        >
            <span className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
        </button>
    );
}

/** Number box that commits on blur / Enter, so typing "1…" isn't snapped mid-keystroke. */
function NumberInput({
    name, value, onCommit, label, wide, placeholder,
}: {
    name: string;
    /** null = empty box (shows the placeholder). */
    value: number | null;
    onCommit: (v: number) => void;
    label: string;
    wide?: boolean;
    placeholder?: string;
}) {
    const shown = value === null ? '' : String(value);
    // null = not editing → show the live value; while typing, show the draft.
    const [draft, setDraft] = useState<string | null>(null);
    const commit = () => {
        const n = Number(draft);
        if (draft !== null && draft.trim() !== '' && Number.isFinite(n)) onCommit(n);
        setDraft(null);
    };
    return (
        <input
            type="text" inputMode="numeric" aria-label={label} title={label} data-h3-setting={name}
            value={draft ?? shown} placeholder={placeholder}
            onFocus={() => setDraft(shown)}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d.]/g, ''))}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            className={`h-7 ${wide ? 'w-28' : 'w-16'} px-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-white tabular-nums placeholder:text-white/30 focus:outline-none focus:border-purple-500/40`}
        />
    );
}
