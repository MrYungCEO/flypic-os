import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

const PAID_PLANS = ['starter', 'creator', 'pro', 'studio'];

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { defaultPrivate: true, subscriptionStatus: true },
    });

    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    return NextResponse.json({
      defaultPrivate: user.defaultPrivate,
      isPaidUser: PAID_PLANS.includes(user.subscriptionStatus),
    });
  } catch (error) {
    console.error('[Privacy] GET error:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { subscriptionStatus: true },
    });

    if (!user || !PAID_PLANS.includes(user.subscriptionStatus)) {
      return NextResponse.json({ error: 'Private mode is available for paid plans only' }, { status: 403 });
    }

    const { defaultPrivate } = await req.json();

    await prisma.user.update({
      where: { id: userId },
      data: { defaultPrivate: !!defaultPrivate },
    });

    return NextResponse.json({ success: true, defaultPrivate: !!defaultPrivate });
  } catch (error) {
    console.error('[Privacy] PATCH error:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
