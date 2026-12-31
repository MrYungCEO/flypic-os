/**
 * Local model entitlement for FlyPic Desktop and /api/providers/local/*
 * worker endpoints.
 *
 * Local GPU execution (`localModels`) is included on the Free plan (as well as
 * Starter and Pro) so local-first desktop users and BYOK accounts can run
 * local models on their own GPU with zero paywall. Offline guest mode (no user
 * record or no database configured) also resolves cleanly to Free and is
 * entitled.
 *
 * Plan resolution uses the shared helper (User.subscriptionStatus + role via
 * getUserPlan; admins count as Pro). DB-injectable for tests.
 */

import { getUserPlan, hasFeature, PLAN_LABELS, type PlanTier } from '@/lib/plans/features';

export const LOCAL_FEATURE = 'localModels' as const;
export const LOCAL_PRO_REQUIRED_CODE = 'local_pro_required';
export const LOCAL_PRO_REQUIRED_MESSAGE = 'Local models require FlyPic Pro. Upgrade to Pro to run FlyPic Desktop on your own GPU.';

export interface LocalEntitlement {
    entitled: boolean;
    plan: PlanTier;
}

export interface EntitlementPrismaLike {
    user?: {
        findUnique: (args: {
            where: { id: string };
            select: { subscriptionStatus: true; role: true };
        }) => PromiseLike<{ subscriptionStatus?: string | null; role?: string | null } | null>;
    };
}

export async function localEntitlement(
    userId: string | null | undefined,
    prisma: EntitlementPrismaLike | null | undefined,
): Promise<LocalEntitlement> {
    if (!userId || !prisma?.user?.findUnique) {
        return { entitled: hasFeature('free', LOCAL_FEATURE), plan: 'free' };
    }
    let user: { subscriptionStatus?: string | null; role?: string | null } | null = null;
    try {
        user = await prisma.user.findUnique({ where: { id: userId }, select: { subscriptionStatus: true, role: true } });
    } catch {
        // Offline / local-first desktop without a cloud DB falls back to Free.
        user = null;
    }
    const plan = getUserPlan(user);
    return { entitled: hasFeature(plan, LOCAL_FEATURE), plan };
}

/** 402 body — kept for backwards compatibility if a deployment customises PLAN_FEATURES. */
export function localProRequiredBody(plan: PlanTier) {
    return {
        error: LOCAL_PRO_REQUIRED_MESSAGE,
        code: LOCAL_PRO_REQUIRED_CODE,
        feature: LOCAL_FEATURE,
        plan,
        upgradeTo: 'pro' as PlanTier,
        upgradeLabel: `Upgrade to ${PLAN_LABELS.pro}`,
        upgradeUrl: '/app?mode=billing',
    };
}

export function localProRequired(plan: PlanTier): { status: 402; body: ReturnType<typeof localProRequiredBody> } {
    return { status: 402, body: localProRequiredBody(plan) };
}
