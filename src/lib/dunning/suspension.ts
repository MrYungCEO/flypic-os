/**
 * Dunning — account suspension.
 *
 * "Suspension" means the user stays signed in and keeps their data, but their
 * subscriptionStatus drops to 'free' and they can no longer access paid tiers.
 * Re-activation is automatic on a successful charge (see service.recordPaymentRecovered).
 */

import { prisma } from '@/lib/db';
import { logPlatformEvent } from '@/lib/audit';

export async function suspendAccount(userId: string, reason: string = 'dunning'): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, subscriptionStatus: true, suspendedAt: true },
  });
  if (!user) return;
  if (user.suspendedAt) return; // already suspended

  const previousStatus = user.subscriptionStatus;

  await prisma.user.update({
    where: { id: userId },
    data: {
      suspendedAt: new Date(),
      suspensionReason: reason,
      dunningState: 'suspended',
      subscriptionStatus: 'free',
    },
  });

  logPlatformEvent({
    action: 'account.suspended',
    entityType: 'user',
    entityId: userId,
    userId,
    userEmail: user.email,
    newValue: { reason, previousStatus },
  }).catch(() => {});
}

export async function unsuspendAccount(userId: string, restoredPlan: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, suspendedAt: true },
  });
  if (!user) return;
  if (!user.suspendedAt) return; // already active

  await prisma.user.update({
    where: { id: userId },
    data: {
      suspendedAt: null,
      suspensionReason: null,
      dunningState: 'recovered',
      subscriptionStatus: restoredPlan,
    },
  });

  logPlatformEvent({
    action: 'account.unsuspended',
    entityType: 'user',
    entityId: userId,
    userId,
    userEmail: user.email,
    newValue: { restoredPlan },
  }).catch(() => {});
}

/** Middleware-friendly check — returns true when a user may access paid features. */
export async function isAccountActive(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { suspendedAt: true },
  });
  return !user?.suspendedAt;
}
