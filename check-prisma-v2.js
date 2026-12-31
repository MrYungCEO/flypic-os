
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
    console.log('--- KEYS START ---');
    const keys = Object.keys(prisma).filter(key => key !== '_' && !key.startsWith('$'));
    console.log(JSON.stringify(keys, null, 2));
    console.log('--- KEYS END ---');

    console.log('Checking aIModel:', typeof prisma.aIModel);
    console.log('Checking AIModel:', typeof prisma.AIModel);
    console.log('Checking aiModel:', typeof prisma.aiModel);
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
