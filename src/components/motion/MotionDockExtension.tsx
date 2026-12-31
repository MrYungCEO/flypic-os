'use client';

/**
 * The studio generate dock's Motion extension — the strip above the prompt
 * dock in Motion mode: character/reference slot → driving-video slot, the
 * output resolution (cloud models) and quick prompt chips. Works for cloud
 * MOTION_MODELS and local (FlyPic Desktop) picks; the labels follow the
 * selection ("Reference" / "Driving video" for local character replacement).
 */

import React from 'react';
import { ArrowRight, Check, Film, ImageIcon, Monitor, Plus } from 'lucide-react';
import type { MotionSelection } from '@/lib/local-provider/motion-selection';
import { motionSelectionFacts } from '@/lib/local-provider/motion-selection';
import type { LocalParamValues } from '@/lib/local-provider/motion-local';

interface SlotState {
    ready: boolean;
    error?: boolean;
}

interface Props {
    selection: MotionSelection;
    localValues?: LocalParamValues;
    image: SlotState & { preview: string | null };
    video: SlotState & { durationSec: number | null };
    active: 'image' | 'video' | null;
    onToggle: (slot: 'image' | 'video') => void;
    resolution?: { values: readonly string[]; value: string; onCycle: () => void } | null;
    chips?: readonly string[];
    onChip?: (chip: string) => void;
    /** Output-length control (VideoLengthControl, inline) for cloud models. */
    length?: React.ReactNode;
}

function Slot({
    kind,
    label,
    sub,
    state,
    active,
    preview,
    onClick,
    testId,
}: {
    kind: 'image' | 'video';
    label: string;
    sub: string;
    state: SlotState;
    active: boolean;
    preview?: string | null;
    onClick: () => void;
    testId: string;
}) {
    const tone = kind === 'image' ? 'violet' : 'pink';
    return (
        <button
            type="button"
            onClick={onClick}
            aria-expanded={active}
            aria-label={`${label}: ${sub}`}
            data-testid={testId}
            data-ready={state.ready ? 'true' : 'false'}
            className={`group/slot relative flex shrink-0 items-center gap-2 rounded-xl border py-1 pl-1 pr-2.5 text-left transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 lg:py-1.5 lg:pl-1.5 lg:pr-3 ${
                state.error
                    ? 'border-red-400/40 bg-red-500/[0.08]'
                    : state.ready
                        ? 'border-emerald-300/30 bg-emerald-400/[0.07] hover:border-emerald-300/50'
                        : active
                            ? tone === 'violet' ? 'border-violet-300/40 bg-violet-500/[0.14]' : 'border-pink-300/40 bg-pink-500/[0.14]'
                            : 'border-white/[0.07] bg-white/[0.03] hover:border-white/[0.16] hover:bg-white/[0.06]'
            }`}
        >
            <span
                className={`relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border lg:h-8 lg:w-8 ${
                    state.ready ? 'border-emerald-300/30' : tone === 'violet' ? 'border-violet-300/20 bg-violet-400/10 text-violet-200' : 'border-pink-300/20 bg-pink-400/10 text-pink-200'
                }`}
            >
                {kind === 'image' && preview ? (
                    <img src={preview} alt="" className="h-full w-full object-cover" />
                ) : kind === 'image' ? (
                    state.ready ? <ImageIcon className="h-3.5 w-3.5 text-emerald-200" /> : <ImageIcon className="h-3.5 w-3.5" />
                ) : (
                    <Film className={`h-3.5 w-3.5 ${state.ready ? 'text-emerald-200' : ''}`} />
                )}
                {!state.ready && (
                    <span className="absolute -bottom-px -right-px flex h-3 w-3 items-center justify-center rounded-tl-md bg-black/70">
                        <Plus className="h-2 w-2 text-white/80" />
                    </span>
                )}
            </span>
            <span className="flex min-w-0 flex-col leading-none">
                <span className={`flex items-center gap-1 whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.12em] ${state.ready ? 'text-emerald-200' : 'text-white/75'}`}>
                    {label}
                    {state.ready && (
                        <span className="flex h-3 w-3 items-center justify-center rounded-full bg-emerald-400 text-black shadow-[0_0_8px_rgba(52,211,153,0.6)]">
                            <Check className="h-2 w-2" strokeWidth={3.5} />
                        </span>
                    )}
                </span>
                <span className={`mt-1 text-[10px] ${state.error ? 'text-red-300' : 'text-white/40'}`}>{sub}</span>
            </span>
        </button>
    );
}

