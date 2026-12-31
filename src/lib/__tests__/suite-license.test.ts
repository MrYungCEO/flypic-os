import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  SUITE_PRO_OFFER,
  hasFlypicProLicense,
  saveSuiteLicense,
  verifySuiteLicense,
  type SuiteLicensePayload,
} from '../suite-license';
import { hasFeature, minimumPlanFor, requiredFeatureForProvider } from '../plans/features';
import { isLocalOnlyPath } from '../desktop/mode';

function createEd25519Keypair() {
  return generateKeyPairSync('ed25519');
}

function signSuiteJwt(
  payload: Record<string, unknown>,
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
  header: Record<string, unknown> = { alg: 'EdDSA', typ: 'JWT' },
): string {
  const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'ascii');
  const sigB64 = cryptoSign(null, signingInput, privateKey).toString('base64url');
  return `${headerB64}.${payloadB64}.${sigB64}`;
}

const NOW_SEC = 1_800_000_000;
const NOW_MS = NOW_SEC * 1000;

function validPayload(overrides: Partial<SuiteLicensePayload> = {}): SuiteLicensePayload {
  return {
    sub: 'user_123',
    email: 'creator@example.com',
    tier: 'pro',
    apps: ['infinibot', 'flypic', 'robovoice'],
    iat: NOW_SEC - 60,
    exp: NOW_SEC + 3600,
    ...overrides,
  };
}

test('verifies a valid Ed25519 Suite Pro license JWT and unlocks FlyPic Pro', () => {
  const { publicKey, privateKey } = createEd25519Keypair();
  const token = signSuiteJwt(validPayload(), privateKey);

  const result = verifySuiteLicense(token, { publicKeyPem: publicKey, nowMs: NOW_MS });
  assert.equal(result.valid, true);
  assert.equal(result.tier, 'pro');
  assert.deepEqual(result.apps, ['infinibot', 'flypic', 'robovoice']);
  assert.equal(result.payload?.sub, 'user_123');
  assert.equal(result.payload?.email, 'creator@example.com');
  assert.equal(result.source, 'explicit');

  assert.equal(
    hasFlypicProLicense({
      publicKeyPem: publicKey,
      nowMs: NOW_MS,
      env: { INFINIBOT_LICENSE_KEY: token },
      licensePath: '/nonexistent/path/license.jwt',
    }),
    true,
  );
});

test('verifies an Agency tier license and unlocks FlyPic Pro', () => {
  const { publicKey, privateKey } = createEd25519Keypair();
  const token = signSuiteJwt(validPayload({ tier: 'agency' }), privateKey);

  const result = verifySuiteLicense(token, { publicKeyPem: publicKey, nowMs: NOW_MS });
  assert.equal(result.valid, true);
  assert.equal(result.tier, 'agency');
  assert.equal(
    hasFlypicProLicense({
      publicKeyPem: publicKey,
      nowMs: NOW_MS,
      env: { FLYPIC_LICENSE_KEY: token },
      licensePath: '/nonexistent/path/license.jwt',
    }),
    true,
  );
});

test('free tier or missing flypic app does not unlock FlyPic Pro', () => {
  const { publicKey, privateKey } = createEd25519Keypair();

  const freeToken = signSuiteJwt(validPayload({ tier: 'free' }), privateKey);
  assert.equal(
    hasFlypicProLicense({
      publicKeyPem: publicKey,
      nowMs: NOW_MS,
      env: { INFINIBOT_LICENSE_KEY: freeToken },
      licensePath: '/nonexistent/path/license.jwt',
    }),
    false,
  );

  const otherAppToken = signSuiteJwt(validPayload({ apps: ['infinibot', 'robovoice'] }), privateKey);
  assert.equal(
    hasFlypicProLicense({
      publicKeyPem: publicKey,
      nowMs: NOW_MS,
      env: { INFINIBOT_LICENSE_KEY: otherAppToken },
      licensePath: '/nonexistent/path/license.jwt',
    }),
    false,
  );
});

test('rejects tampered tokens, wrong keys, unsupported alg, invalid schema, and expired tokens', () => {
  const { publicKey, privateKey } = createEd25519Keypair();
  const otherKeys = createEd25519Keypair();

  // Tampered payload
  const token = signSuiteJwt(validPayload(), privateKey);
  const [h, , s] = token.split('.');
  const tamperedPayload = Buffer.from(JSON.stringify(validPayload({ tier: 'agency' }))).toString('base64url');
  const tampered = verifySuiteLicense(`${h}.${tamperedPayload}.${s}`, { publicKeyPem: publicKey, nowMs: NOW_MS });
  assert.equal(tampered.valid, false);
  assert.equal(tampered.code, 'invalid_signature');

  // Wrong public key
  const wrongKey = verifySuiteLicense(token, { publicKeyPem: otherKeys.publicKey, nowMs: NOW_MS });
  assert.equal(wrongKey.valid, false);
  assert.equal(wrongKey.code, 'invalid_signature');

  // Unsupported algorithm
  const algNone = signSuiteJwt(validPayload(), privateKey, { alg: 'none', typ: 'JWT' });
  const algRes = verifySuiteLicense(algNone, { publicKeyPem: publicKey, nowMs: NOW_MS });
  assert.equal(algRes.valid, false);
  assert.equal(algRes.code, 'unsupported_alg');

  // Expired token (past 30s skew)
  const expiredToken = signSuiteJwt(validPayload({ exp: NOW_SEC - 60 }), privateKey);
  const expRes = verifySuiteLicense(expiredToken, { publicKeyPem: publicKey, nowMs: NOW_MS });
  assert.equal(expRes.valid, false);
  assert.equal(expRes.code, 'token_expired');

  // Invalid payload schema (unknown app)
  const badPayloadToken = signSuiteJwt({ ...validPayload(), apps: ['unknown_app'] }, privateKey);
  const badRes = verifySuiteLicense(badPayloadToken, { publicKeyPem: publicKey, nowMs: NOW_MS });
  assert.equal(badRes.valid, false);
  assert.equal(badRes.code, 'invalid_payload');

  // Malformed token
  const malformed = verifySuiteLicense('not-a-jwt', { publicKeyPem: publicKey, nowMs: NOW_MS });
  assert.equal(malformed.valid, false);
  assert.equal(malformed.code, 'malformed_token');
});

