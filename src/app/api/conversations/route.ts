import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * GET /api/conversations - Get conversation history
 * 
 * Query params:
 * - limit: number of messages to return (default 20, max 50)
 * - cursor: pagination cursor (message id)
 */
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 50);
    const cursor = searchParams.get('cursor');

    const messages = await prisma.conversationMessage.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit + 1, // +1 to check if there's more
      ...(cursor && {
        cursor: { id: cursor },
        skip: 1, // Skip the cursor itself
      }),
      select: {
        id: true,
        role: true,
        content: true,
        imageUrl: true,
        metadata: true,
        createdAt: true,
      },
    });

    const hasMore = messages.length > limit;
    const items = hasMore ? messages.slice(0, limit) : messages;
    const nextCursor = hasMore ? items[items.length - 1]?.id : null;

    // Reverse to get chronological order (oldest first)
    const chronologicalMessages = items.reverse();

    return NextResponse.json({
      messages: chronologicalMessages,
      hasMore,
      nextCursor,
    });
  } catch (error) {
    console.error('Get conversations error:', error);
    return NextResponse.json({ error: 'Failed to get conversations' }, { status: 500 });
  }
}

/**
 * POST /api/conversations - Save a message to conversation history
 * 
 * Body:
 * - role: 'user' | 'assistant'
 * - content: string
 * - imageUrl?: string (for generated images)
 * - metadata?: object (tools used, model info, etc)
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, content, imageUrl, metadata } = await req.json();

    if (!role || !content) {
      return NextResponse.json({ error: 'Role and content are required' }, { status: 400 });
    }

    if (!['user', 'assistant'].includes(role)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
    }

    // Trim conversation history to last 25 messages to avoid bloat
    const messageCount = await prisma.conversationMessage.count({
      where: { userId },
    });

    if (messageCount >= 25) {
      // Delete oldest messages beyond limit
      const oldMessages = await prisma.conversationMessage.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        take: messageCount - 24, // Keep 24, make room for new one
        select: { id: true },
      });

      if (oldMessages.length > 0) {
        await prisma.conversationMessage.deleteMany({
          where: { id: { in: oldMessages.map(m => m.id) } },
        });
      }
    }

    const message = await prisma.conversationMessage.create({
      data: {
        userId,
        role,
        content,
        imageUrl,
        metadata,
      },
    });

    return NextResponse.json({ message });
  } catch (error) {
    console.error('Save conversation error:', error);
    return NextResponse.json({ error: 'Failed to save message' }, { status: 500 });
  }
}

/**
 * DELETE /api/conversations - Clear conversation history
 */
export async function DELETE(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await prisma.conversationMessage.deleteMany({
      where: { userId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Clear conversations error:', error);
    return NextResponse.json({ error: 'Failed to clear conversations' }, { status: 500 });
  }
}
