/**
 * Shared Offline Ed25519 Suite License Verifier.
 *
 * Verifies the unified Ed25519-signed compact JWT (`header.payload.signature`)
 * shared across the Kingly Open-Source AI Suite (InfiniBot + FlyPic + RoboVoice).
 *
 * Token lookup order (when no explicit token is passed):
 *   1. `process.env.INFINIBOT_LICENSE_KEY`
 *   2. `process.env.FLYPIC_LICENSE_KEY`
 *   3. `~/.infinibot/license.jwt`
 *
 * Verification uses Node's built-in `node:crypto` Ed25519 verification with
 * zero network calls.
 */

import { createPublicKey, verify as cryptoVerify, type KeyObject } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  SUITE_APPS,
  SUITE_PRICING_URL,
  SUITE_PRO_OFFER,
  SUITE_TIERS,
  type SuiteApp,
  type SuiteLicensePayload,
  type SuiteTier,
} from './suite-offer';

export {
  SUITE_APPS,
  SUITE_PRICING_URL,
  SUITE_PRO_OFFER,
  SUITE_TIERS,
  type SuiteApp,
  type SuiteLicensePayload,
  type SuiteTier,
};

/**
 * Built-in default Ed25519 SPKI public key for offline Suite license
 * verification. Deployments or tests may override via
 * `INFINIBOT_LICENSE_PUBLIC_KEY`, `FLYPIC_LICENSE_PUBLIC_KEY`,
 * `SUITE_LICENSE_PUBLIC_KEY`, or `options.publicKeyPem`.
 */
