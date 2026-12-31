'use server';

import { prisma } from '@/lib/db';
import { auth, currentUser } from '@clerk/nextjs/server';
import { withHiggsfieldCatalog } from '@/lib/higgsfield-models';
import { ReferralService } from '@/lib/referral';
import { PLAN_LABELS, tierForPlanId } from '@/lib/plans/features';
import { getDefaultProvider } from '@/lib/payments';
import type { WhopProvider } from '@/lib/payments/providers/whop';

export async function getActiveGenerationModels(type: 'image' | 'video' = 'image') {
    // No auth check needed - this is public model configuration data

    // Fetch only active models of specified type
    const p = prisma as any;
    const delegate = p.aiModel || p.AiModel || p.aIModel;
    if (!delegate) return [];

    const models = await delegate.findMany({
        where: {
            isActive: true,
            type: type,
        },
        orderBy: [
            { isDefault: 'desc' },
            { name: 'asc' },
        ],
        select: {
            modelId: true,
            name: true,
            isDefault: true,
            provider: true,
            type: true,
            // iconUrl: true, // Temporarily disabled - Prisma cache issue
        }
    });

    // Higgsfield catalog models are listed even before they are seeded (and,
    // with the user's Higgsfield key, any models that key can discover).
    const { userId } = await auth().catch(() => ({ userId: null }));
    const merged = await withHiggsfieldCatalog(models as Array<{ modelId: string }>, type, { userId });
    return merged.map((m: any): any => ({
        modelId: m.modelId,
        name: m.name,
        isDefault: !!m.isDefault,
        provider: m.provider,
        type: m.type ?? type,
    }));
}

export async function getUserGenerationHistory(limit: number = 5) {
    const user = await currentUser();
    if (!user) return [];

    return await prisma.generation.findMany({
        where: {
            userId: user.id,
            // status field deos not exist, assuming all saved generations are valid
        },
        orderBy: {
            createdAt: 'desc'
        },
        take: limit,
        select: {
            id: true,
            imageUrl: true,
            prompt: true,
            createdAt: true
        }
    });
}

/** Pure BYOK: there is no credit balance. Kept so old call sites compile. */
export async function getUserCredits() {
    return 0;
}


const PLAN_PRICES_USD: Record<string, number> = {
    starter: 9, pro: 29, creator: 99, studio: 149, // creator/studio archived
};

/**
 * Post-checkout redirect: activate the plan the user just bought.
 *
 * Pure BYOK — a purchase sets the PLAN TIER (feature unlocks); no credits.
 * The payments webhook is the source of truth and usually gets there first;
 * this only makes the unlock instant. The payment is looked up at Whop and
 * must be paid, belong to this user, and name the plan — the client's
 * `planId` is never trusted. Anything unverifiable returns `pending` and the
 * webhook finishes the job.
 */
export async function redeemPurchaseCredits(paymentId: string, planId: string) {
    const user = await currentUser();
    if (!user) return { success: false, error: 'Not authenticated' };
    void planId;

    const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { subscriptionStatus: true },
    });
    const currentTier = tierForPlanId(dbUser?.subscriptionStatus);

    // Already processed (by the webhook or an earlier redirect)?
    if (paymentId) {
        const existing = await prisma.payment.findFirst({
            where: { providerPaymentId: paymentId, status: 'succeeded' },
            select: { userId: true },
        });
        if (existing) {
            if (existing.userId !== user.id) return { success: false, error: 'This payment belongs to another account' };
            return { success: true, credits: 0, newBalance: 0, plan: currentTier ?? 'free', alreadyRedeemed: true };
        }
    }
    if (!paymentId) return { success: false, pending: true, error: 'Waiting for payment confirmation' };

    // Ask Whop — never trust the redirect's query string.
    let verified: Awaited<ReturnType<WhopProvider['verifyPayment']>>;
    try {
        verified = await (getDefaultProvider() as WhopProvider).verifyPayment(paymentId);
    } catch (err) {
        console.error('[Actions] Could not verify payment:', (err as Error)?.message);
        return { success: false, pending: true, error: 'Waiting for payment confirmation' };
    }

    const emails = user.emailAddresses.map((e) => e.emailAddress.toLowerCase());
    const isOwner = verified.userId === user.id || (!!verified.email && emails.includes(verified.email.toLowerCase()));
    const tier = tierForPlanId(verified.planId);
    if (!verified.paid || !isOwner || !tier) {
        return { success: false, pending: true, error: 'Waiting for payment confirmation' };
    }

    try {
        await prisma.$transaction([
            prisma.payment.create({
                data: {
                    userId: user.id,
                    provider: 'whop',
                    providerPaymentId: paymentId,
                    providerMembershipId: verified.membershipId,
                    planId: tier,
                    planName: `${PLAN_LABELS[tier]} Plan`,
                    type: 'subscription',
                    status: 'succeeded',
                    amountCents: (PLAN_PRICES_USD[tier] || 0) * 100,
                    creditsGranted: 0,
                    isFirstPayment: !currentTier,
                    isRecurring: false,
                    rawWebhookData: { source: 'client_redirect', paymentId },
                },
            }),
            prisma.user.update({
                where: { id: user.id },
                data: { subscriptionStatus: tier, defaultPrivate: true },
            }),
        ]);
    } catch (err: any) {
        // Unique providerPaymentId: the webhook recorded it between our check and now.
        if (err?.code === 'P2002') return { success: true, credits: 0, newBalance: 0, plan: tier, alreadyRedeemed: true };
        throw err;
    }

    // Referral commission (same as the webhook; it is skipped there as a duplicate).
    const amountUsd = PLAN_PRICES_USD[tier] || 0;
    if (amountUsd > 0) {
        try {
            await ReferralService.activateReferral(user.id);
            await ReferralService.recordCommission(user.id, amountUsd, 'subscription', {
                planId: tier,
                planName: `${PLAN_LABELS[tier]} Plan`,
                whopPaymentId: paymentId,
            });
        } catch (err) {
            console.error('[Actions] Error recording referral commission:', err);
        }
    }

    return { success: true, credits: 0, newBalance: 0, plan: tier };
}
