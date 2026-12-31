/**
 * Catalog-driven Higgsfield: every model `GET /models` lists for a key becomes
 * a selectable, runnable model with a generic body keyed on operation_type.
 * No live API calls — `fetch` is stubbed with the verified response shape.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HIGGSFIELD_STATIC_MODELS,
  HIGGSFIELD_NEEDS_SOURCE_IMAGE,
  HiggsfieldInputError,
  getHiggsfieldModel,
  higgsfieldImageInput,
  higgsfieldModelFromPath,
} from '../../higgsfield-catalog';
import { providerForModel } from '../model-provider';

process.env.DATABASE_URL ||= 'stub';

const IMG = 'https://cdn.example.com/source.png';

/** Trimmed copy of the live `GET /models` response shape. */
const MODELS_RESPONSE = {
  total: 6,
  items: [
    { slug: 'alibaba/qwen-image-3/edit', title: 'Qwen Image 3 Edit', description: 'Edit an image', operation_type: ['image_edit'], output_type: 'image', base_credits: 2, is_workflow: false, input_schema: null },
    { slug: 'alibaba/qwen-image-3/text-to-image', title: 'Qwen Image 3', description: null, operation_type: ['text2image'], output_type: 'image', base_credits: 2, is_workflow: false, input_schema: null },
    { slug: 'higgsfield-ai/dop/standard', title: 'DoP Standard', description: 'Cinematic motion', operation_type: ['image2video'], output_type: 'video', base_credits: 9, is_workflow: false, input_schema: null },
    { slug: 'bytedance/seedance/v1/pro/text-to-video', title: 'Seedance 1 Pro', operation_type: ['text2video'], output_type: 'video', base_credits: 12, is_workflow: false, input_schema: null },
    // Static model: keeps its precise-body entry.
    { slug: 'kling-video/v2.5-turbo/pro/image-to-video', title: 'Kling 2.5 Turbo Pro I2V', operation_type: ['image2video'], output_type: 'video', base_credits: 10, is_workflow: false, input_schema: null },
    { slug: 'vendor/hybrid/v1', title: 'Hybrid', operation_type: ['text2video', 'image2video'], output_type: 'video', base_credits: 5, is_workflow: false, input_schema: null },
  ],
};

test('image-input detection: operation_type + slug', () => {
  assert.equal(higgsfieldImageInput('/alibaba/qwen-image-3/edit', ['image_edit']), 'required');
  assert.equal(higgsfieldImageInput('/higgsfield-ai/dop/standard', ['image2video']), 'required');
  assert.equal(higgsfieldImageInput('/a/b/text-to-image', ['text2image']), 'none');
  assert.equal(higgsfieldImageInput('/a/b/text-to-video', ['text-to-video']), 'none');
  // Slug alone is enough, even with no operation_type.
  assert.equal(higgsfieldImageInput('/kling-video/v2.1/image-to-video'), 'required');
  assert.equal(higgsfieldImageInput('/vendor/model/edit'), 'required');
  assert.equal(higgsfieldImageInput('/vendor/editor-pro/v1'), 'none');
  // A model listing both a text and an image op takes the image when given.
  assert.equal(higgsfieldImageInput('/vendor/hybrid/v1', ['text2video', 'image2video']), 'optional');
});

test('generic body: text-only ops send just { prompt }', () => {
  const t2i = higgsfieldModelFromPath('/alibaba/qwen-image-3/text-to-image', { type: 'image', operationTypes: ['text2image'] })!;
  assert.deepEqual(t2i.buildInput({ prompt: ' cat ', aspectRatio: '16:9', imageUrl: IMG, quality: 'ultra' }), { prompt: 'cat' });
  const t2v = higgsfieldModelFromPath('/bytedance/seedance/v1/pro/text-to-video', { type: 'video', operationTypes: ['text2video'] })!;
  // Route defaults (duration 5, aspect ratio) are NOT sent to discovered models.
  assert.deepEqual(t2v.buildInput({ prompt: 'p', duration: 5, aspectRatio: '9:16' }), { prompt: 'p' });
});

