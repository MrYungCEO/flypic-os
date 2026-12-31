const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function verifySchema() {
    try {
        // Try to query with the new fields
        const model = await prisma.aiModel.findFirst({
            select: {
                id: true,
                modelId: true,
                name: true,
                type: true,
                provider: true,
                tier: true,
                bufferOverride: true,
                planAccess: true,
                caps: true,
            },
        });

        console.log('✅ Schema verification successful!');
        console.log('Sample model with all fields:');
        console.log(JSON.stringify(model, null, 2));

        await prisma.$disconnect();
    } catch (error) {
        console.error('❌ Schema verification failed:', error.message);
        await prisma.$disconnect();
        process.exit(1);
    }
}

verifySchema();
