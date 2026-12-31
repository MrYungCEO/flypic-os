import { NextResponse } from "next/server";
import { headers } from "next/headers";
import Stripe from "stripe";
import { prisma } from "@/lib/db";
import { logPlatformEvent } from '@/lib/audit';
import { captureWebhookFailure } from '@/lib/monitoring/sentry';
import { recordPaymentFailure, recordPaymentRecovered } from '@/lib/dunning';
import { recordWebhookHealth } from '@/lib/status/webhook-health';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "stripe_unconfigured", {
    apiVersion: "2024-11-20.acacia" as unknown as Stripe.LatestApiVersion,
});

type LegacyStripeInvoice = Stripe.Invoice & {
    subscription?: string | null;
    last_finalization_error?: { code?: string; message?: string } | null;
    billing_reason?: string | null;
};

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;

const CREDITS_PER_PLAN = {
    pro: 500,
    creator: 3000
};

export async function POST(req: Request) {
    const started = Date.now();
    const body = await req.text();
    const signature = (await headers()).get("stripe-signature") as string;

    let event: Stripe.Event;

    try {
        event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
    } catch (err: unknown) {
        // Signature verification failures are critical — could indicate mis-configured secret
        // or a replay/forgery attempt. Alert, don't just log.
        captureWebhookFailure('stripe', err, {
            eventType: 'signature_verification',
            extras: { signatureHeaderPresent: Boolean(signature) },
        });
        recordWebhookHealth('stripe', false, { error: 'signature_verification', latencyMs: Date.now() - started });
        return NextResponse.json({ error: "Webhook Error" }, { status: 400 });
    }

    try {
        switch (event.type) {
            case "checkout.session.completed": {
                const session = event.data.object as Stripe.Checkout.Session;
                const userId = session.metadata?.userId;
                const plan = session.metadata?.plan as 'pro' | 'creator';

                if (userId && plan) {
                    await prisma.user.update({
                        where: { id: userId },
                        data: {
                            subscriptionStatus: plan,
                            stripeSubscriptionId: session.subscription as string,
                            stripeCustomerId: session.customer as string,
                        }
                    });

                    logPlatformEvent({
                        action: 'payment.stripe',
                        entityType: 'payment',
                        entityId: session.id,
                        userId,
                        newValue: { plan, subscriptionId: session.subscription },
                    }).catch(() => {});
                }
                break;
            }
            case "invoice.payment_succeeded": {
                const invoice = event.data.object as LegacyStripeInvoice;
                const subscriptionId = invoice.subscription ?? '';

                // Find user by subscription ID
                const user = await prisma.user.findUnique({
                    where: { stripeSubscriptionId: subscriptionId }
                });

                if (user) {
                    // Determine plan based on current status or price ID (more robust to use price ID map, but simple for now)
                    // Ideally we check invoice.lines.data[0].price.id
                    const plan = user.subscriptionStatus as 'pro' | 'creator';
                    if (CREDITS_PER_PLAN[plan]) {
                        await prisma.user.update({
                            where: { id: user.id },
                            data: {
                                stripeCurrentPeriodEnd: new Date((invoice.lines.data[0].period.end) * 1000)
                            }
                        });
                    }

                    // Close out any open dunning row (restores access if suspended).
                    try {
                        await recordPaymentRecovered({
                            userId: user.id,
                            userEmail: user.email,
                            provider: 'stripe',
                            providerPaymentId: invoice.id,
                            planId: plan,
                        });
                    } catch (err) {
                        console.error('[stripe webhook] recordPaymentRecovered failed', err);
                    }
                }
                break;
            }
            case "invoice.payment_failed": {
                const invoice = event.data.object as LegacyStripeInvoice;
                const subscriptionId = invoice.subscription ?? undefined;

                const user = subscriptionId
                    ? await prisma.user.findUnique({ where: { stripeSubscriptionId: subscriptionId } })
                    : null;

                if (user) {
                    const lastErr = invoice.last_finalization_error || null;
                    try {
                        await recordPaymentFailure({
                            userId: user.id,
                            userEmail: user.email,
                            provider: 'stripe',
                            providerPaymentId: invoice.id,
                            planId: user.subscriptionStatus || undefined,
                            amountCents: invoice.amount_due ?? undefined,
                            failureCode: lastErr?.code || invoice.billing_reason || 'payment_failed',
                            failureMessage: lastErr?.message || undefined,
                            raw: event.data.object as unknown as object,
                        });
                    } catch (err) {
                        console.error('[stripe webhook] recordPaymentFailure failed', err);
                    }
                } else {
                    console.warn('[stripe webhook] invoice.payment_failed: no user for subscription', subscriptionId);
                }
                break;
            }
            // Handle cancellation, etc.
            case "customer.subscription.deleted": {
                const subscription = event.data.object as Stripe.Subscription;
                await prisma.user.update({
                    where: { stripeSubscriptionId: subscription.id },
                    data: { subscriptionStatus: 'free' }
                });
                break;
            }
        }
    } catch (error) {
        captureWebhookFailure('stripe', error, {
            eventType: event.type,
            eventId: event.id,
        });
        recordWebhookHealth('stripe', false, {
            error: `${event.type}: ${error instanceof Error ? error.message : 'handler failed'}`,
            latencyMs: Date.now() - started,
        });
        return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
    }

    recordWebhookHealth('stripe', true, { latencyMs: Date.now() - started });
    return NextResponse.json({ received: true });
}
