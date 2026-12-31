/**
 * Clerk Webhook Handler
 * 
 * Handles Clerk webhook events, particularly user.created for referral attribution.
 * 
 * Webhook Setup:
 * 1. Go to Clerk Dashboard > Webhooks
 * 2. Add endpoint: https://your-domain.com/api/webhooks/clerk
 * 3. Select events: user.created
 * 4. Copy signing secret to CLERK_WEBHOOK_SECRET
 */

import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { Webhook } from 'svix';
import { WebhookEvent } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { ReferralService } from '@/lib/referral';
import { logPlatformEvent } from '@/lib/audit';
import { sendWelcomeEmail } from '@/lib/email';
import { captureWebhookFailure, captureMessage } from '@/lib/monitoring/sentry';
import { recordWebhookHealth } from '@/lib/status/webhook-health';

export async function POST(request: Request) {
  const started = Date.now();
  // Get the headers
  const headerPayload = await headers();
  const svix_id = headerPayload.get('svix-id');
  const svix_timestamp = headerPayload.get('svix-timestamp');
  const svix_signature = headerPayload.get('svix-signature');

  // If there are no headers, error out
  if (!svix_id || !svix_timestamp || !svix_signature) {
    captureMessage('Missing svix headers on Clerk webhook', {
      surface: 'webhook.clerk',
      level: 'warning',
    });
    return NextResponse.json(
      { error: 'Missing svix headers' },
      { status: 400 }
    );
  }

  // Get the body
  const payload = await request.json();
  const body = JSON.stringify(payload);

  // Verify webhook signature
  const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
  
  if (!webhookSecret) {
    captureMessage('Missing CLERK_WEBHOOK_SECRET', {
      surface: 'webhook.clerk',
      level: process.env.NODE_ENV === 'production' ? 'fatal' : 'warning',
    });
    // In development, allow unverified webhooks
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { error: 'Missing webhook secret' },
        { status: 500 }
      );
    }
  }

  let evt: WebhookEvent;

  try {
    if (webhookSecret) {
      const wh = new Webhook(webhookSecret);
      evt = wh.verify(body, {
        'svix-id': svix_id,
        'svix-timestamp': svix_timestamp,
        'svix-signature': svix_signature,
      }) as WebhookEvent;
    } else {
      // Development fallback - parse without verification
      evt = payload as WebhookEvent;
    }
  } catch (err) {
    captureWebhookFailure('clerk', err, {
      eventType: 'signature_verification',
    });
    recordWebhookHealth('clerk', false, {
      error: 'signature_verification',
      latencyMs: Date.now() - started,
    });
    return NextResponse.json(
      { error: 'Webhook verification failed' },
      { status: 400 }
    );
  }

  // Handle the webhook
  const eventType = evt.type;
  console.log(`[Clerk Webhook] Received event: ${eventType}`);

  try {
    switch (eventType) {
      case 'user.created':
        await handleUserCreated(evt.data, request);
        break;

      case 'user.updated':
        await handleUserUpdated(evt.data);
        break;

      case 'user.deleted':
        // Could clean up referral data here if needed
        console.log(`[Clerk Webhook] User deleted: ${evt.data.id}`);
        break;

      default:
        console.log(`[Clerk Webhook] Unhandled event type: ${eventType}`);
    }

    recordWebhookHealth('clerk', true, { latencyMs: Date.now() - started });
    return NextResponse.json({ received: true });
  } catch (error) {
    captureWebhookFailure('clerk', error, {
      eventType: eventType,
    });
    recordWebhookHealth('clerk', false, {
      error: `${eventType}: ${(error as any)?.message ?? 'handler failed'}`,
      latencyMs: Date.now() - started,
    });
    return NextResponse.json(
      { error: 'Webhook processing failed' },
      { status: 500 }
    );
  }
}

/**
 * Handle user.created event
 * - Create/update user in database
 * - Attribute referral if ref cookie exists
 * - Award signup credits to referred user
 */
