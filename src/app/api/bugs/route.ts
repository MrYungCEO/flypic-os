import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

const PUBLIC_STATUSES = ['open', 'acknowledged', 'in-progress', 'fixed', 'wontfix'];
const VALID_SEVERITIES = ['low', 'medium', 'high', 'critical'];

// GET /api/bugs?status=open&severity=high&q=video&sort=recent&page=1
// Public — anyone can read. Hidden bugs excluded unless viewer is admin.
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || 'all';
    const severity = searchParams.get('severity') || 'all';
    const q = searchParams.get('q')?.trim();
    const sort = searchParams.get('sort') || 'recent';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const pageSize = 20;

    const { userId } = await auth();
    const viewerIsAdmin = userId
      ? (await prisma.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role === 'admin'
      : false;

    const where: any = {};
    if (viewerIsAdmin && status === 'all') {
      // admin sees everything including hidden
    } else if (status === 'all') {
      where.status = { in: PUBLIC_STATUSES };
    } else {
      if (!viewerIsAdmin && status === 'hidden') {
        return NextResponse.json({ bugs: [], total: 0, page, pageSize });
      }
      where.status = status;
    }

    if (severity !== 'all' && VALID_SEVERITIES.includes(severity)) {
      where.severity = severity;
    }

    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    const orderBy: any =
      sort === 'commented'
        ? { commentCount: 'desc' }
        : sort === 'oldest'
          ? { createdAt: 'asc' }
          : { createdAt: 'desc' };

    const [bugs, total] = await Promise.all([
      prisma.bugReport.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          severity: true,
          status: true,
          area: true,
          commentCount: true,
          createdAt: true,
          updatedAt: true,
          resolvedAt: true,
          reporter: { select: { id: true, displayName: true, email: true, avatarUrl: true } },
        },
      }),
      prisma.bugReport.count({ where }),
    ]);

    const safeBugs = bugs.map((b) => ({
      ...b,
      reporter: {
        id: b.reporter.id,
        displayName: b.reporter.displayName || b.reporter.email.split('@')[0],
        avatarUrl: b.reporter.avatarUrl,
      },
    }));

    return NextResponse.json({ bugs: safeBugs, total, page, pageSize });
  } catch (error: any) {
    console.error('[Bugs GET] Error:', error);
    return NextResponse.json({ error: 'Failed to load bugs' }, { status: 500 });
  }
}

// POST /api/bugs — authed users submit a new bug
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const clerk = await currentUser();
    if (!clerk) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Upsert user shell — mirrors the support flow so first-timers can post
    const email = clerk.emailAddresses[0]?.emailAddress || '';
    await prisma.user.upsert({
      where: { id: userId },
      update: {},
      create: {
        id: userId,
        email,
        displayName: [clerk.firstName, clerk.lastName].filter(Boolean).join(' ') || email,
        avatarUrl: clerk.imageUrl || null,
        credits: 50,
        role: 'user',
        subscriptionStatus: 'free',
      },
    }).catch(() => { /* likely a race; fine */ });

    const body = await req.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const severity = String(body.severity || 'medium').trim();
    const area = body.area ? String(body.area).trim().slice(0, 40) : null;

    if (title.length < 5 || title.length > 180) {
      return NextResponse.json({ error: 'Title must be 5–180 characters' }, { status: 400 });
    }
    if (description.length < 15 || description.length > 8000) {
      return NextResponse.json({ error: 'Description must be 15–8000 characters' }, { status: 400 });
    }
    if (!VALID_SEVERITIES.includes(severity)) {
      return NextResponse.json({ error: 'Invalid severity' }, { status: 400 });
    }

    // Rate limit: 3 bug reports per user per hour
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recent = await prisma.bugReport.count({
      where: { reporterId: userId, createdAt: { gte: hourAgo } },
    });
    if (recent >= 3) {
      return NextResponse.json({ error: 'Too many reports in the last hour — try again shortly.' }, { status: 429 });
    }

    const bug = await prisma.bugReport.create({
      data: {
        reporterId: userId,
        title: title.slice(0, 180),
        description: description.slice(0, 8000),
        severity,
        area: area || null,
        status: 'open',
      },
      select: { id: true },
    });

    return NextResponse.json({ id: bug.id }, { status: 201 });
  } catch (error: any) {
    console.error('[Bugs POST] Error:', error);
    return NextResponse.json({ error: 'Failed to submit bug' }, { status: 500 });
  }
}
