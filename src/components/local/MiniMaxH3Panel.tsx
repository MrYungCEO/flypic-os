'use client';

/**
 * MiniMax H3 (Local) controls, rendered in the studio dock above the video
 * quick bar when the local model is selected. Start/End frames, duration and
 * aspect stay on the shared quick bar; this panel adds the mode switch, the
 * Draft / Balanced / Full presets (→ "Custom" once edited), the Quality
 * settings panel (MiniMaxH3QualityPanel) and the reference/audio/keyframe slots.
 */

import React, { useRef, useState } from 'react';
import {
    Cpu, Image as ImageIcon, Film, Music, Plus, X, Loader2, AlertTriangle, SlidersHorizontal, Volume2, VolumeX,
    Library, Camera, Mic, Type, Layers, Flag, ChevronDown,
} from 'lucide-react';
import type { Theme } from '@/lib/themes';
import { ImageHistorySelector } from '../ImageHistorySelector';
import {
    computeRefTags,
    framesToSeconds,
    MINIMAX_H3_LIMITS,
    MINIMAX_H3_MODES,
    MINIMAX_H3_PRESETS,
    MINIMAX_H3_QUALITIES,
    resolveDimensions,
    type MiniMaxH3Mode,
} from '@/lib/local-models/minimax-h3/spec';
import { toH3Aspect, type AssetSlot, type MiniMaxH3Controls, type SlotGroup } from './useMiniMaxH3';
import { h3CostEstimate, MiniMaxH3QualityPanel } from './MiniMaxH3QualityPanel';

const MODE_ICONS: Record<MiniMaxH3Mode, React.ComponentType<{ className?: string }>> = {
    t2v: Type,
    i2v: ImageIcon,
    fl2v: Flag,
    ref2v: Layers,
    lipsync: Mic,
    camera: Camera,
};

interface Props {
    h3: MiniMaxH3Controls;
    theme: Theme;
    aspectRatio: string;
    durationSec: string;
    hasStartFrame: boolean;
    hasEndFrame: boolean;
    disabled?: boolean;
    onInsertTag: (tag: string) => void;
}

