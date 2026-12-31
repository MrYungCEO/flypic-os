/**
 * Reference images reach each Higgsfield endpoint in the ONE field + shape
 * its documented schema declares (docs.higgsfield.ai "Complete JSON schema"):
 *  - image-to-video (Kling, Minimax, any `.../image-to-video`): scalar `image_url`
 *    (verified live — the array form is rejected);
 *  - Qwen Image 3 edit: `image_urls`, 1-3 ordered references;
 *  - Marketing Studio Image: `image_urls`, up to 16, optional;
 *  - reference-to-video: `image_urls` list.
 * Text-only models (Soul, Soul 2, Qwen t2i) refuse references instead of
 * silently dropping them. No network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  collectImages,
  genericHiggsfieldInput,
  getHiggsfieldModel,
  higgsfieldModelFromPath,
  higgsfieldReferenceFields,
  higgsfieldReferenceSpec,
  HiggsfieldInputError,
  HIGGSFIELD_NEEDS_SOURCE_IMAGE,
  HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC,
  HIGGSFIELD_REFERENCE_NOT_SUPPORTED,
} from '../../higgsfield-catalog';
import { prepareHiggsfieldRequest } from '../../higgsfield';

const A = 'https://cdn.example.com/a.png';
const B = 'https://cdn.example.com/b.png';
const C = 'https://cdn.example.com/c.png';
const D = 'https://cdn.example.com/d.png';

const refusesRefs = (e: unknown) => e instanceof HiggsfieldInputError && (e as Error).message === HIGGSFIELD_REFERENCE_NOT_SUPPORTED;

test('collectImages: order, trim, dedupe, public-only', () => {
  assert.deepEqual(collectImages({ prompt: 'p', imageUrl: A, referenceImages: [B, C] }), [A, B, C]);
  assert.deepEqual(collectImages({ prompt: 'p', imageUrl: ` ${A} `, referenceImages: [A, B, `${B}`, A] }), [A, B]);
  assert.deepEqual(
    collectImages({
      prompt: 'p',
      imageUrl: 'data:image/png;base64,xx',
      referenceImages: [null, undefined, '', 'http://cdn.example.com/x.png', 'https://localhost/x.png',
        'https://192.168.1.4/x.png', 'not a url', B, A],
    }),
    [B, A],
  );
  assert.deepEqual(collectImages({ prompt: 'p' }), []);
  assert.deepEqual(collectImages({ prompt: 'p', referenceImages: [C] }), [C]);
});

test('higgsfieldReferenceFields: scalar = first only, array = capped ordered list', () => {
  assert.deepEqual(higgsfieldReferenceFields({ field: 'image_url', shape: 'scalar', max: 1, required: true }, [A, B]), { image_url: A });
  assert.deepEqual(higgsfieldReferenceFields({ field: 'image_urls', shape: 'array', max: 3, required: true }, [A, B, C, D]), { image_urls: [A, B, C] });
});

test('documented reference specs per endpoint', () => {
  const spec = (ep: string, type: 'image' | 'video' = 'image') => higgsfieldReferenceSpec(ep, 'optional', type);
  assert.deepEqual(spec('/alibaba/qwen-image-3/edit'), { field: 'image_urls', shape: 'array', max: 3, required: true });
  assert.deepEqual(spec('/marketing-studio/image'), { field: 'image_urls', shape: 'array', max: 16, required: false });
  assert.deepEqual(spec('/xai/grok-imagine-image-2.0'), { field: 'image_urls', shape: 'array', max: 10, required: false });
  assert.deepEqual(spec('/ideogram/v4.0'), { field: 'image_url', shape: 'scalar', max: 1, required: false });
  // Text-only even when operation_type would suggest an image op.
  assert.equal(spec('/higgsfield-ai/soul/standard'), null);
  assert.equal(spec('/higgsfield-ai/soul/v2/standard'), null);
  assert.equal(spec('/alibaba/qwen-image-3/text-to-image'), null);
  // Slug rules for undocumented endpoints.
  assert.deepEqual(spec('/vendor/x/image-to-video', 'video'), { field: 'image_url', shape: 'scalar', max: 1, required: true });
  assert.deepEqual(spec('/lightricks/ltx-2.5/image-to-video/fast', 'video'), { field: 'image_url', shape: 'scalar', max: 1, required: true });
  assert.equal(spec('/bytedance/seedance-2.0/reference-to-video', 'video')?.field, 'image_urls');
  assert.equal(spec('/bytedance/seedance-2.0/reference-to-video', 'video')?.max, 9);
});

test('generic body: image models send image_urls, video models the scalar', () => {
  const edit = genericHiggsfieldInput('required');
  assert.deepEqual(edit({ prompt: 'p', imageUrl: A, referenceImages: [B, A, 'data:x'] }), { prompt: 'p', image_urls: [A, B] });
  // References alone satisfy a required image.
  assert.deepEqual(edit({ prompt: 'p', referenceImages: [B, C] }), { prompt: 'p', image_urls: [B, C] });
  const hybrid = genericHiggsfieldInput('optional');
  assert.deepEqual(hybrid({ prompt: 'p', referenceImages: [A, B] }), { prompt: 'p', image_urls: [A, B] });
  assert.deepEqual(hybrid({ prompt: 'p' }), { prompt: 'p' });
  const i2v = genericHiggsfieldInput('required', { field: 'image_url', shape: 'scalar', max: 1, required: true });
  assert.deepEqual(i2v({ prompt: 'p', imageUrl: A, referenceImages: [B] }), { prompt: 'p', image_url: A });
});

test('Qwen Image 3 edit: ordered image_urls, capped at 3, never image_url', () => {
  const { model, input } = prepareHiggsfieldRequest('higgsfield/path:/alibaba/qwen-image-3/edit', { prompt: 'p', imageUrl: A, referenceImages: [B, C, D] });
  assert.equal(model.endpoint, '/alibaba/qwen-image-3/edit');
  assert.deepEqual(input, { prompt: 'p', image_urls: [A, B, C] });
});

test('Marketing Studio Image: references forwarded as image_urls (optional)', () => {
  const ms = higgsfieldModelFromPath('/marketing-studio/image', { type: 'image', operationTypes: ['text2image'] })!;
  // Documented spec wins over a text-only operation_type: references are used.
  assert.equal(ms.imageInput, 'optional');
  assert.deepEqual(ms.buildInput({ prompt: 'p', imageUrl: A, referenceImages: [B] }), { prompt: 'p', image_urls: [A, B] });
  assert.deepEqual(ms.buildInput({ prompt: 'p' }), { prompt: 'p' });
});

test('Soul 2 is text-only even if listed with an image op', () => {
  const soul2 = higgsfieldModelFromPath('/higgsfield-ai/soul/v2/standard', { type: 'image', operationTypes: ['text2image', 'image2image'] })!;
  assert.equal(soul2.imageInput, 'none');
  assert.equal(soul2.reference, null);
  assert.throws(() => prepareHiggsfieldRequest(soul2.id, { prompt: 'p', referenceImages: [A] }), refusesRefs);
});

test('static Kling / Minimax i2v: scalar image_url only (array rejected live)', () => {
  const kling = prepareHiggsfieldRequest('higgsfield/kling-2.5-turbo-pro-i2v', { prompt: 'p', imageUrl: A, referenceImages: [B] });
  assert.equal(kling.input.image_url, A);
  assert.equal('image_urls' in kling.input, false);
  const hailuo = getHiggsfieldModel('higgsfield/hailuo-2.3-standard-i2v')!;
  const body = hailuo.buildInput({ prompt: 'p', imageUrl: A, referenceImages: [B, C] });
  assert.equal(body.image_url, A);
  assert.equal('image_urls' in body, false);
  // A t2v pick with only references switches to the i2v sibling and sends the first.
  const sw = prepareHiggsfieldRequest('higgsfield/kling-2.5-turbo-pro-t2v', { prompt: 'p', referenceImages: [B, C] });
  assert.equal(sw.model.mode, 'image-to-video');
  assert.deepEqual(sw.input.image_url, B);
  assert.equal('image_urls' in sw.input, false);
});

test('text-only models refuse references instead of silently dropping them', () => {
  assert.throws(() => prepareHiggsfieldRequest('higgsfield/soul', { prompt: 'p', imageUrl: A, referenceImages: [B] }), refusesRefs);
  assert.throws(() => prepareHiggsfieldRequest('higgsfield/path:/alibaba/qwen-image-3/text-to-image', { prompt: 'p', referenceImages: [A, B] }), refusesRefs);
  // Without references they still run, image-free.
  assert.deepEqual(prepareHiggsfieldRequest('higgsfield/path:/alibaba/qwen-image-3/text-to-image', { prompt: 'p' }).input, { prompt: 'p' });
  const t2v = getHiggsfieldModel('higgsfield/kling-2.5-turbo-pro-t2v')!.buildInput({ prompt: 'p', referenceImages: [A] });
  assert.ok(!('image_url' in t2v) && !('image_urls' in t2v));
});

test('image-input with zero valid images still errors', () => {
  const edit = 'higgsfield/path:/alibaba/qwen-image-3/edit';
  assert.throws(() => prepareHiggsfieldRequest(edit, { prompt: 'p', referenceImages: [] }),
    (e: Error) => e instanceof HiggsfieldInputError && e.message === HIGGSFIELD_NEEDS_SOURCE_IMAGE);
  assert.throws(() => prepareHiggsfieldRequest(edit, { prompt: 'p', imageUrl: 'data:image/png;base64,xx', referenceImages: ['https://localhost/a.png'] }),
    (e: Error) => e instanceof HiggsfieldInputError && e.message === HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC);
  assert.throws(() => genericHiggsfieldInput('required')({ prompt: 'p', referenceImages: ['  '] }),
    (e: Error) => e instanceof HiggsfieldInputError && e.message === HIGGSFIELD_NEEDS_SOURCE_IMAGE);
  assert.throws(() => prepareHiggsfieldRequest('higgsfield/kling-2.5-turbo-standard-i2v', { prompt: 'p', referenceImages: ['data:x'] }),
    (e: Error) => e instanceof HiggsfieldInputError && e.message === HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC);
});
