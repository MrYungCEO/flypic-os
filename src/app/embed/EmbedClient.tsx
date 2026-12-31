'use client';

/**
 * Client side of /embed.
 *
 * Session: the parent puts a one-time ticket in the URL fragment
 * (`#ticket=fpo_et_…`, never sent to any server log). We redeem it for a
 * 15-minute embed token (memory only), clear the fragment, and attach the
 * token to the studio's same-origin /api calls. Before it expires — or when
 * the page has no ticket — we ask the parent for a fresh one over postMessage.
 *
 * postMessage protocol (only with `parentOrigin`, from the signed ctx):
 *   parent → embed  { type: 'flypic:ticket', ticket }
 *                   { type: 'flypic:navigate', view: 'studio' | 'video' | 'feed' }
 *   embed → parent  { type: 'flypic:ready', user }
 *                   { type: 'flypic:need-ticket', reason }
 *                   { type: 'flypic:view', view }
 *                   { type: 'flypic:generated', url, kind, prompt }
 *                   { type: 'flypic:error', error }
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { UnifiedStudio } from '@/components/UnifiedStudio';
import { HistoryPage } from '@/components/HistoryPage';
import type { QuickAction } from '@/components/ui/PhotoViewer';
import { StaticAuthRequiredProvider } from '@/contexts/AuthRequiredContext';
import { EmbedSessionProvider, installEmbedFetch, setEmbedToken, type EmbedSession } from '@/lib/embed/EmbedSession';
import { refreshProviderReadiness } from '@/hooks/useProviderReadiness';
import { DEFAULT_THEME } from '@/lib/themes';
import { EmbedHosts } from './EmbedHosts';

type View = 'studio' | 'video' | 'feed';

export function EmbedClient({ clientId, parentOrigin, initialView }: { clientId: string; parentOrigin: string; initialView: View }) {
    const [session, setSession] = useState<EmbedSession | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [view, setView] = useState<View>(initialView);
    const [studioKey, setStudioKey] = useState(0);
    const [pendingAction, setPendingAction] = useState<QuickAction | undefined>(undefined);
    const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const post = useCallback(
        (message: Record<string, unknown>) => {
            if (window.parent && window.parent !== window) window.parent.postMessage(message, parentOrigin);
        },
        [parentOrigin],
    );

    const redeem = useCallback(
        async (ticket: string) => {
            try {
                const res = await fetch('/api/oauth/embed/session', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    credentials: 'omit',
                    body: JSON.stringify({ ticket, client_id: clientId, parent_origin: parentOrigin }),
                });
                const body = await res.json().catch(() => ({}));
                if (!res.ok || !body.access_token) throw new Error(body.error_description || body.error || `FlyPic session failed (${res.status})`);
                setEmbedToken(body.access_token);
                const first = !session;
                setSession({ user: body.user, scopes: String(body.scope || '').split(' ').filter(Boolean) });
                setError(null);
                if (first) {
                    void refreshProviderReadiness();
                    post({ type: 'flypic:ready', user: body.user });
                }
                if (refreshTimer.current) clearTimeout(refreshTimer.current);
                const ms = Math.max(30, Number(body.expires_in || 900) - 90) * 1000;
                refreshTimer.current = setTimeout(() => post({ type: 'flypic:need-ticket', reason: 'expiring' }), ms);
            } catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                setError(message);
                post({ type: 'flypic:error', error: message });
            }
        },
        [clientId, parentOrigin, post, session],
    );

    // First ticket from the fragment, then clear it.
    useEffect(() => {
        installEmbedFetch();
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const ticket = hash.get('ticket');
        if (ticket) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
            void redeem(ticket);
        } else {
            post({ type: 'flypic:need-ticket', reason: 'missing' });
        }
        return () => {
            if (refreshTimer.current) clearTimeout(refreshTimer.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== parentOrigin || event.source !== window.parent) return;
            const data = event.data as { type?: string; ticket?: string; view?: string } | null;
            if (!data || typeof data.type !== 'string') return;
            if (data.type === 'flypic:ticket' && typeof data.ticket === 'string') void redeem(data.ticket);
            if (data.type === 'flypic:navigate' && (data.view === 'studio' || data.view === 'video' || data.view === 'feed')) {
                setView(data.view);
                if (data.view !== 'feed') setStudioKey((k) => k + 1);
            }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [parentOrigin, redeem]);

    useEffect(() => {
        post({ type: 'flypic:view', view });
    }, [view, post]);

    const reuse = useCallback((action: QuickAction) => {
        setPendingAction(action);
        setView(action.type === 'start_frame' || action.type === 'end_frame' ? 'video' : 'studio');
        setStudioKey((k) => k + 1);
    }, []);

    if (!session) {
        return (
            <div className="flex h-screen items-center justify-center bg-[#050505] p-6 text-center text-sm text-neutral-400" data-testid="embed-loading">
                {error ? (
                    <div>
                        <p className="text-red-300">{error}</p>
                        <p className="mt-2 text-xs text-neutral-500">Reconnect FlyPic from your app if this keeps happening.</p>
                    </div>
                ) : (
                    'Connecting to FlyPic…'
                )}
            </div>
        );
    }

    const siteOrigin = window.location.origin;
    return (
        <EmbedSessionProvider value={session}>
            <StaticAuthRequiredProvider signedIn>
                <div className="h-screen overflow-hidden bg-[#050505] text-white" data-testid="flypic-embed" data-view={view}>
                    {view === 'feed' ? (
                        <div className="h-full overflow-y-auto pt-4">
                            <HistoryPage theme={DEFAULT_THEME} onQuickAction={reuse} />
                        </div>
                    ) : (
                        <div className="h-full">
                            <UnifiedStudio
                                key={studioKey}
                                theme={DEFAULT_THEME}
                                initialMode={view === 'video' ? 'video' : 'image'}
                                initialAction={pendingAction}
                                onImageGenerated={(img) =>
                                    post({ type: 'flypic:generated', url: img.url, kind: img.type === 'video' ? 'video' : 'image', prompt: img.prompt })
                                }
                            />
                        </div>
                    )}
                    {error && (
                        <div className="fixed bottom-3 left-1/2 z-[150] -translate-x-1/2 rounded-xl border border-red-400/30 bg-red-950/80 px-4 py-2 text-xs text-red-200">
                            {error}
                        </div>
                    )}
                </div>
                <EmbedHosts siteOrigin={siteOrigin} />
            </StaticAuthRequiredProvider>
        </EmbedSessionProvider>
    );
}
