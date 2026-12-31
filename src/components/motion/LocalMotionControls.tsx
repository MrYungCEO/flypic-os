'use client';

/**
 * Controls for a local (FlyPic Desktop) motion-swap model, rendered from its
 * inputSchema — the online worker's advertised schema, else the catalog copy
 * (src/lib/local-provider/catalog.ts). For Motion Swap (MiniMax H3 character
 * replacement) that is: subject, resolution, aspect ratio, duration, steps,
 * sampler, scheduler, seed and keep-audio. Reference images, the driving
 * video and the prompt live in the surface's input dock.
 *
 * Shared by the Motion Transfer page and the studio's Motion mode. Fields are
 * grouped (Output / Quality / Subject) by key; unknown schema keys land in
 * "More" so a newer worker schema still renders.
 */

import React, { useState } from 'react';
import { ChevronDown, Cpu, Info, Monitor, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { localMotionLength, type LocalMotionModel, type LocalParamField, type LocalParamValues } from '@/lib/local-provider/motion-local';
import { VideoLengthNotice } from '@/components/video-length/VideoLengthControl';
import { DESKTOP_DOWNLOAD_PATH } from '@/lib/desktop-release';

interface Props {
    model: LocalMotionModel;
    values: LocalParamValues;
    onChange: (key: string, value: string | number | boolean) => void;
    disabled?: boolean;
    className?: string;
    /** Start expanded. Default: open on ≥640px, collapsed on phones. */
    defaultOpen?: boolean;
    /** Driving-video length (seconds), when known — caps the replaced length. */
    clipSec?: number | null;
}

const inputCls =
    'w-full min-w-0 rounded-lg border border-white/[0.08] bg-black/30 px-2.5 py-2 text-xs text-white placeholder:text-white/30 transition-colors hover:border-white/[0.14] focus:border-sky-400/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/30 disabled:opacity-50';

const GROUPS: { id: string; label: string; keys: string[] }[] = [
    { id: 'output', label: 'Output', keys: ['resolution', 'aspect_ratio', 'aspectRatio', 'durationSeconds'] },
    { id: 'quality', label: 'Quality', keys: ['steps', 'sampler', 'scheduler', 'seed'] },
    { id: 'subject', label: 'Subject', keys: ['subject', 'keepAudio'] },
];

function grouped(fields: readonly LocalParamField[]): { id: string; label: string; fields: LocalParamField[] }[] {
    const used = new Set<string>();
    const out = GROUPS.map((g) => {
        const fs = fields.filter((f) => g.keys.includes(f.key));
        fs.forEach((f) => used.add(f.key));
        return { id: g.id, label: g.label, fields: fs };
    });
    const rest = fields.filter((f) => !used.has(f.key));
    if (rest.length) out.push({ id: 'more', label: 'More', fields: rest });
    return out.filter((g) => g.fields.length);
}

function rangeText(f: LocalParamField): string | null {
    if (f.min !== undefined && f.max !== undefined) return `${f.min}–${f.max}`;
    return null;
}

/** Bounded, small-range numbers get a slider (steps, duration); seed stays a plain number. */
const slidable = (f: LocalParamField) =>
    (f.kind === 'integer' || f.kind === 'number') && f.key !== 'seed' && f.min !== undefined && f.max !== undefined && f.max - f.min <= 200;

function Field({ f, value, onChange, disabled }: { f: LocalParamField; value: string | number | boolean | undefined; onChange: Props['onChange']; disabled?: boolean }) {
    const id = `local-motion-${f.key}`;
    if (f.kind === 'boolean') {
        const on = value === true;
        return (
            <div className="col-span-2 flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-black/20 px-3 py-2" title={f.description}>
                <label htmlFor={id} className="cursor-pointer text-[12px] text-white/80">{f.label}</label>
                <button
                    id={id}
                    type="button"
                    role="switch"
                    aria-checked={on}
                    disabled={disabled}
                    data-testid={`motion-local-field-${f.key}`}
                    onClick={() => onChange(f.key, !on)}
                    className={`relative h-5 w-9 shrink-0 rounded-full border transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 disabled:opacity-50 ${
                        on ? 'border-sky-300/40 bg-gradient-to-r from-sky-500 to-violet-500 shadow-[0_0_12px_rgba(56,189,248,0.35)]' : 'border-white/10 bg-white/10'
                    }`}
                >
                    <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-all duration-300 ${on ? 'left-[18px]' : 'left-0.5'}`} />
                </button>
            </div>
        );
    }
    const range = rangeText(f);
    const head = (
        <span className="flex items-baseline justify-between gap-2">
            <label htmlFor={id} className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-white/50">{f.label}</label>
            {range && <span className="shrink-0 text-[10px] tabular-nums text-white/30">{range}</span>}
        </span>
    );
    if (slidable(f)) {
        const n = typeof value === 'number' ? value : typeof f.default === 'number' ? f.default : f.min!;
        return (
            <div className="col-span-2 flex min-w-0 flex-col gap-1.5" title={f.description}>
                {head}
                <div className="flex items-center gap-2">
                    <input
                        type="range"
                        aria-label={`${f.label} slider`}
                        min={f.min}
                        max={f.max}
                        step={f.kind === 'integer' ? 1 : 0.5}
                        value={n}
                        disabled={disabled}
                        onChange={(e) => onChange(f.key, Number(e.target.value))}
                        className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/10 accent-sky-400 disabled:opacity-50"
                    />
                    <input
                        id={id}
                        data-testid={`motion-local-field-${f.key}`}
                        type="number"
                        inputMode={f.kind === 'integer' ? 'numeric' : 'decimal'}
                        value={value === undefined ? '' : String(value)}
                        min={f.min}
                        max={f.max}
                        step={f.kind === 'integer' ? 1 : 0.5}
                        disabled={disabled}
                        onChange={(e) => onChange(f.key, e.target.value === '' ? '' : Number(e.target.value))}
                        className={`${inputCls.replace('w-full ', '')} w-14 shrink-0 px-1.5 text-center tabular-nums`}
                    />
                </div>
            </div>
        );
    }
    // Long enum values (res_multistep) and the seed (+ random button) get a full row of the pair.
    const wide = f.kind === 'string' || f.key === 'seed' || (f.kind === 'enum' && (f.values ?? []).some((v) => v.length > 8));
    return (
        <div className={`flex min-w-0 flex-col gap-1.5 ${wide ? 'col-span-2' : ''}`} title={f.description}>
            {head}
            {f.kind === 'enum' ? (
                <div className="relative">
                    <select
                        id={id}
                        data-testid={`motion-local-field-${f.key}`}
                        value={String(value ?? f.default ?? f.values?.[0] ?? '')}
                        disabled={disabled}
                        onChange={(e) => onChange(f.key, e.target.value)}
                        className={`${inputCls} cursor-pointer appearance-none pr-7 [&>option]:bg-neutral-900`}
                    >
                        {f.values!.map((v) => (
                            <option key={v} value={v}>{v}</option>
                        ))}
                    </select>
                    <ChevronDown aria-hidden className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
                </div>
            ) : f.kind === 'string' ? (
                <input
                    id={id}
                    data-testid={`motion-local-field-${f.key}`}
                    type="text"
                    value={String(value ?? '')}
                    placeholder={typeof f.default === 'string' ? f.default : undefined}
                    maxLength={60}
                    disabled={disabled}
                    onChange={(e) => onChange(f.key, e.target.value)}
                    className={inputCls}
                />
            ) : (
                <div className="flex items-center gap-1.5">
                    <input
                        id={id}
                        data-testid={`motion-local-field-${f.key}`}
                        type="number"
                        inputMode={f.kind === 'integer' ? 'numeric' : 'decimal'}
                        value={value === undefined ? '' : String(value)}
                        min={f.min}
                        max={f.max}
                        step={f.kind === 'integer' ? 1 : 0.5}
                        disabled={disabled}
                        onChange={(e) => onChange(f.key, e.target.value === '' ? '' : Number(e.target.value))}
                        className={`${inputCls} tabular-nums`}
                    />
                    {f.key === 'seed' && (
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onChange(f.key, -1)}
                            title="Random seed (-1)"
                            aria-label="Random seed"
                            className="shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.04] p-2 text-white/50 transition-colors hover:border-sky-400/30 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 disabled:opacity-50"
                        >
                            <RefreshCw className="h-3 w-3" />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

/** ["720p", "auto", "5s", "20 steps"] — shown in the header so a collapsed panel still says what will run. */
function summary(model: LocalMotionModel, values: LocalParamValues): string[] {
    return model.fields
        .filter((f) => f.kind === 'enum' || f.kind === 'number' || f.kind === 'integer')
        .slice(0, 4)
        .map((f) => {
            const v = values[f.key] ?? f.default;
            return f.key === 'durationSeconds' ? `${v}s` : f.key === 'steps' ? `${v} steps` : String(v);
        });
}

export function LocalMotionControls({ model, values, onChange, disabled, className = '', defaultOpen, clipSec }: Props) {
    const durField = model.fields.find((f) => f.key === 'durationSeconds');
    const length = durField ? localMotionLength(values.durationSeconds ?? durField.default, clipSec) : null;
    const [open, setOpen] = useState(() => defaultOpen ?? (typeof window === 'undefined' || window.innerWidth >= 640));
    const bodyId = `motion-local-body-${model.modelId}`;
    return (
        <section
            data-testid="motion-local-controls"
            data-model={model.key}
            data-schema-source={model.schemaSource ?? 'none'}
            data-ready={model.ready ? 'true' : 'false'}
            aria-label={`${model.label} settings`}
            className={className}
        >
            <div className="relative overflow-hidden rounded-2xl border border-sky-300/[0.14] bg-[linear-gradient(160deg,rgba(14,22,38,0.92),rgba(10,9,18,0.94))] shadow-[0_16px_48px_-20px_rgba(0,0,0,0.9)]">
                <span aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/35 to-transparent" />
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    aria-controls={bodyId}
                    data-testid="motion-local-controls-toggle"
                    className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-white/[0.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/40 sm:px-4"
                >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-300/20 bg-sky-400/10 text-sky-200">
                        <SlidersHorizontal className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-[13px] font-semibold text-white">{model.label} settings</span>
                            <span className="inline-flex items-center gap-1 text-[10px] text-sky-200/70">
                                <Monitor className="h-3 w-3" /> Runs on your machine
                            </span>
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                            {(open ? [`${model.images.min}–${model.images.max} refs + driving video`, `prompt ${model.prompt}`] : summary(model, values)).map((s) => (
                                <span key={s} className="rounded-md border border-white/[0.07] bg-black/30 px-1.5 py-px text-[10px] text-white/60">{s}</span>
                            ))}
                        </span>
                    </span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-white/45 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
                </button>
                {!model.ready && (
                    <p data-testid="motion-local-offline" role="status" className="mx-3 mb-2.5 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.08] px-3 py-2 text-[11px] leading-snug text-amber-100 sm:mx-4">
                        <Info className="mt-px h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span>
                            {model.hint}{' '}
                            <a href={DESKTOP_DOWNLOAD_PATH} target="_blank" rel="noopener" data-testid="motion-local-download" className="font-semibold text-amber-200 underline underline-offset-2 hover:text-amber-50">
                                Download FlyPic Desktop
                            </a>
                        </span>
                    </p>
                )}
                {open && (
                    <div id={bodyId} className="max-h-[45vh] overflow-y-auto overscroll-contain border-t border-white/[0.05] px-3 pb-3 pt-2.5 sm:max-h-none sm:overflow-visible sm:px-4">
                        {model.description && (
                            <p className="mb-3 flex items-start gap-1.5 text-[11px] leading-snug text-white/50">
                                <Cpu className="mt-px h-3.5 w-3.5 shrink-0 text-white/35" />
                                <span>
                                    {model.description}
                                    {model.schemaSource && (
                                        <span className="ml-1 text-white/30">· {model.schemaSource === 'worker' ? 'settings from your desktop' : 'default settings'}</span>
                                    )}
                                </span>
                            </p>
                        )}
                        <div className="flex flex-col gap-2.5">
                            {grouped(model.fields).map((g) => (
                                <fieldset key={g.id} className="min-w-0 rounded-xl border border-white/[0.05] bg-white/[0.015] px-2.5 pb-2.5 pt-1">
                                    <legend className="px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/60">{g.label}</legend>
                                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                        {g.fields.map((f) => (
                                            <Field key={f.key} f={f} value={values[f.key]} onChange={onChange} disabled={disabled} />
                                        ))}
                                    </div>
                                    {g.id === 'output' && length && (
                                        <div className="mt-2 flex flex-col gap-1.5" data-testid="motion-local-length" data-frames={length.frames} data-seconds={length.seconds}>
                                            <p className="text-[10px] tabular-nums text-white/45">
                                                Renders <span className="font-semibold text-white/75">{length.outputSec.toFixed(2)}s</span> · {length.frames} frames @ 24 fps
                                                {clipSec ? <span className="text-white/30"> · clip {clipSec.toFixed(1)}s</span> : null}
                                            </p>
                                            {length.adjusted && length.message && <VideoLengthNotice text={length.message} />}
                                        </div>
                                    )}
                                </fieldset>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}
