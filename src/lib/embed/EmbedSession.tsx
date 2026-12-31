'use client';

/**
 * Embedded-studio session (flypic.ai/embed inside a connected app such as
 * InfiniBot). The session token lives only in memory; every same-origin
 * `/api/*` fetch made by the studio components gets it as a bearer header,
 * so the embed works without third-party cookies.
 */
import React, { createContext, useContext } from 'react';

export type EmbedUser = { id: string; email: string | null; plan: string; plan_label: string };

export type EmbedSession = { user: EmbedUser; scopes: string[] };

export const EmbedSessionContext = createContext<EmbedSession | null>(null);

export function useEmbedSession(): EmbedSession | null {
    return useContext(EmbedSessionContext);
}

export function EmbedSessionProvider({ value, children }: { value: EmbedSession; children: React.ReactNode }) {
    return <EmbedSessionContext.Provider value={value}>{children}</EmbedSessionContext.Provider>;
}

let currentToken: string | null = null;
let installed = false;

export function setEmbedToken(token: string | null): void {
    currentToken = token;
}

function isSameOriginApi(input: RequestInfo | URL): boolean {
    try {
        const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(raw, window.location.href);
        return url.origin === window.location.origin && url.pathname.startsWith('/api/');
    } catch {
        return false;
    }
}

/** Patch window.fetch once: add the embed bearer to same-origin /api calls. */
export function installEmbedFetch(): void {
    if (installed || typeof window === 'undefined') return;
    installed = true;
    const original = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        if (!currentToken || !isSameOriginApi(input)) return original(input, init);
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        if (!headers.has('authorization')) headers.set('authorization', `Bearer ${currentToken}`);
        return original(input, { ...init, headers, credentials: 'omit' });
    };
}
