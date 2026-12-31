/**
 * FlyPic Unified Checkout API
 * 
 * Creates checkout sessions using the configured payment provider.
 */

import { NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { getDefaultProvider } from '@/lib/payments';

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    const user = await currentUser();

    if (!userId || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { planId, type } = await req.json();

    // Pure BYOK: only PLANS are sold (they unlock features). Credit packs are retired.
    // Only Starter + Pro are sold; Creator/Studio are archived.
    const validSubscriptions = ['starter', 'pro'];
    if (type === 'credit-pack') {
      return NextResponse.json({ error: 'Credit packs are no longer available — FlyPic runs on your own AI keys. Pick a plan to unlock more features.' }, { status: 400 });
    }
    const isCreditPack = false;

    if (!planId || !validSubscriptions.includes(planId)) {
      return NextResponse.json({ error: 'Invalid plan ID' }, { status: 400 });
    }

    const email = user.emailAddresses[0]?.emailAddress;
    if (!email) {
      return NextResponse.json({ error: 'No email found' }, { status: 400 });
    }

    // Get the configured payment provider
    const provider = getDefaultProvider();
    
    // Build URLs
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://flypic.vercel.app';
    const successUrl = `${siteUrl}/app?success=true&plan=${planId}`;
    const cancelUrl = `${siteUrl}/app?mode=billing`;

    // Create checkout session
    const result = await provider.createCheckout({
      planId,
      userId,
      userEmail: email,
      successUrl,
      cancelUrl,
      isCreditPack,
    });

    return NextResponse.json({ url: result.url });
  } catch (error) {
    console.error('[Checkout] Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to create checkout';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
