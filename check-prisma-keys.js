const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    console.log('Keys on prisma instance:', Object.keys(prisma));

    // Check specific properties
    console.log('prisma.aiModel:', prisma.aiModel ? 'Exists' : 'Undefined');
    console.log('prisma.aIModel:', prisma.aIModel ? 'Exists' : 'Undefined');
    console.log('prisma.AiModel:', prisma.AiModel ? 'Exists' : 'Undefined');
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
