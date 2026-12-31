'use client';

/**
 * Local Studio — the desktop app's offline home. It hosts the same local
 * panels, hooks and job runner the cloud Studio uses (LocalImagePanel,
 * MiniMaxH3Panel, LocalGpuPill, LocalProgressOverlay, runLocalGeneration), but
 * depends on nothing in the cloud: no sign-in, no database, no credits.
 *
 * Cloud-only things (history, cloud models, the full Studio) are behind one
 * clearly labelled link that only works online with an account.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle, Cloud, FileText, Film, Image as ImageIcon, Loader2, RefreshCw, Settings, Sparkles, Square, WifiOff, X,
} from 'lucide-react';
import { LocalGpuPill } from '@/components/local/LocalGpuPill';
import { LocalImagePanel } from '@/components/local/LocalImagePanel';
import { LocalProgressOverlay, LocalRenderedBadge } from '@/components/local/LocalProgressOverlay';
import { MiniMaxH3Panel } from '@/components/local/MiniMaxH3Panel';
import { LocalProviderCard } from '@/components/local/setup/LocalProviderCard';
import { LocalSetupCard } from '@/components/local/setup/LocalSetupCard';
import { useDesktopBridge } from '@/components/local/setup/useLocalSetup';
import { refreshLocalGpuStatus } from '@/components/local/useLocalGpuStatus';
import { useLocalImage } from '@/components/local/useLocalImage';
import { useMiniMaxH3 } from '@/components/local/useMiniMaxH3';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { LocalGenerationError, runLocalGeneration, stopLocalGeneration, type LocalJobView } from '@/lib/local-models/client-runner';
import { LOCAL_IMAGE_ASPECTS } from '@/lib/local-models/image/spec';
import { MINIMAX_H3_ASPECTS, MINIMAX_H3_DURATIONS } from '@/lib/local-models/minimax-h3/spec';
import { isLocalProvider } from '@/lib/local-models/shared';
import { DEFAULT_THEME } from '@/lib/themes';

interface LocalModelRow {
    modelId: string;
    name: string;
    description: string;
    type: 'image' | 'video';
    provider: string;
}

interface Result {
    id: string;
    url: string;
    kind: 'image' | 'video';
    prompt: string;
    ms?: number;
    width?: number;
    height?: number;
}

const GALLERY_KEY = 'flypic_desktop_gallery';
const theme = DEFAULT_THEME;

function useOnline(): boolean {
    const [online, setOnline] = useState(true);
    useEffect(() => {
        const sync = () => setOnline(navigator.onLine);
        sync();
        window.addEventListener('online', sync);
        window.addEventListener('offline', sync);
        return () => {
            window.removeEventListener('online', sync);
            window.removeEventListener('offline', sync);
        };
    }, []);
    return online;
}

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

/** Turn a job failure into something a non-technical user can act on. */
function friendlyError(err: unknown): { message: string; comfyDown: boolean } {
    const raw = err instanceof Error ? err.message : String(err);
    if (/unreachable|ECONNREFUSED|fetch failed|503/i.test(raw)) {
        return { message: 'ComfyUI isn’t running. Open ComfyUI, wait until it has started, then try again.', comfyDown: true };
    }
    if (/out of memory|OOM|CUDA/i.test(raw)) {
        return { message: 'Your graphics card ran out of memory. Try a smaller size or a lower quality setting.', comfyDown: false };
    }
    if (/cancel/i.test(raw)) return { message: 'Stopped.', comfyDown: false };
    return { message: raw, comfyDown: false };
}

