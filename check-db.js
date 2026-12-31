require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

async function main() {
  console.log('Using DB:', process.env.DATABASE_URL?.substring(0, 60) + '...');
  
  const columns = await p.$queryRaw`SELECT column_name FROM information_schema.columns WHERE table_name = 'AiModel'`;
  console.log('AiModel columns:', columns.map(c => c.column_name));
  
  const genColumns = await p.$queryRaw`SELECT column_name FROM information_schema.columns WHERE table_name = 'Generation'`;
  console.log('Generation columns:', genColumns.map(c => c.column_name));

  // Actually try to query with the type column
  try {
    const test = await p.generation.findFirst({ select: { id: true, type: true } });
    console.log('Generation query with type works:', test);
  } catch (e) {
    console.log('Generation query FAILED:', e.message);
  }
}

main().finally(() => p.$disconnect());
