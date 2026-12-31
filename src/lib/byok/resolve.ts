/**
 * Central provider-key resolution. Every provider call goes through
 * `resolveProviderKey(userId, provider)`:
 *
 *   1. the user's own active key (BYOK)          → source 'byok'
 *   2. the platform key (env var, then the admin
 *      Config row of the same name)              → source 'platform'
 *   3. nothing                                   → source 'none'
 *
 * PURE BYOK: there is no credit system. For a signed-in user only step 1
 * counts — `resolveProviderKey` never hands a user job the platform key, so a
 * user without their own key gets `source: 'none'` and the job is refused with
 * `provider_setup_required` (see ./policy.ts). The platform key is only for
 * system work with no user (crons, guest demo) and the free tier's capped
 * daily image allowance (`resolveProviderKeyUnrestricted` +
 * src/lib/plans/daily-limit-server.ts).
 */

import { decryptSecret, type EncryptedSecret } from './crypto';
import { PROVIDER_CATALOG, isProviderId, type ProviderId } from './providers';

export type KeySource = 'byok' | 'platform' | 'none';

export interface ResolvedKey {
  key: string | null;
  source: KeySource;
}

export interface ResolveDeps {
  /** Encrypted active key row for (userId, provider), or null */
  findUserKey: (userId: string, provider: ProviderId) => Promise<EncryptedSecret | null>;
  /** Platform key for an env var name (env, then admin Config), or null */
  getPlatformKey: (envVar: string) => Promise<string | null>;
  decrypt: (secret: EncryptedSecret) => string;
}

/** Pure resolution logic — deps injected so it is unit-testable without a DB. */
export async function resolveProviderKeyWith(
  deps: ResolveDeps,
  userId: string | null | undefined,
  provider: ProviderId
): Promise<ResolvedKey> {
  const entry = PROVIDER_CATALOG[provider];
  if (!entry) return { key: null, source: 'none' };

  if (userId) {
    // The provider's own key first, then the provider it aliases (e.g. veo → gemini).
    const candidates: ProviderId[] = entry.aliasOf ? [provider, entry.aliasOf] : [provider];
    for (const candidate of candidates) {
      try {
        const row = await deps.findUserKey(userId, candidate);
        if (row) {
          const key = deps.decrypt(row);
          if (key) return { key, source: 'byok' };
        }
      } catch (err) {
        // Undecryptable / lookup failure — treated as "no key" for this candidate.
        console.error(`[byok] Could not use stored ${candidate} key for user ${userId}:`, (err as Error)?.message);
      }
    }
  }

  const platform = await deps.getPlatformKey(entry.envVar);
  if (platform) return { key: platform, source: 'platform' };

  return { key: null, source: 'none' };
}

// ── Default (Prisma-backed) deps ─────────────────────────────────────

const USER_KEY_TTL_MS = 15_000;
const userKeyCache = new Map<string, { at: number; row: EncryptedSecret | null }>();

/** Drop cached key rows for a user (call after save/remove). */
export function invalidateUserKeyCache(userId: string): void {
  for (const k of userKeyCache.keys()) {
    if (k.startsWith(`${userId}:`)) userKeyCache.delete(k);
  }
}

const defaultDeps: ResolveDeps = {
  async findUserKey(userId, provider) {
    const cacheKey = `${userId}:${provider}`;
    const hit = userKeyCache.get(cacheKey);
    if (hit && Date.now() - hit.at < USER_KEY_TTL_MS) return hit.row;

    const { prisma } = await import('@/lib/db');
    const row = await prisma.userProviderKey.findUnique({
      where: { userId_provider: { userId, provider } },
      select: { encrypted: true, iv: true, authTag: true, status: true },
    });
    const value = row && row.status === 'active'
      ? { encrypted: row.encrypted, iv: row.iv, authTag: row.authTag }
      : null;
    userKeyCache.set(cacheKey, { at: Date.now(), row: value });
    return value;
  },
  async getPlatformKey(envVar) {
    const fromEnv = process.env[envVar];
    if (fromEnv) return fromEnv;
    try {
      const { prisma } = await import('@/lib/db');
      const config = await prisma.config.findUnique({ where: { key: envVar } });
      return config?.value || null;
    } catch (err) {
      console.error(`[byok] Config lookup for ${envVar} failed:`, (err as Error)?.message);
      return null;
    }
  },
  decrypt: decryptSecret,
};

export async function resolveProviderKey(
  userId: string | null | undefined,
  provider: ProviderId
): Promise<ResolvedKey> {
  return applyPureByokPolicy(userId, await resolveProviderKeyWith(defaultDeps, userId, provider));
}

/**
 * Resolution WITHOUT the pure-BYOK policy — may return the platform key for a
 * signed-in user. Only for the free-tier daily image allowance
 * (src/lib/plans/daily-limit-server.ts), which caps platform use itself.
 */
export async function resolveProviderKeyUnrestricted(
  userId: string | null | undefined,
  provider: ProviderId
): Promise<ResolvedKey> {
  return resolveProviderKeyWith(defaultDeps, userId, provider);
}

/**
 * Pure BYOK: a signed-in user's job never runs on the platform key — without
 * their own key the result is 'none' (→ provider_setup_required). Only system
 * work with no user (crons, guest demo) may use the platform key.
 */
export function applyPureByokPolicy(userId: string | null | undefined, resolved: ResolvedKey): ResolvedKey {
  if (userId && resolved.source === 'platform') return { key: null, source: 'none' };
  return resolved;
}

/**
 * The user's own key for a provider, or throw `ProviderSetupRequiredError`.
 * Use at the top of any route that runs a job on `provider`.
 */
export async function requireUserProviderKey(userId: string, provider: ProviderId): Promise<string> {
  const resolved = await resolveProviderKey(userId, provider);
  if (resolved.source !== 'byok' || !resolved.key) {
    const { ProviderSetupRequiredError } = await import('./policy');
    throw new ProviderSetupRequiredError(provider);
  }
  return resolved.key;
}

/** Map an AiModel.provider / registry provider string to a catalog id. */
export function toProviderId(provider: string | null | undefined): ProviderId | null {
  if (!provider) return null;
  const normalized = provider.toLowerCase().replace(/-/g, '_');
  if (normalized === 'google') return 'gemini';
  return isProviderId(normalized) ? normalized : null;
}

/** Does this user have at least one active BYOK key? */
export async function userHasAnyByokKey(userId: string): Promise<boolean> {
  const { prisma } = await import('@/lib/db');
  const count = await prisma.userProviderKey.count({ where: { userId, status: 'active' } });
  return count > 0;
}
