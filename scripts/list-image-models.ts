import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const models = await prisma.aiModel.findMany({
    where: { 
      type: 'image',
      isActive: true 
    },
    select: { 
      modelId: true, 
      name: true, 
      creditCost: true, 
      apiCostPerImage: true, 
      provider: true,
      description: true,
    },
    orderBy: { creditCost: 'asc' }
  });
  
  console.log('Image Models:', JSON.stringify(models, null, 2));
  console.log(`\nTotal: ${models.length} models`);
}

main().finally(() => prisma.$disconnect());
