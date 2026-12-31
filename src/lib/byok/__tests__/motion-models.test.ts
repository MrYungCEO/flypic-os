/**
 * Motion-swap models (src/lib/motion-models.ts) — the one list behind the
 * studio Motion mode, the Motion Transfer page and POST /api/motion-transfer:
 *  - list shape: every entry derived from a catalog contract, required video + image
 *  - plan gating: Higgsfield entries need the `higgsfield` feature (Pro), Replicate none
 *  - the route accepts every key (reaches the plan / key gates) and rejects unknown keys
 *  - bodies the route sends for Kling 3 Motion Control and Wan 3.0 motion use
 */
import Module from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// ── Stubs (before the route loads): Clerk session + Prisma ───────────────────
let plan = 'free';
const stubPrisma = {
  user: { findUnique: async () => ({ subscriptionStatus: plan, role: 'user' }) },
  userProviderKey: { findUnique: async () => null, count: async () => 0 },
  config: { findUnique: async () => null },
  generation: { create: async () => ({}) },
  aiModel: { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], upsert: async ({ create }: any) => create },
};
(globalThis as any).prisma = stubPrisma;
process.env.DATABASE_URL ||= 'stub';
delete process.env.HIGGSFIELD_API_KEY;
delete process.env.REPLICATE_API_TOKEN;

const clerkStub = {
  auth: async () => ({ userId: 'user_motion_test' }),
  currentUser: async () => ({ id: 'user_motion_test', emailAddresses: [{ emailAddress: 't@example.com' }] }),
};
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...rest: unknown[]) {
  if (request === '@clerk/nextjs/server') return clerkStub;
  return origLoad.call(this, request, ...rest);
};

import {
  MOTION_MODELS,
  DEFAULT_MOTION_MODEL_KEY,
  getMotionModel,
  isMotionModelKey,
  motionModelsByProvider,
  motionOutputDuration,
  motionHiggsfieldParams,
} from '../../motion-models';
import { HIGGSFIELD_VIDEO_ENDPOINTS, getHiggsfieldModel, prepareHiggsfieldRequest } from '../../higgsfield';
import { REPLICATE_VIDEO_INPUTS } from '../../video-input';
import { hasFeature, requiredFeatureForProvider } from '../../plans/features';

const VID = 'https://flypic-media.fly.storage.tigris.dev/motion-transfer/video-dance.mp4';
const IMG = (n: number) => `https://flypic-media.fly.storage.tigris.dev/motion-transfer/char-${n}.png`;

const EXPECTED_KEYS = [
  'kling-v2.6-motion-control',
  'higgsfield-genjutsu',
  'higgsfield-kling-3-mc-pro',
  'higgsfield-kling-3-mc-std',
  'higgsfield-kling-2.6-mc-pro',
  'higgsfield-kling-2.6-mc-std',
  'higgsfield-wan-3.0-prime-r2v',
  'higgsfield-wan-3.0-r2v',
  'higgsfield-wan-2.7-r2v',
];

// ── List shape ──────────────────────────────────────────────────────────────

test('motion list: the expected keys, unique, Replicate Kling 2.6 is the default', () => {
  assert.deepEqual(MOTION_MODELS.map((m) => m.key), EXPECTED_KEYS);
  assert.equal(new Set(MOTION_MODELS.map((m) => m.key)).size, MOTION_MODELS.length);
  assert.equal(MOTION_MODELS[0].key, DEFAULT_MOTION_MODEL_KEY);
  assert.equal(getMotionModel(DEFAULT_MOTION_MODEL_KEY)!.modelId, 'kwaivgi/kling-v2.6-motion-control');
});

