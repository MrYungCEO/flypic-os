/**
 * Video inputs + Higgsfield Genjutsu motion transfer (no live API):
 *  - Genjutsu body = the documented MotionTransferParams schema, nothing else
 *  - every video-capable Higgsfield endpoint builds only its documented fields
 *  - capability gating: non-video models reject a video (UI helper + API)
 *  - upload validation (type / size / duration)
 *  - runHiggsfield: source VIDEO reachability pre-check, failed job → request id + one retry
 *  - MCP service rejects a video for a non-capable model
 */
import './video-input-db-stub';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';


import {
  runHiggsfield,
  prepareHiggsfieldRequest,
  HIGGSFIELD,
  HIGGSFIELD_SOURCE_VIDEO_UNREACHABLE,
  HIGGSFIELD_VIDEO_NOT_SUPPORTED,
  HIGGSFIELD_VIDEO_REQUIRED,
  HIGGSFIELD_VIDEO_NOT_PUBLIC,
  GENJUTSU_MOTION_TRANSFER_ID,
  HIGGSFIELD_VIDEO_ENDPOINTS,
  genjutsuMotionTransferInput,
  isHiggsfieldInputError,
  isHiggsfieldJobError,
  getHiggsfieldModel,
  resolveHiggsfieldVariant,
  higgsfieldAiModelData,
  parseHiggsfieldModelList,
} from '../../higgsfield';
import {
  videoInputFor,
  checkVideoInput,
  validateVideoFile,
  videoInputBody,
  REPLICATE_VIDEO_INPUTS,
  VIDEO_INPUT_NOT_SUPPORTED,
  VIDEO_INPUT_REQUIRED,
  VIDEO_INPUT_NOT_PUBLIC,
} from '../../video-input';

const VID = 'https://flypic-media.fly.storage.tigris.dev/uploads/video-inputs/dance.mp4';
const IMG = (n: number) => `https://flypic-media.fly.storage.tigris.dev/motion-transfer/char-${n}.png`;

// ── Genjutsu body ───────────────────────────────────────────────────────────

const GENJUTSU_FIELDS = new Set(['prompt', 'video_url', 'image_urls', 'resolution']); // additionalProperties: false

test('Genjutsu body: video_url + image_urls (+ prompt/resolution), nothing else', () => {
  const body = genjutsuMotionTransferInput({ prompt: '  dance like this  ', videoUrl: VID, imageUrl: IMG(1), referenceImages: [IMG(2)], resolution: '1080p' });
  assert.deepEqual(body, { video_url: VID, image_urls: [IMG(1), IMG(2)], prompt: 'dance like this', resolution: '1080p' });
  for (const k of Object.keys(body)) assert.ok(GENJUTSU_FIELDS.has(k), k);
});

test('Genjutsu body: prompt optional (omitted when empty), bad resolution omitted, ≤8 images', () => {
  const imgs = Array.from({ length: 10 }, (_, i) => IMG(i));
  const body = genjutsuMotionTransferInput({ prompt: '', videoUrl: VID, imageUrl: imgs[0], referenceImages: imgs.slice(1), resolution: '4K', duration: 9, aspectRatio: '16:9' });
  assert.deepEqual(Object.keys(body).sort(), ['image_urls', 'video_url']);
  assert.equal((body.image_urls as string[]).length, 8);
});

test('Genjutsu body: needs a public video and at least one image', () => {
  assert.throws(() => genjutsuMotionTransferInput({ prompt: '', imageUrl: IMG(1) }), (e: Error) => e.message === HIGGSFIELD_VIDEO_REQUIRED);
  assert.throws(() => genjutsuMotionTransferInput({ prompt: '', videoUrl: 'data:video/mp4;base64,AAA', imageUrl: IMG(1) }), (e: Error) => e.message === HIGGSFIELD_VIDEO_NOT_PUBLIC);
  assert.throws(() => genjutsuMotionTransferInput({ prompt: '', videoUrl: 'http://192.168.1.4/v.mp4', imageUrl: IMG(1) }), (e: Error) => e.message === HIGGSFIELD_VIDEO_NOT_PUBLIC);
  assert.throws(() => genjutsuMotionTransferInput({ prompt: '', videoUrl: VID }), isHiggsfieldInputError);
});

