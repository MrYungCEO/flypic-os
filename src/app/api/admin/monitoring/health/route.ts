import { NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { buildHealthReport } from '@/lib/monitoring/health';
import { isBootstrapAdminEmail } from '@/lib/auth/admin-email';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

async function requireAdmin() {
  const { userId } = await auth();
  if (!userId) {
    // Fall through to email check for bootstrap admin users.
    const u = await currentUser();
    const email = u?.emailAddresses[0]?.emailAddress;
    return isBootstrapAdminEmail(email) ? 'bootstrap' : null;
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } });
  if (user?.role === 'admin') return userId;
  if (isBootstrapAdminEmail(user?.email)) return userId;
  return null;
}

export async function GET() {
  try {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const report = await buildHealthReport();
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message ?? 'health check failed' },
      { status: 500 }
    );
  }
}
