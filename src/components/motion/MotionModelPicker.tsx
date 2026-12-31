'use client';

/**
 * Motion-swap model picker — shared by the studio's Motion mode (the generate
 * dock) and the Motion Transfer page. The list is motionPickerGroups()
 * (src/lib/local-provider/motion-selection.ts): FlyPic Desktop (`local`)
 * models first when the user has any, then MOTION_MODELS grouped by provider.
 * Each cloud row shows the user's key readiness and a plan lock when their
 * plan lacks the model's feature.
 *
 * Local rows are selectable only while the user's desktop worker is online;
 * otherwise they are greyed with the "open FlyPic Desktop" hint. Their keys
 * are `local:<modelId>` (see src/lib/local-provider/motion-local.ts).
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Cloud, Crown, Film, Info, Monitor, Sparkles, X } from 'lucide-react';
import { ModelReadinessBadge } from '@/components/byok/ModelReadinessBadge';
import { usePlanFeatures } from '@/hooks/useFeature';
import { openFeatureUpgrade } from '@/components/plans/featureUpgradeBus';
import { minimumPlanFor, PLAN_LABELS } from '@/lib/plans/features';
import { describeVideoLimits } from '@/lib/video-input';
import { describeMotionInputs, type MotionModel } from '@/lib/motion-models';
import type { LocalMotionModel, LocalParamValues } from '@/lib/local-provider/motion-local';
import { LOCAL_BADGE } from '@/lib/local-provider/catalog';
import {
    motionPickerGroups,
    motionSelectionFacts,
    resolveMotionSelection,
    type MotionPickerEntry,
} from '@/lib/local-provider/motion-selection';

const KIND_LABEL: Record<MotionModel['kind'], string> = {
    'motion-control': 'Motion control',
    'reference-guided': 'Reference-guided',
};

/** Plan the user still needs for this model, or null when their plan has it. */
function usePlanLock() {
    const { loading, can } = usePlanFeatures();
    return useCallback(
        (m: MotionModel) => (!loading && m.planFeature && !can(m.planFeature) ? minimumPlanFor(m.planFeature) : null),
        [loading, can]
    );
}

interface PickerProps {
    value: string;
    onChange: (key: string) => void;
    disabled?: boolean;
    /** `compact` = small toolbar pill (studio dock); `full` = model header card (page). */
    variant?: 'compact' | 'full';
    className?: string;
    /** Local (FlyPic Desktop) motion models to list alongside MOTION_MODELS. */
    localModels?: readonly LocalMotionModel[];
    /** Current local params, so the header facts reflect the H3 settings. */
    localValues?: LocalParamValues;
}

