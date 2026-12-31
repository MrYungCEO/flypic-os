/**
 * API token helpers shared by the MCP route, the /mcp UI, and any future
 * external-API surfaces.
 *
 * Tokens are issued in the form `fp_live_<base32url>` and stored in Postgres
 * as `sha256(token)` hex strings. The cleartext is shown to the user exactly
 * once at creation time — we never have a way to recover it afterwards.
 *
 * The `prefix` column keeps the first 12 chars of the cleartext (eg
 * `fp_live_abc1`) so the UI can display a stable identifier per token without
 * leaking the secret.
 */

import crypto from 'node:crypto';

const TOKEN_PREFIX = 'fp_live_';
const TOKEN_BODY_BYTES = 24; // 24 bytes -> 32 base32 chars; ~192 bits of entropy

export interface IssuedToken {
    /** The full cleartext token. Show to the user exactly once. */
    plaintext: string;
    /** SHA-256 of the cleartext, lowercase hex. Persisted as `ApiToken.hashedToken`. */
    hashedToken: string;
    /** First 12 chars of the cleartext — safe to display. */
    prefix: string;
}

export function issueToken(): IssuedToken {
    const body = crypto.randomBytes(TOKEN_BODY_BYTES).toString('base64url');
    const plaintext = `${TOKEN_PREFIX}${body}`;
    return {
        plaintext,
        hashedToken: hashToken(plaintext),
        prefix: plaintext.slice(0, TOKEN_PREFIX.length + 4),
    };
}

export function hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
}

/** Lightweight format check before hitting the DB. */
export function looksLikeApiToken(token: string): boolean {
    return token.startsWith(TOKEN_PREFIX) && token.length > TOKEN_PREFIX.length + 16;
}