export function DesktopStudio({ cloudAvailable }: { cloudAvailable: boolean }) {
    const online = useOnline();
    const [models, setModels] = useState<LocalModelRow[] | null>(null);
    const [modelId, setModelId] = useState<string | null>(null);
    const [prompt, setPrompt] = useState('');
    const [aspectRatio, setAspectRatio] = useState('1:1');
    const [batchSize, setBatchSize] = useState(1);
    const [duration, setDuration] = useState('5');
    const [startFrame, setStartFrame] = useState<string | null>(null);
    const [endFrame, setEndFrame] = useState<string | null>(null);
    const [job, setJob] = useState<LocalJobView | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<{ message: string; comfyDown: boolean } | null>(null);
    const [results, setResults] = useState<Result[]>([]);
    const [current, setCurrent] = useState<Result | null>(null);
    const [showSettings, setShowSettings] = useState(false);
    const [stopped, setStopped] = useState(false);
    const [stopping, setStopping] = useState(false);
    const jobIdRef = useRef<string | null>(null);
    const abortRef = useRef<AbortController | null>(null);
    const promptRef = useRef<HTMLTextAreaElement>(null);

    const model = useMemo(() => models?.find(m => m.modelId === modelId) ?? null, [models, modelId]);
    const isVideo = model?.type === 'video';
    const li = useLocalImage(model?.type === 'image' ? model.modelId : null);
    const h3 = useMiniMaxH3();

    const loadModels = useCallback(async () => {
        try {
            const res = await fetch('/api/models', { cache: 'no-store' });
            const body = res.ok ? await res.json() : { models: [] };
            const local = (body.models as LocalModelRow[]).filter(m => isLocalProvider(m.provider));
            setModels(local);
            setModelId(prev => (prev && local.some(m => m.modelId === prev) ? prev : local[0]?.modelId ?? null));
        } catch {
            setModels([]);
        }
    }, []);

    useEffect(() => { void loadModels(); }, [loadModels]);

    useEffect(() => {
        try {
            const saved = JSON.parse(localStorage.getItem(GALLERY_KEY) || '[]') as Result[];
            if (Array.isArray(saved)) setResults(saved.slice(0, 60));
        } catch { /* fresh gallery */ }
    }, []);

    const remember = (added: Result[]) => {
        setResults((prev) => {
            const next = [...added, ...prev].slice(0, 60);
            try { localStorage.setItem(GALLERY_KEY, JSON.stringify(next)); } catch { /* storage full */ }
            return next;
        });
        setCurrent(added[0] ?? null);
    };

    // Keep the aspect valid when switching between image and video models.
    const aspects: readonly string[] = isVideo ? MINIMAX_H3_ASPECTS : LOCAL_IMAGE_ASPECTS;
    const aspect = aspects.includes(aspectRatio) ? aspectRatio : aspects[0];

    const generate = async () => {
        if (!model || busy) return;
        if (!prompt.trim()) {
            setError({ message: 'Describe what you’d like to make first.', comfyDown: false });
            promptRef.current?.focus();
            return;
        }
        const controller = new AbortController();
        abortRef.current = controller;
        setBusy(true);
        setError(null);
        setStopped(false);
        setJob(null);
        try {
            const onUpdate = (j: LocalJobView) => {
                if (jobIdRef.current !== j.id) refreshLocalGpuStatus();
                jobIdRef.current = j.id;
                setJob(j);
                (isVideo ? h3 : li).rememberSeed(j.seed);
            };
            const request = isVideo
                ? await h3.buildRequest({ prompt, aspectRatio: aspect, durationSec: duration, startFrame, endFrame })
                : await li.buildRequest({ prompt, aspectRatio: aspect, batchSize });
            const done = await runLocalGeneration({ modelId: model.modelId, request, onUpdate, signal: controller.signal });
            const ms = done.renderMs ?? (done.finishedAt && done.startedAt ? done.finishedAt - done.startedAt : undefined);
            const urls = done.result?.images?.map(i => i.url) ?? (done.result ? [done.result.url] : []);
            remember(urls.map((url, i) => ({
                id: `${done.id}-${i}`, url, kind: isVideo ? 'video' : 'image', prompt, ms, width: done.result?.width, height: done.result?.height,
            })));
        } catch (err) {
            if (controller.signal.aborted || (err instanceof LocalGenerationError && /cancel/i.test(err.message))) setStopped(true);
            else setError(friendlyError(err));
        } finally {
            if (abortRef.current === controller) abortRef.current = null;
            jobIdRef.current = null;
            setJob(null);
            setBusy(false);
            setStopping(false);
            refreshLocalGpuStatus();
        }
    };

    /** Stop the in-flight local render: abort the follow loop, then cancel the ComfyUI prompt server-side. */
    const stop = async () => {
        if (!busy || stopping) return;
        setStopping(true);
        abortRef.current?.abort();
        await stopLocalGeneration(jobIdRef.current);
    };
    const insertTag = (tag: string) => setPrompt(p => `${p}${p && !p.endsWith(' ') ? ' ' : ''}${tag} `);
    const bridge = useDesktopBridge();

    const pill = (active: boolean) => `rounded-xl px-3 py-1.5 text-xs font-medium transition ${active ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:bg-white/[0.06] hover:text-white'}`;

    return (
        <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#08080c] text-white" data-desktop-studio>
            <div className="pointer-events-none absolute top-[-20%] left-[-10%] h-[50%] w-[50%] rounded-full bg-violet-600/10 blur-[150px]" />
            <div className="pointer-events-none absolute bottom-[-15%] right-[-10%] h-[40%] w-[40%] rounded-full bg-fuchsia-600/[0.07] blur-[120px]" />

            {/* ─── Top bar ─── */}
            <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 sm:px-6">
                <div className="flex items-center gap-3">
                    <FlyPicLogo size={34} gradient="from-violet-500 to-purple-600" />
                    <div className="leading-tight">
                        <div className="text-sm font-semibold">FlyPic</div>
                        <div className="text-[11px] text-white/45">Local Studio · runs on this computer</div>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <LocalGpuPill />
                    {!online && (
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs text-white/60" data-desktop-offline>
                            <WifiOff className="h-3.5 w-3.5" /> Offline — local tools still work
                        </span>
                    )}
                    {cloudAvailable ? (
                        <a
                            href={online ? '/app' : undefined}
                            aria-disabled={!online}
                            title={online ? 'Cloud models, history and the full Studio (needs sign-in)' : 'Needs an internet connection'}
                            className={`inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] px-3 py-1.5 text-xs ${online ? 'bg-white/[0.04] text-white/75 hover:bg-white/[0.08] hover:text-white' : 'cursor-not-allowed bg-white/[0.02] text-white/30'}`}
                            data-desktop-cloud-link
                        >
                            <Cloud className="h-3.5 w-3.5" /> Cloud Studio
                        </a>
                    ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-1.5 text-xs text-white/35" title="Cloud models, history and sharing aren’t part of this offline build" data-desktop-cloud-off>
                            <Cloud className="h-3.5 w-3.5" /> Cloud features off
                        </span>
                    )}
                    {bridge && (
                        <button type="button" onClick={() => void bridge.openLogs()} className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs text-white/75 hover:bg-white/[0.08] hover:text-white">
                            <FileText className="h-3.5 w-3.5" /> Logs
                        </button>
                    )}
                    <a
                        href="https://cloud.infinibotos.com/learn?utm_source=flypic&utm_medium=desktop_app"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Master AI workflows, FlyPic pipelines & agents — InfiniBot Learn + Cloud ($18.99/mo)"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100 hover:bg-amber-500/20"
                        data-desktop-learn-link
                    >
                        <Sparkles className="h-3.5 w-3.5" /> InfiniBot Learn ($18.99)
                    </a>
                    <button type="button" onClick={() => setShowSettings(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-1.5 text-xs text-violet-100 hover:bg-violet-500/20" data-desktop-connect>
                        <Cloud className="h-3.5 w-3.5" /> Connect FlyPic
                    </button>
                    <button type="button" onClick={() => setShowSettings(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs text-white/75 hover:bg-white/[0.08] hover:text-white" data-desktop-settings>
                        <Settings className="h-3.5 w-3.5" /> Settings
                    </button>
                </div>
            </header>

            <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
                {/* ─── Stage ─── */}
                <section className="relative flex min-h-[38vh] items-center justify-center overflow-hidden rounded-3xl border border-white/[0.07] bg-black/30" data-desktop-stage>
                    {busy ? (
                        <LocalProgressOverlay job={job} onCancel={() => void stop()} />
                    ) : current ? (
                        <>
                            {current.kind === 'video'
                                ? <video key={current.url} src={current.url} controls autoPlay loop className="max-h-[62vh] w-auto max-w-full" />
                                // eslint-disable-next-line @next/next/no-img-element -- local render served from disk
                                : <img src={current.url} alt={current.prompt} className="max-h-[62vh] w-auto max-w-full object-contain" />}
                            {current.ms !== undefined && (
                                <div className="absolute left-3 top-3"><LocalRenderedBadge ms={current.ms} width={current.width} height={current.height} /></div>
                            )}
                        </>
                    ) : models === null ? (
                        <div className="flex items-center gap-2 text-sm text-white/50"><Loader2 className="h-4 w-4 animate-spin" /> Checking what’s ready…</div>
                    ) : models.length === 0 ? (
                        <div className="max-w-md p-8 text-center" data-desktop-empty>
                            <AlertTriangle className="mx-auto h-8 w-8 text-amber-300" />
                            <h2 className="mt-3 text-lg font-semibold">Nothing is ready to run yet</h2>
                            <p className="mt-1 text-sm leading-relaxed text-white/55">Make sure ComfyUI is open. If it is, FlyPic may still need to download a few files.</p>
                            <div className="mt-4 flex flex-wrap justify-center gap-2">
                                <button type="button" onClick={() => void loadModels()} className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.05] px-4 py-2.5 text-sm text-white/80 hover:bg-white/[0.09]"><RefreshCw className="h-4 w-4" /> Check again</button>
                                <a href="/setup" className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2.5 text-sm font-semibold text-white hover:brightness-110">Open setup</a>
                            </div>
                        </div>
                    ) : (
                        <div className="max-w-md p-8 text-center text-white/45">
                            <Sparkles className="mx-auto h-8 w-8 text-violet-300/70" />
                            <p className="mt-3 text-sm">Describe something below and press Generate. Everything is made on this computer.</p>
                            <a
                                href="https://cloud.infinibotos.com/learn?utm_source=flypic&utm_medium=desktop_app"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-100 hover:bg-amber-500/20"
                                data-desktop-learn-card
                            >
                                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                                Starter workflows &amp; AI courses — InfiniBot Learn + Cloud ($18.99/mo) →
                            </a>
                        </div>
                    )}
                </section>

                {stopped && !busy && !error && (
                    <div role="status" className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4 text-sm text-white/70" data-desktop-cancelled>
                        <Square className="h-4 w-4 flex-shrink-0 text-white/50" />
                        <span className="flex-1">Cancelled — the generation was stopped.</span>
                        <button type="button" onClick={() => setStopped(false)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
                    </div>
                )}

                {error && (
                    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/[0.07] p-4 text-sm text-rose-100" data-desktop-error>
                        <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-300" />
                        <span className="flex-1">{error.message}</span>
                        {error.comfyDown && <button type="button" onClick={() => { setError(null); void loadModels(); }} className="underline underline-offset-2">Check again</button>}
                        <button type="button" onClick={() => setError(null)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
                    </div>
                )}

                {/* ─── Controls ─── */}
                {models && models.length > 0 && model && (
                    <section className="flex flex-col gap-3" data-desktop-controls>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.04] p-1" role="tablist" aria-label="Model">
                                {models.map(m => (
                                    <button key={m.modelId} type="button" role="tab" aria-selected={m.modelId === modelId} className={pill(m.modelId === modelId)} onClick={() => setModelId(m.modelId)} disabled={busy} title={m.description} data-desktop-model={m.modelId}>
                                        {m.type === 'video' ? <Film className="mr-1.5 inline h-3.5 w-3.5" /> : <ImageIcon className="mr-1.5 inline h-3.5 w-3.5" />}
                                        {m.name.replace(/\s*\(Local\)$/, '')}
                                    </button>
                                ))}
                            </div>
                            <div className="inline-flex items-center gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.04] p-1" aria-label="Shape">
                                {aspects.map(a => <button key={a} type="button" className={pill(a === aspect)} onClick={() => setAspectRatio(a)} disabled={busy}>{a}</button>)}
                            </div>
                            {isVideo ? (
                                <div className="inline-flex items-center gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.04] p-1" aria-label="Length">
                                    {MINIMAX_H3_DURATIONS.map(d => {
                                        const sec = String(parseInt(d.label, 10));
                                        return <button key={d.label} type="button" className={pill(sec === duration)} onClick={() => setDuration(sec)} disabled={busy}>{d.label}</button>;
                                    })}
                                </div>
                            ) : (
                                <div className="inline-flex items-center gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.04] p-1" aria-label="How many">
                                    {[1, 2, 4].map(n => <button key={n} type="button" className={pill(n === batchSize)} onClick={() => setBatchSize(n)} disabled={busy}>×{n}</button>)}
                                </div>
                            )}
                        </div>

                        {isVideo
                            ? <MiniMaxH3Panel h3={h3} theme={theme} aspectRatio={aspect} durationSec={duration} hasStartFrame={!!startFrame} hasEndFrame={!!endFrame} disabled={busy} onInsertTag={insertTag} />
                            : li.active && <LocalImagePanel li={li} theme={theme} aspectRatio={aspect} batchSize={batchSize} disabled={busy} onAspectRatioChange={setAspectRatio} />}

                        {isVideo && (h3.mode === 'i2v' || h3.mode === 'fl2v' || h3.mode === 'lipsync') && (
                            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-white/60">
                                {([['First picture', startFrame, setStartFrame], ...(h3.mode === 'fl2v' ? [['Last picture', endFrame, setEndFrame]] as const : [])] as const).map(([label, value, set]) => (
                                    <label key={label} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 hover:bg-white/[0.08]">
                                        <ImageIcon className="h-3.5 w-3.5" /> {value ? `${label} ✓ (change)` : `Add ${label.toLowerCase()}`}
                                        <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set(await readFileAsDataUrl(f)); e.target.value = ''; }} />
                                    </label>
                                ))}
                            </div>
                        )}

                        <div className="flex flex-col gap-2 rounded-3xl border border-white/[0.08] bg-white/[0.03] p-3 sm:flex-row sm:items-end">
                            <textarea
                                ref={promptRef}
                                value={prompt}
                                onChange={e => setPrompt(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void generate(); }}
                                rows={2}
                                placeholder={isVideo ? 'Describe the video you want…' : 'Describe the picture you want…'}
                                aria-label="Prompt"
                                className="min-h-[56px] flex-1 resize-y rounded-2xl bg-transparent px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none"
                                data-desktop-prompt
                            />
                            <button
                                type="button"
                                onClick={() => void generate()}
                                disabled={busy}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-6 py-3 text-sm font-semibold text-white shadow-[0_8px_30px_-8px_rgba(139,92,246,0.7)] hover:brightness-110 disabled:opacity-60"
                                data-desktop-generate
                            >
                                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {busy ? 'Working…' : 'Generate'}
                            </button>
                            {busy && (
                                <button
                                    type="button"
                                    onClick={() => void stop()}
                                    disabled={stopping}
                                    title="Stop this generation"
                                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-3 text-sm font-semibold text-rose-100 hover:bg-rose-500/20 disabled:opacity-60"
                                    data-desktop-stop
                                >
                                    {stopping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4 fill-current" />} {stopping ? 'Stopping…' : 'Stop'}
                                </button>
                            )}
                        </div>
                    </section>
                )}

                {/* ─── This computer's recent results ─── */}
                {results.length > 0 && (
                    <section aria-label="Recent results" data-desktop-gallery>
                        <div className="mb-2 text-xs font-medium text-white/40">Recent on this computer</div>
                        <div className="flex gap-2 overflow-x-auto pb-2">
                            {results.map(r => (
                                <button key={r.id} type="button" onClick={() => setCurrent(r)} title={r.prompt} className={`relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-xl border ${current?.id === r.id ? 'border-violet-400' : 'border-white/[0.08]'} bg-black/40`}>
                                    {r.kind === 'video'
                                        ? <video src={r.url} muted preload="metadata" className="h-full w-full object-cover" />
                                        // eslint-disable-next-line @next/next/no-img-element -- local render served from disk
                                        : <img src={r.url} alt="" loading="lazy" className="h-full w-full object-cover" />}
                                    {r.kind === 'video' && <Film className="absolute bottom-1 right-1 h-3.5 w-3.5 text-white/80" />}
                                </button>
                            ))}
                        </div>
                    </section>
                )}
            </main>

            {showSettings && (
                <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:p-8" role="dialog" aria-modal="true" aria-label="Settings" data-desktop-settings-dialog>
                    <div className="w-full max-w-3xl rounded-3xl border border-white/[0.08] bg-[#0c0a14] p-5 shadow-2xl">
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className="text-lg font-semibold">Settings</h2>
                            <button type="button" onClick={() => { setShowSettings(false); void loadModels(); }} aria-label="Close settings" className="rounded-xl p-2 text-white/60 hover:bg-white/[0.08] hover:text-white"><X className="h-4 w-4" /></button>
                        </div>
                        <div className="mb-4"><LocalProviderCard /></div>
                        <LocalSetupCard defaultOpen />
                    </div>
                </div>
            )}
        </div>
    );
}
