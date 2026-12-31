/**
 * Guards for the desktop setup routes (server-only).
 *
 * These routes write into the user's ComfyUI folder and download many GB, so
 * they answer only (a) where setup is enabled — the desktop app or a dev
 * server, never the hosted site — and (b) to the app's own pages on this
 * machine: a loopback host, and no foreign `Origin`.
 */

import { NextResponse } from 'next/server';
import { localModelsEnabled } from './config';
import { localSetupEnabled } from './setup-service';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function hostname(host: string | null): string {
    if (!host) return '';
    if (host.startsWith('[')) return host.slice(0, host.indexOf(']') + 1);
    return host.split(':')[0];
}

export function setupGuard(req: Request): NextResponse | null {
    if (!localModelsEnabled() || !localSetupEnabled()) {
        return NextResponse.json({ error: 'Local setup is not available on this server' }, { status: 404 });
    }
    const host = req.headers.get('host');
    if (!LOOPBACK.has(hostname(host))) {
        return NextResponse.json({ error: 'Setup can only be run from this computer' }, { status: 403 });
    }
    // A page on another site must not be able to drive the installer through the user's browser.
    const origin = req.headers.get('origin');
    if (origin) {
        let originHost = '';
        try { originHost = new URL(origin).host; } catch { /* malformed → rejected below */ }
        if (originHost !== host) return NextResponse.json({ error: 'Cross-site request refused' }, { status: 403 });
    }
    if (req.headers.get('sec-fetch-site') === 'cross-site') {
        return NextResponse.json({ error: 'Cross-site request refused' }, { status: 403 });
    }
    return null;
}

export function setupErrorResponse(err: unknown): NextResponse {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Setup failed' }, { status: 500 });
}