const pill = (active: boolean, theme: Theme) =>
    `px-2 lg:px-3 py-1 lg:py-1.5 rounded-lg lg:rounded-xl text-[11px] lg:text-xs font-medium transition-all duration-200 whitespace-nowrap flex items-center gap-1.5 ${
        active ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg` : 'text-white/50 hover:text-white hover:bg-white/[0.08]'
    }`;

export function MiniMaxH3Panel({ h3, theme, aspectRatio, durationSec, hasStartFrame, hasEndFrame, disabled, onInsertTag }: Props) {
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [showLibrary, setShowLibrary] = useState(false);
    const cost = h3CostEstimate(h3, aspectRatio, durationSec);
    const { width, height, frames } = cost;
    const seconds = framesToSeconds(frames);
    const hasWarning = cost.warnings.some(w => w.level === 'warn');

    const tags = computeRefTags(
        h3.refImages.length,
        h3.mode === 'ref2v' ? h3.refVideos : h3.mode === 'camera' && h3.cameraVideo ? [{ useSoundtrack: false }] : [],
        h3.mode === 'ref2v' ? h3.refAudios.length : h3.mode === 'lipsync' && h3.lipsyncAudioMode === 'reference' && h3.lipsyncAudio ? 1 : 0,
    );

    const hint = (() => {
        switch (h3.mode) {
            case 'i2v': return hasStartFrame ? 'Animating your Start frame' : 'Add a Start frame below';
            case 'fl2v': return hasStartFrame || hasEndFrame || h3.keyframes.length ? 'Pin Start / End below, add keyframes here' : 'Add a Start and/or End frame below';
            case 'lipsync': return hasStartFrame ? 'Start frame = portrait' : 'Optional: a Start frame becomes the portrait';
            default: return null;
        }
    })();

    const showTray = h3.mode === 'ref2v' || h3.mode === 'lipsync' || h3.mode === 'camera' || h3.mode === 'fl2v';

    return (
        <div className={`flex flex-col items-center gap-1.5 lg:gap-2 px-1 lg:px-0 ${disabled ? 'opacity-60 pointer-events-none' : ''}`}>
            {/* ─── Mode / quality bar ─── */}
            <div className="relative inline-flex items-center gap-1 lg:gap-1.5 p-1 lg:p-1.5 rounded-xl lg:rounded-2xl backdrop-blur-2xl bg-white/[0.04] border border-white/[0.06] shadow-xl overflow-x-auto scrollbar-none max-w-full">
                <span
                    className="flex-shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[9px] lg:text-[10px] font-bold uppercase tracking-wider"
                    title="Runs on this machine's GPU via ComfyUI — no credits used"
                >
                    <Cpu className="w-3 h-3" /> Local
                </span>
                <div className="w-px h-4 lg:h-5 bg-white/10 mx-0.5" />
                {MINIMAX_H3_MODES.map((m) => {
                    const Icon = MODE_ICONS[m.id];
                    return (
                        <button key={m.id} data-h3-mode={m.id} onClick={() => h3.setMode(m.id)} className={pill(h3.mode === m.id, theme)} title={m.description}>
                            <Icon className="w-3 h-3 lg:w-3.5 lg:h-3.5" />
                            <span>{m.short}</span>
                        </button>
                    );
                })}
                <div className="w-px h-4 lg:h-5 bg-white/10 mx-0.5" />
                {MINIMAX_H3_QUALITIES.map((q) => {
                    const dims = resolveDimensions(toH3Aspect(aspectRatio), q.id);
                    const p = MINIMAX_H3_PRESETS[q.id];
                    return (
                        <button
                            key={q.id} data-h3-quality={q.id} onClick={() => h3.applyPreset(q.id)}
                            className={pill(h3.quality === q.id && !h3.isCustom, theme)}
                            title={`${q.label}: ${dims.width}×${dims.height} · ${p.steps} passes · ${q.hint}`}
                        >
                            {q.label}
                        </button>
                    );
                })}
                {/* Edited presets show up as "Custom" on the settings button itself. */}
                <button
                    data-h3-settings-toggle data-h3-quality={h3.isCustom ? 'custom' : undefined}
                    onClick={() => setShowAdvanced(v => !v)}
                    className={pill(showAdvanced || h3.isCustom, theme) + ' relative'}
                    title={`${h3.isCustom ? `Custom settings, based on ${MINIMAX_H3_QUALITIES.find(q => q.id === h3.quality)?.label}` : 'Quality settings'} — ${h3.settings.steps} passes · ${cost.speedLabel}${hasWarning ? ' · check the warnings' : ''}`}
                >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className={h3.isCustom ? '' : 'hidden sm:inline'}>{h3.isCustom ? 'Custom' : 'Quality'}</span>
                    <ChevronDown className={`w-3 h-3 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                    {hasWarning && <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-400" />}
                </button>
                <div className="w-px h-4 lg:h-5 bg-white/10 mx-0.5" />
                <button
                    onClick={() => h3.setGenerateAudio(!h3.generateAudio)}
                    className={pill(false, theme) + (h3.generateAudio ? ' !text-emerald-300' : '')}
                    title={h3.generateAudio ? 'Soundtrack on' : 'Soundtrack off (silent mp4)'}
                >
                    {h3.generateAudio ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">Audio</span>
                </button>
                <span className="flex-shrink-0 px-2 text-[9px] lg:text-[10px] font-medium text-white/35 tabular-nums whitespace-nowrap">
                    {width}×{height} · {frames}f · {seconds.toFixed(1)}s
                </span>
            </div>

            {hint && (
                <p className="text-[10px] lg:text-[11px] text-white/40 tracking-wide">{hint}</p>
            )}

            {/* ─── Quality settings ─── */}
            {showAdvanced && (
                <MiniMaxH3QualityPanel
                    h3={h3} theme={theme} aspectRatio={aspectRatio} durationSec={durationSec}
                    onClose={() => setShowAdvanced(false)}
                />
            )}

            {/* ─── Input tray ─── */}
            {showTray && (
                <div className="max-w-full p-2 lg:p-2.5 rounded-2xl backdrop-blur-2xl bg-white/[0.03] border border-white/[0.06] shadow-xl inline-flex flex-wrap items-start justify-center gap-3">
                    {h3.mode === 'lipsync' && (
                        <SlotGroupView
                            label="Audio" required count={h3.lipsyncAudio ? 1 : 0} max={1} accept="audio/*" icon={Music}
                            group="lipsyncAudio" onFiles={(f) => h3.addFiles('lipsyncAudio', f)}
                            extra={
                                <div className="flex gap-1">
                                    {(['anchor', 'reference'] as const).map(v => (
                                        <button
                                            key={v}
                                            onClick={() => h3.setLipsyncAudioMode(v)}
                                            className={pill(h3.lipsyncAudioMode === v, theme) + ' !py-0.5 !text-[10px]'}
                                            title={v === 'anchor' ? 'Your audio becomes the soundtrack; mouth + motion follow it' : 'Audio is a voice/style reference; the model sings its own take'}
                                        >
                                            {v === 'anchor' ? 'Sync to track' : 'Voice reference'}
                                        </button>
                                    ))}
                                </div>
                            }
                        >
                            {h3.lipsyncAudio && (
                                <SlotTile
                                    slot={h3.lipsyncAudio}
                                    tag={h3.lipsyncAudioMode === 'reference' ? tags.audios[0] : undefined}
                                    onInsertTag={onInsertTag}
                                    onRemove={() => h3.removeSlot('lipsyncAudio', h3.lipsyncAudio!.id)}
                                />
                            )}
                        </SlotGroupView>
                    )}

                    {h3.mode === 'camera' && (
                        <SlotGroupView
                            label="Camera video" required count={h3.cameraVideo ? 1 : 0} max={1} accept="video/*" icon={Film}
                            group="cameraVideo" onFiles={(f) => h3.addFiles('cameraVideo', f)}
                        >
                            {h3.cameraVideo && (
                                <SlotTile
                                    slot={h3.cameraVideo}
                                    tag={tags.videos[0]?.video}
                                    onInsertTag={onInsertTag}
                                    onRemove={() => h3.removeSlot('cameraVideo', h3.cameraVideo!.id)}
                                />
                            )}
                        </SlotGroupView>
                    )}

                    {(h3.mode === 'ref2v' || h3.mode === 'lipsync' || h3.mode === 'camera') && (
                        <SlotGroupView
                            label={h3.mode === 'ref2v' ? 'Images' : 'Characters'}
                            count={h3.refImages.length} max={MINIMAX_H3_LIMITS.maxRefImages} accept="image/*" multiple icon={ImageIcon}
                            group="refImages" onFiles={(f) => h3.addFiles('refImages', f)}
                            extra={
                                <button
                                    onClick={() => setShowLibrary(true)}
                                    disabled={h3.refImages.length >= MINIMAX_H3_LIMITS.maxRefImages}
                                    className="flex items-center gap-1 text-[10px] text-white/45 hover:text-white disabled:opacity-30"
                                >
                                    <Library className="w-3 h-3" /> Library
                                </button>
                            }
                        >
                            {h3.refImages.map((s, i) => (
                                <SlotTile key={s.id} slot={s} tag={tags.images[i]} onInsertTag={onInsertTag} onRemove={() => h3.removeSlot('refImages', s.id)} />
                            ))}
                        </SlotGroupView>
                    )}

                    {h3.mode === 'ref2v' && (
                        <>
                            <SlotGroupView
                                label="Videos" count={h3.refVideos.length} max={MINIMAX_H3_LIMITS.maxRefVideos} accept="video/*" multiple icon={Film}
                                group="refVideos" onFiles={(f) => h3.addFiles('refVideos', f)}
                            >
                                {h3.refVideos.map((s, i) => (
                                    <SlotTile
                                        key={s.id} slot={s} tag={tags.videos[i]?.video} secondaryTag={tags.videos[i]?.audio}
                                        onInsertTag={onInsertTag} onRemove={() => h3.removeSlot('refVideos', s.id)}
                                        footer={
                                            <button
                                                onClick={() => h3.toggleSoundtrack(s.id)}
                                                disabled={s.asset?.hasAudio === false}
                                                className={`flex items-center gap-0.5 text-[9px] ${s.useSoundtrack ? 'text-emerald-300' : 'text-white/35'} disabled:opacity-30`}
                                                title={s.asset?.hasAudio === false ? 'This clip has no audio track' : 'Use the clip’s soundtrack as its <Audio> reference'}
                                            >
                                                {s.useSoundtrack ? <Volume2 className="w-2.5 h-2.5" /> : <VolumeX className="w-2.5 h-2.5" />}
                                                {s.asset?.hasAudio === false ? 'silent' : 'sound'}
                                            </button>
                                        }
                                    />
                                ))}
                            </SlotGroupView>
                            <SlotGroupView
                                label="Audio" count={h3.refAudios.length} max={MINIMAX_H3_LIMITS.maxRefAudios} accept="audio/*" multiple icon={Music}
                                group="refAudios" onFiles={(f) => h3.addFiles('refAudios', f)}
                            >
                                {h3.refAudios.map((s, i) => (
                                    <SlotTile key={s.id} slot={s} tag={tags.audios[i]} onInsertTag={onInsertTag} onRemove={() => h3.removeSlot('refAudios', s.id)} />
                                ))}
                            </SlotGroupView>
                        </>
                    )}

                    {h3.mode === 'fl2v' && (
                        <KeyframeGroup h3={h3} frames={frames} seconds={seconds} />
                    )}
                </div>
            )}

            {(h3.mode === 'ref2v' || h3.mode === 'camera' || (h3.mode === 'lipsync' && h3.lipsyncAudioMode === 'reference')) && (tags.images.length > 0 || tags.videos.length > 0 || tags.audios.length > 0) && (
                <p className="text-[10px] text-white/35">Tap a tag to drop it into your prompt — the model reads references as &lt;Picture n&gt;, &lt;Video n&gt;, &lt;Audio n&gt;.</p>
            )}

            <ImageHistorySelector
                isOpen={showLibrary}
                onClose={() => setShowLibrary(false)}
                onSelect={(urls) => { h3.addRefImageUrls(urls); setShowLibrary(false); }}
                multiSelect
                maxSelections={Math.max(1, MINIMAX_H3_LIMITS.maxRefImages - h3.refImages.length)}
                title="Reference images"
            />
        </div>
    );
}

