/**
 * POST /api/video — the requested length reaches the provider submit,
 * snapped/clamped to the model's real contract (video-length.ts):
 *  - Hailuo with no length → 6s (min 6), not the old hard default 5
 *  - a numeric `duration` (API/MCP clients) no longer crashes `.replace`
 *  - Wan 3.0 · Reference to Video: 15s reference + 27s → 15s, with the reason
 *    in the 202 body; a reference leaving no room → 400 before any submit
 *  - Replicate: a stale stored enum doesn't win; no-duration models get none
 * Provider submit / keys / media probe are stubbed — nothing leaves the process.
 */
import Module from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const rows: Record<string, any> = {
  'wan-video/wan-2.5-i2v-fast': { modelId: 'wan-video/wan-2.5-i2v-fast', name: 'Wan 2.5 i2v fast', provider: 'replicate', inputSchema: { duration: { type: 'enum', values: [5, 10, 15], default: 5 } } },
  'minimax/video-01': { modelId: 'minimax/video-01', name: 'Minimax video-01', provider: 'replicate', inputSchema: { duration: { type: 'enum', values: [5, 6], default: 5 } } },
};
(globalThis as any).prisma = {
  user: { findUnique: async () => ({ id: 'u1', email: 't@example.com', subscriptionStatus: 'pro', role: 'user' }), update: async () => ({}), create: async () => ({}) },
  aiModel: {
    findUnique: async ({ where }: any) => rows[where.modelId] ?? null,
    findFirst: async () => null,
    findMany: async () => [],
    upsert: async ({ create }: any) => create,
  },
  config: { findUnique: async () => null },
  userProviderKey: { findUnique: async () => null, count: async () => 0 },
  localWorker: { findMany: async () => [] },
};
process.env.DATABASE_URL ||= 'stub';

const submits: { provider: string; args: any }[] = [];
let probedSec: number | null = null;

const real = (request: string, parent: unknown) => (Module as any)._resolveFilename(request, parent);
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: unknown, ...rest: unknown[]) {
  if (request === 'server-only') return {};
  if (request === '@clerk/nextjs/server' || request === '@/lib/auth/request-auth') {
    return {
      auth: async () => ({ userId: 'u1' }),
      currentUser: async () => ({ id: 'u1', emailAddresses: [{ emailAddress: 't@example.com' }] }),
    };
  }
  const mod = origLoad.call(this, request, parent, ...rest);
  if (request === '@/lib/provider-jobs/submit') {
    const accepted = (provider: string) => async (args: any) => {
      submits.push({ provider, args });
      return { jobId: `job-${submits.length}`, provider, requestId: 'r', typicalSec: 60, maxAgeSec: 600 };
    };
    return { ...mod, submitHiggsfieldJob: accepted('higgsfield'), submitReplicateJob: accepted('replicate') };
  }
  if (request === '@/lib/higgsfield') return { ...mod, resolveHiggsfieldKey: async () => ({ key: 'id:secret', source: 'byok' }) };
  if (request === '@/lib/replicate') return { ...mod, resolveReplicateKey: async () => ({ key: 'r8_test', source: 'byok' }) };
  if (request === '@/lib/billingUtils') return { ...mod, estimateVideoCost: async () => ({ canProceed: true, estimatedCredits: 0 }) };
  if (request === '@/lib/video-probe') return { ...mod, sourceVideoSeconds: async (_u: unknown, hint: unknown) => probedSec ?? (Number(hint) || null) };
  if (request === '@/lib/local-provider/route') return { ...mod, routeLocalGeneration: async () => null };
  void real;
  return mod;
};


const VID = 'https://flypic-media.fly.storage.tigris.dev/ref/v.mp4';
const IMG = 'https://flypic-media.fly.storage.tigris.dev/ref/a.png';
const WAN3 = 'higgsfield/path:/alibaba/wan-3.0/reference-to-video';

async function post(body: Record<string, unknown>) {
  submits.length = 0;
  // Loaded lazily so the module stubs above are in place first (static imports are hoisted).
  const { POST } = await import('../../../app/api/video/route');
  const res = await POST(new Request('http://x/api/video', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json(), submit: submits[0] };
}

test('Hailuo: no length → 6s (its minimum), "5" → 6s, numeric duration accepted', async () => {
  let r = await post({ prompt: 'p', modelId: 'higgsfield/hailuo-2.3-standard-t2v' });
  assert.equal(r.status, 202, JSON.stringify(r.json));
  assert.equal(r.submit.args.params.duration, 6);
  assert.equal(r.submit.args.requestedSeconds, 6);

  r = await post({ prompt: 'p', modelId: 'higgsfield/hailuo-2.3-standard-t2v', duration: '5' });
  assert.equal(r.submit.args.params.duration, 6);
  assert.equal(r.json.duration.adjusted, true);
  assert.match(r.json.duration.message, /6 or 10s clips — using 6s/);

  r = await post({ prompt: 'p', modelId: 'higgsfield/kling-2.5-turbo-pro-t2v', duration: 10 });
  assert.equal(r.status, 202);
  assert.equal(r.submit.args.params.duration, 10);
  assert.equal(r.json.duration.adjusted, false);
});

test('Wan 3.0 r2v: 15s reference + 27s → 15s with the reason; no room → 400, nothing submitted', async () => {
  probedSec = 15; // the real file is 15s even though the client hinted 27
  let r = await post({ prompt: 'swap', modelId: WAN3, duration: '27', videoUrl: VID, videoDurationSec: 27, startImage: IMG });
  assert.equal(r.status, 202, JSON.stringify(r.json));
  assert.equal(r.submit.args.params.duration, 15);
  assert.deepEqual(r.submit.args.params.explicit, { duration: 15 });
  assert.equal(r.json.duration.seconds, 15);
  assert.match(r.json.duration.message, /reference \+ output ≤ 30s/);

  probedSec = 14.2;
  r = await post({ prompt: 'swap', modelId: WAN3, duration: '10', videoUrl: VID, startImage: IMG });
  assert.equal(r.submit.args.params.duration, 10);
  assert.equal(r.json.duration.adjusted, false);

  probedSec = 15;
  r = await post({ prompt: 'swap', modelId: WAN3, duration: '30', videoUrl: VID, startImage: IMG });
  assert.equal(r.submit.args.params.duration, 15);

  // 15s per-reference limit (live API) is enforced on the probed length.
  probedSec = 26.5;
  r = await post({ prompt: 'swap', modelId: WAN3, duration: '5', videoUrl: VID, startImage: IMG });
  assert.equal(r.status, 400);
  assert.equal(r.submit, undefined);
  probedSec = null;
});

test('discovered generic model: the picked length is sent (was dropped)', async () => {
  const r = await post({ prompt: 'p', modelId: 'higgsfield/path:/vendor/new-model/text-to-video', duration: '10' });
  assert.equal(r.status, 202, JSON.stringify(r.json));
  assert.deepEqual(r.submit.args.params.explicit, { duration: 10 });
});

test('Replicate: stale stored enum loses to the schema contract; no-duration models get none', async () => {
  let r = await post({ prompt: 'p', modelId: 'wan-video/wan-2.5-i2v-fast', duration: '15', startImage: IMG });
  assert.equal(r.status, 202, JSON.stringify(r.json));
  assert.equal(r.submit.args.input.duration, 10);
  assert.equal(r.json.duration.adjusted, true);

  r = await post({ prompt: 'p', modelId: 'minimax/video-01', duration: '10' });
  assert.equal(r.status, 202);
  assert.equal('duration' in r.submit.args.input, false);
  assert.match(r.json.duration.message, /fixed clip length/);
});
