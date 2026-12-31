import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Premium video models to seed
const premiumVideoModels = [
    {
        modelId: 'google/veo-3',
        name: 'Google Veo 3.1',
        description: 'High-quality video with co-generated audio, 4K support. State-of-the-art video generation from Google.',
        type: 'video',
        provider: 'replicate',
        isActive: true,
        isDefault: false,
        tier: 'premium',
        creditCost: 50,
        caps: {
            durations: [4, 5, 6, 7, 8],
            aspectRatios: ['16:9', '9:16'],
            resolutions: ['720p', '1080p', '4k'],
            hasAudio: true,
        },
        inputSchema: {
            duration: { type: 'enum', values: [4, 5, 6, 7, 8], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16'], default: '16:9' },
            resolution: { type: 'enum', values: ['720p', '1080p', '4k'], default: '1080p' },
            audio: { type: 'boolean', default: true },
        },
    },
    {
        modelId: 'openai/sora',
        name: 'OpenAI Sora 2 Pro',
        description: 'Up to 20 seconds of cinematic, physically accurate video. Revolutionary AI video from OpenAI.',
        type: 'video',
        provider: 'replicate',
        isActive: true,
        isDefault: false,
        tier: 'premium',
        creditCost: 75,
        caps: {
            durations: [4, 5, 10, 15, 20],
            aspectRatios: ['16:9', '9:16'],
            resolutions: ['720p', '1080p'],
            hasAudio: true,
        },
        inputSchema: {
            duration: { type: 'enum', values: [4, 5, 10, 15, 20], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16'], default: '16:9' },
            resolution: { type: 'enum', values: ['720p', '1080p'], default: '1080p' },
            audio: { type: 'boolean', default: false },
        },
    },
    {
        modelId: 'bytedance/seedance-1.5-pro',
        name: 'Seedance 1.5 Pro',
        description: 'Flexible duration and aspect ratio options. High-quality video generation from ByteDance.',
        type: 'video',
        provider: 'replicate',
        isActive: true,
        isDefault: false,
        tier: 'premium',
        creditCost: 40,
        caps: {
            durations: [4, 5, 6, 8, 10, 12],
            aspectRatios: ['16:9', '9:16', '4:3', '3:4', '1:1', '21:9'],
            resolutions: ['480p', '720p', '1080p'],
            hasAudio: true,
        },
        inputSchema: {
            duration: { type: 'enum', values: [4, 5, 6, 8, 10, 12], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '4:3', '3:4', '1:1', '21:9'], default: '16:9' },
            resolution: { type: 'enum', values: ['480p', '720p', '1080p'], default: '720p' },
            audio: { type: 'boolean', default: false },
        },
    },
    {
        modelId: 'alibaba/wan-2.1',
        name: 'Alibaba Wan 2.6',
        description: 'Efficient video generation with image-to-video support. Fast and reliable from Alibaba.',
        type: 'video',
        provider: 'replicate',
        isActive: true,
        isDefault: false,
        tier: 'standard',
        creditCost: 25,
        caps: {
            durations: [5],
            aspectRatios: ['16:9', '9:16'],
            resolutions: ['720p', '1080p'],
            hasAudio: false,
            supportsImageToVideo: true,
        },
        inputSchema: {
            duration: { type: 'enum', values: [5], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16'], default: '16:9' },
            resolution: { type: 'enum', values: ['720p', '1080p'], default: '720p' },
        },
    },
];

async function main() {
    console.log('🎬 Seeding premium video models...\n');

    for (const model of premiumVideoModels) {
        const result = await prisma.aiModel.upsert({
            where: { modelId: model.modelId },
            update: {
                name: model.name,
                description: model.description,
                isActive: model.isActive,
                tier: model.tier,
                creditCost: model.creditCost,
                caps: model.caps,
                inputSchema: model.inputSchema,
            },
            create: model,
        });
        
        console.log(`✅ Upserted: ${model.name} (${model.modelId})`);
    }

    console.log('\n🎉 Done! Premium video models seeded.');
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
