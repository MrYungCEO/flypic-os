import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import {
    resolveEffectivePlan,
    suiteClaimsGrantPro,
    verifySuiteJwt,
    type SuiteJwtClaims,
} from '../suite-jwt';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const otherKeyPair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function signRs256(
    claims: Record<string, unknown>,
    opts: { key?: string; header?: Record<string, unknown> } = {},
): string {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', ...(opts.header ?? {}) })).toString('base64url');
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const input = Buffer.from(`${header}.${payload}`, 'ascii');
    const sig = cryptoSign('RSA-SHA256', input, opts.key ?? privateKey).toString('base64url');
    return `${header}.${payload}.${sig}`;
}

const NOW_MS = Date.UTC(2026, 11, 31, 12, 0, 0);
const NOW_SEC = Math.floor(NOW_MS / 1000);

test('accepts valid RS256 KinglyVault token with suite_pro / flypic_pro / pro plan tiers', () => {
    const proCases: SuiteJwtClaims[] = [
        { iss: 'kinglyvault', aud: 'flypic', sub: 'u1', exp: NOW_SEC + 3600, suite_pro: true },
        { iss: 'kinglyvault', aud: ['infinibot', 'flypic', 'robovoice'], sub: 'u2', exp: NOW_SEC + 3600, flypic_pro: true },
        { iss: 'kinglyvault', aud: 'flypic', sub: 'u3', exp: NOW_SEC + 3600, plan: 'ceo' },
        { iss: 'kinglyvault', aud: 'flypic', sub: 'u4', exp: NOW_SEC + 3600, plan: 'PRO' },
        { iss: 'kinglyvault', aud: 'flypic', sub: 'u5', exp: NOW_SEC + 3600, plan: 'agency' },
        { iss: 'kinglyvault', aud: 'flypic', sub: 'u6', exp: NOW_SEC + 3600, plan: 'vip' },
        { iss: 'kinglyvault', aud: 'flypic', sub: 'u7', exp: NOW_SEC + 3600, entitlements: ['suite_pro'] },
        {
            iss: 'kinglyvault',
            aud: 'infinibot',
            suiteApps: ['infinibot', 'flypic', 'robovoice'],
            suiteClaims: ['suite_pro', 'flypic_pro'],
            suiteTier: 'suite_pro',
            sub: 'u8',
            exp: NOW_SEC + 3600,
        },
    ];

    for (const claims of proCases) {
        const token = signRs256(claims);
        const res = verifySuiteJwt(token, { publicKeyPem: publicKey, nowMs: NOW_MS });
        assert.equal(res.ok, true, JSON.stringify(claims));
        if (res.ok) {
            assert.equal(res.plan, 'pro');
            assert.equal(res.grantsPro, true);
            assert.equal(res.claims.sub, claims.sub);
        }
    }
});

test('accepts Bearer-prefixed token and escaped newlines in PEM', () => {
    const token = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, suite_pro: true });
    const escapedPem = publicKey.replace(/\n/g, '\\n');
    const res = verifySuiteJwt(`Bearer ${token}`, { publicKeyPem: escapedPem, nowMs: NOW_MS });
    assert.equal(res.ok, true);
    if (res.ok) assert.equal(res.plan, 'pro');
});

test('valid non-pro Suite token resolves cleanly to free', () => {
    const token = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, plan: 'free' });
    const res = verifySuiteJwt(token, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(res.ok, true);
    if (res.ok) {
        assert.equal(res.plan, 'free');
        assert.equal(res.grantsPro, false);
    }
    assert.equal(suiteClaimsGrantPro({ plan: 'starter' }), false);
});

