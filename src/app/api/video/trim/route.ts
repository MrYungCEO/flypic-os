import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { parseTrimRequest } from '@/lib/video-trim';
import { trimVideo } from '@/lib/video-trim-service';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * POST /api/video/trim
 * Body: { sourceUrl | libraryId, startSec, endSec, precise? }
 *
 * Cuts the video with server-side ffmpeg (free — no AI provider, no credits),
 * stores the MP4 in the user's storage and adds it to their library.
 * 200 → { item: { id, url, durationSec, startSec, endSec, mode, ... } }
 */
export async function POST(request: Request): Promise<NextResponse> {
    const { userId } = await auth();
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = parseTrimRequest(body);
    if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error, code: 'invalid_request' }, { status: 400 });
    }

    const result = await trimVideo(userId, parsed.value);
    if (!result.ok) {
        return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    }
    return NextResponse.json({ item: result.item });
}
