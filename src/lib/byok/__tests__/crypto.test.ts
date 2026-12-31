import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret, getEncryptionKey, last4, ByokCryptoError } from '../crypto';

const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);

test('round-trips a secret', () => {
  process.env.BYOK_ENCRYPTION_KEY = KEY_A;
  const plain = ['sk-or-v1', 'super-secret-key-1234'].join('-');
  const enc = encryptSecret(plain);
  assert.notEqual(enc.encrypted, plain);
  assert.ok(!enc.encrypted.includes('super-secret'));
  assert.equal(decryptSecret(enc), plain);
});

test('uses a fresh IV per encryption', () => {
  process.env.BYOK_ENCRYPTION_KEY = KEY_A;
  const a = encryptSecret('same-secret-value');
  const b = encryptSecret('same-secret-value');
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.encrypted, b.encrypted);
});

test('fails to decrypt with a different master key', () => {
  process.env.BYOK_ENCRYPTION_KEY = KEY_A;
  const enc = encryptSecret('r8_abcdefghijklmnop');
  process.env.BYOK_ENCRYPTION_KEY = KEY_B;
  assert.throws(() => decryptSecret(enc), ByokCryptoError);
});

test('detects tampered ciphertext', () => {
  process.env.BYOK_ENCRYPTION_KEY = KEY_A;
  const enc = encryptSecret('r8_abcdefghijklmnop');
  const bytes = Buffer.from(enc.encrypted, 'base64');
  bytes[0] ^= 0xff;
  assert.throws(() => decryptSecret({ ...enc, encrypted: bytes.toString('base64') }), ByokCryptoError);
});

test('throws clearly when the master key is missing or the wrong length', () => {
  delete process.env.BYOK_ENCRYPTION_KEY;
  assert.throws(() => getEncryptionKey(), /BYOK_ENCRYPTION_KEY is not set/);
  process.env.BYOK_ENCRYPTION_KEY = 'abc123';
  assert.throws(() => encryptSecret('x'.repeat(20)), /64 hex characters/);
  process.env.BYOK_ENCRYPTION_KEY = 'z'.repeat(64);
  assert.throws(() => getEncryptionKey(), /64 hex characters/);
});

test('last4 returns the trailing four characters', () => {
  assert.equal(last4(['sk-or-v1', 'abcd1234'].join('-')), '1234');
});