test('Genjutsu catalog entry: static video-to-video model with a required video_url capability', () => {
  const m = getHiggsfieldModel(GENJUTSU_MOTION_TRANSFER_ID)!;
  assert.equal(m.endpoint, '/higgsfield/genjutsu/motion-transfer/v1.0');
  assert.equal(m.type, 'video');
  assert.equal(m.mode, 'video-to-video');
  assert.deepEqual(
    { mode: m.videoInput?.mode, field: m.videoInput?.field, min: m.videoInput?.minDurationSec, max: m.videoInput?.maxDurationSec },
    { mode: 'required', field: 'video_url', min: 4, max: 30 },
  );
  // Never switches to a text/image sibling.
  assert.equal(resolveHiggsfieldVariant(GENJUTSU_MOTION_TRANSFER_ID, false)?.id, GENJUTSU_MOTION_TRANSFER_ID);
  // AiModel row advertises the video input to pickers.
  const row = higgsfieldAiModelData(m) as any;
  assert.equal(row.inputSchema.video.type, 'video');
  assert.equal(row.inputSchema.video.field, 'video_url');
});

// ── Every video-capable Higgsfield endpoint ─────────────────────────────────
// Documented request fields per endpoint (docs.higgsfield.ai "Complete JSON schema").
const DOCUMENTED: Record<string, { fields: string[]; required: string[] }> = {
  '/higgsfield/genjutsu/motion-transfer/v1.0': { fields: ['prompt', 'video_url', 'image_urls', 'resolution'], required: ['video_url', 'image_urls'] },
  '/higgsfield/genjutsu/object-swap/v1.0': { fields: ['prompt', 'video_url', 'image_urls', 'resolution'], required: ['video_url', 'image_urls'] },
  '/kling-video/motion-control/std': { fields: ['prompt', 'image_url', 'video_url', 'keep_original_sound', 'character_orientation'], required: ['image_url', 'video_url'] },
  '/kling-video/motion-control/pro': { fields: ['prompt', 'image_url', 'video_url', 'keep_original_sound', 'character_orientation'], required: ['image_url', 'video_url'] },
  '/kling-video/v3/motion-control/std': { fields: ['prompt', 'image_url', 'video_url', 'keep_original_sound', 'character_orientation'], required: ['image_url', 'video_url'] },
  '/kling-video/v3/motion-control/pro': { fields: ['prompt', 'image_url', 'video_url', 'keep_original_sound', 'character_orientation'], required: ['image_url', 'video_url'] },
  '/kling-video/o3/video-edit': { fields: ['mode', 'prompt', 'elements', 'image_urls', 'video_urls'], required: ['prompt', 'video_urls'] },
  '/kling-video/omni/video-edit': { fields: ['mode', 'prompt', 'elements', 'image_urls', 'video_urls'], required: ['prompt', 'video_urls'] },
  '/kling-video/o3/video-reference': { fields: ['mode', 'prompt', 'duration', 'elements', 'image_urls', 'video_urls', 'aspect_ratio'], required: ['prompt', 'video_urls'] },
  '/kling-video/omni/video-reference': { fields: ['mode', 'prompt', 'duration', 'elements', 'image_urls', 'video_urls', 'aspect_ratio'], required: ['prompt', 'video_urls'] },
  '/bytedance/seedance-2.5/video-edit': { fields: ['prompt', 'video_url', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'bitrate_mode', 'generate_audio'], required: ['prompt', 'video_url'] },
  '/bytedance/seedance-2.5/video-extend': { fields: ['prompt', 'duration', 'video_url', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'bitrate_mode', 'generate_audio'], required: ['prompt', 'video_url'] },
  '/bytedance/seedance-2.5/reference-to-video': { fields: ['prompt', 'duration', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'aspect_ratio', 'bitrate_mode', 'generate_audio'], required: [] },
  '/bytedance/seedance-2.0/reference-to-video': { fields: ['prompt', 'duration', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'aspect_ratio', 'generate_audio'], required: [] },
  '/wan/v2.6/reference-to-video': { fields: ['prompt', 'duration', 'resolution', 'video_urls', 'aspect_ratio'], required: ['prompt', 'video_urls'] },
  '/wan/v2.7/reference-to-video': { fields: ['seed', 'prompt', 'duration', 'image_urls', 'resolution', 'video_urls', 'aspect_ratio', 'prompt_extend', 'negative_prompt'], required: ['prompt'] },
  '/alibaba/wan-3.0/reference-to-video': { fields: ['seed', 'prompt', 'duration', 'file_url', 'link_url', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'aspect_ratio', 'generate_audio', 'enable_thinking'], required: ['prompt'] },
  '/alibaba/wan-3.0-prime/reference-to-video': { fields: ['seed', 'prompt', 'duration', 'file_url', 'link_url', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'aspect_ratio', 'generate_audio', 'enable_thinking'], required: ['prompt'] },
  '/minimax/h3/reference-to-video': { fields: ['prompt', 'duration', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'aspect_ratio', 'aigc_watermark'], required: ['prompt'] },
  '/higgsfield/cinema-studio/4.0': { fields: ['era', 'genre', 'light', 'pacing', 'prompt', 'duration', 'audio_urls', 'image_urls', 'resolution', 'video_urls', 'camera_lens', 'aspect_ratio', 'camera_model', 'color_palette', 'generate_audio', 'camera_aperture', 'camera_movement'], required: ['prompt'] },
};

