/**
 * Persisted desktop-setup state (server-only): where ComfyUI lives, which
 * features the user picked, and which downloads were already checksum-verified.
 *
 * Lives in the app's data folder — Electron passes its `userData` path in
 * FLYPIC_USER_DATA; a plain `next start` falls back to ~/.flypic.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FeatureId, GpuTier } from './requirements';

export interface VerifiedFile {
    size: number;
    mtimeMs: number;
    sha256: string;
}

export interface SetupState {
    version: 1;
    /** ComfyUI directory (holds models/ and custom_nodes/). */
    comfyPath?: string;
    /** Base URL of the ComfyUI server we detected (loopback only). */
    apiBase?: string;
    /** Set once the wizard finished; later launches go straight to the Studio. */
    completedAt?: number;
    tier?: GpuTier;
    features?: FeatureId[];
    /** Checksum cache keyed by path relative to comfyPath — avoids re-hashing 20 GB files. */
    verified: Record<string, VerifiedFile>;
    /** Access tokens for gated model hosts. Stays on this machine; never sent to FlyPic. */
    tokens?: { huggingface?: string; civitai?: string };
    lastRun?: { at: number; ok: boolean; installed: number; failed: number };
    /**
     * Cloud link for the local-provider worker (src/lib/local-provider): the user's
     * FlyPic API token (`fp_live_…`, sent only to `baseUrl`), the cloud URL, a stable
     * machine id, and whether the worker should run on launch.
     */
    cloud?: { token?: string; baseUrl?: string; machineId?: string; enabled?: boolean };
}

export function flypicDataDir(): string {
    return process.env.FLYPIC_USER_DATA || path.join(os.homedir(), '.flypic');
}

export function setupStatePath(): string {
    return path.join(flypicDataDir(), 'setup.json');
}

const EMPTY: SetupState = { version: 1, verified: {} };

export function readSetupState(): SetupState {
    try {
        const raw = JSON.parse(fs.readFileSync(setupStatePath(), 'utf8')) as Partial<SetupState>;
        if (!raw || typeof raw !== 'object') return { ...EMPTY };
        return { ...EMPTY, ...raw, version: 1, verified: raw.verified && typeof raw.verified === 'object' ? raw.verified : {} };
    } catch {
        // Missing or corrupt file = a fresh install.
        return { ...EMPTY };
    }
}

/** Merge a patch into the state file (atomic: write a temp file, then rename). */
export function writeSetupState(patch: Partial<SetupState>): SetupState {
    const next: SetupState = { ...readSetupState(), ...patch, version: 1 };
    const file = setupStatePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
    return next;
}

/** State as shown to the browser: tokens reduced to "is one saved". */
export function publicSetupState(state: SetupState = readSetupState()) {
    const { tokens, verified, cloud, ...rest } = state;
    return {
        ...rest,
        cloud: { connected: !!(cloud?.token || process.env.FLYPIC_CLOUD_TOKEN), baseUrl: cloud?.baseUrl, enabled: cloud?.enabled !== false },
        verifiedCount: Object.keys(verified).length,
        hasToken: { huggingface: !!(tokens?.huggingface || process.env.HF_TOKEN), civitai: !!(tokens?.civitai || process.env.CIVITAI_API_KEY) },
    };
}
