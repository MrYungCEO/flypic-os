import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import {
  getSessionWithMessages,
  archiveSession,
  deleteSession,
  renameSession,
} from '@/lib/design-agent/session-service';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/design-agent/sessions/[id]
 * Get a session with all its messages
 */
export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: sessionId } = await params;

    const session = await getSessionWithMessages(userId, sessionId);

    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    return NextResponse.json({ session });
  } catch (error: any) {
    console.error('[Session API] GET error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to get session' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/design-agent/sessions/[id]
 * Update session (rename, archive)
 */
export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: sessionId } = await params;
    const body = await req.json();
    const { title, archive } = body;

    if (archive) {
      const success = await archiveSession(userId, sessionId);
      if (!success) {
        return NextResponse.json({ error: 'Session not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, message: 'Session archived' });
    }

    if (title !== undefined) {
      const success = await renameSession(userId, sessionId, title);
      if (!success) {
        return NextResponse.json({ error: 'Session not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, message: 'Session renamed' });
    }

    return NextResponse.json({ error: 'No update specified' }, { status: 400 });
  } catch (error: any) {
    console.error('[Session API] PATCH error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update session' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/design-agent/sessions/[id]
 * Delete a session and all its messages
 */
export async function DELETE(req: Request, { params }: RouteParams) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: sessionId } = await params;

    const success = await deleteSession(userId, sessionId);

    if (!success) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: 'Session deleted' });
  } catch (error: any) {
    console.error('[Session API] DELETE error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete session' },
      { status: 500 }
    );
  }
}
