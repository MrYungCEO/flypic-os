import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * POST /api/analytics/track
 * Receives batched analytics events from the frontend tracking library.
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth().catch(() => ({ userId: null }));
    const body = await req.json();
    const events = body.events;

    if (!Array.isArray(events) || events.length === 0) {
      return NextResponse.json({ ok: true });
    }

    const userAgent = req.headers.get('user-agent') || undefined;

    const data = events.slice(0, 50).map((e: any) => ({
      userId: userId || e.userId || null,
      sessionId: e.sessionId || null,
      event: String(e.event || 'unknown').slice(0, 100),
      category: String(e.category || 'other').slice(0, 50),
      properties: e.properties || undefined,
      page: e.page ? String(e.page).slice(0, 500) : null,
      userAgent: userAgent?.slice(0, 500),
    }));

    await prisma.analyticsEvent.createMany({ data });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Analytics track error:', error);
    return NextResponse.json({ ok: true }); // Never fail client-side analytics
  }
}