export function MotionModelPicker({ value, onChange, disabled, variant = 'compact', className = '', localModels = [], localValues }: PickerProps) {
    const sel = resolveMotionSelection(value, localModels);
    const local = sel.local;
    const [open, setOpen] = useState(false);
    const [anchor, setAnchor] = useState<DOMRect | null>(null);
    const [mounted, setMounted] = useState(false);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const lockFor = usePlanLock();

    useEffect(() => setMounted(true), []);

    const measure = useCallback(() => {
        if (buttonRef.current) setAnchor(buttonRef.current.getBoundingClientRect());
    }, []);

    const close = useCallback(() => {
        setOpen(false);
        buttonRef.current?.focus();
    }, []);

    useLayoutEffect(() => {
        if (!open) return;
        measure();
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
        window.addEventListener('resize', measure);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('resize', measure);
            window.removeEventListener('keydown', onKey);
        };
    }, [open, measure, close]);

    // Focus the selected row when the menu opens (keyboard users land on it).
    useEffect(() => {
        if (!open) return;
        const id = requestAnimationFrame(() => {
            const el = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? listRef.current?.querySelector<HTMLElement>('[role="option"]');
            el?.focus();
        });
        return () => cancelAnimationFrame(id);
    }, [open]);

    const onListKey = (e: React.KeyboardEvent) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
        const opts = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
        if (!opts.length) return;
        e.preventDefault();
        const i = opts.indexOf(document.activeElement as HTMLElement);
        const next =
            e.key === 'Home' ? 0
            : e.key === 'End' ? opts.length - 1
            : e.key === 'ArrowDown' ? (i + 1) % opts.length
            : (i - 1 + opts.length) % opts.length;
        opts[next].focus();
    };

    const pick = (entry: MotionPickerEntry) => {
        if (entry.source === 'local') {
            if (!entry.model.ready) return;
        } else {
            const plan = lockFor(entry.model);
            if (plan) {
                openFeatureUpgrade({ feature: entry.model.planFeature!, upgradeTo: plan });
                return;
            }
        }
        onChange(entry.key);
        close();
    };

    const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
    const menuWidth = anchor ? Math.max(400, anchor.width) : 400;
    const menuStyle: React.CSSProperties | undefined =
        anchor && !narrow
            ? {
                position: 'fixed',
                left: Math.max(8, Math.min(anchor.left, window.innerWidth - menuWidth - 8)),
                width: menuWidth,
                // Open upward when the trigger sits in the bottom half (studio dock), else downward.
                ...(anchor.top > window.innerHeight / 2
                    ? { bottom: window.innerHeight - anchor.top + 8, maxHeight: anchor.top - 16 }
                    : { top: anchor.bottom + 8, maxHeight: window.innerHeight - anchor.bottom - 16 }),
            }
            : undefined;

    const facts = motionSelectionFacts(sel, localValues);

    return (
        <>
            {variant === 'full' ? (
                <button
                    ref={buttonRef}
                    type="button"
                    disabled={disabled}
                    onClick={() => setOpen((o) => !o)}
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    aria-label={`Motion model: ${sel.label}. Change model`}
                    data-testid="motion-model-picker"
                    data-model={sel.key}
                    className={`group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-white/[0.06] via-white/[0.025] to-white/[0.05] p-2.5 pr-3 text-left shadow-[0_12px_40px_-16px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-all duration-300 hover:border-white/[0.16] hover:from-white/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 disabled:opacity-50 sm:p-3 ${className}`}
                >
                    <span aria-hidden className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                    <ModelGlyph local={!!local} />
                    <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                            <span className="truncate text-[15px] font-semibold tracking-tight text-white">{sel.label}</span>
                            {local && <LocalBadge ready={local.ready} brief />}
                            {!local && <span className="hidden sm:inline-flex"><ModelReadinessBadge model={sel.cloud.readiness} short /></span>}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/45">
                                {local ? 'FlyPic Desktop' : sel.providerLabel}
                            </span>
                            {facts.map((f) => (
                                <span key={f} data-testid="motion-model-fact" className="rounded-md border border-white/[0.07] bg-black/30 px-1.5 py-px text-[10px] font-medium text-white/65">
                                    {f}
                                </span>
                            ))}
                        </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-white/75 transition-colors group-hover:border-violet-400/30 group-hover:text-white">
                        <span className="hidden sm:inline">Change</span>
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
                    </span>
                </button>
            ) : (
                <button
                    ref={buttonRef}
                    type="button"
                    disabled={disabled}
                    onClick={() => setOpen((o) => !o)}
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    aria-label={`Motion model: ${sel.label}. Change model`}
                    data-testid="motion-model-picker"
                    data-model={sel.key}
                    className={`flex flex-shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1.5 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 disabled:opacity-50 ${
                        local
                            ? 'border-sky-400/30 bg-gradient-to-r from-sky-500/[0.14] to-violet-500/[0.10] hover:border-sky-300/50'
                            : 'border-fuchsia-500/30 bg-gradient-to-r from-fuchsia-500/[0.12] to-violet-500/[0.08] hover:border-fuchsia-400/60'
                    } ${className}`}
                >
                    {local ? <Monitor className="h-3 w-3 shrink-0 text-sky-300" /> : <Film className="h-3 w-3 shrink-0 text-fuchsia-300" />}
                    <span className="text-[8px] font-bold uppercase tracking-[0.14em] text-white/45">Model</span>
                    <span className={`min-w-0 max-w-[150px] truncate text-[10px] font-semibold ${local ? 'text-sky-100' : 'text-fuchsia-200'}`}>{sel.label}</span>
                    {local ? <LocalBadge ready={local.ready} compact /> : <ModelReadinessBadge model={sel.cloud.readiness} compact short />}
                    <ChevronDown className={`h-3 w-3 shrink-0 text-white/50 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
                </button>
            )}

            {open && mounted && createPortal(
                <div className="fixed inset-0 z-[10000]" data-testid="motion-model-menu-layer">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] sm:bg-transparent sm:backdrop-blur-0" onClick={close} />
                    <div
                        role="listbox"
                        aria-label="Motion model"
                        data-testid="motion-model-menu"
                        ref={listRef}
                        onKeyDown={onListKey}
                        style={menuStyle}
                        className={`${menuStyle ? '' : 'fixed inset-x-2 bottom-2 max-h-[78vh] pb-[env(safe-area-inset-bottom)]'} flex flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[linear-gradient(180deg,rgba(20,16,32,0.97),rgba(9,8,15,0.98))] shadow-[0_24px_80px_-12px_rgba(0,0,0,0.85)] backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150`}
                    >
                        <div className="relative flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                            <span aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-violet-300/30 to-transparent" />
                            <span className="flex items-center gap-2">
                                <Sparkles className="h-3.5 w-3.5 text-violet-300" />
                                <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">Motion swap model</span>
                            </span>
                            <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1.5 text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60">
                                <X className="h-3.5 w-3.5" />
                            </button>
                        </div>
                        <div className="overflow-y-auto overscroll-contain p-2">
                            {motionPickerGroups(localModels).map((group) => (
                                <div key={group.id} className="mb-1.5 last:mb-0" data-testid={`motion-model-group-${group.id}`}>
                                    <div className="flex items-center gap-1.5 px-2 pb-1.5 pt-2">
                                        {group.id === 'local' ? <Monitor className="h-3 w-3 text-sky-300/80" /> : <Cloud className="h-3 w-3 text-white/35" />}
                                        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">{group.label}</span>
                                        <span className="text-[10px] text-white/30">· {group.note}</span>
                                    </div>
                                    {group.entries.map((entry) =>
                                        entry.source === 'local' ? (
                                            <LocalRow key={entry.key} m={entry.model} active={entry.key === sel.key} onPick={() => pick(entry)} />
                                        ) : (
                                            <CloudRow key={entry.key} m={entry.model} active={entry.key === sel.key} plan={lockFor(entry.model)} onPick={() => pick(entry)} />
                                        )
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
}

const rowBase =
    'group/row flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60';

function LocalRow({ m, active, onPick }: { m: LocalMotionModel; active: boolean; onPick: () => void }) {
    return (
        <button
            type="button"
            role="option"
            aria-selected={active}
            aria-disabled={!m.ready}
            data-testid={`motion-model-${m.key}`}
            data-ready={m.ready ? 'true' : 'false'}
            onClick={onPick}
            title={m.hint}
            className={`${rowBase} ${
                !m.ready
                    ? 'cursor-not-allowed opacity-60'
                    : active
                        ? 'bg-gradient-to-r from-sky-500/[0.16] to-violet-500/[0.10] ring-1 ring-sky-400/30'
                        : 'hover:bg-white/[0.05]'
            }`}
        >
            <RowGlyph active={active} local ready={m.ready} />
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[13px] font-semibold ${active ? 'text-white' : 'text-white/85'}`}>{m.label}</span>
                    <span className="rounded-md bg-fuchsia-500/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-fuchsia-200">Character swap</span>
                    <LocalBadge ready={m.ready} />
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-white/45">
                    {m.images.max === 1 ? '1 reference image' : `${m.images.min}–${m.images.max} reference images`} · driving video · prompt {m.prompt}
                </span>
                <span data-testid="motion-model-local-hint" className={`mt-1 flex items-start gap-1 text-[11px] leading-snug ${m.ready ? 'text-sky-200/75' : 'text-amber-200/85'}`}>
                    <Info className="mt-px h-3 w-3 shrink-0" />
                    {m.hint}
                </span>
            </span>
        </button>
    );
}

function CloudRow({ m, active, plan, onPick }: { m: MotionModel; active: boolean; plan: ReturnType<typeof minimumPlanFor> | null; onPick: () => void }) {
    return (
        <button
            type="button"
            role="option"
            aria-selected={active}
            data-testid={`motion-model-${m.key}`}
            onClick={onPick}
            className={`${rowBase} ${
                active ? 'bg-gradient-to-r from-fuchsia-500/[0.16] to-violet-500/[0.10] ring-1 ring-fuchsia-400/30' : 'hover:bg-white/[0.05]'
            }`}
        >
            <RowGlyph active={active} />
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[13px] font-semibold ${active ? 'text-white' : 'text-white/85'}`}>{m.label}</span>
                    <span className={`rounded-md px-1.5 py-px text-[9px] font-bold uppercase tracking-wide ${
                        m.kind === 'motion-control' ? 'bg-fuchsia-500/15 text-fuchsia-200' : 'bg-sky-500/15 text-sky-200'
                    }`}>
                        {KIND_LABEL[m.kind]}
                    </span>
                    {plan && (
                        <span data-testid="motion-model-plan-lock" className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-px text-[9px] font-bold text-amber-200">
                            <Crown className="h-2.5 w-2.5" /> {PLAN_LABELS[plan]}
                        </span>
                    )}
                    <ModelReadinessBadge model={m.readiness} short />
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-white/45">
                    {describeMotionInputs(m)} · video {describeVideoLimits(m.video)}
                </span>
            </span>
        </button>
    );
}

function RowGlyph({ active, local, ready = true }: { active: boolean; local?: boolean; ready?: boolean }) {
    return (
        <span
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                active
                    ? local ? 'border-sky-300/40 bg-sky-400/15 text-sky-200' : 'border-fuchsia-300/40 bg-fuchsia-400/15 text-fuchsia-200'
                    : 'border-white/[0.07] bg-white/[0.03] text-white/40 group-hover/row:text-white/70'
            } ${!ready ? 'opacity-70' : ''}`}
        >
            {active ? <Check className="h-3.5 w-3.5" /> : local ? <Monitor className="h-3.5 w-3.5" /> : <Film className="h-3.5 w-3.5" />}
        </span>
    );
}

