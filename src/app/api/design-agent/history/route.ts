/**
 * Design Agent History API
 * GET /api/design-agent/history - Get paginated chat history
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { getHistory, searchHistory } from '@/lib/design-agent/history-service';

export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth();
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '0');
    const limit = parseInt(searchParams.get('limit') || '20');
    const search = searchParams.get('search') || '';
    const filter = searchParams.get('filter') as 'all' | 'today' | 'week' | 'month' || 'all';

    // If search query provided, use search function
    if (search && search.length > 2) {
      const results = await searchHistory(userId, search, limit);
      
      // Transform to expected format
      const interactions = results.flatMap((r) => [
        {
          id: `${r.id}-user`,
          type: 'user' as const,
          content: r.userMessage,
          timestamp: r.timestamp,
          images: [],
          toolsUsed: [],
        },
        {
          id: `${r.id}-agent`,
          type: 'agent' as const,
          content: r.agentResponse,
          timestamp: r.timestamp,
          images: r.images.map((url, i) => ({
            id: `${r.id}-img-${i}`,
            url,
            prompt: r.userMessage,
          })),
          toolsUsed: [],
        },
      ]);

      return NextResponse.json({
        interactions,
        hasMore: false,
        totalCount: results.length,
      });
    }

    // Standard paginated history
    const result = await getHistory(userId, {
      page,
      limit,
      search,
      dateFilter: filter,
      includeImages: true,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('[API] History error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch history' },
      { status: 500 }
    );
  }
}