test('generic body: image-input ops send the ONE field their endpoint reads', () => {
  const edit = higgsfieldModelFromPath('/alibaba/qwen-image-3/edit', { type: 'image', operationTypes: ['image_edit'] })!;
  assert.equal(edit.type, 'image');
  assert.equal(edit.mode, 'image-to-image');
  // Qwen Image 3 edit (docs): image_urls array, 1-3 ordered references.
  assert.deepEqual(edit.buildInput({ prompt: 'p', imageUrl: IMG, duration: 5 }), { prompt: 'p', image_urls: [IMG] });
  const dop = higgsfieldModelFromPath('/higgsfield-ai/dop/standard', { type: 'video', operationTypes: ['image2video'] })!;
  assert.equal(dop.mode, 'image-to-video');
  // Video image input: scalar image_url only.
  assert.deepEqual(dop.buildInput({ prompt: 'p', imageUrl: IMG }), { prompt: 'p', image_url: IMG });
});

test('generic body: image-input without a public source image never reaches the API', () => {
  const edit = higgsfieldModelFromPath('/alibaba/qwen-image-3/edit', { type: 'image', operationTypes: ['image_edit'] })!;
  assert.throws(() => edit.buildInput({ prompt: 'p' }), (e: unknown) =>
    e instanceof HiggsfieldInputError && (e as Error).message === HIGGSFIELD_NEEDS_SOURCE_IMAGE);
  assert.throws(() => edit.buildInput({ prompt: 'p', imageUrl: 'data:image/png;base64,xx' }), /public https URL/);
});

test('generic body: optional-image models + explicit user params', () => {
  const hybrid = higgsfieldModelFromPath('/vendor/hybrid/v1', { type: 'video', operationTypes: ['text2video', 'image2video'] })!;
  assert.deepEqual(hybrid.buildInput({ prompt: 'p' }), { prompt: 'p' });
  assert.deepEqual(hybrid.buildInput({ prompt: 'p', imageUrl: IMG }), { prompt: 'p', image_url: IMG });
  // Only explicitly-set extras are forwarded.
  assert.deepEqual(
    hybrid.buildInput({ prompt: 'p', duration: 5, explicit: { duration: 8, aspectRatio: '9:16', resolution: '1080p' } }),
    { prompt: 'p', duration: 8, aspect_ratio: '9:16', resolution: '1080p' }
  );
});

