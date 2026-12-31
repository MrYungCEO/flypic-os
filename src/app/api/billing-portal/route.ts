/**
 * FlyPic Billing Portal Redirect
 * 
 * Redirects authenticated users to manage their subscription.
 * For Whop: redirects to Whop orders page
 * For Stripe: would create a Stripe billing portal session
 */

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET() {
  try {
    const { userId } = await auth();
    
    if (!userId) {
      return NextResponse.redirect(new URL('/sign-in', process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'));
    }

    // Get user to check payment provider
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { paymentProvider: true, whopMembershipId: true },
    });

    // Determine redirect URL based on payment provider
    let portalUrl = 'https://whop.com/orders'; // Default Whop portal
    
    if (user?.paymentProvider === 'stripe') {
      // TODO: Create Stripe billing portal session
      // For now, redirect to Whop as primary
      portalUrl = 'https://billing.stripe.com/p/login/test';
    }

    // Redirect to the appropriate billing portal
    return NextResponse.redirect(portalUrl);
  } catch (error) {
    console.error('[Billing Portal] Error:', error);
    return NextResponse.redirect(new URL('/app?mode=billing&error=true', process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'));
  }
}
