/**
 * OAuth flow against a real Postgres (FLYPIC_OAUTH_TEST_DB=1 + DATABASE_URL of
 * a THROWAWAY database, e.g. the local docker container in
 * docs/INFINIBOT_OAUTH.md). Never point this at production.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const enabled = process.env.FLYPIC_OAUTH_TEST_DB === '1' && /127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL || '');
process.env.OAUTH_SIGNING_SECRET = ['test', 'signing', 'secret', '0123456789'].join('-');

const run = enabled ? test : test.skip;

// Imported lazily so the skip path never touches Prisma.
let store: typeof import('../store');
let prisma: typeof import('@/lib/db').prisma;

const REDIRECT = 'http://127.0.0.1:19031/plugins/flypic/oauth/callback';
const suffix = crypto.randomBytes(4).toString('hex');
const PRO = `user_pro_${suffix}`;
const FREE = `user_free_${suffix}`;

function pkce() {
    const verifier = crypto.randomBytes(32).toString('base64url');
    return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
}

async function authorize(userId: string, clientId: string, scope = 'generate library:read library:write account:read') {
    const p = pkce();
    const v = await store.validateAuthorizeRequest({
        response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, scope,
        state: 'state-123456', code_challenge: p.challenge, code_challenge_method: 'S256',
    });
    assert.equal(v.ok, true);
    if (!v.ok) throw new Error('unreachable');
    const url = new URL(await store.approveAuthorization(userId, v.value, 'http://flypic.test'));
    assert.equal(url.searchParams.get('state'), 'state-123456');
    assert.equal(url.searchParams.get('iss'), 'http://flypic.test');
    return { code: url.searchParams.get('code')!, ...p };
}

before(async () => {
    if (!enabled) return;
    store = await import('../store');
    prisma = (await import('@/lib/db')).prisma;
    await prisma.user.createMany({
        data: [
            { id: PRO, email: `pro-${suffix}@flypic.test`, subscriptionStatus: 'pro' },
            { id: FREE, email: `free-${suffix}@flypic.test`, subscriptionStatus: 'free' },
        ],
    });
});

after(async () => {
    if (!enabled) return;
    await prisma.user.deleteMany({ where: { id: { in: [PRO, FREE] } } });
    await prisma.$disconnect();
});

run('dynamic registration validates metadata', async () => {
    await assert.rejects(store.registerClient({ client_name: 'X', redirect_uris: ['http://evil.example/cb'] }), /private network|https/);
    await assert.rejects(store.registerClient({ client_name: 'X', software_id: 'infinibot', redirect_uris: ['https://gw.example/wrong'] }), /plugins\/flypic\/oauth\/callback/);
    await assert.rejects(store.registerClient({ redirect_uris: [REDIRECT] }), /client_name/);
    await assert.rejects(store.registerClient({ client_name: 'X', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'client_secret_basic' }), /public clients/);
    const c = await store.registerClient({ client_name: 'InfiniBot (test)', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    assert.match(c.clientId, /^fpc_/);
    const body = store.clientRegistrationResponse(c);
    assert.equal(body.token_endpoint_auth_method, 'none');
});

run('authorize: fatal vs redirectable errors', async () => {
    const c = await store.registerClient({ client_name: 'IB', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const p = pkce();
    const base = { response_type: 'code', client_id: c.clientId, redirect_uri: REDIRECT, scope: 'generate', state: 'state-123456', code_challenge: p.challenge, code_challenge_method: 'S256' };
    const unknown = await store.validateAuthorizeRequest({ ...base, client_id: 'fpc_nope' });
    assert.ok(!unknown.ok && unknown.fatal);
    const wrongRedirect = await store.validateAuthorizeRequest({ ...base, redirect_uri: 'http://127.0.0.1:19031/plugins/flypic/oauth/callback?x=1' });
    assert.ok(!wrongRedirect.ok && wrongRedirect.fatal, 'redirect must match exactly');
    for (const [patch, error] of [
        [{ state: null }, 'invalid_request'],
        [{ state: 'short' }, 'invalid_request'],
        [{ code_challenge_method: 'plain' }, 'invalid_request'],
        [{ code_challenge: 'abc' }, 'invalid_request'],
        [{ scope: 'generate admin' }, 'invalid_scope'],
        [{ response_type: 'token' }, 'unsupported_response_type'],
    ] as const) {
        const r = await store.validateAuthorizeRequest({ ...base, ...patch });
        assert.ok(!r.ok && !r.fatal, JSON.stringify(patch));
        if (!r.ok && !r.fatal) {
            assert.equal(r.error, error);
            const deny = new URL(store.denyRedirect(r.redirectUri, r.state, r.error, r.description));
            assert.equal(deny.origin + deny.pathname, REDIRECT);
        }
    }
});

run('code exchange: PKCE, redirect, client and single use', async () => {
    const c = await store.registerClient({ client_name: 'IB', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const other = await store.registerClient({ client_name: 'Other', redirect_uris: [REDIRECT] });
    const a = await authorize(PRO, c.clientId);
    await assert.rejects(store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: pkce().verifier }), /PKCE/);
    await assert.rejects(store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT + 'x', code_verifier: a.verifier }), /redirect_uri/);
    await assert.rejects(store.exchangeAuthorizationCode({ client_id: other.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier }), /Invalid authorization code/);
    const tokens = await store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier });
    assert.match(tokens.access_token, /^fpo_at_/);
    assert.match(tokens.refresh_token, /^fpo_rt_/);
    assert.equal(tokens.expires_in, 3600);
    assert.equal(tokens.flypic_account.plan, 'pro');
    // Secrets are stored hashed, never in plaintext.
    const rows = await prisma.oAuthToken.findMany({ where: { grant: { clientId: c.clientId } } });
    assert.ok(rows.every((r) => r.tokenHash.length === 64 && !r.tokenHash.startsWith('fpo_')));
    assert.equal(await prisma.oAuthToken.count({ where: { tokenHash: tokens.access_token } }), 0);
    // Replaying the code fails AND revokes what it issued.
    await assert.rejects(store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier }), /already used/);
    assert.equal(await store.resolveOAuthBearer(tokens.access_token), null);
});

run('expired code is rejected', async () => {
    const c = await store.registerClient({ client_name: 'IB', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const a = await authorize(PRO, c.clientId);
    await prisma.oAuthAuthorizationCode.updateMany({ where: { grant: { clientId: c.clientId } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await assert.rejects(store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier }), /expired/);
});

run('refresh rotation with reuse detection', async () => {
    const c = await store.registerClient({ client_name: 'IB', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const a = await authorize(PRO, c.clientId);
    const t1 = await store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier });
    const t2 = await store.refreshTokens({ client_id: c.clientId, refresh_token: t1.refresh_token });
    assert.notEqual(t2.refresh_token, t1.refresh_token);
    assert.ok(await store.resolveOAuthBearer(t2.access_token));
    // narrowing scope is allowed, widening is not
    const t3 = await store.refreshTokens({ client_id: c.clientId, refresh_token: t2.refresh_token, scope: 'generate' });
    assert.equal(t3.scope, 'generate');
    await assert.rejects(store.refreshTokens({ client_id: c.clientId, refresh_token: t3.refresh_token, scope: 'generate library:write' }), /exceeds/);
    // replaying the rotated t1 refresh token kills the whole family
    await assert.rejects(store.refreshTokens({ client_id: c.clientId, refresh_token: t1.refresh_token }), /already used/);
    assert.equal(await store.resolveOAuthBearer(t3.access_token), null);
    await assert.rejects(store.refreshTokens({ client_id: c.clientId, refresh_token: t3.refresh_token }), /revoked/);
});

run('revoke: refresh token disconnects, access token only itself', async () => {
    const c = await store.registerClient({ client_name: 'IB', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const a = await authorize(PRO, c.clientId);
    const t = await store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier });
    await store.revokeToken({ token: 'fpo_at_unknown' }); // unknown → no error (RFC 7009)
    await store.revokeToken({ token: t.refresh_token, client_id: c.clientId });
    assert.equal(await store.resolveOAuthBearer(t.access_token), null);
    assert.equal((await store.listGrantsForUser(PRO)).some((g) => g.clientId === c.clientId), false);
    // reconnect works after a disconnect (same grant row is reactivated)
    const b = await authorize(PRO, c.clientId);
    const t2 = await store.exchangeAuthorizationCode({ client_id: c.clientId, code: b.code, redirect_uri: REDIRECT, code_verifier: b.verifier });
    assert.ok(await store.resolveOAuthBearer(t2.access_token));
});

run('connected apps: list + user-scoped disconnect', async () => {
    const c = await store.registerClient({ client_name: 'IB list', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const a = await authorize(PRO, c.clientId);
    const t = await store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier });
    const grant = (await store.listGrantsForUser(PRO)).find((g) => g.clientId === c.clientId)!;
    assert.deepEqual(grant.redirectHosts, ['127.0.0.1:19031']);
    assert.equal(await store.revokeGrantForUser(FREE, grant.id), false, 'other users cannot revoke it');
    assert.equal(await store.revokeGrantForUser(PRO, grant.id), true);
    assert.equal(await store.resolveOAuthBearer(t.access_token), null);
});

run('agent access follows the plan; account summary', async () => {
    const c = await store.registerClient({ client_name: 'IB', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const free = await authorize(FREE, c.clientId);
    const ft = await store.exchangeAuthorizationCode({ client_id: c.clientId, code: free.code, redirect_uri: REDIRECT, code_verifier: free.verifier });
    assert.equal((await store.agentAccessFor(FREE)).allowed, false);
    assert.equal((await store.agentAccessFor(PRO)).allowed, true);
    const principal = (await store.resolveOAuthBearer(ft.access_token))!;
    const me = await store.accountSummary(principal);
    assert.equal(me.plan, 'free');
    assert.equal(me.agent_access.allowed, false);
    assert.match(String(me.agent_access.error), /Pro plan/);
    process.env.FLYPIC_OAUTH_AGENT_FEATURE = 'none';
    assert.equal((await store.agentAccessFor(FREE)).allowed, true);
    delete process.env.FLYPIC_OAUTH_AGENT_FEATURE;
});

run('embed tickets: single use, origin-bound, short-lived session', async () => {
    const c = await store.registerClient({ client_name: 'IB', software_id: 'infinibot', redirect_uris: [REDIRECT] });
    const a = await authorize(FREE, c.clientId);
    const t = await store.exchangeAuthorizationCode({ client_id: c.clientId, code: a.code, redirect_uri: REDIRECT, code_verifier: a.verifier });
    const principal = (await store.resolveOAuthBearer(t.access_token))!;
    const { ticket } = await store.mintEmbedTicket(principal);
    await assert.rejects(store.redeemEmbedTicket({ ticket, client_id: c.clientId, parent_origin: 'https://evil.example' }), /parent_origin/);
    const s = await store.redeemEmbedTicket({ ticket, client_id: c.clientId, parent_origin: 'http://127.0.0.1:19031' });
    assert.match(s.access_token, /^fpo_es_/);
    assert.equal(s.expires_in, 900);
    assert.equal(s.user.id, FREE);
    await assert.rejects(store.redeemEmbedTicket({ ticket, client_id: c.clientId, parent_origin: 'http://127.0.0.1:19031' }), /already used/);
    const embed = await store.resolveOAuthBearer(s.access_token);
    assert.equal(embed?.kind, 'embed');
    // a ticket is not a bearer token
    assert.equal(await store.resolveOAuthBearer(ticket), null);
});