test('the video-endpoint table covers exactly the documented video-input endpoints (restyle excluded: needs preset_id)', () => {
  assert.deepEqual(HIGGSFIELD_VIDEO_ENDPOINTS.map((e) => e.endpoint).sort(), Object.keys(DOCUMENTED).sort());
});

for (const ep of HIGGSFIELD_VIDEO_ENDPOINTS) {
  test(`body ${ep.endpoint}: documented fields only, required present, video in ${ep.videoInput.field}`, () => {
    const doc = DOCUMENTED[ep.endpoint];
    const body = ep.buildInput({
      prompt: 'make it cinematic', videoUrl: VID, imageUrl: IMG(1), referenceImages: [IMG(2), IMG(3)],
      duration: 99, resolution: '720p', aspectRatio: '9:16', count: 3, cfgScale: 0.5, negativePrompt: 'blur',
    });
    for (const k of Object.keys(body)) assert.ok(doc.fields.includes(k), `undocumented field ${k}`);
    for (const r of doc.required) assert.ok(r in body, `missing required ${r}`);
    const v = body[ep.videoInput.field];
    assert.deepEqual(v, ep.videoInput.shape === 'array' ? [VID] : VID);
    for (const [k, val] of Object.entries(body)) if (Array.isArray(val)) assert.ok(val.length > 0, `${k} sent empty`);
    if ('duration' in body) assert.ok(Number.isInteger(body.duration) && (body.duration as number) <= 30, 'duration clamped');
    if (ep.endpoint.includes('motion-control')) assert.equal(body.image_url, IMG(1));
    // Discovered path id resolves to the same contract.
    const discovered = getHiggsfieldModel(`higgsfield/path:${ep.endpoint}`)!;
    assert.equal(discovered.videoInput?.field, ep.videoInput.field);
    assert.equal(discovered.type, 'video');
  });
}

