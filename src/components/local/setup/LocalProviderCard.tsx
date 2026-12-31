'use client';

/**
 * "Connect FlyPic" — lets the user paste their own FlyPic API token (fp_live_…)
 * so this computer's ComfyUI runs their cloud jobs (local provider). The token
 * goes only to the loopback /api/local/provider route, which saves it in
 * setup.json; nothing is ever shipped with the app.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Cloud, Link2, Loader2, Power, Unplug } from 'lucide-react';

interface ProviderStatus {
    allowed: boolean;
    connected: boolean;
    enabled: boolean;
    cloudUrl: string;
    worker: { state: string; lastError?: string; completed: number; failed: number; currentJob?: { modelId: string; progress: number } } | null;
}

const STATE_LABEL: Record<string, string> = {
    stopped: 'Paused',
    connecting: 'Connecting…',
    online: 'Online — ready for jobs',
    busy: 'Rendering a job',
    unavailable: 'ComfyUI isn’t running',
    unauthorized: 'Token rejected — connect again',
    error: 'Error',
};

export function LocalProviderCard() {
    const [status, setStatus] = useState<ProviderStatus | null>(null);
    const [token, setToken] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const call = useCallback(async (method: 'GET' | 'POST' | 'DELETE', body?: unknown) => {
        const res = await fetch('/api/local/provider', {
            method,
            cache: 'no-store',
            ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
        return json as ProviderStatus;
    }, []);

    const refresh = useCallback(async () => {
        try { setStatus(await call('GET')); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    }, [call]);

    useEffect(() => {
        void refresh();
        const t = setInterval(() => void refresh(), 5000);
        return () => clearInterval(t);
    }, [refresh]);

    const act = async (fn: () => Promise<ProviderStatus>) => {
        setBusy(true);
        setError(null);
        try { setStatus(await fn()); setToken(''); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
    };

    if (status && !status.allowed) return null;
    const state = status?.worker?.state ?? (status?.connected ? 'stopped' : null);

    return (
        <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4" data-local-provider-card>
            <div className="flex items-center gap-2">
                <Cloud className="h-4 w-4 text-violet-300" />
                <h3 className="text-sm font-semibold">Connect FlyPic</h3>
                {state && <span className="ml-auto text-xs text-white/55" data-local-provider-state>{STATE_LABEL[state] ?? state}</span>}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-white/50">
                Run jobs from your flypic.ai account on this computer’s GPU. Paste your own FlyPic API token
                (<span className="font-mono">fp_live_…</span>, from <span className="font-mono">flypic.ai/mcp</span> → Connect). It is stored only on this computer.
            </p>

            {status?.connected ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-white/45">Connected to {status.cloudUrl} · {status.worker?.completed ?? 0} done · {status.worker?.failed ?? 0} failed</span>
                    <div className="ml-auto flex gap-2">
                        {state === 'stopped'
                            ? <button type="button" disabled={busy} onClick={() => void act(() => call('POST', { action: 'start' }))} className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.05] px-3 py-1.5 text-xs text-white/80 hover:bg-white/[0.09] disabled:opacity-60"><Power className="h-3.5 w-3.5" /> Start</button>
                            : <button type="button" disabled={busy} onClick={() => void act(() => call('POST', { action: 'stop' }))} className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.05] px-3 py-1.5 text-xs text-white/80 hover:bg-white/[0.09] disabled:opacity-60"><Power className="h-3.5 w-3.5" /> Pause</button>}
                        <button type="button" disabled={busy} onClick={() => void act(() => call('DELETE'))} className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.05] px-3 py-1.5 text-xs text-white/80 hover:bg-white/[0.09] disabled:opacity-60"><Unplug className="h-3.5 w-3.5" /> Disconnect</button>
                    </div>
                </div>
            ) : (
                <form className="mt-3 flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void act(() => call('POST', { action: 'connect', token: token.trim() })); }}>
                    <input
                        type="password"
                        value={token}
                        onChange={e => setToken(e.target.value)}
                        placeholder="fp_live_…"
                        autoComplete="off"
                        aria-label="FlyPic API token"
                        className="min-w-[220px] flex-1 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2 font-mono text-xs text-white placeholder:text-white/30 focus:border-violet-400/60 focus:outline-none"
                        data-local-provider-token
                    />
                    <button type="submit" disabled={busy || !token.trim()} className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50">
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />} Connect
                    </button>
                </form>
            )}
            {(error || status?.worker?.lastError) && <p role="alert" className="mt-2 text-xs text-rose-300">{error ?? status?.worker?.lastError}</p>}
        </section>
    );
}
