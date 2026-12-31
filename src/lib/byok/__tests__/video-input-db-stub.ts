/** Stub DB for higgsfield-video-input.test.ts — imported first so it runs before @/lib/db loads. */
export const stubRows: Record<string, any> = {
  'minimax/video-01': { modelId: 'minimax/video-01', provider: 'replicate', type: 'video', isActive: true, name: 'Minimax' },
};
(globalThis as any).prisma = {
  user: { findUnique: async () => ({ credits: 0 }) },
  aiModel: {
    findUnique: async ({ where }: any) => stubRows[where.modelId] ?? null,
    findFirst: async () => null,
    findMany: async () => [],
    upsert: async ({ create }: any) => create,
  },
};
process.env.DATABASE_URL ||= 'stub';
