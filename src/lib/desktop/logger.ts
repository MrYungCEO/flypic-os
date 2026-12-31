/**
 * Structured app log (server-only): one JSON object per line in
 * `<data dir>/logs/flypic-YYYY-MM-DD.log`. The Electron shell writes its own
 * lines to the same folder, and "Open logs" in the app reveals it.
 *
 * Logging must never break a request, so every failure is swallowed.
 */

import fs from 'node:fs';
import path from 'node:path';
import { flypicDataDir } from '@/lib/local-models/setup-state';

export type LogLevel = 'info' | 'warn' | 'error';

export function logsDir(): string {
    return path.join(flypicDataDir(), 'logs');
}

const KEEP_DAYS = 14;
let pruned = false;

function prune(dir: string) {
    if (pruned) return;
    pruned = true;
    try {
        const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
        for (const name of fs.readdirSync(dir)) {
            if (!/^flypic.*\.log$/.test(name)) continue;
            const file = path.join(dir, name);
            if (fs.statSync(file).mtimeMs < cutoff) fs.unlinkSync(file);
        }
    } catch { /* best effort */ }
}

export function appLog(scope: string, level: LogLevel, message: string, data?: Record<string, unknown>): void {
    try {
        const dir = logsDir();
        fs.mkdirSync(dir, { recursive: true });
        prune(dir);
        const now = new Date();
        const line = JSON.stringify({ t: now.toISOString(), level, scope, msg: message, ...(data ? { data } : {}) });
        fs.appendFileSync(path.join(dir, `flypic-${now.toISOString().slice(0, 10)}.log`), `${line}\n`);
    } catch { /* never throw from logging */ }
    if (level === 'error') console.error(`[${scope}] ${message}`, data ?? '');
}
