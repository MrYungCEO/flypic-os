/**
 * Every static Higgsfield model's request body must carry EXACTLY its known
 * fields — no image fields on text endpoints, ONLY the scalar image_url on
 * image-to-video (verified live: the i2v endpoints reject an image_urls
 * array), every enum inside its allowed set — and bad input must fail before
 * any API call.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HIGGSFIELD_MODELS,
  SOUL_ASPECT_RATIOS,
  getHiggsfieldModel,
  higgsfieldModelFromPath,
  HiggsfieldInputError,
  HIGGSFIELD_NEEDS_SOURCE_IMAGE,
  HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC,
  HIGGSFIELD_REFERENCE_NOT_SUPPORTED,
  type HiggsfieldGenParams,
} from '../../higgsfield-catalog';
import { prepareHiggsfieldRequest } from '../../higgsfield';

const IMG = 'https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg';

/** Spec schema per endpoint: allowed properties + required + enums. */
const SPEC: Record<string, { props: string[]; required: string[]; enums: Record<string, readonly unknown[]> }> = {
  '/higgsfield-ai/soul/standard': {
    props: ['prompt', 'num_images', 'resolution', 'aspect_ratio'],
    required: ['prompt'],
    enums: { resolution: ['720p', '1080p'], aspect_ratio: SOUL_ASPECT_RATIOS },
  },
  '/kling-video/v2.5-turbo/pro/text-to-video': {
    props: ['prompt', 'duration', 'cfg_scale', 'negative_prompt'],
    required: ['prompt'],
    enums: { duration: [5, 10] },
  },
  '/kling-video/v2.5-turbo/pro/image-to-video': {
    props: ['prompt', 'image_url', 'duration', 'cfg_scale', 'negative_prompt'],
    required: ['prompt', 'image_url'],
    enums: { duration: [5, 10] },
  },
  '/kling-video/v2.5-turbo/standard/image-to-video': {
    props: ['prompt', 'image_url', 'duration', 'cfg_scale', 'negative_prompt'],
    required: ['prompt', 'image_url'],
    enums: { duration: [5, 10] },
  },
  '/minimax/hailuo-2.3/standard/text-to-video': {
    props: ['prompt', 'duration', 'prompt_optimizer'],
    required: ['prompt'],
    enums: { duration: [6, 10] },
  },
  '/minimax/hailuo-2.3/standard/image-to-video': {
    props: ['prompt', 'image_url', 'duration', 'prompt_optimizer'],
    required: ['prompt', 'image_url'],
    enums: { duration: [6, 10] },
  },
};

// Throw everything flypic might send at every builder.
const KITCHEN_SINK: HiggsfieldGenParams = {
  prompt: '  a red fox in snow  ',
  aspectRatio: '7:5',
  count: 12,
  quality: 'ultra',
  resolution: '8k',
  imageUrl: IMG,
  duration: 7,
  negativePrompt: 'blur',
  cfgScale: 0.3333,
  promptOptimizer: false,
};

test('the catalog covers exactly the spec endpoints', () => {
  assert.deepEqual(HIGGSFIELD_MODELS.map((m) => m.endpoint).sort(), Object.keys(SPEC).sort());
});

for (const m of HIGGSFIELD_MODELS) {
  test(`${m.endpoint}: full body is exactly the documented fields, all in-enum`, () => {
    const spec = SPEC[m.endpoint];
    const body = m.buildInput(KITCHEN_SINK);
    assert.deepEqual(Object.keys(body).sort(), [...spec.props].sort());
    for (const r of spec.required) assert.ok(body[r] != null, `${r} present`);
    for (const [k, allowed] of Object.entries(spec.enums)) {
      assert.ok(allowed.includes(body[k]), `${k}=${String(body[k])} in ${allowed.join('|')}`);
    }
    assert.equal(body.prompt, 'a red fox in snow');
    if ('cfg_scale' in body) assert.equal(body.cfg_scale, 0.33); // multipleOf 0.01
    if ('num_images' in body) assert.equal(body.num_images, 4);
  });

  test(`${m.endpoint}: minimal body is only the required fields + defaults-safe enums`, () => {
    const body = m.buildInput({ prompt: 'p', imageUrl: IMG });
    const spec = SPEC[m.endpoint];
    for (const k of Object.keys(body)) assert.ok(spec.props.includes(k), `unexpected field ${k}`);
    assert.equal('image_url' in body, spec.required.includes('image_url'));
    if ('image_url' in body) assert.equal(body.image_url, IMG);
    assert.equal('image_urls' in body, false, 'i2v must never send the image_urls array');
  });

  if (m.mode === 'image-to-video') {
    test(`${m.endpoint}: no / unusable source image fails cleanly before the API`, () => {
      assert.throws(() => m.buildInput({ prompt: 'p' }), (e: unknown) =>
        e instanceof HiggsfieldInputError && (e as Error).message === HIGGSFIELD_NEEDS_SOURCE_IMAGE);
      for (const bad of ['data:image/png;base64,iVBOR', '/uploads/x.png', 'http://example.com/x.png', 'https://localhost/x.png', 'https://192.168.1.5/x.png']) {
        assert.throws(() => m.buildInput({ prompt: 'p', imageUrl: bad }), (e: unknown) =>
          e instanceof HiggsfieldInputError && (e as Error).message === HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC, bad);
      }
    });
  }
}

