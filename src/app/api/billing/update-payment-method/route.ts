/**
 * GET /api/billing/update-payment-method
 *
 * Redirects the signed-in user to the provider-hosted page for updating
 * their card. Whop doesn't have a true customer portal, so we deep-link to
 * the orders page (the place Whop users manage cards). Stripe users get the
 * billing portal session URL.
 */

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { whopProvider } from '@/lib/payments/providers/whop';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.redirect(new URL('/sign-in', process.env.APP_URL || 'https://flypic.ai'));
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, paymentProvider: true, stripeCustomerId: true },
  });

  const target = await resolveTargetUrl(user);
  return NextResponse.redirect(target);
}

async function resolveTargetUrl(user: {
  id: string;
  email: string;
  paymentProvider: string;
  stripeCustomerId: string | null;
} | null): Promise<string> {
  if (!user) return 'https://whop.com/orders';

  // Stripe: create a billing portal session when we have a customer.
  if (user.paymentProvider === 'stripe' && user.stripeCustomerId) {
    try {
      const stripeUrl = await createStripePortalSession(user.stripeCustomerId);
      if (stripeUrl) return stripeUrl;
    } catch (err) {
      console.error('[billing] Stripe portal session failed', err);
    }
  }

  // Whop: no portal — deep link to the orders page where cards live.
  const whopUrl = await whopProvider.getCustomerPortal(user.id).catch(() => null);
  return whopUrl || 'https://whop.com/orders';
}

async function createStripePortalSession(customerId: string): Promise<string | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  const returnUrl = `${process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://flypic.ai'}/app`;
  try {
    const res = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ customer: customerId, return_url: returnUrl }),
    });
    if (!res.ok) {
      console.error('[billing] Stripe portal create failed', res.status, await res.text().catch(() => ''));
      return null;
    }
    const json = (await res.json()) as { url?: string };
    return json.url ?? null;
  } catch (err) {
    console.error('[billing] Stripe portal network error', err);
    return null;
  }
}
