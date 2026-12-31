import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRedirectUri, isPrivateHost, redirectOrigins } from '../redirect';
import { parseScopes, requiredScopeFor } from '../scopes';
import { isValidCodeChallenge, isValidCodeVerifier, s256Challenge, signPayload, verifyPayload, verifyPkce } from '../crypto';
import { peekEmbedContext, signEmbedContext, verifyEmbedContext } from '../embed-context';

process.env.OAUTH_SIGNING_SECRET = ['test', 'signing', 'secret', '0123456789'].join('-');

test('redirect policy: https anywhere, http only on private hosts', () => {
    const ok = [
        'https://gw.example.com/plugins/flypic/oauth/callback',
        'http://localhost:18789/plugins/flypic/oauth/callback',
        'http://127.0.0.1:19031/plugins/flypic/oauth/callback',
        'http://192.168.1.5:18789/plugins/flypic/oauth/callback',
        'http://10.0.0.7/plugins/flypic/oauth/callback',
        'http://100.101.102.103:18789/plugins/flypic/oauth/callback',
        'http://bigceo-desktop.tail1234.ts.net:18789/plugins/flypic/oauth/callback',
        'http://myserver:18789/plugins/flypic/oauth/callback',
        'http://[::1]:18789/plugins/flypic/oauth/callback',
    ];
    for (const uri of ok) assert.equal(checkRedirectUri(uri, { softwareId: 'infinibot' }).ok, true, uri);
    const bad = [
        'http://evil.example.com/plugins/flypic/oauth/callback', // public http
        'http://8.8.8.8/plugins/flypic/oauth/callback',
        'http://100.200.1.1/plugins/flypic/oauth/callback', // outside 100.64/10
        'javascript:alert(1)',
        'flypic://callback',
        'https://gw.example.com/plugins/flypic/oauth/callback#frag',
        'https://user:pw@gw.example.com/plugins/flypic/oauth/callback',
        'https://*.example.com/plugins/flypic/oauth/callback',
        'not a url',
        '',
    ];
    for (const uri of bad) assert.equal(checkRedirectUri(uri, { softwareId: 'infinibot' }).ok, false, uri);
    // InfiniBot clients must use the plugin callback path; generic clients need not.
    assert.equal(checkRedirectUri('https://gw.example.com/elsewhere', { softwareId: 'infinibot' }).ok, false);
    assert.equal(checkRedirectUri('https://gw.example.com/elsewhere', {}).ok, true);
    assert.equal(isPrivateHost('172.20.0.1'), true);
    assert.equal(isPrivateHost('172.32.0.1'), false);
    assert.deepEqual(redirectOrigins(['https://a.example/x', 'https://a.example/y', 'http://localhost:1/z']), ['https://a.example', 'http://localhost:1']);
});

test('scopes: parse, default to all, reject unknown', () => {
    assert.deepEqual(parseScopes('generate library:read'), ['generate', 'library:read']);
    assert.deepEqual(parseScopes(''), ['generate', 'library:read', 'library:write', 'account:read']);
    assert.equal(parseScopes('generate admin'), null);
});

test('route → scope map is an allowlist', () => {
    assert.equal(requiredScopeFor('POST', '/api/generate'), 'generate');
    assert.equal(requiredScopeFor('GET', '/api/jobs/abc'), 'generate');
    assert.equal(requiredScopeFor('GET', '/api/generations/history'), 'library:read');
    assert.equal(requiredScopeFor('GET', '/api/generations/abc'), 'library:read');
    assert.equal(requiredScopeFor('DELETE', '/api/generations/abc'), 'library:write');
    assert.equal(requiredScopeFor('POST', '/api/community/like'), 'library:write');
    assert.equal(requiredScopeFor('GET', '/api/byok/status'), 'account:read');
    // Not reachable with a bearer token:
    assert.equal(requiredScopeFor('POST', '/api/byok/keys'), null);
    assert.equal(requiredScopeFor('GET', '/api/oauth/grants'), null);
    assert.equal(requiredScopeFor('DELETE', '/api/user'), null);
    assert.equal(requiredScopeFor('POST', '/api/admin/system-prompts'), null);
    assert.equal(requiredScopeFor('GET', '/api/generate'), null);
});

test('PKCE S256', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const challenge = s256Challenge(verifier);
    assert.equal(challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'); // RFC 7636 appendix B
    assert.equal(isValidCodeChallenge(challenge), true);
    assert.equal(verifyPkce(verifier, challenge), true);
    assert.equal(verifyPkce(verifier + 'x', challenge), false);
    assert.equal(isValidCodeVerifier('short'), false);
    assert.equal(verifyPkce('a'.repeat(43), challenge), false);
});

test('signed consent payloads reject tampering', () => {
    const token = signPayload({ u: 'user_1', exp: 1 });
    assert.deepEqual(verifyPayload(token), { u: 'user_1', exp: 1 });
    const [body, mac] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ u: 'user_2', exp: 1 })).toString('base64url');
    assert.equal(verifyPayload(`${forged}.${mac}`), null);
    assert.equal(verifyPayload(`${body}.AAAA`), null);
    assert.equal(verifyPayload('garbage'), null);
});

test('embed ctx: signed, origin-bound, expiring', async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const ctx = await signEmbedContext({ c: 'fpc_x', o: 'http://localhost:19031', exp });
    assert.deepEqual(await verifyEmbedContext(ctx), { c: 'fpc_x', o: 'http://localhost:19031', exp });
    assert.equal(peekEmbedContext(ctx)?.o, 'http://localhost:19031');
    const forged = Buffer.from(JSON.stringify({ c: 'fpc_x', o: 'https://evil.example', exp })).toString('base64url');
    assert.equal(await verifyEmbedContext(`${forged}.${ctx.split('.')[1]}`), null);
    assert.equal(await verifyEmbedContext(await signEmbedContext({ c: 'fpc_x', o: 'http://localhost:1', exp: 10 })), null);
    assert.equal(await verifyEmbedContext(await signEmbedContext({ c: 'fpc_x', o: "* 'unsafe-inline'", exp })), null);
});