function SlotGroupView({
    label, group, count, max, accept, multiple, required, icon: Icon, onFiles, extra, children,
}: {
    label: string;
    group: SlotGroup;
    count: number;
    max: number;
    accept: string;
    multiple?: boolean;
    required?: boolean;
    icon: React.ComponentType<{ className?: string }>;
    onFiles: (files: FileList) => void;
    extra?: React.ReactNode;
    children?: React.ReactNode;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragOver, setDragOver] = useState(false);
    const full = count >= max;
    return (
        <div
            className={`flex flex-col gap-1.5 p-1.5 rounded-xl transition-colors ${dragOver ? 'bg-purple-500/10 ring-1 ring-purple-500/40' : ''}`}
            onDragOver={(e) => { if (!full) { e.preventDefault(); setDragOver(true); } }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!full && e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}
        >
            <div className="flex items-center justify-between gap-3 px-0.5">
                <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                    <Icon className="w-3 h-3" />
                    {label}
                    <span className="text-white/25 tabular-nums">{count}/{max}</span>
                    {required && count === 0 && <span className="text-amber-400/80 normal-case tracking-normal font-medium">required</span>}
                </span>
                {extra}
            </div>
            <div className="flex flex-wrap gap-1.5">
                {children}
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
                ref={inputRef} type="file" accept={accept} multiple={multiple} className="hidden" data-h3-input={group}
                onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }}
            />
        </div>
    );
}

