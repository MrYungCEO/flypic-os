import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    const models = await prisma.aiModel.findMany({
        where: { type: 'video' },
        select: { modelId: true, name: true, inputSchema: true }
    });
    
    console.log('\n📋 All video models with inputSchema:\n');
    for (const m of models) {
        const schema = m.inputSchema ? JSON.stringify(m.inputSchema) : 'null';
        console.log(`  ${m.name}`);
        console.log(`    modelId: ${m.modelId}`);
        console.log(`    inputSchema: ${schema}`);
        console.log('');
    }
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
