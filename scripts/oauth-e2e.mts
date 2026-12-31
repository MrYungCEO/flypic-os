/**
 * HTTP end-to-end test of FlyPic's connected-app OAuth against a LOCAL dev
 * server (`next dev` with FLYPIC_OAUTH_TEST_AUTH=1 and a throwaway database):
 *
 *   register → authorize (consent page) → allow → code → token → bearer API
 *   calls (scopes, plan gate, BYOK passthrough) → embed ticket/session →
 *   refresh rotation + reuse detection → revoke — plus the negative cases.
 *
 *   FLYPIC_BASE=http://localhost:3100 DATABASE_URL=postgresql://…local… \
 *     npx tsx scripts/oauth-e2e.mts
 *
 * Refuses to run against anything that is not localhost.
 */
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const BASE = (process.env.FLYPIC_BASE || 'http://localhost:3100').replace(/\/$/, '');
const DB = process.env.DATABASE_URL || '';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE) || !/127\.0\.0\.1|localhost/.test(DB)) {
    console.error('oauth-e2e only runs against a local FlyPic + local database');
    process.exit(2);
}

const prisma = new PrismaClient();
const REDIRECT = 'http://127.0.0.1:19031/plugins/flypic/oauth/callback';
const PARENT = 'http://127.0.0.1:19031';
const sfx = crypto.randomBytes(3).toString('hex');
const PRO = `e2e_pro_${sfx}`;
const FREE = `e2e_free_${sfx}`;

let pass = 0;
let fail = 0;
function check(name: string, cond: unknown, detail?: unknown) {
    if (cond) {
        pass++;
        console.log(`  PASS ${name}`);
    } else {
        fail++;
        console.log(`  FAIL ${name}`, detail ?? '');
    }
}

const pkce = () => {
    const verifier = crypto.randomBytes(32).toString('base64url');
    return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
};

