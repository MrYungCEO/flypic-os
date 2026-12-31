import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    console.log('🚀 Adding Grok Imagine Video model...');

    const grokModel = await prisma.aiModel.upsert({
        where: { modelId: 'xai/grok-imagine-video' },
        update: {
            name: 'Grok Imagine Video',
            description: 'xAI\'s Aurora model - Turn images into cinematic videos with synchronized audio. Supports text-to-video and image-to-video with automatic audio generation.',
            isActive: true,
        },
        create: {
            modelId: 'xai/grok-imagine-video',
            name: 'Grok Imagine Video',
            description: 'xAI\'s Aurora model - Turn images into cinematic videos with synchronized audio. Supports text-to-video and image-to-video with automatic audio generation.',
            type: 'video',
            provider: 'replicate',
            isDefault: false,
            isActive: true,
            creditCost: 8, // Higher cost due to audio generation
            inputSchema: {
                prompt: { type: 'string', required: true, description: 'Text prompt describing the video' },
                image: { type: 'string', required: false, description: 'Input image for image-to-video generation' },
                duration: { type: 'integer', required: false, default: 8, description: 'Video duration in seconds (5-10)' },
                aspect_ratio: { type: 'string', required: false, default: '16:9', description: 'Aspect ratio (16:9, 9:16, 1:1)' },
                mode: { type: 'string', required: false, default: 'normal', description: 'Generation mode: normal, fun, or custom' },
                audio_prompt: { type: 'string', required: false, description: 'Optional audio description for soundtrack' },
            },
            iconUrl: 'https://upload.wikimedia.org/wikipedia/commons/4/42/XAI-Logo.svg',
        }
    });

    console.log(`✅ Added: ${grokModel.name} (${grokModel.modelId})`);
    console.log('\n✨ Done!');
}

main()
    .catch((e) => {
        console.error('Error:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
