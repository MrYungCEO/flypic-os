import { NextResponse } from 'next/server';
import { OAuthError } from './store';

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };

/** Accepts application/x-www-form-urlencoded (RFC 6749) and JSON bodies. */
export async function readParams(req: Request): Promise<Record<string, string>> {
    const type = req.headers.get('content-type') || '';
    if (type.includes('application/json')) {
        const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        return Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
    }
    const text = await req.text();
    return Object.fromEntries(new URLSearchParams(text));
}

export function oauthJson(body: unknown, status = 200, extra: Record<string, string> = {}) {
    return NextResponse.json(body, { status, headers: { ...NO_STORE, ...extra } });
}

export function oauthError(error: unknown) {
    if (error instanceof OAuthError) {
        return oauthJson(error.toJSON(), error.status, error.status === 401 ? { 'WWW-Authenticate': `Bearer error="${error.error}"` } : {});
    }
    console.error('[oauth] unexpected error:', (error as Error)?.message);
    return oauthJson({ error: 'server_error', error_description: 'Something went wrong on FlyPic. Try again.' }, 500);
}

export function bearerOf(req: Request): string | null {
    const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
    return m ? m[1].trim() : null;
}
