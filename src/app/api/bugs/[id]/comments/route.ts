import { NextRequest, NextResponse } from 'next/server';
import { auth, currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const clerk = await currentUser();
    if (!clerk) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await ctx.params;
    const bug = await prisma.bugReport.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!bug || bug.status === 'hidden') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const text = String(body.body || '').trim();
    if (text.length < 2 || text.length > 4000) {
      return NextResponse.json({ error: 'Comment must be 2–4000 characters' }, { status: 400 });
    }

    // Rate limit: 10 comments per user per 10 min
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recent = await prisma.bugComment.count({
      where: { authorId: userId, createdAt: { gte: tenMinAgo } },
    });
    if (recent >= 10) {
      return NextResponse.json({ error: 'Slow down — too many comments in a short window.' }, { status: 429 });
    }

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
    }).catch(() => { /* race tolerable */ });

    const authorRow = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    const authorRole = authorRow?.role === 'admin' ? 'staff' : 'user';

    const [comment] = await prisma.$transaction([
      prisma.bugComment.create({
        data: {
          bugId: id,
          authorId: userId,
          authorRole,
          body: text.slice(0, 4000),
        },
        include: {
          author: { select: { id: true, displayName: true, email: true, avatarUrl: true, role: true } },
        },
      }),
      prisma.bugReport.update({
        where: { id },
        data: {
          commentCount: { increment: 1 },
          updatedAt: new Date(),
        },
      }),
    ]);

    return NextResponse.json({
      comment: {
        id: comment.id,
        body: comment.body,
        authorRole: comment.authorRole,
        createdAt: comment.createdAt,
        author: {
          id: comment.author.id,
          displayName: comment.author.displayName || comment.author.email.split('@')[0],
          avatarUrl: comment.author.avatarUrl,
          isStaff: comment.author.role === 'admin' || comment.authorRole === 'staff',
        },
      },
    }, { status: 201 });
  } catch (error: any) {
    console.error('[BugComment POST] Error:', error);
    return NextResponse.json({ error: 'Failed to post comment' }, { status: 500 });
  }
}