function SlotTile({
    slot, tag, secondaryTag, onInsertTag, onRemove, footer,
}: {
    slot: AssetSlot;
    tag?: string;
    secondaryTag?: string;
    onInsertTag: (tag: string) => void;
    onRemove: () => void;
    footer?: React.ReactNode;
}) {
    return (
        <div className="relative group/slot flex flex-col items-center gap-0.5">
            <div
                className={`relative w-14 h-14 lg:w-16 lg:h-16 rounded-xl overflow-hidden border ${
                    slot.status === 'error' ? 'border-red-500/50' : slot.status === 'ready' ? 'border-white/15' : 'border-white/10'
                } bg-white/[0.04] flex items-center justify-center`}
                title={slot.error || slot.name}
            >
                {slot.kind === 'image' && slot.previewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={slot.previewUrl} alt={slot.name} className="w-full h-full object-cover" />
                )}
                {slot.kind === 'video' && slot.previewUrl && (
                    <video src={slot.previewUrl} muted playsInline loop autoPlay className="w-full h-full object-cover" />
                )}
                {slot.kind === 'audio' && (
                    <div className="flex flex-col items-center gap-0.5 px-1">
                        <Music className="w-4 h-4 text-emerald-300/80" />
                        <span className="text-[8px] text-white/50 truncate max-w-[56px]">{slot.name}</span>
                        {slot.asset?.duration != null && <span className="text-[8px] text-white/30 tabular-nums">{slot.asset.duration.toFixed(1)}s</span>}
                    </div>
                )}
                {slot.status === 'uploading' && (
                    <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                        <Loader2 className="w-4 h-4 text-white animate-spin" />
                    </div>
                )}
                {slot.status === 'error' && (
                    <div className="absolute inset-0 bg-red-950/60 flex items-center justify-center">
                        <AlertTriangle className="w-4 h-4 text-red-300" />
                    </div>
                )}
                <button
                    onClick={onRemove}
                    className="absolute top-0.5 right-0.5 w-4 h-4 bg-black/70 hover:bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover/slot:opacity-100 transition-opacity"
                    title="Remove"
                >
                    <X className="w-2.5 h-2.5 text-white" />
                </button>
            </div>
            <div className="flex items-center gap-0.5">
                {tag && (
                    <button onClick={() => onInsertTag(tag)} className="px-1 rounded text-[8px] font-mono text-purple-300/90 bg-purple-500/10 hover:bg-purple-500/25 border border-purple-500/20" title="Insert into prompt">
                        {tag.replace(/[<>]/g, '')}
                    </button>
                )}
                {secondaryTag && (
                    <button onClick={() => onInsertTag(secondaryTag)} className="px-1 rounded text-[8px] font-mono text-emerald-300/90 bg-emerald-500/10 hover:bg-emerald-500/25 border border-emerald-500/20" title="Insert into prompt">
                        {secondaryTag.replace(/[<>]/g, '')}
                    </button>
                )}
            </div>
            {footer}
        </div>
    );
}

