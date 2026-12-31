'use client';

/**
 * "Quality settings" for the local image models, in plain language. Each field
 * shows a one-line helper and, muted underneath, the technical ComfyUI name.
 *
 * Draft / Standard / Best (on the Local bar) fill in the first two columns;
 * editing anything there flips the bar to "Custom" until "Reset to preset".
 * The last column (variation #, things to avoid, reference detail) is the
 * creator's own choice and presets leave it alone.
 */

import React, { useState } from 'react';
import { AlertTriangle, Dices, Gauge, History, Info, Lock, RotateCcw, SlidersHorizontal, Unlock, X } from 'lucide-react';
import type { Theme } from '@/lib/themes';
import {
    LOCAL_IMAGE_LIMITS,
    LOCAL_IMAGE_PRESETS,
    resolveImageDimensions,
    snapImageDimension,
    toLocalImageAspect,
    type LocalImageChoice,
    type LocalImagePreset,
} from '@/lib/local-models/image/spec';
import { randomImageUiSeed, type LocalImageControls } from './useLocalImage';
import { UpscaleSection, useUpscaleCapabilities } from './UpscaleSection';

interface Props {
    li: LocalImageControls;
    theme: Theme;
    aspectRatio: string;
    batchSize: number;
    onClose: () => void;
}

/** Size buttons: one per distinct preset pixel budget (Standard and Best share 1 MP). */
function sizeChoices(li: LocalImageControls): { preset: LocalImagePreset; label: string; pixels: number }[] {
    const seen = new Set<number>();
    return LOCAL_IMAGE_PRESETS.flatMap(({ id }) => {
        const pixels = li.spec.presets[id].pixels;
        if (seen.has(pixels)) return [];
        seen.add(pixels);
        return [{ preset: id, pixels, label: pixels < 0.8e6 ? 'Small' : pixels <= 1.1e6 ? 'Full' : 'Large' }];
    });
}

