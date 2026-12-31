/**
 * Server-side store for users' provider keys. Encrypts on save, never
 * returns plaintext to callers that talk to the browser.
 */

import { prisma } from '@/lib/db';
import { encryptSecret, decryptSecret, last4 } from './crypto';
import { invalidateUserKeyCache } from './resolve';
import type { ProviderId } from './providers';

export interface SavedKeySummary {
  provider: string;
  last4: string;
  label: string | null;
  status: string;
  updatedAt: string;
}

/** Keep User.byokEnabled in sync with whether any active key exists. */
async function syncByokFlag(userId: string): Promise<boolean> {
  const count = await prisma.userProviderKey.count({ where: { userId, status: 'active' } });
  const enabled = count > 0;
  await prisma.user.update({ where: { id: userId }, data: { byokEnabled: enabled } });
  return enabled;
}

export async function listUserKeys(userId: string): Promise<SavedKeySummary[]> {
  const rows = await prisma.userProviderKey.findMany({
    where: { userId },
    select: { provider: true, last4: true, label: true, status: true, updatedAt: true },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
}

export async function saveUserKey(
  userId: string,
  provider: ProviderId,
  plainKey: string,
  label?: string | null
): Promise<{ summary: SavedKeySummary; byokEnabled: boolean }> {
  const secret = encryptSecret(plainKey);
  const data = {
    encrypted: secret.encrypted,
    iv: secret.iv,
    authTag: secret.authTag,
    last4: last4(plainKey),
    label: label?.trim().slice(0, 80) || null,
    status: 'active',
  };
  const row = await prisma.userProviderKey.upsert({
    where: { userId_provider: { userId, provider } },
    update: data,
    create: { userId, provider, ...data },
    select: { provider: true, last4: true, label: true, status: true, updatedAt: true },
  });
  invalidateUserKeyCache(userId);
  const byokEnabled = await syncByokFlag(userId);
  return { summary: { ...row, updatedAt: row.updatedAt.toISOString() }, byokEnabled };
}

export async function removeUserKey(userId: string, provider: ProviderId): Promise<{ removed: boolean; byokEnabled: boolean }> {
  const result = await prisma.userProviderKey.deleteMany({ where: { userId, provider } });
  invalidateUserKeyCache(userId);
  const byokEnabled = await syncByokFlag(userId);
  return { removed: result.count > 0, byokEnabled };
}

/** Decrypt a stored key for server-side use only (e.g. re-testing it). */
export async function getStoredKeyPlaintext(userId: string, provider: ProviderId): Promise<string | null> {
  const row = await prisma.userProviderKey.findUnique({
    where: { userId_provider: { userId, provider } },
    select: { encrypted: true, iv: true, authTag: true },
  });
  return row ? decryptSecret(row) : null;
}