async function handleUserCreated(
  data: {
    id: string;
    email_addresses?: Array<{ email_address: string }>;
    first_name?: string | null;
    last_name?: string | null;
    image_url?: string | null;
    [key: string]: unknown;
  },
  request: Request
) {
  const userId = data.id;
  const email = data.email_addresses?.[0]?.email_address;
  const displayName = [data.first_name, data.last_name].filter(Boolean).join(' ') || null;
  const avatarUrl = data.image_url || null;

  console.log(`[Clerk Webhook] Creating user: ${userId} (${email})`);

  if (!email) {
    console.error('[Clerk Webhook] No email for user:', userId);
    return;
  }

  // Create or update user in database — handle email conflicts from re-registration
  const existingById = await prisma.user.findUnique({ where: { id: userId } });
  if (existingById) {
    await prisma.user.update({
      where: { id: userId },
      data: { email, displayName, avatarUrl },
    });
  } else {
    const existingByEmail = await prisma.user.findUnique({ where: { email } });
    if (existingByEmail) {
      // Same email, new Clerk ID — update the existing record to use the new ID
      await prisma.user.update({
        where: { email },
        data: { id: userId, displayName, avatarUrl },
      });
    } else {
      await prisma.user.create({
        data: {
          id: userId,
          email,
          displayName,
          avatarUrl,
          credits: 50,
          role: 'free',
          subscriptionStatus: 'free',
        },
      });
    }
  }

  // Log user signup event
  await logPlatformEvent({
    action: 'user.signup',
    entityType: 'user',
    entityId: userId,
    userId,
    userEmail: email,
    newValue: { email, displayName, credits: 50 },
    metadata: { source: 'clerk_webhook', avatarUrl },
  });

  // Check for referral cookie
  // Note: We can't directly access cookies in webhook handlers,
  // so the referral attribution is handled via a special header or
  // we check for recent pending referrals
  
  // Try to get referral code from various sources
  let referralCode: string | null = null;

  // Method 1: Check for X-Referral-Code header (if frontend sets it)
  const headerCode = request.headers.get('x-referral-code');
  if (headerCode) {
    referralCode = headerCode;
  }

  // Method 2: Check Clerk user metadata for referral info
  const unsafeMetadata = data.unsafe_metadata as Record<string, unknown> | undefined;
  if (!referralCode && unsafeMetadata?.referral_code) {
    referralCode = unsafeMetadata.referral_code as string;
  }

  // Attribute referral if we have a code
  if (referralCode) {
    console.log(`[Clerk Webhook] Attributing referral for ${userId} with code: ${referralCode}`);

    const result = await ReferralService.attributeSignup(userId, referralCode);

    if (result.success && result.referral) {
      console.log(`[Clerk Webhook] Referral attributed! Code: ${referralCode}, ReferralId: ${result.referral.id}`);
    } else {
      console.log(`[Clerk Webhook] Referral attribution failed: ${result.error}`);
    }
  }

  // Welcome email — run after referral attribution so credit count reflects bonuses.
  try {
    const current = await prisma.user.findUnique({
      where: { id: userId },
      select: { credits: true, displayName: true },
    });
    await sendWelcomeEmail({
      userId,
      email,
      displayName: current?.displayName ?? displayName,
      credits: current?.credits ?? 50,
    });
  } catch (err) {
    console.error('[Clerk Webhook] Failed to enqueue welcome email:', err);
  }

  // Sync new user to Loops for campaign targeting
  try {
    const { syncContactToLoops } = await import('@/lib/email/providers/loops');
    await syncContactToLoops({
      email,
      firstName: displayName || email.split('@')[0],
      userId,
      subscriptionStatus: 'free',
      credits: 50,
      source: 'signup',
    });
  } catch (err) {
    console.error('[Clerk Webhook] Failed to sync to Loops:', err);
  }

  console.log(`[Clerk Webhook] User created successfully: ${userId}`);
}

/**
 * Handle user.updated event
 * - Sync user profile updates
 */
async function handleUserUpdated(data: {
  id: string;
  email_addresses?: Array<{ email_address: string }>;
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
  [key: string]: unknown;
}) {
  const userId = data.id;
  const email = data.email_addresses?.[0]?.email_address;
  const displayName = [data.first_name, data.last_name].filter(Boolean).join(' ') || null;
  const avatarUrl = data.image_url || null;

  console.log(`[Clerk Webhook] Updating user: ${userId}`);

  if (!email) return;

  await prisma.user.updateMany({
    where: { id: userId },
    data: {
      email,
      displayName,
      avatarUrl,
    },
  });
}

// Ensure this route is not statically generated
export const dynamic = 'force-dynamic';
