/**
 * Design Agent Stats API
 * GET /api/design-agent/stats - Get dashboard stats and recent activity
 */

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { 
  getDashboardStats, 
  getRecentInteractions,
  getGeneratedImages 
} from '@/lib/design-agent/history-service';

export async function GET() {
  try {
    const { userId } = await auth();
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch all data in parallel
    const [stats, recentInteractions, generatedImages] = await Promise.all([
      getDashboardStats(userId),
      getRecentInteractions(userId, 10),
      getGeneratedImages(userId, 20),
    ]);

    return NextResponse.json({
      stats,
      recentInteractions,
      generatedImages,
    });
  } catch (error) {
    console.error('[API] Stats error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch stats' },
      { status: 500 }
    );
  }
}