test('required-video endpoints refuse to build without a video; optional ones build from an image alone', () => {
  for (const ep of HIGGSFIELD_VIDEO_ENDPOINTS) {
    const params = { prompt: 'p', imageUrl: IMG(1) };
    if (ep.videoInput.mode === 'required') {
      assert.throws(() => ep.buildInput(params), (e: Error) => e.message === HIGGSFIELD_VIDEO_REQUIRED, ep.endpoint);
    } else {
      const body = ep.buildInput(params);
      assert.ok(!(ep.videoInput.field in body), ep.endpoint);
    }
  }
});

test('discovery: a listed genjutsu slug keeps the static precise entry; kling motion-control slug gets its video contract', () => {
  const list = parseHiggsfieldModelList({
    items: [
      { slug: 'higgsfield/genjutsu/motion-transfer/v1.0', title: 'Genjutsu Motion Transfer', operation_type: ['video2video'], output_type: 'video' },
      { slug: 'kling-video/motion-control/pro', title: 'Kling 2.6 Motion Control Pro', operation_type: ['video2video'], output_type: 'video' },
    ],
  });
  assert.equal(list[0].id, GENJUTSU_MOTION_TRANSFER_ID);
  assert.equal(list[1].videoInput?.field, 'video_url');
  assert.equal(list[1].imageInput, 'required');
});

// ── Capability gating ───────────────────────────────────────────────────────

test('videoInputFor: only documented video models have a capability', () => {
  assert.equal(videoInputFor('higgsfield/soul'), null);
  assert.equal(videoInputFor('higgsfield/kling-2.5-turbo-pro-i2v'), null);
  assert.equal(videoInputFor('minimax/video-01'), null);
  assert.equal(videoInputFor('kwaivgi/kling-v2.6'), null);
  assert.equal(videoInputFor(null), null);
  assert.equal(videoInputFor(GENJUTSU_MOTION_TRANSFER_ID)?.mode, 'required');
  assert.equal(videoInputFor('higgsfield/path:/bytedance/seedance-2.5/video-edit')?.field, 'video_url');
  assert.deepEqual(Object.keys(REPLICATE_VIDEO_INPUTS).sort(), [
    'bytedance/seedance-2.0', 'bytedance/seedance-2.0-fast', 'kwaivgi/kling-v2.6-motion-control', 'xai/grok-imagine-video',
  ]);
  assert.equal(videoInputFor({ modelId: 'kwaivgi/kling-v2.6-motion-control' })?.field, 'video');
  // An admin-added row can declare it via inputSchema.video.
  assert.equal(videoInputFor({ modelId: 'x/y', inputSchema: { video: { type: 'video', mode: 'optional', field: 'input_video' } } })?.field, 'input_video');
});

test('checkVideoInput: rejects video for non-capable models, requires it where required, needs public https', () => {
  const genjutsu = videoInputFor(GENJUTSU_MOTION_TRANSFER_ID);
  const grok = videoInputFor('xai/grok-imagine-video');
  assert.equal(checkVideoInput(null, VID), VIDEO_INPUT_NOT_SUPPORTED);
  assert.equal(checkVideoInput(null, null), null);
  assert.equal(checkVideoInput(genjutsu, null), VIDEO_INPUT_REQUIRED);
  assert.equal(checkVideoInput(grok, null), null);
  assert.equal(checkVideoInput(grok, 'blob:http://localhost/x'), VIDEO_INPUT_NOT_PUBLIC);
  assert.equal(checkVideoInput(genjutsu, VID), null);
});

test('Replicate bodies put the video in the schema field and shape', () => {
  assert.deepEqual(videoInputBody(REPLICATE_VIDEO_INPUTS['kwaivgi/kling-v2.6-motion-control'], VID), { video: VID });
  assert.deepEqual(videoInputBody(REPLICATE_VIDEO_INPUTS['bytedance/seedance-2.0'], VID), { reference_videos: [VID] });
  assert.deepEqual(videoInputBody(REPLICATE_VIDEO_INPUTS['xai/grok-imagine-video'], VID), { video: VID });
});

