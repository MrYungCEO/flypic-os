import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const wanImageModels = [
    {
        modelId: 'wan-video/wan-2.7-image',
        name: 'Wan 2.7 Image',
        description: 'Text-to-image and image editing. Up to 2K resolution, 9 reference images, image set generation (12 images). Thinking mode for better quality.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2,
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'wan-video/wan-2.7-image-pro',
        name: 'Wan 2.7 Image Pro',
        description: 'Professional variant with 4K support (4096×4096). Enhanced thinking mode, image editing, style transfer, and image set generation.',
        type: 'image',
        provider: 'replicate',
        creditCost: 4,
        isActive: true,
        isDefault: false,
    },
];

async function main() {
    console.log('🎨 Adding Wan image models...\n');

    for (const model of wanImageModels) {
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

    console.log('\n🎉 Done! Wan image models added.');
    
    // List all image models
    const allModels = await prisma.aiModel.findMany({
        where: { type: 'image' },
        orderBy: { name: 'asc' }
    });
    
    console.log(`\n📋 Total image models: ${allModels.length}`);
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
