/**
 * End-to-end through generateContent with the provider HTTP MOCKED: a
 * supplied reference image must actually reach the provider request body in
 * the provider's accepted shape — and a text-only model must refuse it
 * without any provider call. Every fetch goes to the mock; an unexpected URL
 * throws, so no real (billed) request can ever leave this test.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ||= 'stub';
process.env.BYOK_ENCRYPTION_KEY = 'c'.repeat(64);
// Storage OFF: '' survives storage.ts's `??=` Tigris mapping (an unset var
// would become the string "undefined" and look configured), so no S3 client
// (which bypasses fetch) is ever created here.
for (const k of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'REPLICATE_API_TOKEN']) process.env[k] = '';

// ── Stub DB (no connection) ─────────────────────────────────────────────────
const aiModels: Record<string, { provider: string; replicateVersion: null }> = {
  'google/gemini-2.5-flash-image': { provider: 'openrouter', replicateVersion: null },
  'black-forest-labs/flux-schnell': { provider: 'replicate', replicateVersion: null },
};
let encryptedKey: unknown = null;
const delegate = (name: string) => new Proxy({}, {
  get: (_t, method: string) => async (args: any) => {
    if (name === 'userProviderKey' && method === 'findUnique') return encryptedKey;
    if (name === 'user' && (method === 'findUnique' || method === 'findFirst')) {
      return { id: 'u1', subscriptionStatus: 'pro', role: 'user', credits: 0, defaultPrivate: false, email: 'u@example.com' };
    }
    if (name === 'aiModel' && method === 'findUnique') return aiModels[args?.where?.modelId] ?? null;
    if (method.startsWith('findMany')) return [];
    if (method === 'count') return 0;
    if (method.startsWith('find')) return null;
    return {};
  },
});
(globalThis as any).prisma = new Proxy({}, {
  get: (_t, prop: string) => {
    if (prop === '$transaction') return async (fn: any) => (typeof fn === 'function' ? fn((globalThis as any).prisma) : Promise.all(fn));
    if (prop.startsWith('$')) return async () => undefined;
    return delegate(prop);
  },
});

// ── Provider HTTP mock ──────────────────────────────────────────────────────
interface Call { method: string; url: string; body: any }
let calls: Call[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const method = (init?.method || 'GET').toUpperCase();
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
  calls.push({ method, url, body });
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (url === 'https://openrouter.ai/api/v1/chat/completions') {
    return json({ choices: [{ message: { content: '', images: [{ image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } }] } }] });
  }
  if (url.startsWith('https://cdn.example.com/')) return new Response(null, { status: 200 }); // source reachability probe
  if (url === 'https://api.higgsfield.ai/models') {
    return json({ items: [
      { slug: 'alibaba/qwen-image-3/edit', title: 'Qwen Image 3 Edit', operation_type: ['image_edit'], output_type: 'image' },
      { slug: 'marketing-studio/image', title: 'Marketing Studio Image', operation_type: ['text2image', 'image_edit'], output_type: 'image' },
      { slug: 'higgsfield-ai/soul/v2/standard', title: 'Soul 2', operation_type: ['text2image'], output_type: 'image' },
    ] });
  }
  if (method === 'POST' && url.startsWith('https://api.higgsfield.ai/')) return json({ request_id: 'req-1', status: 'queued' });
  if (url === 'https://api.higgsfield.ai/requests/req-1/status') {
    return json({ request_id: 'req-1', status: 'completed', images: [{ url: 'https://cdn.example.com/out.png' }] });
  }
  throw new Error(`unexpected fetch ${method} ${url} — no real provider calls allowed`);
}) as typeof fetch;

process.on('exit', () => { globalThis.fetch = realFetch; });

const A = 'https://cdn.example.com/a.png';
const B = 'https://cdn.example.com/b.png';
const C = 'https://cdn.example.com/c.png';
const D = 'https://cdn.example.com/d.png';

async function useKey(provider: 'openrouter' | 'higgsfield', plain: string) {
  const { encryptSecret } = await import('../crypto');
  const enc = encryptSecret(plain);
  encryptedKey = { ...enc, status: 'active', provider };
}

beforeEach(() => { calls = []; });

const providerPosts = () => calls.filter((c) => c.method === 'POST');

test('OpenRouter (Nano Banana): image + images + referenceImages all forwarded as image_url parts, in order', async () => {
  await useKey('openrouter', 'sk-or-test');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', {
    action: 'generate', prompt: 'the same woman on a beach', model: 'google/gemini-2.5-flash-image',
    image: A, images: [], referenceImages: [B, A, C],
  });
  assert.equal(r.success, true, r.error);
  const or = providerPosts().filter((c) => c.url.includes('openrouter.ai'));
  assert.equal(or.length, 1);
  const content = or[0].body.messages[0].content;
  // `images: []` used to win over referenceImages and drop them all.
  assert.deepEqual(
    content.filter((p: any) => p.type === 'image_url').map((p: any) => p.image_url.url),
    [A, B, C],
  );
  assert.equal(content.at(-1).type, 'text');
});

test('OpenRouter edit: the source AND every extra reference are sent', async () => {
  await useKey('openrouter', 'sk-or-test');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', {
    action: 'edit', prompt: 'put her in this jacket', model: 'google/gemini-2.5-flash-image',
    image: A, referenceImages: [B],
  });
  assert.equal(r.success, true, r.error);
  const content = providerPosts().find((c) => c.url.includes('openrouter.ai'))!.body.messages[0].content;
  assert.deepEqual(content.filter((p: any) => p.type === 'image_url').map((p: any) => p.image_url.url), [A, B]);
});

test('OpenRouter: references capped at the model maxReferences (Gemini 2.5 Flash Image = 3)', async () => {
  await useKey('openrouter', 'sk-or-test');
  const { generateContent } = await import('../../ai-generation');
  await generateContent('u1', 'u@example.com', {
    action: 'generate', prompt: 'p', model: 'google/gemini-2.5-flash-image', referenceImages: [A, B, C, D],
  });
  const content = providerPosts().find((c) => c.url.includes('openrouter.ai'))!.body.messages[0].content;
  assert.equal(content.filter((p: any) => p.type === 'image_url').length, 3);
});

test('Higgsfield Qwen Image 3 Edit: POST body carries image_urls (1-3, ordered), never image_url', async () => {
  await useKey('higgsfield', 'kid:ksecret');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', {
    action: 'generate', prompt: 'same face, studio lighting', model: 'higgsfield/path:/alibaba/qwen-image-3/edit',
    referenceImages: [A, B, C, D],
  });
  assert.equal(r.success, true, r.error);
  const submit = providerPosts().filter((c) => c.url === 'https://api.higgsfield.ai/alibaba/qwen-image-3/edit');
  assert.equal(submit.length, 1);
  assert.deepEqual(submit[0].body, { prompt: 'same face, studio lighting', image_urls: [A, B, C] });
});

test('Higgsfield Marketing Studio Image: references sent as image_urls', async () => {
  await useKey('higgsfield', 'kid:ksecret');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', {
    action: 'generate', prompt: 'product hero shot', model: 'higgsfield/path:/marketing-studio/image',
    images: [A], referenceImages: [B],
  });
  assert.equal(r.success, true, r.error);
  const submit = providerPosts().find((c) => c.url === 'https://api.higgsfield.ai/marketing-studio/image')!;
  assert.deepEqual(submit.body.image_urls, [A, B]);
  assert.equal('image_url' in submit.body, false);
});

test('text-only higgsfield/soul + reference → reference_not_supported hint, zero provider calls', async () => {
  await useKey('higgsfield', 'kid:ksecret');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', {
    action: 'generate', prompt: 'Maya on a beach', model: 'higgsfield/soul', referenceImages: [A],
  });
  assert.equal(r.success, false);
  assert.equal(r.code, 'reference_not_supported');
  assert.match(r.error!, /text-only/);
  assert.match(r.error!, /qwen-image-3\/edit/);
  assert.equal(providerPosts().length, 0);
  assert.equal(calls.filter((c) => c.url.includes('higgsfield.ai')).length, 0);
});

test('Soul 2 (custom_reference_id only) also refuses image references after discovery', async () => {
  await useKey('higgsfield', 'kid:ksecret');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', {
    action: 'generate', prompt: 'p', model: 'higgsfield/path:/higgsfield-ai/soul/v2/standard', referenceImages: [A],
  });
  assert.equal(r.code, 'reference_not_supported');
  assert.equal(providerPosts().length, 0);
});

test('text-only Replicate FLUX schnell + reference → refused before any call', async () => {
  await useKey('openrouter', 'sk-or-test');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', {
    action: 'generate', prompt: 'p', model: 'black-forest-labs/flux-schnell', images: [A],
  });
  assert.equal(r.code, 'reference_not_supported');
  assert.equal(calls.length, 0);
});

test('Soul without references still generates (image-free body)', async () => {
  await useKey('higgsfield', 'kid:ksecret');
  const { generateContent } = await import('../../ai-generation');
  const r = await generateContent('u1', 'u@example.com', { action: 'generate', prompt: 'a vase', model: 'higgsfield/soul' });
  assert.equal(r.success, true, r.error);
  const submit = providerPosts().find((c) => c.url === 'https://api.higgsfield.ai/higgsfield-ai/soul/standard')!;
  assert.ok(!('image_url' in submit.body) && !('image_urls' in submit.body));
});
