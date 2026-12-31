/**
 * Offline RS256 Suite JWT verifier for KinglyVault / InfiniBot tokens.
 *
 * Allows desktop & web FlyPic instances to recognize Suite Pro entitlements
 * completely offline using a pinned RS256 public key (no live network call),
 * while keeping existing Clerk/Whop subscribers 100% grandfathered.
 *
 * Contract:
 *   - Algorithm: RS256 only (`alg === 'RS256'`; rejects `none`, `HS256`, etc.)
 *   - Issuer (`iss`): `"kinglyvault"` (default)
 *   - Audience (`aud`): `"flypic"` or string[] containing `"flypic"`
 *   - Pro entitlement granted when ANY of:
 *       * `suite_pro === true`
 *       * `flypic_pro === true`
 *       * `entitlements` includes `"suite_pro"` or `"flypic_pro"`
 *       * `plan` (case-insensitive) is one of `ceo`, `pro`, `agency`, `vip`
 */

import { verify as cryptoVerify } from 'node:crypto';
import { getUserPlan, PLAN_TIERS, type PlanTier, type PlanUser } from './features';

export const SUITE_JWT_DEFAULT_ISSUER = 'kinglyvault';
export const SUITE_JWT_DEFAULT_AUDIENCE = 'flypic';
export const SUITE_KNOWN_AUDIENCES = new Set(['infinibot', 'flypic', 'robovoice']);
export const SUITE_PRO_PLANS = new Set(['ceo', 'pro', 'agency', 'vip']);

/**
 * Built-in KinglyVault RS256 verification public keys (matching InfiniBot's
 * `src/plugins/entitlements/kinglyvault-key.ts` and KinglyVault's
 * `src/lib/billing/license-keys.ts`) so offline Suite Pro verification works
 * out of the box on desktop installs without manual env setup.
 */
export const EMBEDDED_KINGLYVAULT_PUBLIC_KEYS: readonly string[] = [
    `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAsif1DZdTKWu1Vc9avvrO
C5Ubro4pdHB3F7kVd6aZpIuc7VvUVd7rvCAznDc3XxaCmKzBsTEqegrQeTnctoG3
HyX0ulPwK4l//r8BF5hLVv6szrwXmgEsy6b1RQlr8+F8uYgHljG9hxcWwXwSmtAX
zjPB/HNZQ+b1ZhvGJKjklkM7cKQSi5cRlXbICbQah7M30wK0DjZRFjwOvwUQw0mZ
odPWmO+1cSgWzCGE5qh6JYSMxJzJ+WKf7rOhvVTu/KJV/czjIXkYB9AKL30xdo5V
20nlyrZo15a7g7ETaf1XwOAOK2FGzPxJtytIs6tomdtVQnjwcqLL+je9O1coqVIz
TQIDAQAB
-----END PUBLIC KEY-----`,
    `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAupnHF9S7O+j8UWoz7rSp
DDDw1aXkQ4lUUgZfdPe2pVKjHKe0+NuiiuuGbXk2aU6vVKb6IdY3rIAgdJVBuZFf
FoFDg7BuAyPFCKm3TQdA50QUIpPCnT55xR+ggIPvDByjhRr5p8NO383+YBLpupgm
8ezqqjGAkUvqhhs1rf3110Y1w3IjfXMQFNurxwGZoJiJffUazts3I7NZjtg2g2Tg
BmKbBXYJCxb6kcUPunKlfinoPGEl4E3Gd9S18dstfaUGTz10AfhvxBqBg5fSA/q6
oiecokoSpAhnHZYbgYN20RQAmwSKWuy80/QMb8q9z279lYK1fXPp73hpis59qXVo
BQIDAQAB
-----END PUBLIC KEY-----`,
];

export interface SuiteJwtClaims {
    iss?: string;
    sub?: string;
    aud?: string | string[];
    suiteApps?: string[];
    suiteClaims?: string[];
    suiteTier?: string;
    exp?: number;
    nbf?: number;
    iat?: number;
    jti?: string;
    plan?: string;
    suite_pro?: boolean;
    flypic_pro?: boolean;
    entitlements?: string[];
    features?: string[];
    [key: string]: unknown;
}

