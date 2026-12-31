'use client';

/**
 * Settings → Connected apps: apps the user connected with "Connect FlyPic"
 * (OAuth), e.g. an InfiniBot gateway. Disconnect revokes the grant and every
 * token it issued, immediately.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link2, Loader2, Unplug } from 'lucide-react';
import { SCOPE_INFO, isOAuthScope } from '@/lib/oauth/scopes';

type App = {
    id: string;
    clientName: string;
    verified: boolean;
    redirectHosts: string[];
    scopes: string[];
    createdAt: string;
    lastUsedAt: string | null;
};

function when(iso: string | null): string {
    if (!iso) return 'never';
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ConnectedAppsSection() {
    const [apps, setApps] = useState<App[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const res = await fetch('/api/oauth/grants', { cache: 'no-store' });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'Could not load connected apps');
            setApps(body.apps);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const disconnect = async (app: App) => {
        if (!window.confirm(`Disconnect ${app.clientName}? It loses access to your FlyPic account right away.`)) return;
        setBusy(app.id);
        try {
            const res = await fetch(`/api/oauth/grants/${encodeURIComponent(app.id)}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Disconnect failed');
            setApps((list) => (list ?? []).filter((a) => a.id !== app.id));
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="relative group" data-testid="connected-apps">
            <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-violet-500/10 to-fuchsia-500/10 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <div className="relative p-6 rounded-2xl bg-[rgba(10,10,15,0.8)] backdrop-blur-xl border border-white/10 hover:border-violet-500/30 transition-all">
                <div className="flex items-center gap-3 mb-2">
                    <div className="p-2 rounded-xl bg-violet-500/20 border border-violet-500/30">
                        <Link2 className="w-5 h-5 text-violet-400" />
                    </div>
                    <h2 className="text-lg font-semibold text-white">Connected apps</h2>
                </div>
                <p className="mb-5 text-sm text-neutral-500">Apps you connected with “Connect FlyPic”, such as InfiniBot. They generate on your own provider keys.</p>
                {error && <p className="mb-3 text-sm text-red-400">{error}</p>}
                {apps === null && !error && (
                    <div className="flex items-center gap-2 text-sm text-neutral-500">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading…
                    </div>
                )}
                {apps && apps.length === 0 && <p className="text-sm text-neutral-500">No connected apps.</p>}
                <ul className="space-y-3">
                    {(apps ?? []).map((app) => (
                        <li key={app.id} className="flex flex-col gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-white">{app.clientName}</span>
                                    {!app.verified && <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-200 border border-amber-400/20">self-registered</span>}
                                </div>
                                <div className="mt-1 text-xs text-neutral-500 font-mono truncate">{app.redirectHosts.join(', ')}</div>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {app.scopes.map((s) => (
                                        <span key={s} className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[11px] text-neutral-300">
                                            {isOAuthScope(s) ? SCOPE_INFO[s].title : s}
                                        </span>
                                    ))}
                                </div>
                                <div className="mt-2 text-[11px] text-neutral-600">
                                    Connected {when(app.createdAt)} · last used {when(app.lastUsedAt)}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => disconnect(app)}
                                disabled={busy === app.id}
                                className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 text-sm font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                            >
                                {busy === app.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unplug className="w-4 h-4" />}
                                Disconnect
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
