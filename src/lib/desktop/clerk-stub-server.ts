/**
 * Inert stand-in for `@clerk/nextjs/server` in LOCAL-ONLY desktop builds — see
 * clerk-stub.tsx. Everyone is signed out; anything that truly needs Clerk fails
 * with a clear message instead of a missing-key crash.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { CLOUD_UNAVAILABLE_MESSAGE } from './mode';

const unavailable = (): never => {
    throw new Error(CLOUD_UNAVAILABLE_MESSAGE);
};

export async function auth() {
    return {
        userId: null,
        sessionId: null,
        orgId: null,
        sessionClaims: null,
        getToken: async () => null,
        protect: unavailable,
        redirectToSignIn: unavailable,
    };
}

export async function currentUser() {
    return null;
}

export async function clerkClient() {
    return new Proxy({}, { get: unavailable }) as never;
}

/** The desktop middleware never reaches Clerk in a local-only build; kept so the module shape matches. */
export function clerkMiddleware() {
    return () => NextResponse.next();
}

export function createRouteMatcher(patterns: string[]) {
    const regexes = patterns.map(p => new RegExp(`^${p}$`));
    return (req: NextRequest) => regexes.some(r => r.test(req.nextUrl.pathname));
}

export type WebhookEvent = { type: string; data: Record<string, unknown> };
