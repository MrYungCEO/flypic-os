import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { evaluateAlerts } from '@/lib/monitoring/alerts';
import { isBootstrapAdminEmail } from '@/lib/auth/admin-email';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const { userId } = await auth();
  if (!userId) {
    const u = await currentUser();
    const email = u?.emailAddresses[0]?.emailAddress;
    return isBootstrapAdminEmail(email) ? { id: 'bootstrap', email } : null;
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } });
  if (user?.role === 'admin' || isBootstrapAdminEmail(user?.email)) {
    return { id: userId, email: user?.email ?? null };
  }
  return null;
}

/** POST /api/admin/monitoring/alerts — actions: evaluate | acknowledge | resolve */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    alertId?: string;
  };

  if (body.action === 'evaluate') {
    const result = await evaluateAlerts();
    return NextResponse.json({ ok: true, ...result });
  }

  if (!body.alertId) {
    return NextResponse.json({ error: 'alertId required' }, { status: 400 });
  }

  if (body.action === 'acknowledge') {
    const updated = await prisma.monitorAlert.update({
      where: { id: body.alertId },
      data: { status: 'acknowledged', acknowledgedBy: admin.email ?? null },
    });
    return NextResponse.json({ ok: true, alert: updated });
  }

  if (body.action === 'resolve') {
    const updated = await prisma.monitorAlert.update({
      where: { id: body.alertId },
      data: { status: 'resolved', resolvedAt: new Date() },
    });
    return NextResponse.json({ ok: true, alert: updated });
  }

  return NextResponse.json({ error: 'unknown action' }, { status: 400 });
}
