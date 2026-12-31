/**
 * Set ElevenLabs API Key in Config table
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Set ElevenLabs API key
  await prisma.config.upsert({
    where: { key: 'ELEVENLABS_API_KEY' },
    update: { value: 'sk_68f1440af674a23ffb6db5a3cc793b8d6480fb8cc7ab9860' },
    create: { key: 'ELEVENLABS_API_KEY', value: 'sk_68f1440af674a23ffb6db5a3cc793b8d6480fb8cc7ab9860' },
  });

  // Set default profit markup to 100%
  await prisma.config.upsert({
    where: { key: 'ELEVENLABS_PROFIT_MARKUP' },
    update: { value: '100' },
    create: { key: 'ELEVENLABS_PROFIT_MARKUP', value: '100' },
  });

  // Set credit value
  await prisma.config.upsert({
    where: { key: 'CREDIT_VALUE_USD' },
    update: { value: '0.10' },
    create: { key: 'CREDIT_VALUE_USD', value: '0.10' },
  });

  console.log('✅ ElevenLabs configuration set successfully!');
  console.log('   API Key: sk_68f1440...860');
  console.log('   Profit Markup: 100%');
  console.log('   Credit Value: $0.10');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