export function LocalImageQualityPanel({ li, theme, aspectRatio, batchSize, onClose }: Props) {
    const s = li.settings;
    const set = li.updateSetting;
    const spec = li.spec;
    const cost = li.cost(aspectRatio, batchSize);
    const upscaleCaps = useUpscaleCapabilities();
    const upscaleEst = li.upscaleEstimate(aspectRatio, batchSize);
    const aspect = toLocalImageAspect(aspectRatio);
    const presetName = LOCAL_IMAGE_PRESETS.find(p => p.id === li.quality)?.label ?? 'Draft';
    const latentNode = spec.family === 'flux2-klein' ? 'EmptyFlux2LatentImage' : 'EmptyLatentImage';
    const stepsNode = spec.family === 'flux2-klein' && s.scheduler === 'flux2' ? 'Flux2Scheduler' : 'BasicScheduler';
    const currentPixels = s.size === 'custom' ? null : spec.presets[s.size].pixels;

    const seg = (active: boolean) =>
        `px-2 py-1 rounded-lg text-[11px] font-medium transition-all duration-200 whitespace-nowrap ${
            active ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-md` : 'text-white/55 hover:text-white hover:bg-white/[0.08]'
        }`;

    const speedTone = {
        fast: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
        moderate: 'text-sky-300 bg-sky-500/10 border-sky-500/25',
        slow: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
    }[cost.speed];

    return (
        <div
            data-limg-quality-panel
            className="w-full max-w-5xl rounded-2xl backdrop-blur-2xl bg-[#0a0a0a]/90 border border-white/10 shadow-2xl text-left overflow-hidden"
        >
            {/* ─── Header ─── */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 lg:px-4 pt-2.5 pb-2 border-b border-white/[0.06]">
                <div className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-white/60 flex-shrink-0" />
                    <span className="text-xs font-semibold text-white/90">Quality settings · {spec.short}</span>
                    <span
                        data-limg-preset-state={li.isCustom ? 'custom' : li.quality}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium border ${
                            li.isCustom ? 'text-amber-200 bg-amber-500/10 border-amber-500/25' : 'text-white/60 bg-white/[0.04] border-white/[0.08]'
                        }`}
                    >
                        {li.isCustom ? `Custom · based on ${presetName}` : `${presetName} preset`}
                    </span>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        data-limg-reset-preset
                        onClick={li.resetToPreset}
                        disabled={!li.isCustom}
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

            {/* ─── Speed read-out ─── */}
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-3 lg:px-4 py-2 border-b border-white/[0.06] bg-white/[0.015]">
                <span data-limg-speed={cost.speed} className={`flex-shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${speedTone}`}>
                    <Gauge className="w-3 h-3" /> {cost.speedLabel}
                </span>
                <span className="flex-shrink-0 text-[10px] text-white/40 tabular-nums pt-0.5">
                    {cost.width}×{cost.height} · {batchSize} image{batchSize > 1 ? 's' : ''} · {s.steps} passes
                    {' · '}first render after switching models also loads it (~20–60 s)
                </span>
                {cost.warnings.length > 0 && (
                    <ul className="basis-full flex flex-col gap-0.5">
                        {cost.warnings.map((w) => (
                            <li key={w.text} data-limg-warning={w.level} className={`flex items-start gap-1.5 text-[10.5px] leading-snug ${w.level === 'warn' ? 'text-amber-300/90' : 'text-white/50'}`}>
                                {w.level === 'warn' ? <AlertTriangle className="w-3 h-3 mt-px flex-shrink-0" /> : <Info className="w-3 h-3 mt-px flex-shrink-0" />}
                                <span>{w.text}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* ─── Fields ─── */}
            <div className="max-h-[max(160px,calc(100vh_-_610px))] md:max-h-[max(200px,calc(100vh_-_570px))] lg:max-h-[min(600px,calc(100vh_-_440px))] overflow-y-auto scrollbar-styled px-3 lg:px-4 py-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-4">
                <Section title="Look & detail">
                    <Field
                        label="Detail passes" value={`${s.steps}`}
                        help="More passes refine the picture further but take longer."
                        tech={`steps · ${stepsNode}`}
                    >
                        <Slider
                            name="steps" min={spec.limits.minSteps} max={spec.limits.maxSteps} step={1} value={s.steps}
                            onChange={(v) => set('steps', v)} ends={['Faster', 'More refined']}
                        />
                    </Field>
                    <Field
                        label="Rendering method" value={pickLabel(spec.samplerPicks, s.sampler)}
                        help="How each pass is worked out. Standard suits most images."
                        tech={`sampler_name = ${s.sampler} · KSamplerSelect`}
                    >
                        <ChoicePicker
                            name="sampler" picks={spec.samplerPicks} all={spec.samplers} value={s.sampler}
                            onChange={(v) => set('sampler', v)} seg={seg} allLabel="All rendering methods"
                        />
                    </Field>
                    <Field
                        label="Noise pattern" value={pickLabel(spec.schedulerPicks, s.scheduler)}
                        help="How the work is spread across the passes."
                        tech={s.scheduler === 'flux2' ? 'Flux2Scheduler (resolution-aware)' : `scheduler = ${s.scheduler} · BasicScheduler`}
                    >
                        <ChoicePicker
                            name="scheduler" picks={spec.schedulerPicks} all={spec.schedulers} value={s.scheduler}
                            onChange={(v) => set('scheduler', v)} seg={seg} allLabel="All noise patterns"
                        />
                    </Field>
                </Section>

                <Section title="Prompt & size">
                    {spec.cfg ? (
                        <Field
                            label="How closely to follow the prompt" value={s.cfg.toFixed(1)}
                            help={`Higher sticks to your words more literally; too high burns colours. ${spec.short} usually runs at ${spec.cfg.default}.`}
                            tech="cfg · CFGGuider"
                        >
                            <Slider
                                name="cfg" min={spec.cfg.min} max={spec.cfg.max} step={spec.cfg.step} value={s.cfg}
                                onChange={(v) => set('cfg', v)} ends={['Looser', 'More literal']}
                            />
                        </Field>
                    ) : (
                        <p className="text-[10.5px] leading-snug text-white/35">
                            {spec.short} is guidance-distilled: it follows the prompt without a CFG setting, so there’s nothing to tune here.
                            <span className="block text-[9px] font-mono text-white/20 mt-0.5">BasicGuider · CFG off</span>
                        </p>
                    )}
                    <Field
                        label="Image size" value={`${cost.width}×${cost.height}`}
                        help={s.size === 'custom' ? `Exact size, in steps of ${spec.limits.dimStep}. The aspect buttons don’t apply.` : 'Bigger looks sharper but is slower. Follows the aspect buttons.'}
                        tech={`width × height · ${latentNode} (multiples of ${spec.limits.dimStep})`}
                    >
                        <div className="flex flex-wrap gap-1">
                            {sizeChoices(li).map((c) => {
                                const d = resolveImageDimensions(spec, aspect, c.preset);
                                return (
                                    <button
                                        key={c.preset} data-limg-size={c.preset}
                                        onClick={() => { if (currentPixels !== c.pixels) set('size', c.preset); }}
                                        className={seg(currentPixels === c.pixels)} title={`${d.width}×${d.height}`}
                                    >
                                        {c.label}
                                    </button>
                                );
                            })}
                            <button
                                data-limg-size="custom"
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
                                <NumberInput name="width" value={s.width} onCommit={(v) => set('width', snapImageDimension(spec, v))} label="Width" />
                                <span className="text-white/30 text-xs">×</span>
                                <NumberInput name="height" value={s.height} onCommit={(v) => set('height', snapImageDimension(spec, v))} label="Height" />
                                <span className="text-[10px] text-white/30">px</span>
                            </div>
                        )}
                    </Field>
                </Section>

                <Section title="Your choices">
                    <div className="flex items-center gap-2 -mt-1">
                        <div className="h-px flex-1 bg-white/[0.06]" />
                        <span className="text-[9px] text-white/30 whitespace-nowrap">presets don’t change these</span>
                    </div>
                    <Field
                        label="Variation #" value={li.seedLocked ? `#${li.seed}` : 'New each time'}
                        help="Same number + same settings = the same image. Lock it to change one thing at a time."
                        tech="noise_seed · RandomNoise"
                    >
                        <div className="flex flex-wrap items-center gap-1">
                            <button
                                data-limg-seed-lock
                                onClick={() => li.setSeedLocked(!li.seedLocked)}
                                className={seg(li.seedLocked) + ' flex items-center gap-1'}
                                title={li.seedLocked ? 'Locked — every render uses this number' : 'A new random number each render'}
                            >
                                {li.seedLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                                {li.seedLocked ? 'Locked' : 'Lock'}
                            </button>
                            <NumberInput
                                name="seed" value={li.seedLocked ? li.seed : null} wide label="Variation number" placeholder="random"
                                onCommit={(v) => { li.setSeed(Math.min(LOCAL_IMAGE_LIMITS.maxSeed, Math.max(0, Math.round(v)))); li.setSeedLocked(true); }}
                            />
                            <button
                                onClick={() => { li.setSeed(randomImageUiSeed()); li.setSeedLocked(true); }}
                                className="p-1.5 rounded-lg text-white/55 hover:text-white hover:bg-white/[0.08]"
                                title="Roll a new number and lock it"
                            >
                                <Dices className="w-3.5 h-3.5" />
                            </button>
                            <button
                                data-limg-seed-reuse
                                onClick={li.reuseLastSeed}
                                disabled={li.lastSeed === null}
                                className="flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] text-white/55 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none"
                                title={li.lastSeed === null ? 'No render yet' : `Lock the last render's number (#${li.lastSeed})`}
                            >
                                <History className="w-3 h-3" /> Reuse last
                            </button>
                        </div>
                    </Field>
                    {spec.negativePrompt && (
                        <Field
                            label="Things to avoid" value={li.negativePrompt.trim() ? 'Set' : 'None'}
                            help="Words for what you don’t want (e.g. blurry, watermark, extra fingers)."
                            tech="negative CLIPTextEncode · CFGGuider"
                        >
                            <textarea
                                data-limg-setting="negativePrompt"
                                value={li.negativePrompt}
                                onChange={(e) => li.setNegativePrompt(e.target.value)}
                                rows={2}
                                placeholder="blurry, low quality, watermark"
                                className="w-full px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-white placeholder:text-white/25 resize-none focus:outline-none focus:border-purple-500/40"
                            />
                        </Field>
                    )}
                    {spec.refDetails && (
                        <Field
                            label="Reference detail" value={pickLabel(spec.refDetails, li.refDetail ?? '')}
                            help="How much of each reference image the model looks at. Higher matches your images more closely."
                            tech="imageN_tokens · Krea2EditRebalance"
                            dim={li.mode !== 'edit'}
                        >
                            <div className="flex flex-wrap gap-1">
                                {spec.refDetails.map((r) => (
                                    <button key={r.id} data-limg-refdetail={r.id} onClick={() => li.setRefDetail(r.id)} className={seg(li.refDetail === r.id)} title={r.hint}>
                                        {r.label}
                                    </button>
                                ))}
                            </div>
                        </Field>
                    )}
                </Section>

                {/* Full width — Upscale (off by default; runs after the render) */}
                <div className="md:col-span-2 xl:col-span-3 pt-3 border-t border-white/[0.06]">
                    <UpscaleSection
                        kind="image" theme={theme} caps={upscaleCaps}
                        settings={li.upscale} onChange={li.updateUpscale}
                        estimate={upscaleEst} renderSize={{ width: cost.width, height: cost.height }}
                    />
                </div>
            </div>
        </div>
    );
}

// ─── Building blocks ────────────────────────────────────────────────────────

function pickLabel(picks: LocalImageChoice[], value: string): string {
    return picks.find(p => p.id === value)?.label ?? value;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-3.5 min-w-0">
            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">{title}</span>
            {children}
        </div>
    );
}

