import crypto from 'node:crypto';

/** Opaque secret prefixes — also how request-auth tells token kinds apart. */
export const PREFIX = {
    client: 'fpc_',
    code: 'fpo_code_',
    access: 'fpo_at_',
    refresh: 'fpo_rt_',
    embedTicket: 'fpo_et_',
    embed: 'fpo_es_',
} as const;

export function randomSecret(prefix: string, bytes = 32): string {
    return `${prefix}${crypto.randomBytes(bytes).toString('base64url')}`;
}

export function sha256Hex(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
    const ab = Buffer.from(a);
    const bb = Buffer.from(b);
    return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** RFC 7636 code_verifier: 43–128 chars of [A-Z a-z 0-9 - . _ ~]. */
export function isValidCodeVerifier(verifier: unknown): verifier is string {
    return typeof verifier === 'string' && /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier);
}

/** S256 code_challenge is base64url(sha256(verifier)) — 43 chars, no padding. */
export function isValidCodeChallenge(challenge: unknown): challenge is string {
    return typeof challenge === 'string' && /^[A-Za-z0-9\-_]{43}$/.test(challenge);
}

export function s256Challenge(verifier: string): string {
    return crypto.createHash('sha256').update(verifier).digest('base64url');
}

export function verifyPkce(verifier: string, challenge: string): boolean {
    return isValidCodeVerifier(verifier) && timingSafeEqualStr(s256Challenge(verifier), challenge);
}

/**
 * Key for signing consent forms. OAUTH_SIGNING_SECRET when set; otherwise
 * derived from CLERK_SECRET_KEY so no extra deploy secret is required.
 */
function signingKey(): Buffer {
    const explicit = process.env.OAUTH_SIGNING_SECRET?.trim();
    if (explicit) return Buffer.from(explicit);
    const base = process.env.CLERK_SECRET_KEY?.trim();
    if (!base) throw new Error('OAUTH_SIGNING_SECRET (or CLERK_SECRET_KEY) must be set for OAuth consent');
    return crypto.createHmac('sha256', base).update('flypic-oauth-consent-v1').digest();
}

/** Sign a JSON payload (base64url(payload).base64url(hmac)). */
export function signPayload(payload: Record<string, unknown>): string {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const mac = crypto.createHmac('sha256', signingKey()).update(body).digest('base64url');
    return `${body}.${mac}`;
}

export function verifyPayload<T extends Record<string, unknown>>(token: unknown): T | null {
    if (typeof token !== 'string') return null;
    const [body, mac] = token.split('.');
    if (!body || !mac) return null;
    const expected = crypto.createHmac('sha256', signingKey()).update(body).digest('base64url');
    if (!timingSafeEqualStr(mac, expected)) return null;
    try {
        return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    } catch {
        return null;
    }
}
