/**
 * Local model backend configuration (server-only).
 *
 * Local generation is driven by a ComfyUI server running next to the Next.js
 * process. The URL comes from env only — never from a request — so the routes
 * can't be used to reach arbitrary hosts.
 *
 *   COMFYUI_URL            default: the server the desktop setup detected
 *                          (setup state), else http://127.0.0.1:8188
 *   FLYPIC_LOCAL_MODELS    "off" disables every local route + hides local models; "on"
 *                          forces them on. Unset → on in the desktop app and in dev, OFF
 *                          on the hosted web (no ComfyUI next to flypic.ai's servers).
 *   FLYPIC_LOCAL_STORAGE   "auto" (default: Vercel Blob when a token is set,
 *                          otherwise disk) | "blob" | "disk"
 *   FLYPIC_LOCAL_OUTPUT_DIR  disk storage root (default <cwd>/.local-generations)
 */

import path from 'node:path';
import { flypicDataDir, readSetupState } from './setup-state';

export function localModelsEnabled(): boolean {
    const flag = (process.env.FLYPIC_LOCAL_MODELS || '').toLowerCase();
    if (flag === 'off' || flag === '0' || flag === 'false') return false;
    if (flag === 'on' || flag === '1' || flag === 'true') return true;
    return process.env.FLYPIC_DESKTOP === '1' || process.env.NODE_ENV !== 'production';
}

let detectedBase: { at: number; url: string | undefined } | null = null;

/** The loopback URL the detector saved (ComfyUI Desktop listens on 8000, not 8188). Re-read every 5 s. */
function detectedComfyUrl(): string | undefined {
    if (!detectedBase || Date.now() - detectedBase.at > 5_000) {
        detectedBase = { at: Date.now(), url: readSetupState().apiBase };
    }
    return detectedBase.url;
}

export function comfyUrl(): string {
    return (process.env.COMFYUI_URL || detectedComfyUrl() || 'http://127.0.0.1:8188').replace(/\/+$/, '');
}

export function comfyWsUrl(clientId: string): string {
    const u = new URL(comfyUrl());
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.pathname = '/ws';
    u.search = `?clientId=${encodeURIComponent(clientId)}`;
    return u.toString();
}

export type LocalStorageMode = 'blob' | 'disk';

export function localStorageMode(): LocalStorageMode {
    const mode = (process.env.FLYPIC_LOCAL_STORAGE || 'auto').toLowerCase();
    if (mode === 'disk') return 'disk';
    if (mode === 'blob') return 'blob';
    return process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : 'disk';
}

export function localOutputDir(): string {
    if (process.env.FLYPIC_LOCAL_OUTPUT_DIR) return process.env.FLYPIC_LOCAL_OUTPUT_DIR;
    // The desktop app's install folder is read-only: keep renders in its data folder.
    if (process.env.FLYPIC_DESKTOP === '1') return path.join(flypicDataDir(), 'generations');
    return path.join(process.cwd(), '.local-generations');
}
