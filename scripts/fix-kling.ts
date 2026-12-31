import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function fix() {
  // Delete wrong Kling models
  const deleted = await prisma.aiModel.deleteMany({
    where: { modelId: { startsWith: 'kling-ai/' } }
  });
  console.log(`Deleted ${deleted.count} old kling-ai models`);

  // Add correct Kling model
  await prisma.aiModel.upsert({
    where: { modelId: 'kwaivgi/kling-v2.1' },
    update: {
      name: 'Kling 2.1',
      description: 'Kuaishou Kling v2.1. Standard (720p) or Pro (1080p). Requires start image.',
      creditCost: 12,
      isActive: true,
      inputSchema: {
        inputs: [
          { name: 'prompt', type: 'string', label: 'Prompt', required: true },
          { name: 'start_image', type: 'image', label: 'Start Image', required: true, description: 'Required for Kling' },
          { name: 'end_image', type: 'image', label: 'End Image', description: 'Pro mode only' },
          { name: 'mode', type: 'select', label: 'Quality', default: 'standard', options: [
            { label: 'Standard (720p)', value: 'standard' },
            { label: 'Pro (1080p)', value: 'pro' }
          ]},
          { name: 'duration', type: 'select', label: 'Duration', default: 5, options: [
            { label: '5 seconds', value: 5 },
            { label: '10 seconds', value: 10 }
          ]},
          { name: 'negative_prompt', type: 'string', label: 'Negative Prompt' }
        ],
        supports: { startFrame: true, endFrame: true, duration: true }
      }
    },
    create: {
      modelId: 'kwaivgi/kling-v2.1',
      name: 'Kling 2.1',
      description: 'Kuaishou Kling v2.1. Standard (720p) or Pro (1080p). Requires start image.',
      type: 'video',
      creditCost: 12,
      isActive: true,
      inputSchema: {
        inputs: [
          { name: 'prompt', type: 'string', label: 'Prompt', required: true },
          { name: 'start_image', type: 'image', label: 'Start Image', required: true, description: 'Required for Kling' },
          { name: 'end_image', type: 'image', label: 'End Image', description: 'Pro mode only' },
          { name: 'mode', type: 'select', label: 'Quality', default: 'standard', options: [
            { label: 'Standard (720p)', value: 'standard' },
            { label: 'Pro (1080p)', value: 'pro' }
          ]},
          { name: 'duration', type: 'select', label: 'Duration', default: 5, options: [
            { label: '5 seconds', value: 5 },
            { label: '10 seconds', value: 10 }
          ]},
          { name: 'negative_prompt', type: 'string', label: 'Negative Prompt' }
        ],
        supports: { startFrame: true, endFrame: true, duration: true }
      }
    }
  });
  console.log('✅ Added kwaivgi/kling-v2.1');
}

fix()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
