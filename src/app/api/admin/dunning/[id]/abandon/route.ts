import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { markAbandoned } from '@/lib/dunning';
import { logAdminAction } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const admin = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } });
  if (admin?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const reason: string = typeof body?.reason === 'string' ? body.reason : 'admin_close';

  const fp = await prisma.failedPayment.findUnique({ where: { id } });
  if (!fp) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await markAbandoned(id, reason);

  const clerkUser = await currentUser();
  await logAdminAction({
    adminId: userId,
    adminEmail: admin?.email || clerkUser?.emailAddresses[0]?.emailAddress || 'unknown',
    action: 'dunning.abandon',
    entityType: 'failed_payment',
    entityId: id,
    metadata: { reason, attempts: fp.attemptCount },
  });

  return NextResponse.json({ success: true });
}