test('prepareHiggsfieldRequest rejects a video for a Higgsfield model without video input', () => {
  assert.throws(
    () => prepareHiggsfieldRequest('higgsfield/kling-2.5-turbo-pro-t2v', { prompt: 'p', videoUrl: VID }),
    (e: unknown) => isHiggsfieldInputError(e) && (e as Error).message === HIGGSFIELD_VIDEO_NOT_SUPPORTED,
  );
  const { model, input } = prepareHiggsfieldRequest(GENJUTSU_MOTION_TRANSFER_ID, { prompt: '', videoUrl: VID, imageUrl: IMG(1) });
  assert.equal(model.id, GENJUTSU_MOTION_TRANSFER_ID);
  assert.equal(input.video_url, VID);
});

// ── Upload validation ───────────────────────────────────────────────────────

test('validateVideoFile: format, size and duration against the model limits', () => {
  const genjutsu = videoInputFor(GENJUTSU_MOTION_TRANSFER_ID)!;
  const kling = REPLICATE_VIDEO_INPUTS['kwaivgi/kling-v2.6-motion-control'];
  const grok = REPLICATE_VIDEO_INPUTS['xai/grok-imagine-video'];
  assert.equal(validateVideoFile(genjutsu, { type: 'video/mp4', name: 'a.mp4', size: 5e6, durationSec: 8 }), null);
  assert.match(validateVideoFile(genjutsu, { type: 'video/mp4', size: 5e6, durationSec: 2.5 })!, /too short.*4s/);
  assert.match(validateVideoFile(genjutsu, { type: 'video/mp4', size: 5e6, durationSec: 45 })!, /too long.*30s/);
  assert.match(validateVideoFile(genjutsu, { type: 'video/mp4', size: 150 * 1024 * 1024 })!, /too large.*100 MB/);
  assert.match(validateVideoFile(kling, { type: 'video/webm', name: 'a.webm' })!, /MP4, MOV/);
  assert.equal(validateVideoFile(kling, { type: 'video/quicktime', name: 'a.mov', durationSec: 12 }), null);
  assert.match(validateVideoFile(genjutsu, { type: 'image/png', name: 'a.png' })!, /takes/);
  assert.match(validateVideoFile(grok, { name: 'https://x/y.mp4', durationSec: 9.5 })!, /8\.7s/);
  // Unknown type/extension and unknown length are left to the provider.
  assert.equal(validateVideoFile(genjutsu, { name: 'https://cdn/x' }), null);
  assert.equal(validateVideoFile(genjutsu, { name: 'https://cdn/x.mp4?sig=1', type: 'binary/octet-stream' }), null);
});

// ── runHiggsfield: source video pre-check + error passthrough ──────────────

const realFetch = globalThis.fetch;
const realLog = console.log;
const realWarn = console.warn;
afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
  console.warn = realWarn;
});

function mockFetch(opts: { videoStatus?: number; statusFor?: (n: number) => Record<string, unknown> }) {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  let submitted = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
    if (url === VID) return new Response(null, { status: opts.videoStatus ?? 200 });
    if (url.startsWith('https://flypic-media')) return new Response(null, { status: 200 });
    if (url.startsWith(HIGGSFIELD.baseUrl) && url.includes('/requests/')) {
      const id = url.split('/requests/')[1].split('/')[0];
      const n = Number(id.replace('req-', ''));
      return Response.json({ request_id: id, ...(opts.statusFor?.(n) ?? { status: 'completed', video: { url: 'https://out/genjutsu.mp4' } }) });
    }
    if (url.startsWith(HIGGSFIELD.baseUrl) && method === 'POST') {
      submitted += 1;
      return Response.json({ request_id: `req-${submitted}`, status: 'queued' });
    }
    throw new Error(`unexpected fetch ${method} ${url}`);
  }) as typeof fetch;
  console.log = () => {};
  console.warn = () => {};
  return { calls, submits: () => calls.filter((c) => c.method === 'POST' && c.url.startsWith(HIGGSFIELD.baseUrl)) };
}

