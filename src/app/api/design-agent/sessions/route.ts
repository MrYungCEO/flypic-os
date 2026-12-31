import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import {
  createSession,
  getUserSessions,
  getOrCreateActiveSession,
  migrateInteractionsToSessions,
} from '@/lib/design-agent/session-service';

/**
 * GET /api/design-agent/sessions
 * List user's chat sessions
 */
export async function GET(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(req.url);
    const limit = parseInt(url.searchParams.get('limit') || '20');
    const includeArchived = url.searchParams.get('archived') === 'true';
    const getActive = url.searchParams.get('active') === 'true';

    // If requesting active session, get or create one
    if (getActive) {
      const session = await getOrCreateActiveSession(userId);
      return NextResponse.json({ session });
    }

    // Otherwise list sessions
    const sessions = await getUserSessions(userId, { limit, includeArchived });

    return NextResponse.json({ sessions });
  } catch (error: any) {
    console.error('[Sessions API] GET error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to get sessions' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/design-agent/sessions
 * Create a new chat session
 */
export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { title, migrate } = body;

    // Handle migration request
    if (migrate) {
      const migratedCount = await migrateInteractionsToSessions(userId);
      return NextResponse.json({
        message: `Migrated ${migratedCount} interactions to sessions`,
        migratedCount,
      });
    }

    // Create new session
    const session = await createSession(userId, title);

    return NextResponse.json({ session });
  } catch (error: any) {
    console.error('[Sessions API] POST error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create session' },
      { status: 500 }
    );
  }
}