test('resolution order: INFINIBOT_LICENSE_KEY > FLYPIC_LICENSE_KEY > file, and saveSuiteLicense uses mode 0o600', () => {
  const { publicKey, privateKey } = createEd25519Keypair();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flypic-suite-license-'));
  const licensePath = path.join(tmpDir, '.infinibot', 'license.jwt');

  try {
    const fileToken = signSuiteJwt(validPayload({ sub: 'from_file', tier: 'pro' }), privateKey);
    const flypicEnvToken = signSuiteJwt(validPayload({ sub: 'from_flypic_env', tier: 'pro' }), privateKey);
    const infinibotEnvToken = signSuiteJwt(validPayload({ sub: 'from_infinibot_env', tier: 'agency' }), privateKey);

    // Save to file and verify 0o600 permissions
    const saved = saveSuiteLicense(fileToken, { licensePath });
    assert.equal(saved.path, licensePath);
    const stat = fs.statSync(licensePath);
    assert.equal(stat.mode & 0o777, 0o600);

    // File fallback when no env vars are set
    const fromFile = verifySuiteLicense({ publicKeyPem: publicKey, nowMs: NOW_MS, env: {}, licensePath });
    assert.equal(fromFile.valid, true);
    assert.equal(fromFile.source, 'file');
    assert.equal(fromFile.payload?.sub, 'from_file');

    // FLYPIC_LICENSE_KEY overrides file
    const fromFlypic = verifySuiteLicense({
      publicKeyPem: publicKey,
      nowMs: NOW_MS,
      env: { FLYPIC_LICENSE_KEY: flypicEnvToken },
      licensePath,
    });
    assert.equal(fromFlypic.valid, true);
    assert.equal(fromFlypic.source, 'env:FLYPIC_LICENSE_KEY');
    assert.equal(fromFlypic.payload?.sub, 'from_flypic_env');

    // INFINIBOT_LICENSE_KEY overrides FLYPIC_LICENSE_KEY and file
    const fromInfiniBot = verifySuiteLicense({
      publicKeyPem: publicKey,
      nowMs: NOW_MS,
      env: {
        INFINIBOT_LICENSE_KEY: infinibotEnvToken,
        FLYPIC_LICENSE_KEY: flypicEnvToken,
      },
      licensePath,
    });
    assert.equal(fromInfiniBot.valid, true);
    assert.equal(fromInfiniBot.source, 'env:INFINIBOT_LICENSE_KEY');
    assert.equal(fromInfiniBot.tier, 'agency');
    assert.equal(fromInfiniBot.payload?.sub, 'from_infinibot_env');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SUITE_PRO_OFFER exports canonical unified $49/mo Pro and $199/mo Agency pricing', () => {
  assert.equal(SUITE_PRO_OFFER.pricingUrl, 'https://cloud.infinibotos.com/pricing');
  assert.equal(SUITE_PRO_OFFER.tiers.free.priceMonthlyUsd, 0);
  assert.equal(SUITE_PRO_OFFER.tiers.pro.priceMonthlyUsd, 49);
  assert.equal(SUITE_PRO_OFFER.tiers.agency.priceMonthlyUsd, 199);
  assert.deepEqual(
    SUITE_PRO_OFFER.apps.map((a) => a.id),
    ['infinibot', 'flypic', 'robovoice'],
  );
  assert.match(SUITE_PRO_OFFER.headline, /InfiniBot/i);
  assert.match(SUITE_PRO_OFFER.headline, /FlyPic/i);
  assert.match(SUITE_PRO_OFFER.headline, /RoboVoice/i);
});

test('Free vs Pro gates: localModels and BYOK providers are Free; Pro features unlock on Pro; /api/license is local-only', () => {
  assert.equal(hasFeature('free', 'localModels'), true);
  assert.equal(minimumPlanFor('localModels'), 'free');

  for (const byokProvider of ['openrouter', 'replicate', 'google', 'openai', 'elevenlabs']) {
    assert.equal(requiredFeatureForProvider(byokProvider), null, `${byokProvider} should be ungated`);
  }

  for (const proFeature of ['batch', 'workflows', 'visualWorkflows', 'scheduledWorkflows', 'mcp'] as const) {
    assert.equal(hasFeature('free', proFeature), false, `${proFeature} should be gated on free`);
    assert.equal(hasFeature('pro', proFeature), true, `${proFeature} should be unlocked on pro`);
  }

  assert.equal(isLocalOnlyPath('/api/license'), true);
});