const OPTS = { key: 'test-id:test-secret', maxWaitMs: 120_000, pollIntervalMs: 1 };
const GJ = { prompt: '', videoUrl: VID, imageUrl: IMG(1), referenceImages: [IMG(2)], resolution: '720p' };

test('Genjutsu run: video + images pre-checked, then POSTed to the documented path with the documented body', async () => {
  const m = mockFetch({});
  const r = await runHiggsfield(GENJUTSU_MOTION_TRANSFER_ID, GJ, OPTS);
  assert.equal(r.url, 'https://out/genjutsu.mp4');
  const heads = m.calls.filter((c) => c.method === 'HEAD').map((c) => c.url);
  assert.deepEqual(heads.sort(), [IMG(1), IMG(2), VID].sort());
  const [submit] = m.submits();
  assert.equal(submit.url, `${HIGGSFIELD.baseUrl}/higgsfield/genjutsu/motion-transfer/v1.0`);
  assert.deepEqual(JSON.parse(submit.body!), { video_url: VID, image_urls: [IMG(1), IMG(2)], resolution: '720p' });
});

test('unreachable source video fails early with a video-specific message; Higgsfield never called', async () => {
  const m = mockFetch({ videoStatus: 403 });
  await assert.rejects(
    runHiggsfield(GENJUTSU_MOTION_TRANSFER_ID, GJ, OPTS),
    (e: unknown) => isHiggsfieldInputError(e) && (e as Error).message === HIGGSFIELD_SOURCE_VIDEO_UNREACHABLE,
  );
  assert.equal(m.submits().length, 0);
});

test('generic Genjutsu failure is retried once, then surfaces the request id', async () => {
  const m = mockFetch({ statusFor: () => ({ status: 'failed', error: 'Generation failed' }) });
  await assert.rejects(
    runHiggsfield(GENJUTSU_MOTION_TRANSFER_ID, GJ, OPTS),
    (e: unknown) => isHiggsfieldJobError(e) && (e as Error).message.includes('req-2'),
  );
  assert.equal(m.submits().length, 2);
});

test('specific Genjutsu failure reason is passed through, not retried', async () => {
  const m = mockFetch({ statusFor: () => ({ status: 'failed', error: 'Source video shorter than 4 seconds' }) });
  await assert.rejects(
    runHiggsfield(GENJUTSU_MOTION_TRANSFER_ID, GJ, OPTS),
    (e: unknown) => isHiggsfieldJobError(e) && /req-1\): Source video shorter than 4 seconds/.test((e as Error).message),
  );
  assert.equal(m.submits().length, 1);
});

// ── MCP service ─────────────────────────────────────────────────────────────

test('MCP generate_video rejects a video for a model without video input (before any key/provider call)', async () => {
  const { runVideoGeneration, runMotionTransfer } = await import('../../mcp/services/video');
  const r = await runVideoGeneration({ userId: 'u1', userEmail: 'u@x', prompt: 'p', modelId: 'minimax/video-01', videoUrl: VID });
  assert.deepEqual(r, { kind: 'failed', error: VIDEO_INPUT_NOT_SUPPORTED });
  const r2 = await runVideoGeneration({ userId: 'u1', userEmail: 'u@x', prompt: '', modelId: GENJUTSU_MOTION_TRANSFER_ID });
  assert.deepEqual(r2, { kind: 'failed', error: VIDEO_INPUT_REQUIRED });
  const r3 = await runMotionTransfer({ userId: 'u1', userEmail: 'u@x', videoUrl: VID, characterImages: Array.from({ length: 9 }, (_, i) => IMG(i)) });
  assert.equal(r3.kind, 'failed');
  const r4 = await runVideoGeneration({ userId: 'u1', userEmail: 'u@x', prompt: '', modelId: 'minimax/video-01' });
  assert.deepEqual(r4, { kind: 'failed', error: 'Prompt is required' });
});
