import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

const PUBLIC_STATUSES = ['open', 'acknowledged', 'in-progress', 'fixed', 'wontfix'];
const VALID_STATUSES = [...PUBLIC_STATUSES, 'hidden'];
const VALID_SEVERITIES = ['low', 'medium', 'high', 'critical'];

// GET /api/bugs/[id] — bug detail + comments
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;

    const { userId } = await auth();
    const viewerIsAdmin = userId
      ? (await prisma.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role === 'admin'
      : false;

    const bug = await prisma.bugReport.findUnique({
      where: { id },
      include: {
        reporter: { select: { id: true, displayName: true, email: true, avatarUrl: true } },
        comments: {
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, displayName: true, email: true, avatarUrl: true, role: true } },
          },
        },
      },
    });

    if (!bug) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (bug.status === 'hidden' && !viewerIsAdmin) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const safe = {
      id: bug.id,
      title: bug.title,
      description: bug.description,
      severity: bug.severity,
      status: bug.status,
      area: bug.area,
      adminNotes: viewerIsAdmin ? bug.adminNotes : null,
      commentCount: bug.commentCount,
      createdAt: bug.createdAt,
      updatedAt: bug.updatedAt,
      resolvedAt: bug.resolvedAt,
      reporter: {
        id: bug.reporter.id,
        displayName: bug.reporter.displayName || bug.reporter.email.split('@')[0],
        avatarUrl: bug.reporter.avatarUrl,
      },
      comments: bug.comments.map((c) => ({
        id: c.id,
        body: c.body,
        authorRole: c.authorRole,
        createdAt: c.createdAt,
        author: {
          id: c.author.id,
          displayName: c.author.displayName || c.author.email.split('@')[0],
          avatarUrl: c.author.avatarUrl,
          isStaff: c.author.role === 'admin' || c.authorRole === 'staff',
        },
      })),
      viewerIsAdmin,
      viewerId: userId || null,
    };

    return NextResponse.json({ bug: safe });
  } catch (error: any) {
    console.error('[Bug GET] Error:', error);
    return NextResponse.json({ error: 'Failed to load bug' }, { status: 500 });
  }
}

// PATCH /api/bugs/[id] — admin-only: update status/severity/area/adminNotes
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const viewer = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (viewer?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { id } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const data: any = {};

    if (typeof body.status === 'string' && VALID_STATUSES.includes(body.status)) {
      data.status = body.status;
      if (body.status === 'fixed' || body.status === 'wontfix') {
        data.resolvedAt = new Date();
      } else if (body.status === 'open' || body.status === 'acknowledged' || body.status === 'in-progress') {
        data.resolvedAt = null;
      }
    }
    if (typeof body.severity === 'string' && VALID_SEVERITIES.includes(body.severity)) {
      data.severity = body.severity;
    }
    if (typeof body.area === 'string' || body.area === null) {
      data.area = body.area ? String(body.area).slice(0, 40) : null;
    }
    if (typeof body.adminNotes === 'string' || body.adminNotes === null) {
      data.adminNotes = body.adminNotes ? String(body.adminNotes).slice(0, 4000) : null;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const updated = await prisma.bugReport.update({ where: { id }, data, select: { id: true, status: true, severity: true } });
    return NextResponse.json({ bug: updated });
  } catch (error: any) {
    console.error('[Bug PATCH] Error:', error);
    return NextResponse.json({ error: 'Failed to update bug' }, { status: 500 });
  }
}