function KeyframeGroup({ h3, frames, seconds }: { h3: MiniMaxH3Controls; frames: number; seconds: number }) {
    const inputs = useRef<Record<string, HTMLInputElement | null>>({});
    const maxSec = Math.max(0, (frames - 1) / MINIMAX_H3_LIMITS.fps);
    return (
        <div className="flex flex-col gap-1.5 p-1.5">
            <div className="flex items-center justify-between gap-3 px-0.5">
                <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                    <Flag className="w-3 h-3" /> Keyframes
                    <span className="text-white/25 tabular-nums">{h3.keyframes.length}/{MINIMAX_H3_LIMITS.maxKeyframes}</span>
                </span>
                <span className="text-[9px] text-white/30">pin images at any moment of the {seconds.toFixed(1)}s clip</span>
            </div>
            <div className="flex flex-wrap gap-2">
                {h3.keyframes.map((k) => {
                    const sec = Math.min(k.seconds, maxSec);
                    return (
                        <div key={k.id} className="flex flex-col items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                            {k.image ? (
                                <SlotTile slot={k.image} onInsertTag={() => {}} onRemove={() => h3.removeKeyframe(k.id)} />
                            ) : (
                                <button
                                    onClick={() => inputs.current[k.id]?.click()}
                                    className="w-14 h-14 lg:w-16 lg:h-16 rounded-xl border border-dashed border-white/[0.12] text-white/35 hover:text-white hover:bg-white/[0.06] flex flex-col items-center justify-center"
                                >
                                    <ImageIcon className="w-4 h-4" />
                                    <span className="text-[8px] uppercase">Image</span>
                                </button>
                            )}
                            <input
                                ref={(el) => { inputs.current[k.id] = el; }}
                                type="file" accept="image/*" className="hidden" data-h3-input="keyframe"
                                onChange={(e) => { const f = e.target.files?.[0]; if (f) h3.setKeyframeImage(k.id, f); e.target.value = ''; }}
                            />
                            <input
                                type="range" min={0} max={maxSec} step={1 / MINIMAX_H3_LIMITS.fps} value={sec}
                                onChange={(e) => h3.setKeyframeTime(k.id, parseFloat(e.target.value))}
                                className="w-16 accent-purple-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                            />
                            <span className="text-[8px] text-white/45 tabular-nums">{sec.toFixed(2)}s · f{Math.round(sec * MINIMAX_H3_LIMITS.fps)}</span>
                            {!k.image && (
                                <button onClick={() => h3.removeKeyframe(k.id)} className="text-[8px] text-white/30 hover:text-red-300">remove</button>
                            )}
                        </div>
                    );
                })}
                {h3.keyframes.length < MINIMAX_H3_LIMITS.maxKeyframes && (
                    <button
                        onClick={() => h3.addKeyframe(Math.round(maxSec * 50) / 100)}
                        className="w-14 h-14 lg:w-16 lg:h-16 rounded-xl border border-dashed border-white/[0.12] bg-white/[0.02] hover:bg-white/[0.06] text-white/35 hover:text-white flex flex-col items-center justify-center gap-0.5"
                        title="Add a keyframe" data-h3-add-keyframe
                    >
                        <Plus className="w-4 h-4" />
                        <span className="text-[8px] uppercase tracking-wider">Key</span>
                    </button>
                )}
            </div>
        </div>
    );
}
