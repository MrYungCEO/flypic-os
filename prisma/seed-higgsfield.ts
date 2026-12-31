/**
 * Seed the Higgsfield catalog models into AiModel. Optional — the pickers
 * list catalog models without it and rows are created on first use — but it
 * also switches off stale Higgsfield rows (e.g. the unpublished DoP ids).
 *
 *   npx tsx prisma/seed-higgsfield.ts
 */
import { PrismaClient } from '@prisma/client';
import { HIGGSFIELD_STATIC_MODELS, HIGGSFIELD_PATH_ID_PREFIX, higgsfieldAiModelData } from '../src/lib/higgsfield-catalog';

const prisma = new PrismaClient();

async function main() {
  for (const m of HIGGSFIELD_STATIC_MODELS) {
    const { modelId, isDefault, ...data } = higgsfieldAiModelData(m);
    const row = await prisma.aiModel.upsert({
      where: { modelId },
      update: data,
      create: { modelId, isDefault, ...data },
    });
    console.log(`✓ ${row.name} (${row.modelId}) → ${m.endpoint}`);
  }

  // Rows for endpoints that are not in the public API would 404.
  const stale = await prisma.aiModel.updateMany({
    where: {
      modelId: { startsWith: 'higgsfield/', notIn: HIGGSFIELD_STATIC_MODELS.map((m) => m.id) },
      // Key-discovered models carry their endpoint in the id — not stale.
      NOT: { modelId: { startsWith: HIGGSFIELD_PATH_ID_PREFIX } },
      isActive: true,
    },
    data: { isActive: false },
  });
  if (stale.count) console.log(`Deactivated ${stale.count} stale Higgsfield row(s).`);

  console.log('\nDone! Higgsfield models seeded.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
