import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const klingModels = [
    {
      modelId: 'kwaivgi/kling-v3-video',
      name: 'Kling 3.0',
      description: 'Latest Kling - up to 15 seconds, 1080p, multi-shot control, native audio generation',
      type: 'video',
      provider: 'replicate',
      creditCost: 15,
      isActive: true,
      isDefault: false,
    },
    {
      modelId: 'kwaivgi/kling-v2.6',
      name: 'Kling 2.6',
      description: 'Image-to-video with cinematic visuals, fluid motion, native audio',
      type: 'video',
      provider: 'replicate',
      creditCost: 10,
      isActive: true,
      isDefault: false,
    },
    {
      modelId: 'kwaivgi/kling-v2.6-motion-control',
      name: 'Kling 2.6 Motion Control',
      description: 'Precise control of character actions from reference image',
      type: 'video',
      provider: 'replicate',
      creditCost: 12,
      isActive: true,
      isDefault: false,
    },
  ];

  console.log('Adding Kling models to FlyPic...\n');

  for (const model of klingModels) {
    const result = await prisma.aiModel.upsert({
      where: { modelId: model.modelId },
      update: model,
      create: model,
    });
    console.log(`✅ ${result.name} (${result.modelId})`);
  }

  console.log('\nDone! All Kling models added.');
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
