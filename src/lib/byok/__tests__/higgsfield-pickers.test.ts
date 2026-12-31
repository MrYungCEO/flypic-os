import { test } from 'node:test';
import assert from 'node:assert/strict';

// Stub DB (no real connection): a normal image row, a normal video row, a
// stale DoP row, and one catalog model an admin switched off.
const db = [
  { id: '1', modelId: 'black-forest-labs/flux-1.1-pro', name: 'FLUX 1.1 Pro', provider: 'openrouter', type: 'image', isActive: true },
  { id: '2', modelId: 'minimax/video-01', name: 'Minimax Video-01', provider: 'replicate', type: 'video', isActive: true },
  { id: '3', modelId: 'higgsfield/dop', name: 'Higgsfield DoP', provider: 'higgsfield', type: 'video', isActive: true },
  { id: '4', modelId: 'higgsfield/hailuo-2.3-standard-i2v', name: 'off', provider: 'higgsfield', type: 'video', isActive: false },
];
(globalThis as any).prisma = {
  aiModel: {
    findMany: async ({ where }: any) =>
      db.filter((r) => (where.modelId?.in ? where.modelId.in.includes(r.modelId) : r.isActive && r.type === where.type)),
  },
};
process.env.DATABASE_URL ||= 'stub';

async function pickerList(type: 'image' | 'video') {
  const { withHiggsfieldCatalog } = await import('../../higgsfield-models');
  const rows = await (globalThis as any).prisma.aiModel.findMany({ where: { type } });
  return withHiggsfieldCatalog(rows, type);
}

test('image picker lists Higgsfield Soul without a seeded row', async () => {
  const ids = (await pickerList('image')).map((m) => m.modelId);
  assert.deepEqual(ids, ['black-forest-labs/flux-1.1-pro', 'higgsfield/soul']);
});

test('video picker lists the Kling + Hailuo models, drops stale DoP, respects an inactive row', async () => {
  const list = await pickerList('video');
  assert.deepEqual(list.map((m) => m.modelId), [
    'minimax/video-01',
    'higgsfield/kling-2.5-turbo-pro-t2v',
    'higgsfield/kling-2.5-turbo-pro-i2v',
    'higgsfield/kling-2.5-turbo-standard-i2v',
    'higgsfield/hailuo-2.3-standard-t2v',
    'higgsfield/genjutsu-motion-transfer',
  ]);
  const kling = list.find((m) => m.modelId === 'higgsfield/kling-2.5-turbo-pro-t2v') as any;
  assert.equal(kling.name, 'Kling 2.5 Turbo Pro · Text to Video');
  assert.deepEqual(kling.inputSchema.duration.values, [5, 10]);
});

test('every listed Higgsfield model opens the Higgsfield key setup', async () => {
  const { providerForModel } = await import('../model-provider');
  const { PROVIDER_IDS } = await import('../providers');
  const all = [...(await pickerList('image')), ...(await pickerList('video'))];
  const hf = all.filter((m) => m.modelId.startsWith('higgsfield/'));
  assert.equal(hf.length, 6);
  for (const m of hf) assert.equal(providerForModel(m as any), 'higgsfield');
  // ProviderSetupModal + "manage all providers" render PROVIDER_IDS.
  assert.ok(PROVIDER_IDS.includes('higgsfield'));
});

test('with no switched-off rows, all 7 Higgsfield models are listed (1 image + 6 video incl. Genjutsu)', async () => {
  const { withHiggsfieldCatalog } = await import('../../higgsfield-models');
  const image = await withHiggsfieldCatalog([db[0]], 'image');
  const video = await withHiggsfieldCatalog([db[1]], 'video');
  // Simulate a fresh DB: the inactive-row lookup finds nothing.
  const prisma = (globalThis as any).prisma;
  const real = prisma.aiModel.findMany;
  prisma.aiModel.findMany = async () => [];
  try {
    const freshVideo = await withHiggsfieldCatalog([db[1]], 'video');
    assert.deepEqual(image.filter((m) => m.modelId.startsWith('higgsfield/')).map((m) => m.name), ['Higgsfield Soul']);
    assert.equal(freshVideo.filter((m) => m.modelId.startsWith('higgsfield/')).length, 6);
    assert.ok(freshVideo.some((m) => m.name === 'Minimax Hailuo 2.3 · Image to Video'));
    assert.equal(video.filter((m) => m.modelId.startsWith('higgsfield/')).length, 5); // one switched off above
  } finally {
    prisma.aiModel.findMany = real;
  }
});
