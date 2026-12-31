'use client';

/**
 * Client state for the desktop setup wizard: the overview (detection +
 * checklist), the running setup job (followed over SSE, polling as a fallback),
 * and the handful of actions the wizard needs.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FeatureId } from '@/lib/local-models/requirements';
import type { SetupJobSnapshot, SetupOverview } from '@/lib/local-models/setup-service';

export type SetupOverviewView = SetupOverview & { logsDir: string; desktop: boolean };

/** What the Electron preload exposes (absent in a normal browser). */
export interface FlypicDesktopBridge {
    isDesktop: true;
    version: string;
    openExternal(url: string): Promise<void>;
    openLogs(): Promise<void>;
    chooseFolder(): Promise<string | null>;
}

export function desktopBridge(): FlypicDesktopBridge | null {
    if (typeof window === 'undefined') return null;
    return (window as unknown as { flypic?: FlypicDesktopBridge }).flypic ?? null;
}

const noSubscription = () => () => {};

/**
 * The bridge for rendering: null on the server and during hydration, the real
 * bridge right after — so desktop-only buttons never cause a hydration mismatch.
 */
export function useDesktopBridge(): FlypicDesktopBridge | null {
    return useSyncExternalStore(noSubscription, desktopBridge, () => null);
}

/** Open a link in the system browser (Electron) or a new tab (web). */
export function openExternal(url: string) {
    const bridge = desktopBridge();
    if (bridge) void bridge.openExternal(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(path, { cache: 'no-store', ...init });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error((body && body.error) || 'Something went wrong. Please try again.');
    return body as T;
}

export function useLocalSetup() {
    const [overview, setOverview] = useState<SetupOverviewView | null>(null);
    const [job, setJob] = useState<SetupJobSnapshot | null>(null);
    const [loading, setLoading] = useState(true);
    const [checking, setChecking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** A run was started or watched from this screen — only then is its result shown (not a stale one from last week). */
    const [watched, setWatched] = useState(false);
    const sourceRef = useRef<EventSource | null>(null);
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const featuresRef = useRef<FeatureId[] | undefined>(undefined);

    const refresh = useCallback(async (features?: FeatureId[]) => {
        if (features) featuresRef.current = features;
        setChecking(true);
        try {
            const wanted = featuresRef.current;
            const data = await api<SetupOverviewView>(`/api/local/setup/status${wanted ? `?features=${wanted.join(',')}` : ''}`);
            setOverview(data);
            setJob(data.job);
            setError(null);
            return data;
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
            return null;
        } finally {
            setLoading(false);
            setChecking(false);
        }
    }, []);

    const stopFollowing = useCallback(() => {
        sourceRef.current?.close();
        sourceRef.current = null;
        if (pollRef.current) clearInterval(pollRef.current);
        pollRef.current = null;
    }, []);

    const follow = useCallback(() => {
        stopFollowing();
        setWatched(true);
        const finish = (snap: SetupJobSnapshot) => {
            setJob(snap);
            if (snap.status !== 'running') {
                stopFollowing();
                void refresh(); // the checklist changed
            }
        };
        const poll = () => {
            if (pollRef.current) return;
            pollRef.current = setInterval(async () => {
                const data = await api<SetupOverviewView>('/api/local/setup/status').catch(() => null);
                if (data) finish(data.job);
            }, 2_000);
        };
        if (typeof EventSource === 'undefined') return poll();
        const source = new EventSource('/api/local/setup/events');
        sourceRef.current = source;
        source.addEventListener('setup', (ev) => {
            try { finish(JSON.parse((ev as MessageEvent).data)); } catch { /* ignore malformed */ }
        });
        source.onerror = () => {
            // Closed after the final snapshot, or dropped: fall back to polling while it still runs.
            source.close();
            if (sourceRef.current === source) {
                sourceRef.current = null;
                poll();
            }
        };
    }, [refresh, stopFollowing]);

    useEffect(() => {
        void refresh().then((data) => { if (data?.job.status === 'running') follow(); });
        return stopFollowing;
    }, [refresh, follow, stopFollowing]);

    const start = useCallback(async (features: FeatureId[]) => {
        setError(null);
        try {
            const { job: started } = await api<{ job: SetupJobSnapshot }>('/api/local/setup/run', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ features }),
            });
            setJob(started);
            follow();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    }, [follow]);

    const cancel = useCallback(async () => {
        await api('/api/local/setup/run', { method: 'DELETE' }).catch(() => {});
    }, []);

    const saveState = useCallback(async (patch: Record<string, unknown>) => {
        try {
            await api('/api/local/setup/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
            setError(null);
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
            return false;
        }
    }, []);

    return { overview, job, watched, loading, checking, error, refresh, start, cancel, saveState, clearError: () => setError(null) };
}

export type LocalSetupControls = ReturnType<typeof useLocalSetup>;

// ── Formatting ──────────────────────────────────────────────────────────────

export function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
    const gb = bytes / 1024 ** 3;
    if (gb >= 1) return `${gb >= 10 ? gb.toFixed(0) : gb.toFixed(1)} GB`;
    return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

export function formatSpeed(bytesPerSec: number): string {
    return bytesPerSec > 0 ? `${(bytesPerSec / 1024 ** 2).toFixed(1)} MB/s` : '—';
}

export function formatEta(sec: number | null): string {
    if (sec === null) return 'working out the time left…';
    if (sec <= 0) return 'almost done';
    if (sec < 90) return 'about a minute left';
    if (sec < 3600) return `about ${Math.round(sec / 60)} minutes left`;
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return `about ${h} h ${m} min left`;
}
