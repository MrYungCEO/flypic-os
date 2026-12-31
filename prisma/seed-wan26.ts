import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const wan26Models = [
    {
        modelId: 'wan-video/wan2.6-i2v-flash',
        name: 'Wan 2.6 Flash (I2V)',
        description: 'Fast image-to-video generation. Up to 15 seconds at 720p/1080p with native audio sync. Flash variant for faster results.',
        type: 'video',
        provider: 'replicate',
        creditCost: 5,
        isActive: true,
        isDefault: false,
        inputSchema: {
            duration: { type: 'enum', values: [5, 10, 15], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
        },
    },
    {
        modelId: 'wan-video/wan-2.5-i2v-fast',
        name: 'Wan 2.5 Fast (I2V)',
        description: 'Image-to-video with complex motion, 1080p support, background audio and lip-sync.',
        type: 'video',
        provider: 'replicate',
        creditCost: 5,
        isActive: true,
        isDefault: false,
        inputSchema: {
            duration: { type: 'enum', values: [5, 10, 15], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
        },
    },
    {
        modelId: 'wan-video/wan-2.5-t2v-fast',
        name: 'Wan 2.5 Fast (T2V)',
        description: 'Text-to-video generation with rich visuals, up to 1080p, audio support.',
        type: 'video',
        provider: 'replicate',
        creditCost: 5,
        isActive: true,
        isDefault: false,
        inputSchema: {
            duration: { type: 'enum', values: [5, 10, 15], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
        },
    },
    {
        modelId: 'wan-video/wan-2.2-i2v-fast',
        name: 'Wan 2.2 Fast (I2V)',
        description: 'Quick image-to-video animation at 480p/720p. ~39 seconds for 5-second clips.',
        type: 'video',
        provider: 'replicate',
        creditCost: 3,
        isActive: true,
        isDefault: false,
        inputSchema: {
            duration: { type: 'enum', values: [5, 10], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
        },
    },
    {
        modelId: 'wan-video/wan-2.2-t2v-fast',
        name: 'Wan 2.2 Fast (T2V)', 
        description: 'Fast text-to-video at 480p/720p. Good starting point for quick iterations.',
        type: 'video',
        provider: 'replicate',
        creditCost: 3,
        isActive: true,
        isDefault: false,
        inputSchema: {
            duration: { type: 'enum', values: [5, 10], default: 5 },
            aspect_ratio: { type: 'enum', values: ['16:9', '9:16', '1:1'], default: '16:9' },
        },
    },
];

async function main() {
    console.log('🎬 Adding Wan 2.6 and related video models...\n');

    for (const model of wan26Models) {
        const existing = await prisma.aiModel.findUnique({
            where: { modelId: model.modelId }
        });

        if (existing) {
            console.log(`⚡ Updating: ${model.name}`);
            await prisma.aiModel.update({
                where: { modelId: model.modelId },
                data: model
            });
        } else {
            console.log(`✅ Adding: ${model.name}`);
            await prisma.aiModel.create({
                data: model
            });
        }
    }

    console.log('\n🎉 Done! Wan video models added.');
    
    // List all video models
    const videoModels = await prisma.aiModel.findMany({
        where: { type: 'video' },
        orderBy: { name: 'asc' }
    });
    
    console.log('\n📋 All video models:');
    for (const m of videoModels) {
        console.log(`  ${m.isDefault ? '★' : '○'} ${m.name} (${m.modelId})`);
    }
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