export interface SuiteJwtVerifyOptions {
    /** RSA public key PEM. Falls back to KINGLYVAULT_SUITE_JWT_PUBLIC_KEY / SUITE_JWT_PUBLIC_KEY. */
    publicKeyPem?: string | null;
    /** Expected `iss` claim (default `"kinglyvault"`). */
    expectedIssuer?: string;
    /** Expected `aud` claim (default `"flypic"`). */
    expectedAudience?: string;
    /** Current time in ms (for deterministic testing; defaults to Date.now()). */
    nowMs?: number;
    /** Clock skew tolerance in seconds (default 30). */
    clockSkewSec?: number;
}

export type SuiteJwtVerifyErrorCode =
    | 'missing_public_key'
    | 'malformed_token'
    | 'unsupported_alg'
    | 'invalid_signature'
    | 'invalid_issuer'
    | 'invalid_audience'
    | 'missing_exp'
    | 'token_expired'
    | 'token_not_active';

export type SuiteJwtVerifyResult =
    | { ok: true; claims: SuiteJwtClaims; plan: PlanTier; grantsPro: boolean }
    | { ok: false; code: SuiteJwtVerifyErrorCode; error: string };

function decodeBase64UrlJson<T>(segment: string): T | null {
    if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
    try {
        const json = Buffer.from(segment, 'base64url').toString('utf8');
        const parsed = JSON.parse(json) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        return parsed as T;
    } catch {
        return null;
    }
}

function normalizePem(raw: string | null | undefined): string | null {
    if (!raw || !raw.trim()) return null;
    return raw.trim().replace(/\\n/g, '\n');
}

function audienceMatches(aud: unknown, suiteApps: unknown, expected: string): boolean {
    if (typeof aud === 'string') {
        if (aud === expected) return true;
        if (SUITE_KNOWN_AUDIENCES.has(aud) && Array.isArray(suiteApps) && suiteApps.includes(expected)) {
            return true;
        }
        return false;
    }
    if (Array.isArray(aud)) {
        if (aud.some((item) => item === expected)) return true;
        if (aud.some((item) => typeof item === 'string' && SUITE_KNOWN_AUDIENCES.has(item)) && Array.isArray(suiteApps) && suiteApps.includes(expected)) {
            return true;
        }
    }
    return false;
}

/** Determine whether verified Suite JWT claims grant FlyPic Pro. */
export function suiteClaimsGrantPro(claims: SuiteJwtClaims): boolean {
    if (claims.suite_pro === true || claims.flypic_pro === true) return true;
    const claimLists = [claims.entitlements, claims.suiteClaims, claims.features];
    for (const list of claimLists) {
        if (Array.isArray(list) && list.some((e) => e === 'suite_pro' || e === 'flypic_pro' || e === 'agency')) {
            return true;
        }
    }
    if (typeof claims.suiteTier === 'string' && ['suite_pro', 'pro', 'agency'].includes(claims.suiteTier.trim().toLowerCase())) {
        return true;
    }
    if (typeof claims.plan === 'string' && SUITE_PRO_PLANS.has(claims.plan.trim().toLowerCase())) {
        return true;
    }
    return false;
}

