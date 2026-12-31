/**
 * Higgsfield job-path hardening (mocked fetch — no live API):
 *  - unreachable source image → clear early error, Higgsfield never called
 *  - failed status → specific message with the request id
 *  - generic "Generation failed" → resubmitted once, then gives up
 *  - nsfw → content-filter message, never retried
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  runHiggsfield,
  HIGGSFIELD,
  HIGGSFIELD_SOURCE_IMAGE_UNREACHABLE,
  isHiggsfieldInputError,
  isHiggsfieldJobError,
  HiggsfieldJobError,
} from '../../higgsfield';

const SRC = 'https://flypic-media.fly.storage.tigris.dev/hf-source-u1-1.png';
const MODEL = 'higgsfield/kling-2.5-turbo-pro-t2v'; // switches to i2v with an image
const KEY = 'test-id:test-secret'; // fake, never sent anywhere real
const OPTS = { key: KEY, maxWaitMs: 120_000, pollIntervalMs: 1 };

type Call = { url: string; method: string };
const realFetch = globalThis.fetch;
const realLog = console.log;
const realWarn = console.warn;

/** Install a fetch mock; `statusFor(n)` = status body for the n-th submitted request. */
function mockFetch(opts: { sourceStatus?: number; statusFor?: (n: number) => Record<string, unknown> }) {
  const calls: Call[] = [];
  let submitted = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ url, method });
    if (url === SRC) return new Response(null, { status: opts.sourceStatus ?? 200 });
    if (url.startsWith(HIGGSFIELD.baseUrl) && url.includes('/requests/')) {
      const id = url.split('/requests/')[1].split('/')[0];
      const n = Number(id.replace('req-', ''));
      return Response.json({ request_id: id, ...(opts.statusFor?.(n) ?? { status: 'completed', video: { url: 'https://out/v.mp4' } }) });
    }
    if (url.startsWith(HIGGSFIELD.baseUrl) && method === 'POST') {
      submitted += 1;
      return Response.json({ request_id: `req-${submitted}`, status: 'queued' });
    }
    throw new Error(`unexpected fetch ${method} ${url}`);
  }) as typeof fetch;
  console.log = () => {};
  console.warn = () => {};
  return { calls, submits: () => calls.filter((c) => c.method === 'POST' && c.url.startsWith(HIGGSFIELD.baseUrl)).length };
}

afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
  console.warn = realWarn;
});

test('unreachable source image fails early with a clear message and never calls Higgsfield', async () => {
  const m = mockFetch({ sourceStatus: 403 });
  await assert.rejects(
    runHiggsfield(MODEL, { prompt: 'p', imageUrl: SRC }, OPTS),
    (err: unknown) => isHiggsfieldInputError(err) && (err as Error).message === HIGGSFIELD_SOURCE_IMAGE_UNREACHABLE,
  );
  assert.equal(m.submits(), 0);
  assert.equal(m.calls.filter((c) => c.url.startsWith(HIGGSFIELD.baseUrl)).length, 0);
  assert.ok(m.calls.some((c) => c.url === SRC && c.method === 'HEAD'));
});

test('reachable source image is checked then submitted', async () => {
  const m = mockFetch({});
  const r = await runHiggsfield(MODEL, { prompt: 'p', imageUrl: SRC }, OPTS);
  assert.equal(r.url, 'https://out/v.mp4');
  assert.equal(r.request.request_id, 'req-1');
  assert.equal(m.submits(), 1);
  assert.ok(m.calls.findIndex((c) => c.url === SRC) < m.calls.findIndex((c) => c.method === 'POST'));
});

test('HEAD 405 falls back to a ranged GET', async () => {
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method || 'GET').toUpperCase();
    calls.push(method);
    if (method === 'HEAD') return new Response(null, { status: 405 });
    assert.equal((init?.headers as Record<string, string>).Range, 'bytes=0-0');
    return new Response('x', { status: 206 });
  }) as typeof fetch;
  const { isSourceUrlReachable } = await import('../../higgsfield');
  assert.equal(await isSourceUrlReachable(SRC), true);
  assert.deepEqual(calls, ['HEAD', 'GET']);
});

test('failed status with a reason → specific message incl. request id, no retry', async () => {
  const m = mockFetch({ statusFor: () => ({ status: 'failed', error: 'Face not detected in input image' }) });
  await assert.rejects(runHiggsfield(MODEL, { prompt: 'p', imageUrl: SRC }, OPTS), (err: unknown) => {
    assert.ok(isHiggsfieldJobError(err));
    assert.equal((err as HiggsfieldJobError).requestId, 'req-1');
    assert.match((err as Error).message, /request req-1/);
    assert.match((err as Error).message, /Face not detected/);
    return true;
  });
  assert.equal(m.submits(), 1);
});

test('generic "Generation failed" is resubmitted once, then gives up with the request id', async () => {
  const m = mockFetch({ statusFor: () => ({ status: 'failed', error: 'Generation failed' }) });
  await assert.rejects(runHiggsfield(MODEL, { prompt: 'p', imageUrl: SRC }, OPTS), (err: unknown) => {
    assert.ok(isHiggsfieldJobError(err));
    assert.equal(
      (err as Error).message,
      "Higgsfield couldn't generate this (request req-2). It may be the source image or a content restriction — try a different image/prompt.",
    );
    assert.notEqual((err as Error).message, 'Generation failed');
    return true;
  });
  assert.equal(m.submits(), 2);
});

test('generic failure then success on the resubmit returns the output', async () => {
  const m = mockFetch({
    statusFor: (n) => (n === 1 ? { status: 'failed', error: null } : { status: 'completed', images: [{ url: 'https://out/i.png' }] }),
  });
  const r = await runHiggsfield(MODEL, { prompt: 'p', imageUrl: SRC }, OPTS);
  assert.equal(r.url, 'https://out/i.png');
  assert.equal(r.request.request_id, 'req-2');
  assert.equal(m.submits(), 2);
});

test('nsfw → content-filter message with request id, never retried', async () => {
  const m = mockFetch({ statusFor: () => ({ status: 'nsfw' }) });
  await assert.rejects(runHiggsfield(MODEL, { prompt: 'p', imageUrl: SRC }, OPTS), (err: unknown) => {
    assert.ok(isHiggsfieldJobError(err));
    assert.match((err as Error).message, /Higgsfield declined this request \(content filter\)/);
    assert.match((err as Error).message, /req-1/);
    assert.equal((err as HiggsfieldJobError).retryable, false);
    return true;
  });
  assert.equal(m.submits(), 1);
});

test('a 4xx on submit is not retried', async () => {
  let posts = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === SRC) return new Response(null, { status: 200 });
    posts += 1;
    return new Response(JSON.stringify({ detail: 'bad input' }), { status: 422 });
  }) as typeof fetch;
  console.log = () => {};
  console.warn = () => {};
  await assert.rejects(runHiggsfield(MODEL, { prompt: 'p', imageUrl: SRC }, OPTS), /422 - bad input/);
  assert.equal(posts, 1);
});

test('text-only request skips the source check', async () => {
  const m = mockFetch({});
  await runHiggsfield(MODEL, { prompt: 'p' }, OPTS);
  assert.equal(m.calls.filter((c) => c.url === SRC).length, 0);
  assert.equal(m.submits(), 1);
});
