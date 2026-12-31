/**
 * Update Video Model Credit Costs
 * Pricing based on Replicate API costs + 3x markup for profit
 * 
 * Run: npx tsx scripts/update-video-pricing.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Credit costs optimized for profitability
// Replicate costs ~$0.01-0.05/sec, we charge ~$0.05-0.10 per credit
const VIDEO_PRICING: Record<string, number> = {
  // Minimax - popular, reliable
  'minimax/video-01': 8,           // ~$0.032 cost → 8 credits ($0.40)
  'minimax/video-01-director': 10, // Camera controls premium
  
  // Luma - fast, good quality
  'luma/ray': 6,                   // ~$0.024 cost → 6 credits ($0.30)
  'luma/ray-2': 12,                // Better quality, 2x price
  
  // Kling - highest quality
  'kling-ai/kling-v2.0-standard': 10,  // ~$0.04 cost → 10 credits ($0.50)
  'kling-ai/kling-v2.0-pro': 18,       // Premium tier
  
  // Budget options
  'wavespeedai/wan-2.1-i2v-480p': 3,   // Cheapest, 480p
  'genmo/mochi-1': 4,                   // Open source
  'stability-ai/stable-video-diffusion': 5, // Good for subtle motion
};

async function main() {
  console.log('💰 Updating video model credit costs...\n');

  for (const [modelId, creditCost] of Object.entries(VIDEO_PRICING)) {
    try {
      const result = await prisma.aiModel.updateMany({
        where: { modelId },
        data: { creditCost },
      });

      if (result.count > 0) {
        console.log(`✅ ${modelId}: ${creditCost} credits`);
      } else {
        console.log(`⚠️  ${modelId}: not found`);
      }
    } catch (error) {
      console.error(`❌ ${modelId}: ${error}`);
    }
  }

  // Show summary
  console.log('\n📊 Pricing Summary:');
  console.log('─'.repeat(40));
  console.log('Budget (3-5 credits):  Wan, Mochi, SVD');
  console.log('Standard (6-10):       Luma Ray, Minimax, Kling Std');
  console.log('Premium (12-18):       Ray 2, Director, Kling Pro');
  console.log('─'.repeat(40));
  console.log('\n✅ Done!');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