async function registerClient() {
    const res = await fetch(`${BASE}/api/oauth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ client_name: 'InfiniBot (e2e)', software_id: 'infinibot', software_version: 'e2e', redirect_uris: [REDIRECT] }),
    });
    return { res, body: await res.json() };
}

async function consent(userId: string, clientId: string, scope: string, decision: 'allow' | 'deny' = 'allow', origin = BASE) {
    const p = pkce();
    const state = crypto.randomBytes(12).toString('base64url');
    const qs = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT, scope, state, code_challenge: p.challenge, code_challenge_method: 'S256' });
    const page = await fetch(`${BASE}/oauth/authorize?${qs}`, { headers: { cookie: `flypic_test_user=${userId}` }, redirect: 'manual' });
    const html = await page.text();
    const consentValue = /name="consent" value="([^"]+)"/.exec(html)?.[1];
    const form = new URLSearchParams({ consent: consentValue ?? '', decision });
    const post = await fetch(`${BASE}/api/oauth/authorize`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `flypic_test_user=${userId}`, origin, 'sec-fetch-site': origin === BASE ? 'same-origin' : 'cross-site' },
        body: form,
        redirect: 'manual',
    });
    const location = post.headers.get('location') || '';
    return { page, html, post, location, state, ...p };
}

async function token(params: Record<string, string>) {
    const res = await fetch(`${BASE}/api/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
    return { res, body: await res.json() };
}

const bearer = (t: string, extra: Record<string, string> = {}) => ({ authorization: `Bearer ${t}`, ...extra });

async function main() {
    await prisma.user.createMany({
        data: [
            { id: PRO, email: `e2e-pro-${sfx}@flypic.test`, subscriptionStatus: 'pro' },
            { id: FREE, email: `e2e-free-${sfx}@flypic.test`, subscriptionStatus: 'free' },
        ],
    });
    await prisma.generation.create({ data: { userId: PRO, prompt: 'e2e gold orb', imageUrl: 'https://example.test/orb.png', type: 'image' } });

    console.log('metadata + registration');
    const meta = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
    check('metadata advertises S256 + endpoints', meta.code_challenge_methods_supported?.includes('S256') && meta.registration_endpoint?.endsWith('/api/oauth/register'));
    const bad = await fetch(`${BASE}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'x', redirect_uris: ['http://evil.example/cb'] }) });
    check('public-http redirect rejected (400 invalid_redirect_uri)', bad.status === 400 && (await bad.json()).error === 'invalid_redirect_uri');
    const { res: regRes, body: client } = await registerClient();
    check('client registered (201, public client)', regRes.status === 201 && client.client_id?.startsWith('fpc_') && client.token_endpoint_auth_method === 'none', client);

    console.log('authorize / consent');
    const signedOut = await fetch(`${BASE}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: REDIRECT, scope: 'generate', state: 'state-12345', code_challenge: pkce().challenge, code_challenge_method: 'S256' })}`, { redirect: 'manual' });
    check('signed-out user is sent to sign-in and back', [307, 303, 302].includes(signedOut.status) && (signedOut.headers.get('location') || '').includes('/sign-in?redirect_url=%2Foauth%2Fauthorize'), signedOut.headers.get('location'));
    const unknown = await fetch(`${BASE}/oauth/authorize?client_id=fpc_nope&redirect_uri=${encodeURIComponent(REDIRECT)}`, { redirect: 'manual' });
    check('unknown client shows an error and does NOT redirect', unknown.status === 200 && (await unknown.text()).includes("isn&#x27;t valid"));
    const evil = await fetch(`${BASE}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: 'https://evil.example/cb', scope: 'generate', state: 'state-12345', code_challenge: pkce().challenge, code_challenge_method: 'S256' })}`, { redirect: 'manual' });
    check('unregistered redirect_uri is not redirected to', evil.status === 200 && !evil.headers.get('location'));
    const noPkce = await fetch(`${BASE}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: REDIRECT, scope: 'generate', state: 'state-12345' })}`, { headers: { cookie: `flypic_test_user=${PRO}` }, redirect: 'manual' });
    check('missing PKCE → error redirect to the client', (noPkce.headers.get('location') || '').startsWith(REDIRECT) && (noPkce.headers.get('location') || '').includes('error=invalid_request'));

    const pro = await consent(PRO, client.client_id, 'generate library:read library:write account:read');
    check('consent page lists scopes + unverified badge', pro.html.includes('data-testid="oauth-consent"') && pro.html.includes('See your library') && pro.html.includes('oauth-unverified'));
    check('consent page cannot be framed', (pro.page.headers.get('content-security-policy') || '').includes("frame-ancestors 'none'"));
    const loc = new URL(pro.location);
    check('allow → 303 back to the gateway with code + state + iss', pro.post.status === 303 && loc.origin + loc.pathname === REDIRECT && loc.searchParams.get('state') === pro.state && loc.searchParams.get('iss') === BASE, pro.location);
    const code = loc.searchParams.get('code')!;

    const cross = await consent(PRO, client.client_id, 'generate', 'allow', 'https://evil.example');
    check('cross-site consent POST refused (403)', cross.post.status === 403);
    const denied = await consent(PRO, client.client_id, 'generate', 'deny');
    check('deny → error=access_denied', denied.location.includes('error=access_denied') && denied.location.includes(`state=${denied.state}`));

    console.log('token exchange');
    const wrongVerifier = await token({ grant_type: 'authorization_code', client_id: client.client_id, code, redirect_uri: REDIRECT, code_verifier: pkce().verifier });
    check('wrong PKCE verifier → invalid_grant', wrongVerifier.res.status === 400 && wrongVerifier.body.error === 'invalid_grant');
    const t1 = await token({ grant_type: 'authorization_code', client_id: client.client_id, code, redirect_uri: REDIRECT, code_verifier: pro.verifier });
    check('code → access + refresh (no-store)', t1.res.status === 200 && t1.body.access_token?.startsWith('fpo_at_') && t1.body.refresh_token?.startsWith('fpo_rt_') && t1.res.headers.get('cache-control') === 'no-store', t1.body);
    check('token response carries the account for the chip', t1.body.flypic_account?.plan === 'pro' && t1.body.flypic_account?.email?.includes('e2e-pro'));

    console.log('bearer API calls (existing route handlers)');
    const AT = t1.body.access_token as string;
    const me = await fetch(`${BASE}/api/oauth/me`, { headers: bearer(AT) });
    const meBody = await me.json();
    check('/api/oauth/me → plan + agent access', me.status === 200 && meBody.plan === 'pro' && meBody.agent_access?.allowed === true, meBody);
    const hist = await fetch(`${BASE}/api/generations/history?limit=5`, { headers: bearer(AT) });
    const histBody = await hist.json();
    check('library read via /api/generations/history', hist.status === 200 && histBody.generations?.some((g: { prompt: string }) => g.prompt === 'e2e gold orb'), histBody);
    const models = await fetch(`${BASE}/api/models?type=image`, { headers: bearer(AT) });
    const modelsBody = await models.json();
    check('model catalog via /api/models (incl. Higgsfield)', models.status === 200 && Array.isArray(modelsBody.models) && modelsBody.models.some((m: { provider?: string }) => m.provider === 'higgsfield'), modelsBody.models?.length);
    const gen = await fetch(`${BASE}/api/generate`, { method: 'POST', headers: bearer(AT, { 'content-type': 'application/json' }), body: JSON.stringify({ action: 'generate', prompt: 'a gold orb', model: 'google/gemini-2.5-flash-image-preview' }) });
    const genBody = await gen.json();
    check('generation without a provider key → FlyPic\'s real BYOK refusal (428 provider_setup_required)', gen.status === 428 && genBody.code === 'provider_setup_required' && /key/.test(genBody.error), { status: gen.status, genBody });
    const keys = await fetch(`${BASE}/api/byok/keys`, { headers: bearer(AT, { 'x-flypic-oauth-scope': 'account:read' }) });
    check('non-allowlisted route (/api/byok/keys) refuses the bearer even with a spoofed scope header', keys.status === 401, keys.status);
    const grants = await fetch(`${BASE}/api/oauth/grants`, { headers: bearer(AT) });
    check('connected-apps API is Clerk-session only', grants.status === 401);

    // narrower token: generate only → library calls refused
    const narrow = await consent(PRO, client.client_id, 'generate');
    const tn = await token({ grant_type: 'authorization_code', client_id: client.client_id, code: new URL(narrow.location).searchParams.get('code')!, redirect_uri: REDIRECT, code_verifier: narrow.verifier });
    const histNarrow = await fetch(`${BASE}/api/generations/history`, { headers: bearer(tn.body.access_token) });
    check('token without library:read is refused on the library route', histNarrow.status === 401, histNarrow.status);

    console.log('plan gate + embed session');
    const free = await consent(FREE, client.client_id, 'generate library:read library:write account:read');
    const tf = await token({ grant_type: 'authorization_code', client_id: client.client_id, code: new URL(free.location).searchParams.get('code')!, redirect_uri: REDIRECT, code_verifier: free.verifier });
    const freeHist = await fetch(`${BASE}/api/generations/history`, { headers: bearer(tf.body.access_token) });
    check('free plan: agent token refused on the API (MCP & API access is Pro)', freeHist.status === 401);
    const freeMe = await (await fetch(`${BASE}/api/oauth/me`, { headers: bearer(tf.body.access_token) })).json();
    check('free plan: /me explains the plan gate', freeMe.agent_access?.allowed === false && /Pro plan/.test(freeMe.agent_access?.error), freeMe.agent_access);
    const ticketRes = await fetch(`${BASE}/api/oauth/embed/ticket`, { method: 'POST', headers: bearer(tf.body.access_token, { 'content-type': 'application/json' }), body: JSON.stringify({ parent_origin: PARENT, view: 'feed' }) });
    const ticket = await ticketRes.json();
    check('embed ticket + signed embed URL', ticketRes.status === 200 && ticket.ticket?.startsWith('fpo_et_') && ticket.embed_url?.includes('/embed?view=feed&ctx='), ticket);
    const badParent = await fetch(`${BASE}/api/oauth/embed/ticket`, { method: 'POST', headers: bearer(tf.body.access_token, { 'content-type': 'application/json' }), body: JSON.stringify({ parent_origin: 'https://evil.example' }) });
    check('embed ticket refused for an unregistered parent origin', badParent.status === 400);
    const embedPage = await fetch(ticket.embed_url);
    check('/embed may only be framed by the gateway origin', (embedPage.headers.get('content-security-policy') || '') === `frame-ancestors ${PARENT}`, embedPage.headers.get('content-security-policy'));
    const embedNoCtx = await fetch(`${BASE}/embed`);
    check('/embed without ctx cannot be framed', (embedNoCtx.headers.get('content-security-policy') || '').includes("'none'"));
    const sess = await fetch(`${BASE}/api/oauth/embed/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: ticket.ticket, client_id: client.client_id, parent_origin: PARENT }) });
    const sessBody = await sess.json();
    check('ticket → 15-min embed session', sess.status === 200 && sessBody.access_token?.startsWith('fpo_es_') && sessBody.expires_in === 900);
    const embedHist = await fetch(`${BASE}/api/generations/history`, { headers: bearer(sessBody.access_token) });
    check('embed session works on the free plan (it is the web app)', embedHist.status === 200);
    const replay = await fetch(`${BASE}/api/oauth/embed/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: ticket.ticket, client_id: client.client_id, parent_origin: PARENT }) });
    check('embed ticket is single use', replay.status === 400);

    console.log('refresh rotation + revoke');
    const t2 = await token({ grant_type: 'refresh_token', client_id: client.client_id, refresh_token: t1.body.refresh_token });
    check('refresh → new pair', t2.res.status === 200 && t2.body.refresh_token !== t1.body.refresh_token);
    const reuse = await token({ grant_type: 'refresh_token', client_id: client.client_id, refresh_token: t1.body.refresh_token });
    check('reusing a rotated refresh token → invalid_grant', reuse.res.status === 400 && reuse.body.error === 'invalid_grant');
    const afterReuse = await fetch(`${BASE}/api/oauth/me`, { headers: bearer(t2.body.access_token) });
    check('…and revokes the whole family', afterReuse.status === 401);
    const again = await consent(PRO, client.client_id, 'generate library:read library:write account:read');
    const t3 = await token({ grant_type: 'authorization_code', client_id: client.client_id, code: new URL(again.location).searchParams.get('code')!, redirect_uri: REDIRECT, code_verifier: again.verifier });
    const rv = await fetch(`${BASE}/api/oauth/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t3.body.refresh_token, client_id: client.client_id }) });
    const afterRevoke = await fetch(`${BASE}/api/oauth/me`, { headers: bearer(t3.body.access_token) });
    check('revoke (disconnect) → 200 and tokens dead', rv.status === 200 && afterRevoke.status === 401);
    const grantRow = await prisma.oAuthGrant.findFirst({ where: { userId: PRO, clientId: client.client_id } });
    check('grant marked revoked in FlyPic (Connected apps no longer lists it)', !!grantRow?.revokedAt);
}

main()
    .catch((err) => {
        fail++;
        console.error(err);
    })
    .finally(async () => {
        await prisma.user.deleteMany({ where: { id: { in: [PRO, FREE] } } }).catch(() => {});
        await prisma.$disconnect();
        console.log(`\n${pass} passed, ${fail} failed`);
        process.exit(fail ? 1 : 0);
    });
