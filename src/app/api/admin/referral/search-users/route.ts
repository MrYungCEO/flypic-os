/**
 * Admin User Search API (for adding affiliates)
 *
 * GET /api/admin/referral/search-users?q=search_term
 * Returns users matching the search who are NOT yet affiliates.
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role !== 'admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const q = new URL(request.url).searchParams.get('q')?.trim();
    if (!q || q.length < 2) {
      return NextResponse.json({ users: [] });
    }

    // Find users matching search who don't already have a referral code
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { email: { contains: q, mode: 'insensitive' } },
          { displayName: { contains: q, mode: 'insensitive' } },
        ],
        referralCode: null, // Exclude users who already have a code
      },
      select: {
        id: true,
        email: true,
        displayName: true,
      },
      take: 10,
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error('[Admin/SearchUsers] Error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
