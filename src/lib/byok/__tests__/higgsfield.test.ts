import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HIGGSFIELD_MODELS,
  isHiggsfieldModel,
  getHiggsfieldModel,
  resolveHiggsfieldVariant,
  higgsfieldAiModelSeeds,
  snapDuration,
} from '../../higgsfield-catalog';
import { providerForModel } from '../model-provider';
import { PROVIDER_CATALOG, PROVIDER_IDS } from '../providers';

const build = (id: string, req: Parameters<(typeof HIGGSFIELD_MODELS)[number]['buildInput']>[0]) =>
  getHiggsfieldModel(id)!.buildInput(req);

test('catalog holds exactly the published OpenAPI model paths', () => {
  assert.deepEqual(
    HIGGSFIELD_MODELS.map((m) => [m.type, m.endpoint]),
    [
      ['image', '/higgsfield-ai/soul/standard'],
      ['video', '/kling-video/v2.5-turbo/pro/text-to-video'],
      ['video', '/kling-video/v2.5-turbo/pro/image-to-video'],
      ['video', '/kling-video/v2.5-turbo/standard/image-to-video'],
      ['video', '/minimax/hailuo-2.3/standard/text-to-video'],
      ['video', '/minimax/hailuo-2.3/standard/image-to-video'],
    ]
  );
  for (const m of HIGGSFIELD_MODELS) {
    assert.ok(m.id.startsWith('higgsfield/'), m.id);
    assert.ok(!m.endpoint.includes('/v1/'), `no legacy /v1 path: ${m.endpoint}`);
    assert.ok(!/dop/i.test(m.id + m.endpoint), 'DoP is not in the public spec');
  }
});

test('model registry recognises catalog ids only', () => {
  assert.equal(isHiggsfieldModel('higgsfield/soul'), true);
  assert.equal(isHiggsfieldModel('higgsfield/kling-2.5-turbo-pro-t2v'), true);
  assert.equal(isHiggsfieldModel('higgsfield/dop'), false);
  assert.equal(isHiggsfieldModel('black-forest-labs/flux-1.1-pro'), false);
  assert.equal(isHiggsfieldModel(undefined), false);
});

test('Soul body: num_images / resolution / aspect_ratio only', () => {
  assert.deepEqual(build('higgsfield/soul', { prompt: 'p', aspectRatio: '9:16' }), {
    prompt: 'p', num_images: 1, resolution: '720p', aspect_ratio: '9:16',
  });
  assert.deepEqual(build('higgsfield/soul', { prompt: 'p', aspectRatio: '21:9', quality: 'ultra', count: 9 }), {
    prompt: 'p', num_images: 4, resolution: '1080p', aspect_ratio: '21:9',
  });
  // Soul only takes 720p | 1080p (2K/4K are rejected live): explicit wins, junk falls back.
  assert.equal(build('higgsfield/soul', { prompt: 'p', resolution: '1080p' }).resolution, '1080p');
  assert.equal(build('higgsfield/soul', { prompt: 'p', resolution: '4K' }).resolution, '720p');
  assert.equal(build('higgsfield/soul', { prompt: 'p', resolution: '2K', quality: 'ultra' }).resolution, '1080p');
  // Off-enum ratios snap to the nearest allowed one; unparseable ones are left out.
  assert.equal(build('higgsfield/soul', { prompt: 'p', aspectRatio: '7:3' }).aspect_ratio, '21:9');
  assert.equal(build('higgsfield/soul', { prompt: 'p', aspectRatio: '1920x1080' }).aspect_ratio, '16:9');
  assert.equal('aspect_ratio' in build('higgsfield/soul', { prompt: 'p', aspectRatio: 'square' }), false);
});

