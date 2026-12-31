import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const imageModels = [
    // FLUX Models
    {
        modelId: 'black-forest-labs/flux-1.1-pro',
        name: 'FLUX 1.1 Pro',
        description: 'Latest FLUX model with improved quality, 6x faster than FLUX Pro. Excellent prompt adherence.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2, // apiCost: $0.040
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'black-forest-labs/flux-1.1-pro-ultra',
        name: 'FLUX 1.1 Pro Ultra',
        description: 'Highest quality FLUX model. Up to 4MP resolution with exceptional detail.',
        type: 'image',
        provider: 'replicate',
        creditCost: 4, // apiCost: $0.080
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'black-forest-labs/flux-schnell',
        name: 'FLUX Schnell',
        description: 'Fast FLUX variant. 4 steps, great for quick iterations.',
        type: 'image',
        provider: 'replicate',
        creditCost: 1,
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'black-forest-labs/flux-dev',
        name: 'FLUX Dev',
        description: 'Development version of FLUX. Good balance of speed and quality.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2, // apiCost: $0.025
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'black-forest-labs/flux-fill-pro',
        name: 'FLUX Fill Pro',
        description: 'Inpainting and outpainting with FLUX. Edit specific areas of images.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2,
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'black-forest-labs/flux-redux-dev',
        name: 'FLUX Redux',
        description: 'Image variation model. Create variations of existing images.',
        type: 'image',
        provider: 'replicate',
        creditCost: 1,
        isActive: true,
        isDefault: false,
    },
    // Recraft
    {
        modelId: 'recraft-ai/recraft-v3',
        name: 'Recraft V3',
        description: 'Top-ranked on Hugging Face. Excellent for design, illustrations, and realistic images.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2,
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'recraft-ai/recraft-v3-svg',
        name: 'Recraft V3 SVG',
        description: 'Generate scalable vector graphics (SVG) with AI.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2,
        isActive: true,
        isDefault: false,
    },
    // Ideogram
    {
        modelId: 'ideogram-ai/ideogram-v2',
        name: 'Ideogram V2',
        description: 'Excellent text rendering in images. Great for logos, posters, designs with text.',
        type: 'image',
        provider: 'replicate',
        creditCost: 3, // apiCost: $0.080
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'ideogram-ai/ideogram-v2-turbo',
        name: 'Ideogram V2 Turbo',
        description: 'Fast Ideogram model with good text rendering.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2, // apiCost: $0.040
        isActive: true,
        isDefault: false,
    },
    // Stable Diffusion 3.5
    {
        modelId: 'stability-ai/stable-diffusion-3.5-large',
        name: 'SD 3.5 Large',
        description: 'Stability AI\'s latest model. 8B parameters, excellent quality.',
        type: 'image',
        provider: 'replicate',
        creditCost: 2,
        isActive: true,
        isDefault: false,
    },
    {
        modelId: 'stability-ai/stable-diffusion-3.5-large-turbo',
        name: 'SD 3.5 Large Turbo',
        description: 'Fast SD 3.5 variant. 4 steps for quick generation.',
        type: 'image',
        provider: 'replicate',
        creditCost: 1,
        isActive: true,
        isDefault: false,
    },
    // Playground
    {
        modelId: 'playgroundai/playground-v2.5-1024px-aesthetic',
        name: 'Playground V2.5',
        description: 'Aesthetic-focused model. Beautiful artistic generations.',
        type: 'image',
        provider: 'replicate',
        creditCost: 1,
        isActive: true,
        isDefault: false,
    },
    // SDXL
    {
        modelId: 'stability-ai/sdxl',
        name: 'SDXL',
        description: 'Stable Diffusion XL. Reliable, widely-used model.',
        type: 'image',
        provider: 'replicate',
        creditCost: 1,
        isActive: true,
        isDefault: false,
    },
    // Realistic Vision
    {
        modelId: 'lucataco/realistic-vision-v5.1',
        name: 'Realistic Vision V5.1',
        description: 'Photorealistic image generation. Great for portraits and realistic scenes.',
        type: 'image',
        provider: 'replicate',
        creditCost: 1,
        isActive: true,
        isDefault: false,
    },
    // Kolors
    {
        modelId: 'kwai-kolors/kolors',
        name: 'Kolors',
        description: 'Kwai\'s image model. Good for diverse styles and subjects.',
        type: 'image',
        provider: 'replicate',
        creditCost: 1,
        isActive: true,
        isDefault: false,
    },
];

async function main() {
    console.log('🖼️  Adding image models to FlyPic...\n');

    let added = 0, updated = 0;
    
    for (const model of imageModels) {
        const existing = await prisma.aiModel.findUnique({
            where: { modelId: model.modelId }
        });

        if (existing) {
            console.log(`⚡ Updating: ${model.name}`);
            await prisma.aiModel.update({
                where: { modelId: model.modelId },
                data: model
            });
            updated++;
        } else {
            console.log(`✅ Adding: ${model.name}`);
            await prisma.aiModel.create({
                data: model
            });
            added++;
        }
    }

    console.log(`\n🎉 Done! Added ${added}, updated ${updated} image models.`);
    
    // List all image models
    const allModels = await prisma.aiModel.findMany({
        where: { type: 'image' },
        orderBy: { name: 'asc' }
    });
    
    console.log(`\n📋 All ${allModels.length} image models:`);
    for (const m of allModels) {
        console.log(`  ${m.isDefault ? '★' : '○'} ${m.name} (${m.creditCost} credits)`);
    }
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