test('durations and numeric strings coerce into the enum', () => {
  const kling = getHiggsfieldModel('higgsfield/kling-2.5-turbo-pro-t2v')!;
  const hailuo = getHiggsfieldModel('higgsfield/hailuo-2.3-standard-t2v')!;
  assert.equal(kling.buildInput({ prompt: 'p', duration: '10s' }).duration, 10);
  assert.equal(kling.buildInput({ prompt: 'p', duration: 30 }).duration, 10);
  assert.equal(kling.buildInput({ prompt: 'p', duration: Number.NaN }).duration, 5);
  assert.equal(hailuo.buildInput({ prompt: 'p', duration: 5 }).duration, 6);
  assert.equal(hailuo.buildInput({ prompt: 'p', duration: '8' }).duration, 6);
  assert.equal(kling.buildInput({ prompt: 'p', cfgScale: -2 }).cfg_scale, 0);
});

test('an empty prompt fails before the API', () => {
  assert.throws(() => getHiggsfieldModel('higgsfield/soul')!.buildInput({ prompt: '   ' }), HiggsfieldInputError);
});

test('prepareHiggsfieldRequest: variant switching + clean i2v errors', () => {
  // t2v + public image → i2v endpoint with image_url
  const a = prepareHiggsfieldRequest('higgsfield/kling-2.5-turbo-pro-t2v', { prompt: 'p', imageUrl: IMG });
  assert.equal(a.model.endpoint, '/kling-video/v2.5-turbo/pro/image-to-video');
  assert.equal(a.input.image_url, IMG);
  // i2v without image → t2v sibling, and no image_url sent
  const b = prepareHiggsfieldRequest('higgsfield/hailuo-2.3-standard-i2v', { prompt: 'p' });
  assert.equal(b.model.endpoint, '/minimax/hailuo-2.3/standard/text-to-video');
  assert.equal('image_url' in b.input, false);
  // Kling Standard has no t2v sibling → clear error, never a raw 400
  assert.throws(() => prepareHiggsfieldRequest('higgsfield/kling-2.5-turbo-standard-i2v', { prompt: 'p' }),
    (e: unknown) => e instanceof HiggsfieldInputError && (e as Error).message === HIGGSFIELD_NEEDS_SOURCE_IMAGE);
  // A data: start image is not silently dropped
  assert.throws(() => prepareHiggsfieldRequest('higgsfield/kling-2.5-turbo-pro-t2v', { prompt: 'p', imageUrl: 'data:image/png;base64,xx' }),
    HiggsfieldInputError);
  // Soul is text-only: a reference is refused, never silently dropped
  assert.throws(() => prepareHiggsfieldRequest('higgsfield/soul', { prompt: 'p', imageUrl: IMG }),
    (e: unknown) => e instanceof HiggsfieldInputError && (e as Error).message === HIGGSFIELD_REFERENCE_NOT_SUPPORTED);
  assert.equal('image_url' in prepareHiggsfieldRequest('higgsfield/soul', { prompt: 'p' }).input, false);
});

test('path-only models send only prompt (+ scalar image_url for i2v)', () => {
  const t2v = higgsfieldModelFromPath('/vendor/m/pro/text-to-video')!;
  assert.deepEqual(t2v.buildInput({ prompt: 'p', duration: 7, aspectRatio: '16:9' }), { prompt: 'p' });
  const i2v = higgsfieldModelFromPath('/vendor/m/pro/image-to-video')!;
  assert.deepEqual(i2v.buildInput({ prompt: 'p', imageUrl: IMG, duration: 7 }), { prompt: 'p', image_url: IMG });
});
