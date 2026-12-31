import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const videoModels = [
  {
    modelId: 'minimax/video-01',
    name: 'Minimax Video-01',
    description: 'High-quality video generation with excellent motion consistency. Supports first frame image input for image-to-video generation. Good for cinematic and realistic content.',
    type: 'video',
    provider: 'replicate',
    creditCost: 10,
    isDefault: true,
    isActive: true,
  },
  {
    modelId: 'luma/ray',
    name: 'Luma Ray',
    description: 'Fast video generation with smooth motion. Supports start_image and end_image for guided generation. Great for transitions and creative effects.',
    type: 'video',
    provider: 'replicate',
    creditCost: 8,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'kwaivgi/kling-v2.1-5s-t2v',
    name: 'Kling v2.1 (5s)',
    description: 'Kling v2.1 text-to-video model. 5 second clips with excellent motion quality and text adherence.',
    type: 'video',
    provider: 'replicate',
    creditCost: 8,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'kwaivgi/kling-v2.1-5s-i2v',
    name: 'Kling v2.1 I2V (5s)',
    description: 'Kling v2.1 image-to-video model. Transform still images into 5 second videos with natural motion.',
    type: 'video',
    provider: 'replicate',
    creditCost: 10,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'kwaivgi/kling-v2.1-10s-t2v',
    name: 'Kling v2.1 (10s)',
    description: 'Kling v2.1 text-to-video model. 10 second clips for longer storytelling.',
    type: 'video',
    provider: 'replicate',
    creditCost: 15,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'wavespeedai/wan-2.1-i2v-480p',
    name: 'WAN 2.1 I2V 480p',
    description: 'Fast image-to-video generation at 480p. Cost-effective option for quick previews.',
    type: 'video',
    provider: 'replicate',
    creditCost: 5,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'wavespeedai/wan-2.1-t2v-480p',
    name: 'WAN 2.1 T2V 480p',
    description: 'Fast text-to-video generation at 480p. Budget-friendly video creation.',
    type: 'video',
    provider: 'replicate',
    creditCost: 5,
    isDefault: false,
    isActive: true,
  },
];

async function main() {
  console.log('Seeding video models...');

  for (const model of videoModels) {
    const result = await prisma.aiModel.upsert({
      where: { modelId: model.modelId },
      update: {
        name: model.name,
        description: model.description,
        isActive: model.isActive,
        creditCost: model.creditCost,
      },
      create: model,
    });
    console.log(`✓ ${result.name} (${result.modelId})`);
  }

  console.log('\nDone! Video models seeded.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
