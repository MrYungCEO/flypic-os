'use client';

/**
 * Local image model controls (Krea 2 Turbo / FLUX.2 Klein 9B / SDXL), rendered
 * in the studio dock above the image quick bar when a local image model is
 * selected. Aspect and batch size stay on the shared quick bar; this panel adds
 * the mode switch (Text / Edit or Img2Img), Draft / Standard / Best presets
 * (→ "Custom" once edited), the Quality settings panel, the style LoRA picker +
 * strength, and the edit-image tray.
 *
 * Wiring into UnifiedStudio: docs/LOCAL_IMAGE_INTEGRATION.md.
 */

import React, { useRef, useState } from 'react';
import {
    AlertTriangle, ChevronDown, Cpu, Image as ImageIcon, Library, Loader2, Palette, Plus, Ratio, SlidersHorizontal, Type, Wand2, X,
} from 'lucide-react';
import type { Theme } from '@/lib/themes';
import { LOCAL_IMAGE_LIMITS, LOCAL_IMAGE_PRESETS, resolveImageDimensions, toLocalImageAspect, type LocalImageMode } from '@/lib/local-models/image/spec';
import { ImageHistorySelector } from '../ImageHistorySelector';
import { LocalImageQualityPanel, Slider } from './LocalImageQualityPanel';
import type { LocalImageControls, LocalImageSlot } from './useLocalImage';

interface Props {
    li: LocalImageControls;
    theme: Theme;
    /** The studio's aspect button value ('1:1', '16:9', …). */
    aspectRatio: string;
    /** The studio's batch size (1–4). */
    batchSize: number;
    disabled?: boolean;
    /** Lets the panel offer "Match image shape" in edit mode. */
    onAspectRatioChange?: (aspect: string) => void;
}

const MODE_ICONS: Record<LocalImageMode, React.ComponentType<{ className?: string }>> = { t2i: Type, edit: Wand2 };

