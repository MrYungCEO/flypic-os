'use client';

/**
 * Clip-length control shared by every video surface (standard video dock,
 * Motion Transfer page, studio Motion dock). Renders the model's REAL length
 * contract (video-duration.ts) — the same resolver the generate routes run —
 * so what's offered is what's enforced:
 *
 *   set / range → length chips (combined reference + output cap applied)
 *   source      → "Length · follows source (Ns)" (no editable length)
 *   none        → "Fixed length"
 *
 * plus an inline notice whenever the requested length will be adjusted or
 * can't be made at all (e.g. the reference already uses Wan 3.0's 30s budget).
 */

import React from 'react';
import { AlertTriangle, Clock, Film, Info } from 'lucide-react';
import {
    describeDuration,
    durationChoices,
    resolveVideoDuration,
    type DurationContext,
    type DurationSpec,
} from '@/lib/video-duration';

interface Props {
    spec: DurationSpec | null;
    ctx: DurationContext;
    /** The user's pick (null = default / match the source). */
    value: number | null;
    onChange: (seconds: number | null) => void;
    /** Offer a "Match source" chip (reference-guided motion models). */
    matchSource?: boolean;
    disabled?: boolean;
    variant?: 'card' | 'inline';
    className?: string;
}

const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));

export function VideoLengthNotice({ text, tone = 'warn', className = '' }: { text: string; tone?: 'warn' | 'error' | 'info'; className?: string }) {
    const Icon = tone === 'info' ? Info : AlertTriangle;
    const cls = tone === 'error'
        ? 'border-red-400/25 bg-red-500/[0.09] text-red-100'
        : tone === 'warn'
            ? 'border-amber-300/25 bg-amber-400/[0.08] text-amber-100'
            : 'border-white/[0.08] bg-white/[0.03] text-white/60';
    return (
        <p role={tone === 'info' ? undefined : 'status'} data-testid="video-length-notice" data-tone={tone} className={`flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${cls} ${className}`}>
            <Icon className={`mt-px h-3.5 w-3.5 shrink-0 ${tone === 'error' ? 'text-red-300' : tone === 'warn' ? 'text-amber-300' : 'text-white/40'}`} />
            <span className="min-w-0">{text}</span>
        </p>
    );
}

export function VideoLengthControl({ spec, ctx, value, onChange, matchSource, disabled, variant = 'card', className = '' }: Props) {
    if (!spec) return null;
    const res = resolveVideoDuration(spec, value, ctx);
    const inline = variant === 'inline';

    if (spec.kind === 'source' || spec.kind === 'none') {
        const text = spec.kind === 'source'
            ? res.seconds != null ? `Follows source · ${fmt(res.seconds)}s` : 'Follows source video'
            : res.seconds != null ? `Fixed ${fmt(res.seconds)}s` : 'Fixed length';
        return (
            <div className={className} data-testid="video-length" data-kind={spec.kind}>
                <span
                    data-testid="video-length-follow"
                    title={spec.kind === 'source' ? 'This model has no length setting — the output is as long as the source video.' : 'This model makes fixed-length clips.'}
                    className={`inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-black/25 text-white/70 ${inline ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'}`}
                >
                    <Film className="h-3 w-3 text-fuchsia-300/80" />
                    <span className="font-semibold">Length</span>
                    <span className="text-white/55">{text}</span>
                    {spec.kind === 'source' && spec.max != null && <span className="text-white/35">· max {spec.max}s</span>}
                </span>
            </div>
        );
    }

    const choices = durationChoices(spec, ctx);
    const selected = res.seconds;
    const range = describeDuration(spec, ctx);
    const matchActive = matchSource && value == null;
    const chip = (active: boolean) =>
        `rounded-lg font-semibold tabular-nums transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 disabled:opacity-50 ${
            inline ? 'px-2.5 py-1 text-[11px]' : 'px-2.5 py-1.5 text-[11px]'
        } ${active ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow' : 'text-white/55 hover:bg-white/[0.06] hover:text-white'}`;

    return (
        <div className={`flex min-w-0 flex-col gap-1.5 ${className}`} data-testid="video-length" data-kind={spec.kind} data-seconds={selected ?? ''}>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {!inline && (
                    <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
                        <Clock className="h-3 w-3" /> Length
                        {range && <span className="normal-case tracking-normal text-white/30" data-testid="video-length-range">· {range}</span>}
                    </span>
                )}
                <div role="radiogroup" aria-label="Clip length" className={`flex flex-wrap gap-1 ${inline ? '' : 'rounded-xl border border-white/[0.07] bg-black/30 p-1'}`}>
                    {matchSource && (
                        <button type="button" role="radio" aria-checked={!!matchActive} disabled={disabled || res.impossible} data-testid="video-length-match" onClick={() => onChange(null)} className={chip(!!matchActive)}>
                            Match source{matchActive && selected != null && ctx.sourceSec ? ` · ${selected}s` : ''}
                        </button>
                    )}
                    {choices.map((d) => {
                        const active = !matchActive && selected === d;
                        return (
                            <button key={d} type="button" role="radio" aria-checked={active} disabled={disabled} data-testid={`video-length-${d}`} onClick={() => onChange(d)} className={chip(active)}>
                                {d}s
                            </button>
                        );
                    })}
                </div>
            </div>
            {inline
                ? (res.impossible || res.adjusted) && res.message && (
                    <span data-testid="video-length-notice" data-tone={res.impossible ? 'error' : 'warn'} title={res.message} className={`max-w-[260px] truncate rounded-md border px-1.5 py-0.5 text-[10px] ${res.impossible ? 'border-red-400/30 bg-red-500/10 text-red-200' : 'border-amber-300/30 bg-amber-400/10 text-amber-100'}`}>
                        {res.message}
                    </span>
                )
                : <>
                    {res.impossible && res.message && <VideoLengthNotice tone="error" text={res.message} />}
                    {!res.impossible && res.adjusted && res.message && <VideoLengthNotice text={res.message} />}
                </>}
        </div>
    );
}
