'use client';

/**
 * Persistent "generating" cards for durable provider jobs (long video /
 * motion transfer). Bound to the server Job row, not to the request that
 * started it: they come back after a reload, on another tab or device
 * (GET /api/jobs?active=1), and poll GET /api/jobs/:id until the job is
 * terminal — there is no client-side give-up.
 */

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, X } from 'lucide-react';

export interface ProviderJobView {
    id: string;
    state: 'processing' | 'succeeded' | 'failed';
    status: string;
    provider: string;
    kind: string;
    modelId: string;
    label: string | null;
    requestId: string | null;
    providerStatus: string | null;
    attempts: number;
    retriedOnce: boolean;
    resultUrl: string | null;
    error: string | null;
    errorCode: string | null;
    note: string | null;
    createdAt: string;
    finishedAt: string | null;
    elapsedSec: number;
    typicalSec: number;
    maxAgeSec: number;
}

// ── tracked-job store (localStorage + in-tab events) ───────────────────────

const STORE_KEY = 'flypic_provider_jobs_v1';
const DISMISSED_KEY = 'flypic_provider_jobs_dismissed_v1';
const POLL_MS = 5_000;

type Tracked = { id: string; kind: string; label?: string; startedAt: number };
const listeners = new Set<() => void>();
/** Ids started from this page session — their completion swaps the result into view. */
const startedHere = new Set<string>();

function read<T>(key: string, fallback: T): T {
    if (typeof window === 'undefined') return fallback;
    try { return JSON.parse(window.localStorage.getItem(key) || '') as T; } catch { return fallback; }
}
function write(key: string, value: unknown) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}
let snapshot: Tracked[] = [];
function refreshSnapshot() {
    snapshot = read<Tracked[]>(STORE_KEY, []);
    listeners.forEach((l) => l());
}

/** Call right after a route returns `{ jobId }` so the card appears at once. */
export function trackProviderJob(jobId: string, meta: { kind: string; label?: string }) {
    startedHere.add(jobId);
    const list = read<Tracked[]>(STORE_KEY, []).filter((t) => t.id !== jobId);
    list.unshift({ id: jobId, kind: meta.kind, label: meta.label, startedAt: Date.now() });
    write(STORE_KEY, list.slice(0, 20));
    refreshSnapshot();
}

function untrack(jobId: string) {
    write(STORE_KEY, read<Tracked[]>(STORE_KEY, []).filter((t) => t.id !== jobId));
    const dismissed = read<string[]>(DISMISSED_KEY, []);
    write(DISMISSED_KEY, [jobId, ...dismissed.filter((d) => d !== jobId)].slice(0, 100));
    refreshSnapshot();
}

function subscribe(l: () => void) {
    listeners.add(l);
    const onStorage = (e: StorageEvent) => { if (e.key === STORE_KEY) refreshSnapshot(); };
    window.addEventListener('storage', onStorage);
    if (listeners.size === 1) refreshSnapshot();
    return () => { listeners.delete(l); window.removeEventListener('storage', onStorage); };
}

// ── formatting ─────────────────────────────────────────────────────────────

function mmss(sec: number) {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
}
function typical(sec: number) {
    return sec >= 90 ? `usually ~${Math.round(sec / 60)} min` : `usually ~${sec}s`;
}
function providerName(p: string) {
    return p === 'higgsfield' ? 'Higgsfield' : p === 'replicate' ? 'Replicate' : p;
}

// ── component ──────────────────────────────────────────────────────────────

export interface ProviderJobCardsProps {
    /** Job kinds to show, e.g. ['video', 'motion-transfer']. */
    kinds: string[];
    /** A job finished successfully (fires once per job per page session). `startedHere` = submitted from this page. */
    onCompleted?: (job: ProviderJobView, startedHere: boolean) => void;
    className?: string;
}

