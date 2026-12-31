import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HIGGSFIELD_STATIC_MODELS,
  getHiggsfieldModel,
  higgsfieldModelFromPath,
  isHiggsfieldModel,
  resolveHiggsfieldVariant,
} from '../../higgsfield-catalog';
import { sortReadyFirst } from '../sort-models';
import { computeReadiness, type ReadinessState } from '../../../hooks/useProviderReadiness';

process.env.DATABASE_URL ||= 'stub';

test('static catalog: Soul (image) + 5 video models + Genjutsu motion transfer, all labelled', () => {
  const image = HIGGSFIELD_STATIC_MODELS.filter((m) => m.type === 'image');
  const video = HIGGSFIELD_STATIC_MODELS.filter((m) => m.type === 'video');
  assert.deepEqual(image.map((m) => m.name), ['Higgsfield Soul']);
  assert.equal(video.length, 6);
  assert.ok(video.every((m) => /^(Kling 2\.5 Turbo|Minimax Hailuo 2\.3|Higgsfield Genjutsu)/.test(m.name)));
});

test('a bare model path becomes a runnable catalog entry', () => {
  const m = higgsfieldModelFromPath('/vendor/cool-model/pro/image-to-video')!;
  assert.equal(m.type, 'video');
  assert.equal(m.mode, 'image-to-video');
  assert.equal(m.id, 'higgsfield/path:/vendor/cool-model/pro/image-to-video');
  assert.equal(getHiggsfieldModel(m.id)?.endpoint, m.endpoint);
  assert.ok(isHiggsfieldModel(m.id));
  assert.equal(resolveHiggsfieldVariant(m.id, true)?.endpoint, m.endpoint);
  assert.deepEqual(m.buildInput({ prompt: 'p', imageUrl: 'https://x/y.png', duration: 5 }), {
    // Path-only models get no guessed optional fields (duration etc.).
    prompt: 'p', image_url: 'https://x/y.png', // i2v: scalar only
  });
  assert.equal(higgsfieldModelFromPath('/vendor/x/text-to-image')?.type, 'image');
});

test('unsafe paths are rejected (no host change via the id)', () => {
  for (const p of ['//evil.com/x', '/a', '/../x/y', 'https://evil.com/a/b', '/a/b?x=1', '/a/@evil.com']) {
    assert.equal(higgsfieldModelFromPath(p), null, p);
  }
  assert.equal(getHiggsfieldModel('higgsfield/path://evil.com/a/b'), null);
});

test('listHiggsfieldModels merges a key-listed model and falls back on failure', async () => {
  const { listHiggsfieldModels, parseHiggsfieldModelList } = await import('../../higgsfield');
  // Tolerant parsing of several shapes; known endpoints map to the static entry.
  const parsed = parseHiggsfieldModelList({
    models: [
      { endpoint: '/higgsfield-ai/soul/standard' },
      { path: 'seedance/v1/pro/text-to-video', display_name: 'Seedance Pro' },
      'wan/2.5/image-to-video',
      { nothing: true },
    ],
  });
  assert.deepEqual(parsed.map((m) => m.id), [
    'higgsfield/soul',
    'higgsfield/path:/seedance/v1/pro/text-to-video',
    'higgsfield/path:/wan/2.5/image-to-video',
  ]);
  assert.equal(parsed[1].name, 'Seedance Pro');

  const realFetch = globalThis.fetch;
  try {
    let seenAuth = '';
    globalThis.fetch = (async (_url: string, init: any) => {
      seenAuth = init.headers.Authorization;
      return new Response(JSON.stringify({ data: [{ endpoint: '/seedance/v1/pro/text-to-video' }] }), { status: 200 });
    }) as any;
    const withKey = await listHiggsfieldModels('id1:secret1');
    assert.equal(seenAuth, 'Key id1:secret1');
    assert.equal(withKey.length, HIGGSFIELD_STATIC_MODELS.length + 1);

    globalThis.fetch = (async () => new Response('{"detail":"nope"}', { status: 404 })) as any;
    const failed = await listHiggsfieldModels('id2:secret2');
    assert.deepEqual(failed.map((m) => m.id), HIGGSFIELD_STATIC_MODELS.map((m) => m.id));

    assert.equal((await listHiggsfieldModels(null)).length, HIGGSFIELD_STATIC_MODELS.length);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('configured providers sort first, order kept within each group', () => {
  const snapshot: ReadinessState = {
    loading: false, loaded: true, cryptoConfigured: true, byokEnabled: true, plan: 'free',
    providers: { higgsfield: { id: 'higgsfield', configured: true, last4: 'abcd', requiresPlan: null } },
  };
  const models = [
    { modelId: 'minimax/video-01', provider: 'replicate', type: 'video' },
    { modelId: 'higgsfield/kling-2.5-turbo-pro-t2v', provider: 'higgsfield', type: 'video' },
    { modelId: 'luma/ray', provider: 'replicate', type: 'video' },
    { modelId: 'higgsfield/hailuo-2.3-standard-t2v', provider: 'higgsfield', type: 'video' },
  ];
  const sorted = sortReadyFirst(models, (m) => computeReadiness(snapshot, m).status === 'ready');
  assert.deepEqual(sorted.map((m) => m.modelId), [
    'higgsfield/kling-2.5-turbo-pro-t2v',
    'higgsfield/hailuo-2.3-standard-t2v',
    'minimax/video-01',
    'luma/ray',
  ]);
  // Before readiness loads every model reads "ready" → order unchanged.
  const unloaded = sortReadyFirst(models, (m) => computeReadiness({ ...snapshot, loaded: false }, m).status === 'ready');
  assert.deepEqual(unloaded, models);
});
