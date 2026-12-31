/**
 * Signed embed context: `ctx` query param of /embed URLs.
 *
 * Minted server-side by POST /api/oauth/embed/ticket for one connected app and
 * one parent origin (an origin of that app's registered redirect URIs).
 * middleware.ts verifies it and answers /embed with
 * `Content-Security-Policy: frame-ancestors <that origin>`; without a valid
 * ctx the embed page cannot be framed at all. The embed page also reads it to
 * know which parent it may talk to over postMessage.
 *
 * Web Crypto only (no node:crypto) so it runs in middleware.
 */

export type EmbedContext = {
    /** client_id */
    c: string;
    /** allowed parent (framing) origin */
    o: string;
    /** expiry, epoch seconds */
    exp: number;
};

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(value: string): Uint8Array {
    const b64 = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

async function hmacKey(raw: Uint8Array): Promise<CryptoKey> {
    return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

async function hmac(key: Uint8Array, data: string): Promise<Uint8Array> {
    return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(key), enc.encode(data)));
}

/** Same key derivation as crypto.ts signingKey(), in Web Crypto. */
async function embedKey(): Promise<Uint8Array> {
    const explicit = process.env.OAUTH_SIGNING_SECRET?.trim();
    const base = explicit || process.env.CLERK_SECRET_KEY?.trim();
    if (!base) throw new Error('OAUTH_SIGNING_SECRET (or CLERK_SECRET_KEY) must be set');
    // Distinct label from consent signing so the two can never be swapped.
    return hmac(enc.encode(base), 'flypic-oauth-embed-ctx-v1');
}

export async function signEmbedContext(ctx: EmbedContext): Promise<string> {
    const body = b64url(enc.encode(JSON.stringify(ctx)));
    const mac = b64url(await hmac(await embedKey(), body));
    return `${body}.${mac}`;
}

export async function verifyEmbedContext(token: string | null | undefined): Promise<EmbedContext | null> {
    if (!token) return null;
    const [body, mac] = token.split('.');
    if (!body || !mac) return null;
    try {
        const expected = b64url(await hmac(await embedKey(), body));
        if (expected.length !== mac.length) return null;
        let diff = 0;
        for (let i = 0; i < mac.length; i++) diff |= mac.charCodeAt(i) ^ expected.charCodeAt(i);
        if (diff !== 0) return null;
        const ctx = JSON.parse(new TextDecoder().decode(fromB64url(body))) as EmbedContext;
        if (typeof ctx.c !== 'string' || typeof ctx.o !== 'string' || typeof ctx.exp !== 'number') return null;
        if (ctx.exp * 1000 < Date.now()) return null;
        if (!/^https?:\/\/[^\s/]+$/.test(ctx.o)) return null;
        return ctx;
    } catch {
        return null;
    }
}

/** Decode without verifying (client side, for display / postMessage target only). */
export function peekEmbedContext(token: string | null | undefined): EmbedContext | null {
    if (!token) return null;
    try {
        return JSON.parse(new TextDecoder().decode(fromB64url(token.split('.')[0] ?? ''))) as EmbedContext;
    } catch {
        return null;
    }
}
