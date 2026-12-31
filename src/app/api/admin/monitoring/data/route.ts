import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { loadDashboardData } from '@/lib/monitoring/dashboard';
import { isBootstrapAdminEmail } from '@/lib/auth/admin-email';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

async function requireAdmin() {
  const { userId } = await auth();
  if (!userId) {
    const u = await currentUser();
    const email = u?.emailAddresses[0]?.emailAddress;
    return isBootstrapAdminEmail(email) ? 'bootstrap' : null;
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } });
  if (user?.role === 'admin') return userId;
  if (isBootstrapAdminEmail(user?.email)) return userId;
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const { searchParams } = new URL(req.url);
    const hours = Math.min(Math.max(parseInt(searchParams.get('hours') || '24', 10), 1), 168);
    const data = await loadDashboardData(hours);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message ?? 'load failed' },
      { status: 500 }
    );
  }
}
