'use client';

/**
 * One shared poller for GET /api/local/gpu-status, used by the top-bar GPU pill and
 * the local progress overlay. It polls every 2 s while the tab is visible and
 * at least one component is subscribed, pauses when hidden, and backs off on
 * errors (4 → 8 → … → 30 s). It also tracks the server clock offset, so
 * elapsed timers use server-side job timestamps no matter when the page loaded.
 */

import { useSyncExternalStore } from 'react';
import type { LocalGpuStatus } from '@/lib/local-models/gpu-shared';

const POLL_MS = 2_000;
const MAX_BACKOFF_MS = 30_000;
/** Show the pill as errored if the last good sample is older than this. */
const STALE_MS = 12_000;

export interface LocalGpuStore {
    status: LocalGpuStatus | null;
    /** The server answered with the local backend disabled (404) — hide everything. */
    disabled: boolean;
    /** Ever got a reachable answer this session (the pill only appears after that). */
    everReachable: boolean;
    /** Last poll failed (network / 5xx) — status may be stale. */
    failing: boolean;
    lastOkAt: number;
    /** serverTime − clientTime, ms. */
    clockOffset: number;
    /** Polls have been failing for a while — show the pill as errored. */
    stale: boolean;
}

let state: LocalGpuStore = { status: null, disabled: false, everReachable: false, failing: false, lastOkAt: 0, clockOffset: 0, stale: false };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight = false;
let errors = 0;
let offsetRtt = Infinity;

function emit(next: Partial<LocalGpuStore>) {
    state = { ...state, ...next };
    state.stale = state.everReachable && state.failing && Date.now() - state.lastOkAt > STALE_MS;
    listeners.forEach(l => l());
}

function schedule(ms: number) {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!listeners.size || state.disabled) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    timer = setTimeout(() => void poll(), ms);
}

async function poll() {
    timer = null;
    if (inflight || !listeners.size) return;
    inflight = true;
    const t0 = Date.now();
    try {
        const res = await fetch('/api/local/gpu-status', { cache: 'no-store' });
        const t1 = Date.now();
        if (res.status === 404) {
            emit({ disabled: true, status: null });
            return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const status = (await res.json()) as LocalGpuStatus;
        // Keep the offset from the quickest round trip seen (least network noise),
        // refreshed slowly so a changed clock is picked up.
        const rtt = t1 - t0;
        offsetRtt *= 1.05;
        const clockOffset = rtt <= offsetRtt ? status.serverTime - (t0 + rtt / 2) : state.clockOffset;
        if (rtt <= offsetRtt) offsetRtt = rtt;
        errors = 0;
        emit({
            status,
            failing: false,
            lastOkAt: Date.now(),
            clockOffset,
            everReachable: state.everReachable || status.reachable,
        });
    } catch {
        errors += 1;
        emit({ failing: true });
    } finally {
        inflight = false;
        schedule(errors ? Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** errors) : POLL_MS);
    }
}

function onVisibility() {
    if (document.visibilityState === 'visible') {
        errors = 0;
        schedule(0);
    } else if (timer) {
        clearTimeout(timer);
        timer = null;
    }
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    if (listeners.size === 1) {
        document.addEventListener('visibilitychange', onVisibility);
        schedule(0);
    }
    return () => {
        listeners.delete(listener);
        if (!listeners.size) {
            document.removeEventListener('visibilitychange', onVisibility);
            if (timer) clearTimeout(timer);
            timer = null;
        }
    };
}

const getSnapshot = () => state;
const getServerSnapshot = () => state;

export function useLocalGpuStatus(): LocalGpuStore {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Current time on the server's clock (for job timers). */
export function serverNow(): number {
    return Date.now() + state.clockOffset;
}

/** Ask for a fresh sample now (e.g. right after queueing a job). */
export function refreshLocalGpuStatus() {
    if (listeners.size) schedule(0);
}