test('Kling body: image_url / duration / cfg_scale / negative_prompt', () => {
  assert.deepEqual(build('higgsfield/kling-2.5-turbo-pro-t2v', { prompt: 'p', duration: 8, imageUrl: 'https://x/s.png' }), {
    prompt: 'p', duration: 10,
  });
  assert.deepEqual(
    build('higgsfield/kling-2.5-turbo-pro-i2v', { prompt: 'p', imageUrl: 'https://x/s.png', cfgScale: 3, negativePrompt: 'blur' }),
    // Scalar image_url only (the i2v endpoint rejects an image_urls array) + snapped duration.
    { prompt: 'p', image_url: 'https://x/s.png', duration: 5, cfg_scale: 1, negative_prompt: 'blur' }
  );
  assert.throws(() => build('higgsfield/kling-2.5-turbo-standard-i2v', { prompt: 'p' }), /needs a source image/);
  assert.throws(() => build('higgsfield/kling-2.5-turbo-standard-i2v', { prompt: 'p', imageUrl: 'data:image/png;base64,xx' }), /public https URL/);
});

test('Hailuo body: image_url / duration / prompt_optimizer', () => {
  assert.deepEqual(build('higgsfield/hailuo-2.3-standard-t2v', { prompt: 'p', duration: 5 }), { prompt: 'p', duration: 6 });
  assert.deepEqual(
    build('higgsfield/hailuo-2.3-standard-i2v', { prompt: 'p', imageUrl: 'https://x/s.png', duration: 10, promptOptimizer: false }),
    { prompt: 'p', image_url: 'https://x/s.png', duration: 10, prompt_optimizer: false }
  );
});

test('a start image switches to the image-to-video sibling, and back', () => {
  assert.equal(resolveHiggsfieldVariant('higgsfield/kling-2.5-turbo-pro-t2v', true)?.endpoint, '/kling-video/v2.5-turbo/pro/image-to-video');
  assert.equal(resolveHiggsfieldVariant('higgsfield/hailuo-2.3-standard-i2v', false)?.endpoint, '/minimax/hailuo-2.3/standard/text-to-video');
  // Kling Standard has no text-to-video endpoint: stays put (and then asks for an image).
  assert.equal(resolveHiggsfieldVariant('higgsfield/kling-2.5-turbo-standard-i2v', false)?.id, 'higgsfield/kling-2.5-turbo-standard-i2v');
  assert.equal(snapDuration(undefined, [6, 10]), 6);
});

test('every model has an active seed row with picker metadata', () => {
  const seeds = higgsfieldAiModelSeeds();
  // + Genjutsu motion transfer (documented on its model page, not in openapi.json).
  assert.equal(seeds.length, HIGGSFIELD_MODELS.length + 1);
  for (const s of seeds) {
    assert.equal(s.provider, 'higgsfield');
    assert.equal(s.isActive, true);
    if (s.type === 'video' && !(s as any).inputSchema.video) assert.ok((s as any).inputSchema.duration.values.length === 2);
    // Genjutsu's length follows the source video: no length choice, marked as such (video-duration.ts).
    if ((s as any).inputSchema.video) assert.equal((s as any).inputSchema.duration.mode, 'source');
  }
});

test('every model is gated on the Higgsfield key, and the provider is in the setup list', () => {
  for (const m of HIGGSFIELD_MODELS) {
    assert.equal(providerForModel({ modelId: m.id, provider: 'higgsfield', type: m.type }), 'higgsfield');
    // Even without a DB row (provider unknown) the id alone routes to Higgsfield.
    assert.equal(providerForModel({ modelId: m.id, type: m.type }), 'higgsfield');
  }
  assert.ok(PROVIDER_IDS.includes('higgsfield'));
  const entry = PROVIDER_CATALOG.higgsfield;
  assert.equal(entry.name, 'Higgsfield');
  assert.equal(entry.getKeyUrl, 'https://console.higgsfield.ai');
  assert.match(entry.formatHint, /<key_id>:<key_secret>/);
});

test('key validation is a "<key_id>:<key_secret>" format check', async () => {
  const ok = await PROVIDER_CATALOG.higgsfield.validate('0123456789abcdef:0123456789abcdef');
  assert.equal(ok.ok, true);
  assert.equal(ok.live, false);
  assert.equal((await PROVIDER_CATALOG.higgsfield.validate('no-colon-in-this-key-at-all')).ok, false);
});
