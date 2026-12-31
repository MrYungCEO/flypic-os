import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { sendBugUpdateEmail, sendAnnouncementEmail } from '@/lib/email';
import { randomUUID } from 'crypto';

type SegmentId =
  | 'all' | 'free' | 'starter' | 'creator' | 'pro' | 'studio'
  | 'active-week' | 'active-month' | 'dormant' | 'new-week'
  | 'low-credits' | 'high-credits' | 'never-generated' | 'power-users';

async function fetchSegmentUsers(segment: SegmentId) {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);
  const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().slice(0, 10);

  const where: any = { id: { not: 'guest' }, email: { not: '' } };
  switch (segment) {
    case 'free': where.subscriptionStatus = 'free'; break;
    case 'starter': where.subscriptionStatus = 'starter'; break;
    case 'creator': where.subscriptionStatus = 'creator'; break;
    case 'pro': where.subscriptionStatus = 'pro'; break;
    case 'studio': where.subscriptionStatus = 'studio'; break;
    case 'active-week': where.lastActiveDate = { gte: sevenDaysAgoStr }; break;
    case 'active-month': where.lastActiveDate = { gte: thirtyDaysAgoStr }; break;
    case 'dormant': where.OR = [{ lastActiveDate: null }, { lastActiveDate: { lt: thirtyDaysAgoStr } }]; break;
    case 'new-week': where.createdAt = { gte: sevenDaysAgo }; break;
    case 'low-credits': where.credits = { lte: 10 }; where.subscriptionStatus = { not: 'free' }; break;
    case 'high-credits': where.credits = { gte: 500 }; break;
    case 'never-generated': where.generations = { none: {} }; break;
    case 'power-users': where.generations = { some: {} }; where.lastActiveDate = { gte: sevenDaysAgoStr }; break;
  }

  return prisma.user.findMany({
    where,
    select: { id: true, email: true, displayName: true },
    orderBy: { createdAt: 'desc' },
    take: 5000,
  });
}

const VALID_STATUSES = ['open', 'acknowledged', 'in-progress', 'fixed', 'wontfix'] as const;
type StatusTone = typeof VALID_STATUSES[number];
const STATUS_LABELS: Record<StatusTone, string> = {
  open: 'Open', acknowledged: 'Acknowledged', 'in-progress': 'In progress', fixed: 'Fixed', wontfix: 'Won\'t fix',
};

// POST /api/admin/broadcasts — send a bug-update or announcement email to a segment.
// Body: { type, segment, subject, heading, body, bugId?, statusTone?, ctaLabel?, ctaUrl?, dryRun? }
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const admin = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (admin?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const type = String(body.type || '');
    const segment: SegmentId = (body.segment || 'all') as SegmentId;
    const subject = String(body.subject || '').trim();
    const heading = String(body.heading || '').trim() || subject;
    const messageBody = String(body.body || '').trim();
    const dryRun = body.dryRun === true;

    if (!['bug-update', 'announcement'].includes(type)) {
      return NextResponse.json({ error: 'Invalid type' }, { status: 400 });
    }
    if (subject.length < 3 || subject.length > 180) {
      return NextResponse.json({ error: 'Subject must be 3–180 characters' }, { status: 400 });
    }
    if (messageBody.length < 15 || messageBody.length > 20000) {
      return NextResponse.json({ error: 'Body must be 15–20000 characters' }, { status: 400 });
    }

    // For bug-update, pull the bug so we render a correct link + status
    let bug: { id: string; title: string; status: string } | null = null;
    let statusTone: StatusTone = 'open';
    if (type === 'bug-update') {
      const bugId = String(body.bugId || '').trim();
      const requestedTone = String(body.statusTone || '').trim();
      if (!bugId) return NextResponse.json({ error: 'bugId required for bug-update' }, { status: 400 });
      bug = await prisma.bugReport.findUnique({
        where: { id: bugId },
        select: { id: true, title: true, status: true },
      });
      if (!bug) return NextResponse.json({ error: 'Bug not found' }, { status: 404 });
      const candidate = requestedTone || bug.status;
      statusTone = (VALID_STATUSES as readonly string[]).includes(candidate) ? (candidate as StatusTone) : 'open';
    }

    const users = await fetchSegmentUsers(segment);
    if (dryRun) {
      return NextResponse.json({ sent: 0, total: users.length, dryRun: true });
    }

    const broadcastId = randomUUID();
    let sent = 0;

    // Fire off enqueue per user. Each template respects idempotencyKey for the
    // provider so accidental reruns with the same broadcastId won't double-send.
    for (const user of users) {
      try {
        if (type === 'bug-update' && bug) {
          await sendBugUpdateEmail({
            broadcastId,
            userId: user.id,
            email: user.email,
            displayName: user.displayName,
            bugTitle: bug.title,
            bugId: bug.id,
            statusLabel: STATUS_LABELS[statusTone],
            statusTone,
            body: messageBody,
            subjectOverride: subject,
          });
        } else if (type === 'announcement') {
          const ctaLabel = body.ctaLabel ? String(body.ctaLabel).slice(0, 40) : undefined;
          const ctaUrl = body.ctaUrl ? String(body.ctaUrl).slice(0, 400) : undefined;
          await sendAnnouncementEmail({
            broadcastId,
            userId: user.id,
            email: user.email,
            displayName: user.displayName,
            subject,
            heading: heading || subject,
            body: messageBody,
            ctaLabel,
            ctaUrl,
          });
        }
        sent++;
      } catch (e) {
        console.error('[Broadcast] Enqueue failed for', user.email, e);
      }
    }

    return NextResponse.json({
      sent,
      total: users.length,
      broadcastId,
      segment,
      type,
    });
  } catch (error: any) {
    console.error('[Broadcast] Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to broadcast' }, { status: 500 });
  }
}
