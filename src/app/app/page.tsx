import { currentUser } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isUserAdmin } from '@/app/admin/actions';
import { loadVisualWorkflow } from '@/app/admin/visualWorkflowActions';
import { getUserCredits } from './actions';
import { StudioClient } from './StudioClient';
import { prisma } from '@/lib/db';
import { ReferralService } from '@/lib/referral';

export default async function StudioPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
    const user = await currentUser();

    if (!user) {
        redirect('/');
    }

    // Check waitlist (wrapped in try/catch — fails gracefully if schema not yet migrated)
    try {
        const waitlistConfig = await prisma.config.findUnique({ where: { key: 'WAITLIST_ENABLED' } });
        const waitlistEnabled = waitlistConfig?.value === 'true';

        if (waitlistEnabled) {
            const dbUserWL = await prisma.user.findUnique({
                where: { id: user.id },
                select: { isApproved: true, role: true } as any,
            }) as any;

            if (!dbUserWL) {
                // New user — check if email already exists
                const email = user.emailAddresses[0]?.emailAddress || '';
                const existingByEmail = email
                    ? await prisma.user.findUnique({ where: { email }, select: { id: true, isApproved: true, role: true } as any }) as any
                    : null;

                if (existingByEmail) {
                    if (!existingByEmail.isApproved && existingByEmail.role !== 'admin') {
                        redirect('/waitlist');
                    }
                } else {
                    try {
                        await prisma.user.create({
                            data: {
                                id: user.id,
                                email,
                                credits: 0,
                                isApproved: false,
                                waitlistedAt: new Date(),
                                displayName: user.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : null,
                                avatarUrl: user.imageUrl || null,
                            } as any,
                        });
                    } catch {
                        // Email conflict or race condition — skip
                    }
                    redirect('/waitlist');
                }
            } else if (!dbUserWL.isApproved && dbUserWL.role !== 'admin') {
                redirect('/waitlist');
            }
        }
    } catch (waitlistError) {
        // Waitlist check failed (schema not migrated yet) — allow access
        console.error('[Waitlist] Check failed, allowing access:', waitlistError);
    }

    const resolvedSearchParams = await searchParams;
    const workflowId = typeof resolvedSearchParams.workflow === 'string' ? resolvedSearchParams.workflow : undefined;

    // ── Server-side referral attribution ──
    // Attribute BEFORE rendering so the modal has data on first paint and we
    // don't depend on client-side timing. Code comes from the ?ref= URL param
    // (survives OAuth when Clerk's forceRedirectUrl carries it) or the `ref`
    // cookie (set by middleware at /r/CODE).
    let pendingReferralCredits = 0;
    try {
        const urlRef = typeof resolvedSearchParams.ref === 'string' ? resolvedSearchParams.ref : undefined;
        const cookieStore = await cookies();
        const cookieRef = cookieStore.get('ref')?.value;
        const code = urlRef || cookieRef;

        if (code) {
            // Ensure the user row exists before attribution (webhook may be
            // racing with us). Upsert is race-safe against P2002 conflicts.
            const email = user.emailAddresses[0]?.emailAddress || '';
            const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ') || null;
            const avatarUrl = user.imageUrl || null;

            if (email) {
                try {
                    await prisma.user.upsert({
                        where: { id: user.id },
                        update: { email, displayName, avatarUrl },
                        create: {
                            id: user.id,
                            email,
                            displayName,
                            avatarUrl,
                            credits: 50,
                            role: 'free',
                            subscriptionStatus: 'free',
                        },
                    });
                } catch {
                    // Email UNIQUE conflict — a row exists with same email but different id.
                    // Re-map the old row to the new Clerk id.
                    const byEmail = await prisma.user.findUnique({ where: { email } });
                    if (byEmail && byEmail.id !== user.id) {
                        await prisma.user.update({
                            where: { email },
                            data: { id: user.id, displayName, avatarUrl },
                        });
                    }
                }
            }

            const result = await ReferralService.attributeSignup(user.id, code);
            if (result.success && result.referral) {
                pendingReferralCredits = result.referral.referredRewardCredits || 0;
                console.log(`[Referral] Server-side attribution success: ${user.id} -> ${code}, credits: ${pendingReferralCredits}`);
            } else {
                console.log(`[Referral] Server-side attribution skipped: ${result.error}`);
            }
        }
    } catch (err) {
        console.error('[Referral] Server-side attribution error:', err);
    }

    const [credits, isAdmin, initialWorkflow] = await Promise.all([
        getUserCredits(),
        isUserAdmin().catch(() => false),
        workflowId ? loadVisualWorkflow(workflowId).catch(() => null) : Promise.resolve(null)
    ]);

    return (
        <StudioClient
            initialCredits={credits}
            initialIsAdmin={isAdmin}
            initialWorkflow={initialWorkflow}
            initialReferralCredits={pendingReferralCredits}
        />
    );
}
