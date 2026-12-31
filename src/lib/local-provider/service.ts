/**
 * The desktop's one local-provider worker (server-only): config, lifecycle and
 * the globalThis singleton the API route + instrumentation hook share.
 *
 * Config (env wins over the saved state, so a `flypic.env` line works too):
 *   FLYPIC_CLOUD_TOKEN     the user's FlyPic API token (`fp_live_…`, from "Connect
 *                          FlyPic" on /mcp) — the same token agents use
 *   FLYPIC_CLOUD_URL       cloud FlyPic base URL (default https://flypic.ai)
 *   FLYPIC_LOCAL_PROVIDER  "off" never starts the worker
 */

import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { appLog } from '@/lib/desktop/logger';
import { localModelsEnabled } from '../local-models/config';
import { readSetupState, writeSetupState } from '../local-models/setup-state';
import { CloudClient } from './cloud-client';
import { comfyRuntime } from './runtime';
import { LocalProviderWorker, type WorkerSnapshot } from './worker';

// VERIFY: production cloud origin the desktop should talk to.
export const DEFAULT_CLOUD_URL = 'https://flypic.ai';
const TOKEN_RE = /^fp_(live|test)_[A-Za-z0-9_-]{16,}$/;

export function localProviderAllowed(): boolean {
    const flag = (process.env.FLYPIC_LOCAL_PROVIDER || '').toLowerCase();
    return localModelsEnabled() && !(flag === 'off' || flag === '0' || flag === 'false');
}

export function isValidCloudToken(token: unknown): token is string {
    return typeof token === 'string' && TOKEN_RE.test(token.trim());
}

/** https only, except loopback (a dev cloud on localhost). */
export function normalizeCloudUrl(raw: unknown): string | null {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
        const u = new URL(raw.trim());
        const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
        if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) return null;
        return u.origin;
    } catch {
        return null;
    }
}

function config() {
    const state = readSetupState();
    const token = process.env.FLYPIC_CLOUD_TOKEN || state.cloud?.token;
    const baseUrl = normalizeCloudUrl(process.env.FLYPIC_CLOUD_URL) || state.cloud?.baseUrl || DEFAULT_CLOUD_URL;
    let machineId = state.cloud?.machineId;
    if (!machineId) {
        machineId = randomUUID();
        writeSetupState({ cloud: { ...state.cloud, machineId } });
    }
    return { token, baseUrl, machineId, enabled: state.cloud?.enabled !== false };
}

const g = globalThis as unknown as { __flypicLocalProvider?: { worker: LocalProviderWorker | null } };
const holder = g.__flypicLocalProvider ?? (g.__flypicLocalProvider = { worker: null });

export interface LocalProviderStatus {
    allowed: boolean;
    connected: boolean;
    enabled: boolean;
    cloudUrl: string;
    worker: WorkerSnapshot | null;
}

export function localProviderStatus(): LocalProviderStatus {
    const c = config();
    return { allowed: localProviderAllowed(), connected: !!c.token, enabled: c.enabled, cloudUrl: c.baseUrl, worker: holder.worker?.snapshot() ?? null };
}

export async function startLocalProvider(): Promise<LocalProviderStatus> {
    if (!localProviderAllowed()) throw new Error('The local provider is turned off on this machine');
    const c = config();
    if (!c.token) throw new Error('Connect FlyPic Desktop to your FlyPic account first');
    if (holder.worker?.running) return localProviderStatus();
    holder.worker = new LocalProviderWorker({
        cloud: new CloudClient({ baseUrl: c.baseUrl, token: c.token }),
        runtime: comfyRuntime(),
        machineId: c.machineId,
        machineName: os.hostname().slice(0, 80) || 'FlyPic Desktop',
        appVersion: process.env.FLYPIC_APP_VERSION || '0.0.0',
        log: (level, msg, data) => appLog('local-provider', level, msg, data),
    });
    holder.worker.start();
    appLog('local-provider', 'info', 'Local provider started', { cloudUrl: c.baseUrl });
    return localProviderStatus();
}

/** Stop + deregister (the app is closing, or the user paused it). Keeps the token. */
export async function stopLocalProvider(reason: 'shutdown' | 'user_disconnect' = 'shutdown'): Promise<LocalProviderStatus> {
    const worker = holder.worker;
    holder.worker = null;
    if (worker) await worker.stop(reason);
    return localProviderStatus();
}

/** Save the token (+ optional cloud URL) and (re)start the worker. */
export async function connectLocalProvider(input: { token: unknown; baseUrl?: unknown }): Promise<LocalProviderStatus> {
    if (!isValidCloudToken(input.token)) throw new Error('That doesn’t look like a FlyPic API token (fp_live_…)');
    let baseUrl: string | undefined;
    if (input.baseUrl !== undefined && input.baseUrl !== null && input.baseUrl !== '') {
        baseUrl = normalizeCloudUrl(input.baseUrl) ?? undefined;
        if (!baseUrl) throw new Error('The FlyPic URL must be https');
    }
    await stopLocalProvider('user_disconnect');
    const state = readSetupState();
    writeSetupState({ cloud: { ...state.cloud, token: input.token.trim(), ...(baseUrl ? { baseUrl } : {}), enabled: true } });
    return startLocalProvider();
}

/** Forget the token and deregister. */
export async function disconnectLocalProvider(): Promise<LocalProviderStatus> {
    await stopLocalProvider('user_disconnect');
    const state = readSetupState();
    writeSetupState({ cloud: { machineId: state.cloud?.machineId, baseUrl: state.cloud?.baseUrl, enabled: false } });
    return localProviderStatus();
}

/** Called once at server start (instrumentation.ts): resume if the user connected before. */
export function autoStartLocalProvider(): void {
    try {
        const c = config();
        if (!localProviderAllowed() || !c.token || !c.enabled) return;
        void startLocalProvider().catch(err => appLog('local-provider', 'warn', 'Auto-start failed', { error: String(err) }));
    } catch (err) {
        appLog('local-provider', 'warn', 'Auto-start skipped', { error: String(err) });
    }
}
