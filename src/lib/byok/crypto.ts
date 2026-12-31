/**
 * BYOK secret encryption — AES-256-GCM.
 *
 * The master key comes from env `BYOK_ENCRYPTION_KEY` (64 hex chars = 32 bytes).
 * Each secret gets a fresh random 96-bit IV; ciphertext, IV and auth tag are
 * stored separately (base64) on UserProviderKey. Never log plaintext.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;

export interface EncryptedSecret {
  encrypted: string;
  iv: string;
  authTag: string;
}

export class ByokCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ByokCryptoError';
  }
}

/** Read + validate the master key. Throws a clear error if missing/malformed. */
export function getEncryptionKey(): Buffer {
  const hex = process.env.BYOK_ENCRYPTION_KEY?.trim();
  if (!hex) {
    throw new ByokCryptoError(
      'BYOK_ENCRYPTION_KEY is not set. Generate one with `openssl rand -hex 32` and set it in the environment.'
    );
  }
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new ByokCryptoError(
      'BYOK_ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes). Generate one with `openssl rand -hex 32`.'
    );
  }
  return Buffer.from(hex, 'hex');
}

/** True when the master key is present and well-formed (no throw). */
export function isByokCryptoConfigured(): boolean {
  try {
    getEncryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string): EncryptedSecret {
  if (typeof plain !== 'string' || plain.length === 0) {
    throw new ByokCryptoError('Cannot encrypt an empty secret');
  }
  const key = getEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    encrypted: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
  };
}

export function decryptSecret(secret: EncryptedSecret): string {
  const key = getEncryptionKey();
  try {
    const decipher = createDecipheriv(ALGO, key, Buffer.from(secret.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(secret.authTag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(secret.encrypted, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    // Wrong master key or tampered ciphertext — GCM auth failed.
    throw new ByokCryptoError('Failed to decrypt secret (wrong BYOK_ENCRYPTION_KEY or corrupted data)');
  }
}

/** Last 4 characters, for the `•••• abcd` display. */
export function last4(plain: string): string {
  return plain.slice(-4);
}