/** Verify an RS256 Suite JWT completely offline against the pinned public key(s). */
export function verifySuiteJwt(token: string | null | undefined, options: SuiteJwtVerifyOptions = {}): SuiteJwtVerifyResult {
    let candidatePems: string[];
    if (options.publicKeyPem !== undefined) {
        const explicit = normalizePem(options.publicKeyPem);
        candidatePems = explicit ? [explicit] : [];
    } else {
        const envPem = normalizePem(process.env.KINGLYVAULT_SUITE_JWT_PUBLIC_KEY ?? process.env.SUITE_JWT_PUBLIC_KEY);
        candidatePems = envPem ? [envPem, ...EMBEDDED_KINGLYVAULT_PUBLIC_KEYS] : [...EMBEDDED_KINGLYVAULT_PUBLIC_KEYS];
    }
    if (candidatePems.length === 0) {
        return { ok: false, code: 'missing_public_key', error: 'Suite JWT public key is not configured.' };
    }

    const trimmed = typeof token === 'string' ? token.trim().replace(/^Bearer\s+/i, '') : '';
    const parts = trimmed.split('.');
    if (parts.length !== 3) {
        return { ok: false, code: 'malformed_token', error: 'Suite JWT must have 3 dot-separated segments.' };
    }
    const [headerB64, payloadB64, sigB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: unknown; typ?: unknown }>(headerB64);
    const claims = decodeBase64UrlJson<SuiteJwtClaims>(payloadB64);
    if (!header || !claims || !sigB64 || !/^[A-Za-z0-9_-]+$/.test(sigB64)) {
        return { ok: false, code: 'malformed_token', error: 'Suite JWT header, payload, or signature is malformed.' };
    }

    if (header.alg !== 'RS256') {
        return { ok: false, code: 'unsupported_alg', error: `Unsupported JWT alg "${String(header.alg)}" (RS256 required).` };
    }

    let sigOk = false;
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'ascii');
    const signature = Buffer.from(sigB64, 'base64url');
    for (const pem of candidatePems) {
        try {
            if (cryptoVerify('RSA-SHA256', signingInput, pem, signature)) {
                sigOk = true;
                break;
            }
        } catch {
            // try next embedded public key
        }
    }
    if (!sigOk) {
        return { ok: false, code: 'invalid_signature', error: 'Suite JWT RS256 signature verification failed.' };
    }

    const expectedIssuer = options.expectedIssuer ?? SUITE_JWT_DEFAULT_ISSUER;
    if (claims.iss !== expectedIssuer) {
        return { ok: false, code: 'invalid_issuer', error: `Unexpected issuer "${String(claims.iss)}".` };
    }

    const expectedAudience = options.expectedAudience ?? SUITE_JWT_DEFAULT_AUDIENCE;
    if (!audienceMatches(claims.aud, claims.suiteApps, expectedAudience)) {
        return { ok: false, code: 'invalid_audience', error: `Token audience does not include "${expectedAudience}".` };
    }

    const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
    const skew = Math.max(0, options.clockSkewSec ?? 30);

    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) {
        return { ok: false, code: 'missing_exp', error: 'Suite JWT is missing a numeric exp claim.' };
    }
    if (nowSec >= claims.exp + skew) {
        return { ok: false, code: 'token_expired', error: 'Suite JWT has expired.' };
    }
    if (typeof claims.nbf === 'number' && Number.isFinite(claims.nbf) && nowSec + skew < claims.nbf) {
        return { ok: false, code: 'token_not_active', error: 'Suite JWT is not active yet.' };
    }

    const grantsPro = suiteClaimsGrantPro(claims);
    const plan: PlanTier = grantsPro ? 'pro' : 'free';
    return { ok: true, claims, plan, grantsPro };
}

function tierRank(tier: PlanTier): number {
    return PLAN_TIERS.indexOf(tier);
}

/**
 * Resolve a user's effective plan by combining their existing Clerk/Whop plan
 * with an optional offline Suite JWT. Always keeps the higher tier so existing
 * Clerk/Whop subscribers (Starter, Pro, legacy Creator/Studio, admins) remain
 * 100% grandfathered regardless of whether a Suite JWT is present or valid.
 */
export function resolveEffectivePlan(
    user: PlanUser | null | undefined,
    suiteToken?: string | null,
    options?: SuiteJwtVerifyOptions,
): { plan: PlanTier; source: 'clerk_whop' | 'suite_jwt'; suiteResult: SuiteJwtVerifyResult | null } {
    const basePlan = getUserPlan(user);
    if (!suiteToken) {
        return { plan: basePlan, source: 'clerk_whop', suiteResult: null };
    }
    const suiteResult = verifySuiteJwt(suiteToken, options);
    if (suiteResult.ok && tierRank(suiteResult.plan) > tierRank(basePlan)) {
        return { plan: suiteResult.plan, source: 'suite_jwt', suiteResult };
    }
    return { plan: basePlan, source: 'clerk_whop', suiteResult };
}