export const EMBEDDED_SUITE_ED25519_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEATcpOoO5TswMkG2whzSR4dQJrupmZtazSoH8wOnwBPkU=
-----END PUBLIC KEY-----`;

export type SuiteLicenseSource =
  | 'explicit'
  | 'env:INFINIBOT_LICENSE_KEY'
  | 'env:FLYPIC_LICENSE_KEY'
  | 'file'
  | 'none';

export type SuiteLicenseErrorCode =
  | 'no_license'
  | 'missing_public_key'
  | 'malformed_token'
  | 'unsupported_alg'
  | 'invalid_signature'
  | 'invalid_payload'
  | 'token_expired';

export interface VerifySuiteLicenseOptions {
  /** Override the Ed25519 public key PEM (used by tests or custom deployments). */
  publicKeyPem?: string | KeyObject | null;
  /** Override the license file path (defaults to `~/.infinibot/license.jwt`). */
  licensePath?: string;
  /** Override env lookup (defaults to `process.env`). */
  env?: Record<string, string | undefined>;
  /** Override current timestamp in ms for deterministic testing. */
  nowMs?: number;
  /** Clock skew tolerance in seconds (default 30). */
  clockSkewSec?: number;
}

export interface SuiteLicenseVerificationResult {
  valid: boolean;
  tier: SuiteTier;
  apps: SuiteApp[];
  payload: SuiteLicensePayload | null;
  source: SuiteLicenseSource;
  code?: SuiteLicenseErrorCode;
  error?: string;
}

export interface SaveSuiteLicenseOptions {
  /** Override the target path (defaults to `~/.infinibot/license.jwt`). */
  licensePath?: string;
}

export function defaultSuiteLicensePath(): string {
  return path.join(os.homedir(), '.infinibot', 'license.jwt');
}

function normalizePem(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  return raw.trim().replace(/\\n/g, '\n');
}

function resolvePublicKeys(options: VerifySuiteLicenseOptions): Array<string | KeyObject> {
  if (options.publicKeyPem !== undefined) {
    if (!options.publicKeyPem) return [];
    if (typeof options.publicKeyPem === 'string') {
      const normalized = normalizePem(options.publicKeyPem);
      return normalized ? [normalized] : [];
    }
    return [options.publicKeyPem];
  }

  const env = options.env ?? process.env;
  const envKeys = [
    env.INFINIBOT_LICENSE_PUBLIC_KEY,
    env.FLYPIC_LICENSE_PUBLIC_KEY,
    env.SUITE_LICENSE_PUBLIC_KEY,
  ]
    .map(normalizePem)
    .filter((v): v is string => !!v);

  return [...envKeys, EMBEDDED_SUITE_ED25519_PUBLIC_KEY];
}

function readTokenFromSources(
  explicitToken: string | undefined,
  options: VerifySuiteLicenseOptions,
): { token: string | null; source: SuiteLicenseSource } {
  if (explicitToken !== undefined) {
    const trimmed = explicitToken.trim().replace(/^Bearer\s+/i, '');
    return { token: trimmed || null, source: 'explicit' };
  }

  const env = options.env ?? process.env;
  const infinibotKey = env.INFINIBOT_LICENSE_KEY?.trim().replace(/^Bearer\s+/i, '');
  if (infinibotKey) {
    return { token: infinibotKey, source: 'env:INFINIBOT_LICENSE_KEY' };
  }

  const flypicKey = env.FLYPIC_LICENSE_KEY?.trim().replace(/^Bearer\s+/i, '');
  if (flypicKey) {
    return { token: flypicKey, source: 'env:FLYPIC_LICENSE_KEY' };
  }

  const filePath = options.licensePath ?? defaultSuiteLicensePath();
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8').trim().replace(/^Bearer\s+/i, '');
      if (content) return { token: content, source: 'file' };
    }
  } catch {
    // Unreadable license file is treated as absent.
  }

  return { token: null, source: 'none' };
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

function isSuiteTier(value: unknown): value is SuiteTier {
  return typeof value === 'string' && (SUITE_TIERS as readonly string[]).includes(value);
}

function isSuiteApp(value: unknown): value is SuiteApp {
  return typeof value === 'string' && (SUITE_APPS as readonly string[]).includes(value);
}

function validatePayload(raw: Record<string, unknown>): SuiteLicensePayload | null {
  if (typeof raw.sub !== 'string' || !raw.sub.trim()) return null;
  if (raw.email !== undefined && typeof raw.email !== 'string') return null;
  if (!isSuiteTier(raw.tier)) return null;
  if (!Array.isArray(raw.apps) || !raw.apps.every(isSuiteApp)) return null;
  if (typeof raw.exp !== 'number' || !Number.isFinite(raw.exp)) return null;
  if (raw.iat !== undefined && (typeof raw.iat !== 'number' || !Number.isFinite(raw.iat))) {
    return null;
  }

  const payload: SuiteLicensePayload = {
    sub: raw.sub,
    tier: raw.tier,
    apps: Array.from(new Set(raw.apps)),
    exp: raw.exp,
  };
  if (raw.email !== undefined) payload.email = raw.email;
  if (raw.iat !== undefined) payload.iat = raw.iat;
  return payload;
}

function fail(
  source: SuiteLicenseSource,
  code: SuiteLicenseErrorCode,
  error: string,
): SuiteLicenseVerificationResult {
  return {
    valid: false,
    tier: 'free',
    apps: [],
    payload: null,
    source,
    code,
    error,
  };
}

/**
 * Verify an Ed25519-signed compact Suite JWT completely offline.
 *
 * Accepts either:
 *   - `verifySuiteLicense()` (auto-resolves from env vars or `~/.infinibot/license.jwt`)
 *   - `verifySuiteLicense(options)`
 *   - `verifySuiteLicense(token, options)`
 */
export function verifySuiteLicense(
  tokenOrOptions?: string | VerifySuiteLicenseOptions | null,
  maybeOptions?: VerifySuiteLicenseOptions,
): SuiteLicenseVerificationResult {
  let explicitToken: string | undefined;
  let options: VerifySuiteLicenseOptions;

  if (typeof tokenOrOptions === 'string') {
    explicitToken = tokenOrOptions;
    options = maybeOptions ?? {};
  } else if (tokenOrOptions === null) {
    explicitToken = '';
    options = maybeOptions ?? {};
  } else {
    explicitToken = undefined;
    options = tokenOrOptions ?? {};
  }

  const { token, source } = readTokenFromSources(explicitToken, options);
  if (!token) {
    return fail(source, 'no_license', 'No Suite license key found.');
  }

  const candidateKeys = resolvePublicKeys(options);
  if (candidateKeys.length === 0) {
    return fail(source, 'missing_public_key', 'Suite license public key is not configured.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return fail(source, 'malformed_token', 'Suite license must be a compact JWT (header.payload.signature).');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: unknown; typ?: unknown }>(headerB64);
  const rawPayload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);
  if (!header || !rawPayload || !sigB64 || !/^[A-Za-z0-9_-]+$/.test(sigB64)) {
    return fail(source, 'malformed_token', 'Suite license header, payload, or signature is malformed.');
  }

  if (header.alg !== 'EdDSA') {
    return fail(
      source,
      'unsupported_alg',
      `Unsupported license algorithm "${String(header.alg)}" (EdDSA required).`,
    );
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'ascii');
  const signature = Buffer.from(sigB64, 'base64url');
  if (signature.length === 0) {
    return fail(source, 'malformed_token', 'Suite license signature is empty.');
  }

  let signatureValid = false;
  for (const keyCandidate of candidateKeys) {
    try {
      const keyObj = typeof keyCandidate === 'string' ? createPublicKey(keyCandidate) : keyCandidate;
      if (keyObj.asymmetricKeyType !== 'ed25519') continue;
      if (cryptoVerify(null, signingInput, keyObj, signature)) {
        signatureValid = true;
        break;
      }
    } catch {
      // Try next candidate key.
    }
  }

  if (!signatureValid) {
    return fail(source, 'invalid_signature', 'Suite license Ed25519 signature verification failed.');
  }

  const payload = validatePayload(rawPayload);
  if (!payload) {
    return fail(
      source,
      'invalid_payload',
      'Suite license payload is missing required fields (sub, tier, apps, exp).',
    );
  }

  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const skew = Math.max(0, options.clockSkewSec ?? 30);
  if (nowSec >= payload.exp + skew) {
    return fail(source, 'token_expired', 'Suite license has expired.');
  }

  return {
    valid: true,
    tier: payload.tier,
    apps: payload.apps,
    payload,
    source,
  };
}

/**
 * Returns true when a valid Suite Pro or Agency license covering FlyPic is active.
 */
export function hasFlypicProLicense(options?: VerifySuiteLicenseOptions): boolean {
  const result = verifySuiteLicense(options);
  return (
    result.valid &&
    (result.tier === 'pro' || result.tier === 'agency') &&
    result.apps.includes('flypic')
  );
}

/**
 * Persist a Suite license JWT to `~/.infinibot/license.jwt` (mode `0o600`).
 */
export function saveSuiteLicense(
  token: string,
  options: SaveSuiteLicenseOptions = {},
): { path: string } {
  const trimmed = typeof token === 'string' ? token.trim().replace(/^Bearer\s+/i, '') : '';
  if (!trimmed || trimmed.split('.').length !== 3) {
    throw new Error('Suite license must be a valid compact JWT (header.payload.signature).');
  }

  const targetPath = options.licensePath ?? defaultSuiteLicensePath();
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(targetPath, `${trimmed}\n`, { encoding: 'utf8', mode: 0o600 });
  // Explicitly enforce 0o600 regardless of process umask or pre-existing permissions.
  fs.chmodSync(targetPath, 0o600);
  return { path: targetPath };
}
