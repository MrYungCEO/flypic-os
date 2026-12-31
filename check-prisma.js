
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    console.log('Available models:', Object.keys(prisma).filter(key => key !== '_' && !key.startsWith('$')));

    // Try to access AIModel
    if (prisma.aIModel) {
        console.log('prisma.aIModel exists');
    } else {
        console.log('prisma.aIModel does NOT exist');
    }

    if (prisma.AIModel) {
        console.log('prisma.AIModel exists');
    }

    if (prisma.aiModel) {
        console.log('prisma.aiModel exists');
    }

    // Print all property names to be sure
    console.log('All keys:', Object.keys(prisma));
}

main()
    .catch(e => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