const pill = (active: boolean, theme: Theme) =>
    `px-2 lg:px-3 py-1 lg:py-1.5 rounded-lg lg:rounded-xl text-[11px] lg:text-xs font-medium transition-all duration-200 whitespace-nowrap flex items-center gap-1.5 ${
        active ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg` : 'text-white/50 hover:text-white hover:bg-white/[0.08]'
    }`;

export function LocalImagePanel({ li, theme, aspectRatio, batchSize, disabled, onAspectRatioChange }: Props) {
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [showLibrary, setShowLibrary] = useState(false);
    const spec = li.spec;
    const cost = li.cost(aspectRatio, batchSize);
    const hasWarning = cost.warnings.some(w => w.level === 'warn');
    const aspect = toLocalImageAspect(aspectRatio);
    const lora = li.selectedLora;
    const editMax = spec.edit.maxImages;
    const overLimit = li.images.length > editMax;

    return (
        <div data-limg-panel={spec.modelId} className={`flex flex-col items-center gap-1.5 lg:gap-2 px-1 lg:px-0 ${disabled ? 'opacity-60 pointer-events-none' : ''}`}>
            {/* ─── Mode / quality / style bar ─── */}
            <div className="relative inline-flex items-center gap-1 lg:gap-1.5 p-1 lg:p-1.5 rounded-xl lg:rounded-2xl backdrop-blur-2xl bg-white/[0.04] border border-white/[0.06] shadow-xl overflow-x-auto scrollbar-none max-w-full">
                <span
                    className="flex-shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[9px] lg:text-[10px] font-bold uppercase tracking-wider"
                    title={`${spec.name} runs on this machine's GPU via ComfyUI — no credits used`}
                >
                    <Cpu className="w-3 h-3" /> Local
                </span>
                <div className="w-px h-4 lg:h-5 bg-white/10 mx-0.5" />
                {spec.modes.map((m) => {
                    const Icon = MODE_ICONS[m.id];
                    return (
                        <button key={m.id} data-limg-mode={m.id} onClick={() => li.setMode(m.id)} className={pill(li.mode === m.id, theme)} title={m.description}>
                            <Icon className="w-3 h-3 lg:w-3.5 lg:h-3.5" />
                            <span>{m.short}</span>
                        </button>
                    );
                })}
                <div className="w-px h-4 lg:h-5 bg-white/10 mx-0.5" />
                {LOCAL_IMAGE_PRESETS.map((p) => {
                    const dims = resolveImageDimensions(spec, aspect, p.id);
                    return (
                        <button
                            key={p.id} data-limg-quality={p.id} onClick={() => li.applyPreset(p.id)}
                            className={pill(li.quality === p.id && !li.isCustom, theme)}
                            title={`${p.label}: ${dims.width}×${dims.height} · ${spec.presets[p.id].steps} passes · ${p.hint}`}
                        >
                            {p.label}
                        </button>
                    );
                })}
                {/* Edited presets show up as "Custom" on the settings button itself. */}
                <button
                    data-limg-settings-toggle data-limg-quality={li.isCustom ? 'custom' : undefined}
                    onClick={() => setShowAdvanced(v => !v)}
                    className={pill(showAdvanced || li.isCustom, theme) + ' relative'}
                    title={`${li.isCustom ? 'Custom settings' : 'Quality settings'} — ${li.settings.steps} passes · ${cost.speedLabel}${hasWarning ? ' · check the warnings' : ''}`}
                >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className={li.isCustom ? '' : 'hidden sm:inline'}>{li.isCustom ? 'Custom' : 'Quality'}</span>
                    <ChevronDown className={`w-3 h-3 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                    {hasWarning && <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-400" />}
                </button>
                <div className="w-px h-4 lg:h-5 bg-white/10 mx-0.5" />
                <label className={pill(!!lora, theme) + ' relative cursor-pointer'} title={lora ? `${lora.label}: ${lora.hint}` : 'Add a style (LoRA)'}>
                    <Palette className="w-3.5 h-3.5" />
                    <span className="max-w-[110px] truncate">{lora ? lora.label : 'Style'}</span>
                    <ChevronDown className="w-3 h-3" />
                    <select
                        data-limg-setting="lora"
                        value={lora?.id ?? ''}
                        onChange={(e) => li.setLora(e.target.value || null)}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        aria-label="Style"
                    >
                        <option value="">No style</option>
                        {li.loraOptions.map((o) => (
                            <option key={o.id} value={o.id} disabled={o.installed === false} title={o.problem ?? o.hint}>
                                {o.label}{o.installed === false ? ' — unavailable (incomplete download)' : ''}
                            </option>
                        ))}
                    </select>
                </label>
                <span className="flex-shrink-0 px-2 text-[9px] lg:text-[10px] font-medium text-white/35 tabular-nums whitespace-nowrap">
                    {cost.width}×{cost.height}{batchSize > 1 ? ` ×${batchSize}` : ''} · {li.settings.steps} passes
                </span>
            </div>

            {/* ─── Style strength ─── */}
            {lora && (
                <div className="w-full max-w-md flex flex-col gap-0.5 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                    <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-semibold text-white/80">
                            {lora.label} strength
                            {lora.trigger && <span className="ml-1.5 font-normal text-white/35">adds “{lora.trigger}” to your prompt</span>}
                        </span>
                        <span className="text-[11px] text-white/55 tabular-nums">{li.loraStrength.toFixed(2)}</span>
                    </div>
                    <Slider
                        name="loraStrength" min={LOCAL_IMAGE_LIMITS.minLoraStrength} max={LOCAL_IMAGE_LIMITS.maxLoraStrength} step={0.05}
                        value={li.loraStrength} onChange={li.setLoraStrength} ends={['Off', 'Strong']}
                    />
                    {lora.installed === false && (
                        <p className="flex items-center gap-1 text-[10px] text-amber-300/90"><AlertTriangle className="w-3 h-3" /> {lora.problem}</p>
                    )}
                    <p className="text-[9px] font-mono text-white/20">strength_model · LoraLoaderModelOnly</p>
                </div>
            )}

            {/* ─── Quality settings ─── */}
            {showAdvanced && (
                <LocalImageQualityPanel li={li} theme={theme} aspectRatio={aspectRatio} batchSize={batchSize} onClose={() => setShowAdvanced(false)} />
            )}

            {/* ─── Edit tray ─── */}
            {li.mode === 'edit' && (
                <div className="max-w-full p-2 lg:p-2.5 rounded-2xl backdrop-blur-2xl bg-white/[0.03] border border-white/[0.06] shadow-xl inline-flex flex-wrap items-start justify-center gap-3">
                    <ImageGroup
                        label={spec.edit.kind === 'img2img' ? 'Start image' : 'Reference images'}
                        slots={li.images} max={editMax}
                        onFiles={li.addFiles} onRemove={li.removeImage}
                        extra={
                            <button
                                onClick={() => setShowLibrary(true)}
                                disabled={li.images.length >= editMax}
                                className="flex items-center gap-1 text-[10px] text-white/45 hover:text-white disabled:opacity-30"
                            >
                                <Library className="w-3 h-3" /> Library
                            </button>
                        }
                    />
                    {spec.edit.kind === 'img2img' && (
                        <div className="flex flex-col gap-1 p-1.5 w-48">
                            <div className="flex items-baseline justify-between gap-2">
                                <span className="text-[11px] font-semibold text-white/80">How much to change</span>
                                <span className="text-[11px] text-white/55 tabular-nums">{Math.round(li.denoise * 100)}%</span>
                            </div>
                            <Slider
                                name="denoise" min={LOCAL_IMAGE_LIMITS.minDenoise} max={LOCAL_IMAGE_LIMITS.maxDenoise} step={0.05}
                                value={li.denoise} onChange={li.setDenoise} ends={['Keep my image', 'Redraw freely']}
                            />
                            <p className="text-[9px] font-mono text-white/20">denoise · BasicScheduler</p>
                        </div>
                    )}
                    {onAspectRatioChange && li.firstImageAspect && li.firstImageAspect !== aspect && (
                        <button
                            data-limg-match-aspect
                            onClick={() => onAspectRatioChange(li.firstImageAspect!)}
                            className="self-center flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] text-white/60 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08]"
                            title="Set the aspect buttons to your image's shape"
                        >
                            <Ratio className="w-3 h-3" /> Match image shape · {li.firstImageAspect}
                        </button>
                    )}
                </div>
            )}
            {li.mode === 'edit' && (
                <p className="text-[10px] lg:text-[11px] text-white/40 tracking-wide text-center max-w-xl">
                    {overLimit
                        ? `${spec.short} uses the first ${editMax} image${editMax > 1 ? 's' : ''} — remove the extras.`
                        : spec.edit.kind === 'img2img'
                            ? 'Your image is the starting canvas; the prompt describes the result.'
                            : spec.family === 'krea2'
                                ? 'Describe the change. Krea 2 redraws the picture from your references, so small details can shift.'
                                : 'Describe the change (“make the car blue”) or how to combine your references.'}
                </p>
            )}

            <ImageHistorySelector
                isOpen={showLibrary}
                onClose={() => setShowLibrary(false)}
                onSelect={(urls) => { li.addImageUrls(urls); setShowLibrary(false); }}
                multiSelect={editMax > 1}
                maxSelections={Math.max(1, editMax - li.images.length)}
                title={spec.edit.kind === 'img2img' ? 'Start image' : 'Reference images'}
            />
        </div>
    );
}

function ImageGroup({
    label, slots, max, onFiles, onRemove, extra,
}: {
    label: string;
    slots: LocalImageSlot[];
    max: number;
    onFiles: (files: FileList) => void;
    onRemove: (id: string) => void;
    extra?: React.ReactNode;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragOver, setDragOver] = useState(false);
    const full = slots.length >= max;
    return (
        <div
            className={`flex flex-col gap-1.5 p-1.5 rounded-xl transition-colors ${dragOver ? 'bg-purple-500/10 ring-1 ring-purple-500/40' : ''}`}
            onDragOver={(e) => { if (!full) { e.preventDefault(); setDragOver(true); } }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!full && e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}
        >
            <div className="flex items-center justify-between gap-3 px-0.5">
                <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                    <ImageIcon className="w-3 h-3" />
                    {label}
                    <span className="text-white/25 tabular-nums">{slots.length}/{max}</span>
                    {slots.length === 0 && <span className="text-amber-400/80 normal-case tracking-normal font-medium">required</span>}
                </span>
                {extra}
            </div>
            <div className="flex flex-wrap gap-1.5">
                {slots.map((s) => (
                    <div key={s.id} className="relative group/slot">
                        <div
                            className={`relative w-14 h-14 lg:w-16 lg:h-16 rounded-xl overflow-hidden border ${
                                s.status === 'error' ? 'border-red-500/50' : 'border-white/15'
                            } bg-white/[0.04]`}
                            title={s.error || s.name}
                        >
                            {s.previewUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={s.previewUrl} alt={s.name} className="w-full h-full object-cover" />
                            )}
                            {s.status === 'uploading' && (
                                <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                                </div>
                            )}
                            {s.status === 'error' && (
                                <div className="absolute inset-0 bg-red-950/60 flex items-center justify-center">
                                    <AlertTriangle className="w-4 h-4 text-red-300" />
                                </div>
                            )}
                        </div>
                        <button
                            onClick={() => onRemove(s.id)}
                            className="absolute top-0.5 right-0.5 w-4 h-4 bg-black/70 hover:bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover/slot:opacity-100 transition-opacity"
                            title="Remove"
                        >
                            <X className="w-2.5 h-2.5 text-white" />
                        </button>
                    </div>
                ))}
                {!full && (
                    <button
                        onClick={() => inputRef.current?.click()}
                        className="w-14 h-14 lg:w-16 lg:h-16 rounded-xl border border-dashed border-white/[0.12] bg-white/[0.02] hover:bg-white/[0.06] hover:border-white/25 text-white/35 hover:text-white flex flex-col items-center justify-center gap-0.5 transition-all"
                        title={`Add ${label.toLowerCase()} (or drop files here)`}
                    >
                        <Plus className="w-4 h-4" />
                        <span className="text-[8px] uppercase tracking-wider">Add</span>
                    </button>
                )}
            </div>
            <input
                ref={inputRef} type="file" accept="image/*" multiple={max > 1} className="hidden" data-limg-input="images"
                onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }}
            />
        </div>
    );
}
