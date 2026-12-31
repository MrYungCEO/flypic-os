'use client';

/**
 * Assisted first-run setup: find ComfyUI → show what FlyPic will add → one
 * button → live progress → done. Also used from Settings (Repair).
 *
 * Copy is written for people who have never heard of a "checkpoint": features
 * are named by what they do, sizes are in GB, and every failure says what to do
 * next. The technical file list is one click away under "Show details".
 */

import React, { useMemo, useState } from 'react';
import {
    AlertTriangle, ArrowRight, Check, CheckCircle2, ChevronDown, Cpu, Download, ExternalLink, FileText,
    FolderOpen, HardDrive, KeyRound, Loader2, RefreshCw, RotateCw, Sparkles, Square, Wrench, XCircle,
} from 'lucide-react';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import type { PlanFeature, PlanItem } from '@/lib/local-models/installer';
import type { FeatureId, GpuTier } from '@/lib/local-models/requirements';
import type { SetupJobItem } from '@/lib/local-models/setup-service';
import { LocalGpuPill } from '../LocalGpuPill';
import { useLocalGpuStatus } from '../useLocalGpuStatus';
import {
    formatBytes, formatEta, formatSpeed, openExternal, useDesktopBridge, useLocalSetup, type LocalSetupControls,
} from './useLocalSetup';

export const COMFYUI_DOWNLOAD_URL = 'https://www.comfy.org/download';
const HF_TOKEN_URL = 'https://huggingface.co/settings/tokens';

const TIER_COPY: Record<GpuTier, { label: string; blurb: string }> = {
    low: { label: 'Everyday graphics card', blurb: 'We picked the lighter tools that run well on it.' },
    mid: { label: 'Strong graphics card', blurb: 'Great for images. Video needs an even bigger card.' },
    high: { label: 'Powerful graphics card', blurb: 'It can run everything, including video.' },
};

const card = 'relative rounded-3xl border border-white/[0.08] shadow-[0_0_60px_-15px_rgba(139,92,246,0.18)]';
const cardBg = { background: 'linear-gradient(165deg, rgba(15,12,25,0.97), rgba(8,6,14,0.98))' };
const primaryBtn = 'inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-semibold text-white bg-gradient-to-r from-violet-500 to-fuchsia-500 shadow-[0_8px_30px_-8px_rgba(139,92,246,0.7)] hover:brightness-110 active:scale-[0.99] transition disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300';
const ghostBtn = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white/80 bg-white/[0.05] border border-white/[0.08] hover:bg-white/[0.09] hover:text-white transition disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300';

