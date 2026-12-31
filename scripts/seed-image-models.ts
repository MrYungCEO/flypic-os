/**
 * Seed Image Models with Credit Pricing
 * Run with: npx tsx scripts/seed-image-models.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const IMAGE_MODELS = [
  // Google Gemini (already exists, just update)
  {
    modelId: 'google/gemini-3-pro-image-preview',
    name: 'Nano Banana Pro',
    description: 'Google Gemini 3 Pro - Best quality, text rendering, multi-image',
    type: 'image',
    provider: 'openrouter',
    creditCost: 10,
    apiCostPerImage: 0.13,
    isDefault: true,
    isActive: true,
  },
  // FLUX Models (Replicate)
  {
    modelId: 'black-forest-labs/flux-schnell',
    name: 'FLUX Schnell',
    description: 'Fast FLUX model - Good quality, quick generation',
    type: 'image',
    provider: 'replicate',
    creditCost: 3,
    apiCostPerImage: 0.003,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'black-forest-labs/flux-dev',
    name: 'FLUX Dev',
    description: 'High quality FLUX - Better details, slower',
    type: 'image',
    provider: 'replicate',
    creditCost: 5,
    apiCostPerImage: 0.025,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'black-forest-labs/flux-pro',
    name: 'FLUX Pro',
    description: 'Premium FLUX - Best quality, professional use',
    type: 'image',
    provider: 'replicate',
    creditCost: 8,
    apiCostPerImage: 0.055,
    isDefault: false,
    isActive: true,
  },
  {
    modelId: 'black-forest-labs/flux-1.1-pro',
    name: 'FLUX 1.1 Pro',
    description: 'Latest FLUX Pro - Enhanced quality and speed',
    type: 'image',
    provider: 'replicate',
    creditCost: 8,
    apiCostPerImage: 0.04,
    isDefault: false,
    isActive: true,
  },
  // SDXL Models
  {
    modelId: 'stability-ai/sdxl',
    name: 'SDXL',
    description: 'Stable Diffusion XL - Great all-around model',
    type: 'image',
    provider: 'replicate',
    creditCost: 4,
    apiCostPerImage: 0.0023,
    isDefault: false,
    isActive: true,
  },
  // Ideogram
  {
    modelId: 'ideogram-ai/ideogram-v2',
    name: 'Ideogram V2',
    description: 'Excellent text rendering and typography',
    type: 'image',
    provider: 'replicate',
    creditCost: 6,
    apiCostPerImage: 0.08,
    isDefault: false,
    isActive: true,
  },
  // Recraft
  {
    modelId: 'recraft-ai/recraft-v3',
    name: 'Recraft V3',
    description: 'Design-focused, great for graphics and logos',
    type: 'image',
    provider: 'replicate',
    creditCost: 6,
    apiCostPerImage: 0.04,
    isDefault: false,
    isActive: true,
  },
  // PlaygroundAI
  {
    modelId: 'playgroundai/playground-v2.5-1024px-aesthetic',
    name: 'Playground 2.5',
    description: 'Aesthetic focus, great for artistic images',
    type: 'image',
    provider: 'replicate',
    creditCost: 3,
    apiCostPerImage: 0.0016,
    isDefault: false,
    isActive: true,
  },
];

async function main() {
  console.log('🖼️ Seeding image models...\n');

  for (const model of IMAGE_MODELS) {
    const result = await prisma.aiModel.upsert({
      where: { modelId: model.modelId },
      update: {
        name: model.name,
        description: model.description,
        type: model.type,
        provider: model.provider,
        creditCost: model.creditCost,
        apiCostPerImage: model.apiCostPerImage,
        isDefault: model.isDefault,
        isActive: model.isActive,
      },
      create: model,
    });
    
    const costDisplay = model.creditCost ? `${model.creditCost} credits` : 'no cost set';
    console.log(`✅ ${model.name} (${model.provider}) - ${costDisplay}`);
  }

  console.log(`\n📊 Total: ${IMAGE_MODELS.length} image models configured`);
  
  // Show final list
  const models = await prisma.aiModel.findMany({
    where: { type: 'image', isActive: true },
    select: { name: true, modelId: true, creditCost: true, provider: true, isDefault: true },
    orderBy: [{ isDefault: 'desc' }, { creditCost: 'asc' }]
  });
  
  console.log('\n📋 Active Image Models:');
  for (const m of models) {
    const defaultBadge = m.isDefault ? ' ⭐' : '';
    console.log(`   ${m.name} (${m.provider}) - ${m.creditCost ?? '?'} credits${defaultBadge}`);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
