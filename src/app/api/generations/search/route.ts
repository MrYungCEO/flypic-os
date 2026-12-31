/**
 * Keyword search over the current user's generation history.
 *
 * GET /api/generations/search?q=trump&limit=12&mediaType=image
 *   → { results: [{ id, prompt, imageUrl, type, createdAt }], count }
 *
 * Used by the side-panel agent's Autopilot mode to resolve natural-language
 * history queries like "show me my past trump images".
 *
 * Matching strategy:
 *   - Tokenize the query (split on whitespace, drop stop-words)
 *   - Return generations whose prompt contains any token (case-insensitive)
 *   - Boost rows matching all tokens, then by recency
 */

import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from '@/lib/db';
import { errorResponse } from '@/lib/errors';

const STOP_WORDS = new Set([
    'a', 'an', 'the', 'of', 'and', 'or', 'but', 'to', 'in', 'on', 'for',
    'with', 'show', 'me', 'my', 'past', 'recent', 'old', 'find', 'search',
    'images', 'image', 'photos', 'photo', 'pics', 'pic', 'please',
]);

function tokenize(q: string): string[] {
    return q
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
        .slice(0, 6);
}

export async function GET(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const { searchParams } = new URL(req.url);
        const q = (searchParams.get('q') || '').slice(0, 200);
        const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '12', 10), 1), 40);
        const mediaType = searchParams.get('mediaType'); // 'image' | 'video' | null

        const tokens = tokenize(q);
        if (tokens.length === 0) {
            return NextResponse.json({ results: [], count: 0, tokens: [] });
        }

        const where: Record<string, unknown> = {
            userId,
            OR: tokens.map((t) => ({ prompt: { contains: t, mode: 'insensitive' as const } })),
        };
        if (mediaType === 'image' || mediaType === 'video') {
            where.type = mediaType;
        }

        const rows = await prisma.generation.findMany({
            where: where as any,
            orderBy: { createdAt: 'desc' },
            take: limit * 2, // oversample so we can re-rank
            select: {
                id: true,
                prompt: true,
                imageUrl: true,
                type: true,
                createdAt: true,
            },
        });

        // Score: +2 per token that appears; ties broken by recency (implicit via orderBy).
        const scored = rows.map((r) => {
            const p = (r.prompt || '').toLowerCase();
            let score = 0;
            for (const t of tokens) if (p.includes(t)) score += 2;
            return { ...r, score };
        });

        const results = scored
            .sort((a, b) => b.score - a.score) // prior orderBy kept recency for equal scores
            .slice(0, limit)
            .map((r) => ({
                id: r.id,
                prompt: r.prompt,
                imageUrl: r.imageUrl,
                type: r.type,
                createdAt: r.createdAt.toISOString(),
            }));

        return NextResponse.json({ results, count: results.length, tokens });
    } catch (error: unknown) {
        return errorResponse(error, { context: 'generations:search' });
    }
}
