const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function checkAiModels() {
    try {
        const models = await prisma.aiModel.findMany({
            select: {
                id: true,
                modelId: true,
                name: true,
                type: true,
                provider: true,
            },
            take: 5,
        });

        console.log('AiModel records:');
        console.table(models);

        await prisma.$disconnect();
    } catch (error) {
        console.error('Error:', error);
        await prisma.$disconnect();
        process.exit(1);
    }
}

checkAiModels();