test('motion list: every entry needs a video + ≥1 character image and carries limits + evidence', () => {
  for (const m of MOTION_MODELS) {
    assert.equal(m.video.mode, 'required', m.key);
    assert.ok(m.video.formats.length > 0, m.key);
    assert.ok(m.video.maxSizeMb > 0 && m.video.maxSizeMb <= 100, m.key);
    assert.ok(m.images.min === 1 && m.images.max >= 1, `${m.key} images`);
    assert.ok(m.images.maxSizeMb > 0, m.key);
    assert.match(m.evidence, /^https:\/\//, m.key);
    assert.ok(m.label && m.output, m.key);
    assert.deepEqual(m.readiness, { modelId: m.modelId, provider: m.provider, type: 'video', name: m.label });
    if (m.prompt === 'required') assert.ok(m.defaultPrompt, `${m.key} needs a default prompt`);
    if (m.defaultResolution) assert.ok(m.resolutions.includes(m.defaultResolution), m.key);
  }
});

test('motion list: derived from the catalogs (no duplicated contracts)', () => {
  const replicate = MOTION_MODELS.filter((m) => m.provider === 'replicate');
  for (const m of replicate) assert.equal(m.video.evidence, REPLICATE_VIDEO_INPUTS[m.modelId].evidence);
  for (const m of MOTION_MODELS.filter((x) => x.provider === 'higgsfield')) {
    const model = getHiggsfieldModel(m.modelId);
    assert.ok(model, `${m.key} resolves to a Higgsfield model`);
    const ep = HIGGSFIELD_VIDEO_ENDPOINTS.find((e) => e.endpoint === model!.endpoint);
    assert.ok(ep, `${m.key} endpoint is in HIGGSFIELD_VIDEO_ENDPOINTS`);
    assert.equal(m.video.evidence, ep!.videoInput.evidence);
    assert.equal(m.video.maxDurationSec, ep!.videoInput.maxDurationSec);
    assert.equal(model!.videoInput?.field, ep!.videoInput.field);
  }
});

test('motion list: documented image counts and kinds', () => {
  const imgs = Object.fromEntries(MOTION_MODELS.map((m) => [m.key, m.images.max]));
  assert.deepEqual(imgs, {
    'kling-v2.6-motion-control': 1,
    'higgsfield-genjutsu': 8,
    'higgsfield-kling-3-mc-pro': 1,
    'higgsfield-kling-3-mc-std': 1,
    'higgsfield-kling-2.6-mc-pro': 1,
    'higgsfield-kling-2.6-mc-std': 1,
    'higgsfield-wan-3.0-prime-r2v': 10, // image_urls maxItems 10 (docs)
    'higgsfield-wan-3.0-r2v': 10,
    'higgsfield-wan-2.7-r2v': 4, // ≤5 references combined, one is the video
  });
  for (const k of ['higgsfield-wan-3.0-prime-r2v', 'higgsfield-wan-3.0-r2v', 'higgsfield-wan-2.7-r2v']) {
    assert.equal(getMotionModel(k)!.kind, 'reference-guided', k);
    assert.equal(getMotionModel(k)!.prompt, 'required', k);
  }
  for (const k of EXPECTED_KEYS.slice(0, 6)) assert.equal(getMotionModel(k)!.kind, 'motion-control', k);
  // Kling motion control: 3–30s MP4/MOV driving video.
  const k3 = getMotionModel('higgsfield-kling-3-mc-pro')!;
  assert.equal(k3.video.minDurationSec, 3);
  assert.equal(k3.video.maxDurationSec, 30);
  assert.deepEqual([...k3.video.formats], ['mp4', 'mov']);
  assert.deepEqual([...getMotionModel('higgsfield-genjutsu')!.resolutions], ['480p', '720p', '1080p']);
  assert.deepEqual([...k3.resolutions], []);
});

test('motion list: excluded endpoints stay out (no image field / not a motion source)', () => {
  const ids = new Set(MOTION_MODELS.map((m) => getHiggsfieldModel(m.modelId)?.endpoint ?? m.modelId));
  for (const ep of [
    '/wan/v2.6/reference-to-video',
    '/kling-video/o3/video-reference',
    '/kling-video/omni/video-reference',
    '/bytedance/seedance-2.5/reference-to-video',
    '/bytedance/seedance-2.0/reference-to-video',
    '/minimax/h3/reference-to-video',
    '/higgsfield/genjutsu/object-swap/v1.0',
    '/higgsfield/cinema-studio/4.0',
  ]) assert.ok(!ids.has(ep), ep);
});

test('motion list: grouped by provider in list order', () => {
  const groups = motionModelsByProvider();
  assert.deepEqual(groups.map((g) => g.provider), ['replicate', 'higgsfield']);
  assert.equal(groups.reduce((n, g) => n + g.models.length, 0), MOTION_MODELS.length);
  assert.ok(isMotionModelKey('higgsfield-genjutsu'));
  assert.ok(!isMotionModelKey('higgsfield/genjutsu-motion-transfer'));
  assert.equal(getMotionModel('nope'), null);
});

// ── Plan gating ─────────────────────────────────────────────────────────────

test('plan gating: Higgsfield entries need the Pro `higgsfield` feature, Replicate is open', () => {
  for (const m of MOTION_MODELS) {
    assert.equal(m.planFeature, requiredFeatureForProvider(m.provider), m.key);
    if (m.provider === 'higgsfield') {
      assert.equal(m.planFeature, 'higgsfield');
      assert.equal(hasFeature('free', m.planFeature!), false);
      assert.equal(hasFeature('starter', m.planFeature!), false);
      assert.equal(hasFeature('pro', m.planFeature!), true);
      assert.equal(hasFeature('creator', m.planFeature!), true); // archived → Pro
    } else {
      assert.equal(m.planFeature, null);
    }
  }
});

// ── Bodies the route sends ──────────────────────────────────────────────────

test('Kling 3 Motion Control body: image_url + video_url (+ prompt), no duration/resolution', () => {
  for (const key of ['higgsfield-kling-3-mc-pro', 'higgsfield-kling-3-mc-std']) {
    const m = getMotionModel(key)!;
    const params = motionHiggsfieldParams(m, { prompt: ' smooth moves ', videoUrl: VID, imageUrls: [IMG(1)], resolution: '1080p', sourceSec: 12 });
    const { model, input } = prepareHiggsfieldRequest(m.modelId, params);
    assert.equal(model.endpoint, key.endsWith('pro') ? '/kling-video/v3/motion-control/pro' : '/kling-video/v3/motion-control/std');
    assert.deepEqual(input, { prompt: 'smooth moves', video_url: VID, image_url: IMG(1) });
  }
  // prompt optional → omitted when empty
  const m = getMotionModel('higgsfield-kling-3-mc-std')!;
  const { input } = prepareHiggsfieldRequest(m.modelId, motionHiggsfieldParams(m, { videoUrl: VID, imageUrls: [IMG(1)] }));
  assert.deepEqual(input, { video_url: VID, image_url: IMG(1) });
});

test('Wan 3.0 motion use: video_urls + image_urls + default prompt + source-length duration', () => {
  for (const key of ['higgsfield-wan-3.0-r2v', 'higgsfield-wan-3.0-prime-r2v']) {
    const m = getMotionModel(key)!;
    const params = motionHiggsfieldParams(m, { prompt: '', videoUrl: VID, imageUrls: [IMG(1), IMG(2)], sourceSec: 7.6 });
    const { model, input } = prepareHiggsfieldRequest(m.modelId, params);
    assert.equal(model.endpoint, key.includes('prime') ? '/alibaba/wan-3.0-prime/reference-to-video' : '/alibaba/wan-3.0/reference-to-video');
    assert.deepEqual(input, {
      prompt: m.defaultPrompt,
      video_urls: [VID],
      image_urls: [IMG(1), IMG(2)],
      duration: 8,
      resolution: '720p',
    });
  }
  const m = getMotionModel('higgsfield-wan-3.0-r2v')!;
  // typed prompt wins; picked resolution kept; output matches a 12s source
  const { input } = prepareHiggsfieldRequest(m.modelId, motionHiggsfieldParams(m, { prompt: 'dance', videoUrl: VID, imageUrls: [IMG(1)], resolution: '1080p', sourceSec: 12 }));
  assert.equal(input.prompt, 'dance');
  assert.equal(input.duration, 12);
  assert.equal(input.resolution, '1080p');
  // Reference + output ≤ 30s: a 45s source leaves no room → clear error before any paid call
  // (was: duration 30 → Higgsfield "combined duration … exceeds this model's limit").
  assert.throws(() => motionHiggsfieldParams(m, { videoUrl: VID, imageUrls: [IMG(1)], sourceSec: 45 }), /reference \+ output ≤ 30s/);
  assert.equal(motionOutputDuration(m, null), 5);
  assert.equal(motionOutputDuration(getMotionModel('higgsfield-wan-2.7-r2v')!, 1), 2);
  assert.equal(motionOutputDuration(getMotionModel('higgsfield-genjutsu')!, 12), null);
});

test('Wan 2.7 motion use: one video + at most 4 images (5 refs combined)', () => {
  const m = getMotionModel('higgsfield-wan-2.7-r2v')!;
  const imgs = Array.from({ length: 6 }, (_, i) => IMG(i));
  const { input } = prepareHiggsfieldRequest(m.modelId, motionHiggsfieldParams(m, { videoUrl: VID, imageUrls: imgs, sourceSec: 6 }));
  assert.deepEqual(input.video_urls, [VID]);
  assert.equal((input.image_urls as string[]).length, 4);
  assert.equal(input.duration, 6);
});

test('Genjutsu via the shared list: same body as before (video_url + image_urls + resolution)', () => {
  const m = getMotionModel('higgsfield-genjutsu')!;
  const { input } = prepareHiggsfieldRequest(m.modelId, motionHiggsfieldParams(m, { videoUrl: VID, imageUrls: [IMG(1), IMG(2)], resolution: '480p', sourceSec: 9 }));
  assert.deepEqual(input, { video_url: VID, image_urls: [IMG(1), IMG(2)], resolution: '480p' });
});

// ── Route: model map ────────────────────────────────────────────────────────

async function post(fields: Record<string, string | string[]>) {
  const { POST } = await import('../../../app/api/motion-transfer/route');
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) fd.append(k, x);
  const res = await POST(new Request('http://localhost/api/motion-transfer', { method: 'POST', body: fd }));
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const VALID = { videoUrl: VID, imageUrl: IMG(1), videoDurationSec: '6' };

test('route: unknown model keys are rejected with 400', async () => {
  for (const key of ['nope', 'higgsfield/genjutsu-motion-transfer', 'kwaivgi/kling-v2.6-motion-control', 'higgsfield-wan-2.6-r2v']) {
    const r = await post({ ...VALID, model: key });
    assert.equal(r.status, 400, key);
    assert.match(r.body.error, /Unknown motion transfer model/, key);
  }
});

test('route: every Higgsfield key is accepted — free plan hits the Pro plan gate (402 feature_locked)', async () => {
  plan = 'free';
  for (const m of MOTION_MODELS.filter((x) => x.provider === 'higgsfield')) {
    const r = await post({ ...VALID, model: m.key });
    assert.equal(r.status, 402, `${m.key}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.code, 'feature_locked');
    assert.equal(r.body.feature, 'higgsfield');
  }
});

test('route: every Higgsfield key on Pro without a key → 428 provider_setup_required (higgsfield)', async () => {
  plan = 'pro';
  for (const m of MOTION_MODELS.filter((x) => x.provider === 'higgsfield')) {
    const r = await post({ ...VALID, model: m.key });
    assert.equal(r.status, 428, `${m.key}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.code, 'provider_setup_required');
    assert.equal(r.body.provider, 'higgsfield');
  }
  plan = 'free';
});

test('route: Replicate Kling (default / explicit key) has no plan gate → 428 replicate without a key', async () => {
  plan = 'free';
  for (const fields of [{ ...VALID }, { ...VALID, model: DEFAULT_MOTION_MODEL_KEY }]) {
    const r = await post(fields);
    assert.equal(r.status, 428, JSON.stringify(r.body));
    assert.equal(r.body.provider, 'replicate');
  }
});

test('route: per-model input limits are enforced before any gate', async () => {
  plan = 'pro';
  const tooMany = await post({ model: 'higgsfield-kling-3-mc-pro', videoUrl: VID, imageUrls: [IMG(1), IMG(2)] });
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.body.error, /up to 1 character image/);
  const noVideo = await post({ model: 'higgsfield-wan-3.0-r2v', imageUrl: IMG(1) });
  assert.equal(noVideo.status, 400);
  assert.equal(noVideo.body.field, 'video');
  const noImage = await post({ model: 'higgsfield-genjutsu', videoUrl: VID });
  assert.equal(noImage.status, 400);
  assert.equal(noImage.body.field, 'image');
  const badRes = await post({ ...VALID, model: 'higgsfield-wan-2.7-r2v', resolution: '480p' });
  assert.equal(badRes.status, 400);
  assert.equal(badRes.body.field, 'resolution');
  plan = 'free';
});
