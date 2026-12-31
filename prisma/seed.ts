import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const sampleWorkflows = [
    {
        name: 'AI Product Photography',
        description: 'Generate professional product photos with AI. Upload your product and describe the scene you want.',
        webhookUrl: 'https://your-webhook.com/product-photo',
        outputType: 'images',
        outputCount: 4,
        category: 'generation',
        thumbnail: null,
        enabled: true,
        inputs: [
            { fieldName: 'product_image', fieldType: 'image', label: 'Product Image', placeholder: '', required: true, orderIndex: 0 },
            { fieldName: 'scene_description', fieldType: 'textarea', label: 'Scene Description', placeholder: 'Describe the scene: lighting, background, props...', required: true, orderIndex: 1 },
            { fieldName: 'style', fieldType: 'select', label: 'Photography Style', options: ['Professional Studio', 'Lifestyle', 'Minimalist', 'Dramatic', 'Natural'], required: false, orderIndex: 2 },
        ]
    },
    {
        name: 'Background Remover & Replacer',
        description: 'Remove background from any image and optionally replace it with a new one.',
        webhookUrl: 'https://your-webhook.com/bg-remove',
        outputType: 'images',
        outputCount: 1,
        category: 'editing',
        thumbnail: null,
        enabled: true,
        inputs: [
            { fieldName: 'source_image', fieldType: 'image', label: 'Source Image', placeholder: '', required: true, orderIndex: 0 },
            { fieldName: 'new_background', fieldType: 'textarea', label: 'New Background (optional)', placeholder: 'Describe the new background or leave empty for transparent', required: false, orderIndex: 1 },
        ]
    },
    {
        name: 'Face Swap',
        description: 'Swap faces between two images with AI.',
        webhookUrl: 'https://your-webhook.com/face-swap',
        outputType: 'images',
        outputCount: 1,
        category: 'editing',
        thumbnail: null,
        enabled: true,
        inputs: [
            { fieldName: 'source_face', fieldType: 'image', label: 'Source Face', placeholder: '', required: true, orderIndex: 0 },
            { fieldName: 'target_image', fieldType: 'image', label: 'Target Image', placeholder: '', required: true, orderIndex: 1 },
        ]
    },
    {
        name: 'Image Upscaler',
        description: 'Upscale and enhance image resolution by 2x or 4x.',
        webhookUrl: 'https://your-webhook.com/upscale',
        outputType: 'images',
        outputCount: 1,
        category: 'enhancement',
        thumbnail: null,
        enabled: true,
        inputs: [
            { fieldName: 'image', fieldType: 'image', label: 'Image to Upscale', placeholder: '', required: true, orderIndex: 0 },
            { fieldName: 'scale', fieldType: 'select', label: 'Scale Factor', options: ['2x', '4x'], required: true, orderIndex: 1 },
        ]
    },
    {
        name: 'Logo to 3D Mockup',
        description: 'Transform your logo into realistic 3D mockups on various surfaces.',
        webhookUrl: 'https://your-webhook.com/logo-mockup',
        outputType: 'images',
        outputCount: 4,
        category: 'generation',
        thumbnail: null,
        enabled: true,
        inputs: [
            { fieldName: 'logo', fieldType: 'image', label: 'Logo Image', placeholder: '', required: true, orderIndex: 0 },
            { fieldName: 'mockup_type', fieldType: 'select', label: 'Mockup Surface', options: ['T-Shirt', 'Business Card', 'Wall Sign', 'Coffee Mug', 'Laptop Screen', 'Billboard'], required: true, orderIndex: 1 },
            { fieldName: 'color_scheme', fieldType: 'text', label: 'Color Scheme (optional)', placeholder: 'e.g., dark mode, white background', required: false, orderIndex: 2 },
        ]
    },
    {
        name: 'Clothing Virtual Try-On',
        description: 'See how clothing looks on a model or yourself.',
        webhookUrl: 'https://your-webhook.com/virtual-tryon',
        outputType: 'images',
        outputCount: 1,
        category: 'editing',
        thumbnail: null,
        enabled: true,
        inputs: [
            { fieldName: 'person_image', fieldType: 'image', label: 'Person Image', placeholder: '', required: true, orderIndex: 0 },
            { fieldName: 'clothing_image', fieldType: 'image', label: 'Clothing Image', placeholder: '', required: true, orderIndex: 1 },
        ]
    },
];

async function main() {
    console.log('🌱 Seeding sample workflows...');

    for (const workflow of sampleWorkflows) {
        const { inputs, ...workflowData } = workflow;

        const created = await prisma.workflow.create({
            data: {
                ...workflowData,
                inputs: {
                    create: inputs.map((input, index) => ({
                        fieldName: input.fieldName,
                        fieldType: input.fieldType,
                        label: input.label,
                        placeholder: input.placeholder || null,
                        required: input.required,
                        options: input.options || [],
                        orderIndex: index,
                    })),
                },
            },
        });

        console.log(`  ✅ Created: ${created.name}`);
    }

    console.log('\n✨ Seeding complete!');
}

main()
    .catch((e) => {
        console.error('Error seeding:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