export function MotionDockExtension({ selection, localValues, image, video, active, onToggle, resolution, chips = [], onChip, length }: Props) {
    const local = selection.local;
    const both = image.ready && video.ready && !video.error;
    const facts = motionSelectionFacts(selection, localValues);
    return (
        <div className="flex min-w-0 items-center gap-1.5 lg:gap-2" data-testid="motion-dock-extension" data-model={selection.key} data-local={local ? 'true' : 'false'}>
            {/* What runs: local badge or facts (desktop) */}
            <span className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5 xl:flex">
                {local ? <Monitor className="h-3.5 w-3.5 text-sky-300" /> : <Film className="h-3.5 w-3.5 text-fuchsia-300" />}
                <span className="max-w-[140px] truncate text-[11px] font-semibold text-white/85">{selection.label}</span>
                {facts.slice(0, 2).map((f) => (
                    <span key={f} className="rounded-md bg-white/[0.05] px-1.5 py-px text-[9px] text-white/55">{f}</span>
                ))}
            </span>
            {local && (
                <span
                    data-testid="motion-dock-local"
                    className={`flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold ${
                        local.ready ? 'border-sky-400/25 bg-sky-400/10 text-sky-100' : 'border-amber-300/25 bg-amber-400/10 text-amber-100'
                    }`}
                    title={local.hint}
                >
                    <span className={`h-1.5 w-1.5 rounded-full ${local.ready ? 'bg-emerald-400' : 'bg-amber-300'}`} />
                    {local.ready ? 'On your GPU' : 'Open FlyPic Desktop'}
                </span>
            )}
            {resolution && resolution.values.length > 1 && (
                <button
                    type="button"
                    data-testid="motion-resolution-toggle"
                    onClick={resolution.onCycle}
                    title="Output resolution (click to change)"
                    className="shrink-0 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2 py-1.5 text-[10px] font-bold tabular-nums text-white/70 transition-colors hover:border-white/[0.16] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60"
                >
                    {resolution.value}
                </button>
            )}
            {length && <div className="shrink-0" data-testid="motion-dock-length">{length}</div>}
            <span className="mx-0.5 h-5 w-px shrink-0 bg-white/10" />

            <Slot
                kind="image"
                testId="motion-dock-image"
                label={local ? 'Reference' : 'Character'}
                sub={image.ready ? 'Added' : 'Add image'}
                state={image}
                active={active === 'image'}
                preview={image.preview}
                onClick={() => onToggle('image')}
            />
            <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${both ? 'bg-violet-500/25 text-violet-200' : 'text-white/25'}`}>
                <ArrowRight className="h-3 w-3" />
            </span>
            <Slot
                kind="video"
                testId="motion-dock-video"
                label={local ? 'Driving video' : 'Motion'}
                sub={video.error ? 'Check limits' : video.ready ? (video.durationSec ? `${video.durationSec}s` : 'Added') : 'Add video'}
                state={video}
                active={active === 'video'}
                onClick={() => onToggle('video')}
            />

            {chips.length > 0 && (
                <>
                    <span className="mx-0.5 h-5 w-px shrink-0 bg-white/10" />
                    {chips.map((c) => (
                        <button
                            key={c}
                            type="button"
                            onClick={() => onChip?.(c)}
                            className="shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-white/50 transition-all duration-200 hover:bg-white/[0.07] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60"
                        >
                            {c}
                        </button>
                    ))}
                </>
            )}
        </div>
    );
}