test('rejects non-RS256 alg, bad signatures, tampered payloads, wrong iss/aud, and expired/future tokens', () => {
    const noneAlg = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, suite_pro: true }, { header: { alg: 'none' } });
    assert.equal(verifySuiteJwt(noneAlg, { publicKeyPem: publicKey, nowMs: NOW_MS }).ok, false);
    const hs256 = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, suite_pro: true }, { header: { alg: 'HS256' } });
    const hsRes = verifySuiteJwt(hs256, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(hsRes.ok, false);
    if (!hsRes.ok) assert.equal(hsRes.code, 'unsupported_alg');

    const wrongKey = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, suite_pro: true }, { key: otherKeyPair.privateKey });
    const sigRes = verifySuiteJwt(wrongKey, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(sigRes.ok, false);
    if (!sigRes.ok) assert.equal(sigRes.code, 'invalid_signature');

    // Tamper payload after signing
    const valid = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, plan: 'free' });
    const [h, , s] = valid.split('.');
    const tamperedPayload = Buffer.from(JSON.stringify({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, suite_pro: true })).toString('base64url');
    const tamperedRes = verifySuiteJwt(`${h}.${tamperedPayload}.${s}`, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(tamperedRes.ok, false);
    if (!tamperedRes.ok) assert.equal(tamperedRes.code, 'invalid_signature');

    const badIss = signRs256({ iss: 'evil-issuer', aud: 'flypic', exp: NOW_SEC + 600, suite_pro: true });
    const issRes = verifySuiteJwt(badIss, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(issRes.ok, false);
    if (!issRes.ok) assert.equal(issRes.code, 'invalid_issuer');

    const badAud = signRs256({ iss: 'kinglyvault', aud: ['robovoice', 'infinibot'], exp: NOW_SEC + 600, suite_pro: true });
    const audRes = verifySuiteJwt(badAud, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(audRes.ok, false);
    if (!audRes.ok) assert.equal(audRes.code, 'invalid_audience');

    const unknownAudWithSuiteApps = signRs256({
        iss: 'kinglyvault',
        aud: 'unknown-app',
        suiteApps: ['infinibot', 'flypic', 'robovoice'],
        exp: NOW_SEC + 600,
        suite_pro: true,
    });
    const unkAudRes = verifySuiteJwt(unknownAudWithSuiteApps, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(unkAudRes.ok, false);
    if (!unkAudRes.ok) assert.equal(unkAudRes.code, 'invalid_audience');

    const expired = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC - 120, suite_pro: true });
    const expRes = verifySuiteJwt(expired, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(expRes.ok, false);
    if (!expRes.ok) assert.equal(expRes.code, 'token_expired');

    const future = signRs256({ iss: 'kinglyvault', aud: 'flypic', nbf: NOW_SEC + 300, exp: NOW_SEC + 600, suite_pro: true });
    const nbfRes = verifySuiteJwt(future, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(nbfRes.ok, false);
    if (!nbfRes.ok) assert.equal(nbfRes.code, 'token_not_active');
});

test('resolveEffectivePlan keeps existing Clerk/Whop subscribers 100% grandfathered', () => {
    const proJwt = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, suite_pro: true });
    const freeJwt = signRs256({ iss: 'kinglyvault', aud: 'flypic', exp: NOW_SEC + 600, plan: 'free' });

    // Free Clerk user + valid Suite Pro JWT → upgraded to Pro
    const upgraded = resolveEffectivePlan({ subscriptionStatus: 'free', role: 'user' }, proJwt, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(upgraded.plan, 'pro');
    assert.equal(upgraded.source, 'suite_jwt');

    // Offline guest (no Clerk user) + valid Suite Pro JWT → Pro
    const guestPro = resolveEffectivePlan(null, proJwt, { publicKeyPem: publicKey, nowMs: NOW_MS });
    assert.equal(guestPro.plan, 'pro');
    assert.equal(guestPro.source, 'suite_jwt');

    // Existing Clerk/Whop Pro, Creator, Studio, Starter, Admin are NEVER downgraded by missing, invalid, or free JWTs
    for (const [user, expected] of [
        [{ subscriptionStatus: 'pro', role: 'user' }, 'pro'],
        [{ subscriptionStatus: 'creator', role: 'user' }, 'pro'],
        [{ subscriptionStatus: 'studio', role: 'user' }, 'pro'],
        [{ subscriptionStatus: 'starter', role: 'user' }, 'starter'],
        [{ subscriptionStatus: 'free', role: 'admin' }, 'pro'],
    ] as const) {
        assert.equal(resolveEffectivePlan(user, null, { publicKeyPem: publicKey, nowMs: NOW_MS }).plan, expected);
        assert.equal(resolveEffectivePlan(user, 'not-a-jwt', { publicKeyPem: publicKey, nowMs: NOW_MS }).plan, expected);
        assert.equal(resolveEffectivePlan(user, freeJwt, { publicKeyPem: publicKey, nowMs: NOW_MS }).plan, expected);
    }
});
