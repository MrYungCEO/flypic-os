/**
 * FlyPic Whop Plans Setup Script - Updated 2025
 * Creates the FlyPic product and credit plans on Whop with verified pricing
 */

import 'dotenv/config';
import Whop from '@whop/sdk';

const WHOP_API_KEY = process.env.WHOP_API_KEY!;
const WHOP_COMPANY_ID = process.env.WHOP_COMPANY_ID!;

if (!WHOP_API_KEY || !WHOP_COMPANY_ID) {
  console.error('❌ Missing WHOP_API_KEY or WHOP_COMPANY_ID in .env');
  process.exit(1);
}

const client = new Whop({ apiKey: WHOP_API_KEY });

async function setupWhopPlans() {
  console.log('🚀 Setting up FlyPic on Whop with verified pricing...\n');

  try {
    // 1. Create FlyPic product
    console.log('📦 Creating FlyPic Studio product...');
    const product = await client.products.create({
      company_id: WHOP_COMPANY_ID,
      title: 'FlyPic Studio',
      headline: 'AI-powered image & video generation platform',
      description: 'Generate stunning AI images and videos with credits-based access. 5 tiers from Free to Studio.',
    });
    console.log(`✅ Product created: ${product.id}\n`);

    // 2. Create Starter Plan ($9/month - 500 credits)
    console.log('💎 Creating Starter plan ($9/month, 500 credits)...');
    const starterPlan = await client.plans.create({
      company_id: WHOP_COMPANY_ID,
      product_id: product.id,
      plan_type: 'renewal',
      currency: 'usd',
      initial_price: 0,
      renewal_price: 9.00,
      billing_period: 30,
      title: 'Starter',
      description: '500 credits per month. Budget + Standard models. FLUX Dev, DALL-E, Recraft. 1080p export.',
    });
    console.log(`✅ Starter plan created: ${starterPlan.id}`);
    console.log(`   Checkout URL: ${starterPlan.purchase_url}\n`);

    // 3. Create Creator Plan ($29/month - 2000 credits) - Most Popular
    console.log('🚀 Creating Creator plan ($29/month, 2000 credits)...');
    const creatorPlan = await client.plans.create({
      company_id: WHOP_COMPANY_ID,
      product_id: product.id,
      plan_type: 'renewal',
      currency: 'usd',
      initial_price: 0,
      renewal_price: 29.00,
      billing_period: 30,
      title: 'Creator',
      description: '2000 credits per month. All Standard models. Nano Banana, FLUX Pro. 4K export + API access. Most popular!',
    });
    console.log(`✅ Creator plan created: ${creatorPlan.id}`);
    console.log(`   Checkout URL: ${creatorPlan.purchase_url}\n`);

    // 4. Create Pro Plan ($59/month - 5000 credits)
    console.log('💼 Creating Pro plan ($59/month, 5000 credits)...');
    const proPlan = await client.plans.create({
      company_id: WHOP_COMPANY_ID,
      product_id: product.id,
      plan_type: 'renewal',
      currency: 'usd',
      initial_price: 0,
      renewal_price: 59.00,
      billing_period: 30,
      title: 'Pro',
      description: '5000 credits per month. All Premium models. Veo 3.1, Sora access. Priority queue + dedicated support.',
    });
    console.log(`✅ Pro plan created: ${proPlan.id}`);
    console.log(`   Checkout URL: ${proPlan.purchase_url}\n`);

    // 5. Create Studio Plan ($149/month - 15000 credits)
    console.log('🏢 Creating Studio plan ($149/month, 15000 credits)...');
    const studioPlan = await client.plans.create({
      company_id: WHOP_COMPANY_ID,
      product_id: product.id,
      plan_type: 'renewal',
      currency: 'usd',
      initial_price: 0,
      renewal_price: 149.00,
      billing_period: 30,
      title: 'Studio',
      description: '15000 credits per month. All models + Enterprise tier. Team collaboration, white-label exports, custom models, SLA guarantee.',
    });
    console.log(`✅ Studio plan created: ${studioPlan.id}`);
    console.log(`   Checkout URL: ${studioPlan.purchase_url}\n`);

    // Output config for .env
    console.log('═══════════════════════════════════════════');
    console.log('📋 Add these to your .env file:');
    console.log('═══════════════════════════════════════════');
    console.log(`WHOP_PRODUCT_ID=${product.id}`);
    console.log(`WHOP_PLAN_STARTER_ID=${starterPlan.id}`);
    console.log(`WHOP_PLAN_CREATOR_ID=${creatorPlan.id}`);
    console.log(`WHOP_PLAN_PRO_ID=${proPlan.id}`);
    console.log(`WHOP_PLAN_STUDIO_ID=${studioPlan.id}`);
    console.log('═══════════════════════════════════════════\n');

    console.log('🎉 FlyPic Whop setup complete with verified pricing!');
    console.log('\n📊 Pricing Summary:');
    console.log('  Starter:  $9  → 500 credits ($0.018/credit)');
    console.log('  Creator:  $29 → 2,000 credits ($0.0145/credit) ⭐');
    console.log('  Pro:      $59 → 5,000 credits ($0.0118/credit)');
    console.log('  Studio:   $149 → 15,000 credits ($0.0099/credit)');

    return { product, starterPlan, creatorPlan, proPlan, studioPlan };
  } catch (error) {
    console.error('❌ Error setting up Whop:', error);
    throw error;
  }
}

setupWhopPlans();
