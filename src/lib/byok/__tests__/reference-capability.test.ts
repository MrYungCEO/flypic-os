/**
 * The per-model reference capability flag (acceptsReference / imageToImage /
 * maxReferences) — its values, its exposure in GET /api/models and the MCP
 * list_models tool, and the MCP "text-only model + reference" hint. Stub DB,
 * fetch mocked to throw: no provider can be reached from here.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

// The MCP server chain imports Next's `server-only` guard, which throws
// outside a React Server bundle — make it a no-op for this test process.
{
  const Module = require('module');
  const load = Module._load;
  Module._load = function (request: string, ...rest: unknown[]) {
    if (request === 'server-only') return {};
    return load.call(this, request, ...rest);
  };
}

process.env.DATABASE_URL ||= 'stub';
process.env.BYOK_ENCRYPTION_KEY = 'd'.repeat(64);
for (const k of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) process.env[k] = '';

const rows = [
  { id: '1', modelId: 'google/gemini-2.5-flash-image', name: 'Nano Banana', description: null, type: 'image', provider: 'openrouter', isDefault: false, creditCost: 1, inputSchema: null, isActive: true },
  { id: '2', modelId: 'higgsfield/soul', name: 'Higgsfield Soul', description: null, type: 'image', provider: 'higgsfield', isDefault: true, creditCost: 4, inputSchema: null, isActive: true },
  { id: '3', modelId: 'black-forest-labs/flux-schnell', name: 'FLUX Schnell', description: null, type: 'image', provider: 'replicate', isDefault: false, creditCost: 1, inputSchema: null, isActive: true },
  { id: '4', modelId: 'openai/gpt-5-image', name: 'GPT Image', description: null, type: 'image', provider: 'openrouter', isDefault: false, creditCost: 1, inputSchema: null, isActive: true },
];
let encryptedKey: unknown = null;
let jobsCreated = 0;
const delegate = (name: string) => new Proxy({}, {
  get: (_t, method: string) => async (args: any) => {
    if (name === 'userProviderKey' && method === 'findUnique') return encryptedKey;
    if (name === 'user' && method === 'findUnique') return { id: 'u1', credits: 0, subscriptionStatus: 'pro', role: 'user' };
    if (name === 'aiModel' && method === 'findMany') {
      const w = args?.where ?? {};
      if (w.modelId?.in) return rows.filter((r) => w.modelId.in.includes(r.modelId));
      return rows.filter((r) => r.isActive && (!w.type || r.type === w.type));
    }
    if (name === 'aiModel' && method === 'findUnique') return rows.find((r) => r.modelId === args?.where?.modelId) ?? null;
    if (name === 'aiModel' && method === 'findFirst') return rows.find((r) => r.isDefault && r.type === args?.where?.type) ?? null;
    if (name === 'job' && method === 'create') { jobsCreated++; return { id: 'job-1' }; }
    if (method.startsWith('findMany')) return [];
    if (method === 'count') return 0;
    if (method.startsWith('find')) return null;
    return {};
  },
});
(globalThis as any).prisma = new Proxy({}, {
  get: (_t, prop: string) => (prop.startsWith('$') ? async (fn: any) => (typeof fn === 'function' ? fn((globalThis as any).prisma) : undefined) : delegate(prop)),
});

const realFetch = globalThis.fetch;
let fetchCalls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  fetchCalls.push(url);
  throw new Error(`unexpected fetch ${url} — no provider calls allowed`);
}) as typeof fetch;
process.on('exit', () => { globalThis.fetch = realFetch; });

const A = 'https://cdn.example.com/a.png';

test('setup: the stub user has no provider keys (key gate must not matter for the hint)', () => {
  assert.equal(encryptedKey, null);
});

test('capability values per model', async () => {
  const { getReferenceCapability } = await import('../../model-capabilities');
  const c = (id: string, p?: string) => getReferenceCapability(id, p);
  // Text-only.
  assert.equal(c('higgsfield/soul').acceptsReference, false);
  assert.equal(c('higgsfield/soul').maxReferences, 0);
  assert.equal(c('higgsfield/path:/higgsfield-ai/soul/v2/standard').acceptsReference, false);
  assert.equal(c('higgsfield/path:/alibaba/qwen-image-3/text-to-image').acceptsReference, false);
  assert.equal(c('black-forest-labs/flux-schnell', 'replicate').acceptsReference, false);
  assert.equal(c('recraft-ai/recraft-v3', 'replicate').acceptsReference, false);
  // Reference / edit models.
  assert.deepEqual(c('higgsfield/path:/alibaba/qwen-image-3/edit'), {
    acceptsReference: true, imageToImage: true, maxReferences: 3, referenceRequired: true, referenceField: 'image_urls', referenceShape: 'array',
  });
  assert.equal(c('higgsfield/path:/marketing-studio/image').maxReferences, 16);
  assert.equal(c('higgsfield/path:/marketing-studio/image').referenceRequired, false);
  assert.deepEqual(
    [c('higgsfield/kling-2.5-turbo-pro-i2v').referenceField, c('higgsfield/kling-2.5-turbo-pro-i2v').referenceShape, c('higgsfield/kling-2.5-turbo-pro-i2v').maxReferences],
    ['image_url', 'scalar', 1],
  );
  assert.equal(c('google/gemini-2.5-flash-image', 'openrouter').maxReferences, 3);
  assert.equal(c('google/gemini-3-pro-image-preview', 'openrouter').maxReferences, 14);
  assert.equal(c('nanobanana').acceptsReference, true);
  assert.equal(c('openai/gpt-5-image', 'openrouter').acceptsReference, true);
  assert.equal(c('bytedance-seed/seedream-4.5', 'openrouter').maxReferences, 10);
  assert.equal(c('black-forest-labs/flux-kontext-pro', 'replicate').referenceField, 'input_image');
  // imageToImage mirrors acceptsReference everywhere.
  for (const id of ['higgsfield/soul', 'higgsfield/path:/alibaba/qwen-image-3/edit', 'openai/gpt-5-image']) {
    assert.equal(c(id).imageToImage, c(id).acceptsReference, id);
  }
});

test('collectReferenceImages merges image + images + referenceImages (ordered, deduped)', async () => {
  const { collectReferenceImages } = await import('../../model-capabilities');
  assert.deepEqual(collectReferenceImages({ image: 'x', images: [], referenceImages: ['y', 'x', ' z '] }), ['x', 'y', 'z']);
  assert.deepEqual(collectReferenceImages({ images: ['a'], referenceImages: ['b'] }), ['a', 'b']);
  assert.deepEqual(collectReferenceImages({}), []);
});

test('GET /api/models exposes acceptsReference / imageToImage / maxReferences on every model', async () => {
  const { GET } = await import('../../../app/api/models/route');
  const res = await GET(new Request('http://localhost/api/models?type=image'));
  assert.equal(res.status, 200);
  const { models } = await res.json();
  const by = new Map(models.map((m: any) => [m.modelId, m]));
  for (const m of models) {
    assert.equal(typeof m.acceptsReference, 'boolean', m.modelId);
    assert.equal(typeof m.imageToImage, 'boolean', m.modelId);
    assert.equal(typeof m.maxReferences, 'number', m.modelId);
  }
  assert.equal((by.get('higgsfield/soul') as any).acceptsReference, false);
  assert.equal((by.get('higgsfield/soul') as any).maxReferences, 0);
  assert.equal((by.get('black-forest-labs/flux-schnell') as any).acceptsReference, false);
  assert.equal((by.get('google/gemini-2.5-flash-image') as any).acceptsReference, true);
  assert.equal((by.get('google/gemini-2.5-flash-image') as any).maxReferences, 3);
  assert.equal((by.get('openai/gpt-5-image') as any).acceptsReference, true);
});

async function mcpClient() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
  const { createMcpServer } = await import('../../mcp/server');
  const server = createMcpServer({ user: { userId: 'u1', email: 'u@example.com' } as any, baseUrl: 'http://localhost' });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  return client;
}

test('MCP list_models output carries the reference capability flag', async () => {
  const client = await mcpClient();
  const out: any = await client.callTool({ name: 'list_models', arguments: { type: 'image' } });
  const list = JSON.parse(out.content[0].text);
  const soul = list.find((m: any) => m.modelId === 'higgsfield/soul');
  const nano = list.find((m: any) => m.modelId === 'google/gemini-2.5-flash-image');
  assert.equal(soul.acceptsReference, false);
  assert.equal(soul.imageToImage, false);
  assert.equal(soul.maxReferences, 0);
  assert.equal(nano.acceptsReference, true);
  assert.equal(nano.maxReferences, 3);
  // The tool descriptions tell agents how to use it.
  const tools = await client.listTools();
  assert.match(tools.tools.find((t) => t.name === 'list_models')!.description!, /acceptsReference/);
  assert.match(tools.tools.find((t) => t.name === 'generate_image')!.description!, /acceptsReference:true/);
});

test('MCP generate_image: text-only model + referenceImages → structured reference_not_supported hint, no job, no provider call', async () => {
  jobsCreated = 0;
  fetchCalls = [];
  const client = await mcpClient();
  const out: any = await client.callTool({
    name: 'generate_image',
    arguments: { prompt: 'Maya on a beach', model: 'higgsfield/soul', referenceImages: [A] },
  });
  assert.equal(out.isError, true);
  assert.match(out.content[0].text, /text-only and ignores reference images/);
  const hint = JSON.parse(out.content[1].text);
  assert.equal(hint.code, 'reference_not_supported');
  assert.equal(hint.model, 'higgsfield/soul');
  assert.equal(hint.acceptsReference, false);
  assert.equal(hint.referenceImagesGiven, 1);
  // Lists the user's real reference-capable models from list_models.
  const capable = hint.referenceCapableModels.map((m: any) => m.modelId);
  assert.ok(capable.includes('google/gemini-2.5-flash-image'));
  assert.ok(capable.includes('openai/gpt-5-image'));
  assert.ok(!capable.includes('higgsfield/soul'));
  assert.ok(!capable.includes('black-forest-labs/flux-schnell'));
  assert.equal(jobsCreated, 0);
  assert.equal(fetchCalls.length, 0);
});

test('MCP: default model (no model arg) is checked too', async () => {
  const { referenceRefusal } = await import('../../mcp/services/generate');
  // No `model` → the configured default (higgsfield/soul here) is text-only.
  const r = await referenceRefusal({ userId: 'u1', referenceImages: [A] });
  assert.equal(r?.model, 'higgsfield/soul');
  assert.equal(await referenceRefusal({ userId: 'u1', model: 'google/gemini-2.5-flash-image', referenceImages: [A] }), null);
  assert.equal(await referenceRefusal({ userId: 'u1', model: 'higgsfield/soul' }), null);
  // edit_image: the image being edited is itself a reference.
  assert.equal((await referenceRefusal({ userId: 'u1', model: 'black-forest-labs/flux-schnell', image: A }))?.code, 'reference_not_supported');
});

test('checkReferenceSupport falls back to suggested models when no list is given', async () => {
  const { checkReferenceSupport, SUGGESTED_REFERENCE_MODELS } = await import('../../model-capabilities');
  const r = checkReferenceSupport({ modelId: 'higgsfield/soul', references: [A] })!;
  assert.deepEqual(r.referenceCapableModels.map((m) => m.modelId), [...SUGGESTED_REFERENCE_MODELS]);
  assert.ok(r.referenceCapableModels.every((m) => m.maxReferences > 0));
  assert.equal(checkReferenceSupport({ modelId: 'higgsfield/soul', references: [] }), null);
});
