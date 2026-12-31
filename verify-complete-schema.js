const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function verifyCompleteSchema() {
    try {
        // Try to query with ALL fields to ensure nothing is missing
        const model = await prisma.aiModel.findFirst({
            select: {
                id: true,
                modelId: true,
                name: true,
                description: true,
                type: true,
                provider: true,
                tier: true,
                bufferOverride: true,
                planAccess: true,
                caps: true,
                inputSchema: true,
                replicateVersion: true,
                isActive: true,
                isDefault: true,
                contextLength: true,
                pricing: true,
                createdAt: true,
                updatedAt: true,
                creditCost: true,
                apiCostPer1MTokens: true,
                apiCostPerImage: true,
                avgTokensPerRequest: true,
            },
        });

        console.log('✅ Complete schema verification successful!');
        console.log('All AiModel fields are accessible.');
        console.log('\nSample model:');
        console.log(JSON.stringify(model, null, 2));

        await prisma.$disconnect();
    } catch (error) {
        console.error('❌ Schema verification failed:', error.message);
        await prisma.$disconnect();
        process.exit(1);
    }
}

verifyCompleteSchema();
