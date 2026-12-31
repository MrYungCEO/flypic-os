import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPureByokPolicy, resolveProviderKeyWith, toProviderId, type ResolveDeps } from '../resolve';
import { PROVIDER_SETUP_CODE, PROVIDER_SETUP_STATUS, ProviderSetupRequiredError, isProviderSetupError, providerSetupPayload } from '../policy';
import type { EncryptedSecret } from '../crypto';
import { PROVIDER_IDS, PROVIDER_CATALOG } from '../providers';

const enc = (plain: string): EncryptedSecret => ({ encrypted: plain, iv: 'iv', authTag: 'tag' });

function makeDeps(opts: {
  userKeys?: Record<string, string>; // `${userId}:${provider}` → plaintext
  platform?: Record<string, string>; // envVar → key
  decryptThrows?: boolean;
}): ResolveDeps {
  return {
    findUserKey: async (userId, provider) => {
      const v = opts.userKeys?.[`${userId}:${provider}`];
      return v ? enc(v) : null;
    },
    getPlatformKey: async (envVar) => opts.platform?.[envVar] ?? null,
    decrypt: (s) => {
      if (opts.decryptThrows) throw new Error('bad key');
      return s.encrypted;
    },
  };
}

test('byok key wins over the platform key', async () => {
  const deps = makeDeps({
    userKeys: { 'u1:openrouter': 'user-key' },
    platform: { OPENROUTER_API_KEY: 'platform-key' },
  });
  assert.deepEqual(await resolveProviderKeyWith(deps, 'u1', 'openrouter'), { key: 'user-key', source: 'byok' });
});

test('falls back to the platform key when the user has none', async () => {
  const deps = makeDeps({ platform: { OPENROUTER_API_KEY: 'platform-key' } });
  assert.deepEqual(await resolveProviderKeyWith(deps, 'u1', 'openrouter'), { key: 'platform-key', source: 'platform' });
});

test('returns none when neither exists', async () => {
  const deps = makeDeps({});
  assert.deepEqual(await resolveProviderKeyWith(deps, 'u1', 'higgsfield'), { key: null, source: 'none' });
});

test('no userId skips the byok lookup', async () => {
  const deps = makeDeps({
    userKeys: { 'undefined:replicate': 'should-not-be-used' },
    platform: { REPLICATE_API_TOKEN: 'platform-key' },
  });
  assert.deepEqual(await resolveProviderKeyWith(deps, undefined, 'replicate'), { key: 'platform-key', source: 'platform' });
});

test("another user's key is never used", async () => {
  const deps = makeDeps({ userKeys: { 'u2:replicate': 'u2-key' } });
  assert.deepEqual(await resolveProviderKeyWith(deps, 'u1', 'replicate'), { key: null, source: 'none' });
});

test('alias providers accept the aliased key (veo / nano_banana → gemini)', async () => {
  const deps = makeDeps({ userKeys: { 'u1:gemini': 'gem-key' }, platform: { VEO_API_KEY: 'platform-veo' } });
  assert.deepEqual(await resolveProviderKeyWith(deps, 'u1', 'veo'), { key: 'gem-key', source: 'byok' });
  assert.deepEqual(await resolveProviderKeyWith(deps, 'u1', 'nano_banana'), { key: 'gem-key', source: 'byok' });
});

test('an undecryptable stored key falls back to platform', async () => {
  const deps = makeDeps({
    userKeys: { 'u1:openrouter': 'user-key' },
    platform: { OPENROUTER_API_KEY: 'platform-key' },
    decryptThrows: true,
  });
  assert.deepEqual(await resolveProviderKeyWith(deps, 'u1', 'openrouter'), { key: 'platform-key', source: 'platform' });
});

test('catalog covers every required provider with complete metadata', () => {
  const required = ['openrouter', 'replicate', 'gemini', 'elevenlabs', 'fal', 'flux', 'kling', 'runway', 'veo', 'hedra', 'nano_banana', 'higgsfield'];
  assert.deepEqual([...PROVIDER_IDS].sort(), [...required].sort());
  for (const id of PROVIDER_IDS) {
    const e = PROVIDER_CATALOG[id];
    assert.equal(e.id, id);
    assert.ok(e.name && e.envVar && e.powers && e.formatHint);
    assert.match(e.getKeyUrl, /^https:\/\//);
    assert.equal(typeof e.validate, 'function');
  }
  assert.equal(PROVIDER_CATALOG.higgsfield.envVar, 'HIGGSFIELD_API_KEY');
});

test('toProviderId normalises registry provider strings', () => {
  assert.equal(toProviderId('openrouter'), 'openrouter');
  assert.equal(toProviderId('google'), 'gemini');
  assert.equal(toProviderId('higgsfield'), 'higgsfield');
  assert.equal(toProviderId('atlas-cloud'), null);
  assert.equal(toProviderId(null), null);
});

// ── Pure BYOK: no platform-key (credit) fallback for a signed-in user ───────

test('a signed-in user with no key of their own never gets the platform key', async () => {
  const deps = makeDeps({ platform: { OPENROUTER_API_KEY: 'platform-key' } });
  const raw = await resolveProviderKeyWith(deps, 'u1', 'openrouter');
  assert.equal(raw.source, 'platform'); // what the store would offer…
  assert.deepEqual(applyPureByokPolicy('u1', raw), { key: null, source: 'none' }); // …and what a user job gets
});

test('a signed-in user with their own key keeps it', async () => {
  const deps = makeDeps({ userKeys: { 'u1:openrouter': 'user-key' }, platform: { OPENROUTER_API_KEY: 'platform-key' } });
  const resolved = applyPureByokPolicy('u1', await resolveProviderKeyWith(deps, 'u1', 'openrouter'));
  assert.deepEqual(resolved, { key: 'user-key', source: 'byok' });
});

test('system work with no user may still use the platform key', async () => {
  const deps = makeDeps({ platform: { OPENROUTER_API_KEY: 'platform-key' } });
  const resolved = applyPureByokPolicy(null, await resolveProviderKeyWith(deps, null, 'openrouter'));
  assert.deepEqual(resolved, { key: 'platform-key', source: 'platform' });
});

test('a refused job carries the provider_setup_required code and provider', () => {
  const payload = providerSetupPayload('replicate');
  assert.equal(payload.code, PROVIDER_SETUP_CODE);
  assert.equal(payload.provider, 'replicate');
  assert.equal(payload.providerName, 'Replicate');
  assert.equal(PROVIDER_SETUP_STATUS, 428);
  assert.match(payload.error, /Replicate key/);
  assert.doesNotMatch(payload.error, /credit/i);
  assert.equal(isProviderSetupError(new ProviderSetupRequiredError('replicate')), true);
  assert.equal(isProviderSetupError(new Error('other')), false);
});
