/**
 * Set ElevenLabs Configuration
 * Run with: npx tsx scripts/set-elevenlabs-config.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // ElevenLabs API Key
  await prisma.config.upsert({
    where: { key: 'ELEVENLABS_API_KEY' },
    update: { value: 'sk_3b2cdfe0979a7d4ea80d9d25083e3adab2d54145eeb03124' },
    create: { key: 'ELEVENLABS_API_KEY', value: 'sk_3b2cdfe0979a7d4ea80d9d25083e3adab2d54145eeb03124' },
  });
  console.log('✅ Set ELEVENLABS_API_KEY');

  // Profit markup (100% = double the API cost)
  await prisma.config.upsert({
    where: { key: 'ELEVENLABS_PROFIT_MARKUP' },
    update: { value: '100' },
    create: { key: 'ELEVENLABS_PROFIT_MARKUP', value: '100' },
  });
  console.log('✅ Set ELEVENLABS_PROFIT_MARKUP: 100%');

  // Credit value in USD
  await prisma.config.upsert({
    where: { key: 'CREDIT_VALUE_USD' },
    update: { value: '0.10' },
    create: { key: 'CREDIT_VALUE_USD', value: '0.10' },
  });
  console.log('✅ Set CREDIT_VALUE_USD: $0.10');

  // Verify
  const configs = await prisma.config.findMany({
    where: {
      key: { in: ['ELEVENLABS_API_KEY', 'ELEVENLABS_PROFIT_MARKUP', 'CREDIT_VALUE_USD'] }
    }
  });
  
  console.log('\n📋 Current ElevenLabs Config:');
  for (const c of configs) {
    const displayValue = c.key === 'ELEVENLABS_API_KEY' 
      ? `${c.value.slice(0, 8)}...${c.value.slice(-4)}` 
      : c.value;
    console.log(`   ${c.key}: ${displayValue}`);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
