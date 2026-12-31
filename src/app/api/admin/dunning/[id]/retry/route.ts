import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { triggerManualRetry } from '@/lib/dunning';
import { logAdminAction } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const admin = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } });
  if (admin?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const fp = await prisma.failedPayment.findUnique({ where: { id } });
  if (!fp) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await triggerManualRetry(id);

  const clerkUser = await currentUser();
  await logAdminAction({
    adminId: userId,
    adminEmail: admin?.email || clerkUser?.emailAddresses[0]?.emailAddress || 'unknown',
    action: 'dunning.manual_retry',
    entityType: 'failed_payment',
    entityId: id,
    metadata: { attemptsBefore: fp.attemptCount },
  });

  return NextResponse.json({ success: true });
}