function Shell({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
    if (compact) return <div data-setup-wizard="settings" className="text-white">{children}</div>;
    return (
        <div data-setup-wizard="first-run" className="relative min-h-screen w-full overflow-x-hidden bg-[#08080c] text-white">
            <div className="pointer-events-none absolute top-[-20%] left-[-10%] h-[50%] w-[50%] rounded-full bg-violet-600/10 blur-[150px]" />
            <div className="pointer-events-none absolute bottom-[-15%] right-[-10%] h-[40%] w-[40%] rounded-full bg-fuchsia-600/[0.08] blur-[120px]" />
            <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-3xl flex-col px-4 py-8 sm:px-6 sm:py-12">
                <header className="mb-8 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <FlyPicLogo size={40} gradient="from-violet-500 to-purple-600" />
                        <div>
                            <div className="text-lg font-semibold leading-tight">FlyPic</div>
                            <div className="text-xs text-white/45">Setting up your computer</div>
                        </div>
                    </div>
                    <LocalGpuPill />
                </header>
                {children}
            </div>
        </div>
    );
}

function Steps({ current }: { current: 0 | 1 | 2 | 3 }) {
    const steps = ['Find ComfyUI', 'Choose', 'Set up', 'Done'];
    return (
        <ol className="mb-6 flex items-center gap-2 text-xs" aria-label="Setup progress">
            {steps.map((label, i) => (
                <li key={label} className="flex items-center gap-2" aria-current={i === current ? 'step' : undefined}>
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-semibold ${
                        i < current ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-300'
                            : i === current ? 'border-violet-400/60 bg-violet-500/25 text-white'
                                : 'border-white/10 bg-white/[0.03] text-white/35'}`}>
                        {i < current ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span className={`hidden sm:inline ${i === current ? 'text-white' : 'text-white/40'}`}>{label}</span>
                    {i < steps.length - 1 && <span className="h-px w-4 bg-white/10 sm:w-8" />}
                </li>
            ))}
        </ol>
    );
}

function Bar({ percent, tone = 'violet' }: { percent: number; tone?: 'violet' | 'emerald' }) {
    return (
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
            <div
                className={`h-full rounded-full transition-[width] duration-300 ${tone === 'emerald' ? 'bg-emerald-400' : 'bg-gradient-to-r from-violet-500 to-fuchsia-500'}`}
                style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
            />
        </div>
    );
}

function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <div role="alert" className="mt-4 flex items-start gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/[0.07] p-4 text-sm text-rose-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-300" />
            <div className="flex-1">{message}</div>
            {onRetry && <button type="button" onClick={onRetry} className="text-rose-200 underline underline-offset-2 hover:text-white">Try again</button>}
        </div>
    );
}

function OpenLogs({ logsDir }: { logsDir?: string }) {
    const bridge = useDesktopBridge();
    if (!bridge && !logsDir) return null;
    return bridge ? (
        <button type="button" onClick={() => void bridge.openLogs()} className="inline-flex items-center gap-1.5 text-xs text-white/40 hover:text-white/80">
            <FileText className="h-3.5 w-3.5" /> Open logs
        </button>
    ) : (
        <span className="inline-flex items-center gap-1.5 text-xs text-white/35" title={logsDir}>
            <FileText className="h-3.5 w-3.5" /> Logs: <code className="break-all font-mono text-[11px]">{logsDir}</code>
        </span>
    );
}

// ── Step 1: ComfyUI not found ───────────────────────────────────────────────

function NotFound({ setup }: { setup: LocalSetupControls }) {
    const [manualOpen, setManual] = useState(false);
    const [folder, setFolder] = useState('');
    const bridge = useDesktopBridge();
    const needsFirstRun = !!setup.overview?.detection.desktopNeedsFirstRun;
    /** ComfyUI is running but FlyPic couldn't work out which folder it lives in. */
    const locateOnly = !!setup.overview?.detection.running;

    const applyFolder = async (dir: string) => {
        if (!dir.trim()) return;
        if (await setup.saveState({ comfyPath: dir })) await setup.refresh();
    };

    const manual = manualOpen || locateOnly;

    return (
        <section className={`${card} p-6 sm:p-8`} style={cardBg} data-setup-step={locateOnly ? 'locate' : 'not-found'}>
            <h1 className="text-2xl font-semibold tracking-tight">{locateOnly ? 'ComfyUI is running — where is its folder?' : needsFirstRun ? 'Open ComfyUI once to finish its setup' : 'First, install ComfyUI'}</h1>
            <p className="mt-2 text-sm leading-relaxed text-white/60">
                {locateOnly
                    ? 'FlyPic can talk to ComfyUI but couldn’t tell where it’s installed. Show us the folder once and we’ll remember it.'
                    : needsFirstRun
                    ? 'ComfyUI is on this computer, but it hasn’t finished setting itself up yet. Open it, follow its short setup, then come back here.'
                    : 'ComfyUI is the free engine that makes pictures and videos on your own computer. FlyPic uses it behind the scenes — you only need to install it. FlyPic does everything else.'}
            </p>

            {!locateOnly && <ol className="mt-6 space-y-3 text-sm">
                {(needsFirstRun
                    ? ['Open the ComfyUI app.', 'Let it finish its own setup (a few minutes).', 'Come back here and press “Check again”.']
                    : ['Download ComfyUI Desktop and install it like any other app.', 'Open it once and let it finish its own setup (a few minutes).', 'Leave it open, come back here and press “Check again”.']
                ).map((text, i) => (
                    <li key={text} className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4">
                        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-xs font-semibold text-violet-200">{i + 1}</span>
                        <span className="text-white/80">{text}</span>
                    </li>
                ))}
            </ol>}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                {!needsFirstRun && !locateOnly && (
                    <button type="button" className={primaryBtn} onClick={() => openExternal(COMFYUI_DOWNLOAD_URL)} data-setup-action="download-comfyui">
                        <Download className="h-4 w-4" /> Download ComfyUI Desktop <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                    </button>
                )}
                <button type="button" className={needsFirstRun ? primaryBtn : ghostBtn} onClick={() => void setup.refresh()} disabled={setup.checking} data-setup-action="recheck">
                    {setup.checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Check again
                </button>
            </div>

            <div className="mt-6 border-t border-white/[0.06] pt-4">
                {!locateOnly && (
                    <button type="button" className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white" onClick={() => setManual(v => !v)} aria-expanded={manual}>
                        <ChevronDown className={`h-4 w-4 transition-transform ${manual ? 'rotate-180' : ''}`} /> I already have ComfyUI somewhere else
                    </button>
                )}
                {manual && (
                    <div className="mt-3 space-y-3">
                        <p className="text-xs text-white/45">Pick the ComfyUI folder — the one that contains “models” and “custom_nodes”.</p>
                        <div className="flex flex-col gap-2 sm:flex-row">
                            {bridge && (
                                <button type="button" className={ghostBtn} onClick={async () => { const dir = await bridge.chooseFolder(); if (dir) { setFolder(dir); await applyFolder(dir); } }}>
                                    <FolderOpen className="h-4 w-4" /> Choose folder…
                                </button>
                            )}
                            <input
                                value={folder}
                                onChange={e => setFolder(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') void applyFolder(folder); }}
                                placeholder="Or paste the folder path"
                                aria-label="ComfyUI folder path"
                                className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 font-mono text-xs text-white placeholder:text-white/25 focus:border-violet-400/50 focus:outline-none"
                            />
                            <button type="button" className={ghostBtn} onClick={() => void applyFolder(folder)} disabled={!folder.trim()}>Use this folder</button>
                        </div>
                    </div>
                )}
            </div>
            {setup.error && <ErrorNote message={setup.error} />}
        </section>
    );
}

// ── Step 2: checklist ───────────────────────────────────────────────────────

const KIND_LABEL: Record<string, string> = {
    checkpoint: 'Model', vae: 'Model', lora: 'Style', upscaler: 'Model', clip: 'Model', clip_vision: 'Model', sam2: 'Model', controlnet: 'Model', custom_node: 'Add-on', workflow: 'Workflow',
};

function itemStatusLabel(item: PlanItem): { text: string; tone: string } {
    if (item.status === 'present') return { text: 'Already here', tone: 'text-emerald-300' };
    if (item.status === 'unavailable') return { text: 'Not available yet', tone: 'text-white/35' };
    if (item.kind === 'custom_node') return { text: item.status === 'incomplete' ? 'Will finish installing' : 'Will install', tone: 'text-violet-200' };
    if (item.kind === 'workflow') return { text: 'Will add', tone: 'text-violet-200' };
    return { text: `${item.status === 'incomplete' ? 'Will finish downloading' : 'Will download'} · ${formatBytes(item.downloadBytes)}`, tone: 'text-violet-200' };
}

function FeatureRow({ feature, items, recommended, checked, onToggle, showFiles }: {
    feature: PlanFeature; items: PlanItem[]; recommended: boolean; checked: boolean; onToggle: () => void; showFiles: boolean;
}) {
    const status = feature.installed && feature.downloadBytes === 0
        ? { text: 'Ready', tone: 'text-emerald-300' }
        : feature.unavailable
            ? { text: 'Not available yet', tone: 'text-white/40' }
            : feature.downloadBytes > 0
                ? { text: `${formatBytes(feature.downloadBytes)} to download`, tone: 'text-white/70' }
                : { text: 'Quick install', tone: 'text-white/70' };
    return (
        <li className={`rounded-2xl border transition ${checked ? 'border-violet-400/30 bg-violet-500/[0.06]' : 'border-white/[0.06] bg-white/[0.02]'}`} data-setup-feature={feature.id}>
            <label className="flex cursor-pointer flex-wrap items-start gap-x-3 gap-y-1 p-4 sm:flex-nowrap">
                <input type="checkbox" checked={checked} onChange={onToggle} disabled={feature.unavailable && !feature.installed} className="peer sr-only" />
                <span className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md border transition peer-focus-visible:ring-2 peer-focus-visible:ring-violet-300 ${checked ? 'border-violet-400 bg-violet-500' : 'border-white/20 bg-black/30'}`}>
                    {checked && <Check className="h-3.5 w-3.5 text-white" />}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-medium text-white">{feature.label}</span>
                        {recommended
                            ? <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">Good fit</span>
                            : <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200" title={`Works best with ${feature.minVramGb} GB of graphics memory or more`}>May be slow here</span>}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-white/50">{feature.description}</span>
                    {feature.needsAccount === 'huggingface' && !feature.installed && (
                        <span className="mt-1 flex items-center gap-1 text-[11px] text-amber-200/80"><KeyRound className="h-3 w-3" /> Needs a free Hugging Face account</span>
                    )}
                </span>
                <span className={`w-full pl-8 text-xs font-medium sm:w-auto sm:flex-shrink-0 sm:pl-0 sm:text-right ${status.tone}`}>
                    {status.text === 'Ready' && <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />}{status.text}
                </span>
            </label>
            {showFiles && checked && items.length > 0 && (
                <ul className="space-y-1 border-t border-white/[0.05] px-4 py-3">
                    {items.map((item) => {
                        const s = itemStatusLabel(item);
                        return (
                            <li key={item.id} className="flex items-center justify-between gap-3 text-[11px]" data-setup-item={item.id} data-status={item.status}>
                                <span className="min-w-0 truncate text-white/55" title={`${item.targetSubdir}/${item.filename}`}>
                                    <span className="mr-1.5 text-white/30">{KIND_LABEL[item.kind]}</span>{item.label}{item.optional ? <span className="text-white/25"> · optional</span> : null}
                                </span>
                                <span className={`flex-shrink-0 ${s.tone}`}>{s.text}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </li>
    );
}

function TokenField({ setup, onSaved }: { setup: LocalSetupControls; onSaved?: () => void }) {
    const [value, setValue] = useState('');
    const [saving, setSaving] = useState(false);
    const has = setup.overview?.state.hasToken.huggingface;
    return (
        <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.05] p-4 text-sm" data-setup-token>
            <div className="flex items-center gap-2 font-medium text-amber-100"><KeyRound className="h-4 w-4" /> Hugging Face access {has && <span className="text-xs font-normal text-emerald-300">· saved</span>}</div>
            <p className="mt-1 text-xs leading-relaxed text-white/55">
                One model asks you to sign in and accept its licence first. Create a free account, accept the licence on the model’s page, then paste a “Read” access token here. It stays on this computer.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                    type="password" value={value} onChange={e => setValue(e.target.value)} placeholder="hf_…" aria-label="Hugging Face access token" autoComplete="off"
                    className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 font-mono text-xs text-white placeholder:text-white/25 focus:border-violet-400/50 focus:outline-none"
                />
                <button type="button" className={ghostBtn} disabled={!value.trim() || saving} onClick={async () => {
                    setSaving(true);
                    const ok = await setup.saveState({ token: { host: 'huggingface', value } });
                    setSaving(false);
                    if (ok) { setValue(''); await setup.refresh(); onSaved?.(); }
                }}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save</button>
                <button type="button" className={ghostBtn} onClick={() => openExternal(HF_TOKEN_URL)}>Get a token <ExternalLink className="h-3.5 w-3.5" /></button>
            </div>
        </div>
    );
}

function Checklist({ setup, selected, setSelected, compact, onOpenStudio }: {
    setup: LocalSetupControls; selected: FeatureId[]; setSelected: (f: FeatureId[]) => void; compact?: boolean; onOpenStudio: () => void;
}) {
    const { overview } = setup;
    const gpuStore = useLocalGpuStatus();
    const [showFiles, setShowFiles] = useState(false);
    if (!overview?.plan) return null;
    const { detection, plan, recommended } = overview;
    const liveGpu = gpuStore.status?.gpu;
    const gpuName = liveGpu?.name ?? detection.gpu?.name.replace(/^cuda:\d+\s*/, '').replace(/\s*:\s*\w+$/, '');
    const vramGb = liveGpu ? liveGpu.vramTotalMb / 1024 : detection.gpu ? detection.gpu.vramBytes / 1024 ** 3 : null;
    const tier = detection.gpu?.tier ?? overview.state.tier ?? null;

    const toggle = (id: FeatureId) => {
        const next = selected.includes(id) ? selected.filter(f => f !== id) : [...selected, id];
        setSelected(next);
        void setup.refresh(next);
    };
    const { totals } = plan;
    const nothingToDo = totals.missing === 0 || plan.items.every(i => i.status === 'present' || i.status === 'unavailable');
    const lowSpace = totals.freeBytes !== null && totals.downloadBytes > totals.freeBytes;
    const needsToken = plan.items.some(i => i.auth === 'huggingface' && i.status !== 'present') && !overview.state.hasToken.huggingface;
    const blocked = plan.features.filter(f => f.selected && f.unavailable && !f.installed);

    return (
        <section className={compact ? '' : `${card} p-6 sm:p-8`} style={compact ? undefined : cardBg} data-setup-step="checklist">
            {!compact && (
                <>
                    <h1 className="text-2xl font-semibold tracking-tight">We found ComfyUI. Here’s what FlyPic will add.</h1>
                    <p className="mt-2 text-sm leading-relaxed text-white/60">Pick what you’d like to make. FlyPic downloads the right files into ComfyUI and checks that they work. You can change this later in Settings.</p>
                </>
            )}

            <div className={`${compact ? '' : 'mt-6'} grid gap-3 sm:grid-cols-2`}>
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4" data-setup-comfy>
                    <div className="flex items-center gap-2 text-xs font-medium text-white/45"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> ComfyUI{detection.desktop ? ' Desktop' : ''}{detection.version ? ` ${detection.version}` : ''}</div>
                    <div className="mt-1 truncate font-mono text-xs text-white/70" title={detection.path ?? ''}>{detection.path}</div>
                    <div className={`mt-2 text-xs ${detection.running ? 'text-emerald-300' : 'text-amber-200'}`}>
                        {detection.running ? 'Open and ready' : 'Closed right now — open ComfyUI so FlyPic can finish the final check'}
                    </div>
                </div>
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4" data-setup-gpu={tier ?? 'unknown'}>
                    <div className="flex items-center gap-2 text-xs font-medium text-white/45"><Cpu className="h-3.5 w-3.5 text-violet-300" /> Graphics card</div>
                    {gpuName ? (
                        <>
                            <div className="mt-1 truncate text-sm text-white/85" title={gpuName}>{gpuName}{vramGb ? ` · ${Math.round(vramGb)} GB` : ''}</div>
                            {tier && <div className="mt-2 text-xs text-white/50"><span className="text-violet-200">{TIER_COPY[tier].label}.</span> {TIER_COPY[tier].blurb}</div>}
                        </>
                    ) : (
                        <div className="mt-1 text-xs leading-relaxed text-white/50">Open ComfyUI and press “Check again” so FlyPic can see your graphics card. Until then we’ve picked the lightest tools.</div>
                    )}
                </div>
            </div>

            <ul className="mt-4 space-y-2">
                {plan.features.map(feature => (
                    <FeatureRow
                        key={feature.id}
                        feature={feature}
                        items={plan.items.filter(i => i.features.includes(feature.id))}
                        recommended={recommended.includes(feature.id)}
                        checked={selected.includes(feature.id)}
                        onToggle={() => toggle(feature.id)}
                        showFiles={showFiles}
                    />
                ))}
            </ul>

            <button type="button" className="mt-3 inline-flex items-center gap-1.5 text-xs text-white/45 hover:text-white" onClick={() => setShowFiles(v => !v)} aria-expanded={showFiles}>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showFiles ? 'rotate-180' : ''}`} /> {showFiles ? 'Hide details' : 'Show details'}
            </button>

            {needsToken && <div className="mt-4"><TokenField setup={setup} /></div>}
            {blocked.length > 0 && (
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-xs leading-relaxed text-white/60">
                    <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
                    <span>{blocked.map(f => f.label).join(', ')} can’t be set up automatically yet — one of its files has no download link. Everything else you ticked will still be set up.</span>
                </div>
            )}

            <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-white/[0.06] bg-black/20 p-4 sm:flex-row sm:items-center sm:justify-between" data-setup-totals>
                <div className="min-w-0 text-sm">
                    <div className="font-medium text-white" data-setup-summary>
                        {totals.present} installed · {totals.missing} missing
                    </div>
                    <div className={`mt-0.5 flex items-center gap-1.5 text-xs ${lowSpace ? 'text-rose-300' : 'text-white/50'}`}>
                        <HardDrive className="h-3.5 w-3.5" />
                        {totals.downloadBytes > 0 ? `${formatBytes(totals.downloadBytes)} to download` : 'Nothing to download'}
                        {totals.freeBytes !== null && ` · ${formatBytes(totals.freeBytes)} free on this disk`}
                        {lowSpace && ' — not enough space'}
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:flex-shrink-0 sm:flex-nowrap">
                    <button type="button" className={`${ghostBtn} whitespace-nowrap`} onClick={() => void setup.refresh()} disabled={setup.checking} data-setup-action="recheck">
                        {setup.checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Check again
                    </button>
                    {nothingToDo && !compact ? (
                        <button type="button" className={primaryBtn} onClick={onOpenStudio} data-setup-action="open-studio">Open the Studio <ArrowRight className="h-4 w-4" /></button>
                    ) : (
                        <button type="button" className={primaryBtn} onClick={() => void setup.start(selected)} disabled={!selected.length || lowSpace || (nothingToDo && !compact)} data-setup-action="run" style={{ whiteSpace: 'nowrap' }}>
                            {compact ? <><Wrench className="h-4 w-4" /> Repair</> : <><Sparkles className="h-4 w-4" /> Set everything up</>}
                        </button>
                    )}
                </div>
            </div>
            {setup.error && <ErrorNote message={setup.error} onRetry={() => { setup.clearError(); void setup.refresh(); }} />}
        </section>
    );
}

// ── Step 3: progress ────────────────────────────────────────────────────────

function runItemLabel(item: SetupJobItem | undefined): { text: string; tone: string; icon: React.ReactNode } {
    const pct = item?.totalBytes ? Math.floor(((item.receivedBytes ?? 0) / item.totalBytes) * 100) : null;
    switch (item?.status) {
        case 'downloading': return { text: `${pct ?? 0}%${item.bytesPerSec ? ` · ${formatSpeed(item.bytesPerSec)}` : ''}`, tone: 'text-violet-200', icon: <Loader2 className="h-3.5 w-3.5 animate-spin" /> };
        case 'checking': return { text: pct !== null ? `Checking ${pct}%` : 'Checking', tone: 'text-violet-200', icon: <Loader2 className="h-3.5 w-3.5 animate-spin" /> };
        case 'installing': return { text: 'Installing', tone: 'text-violet-200', icon: <Loader2 className="h-3.5 w-3.5 animate-spin" /> };
        case 'done': return { text: 'Done', tone: 'text-emerald-300', icon: <CheckCircle2 className="h-3.5 w-3.5" /> };
        case 'skipped': return { text: 'Already here', tone: 'text-emerald-300/70', icon: <Check className="h-3.5 w-3.5" /> };
        case 'failed': return { text: 'Needs attention', tone: 'text-rose-300', icon: <XCircle className="h-3.5 w-3.5" /> };
        default: return { text: 'Waiting', tone: 'text-white/30', icon: <span className="h-1.5 w-1.5 rounded-full bg-white/25" /> };
    }
}

function Progress({ setup, compact }: { setup: LocalSetupControls; compact?: boolean }) {
    const job = setup.job!;
    const items = setup.overview?.plan?.items ?? [];
    const known = new Map(items.map(i => [i.id, i]));
    const rows = Object.values(job.items);
    const finished = rows.filter(r => r.status === 'done' || r.status === 'skipped' || r.status === 'failed').length;
    const downloading = job.overall.totalBytes > 0 && job.overall.receivedBytes < job.overall.totalBytes;
    // Bytes drive the bar while downloading; item count afterwards (nodes / workflows / checks).
    const percent = downloading ? job.overall.percent : rows.length ? (finished / rows.length) * 100 : 0;

    return (
        <section className={compact ? '' : `${card} p-6 sm:p-8`} style={compact ? undefined : cardBg} data-setup-step="progress">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className={`${compact ? 'text-lg' : 'text-2xl'} font-semibold tracking-tight`}>Setting everything up…</h1>
                    <p className="mt-1 text-sm text-white/60" aria-live="polite" data-setup-current-step>{job.step?.label ?? 'Getting ready'}</p>
                </div>
                <button type="button" className={ghostBtn} onClick={() => void setup.cancel()} data-setup-action="stop"><Square className="h-3.5 w-3.5" /> Stop</button>
            </div>

            <div className="mt-6">
                <div className="mb-2 flex items-end justify-between text-sm">
                    <span className="text-3xl font-semibold tabular-nums" data-setup-overall>{Math.floor(percent)}%</span>
                    <span className="text-right text-xs text-white/50">
                        {downloading
                            ? <>{formatBytes(job.overall.receivedBytes)} of {formatBytes(job.overall.totalBytes)} · {formatSpeed(job.overall.bytesPerSec)}<br />{formatEta(job.overall.etaSec)}</>
                            : <>{finished} of {rows.length} items</>}
                    </span>
                </div>
                <Bar percent={percent} />
                <p className="mt-3 text-xs text-white/40">You can keep using your computer. If you stop or lose your connection, FlyPic picks up where it left off.</p>
            </div>

            <ul className="mt-6 max-h-[42vh] space-y-1 overflow-y-auto pr-1">
                {rows.map((row) => {
                    const s = runItemLabel(row);
                    const pct = row.totalBytes ? ((row.receivedBytes ?? 0) / row.totalBytes) * 100 : 0;
                    const active = row.status === 'downloading' || row.status === 'checking';
                    return (
                        <li key={row.id} className="rounded-xl border border-white/[0.05] bg-white/[0.02] px-3 py-2" data-setup-run-item={row.id} data-status={row.status}>
                            <div className="flex items-center justify-between gap-3 text-xs">
                                <span className="min-w-0 truncate text-white/75">{known.get(row.id)?.label ?? row.id}</span>
                                <span className={`flex flex-shrink-0 items-center gap-1.5 tabular-nums ${s.tone}`}>{s.icon}{s.text}</span>
                            </div>
                            {active && <div className="mt-1.5"><Bar percent={pct} /></div>}
                            {row.status === 'failed' && row.message && <p className="mt-1 text-[11px] leading-relaxed text-rose-200/80">{row.message}</p>}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

// ── Step 4: result ──────────────────────────────────────────────────────────

function Result({ setup, selected, compact, onOpenStudio }: { setup: LocalSetupControls; selected: FeatureId[]; compact?: boolean; onOpenStudio: () => void }) {
    const job = setup.job!;
    const result = job.result;
    const failed = result?.failed ?? [];
    const required = failed.filter(f => !f.optional);
    const optional = failed.filter(f => f.optional);
    const cancelled = job.status === 'cancelled';
    const crashed = job.status === 'failed' && !result;
    const notReady = result?.verification?.filter(v => !v.ready) ?? [];
    const needsToken = failed.some(f => f.code === 'auth_required');
    const diskFull = failed.some(f => f.code === 'disk_full');
    const success = !!result?.ok && !result.restartRequired && notReady.length === 0;
    const comfyClosed = !!result?.ok && result.verification === null && !result.restartRequired;

    const title = cancelled ? 'Setup paused'
        : crashed ? 'Setup hit a problem'
            : success ? (comfyClosed ? 'Everything is downloaded' : 'You’re all set!')
                : result?.ok ? 'Almost there' : 'Some things need your attention';
    const blurb = cancelled ? 'Nothing is lost. Press the button to continue from where it stopped.'
        : crashed ? (job.error || 'Something unexpected happened.')
            : success ? (comfyClosed ? 'Open ComfyUI, then start creating. FlyPic will use the new files automatically.' : 'ComfyUI has everything FlyPic needs, and it all checked out.')
                : result?.restartRequired ? 'New add-ons were installed. Close ComfyUI and open it again, then press “Check again”.'
                    : diskFull ? 'Your disk filled up. Free some space, then continue — finished downloads are kept.'
                        : 'FlyPic set up what it could. Here’s what’s left.';

    return (
        <section className={compact ? '' : `${card} p-6 sm:p-8`} style={compact ? undefined : cardBg} data-setup-step="result" data-setup-result={success ? 'success' : cancelled ? 'cancelled' : 'attention'}>
            <div className="flex items-start gap-4">
                <span className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl ${success ? 'bg-emerald-400/15 text-emerald-300' : cancelled ? 'bg-white/[0.06] text-white/60' : 'bg-amber-400/15 text-amber-200'}`}>
                    {success ? <CheckCircle2 className="h-6 w-6" /> : cancelled ? <Square className="h-5 w-5" /> : <AlertTriangle className="h-6 w-6" />}
                </span>
                <div>
                    <h1 className={`${compact ? 'text-lg' : 'text-2xl'} font-semibold tracking-tight`}>{title}</h1>
                    <p className="mt-1 text-sm leading-relaxed text-white/60">{blurb}</p>
                </div>
            </div>

            {result && (
                <p className="mt-5 text-xs text-white/45" data-setup-result-counts>
                    {result.installed.length} added · {result.skipped.length} already there{failed.length ? ` · ${failed.length} need attention` : ''}
                </p>
            )}

            {required.length > 0 && (
                <ul className="mt-4 space-y-2">
                    {required.map(f => (
                        <li key={f.id} className="flex items-start gap-3 rounded-2xl border border-rose-500/20 bg-rose-500/[0.06] p-4 text-sm text-rose-100" data-setup-failure={f.code}>
                            <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-300" /> {f.message}
                        </li>
                    ))}
                </ul>
            )}
            {notReady.length > 0 && (
                <ul className="mt-4 space-y-2">
                    {notReady.map(v => (
                        <li key={v.id} className="flex items-start gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/[0.05] p-4 text-sm text-amber-100">
                            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" /> {v.problems.join(' ')}
                        </li>
                    ))}
                </ul>
            )}
            {optional.length > 0 && (
                <details className="mt-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4 text-xs text-white/55">
                    <summary className="cursor-pointer text-white/70">{optional.length} optional extra{optional.length === 1 ? '' : 's'} couldn’t be added (everything still works)</summary>
                    <ul className="mt-2 space-y-1">{optional.map(f => <li key={f.id}>{f.message}</li>)}</ul>
                </details>
            )}
            {needsToken && <div className="mt-4"><TokenField setup={setup} onSaved={() => void setup.start(selected)} /></div>}

            <div className="mt-6 flex flex-wrap items-center gap-3">
                {success && !compact && (
                    <button type="button" className={primaryBtn} onClick={onOpenStudio} data-setup-action="open-studio">Open the Studio <ArrowRight className="h-4 w-4" /></button>
                )}
                {!success && (
                    <button type="button" className={primaryBtn} onClick={() => void setup.start(selected)} data-setup-action="retry">
                        <RotateCw className="h-4 w-4" /> {cancelled ? 'Continue setup' : result?.restartRequired ? 'Check again' : 'Try again'}
                    </button>
                )}
                {!success && !compact && (required.length === 0 || result?.ok) && (
                    <button type="button" className={ghostBtn} onClick={onOpenStudio}>Open the Studio anyway</button>
                )}
                <button type="button" className={ghostBtn} onClick={() => void setup.refresh()}><RefreshCw className="h-4 w-4" /> Back to the list</button>
            </div>
        </section>
    );
}

// ── Wizard ──────────────────────────────────────────────────────────────────

export function SetupWizard({ mode = 'first-run', onDone }: { mode?: 'first-run' | 'settings'; onDone?: () => void }) {
    const setup = useLocalSetup();
    const compact = mode === 'settings';
    const [selected, setSelected] = useState<FeatureId[] | null>(null);
    /** Result screens are dismissed by "Back to the list" (a fresh overview). */
    const [dismissedJob, setDismissedJob] = useState<string | null>(null);

    const plan = setup.overview?.plan ?? null;
    const planSelection = useMemo(() => plan?.features.filter(f => f.selected).map(f => f.id) ?? null, [plan]);
    // Until the user ticks something, follow the server's selection (saved or recommended).
    const chosen = selected ?? planSelection ?? [];

    const openStudio = async () => {
        await setup.saveState({ completed: true, features: chosen });
        if (onDone) onDone();
        else window.location.assign('/desktop');
    };

    const job = setup.job;
    const running = job?.status === 'running';
    const showResult = setup.watched && !!job && !running && job.status !== 'idle' && job.id !== dismissedJob;
    const refreshAndDismiss: LocalSetupControls = {
        ...setup,
        refresh: async (features) => { if (job?.id) setDismissedJob(job.id); return setup.refresh(features); },
        start: async (features) => { setDismissedJob(null); return setup.start(features); },
    };

    let step: 0 | 1 | 2 | 3 = 0;
    let body: React.ReactNode;
    if (setup.loading) {
        body = (
            <section className={compact ? 'py-6' : `${card} p-10`} style={compact ? undefined : cardBg} data-setup-step="detecting">
                <div className="flex items-center gap-3 text-sm text-white/70"><Loader2 className="h-5 w-5 animate-spin text-violet-300" /> Looking for ComfyUI on this computer…</div>
            </section>
        );
    } else if (!setup.overview) {
        body = (
            <section className={compact ? '' : `${card} p-6 sm:p-8`} style={compact ? undefined : cardBg} data-setup-step="unavailable">
                <h1 className="text-xl font-semibold">Setup isn’t available here</h1>
                <ErrorNote message={setup.error ?? 'FlyPic could not reach its setup service.'} onRetry={() => void setup.refresh()} />
            </section>
        );
    } else if (running) {
        step = 2;
        body = <Progress setup={setup} compact={compact} />;
    } else if (showResult) {
        step = 3;
        body = <Result setup={refreshAndDismiss} selected={chosen} compact={compact} onOpenStudio={openStudio} />;
    } else if (!setup.overview.detection.path) {
        step = 0;
        body = <NotFound setup={setup} />;
    } else {
        step = 1;
        body = <Checklist setup={refreshAndDismiss} selected={chosen} setSelected={setSelected} compact={compact} onOpenStudio={openStudio} />;
    }

    return (
        <Shell compact={compact}>
            {!compact && <Steps current={step} />}
            {body}
            <footer className={`${compact ? 'mt-3' : 'mt-6'} flex flex-wrap items-center justify-between gap-3`}>
                <OpenLogs logsDir={setup.overview?.logsDir} />
                {!compact && setup.overview?.state.completedAt && !running && (
                    <button type="button" className="text-xs text-white/40 hover:text-white/80" onClick={() => window.location.assign('/desktop')}>Skip for now →</button>
                )}
            </footer>
        </Shell>
    );
}
