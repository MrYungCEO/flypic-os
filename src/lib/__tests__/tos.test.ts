import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    CURRENT_TOS_VERSION,
    TOS_ACCEPTED_STORAGE_KEY,
    checkTosNeedsAcceptance,
    readTosMemo,
    tosNeedsAcceptance,
    writeTosMemo,
} from '../tos';

const res = (status: number, body: unknown) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
});

test('only explicit accepted:false prompts', () => {
    assert.equal(tosNeedsAcceptance(true, { accepted: false }), true);
    assert.equal(tosNeedsAcceptance(true, { accepted: true }), false);
    assert.equal(tosNeedsAcceptance(true, {}), false); // accepted undefined
    assert.equal(tosNeedsAcceptance(false, { error: 'Unauthorized' }), false); // 401
    assert.equal(tosNeedsAcceptance(false, { error: 'Failed' }), false); // 500
    assert.equal(tosNeedsAcceptance(true, null), false);
});

test('401 retries once then fails open (no prompt)', async () => {
    let calls = 0;
    const needs = await checkTosNeedsAcceptance(async () => { calls++; return res(401, { error: 'Unauthorized' }); }, 1);
    assert.equal(needs, false);
    assert.equal(calls, 2);
});

test('401 then accepted:false on retry prompts', async () => {
    let calls = 0;
    const needs = await checkTosNeedsAcceptance(async () => (++calls === 1 ? res(401, {}) : res(200, { accepted: false })), 1);
    assert.equal(needs, true);
});

test('5xx and network errors fail open', async () => {
    assert.equal(await checkTosNeedsAcceptance(async () => res(500, { error: 'x' }), 1), false);
    assert.equal(await checkTosNeedsAcceptance(async () => { throw new Error('net'); }, 1), false);
    assert.equal(await checkTosNeedsAcceptance(async () => res(200, { accepted: false }), 1), true);
});

test('localStorage memo round-trips the current version and tolerates broken storage', () => {
    const m = new Map<string, string>();
    const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    assert.equal(readTosMemo(storage), false);
    writeTosMemo(storage);
    assert.equal(m.get(TOS_ACCEPTED_STORAGE_KEY), CURRENT_TOS_VERSION);
    assert.equal(readTosMemo(storage), true);
    m.set(TOS_ACCEPTED_STORAGE_KEY, '2025-01-01'); // stale version → re-check
    assert.equal(readTosMemo(storage), false);
    const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    assert.equal(readTosMemo(throwing), false);
    assert.doesNotThrow(() => writeTosMemo(throwing));
    assert.equal(readTosMemo(null), false);
});