export function ProviderJobCards({ kinds, onCompleted, className }: ProviderJobCardsProps) {
    const tracked = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
    const [jobs, setJobs] = useState<Record<string, ProviderJobView>>({});
    const [now, setNow] = useState(() => Date.now());
    const [serverIds, setServerIds] = useState<string[]>([]);
    const notified = useRef(new Set<string>());
    const onCompletedRef = useRef(onCompleted);
    onCompletedRef.current = onCompleted;
    const kindsKey = kinds.join(',');

    // Jobs the server knows about (survives reloads / other devices).
    useEffect(() => {
        let cancelled = false;
        fetch(`/api/jobs?active=1&kinds=${encodeURIComponent(kindsKey)}`, { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (cancelled || !data?.jobs) return;
                const dismissed = new Set(read<string[]>(DISMISSED_KEY, []));
                const mine = new Set(read<Tracked[]>(STORE_KEY, []).map((t) => t.id));
                // In-flight jobs from anywhere (other tab / device); finished ones only if this
                // browser started them — their result is already in the feed otherwise.
                const list = (data.jobs as ProviderJobView[]).filter((j) => !dismissed.has(j.id) && (j.state === 'processing' || mine.has(j.id)));
                setJobs((prev) => {
                    const next = { ...prev };
                    for (const j of list) {
                        next[j.id] = j;
                        // A job already finished when we loaded: show it, don't re-fire onCompleted.
                        if (j.state !== 'processing') notified.current.add(j.id);
                    }
                    return next;
                });
                setServerIds(list.map((j) => j.id));
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [kindsKey]);

    const ids = Array.from(new Set([
        ...tracked.filter((t) => kinds.includes(t.kind)).map((t) => t.id),
        ...serverIds,
    ]));
    const idsKey = ids.join(',');

    const poll = useCallback(async (id: string) => {
        try {
            const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, { cache: 'no-store' });
            if (res.status === 404) { untrack(id); return; }
            if (!res.ok) return; // transient — try again next tick
            const data = await res.json();
            const view: ProviderJobView | undefined = data?.providerJob;
            if (!view) return;
            setJobs((prev) => ({ ...prev, [id]: view }));
        } catch {
            // offline / deploy in progress — keep polling
        }
    }, []);

    // Poll every non-terminal job until it is done. No give-up.
    const idsRef = useRef<string[]>([]);
    const jobsRef = useRef(jobs);
    idsRef.current = ids;
    jobsRef.current = jobs;
    const activeIds = () => idsRef.current.filter((id) => !jobsRef.current[id] || jobsRef.current[id].state === 'processing');
    useEffect(() => {
        // New id (just submitted / found on the server): fetch it right away.
        activeIds().filter((id) => !jobsRef.current[id]).forEach(poll);
    }, [idsKey, poll]);
    useEffect(() => {
        let busy = false;
        const t = setInterval(async () => {
            if (busy) return;
            busy = true;
            try { await Promise.all(activeIds().map(poll)); } finally { busy = false; }
        }, POLL_MS);
        return () => clearInterval(t);
    }, [poll]);

    // Ticking elapsed clock.
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);

    // Fire onCompleted once per job.
    useEffect(() => {
        for (const id of ids) {
            const j = jobs[id];
            if (!j) continue;
            if (j.state === 'succeeded' && !notified.current.has(id)) {
                notified.current.add(id);
                onCompletedRef.current?.(j, startedHere.has(id));
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` is derived; idsKey tracks it
    }, [jobs, idsKey]);

    const dismiss = (id: string) => {
        untrack(id);
        setServerIds((s) => s.filter((x) => x !== id));
        setJobs((prev) => { const n = { ...prev }; delete n[id]; return n; });
    };

    const MAX_CARDS = 4;
    const visible = ids
        .map((id) => ({ id, job: jobs[id], meta: tracked.find((t) => t.id === id) }))
        .filter((x) => x.job || x.meta)
        .sort((a, b) => Date.parse(b.job?.createdAt ?? '') - Date.parse(a.job?.createdAt ?? '') || 0)
        .slice(0, MAX_CARDS);
    if (!visible.length) return null;

    return (
        <div className={`flex flex-col gap-2 text-left w-[min(28rem,calc(100vw-1.5rem))] ${className ?? ''}`} data-testid="provider-job-cards">
            {visible.map(({ id, job, meta }) => {
                const label = job?.label ?? meta?.label ?? 'Video';
                const state = job?.state ?? 'processing';
                const elapsed = job
                    ? state === 'processing' ? (now - Date.parse(job.createdAt)) / 1000 : job.elapsedSec
                    : (now - (meta?.startedAt ?? now)) / 1000;
                return (
                    <div
                        key={id}
                        data-testid="provider-job-card"
                        data-job-id={id}
                        data-state={state}
                        role="status"
                        aria-live="polite"
                        className={`relative flex items-start gap-3 px-4 py-3 rounded-2xl backdrop-blur-2xl border shadow-2xl ${
                            state === 'failed'
                                ? 'bg-red-950/60 border-red-500/30 shadow-red-500/10'
                                : state === 'succeeded'
                                    ? 'bg-black/60 border-emerald-400/25 shadow-emerald-500/10'
                                    : 'bg-black/60 border-white/10 shadow-purple-500/20'
                        }`}
                    >
                        <div className="mt-0.5 shrink-0">
                            {state === 'processing' && <Loader2 className="w-5 h-5 text-purple-400 animate-spin" strokeWidth={2} />}
                            {state === 'succeeded' && <CheckCircle2 className="w-5 h-5 text-emerald-400" strokeWidth={2} />}
                            {state === 'failed' && <AlertCircle className="w-5 h-5 text-red-400" strokeWidth={2} />}
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-white font-medium text-sm truncate max-w-[14rem]">{label}</span>
                                {job?.retriedOnce && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/25 text-[10px] text-amber-300" title="The provider reported a generic failure, so we resubmitted once. You may see two runs on your provider account.">
                                        <RotateCcw className="w-3 h-3" /> retried once
                                    </span>
                                )}
                            </div>
                            {state === 'processing' && (
                                <p className="text-xs text-purple-200/70 mt-0.5">
                                    Generating · <span className="tabular-nums">{mmss(elapsed)}</span>
                                    {job ? ` · ${typical(job.typicalSec)}` : ''}
                                    {job?.providerStatus ? ` · ${providerName(job.provider)}: ${job.providerStatus.replace(/_/g, ' ')}` : ''}
                                </p>
                            )}
                            {state === 'processing' && (
                                <p className="text-[11px] text-white/40 mt-0.5">Safe to leave or reload — it lands in your feed when done.</p>
                            )}
                            {state === 'processing' && job?.note && (
                                <p className="text-[11px] text-amber-300/80 mt-1 break-words">{job.note}</p>
                            )}
                            {state === 'succeeded' && (
                                <p className="text-xs text-emerald-300/80 mt-0.5">Done in {mmss(elapsed)} · saved to your feed</p>
                            )}
                            {state === 'failed' && (
                                <p className="text-xs text-red-200/90 mt-0.5 break-words" data-testid="provider-job-error">
                                    {job?.error ?? 'Generation failed'}
                                </p>
                            )}
                        </div>
                        {state === 'succeeded' && job?.resultUrl && (
                            <video src={job.resultUrl} className="w-14 h-14 rounded-lg object-cover border border-white/10 shrink-0" muted loop autoPlay playsInline />
                        )}
                        {state !== 'processing' && (
                            <button onClick={() => dismiss(id)} aria-label="Dismiss" className="shrink-0 p-1 rounded-md text-white/50 hover:text-white hover:bg-white/10">
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

export default ProviderJobCards;