test('catalog mapping from a stubbed GET /models response', async () => {
  const { listHiggsfieldModels, parseHiggsfieldModelList, prepareHiggsfieldRequest, clearHiggsfieldDiscoveryCache } =
    await import('../../higgsfield');

  const parsed = parseHiggsfieldModelList(MODELS_RESPONSE);
  assert.equal(parsed.length, MODELS_RESPONSE.items.length);
  const byEndpoint = new Map(parsed.map((m) => [m.endpoint, m]));
  const qwenEdit = byEndpoint.get('/alibaba/qwen-image-3/edit')!;
  assert.equal(qwenEdit.id, 'higgsfield/path:/alibaba/qwen-image-3/edit');
  assert.equal(qwenEdit.name, 'Qwen Image 3 Edit'); // label = title
  assert.equal(qwenEdit.type, 'image');
  assert.equal(qwenEdit.imageInput, 'required');
  assert.deepEqual(qwenEdit.operationTypes, ['image_edit']);
  // output_type wins over the path: DoP has no "video" in its slug.
  const dop = byEndpoint.get('/higgsfield-ai/dop/standard')!;
  assert.equal(dop.type, 'video');
  assert.equal(dop.mode, 'image-to-video');
  // A static slug keeps the static precise entry.
  assert.equal(byEndpoint.get('/kling-video/v2.5-turbo/pro/image-to-video')!.id, 'higgsfield/kling-2.5-turbo-pro-i2v');

  const realFetch = globalThis.fetch;
  try {
    clearHiggsfieldDiscoveryCache();
    let calls = 0;
    let seenUrl = '';
    let seenAuth = '';
    globalThis.fetch = (async (url: string, init: any) => {
      calls++;
      seenUrl = String(url);
      seenAuth = init.headers.Authorization;
      return new Response(JSON.stringify(MODELS_RESPONSE), { status: 200 });
    }) as any;

    const models = await listHiggsfieldModels('kid:ksecret');
    assert.equal(seenUrl, 'https://api.higgsfield.ai/models');
    assert.equal(seenAuth, 'Key kid:ksecret');
    // static six + the 5 non-static listed models
    assert.equal(models.length, HIGGSFIELD_STATIC_MODELS.length + 5);
    // Classified into the right pickers by output_type.
    const ids = (type: string) => models.filter((m) => m.type === type).map((m) => m.id);
    assert.ok(ids('image').includes('higgsfield/path:/alibaba/qwen-image-3/edit'));
    assert.ok(ids('image').includes('higgsfield/path:/alibaba/qwen-image-3/text-to-image'));
    assert.ok(ids('video').includes('higgsfield/path:/higgsfield-ai/dop/standard'));
    assert.ok(!ids('image').includes('higgsfield/path:/higgsfield-ai/dop/standard'));
    // Cached per key: a second call does not refetch.
    await listHiggsfieldModels('kid:ksecret');
    assert.equal(calls, 1);

    // Every listed model routes to the Higgsfield BYOK gate.
    for (const m of models) {
      assert.equal(providerForModel({ modelId: m.id, type: m.type }), 'higgsfield', m.id);
    }

    // The registry now gives the runtime the listed metadata for a path id.
    assert.equal(getHiggsfieldModel('higgsfield/path:/higgsfield-ai/dop/standard')?.type, 'video');
    const run = prepareHiggsfieldRequest('higgsfield/path:/alibaba/qwen-image-3/edit', { prompt: 'p', imageUrl: IMG });
    assert.equal(run.model.endpoint, '/alibaba/qwen-image-3/edit');
    assert.deepEqual(run.input, { prompt: 'p', image_urls: [IMG] });
    assert.throws(() => prepareHiggsfieldRequest('higgsfield/path:/alibaba/qwen-image-3/edit', { prompt: 'p' }), HiggsfieldInputError);
    const t2i = prepareHiggsfieldRequest('higgsfield/path:/alibaba/qwen-image-3/text-to-image', { prompt: 'p', aspectRatio: '1:1' });
    assert.deepEqual(t2i.input, { prompt: 'p' });

    // A failed list falls back to the static catalog.
    globalThis.fetch = (async () => new Response('{"detail":"Invalid credentials"}', { status: 401 })) as any;
    const failed = await listHiggsfieldModels('bad:key');
    assert.deepEqual(failed.map((m) => m.id), HIGGSFIELD_STATIC_MODELS.map((m) => m.id));
  } finally {
    globalThis.fetch = realFetch;
    clearHiggsfieldDiscoveryCache();
  }
});

test('ensureHiggsfieldModelKnown lists models once for an unregistered path id', async () => {
  const { ensureHiggsfieldModelKnown, clearHiggsfieldDiscoveryCache } = await import('../../higgsfield');
  const realFetch = globalThis.fetch;
  let calls = 0;
  try {
    clearHiggsfieldDiscoveryCache();
    globalThis.fetch = (async () => {
      calls++;
      return new Response(JSON.stringify({ total: 1, items: [{ slug: 'vendor/new-motion/standard', title: 'New Motion', operation_type: ['image2video'], output_type: 'video' }] }), { status: 200 });
    }) as any;
    // Before listing, the path alone would say "image" — no "video" in the slug.
    assert.equal(getHiggsfieldModel('higgsfield/path:/vendor/new-motion/standard')?.type, 'image');
    await ensureHiggsfieldModelKnown('higgsfield/path:/vendor/new-motion/standard', 'k:s');
    assert.equal(getHiggsfieldModel('higgsfield/path:/vendor/new-motion/standard')?.type, 'video');
    await ensureHiggsfieldModelKnown('higgsfield/path:/vendor/new-motion/standard', 'k:s');
    await ensureHiggsfieldModelKnown('higgsfield/soul', 'k:s'); // static: no-op
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = realFetch;
    clearHiggsfieldDiscoveryCache();
  }
});