/** The model "avatar" tile in the page header. */
function ModelGlyph({ local }: { local: boolean }) {
    return (
        <span
            aria-hidden
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border shadow-inner sm:h-12 sm:w-12 ${
                local
                    ? 'border-sky-300/25 bg-gradient-to-br from-sky-400/25 via-violet-500/15 to-transparent text-sky-100'
                    : 'border-fuchsia-300/25 bg-gradient-to-br from-fuchsia-500/25 via-violet-500/15 to-transparent text-fuchsia-100'
            }`}
        >
            {local ? <Monitor className="h-5 w-5" /> : <Film className="h-5 w-5" />}
            <span className={`absolute -inset-px rounded-xl opacity-60 blur-md ${local ? 'bg-sky-400/10' : 'bg-fuchsia-500/10'}`} />
        </span>
    );
}

/** "Runs on your machine (FlyPic Desktop)" — sky with a live dot when online, muted when the desktop is offline. */
export function LocalBadge({ ready, compact, short, brief }: { ready: boolean; compact?: boolean; short?: boolean; brief?: boolean }) {
    const full = ready ? LOCAL_BADGE : `${LOCAL_BADGE} · offline`;
    return (
        <span
            data-testid="motion-model-local-badge"
            data-status={ready ? 'local-ready' : 'local-offline'}
            title={ready ? `${LOCAL_BADGE} — free, no provider key needed` : `${LOCAL_BADGE}. Open FlyPic Desktop to enable it.`}
            className={
                compact
                    ? 'inline-flex items-center px-0.5'
                    : `inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                        ready ? 'border-sky-400/30 bg-sky-400/10 text-sky-100' : 'border-white/10 bg-white/5 text-white/55'
                    }`
            }
        >
            <span className="relative flex h-1.5 w-1.5">
                {ready && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/60" />}
                <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${ready ? 'bg-emerald-400' : 'bg-white/30'}`} />
            </span>
            {brief && (ready ? 'On your machine' : 'Desktop offline')}
            {!compact && !short && !brief && full}
            {!compact && short && !brief && (
                <>
                    <span className="sm:hidden">{ready ? 'On your machine' : 'Desktop offline'}</span>
                    <span className="hidden sm:inline">{full}</span>
                </>
            )}
        </span>
    );
}