export function Field({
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

export function Slider({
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
                type="range" min={min} max={max} step={step} value={value} data-limg-setting={name}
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
    picks: LocalImageChoice[];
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
                    <button key={p.id} data-limg-choice={`${name}:${p.id}`} onClick={() => onChange(p.id)} className={seg(value === p.id)} title={`${p.hint} (${p.id})`}>
                        {p.label}
                    </button>
                ))}
            </div>
            <select
                data-limg-setting={name}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className={`h-7 w-full px-2 rounded-lg bg-white/[0.04] border text-[11px] focus:outline-none focus:border-purple-500/40 cursor-pointer ${
                    inPicks ? 'border-white/[0.08] text-white/45' : 'border-purple-500/40 text-white'
                }`}
                title={allLabel}
            >
                {all.map((id) => (
                    <option key={id} value={id} className="bg-neutral-900 text-white">
                        {id}{picks.some(p => p.id === id) ? ` — ${pickLabel(picks, id)}` : ''}
                    </option>
                ))}
            </select>
        </div>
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
    const [draft, setDraft] = useState<string | null>(null);
    const commit = () => {
        const n = Number(draft);
        if (draft !== null && draft.trim() !== '' && Number.isFinite(n)) onCommit(n);
        setDraft(null);
    };
    return (
        <input
            type="text" inputMode="numeric" aria-label={label} title={label} data-limg-setting={name}
            value={draft ?? shown} placeholder={placeholder}
            onFocus={() => setDraft(shown)}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d.]/g, ''))}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            className={`h-7 ${wide ? 'w-28' : 'w-16'} px-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-white tabular-nums placeholder:text-white/25 focus:outline-none focus:border-purple-500/40`}
        />
    );
}
