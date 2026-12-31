/**
 * Update-payment-method landing page.
 *
 * Entry point linked from dunning emails. Shows why we're asking, what's
 * safe, and a single CTA that redirects server-side to the provider portal.
 */

import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function UpdatePaymentPage() {
  const { userId } = await auth();
  if (!userId) redirect('/sign-in?redirect_url=/account/billing/update-payment');

  const [user, openFailure] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        displayName: true,
        subscriptionStatus: true,
        suspendedAt: true,
        paymentProvider: true,
      },
    }),
    prisma.failedPayment.findFirst({
      where: { userId, status: { in: ['pending', 'retrying', 'suspended'] } },
      orderBy: { createdAt: 'desc' },
      select: {
        planName: true,
        amountCents: true,
        attemptCount: true,
        maxAttempts: true,
        nextRetryAt: true,
        failureMessage: true,
        status: true,
      },
    }),
  ]);

  if (!user) redirect('/sign-in');

  const plan = openFailure?.planName || (user.subscriptionStatus !== 'free' ? user.subscriptionStatus : null);
  const amountUsd = openFailure ? openFailure.amountCents / 100 : null;
  const isSuspended = !!user.suspendedAt;

  return (
    <div className="min-h-screen bg-[#0B0B12] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <span className="text-3xl font-extrabold text-violet-400 tracking-tight">flypic</span>
          <p className="mt-2 text-sm text-neutral-400">Update payment method</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
          {isSuspended ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
              <p className="text-sm font-semibold text-amber-300">Your account is paused</p>
              <p className="text-xs text-neutral-300 mt-1">
                Your work and data are safe. Update your card and access turns back on automatically on the next successful charge.
              </p>
            </div>
          ) : openFailure ? (
            <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.05] p-4">
              <p className="text-sm font-semibold text-rose-300">Payment didn't go through</p>
              <p className="text-xs text-neutral-300 mt-1">
                We couldn't charge your card for{' '}
                <strong className="text-white">{plan || 'your plan'}</strong>
                {amountUsd !== null && <> (${amountUsd.toFixed(2)})</>}.
                {openFailure.failureMessage && (
                  <span className="block text-neutral-400 mt-1">Reason from your bank: {openFailure.failureMessage}</span>
                )}
              </p>
              <p className="text-xs text-neutral-400 mt-2">
                Attempt {openFailure.attemptCount} of {openFailure.maxAttempts}.
                {openFailure.nextRetryAt && (
                  <> Next automatic retry: {new Date(openFailure.nextRetryAt).toLocaleString()}.</>
                )}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <p className="text-sm font-semibold text-white">No active payment issues</p>
              <p className="text-xs text-neutral-400 mt-1">
                You can still update your payment method below — useful if your card is expiring soon.
              </p>
            </div>
          )}

          <div className="space-y-2 text-xs text-neutral-400">
            <p className="text-neutral-300 font-medium">What happens next</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>We'll send you to {user.paymentProvider === 'stripe' ? 'Stripe' : 'Whop'} to update your card securely.</li>
              <li>Once the new card is saved, we'll retry the failed charge immediately.</li>
              <li>If the retry succeeds, paid access resumes on the spot.</li>
            </ul>
          </div>

          <a
            href="/api/billing/update-payment-method"
            className="block w-full rounded-xl bg-violet-500 hover:bg-violet-400 px-4 py-3 text-center text-sm font-semibold text-white transition-colors"
          >
            Continue to {user.paymentProvider === 'stripe' ? 'Stripe' : 'Whop'}
          </a>

          <Link href="/app" className="block text-center text-xs text-neutral-500 hover:text-neutral-300">
            Back to studio
          </Link>
        </div>

        <p className="text-center text-xs text-neutral-500">
          Questions? <a href="mailto:support@flypic.ai" className="underline hover:text-neutral-300">support@flypic.ai</a>
        </p>
      </div>
    </div>
  );
}