/** What the selected model needs and returns (inputs, limits, output). */
export function MotionModelInputs({ modelKey, localModels = [], className = '' }: { modelKey: string; localModels?: readonly LocalMotionModel[]; className?: string }) {
    const sel = resolveMotionSelection(modelKey, localModels);
    if (sel.local) {
        const m = sel.local;
        return (
            <div data-testid="motion-model-inputs" data-model={sel.key} className={`text-[10px] leading-snug text-white/55 ${className}`}>
                <span className="font-semibold text-white/80">Needs:</span> driving video ({describeVideoLimits(sel.video)}) +{' '}
                {m.images.max === 1 ? '1 reference image' : `${m.images.min}–${m.images.max} reference images`}
                <span className="block text-white/40">Character replacement on your GPU via FlyPic Desktop — free, no provider key.</span>
            </div>
        );
    }
    const m = sel.cloud;
    return (
        <div data-testid="motion-model-inputs" data-model={m.key} className={`text-[10px] leading-snug text-white/55 ${className}`}>
            <span className="font-semibold text-white/80">Needs:</span> motion video ({describeVideoLimits(m.video)}) + {describeMotionInputs(m)}
            {m.resolutions.length > 0 && <> · {m.resolutions.join(' / ')}</>}
            <span className="block text-white/40">
                {m.output}
                {m.kind === 'reference-guided' && ' Motion follows your prompt — not guaranteed frame-exact.'}
            </span>
        </div>
    );
}
