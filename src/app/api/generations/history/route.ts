import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from '@/lib/db';

export async function GET(req: Request) {
    try {
        const { userId } = await auth();

        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(req.url);
        const limit = parseInt(searchParams.get('limit') || '20');
        const cursor = searchParams.get('cursor'); // ID of last item for cursor pagination
        const offset = parseInt(searchParams.get('offset') || '0');
        const mediaType = searchParams.get('mediaType'); // 'image', 'video', or null for all

        // Build where clause
        const where: any = { userId };
        if (mediaType && mediaType !== 'all') {
            where.type = mediaType;
        }

        // Use cursor-based pagination if cursor provided, otherwise use offset
        const generations = await prisma.generation.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit + 1, // Fetch one extra to check if there are more
            skip: cursor ? 1 : offset, // Skip cursor item if using cursor pagination
            ...(cursor && {
                cursor: { id: cursor },
            }),
            select: {
                id: true,
                prompt: true,
                createdAt: true,
                type: true,
                width: true,
                height: true,
                aspectRatio: true,
                model: true,
                quality: true,
                duration: true, // generation time in ms
                creditsUsed: true,
                keySource: true,
            },
        });

        // Check if there are more items
        const hasMore = generations.length > limit;
        const items = hasMore ? generations.slice(0, -1) : generations;
        const nextCursor = hasMore ? items[items.length - 1]?.id : null;

        // Friendly model names for the feed + focus-view inspector. One small
        // lookup per page; ids the catalog doesn't know fall back to a
        // client-side formatter (src/lib/generation-meta.ts).
        const modelIds = [...new Set(items.map((g) => g.model).filter((m): m is string => !!m))];
        const catalog = modelIds.length
            ? await prisma.aiModel
                .findMany({ where: { modelId: { in: modelIds } }, select: { modelId: true, name: true, provider: true } })
                .catch(() => [] as Array<{ modelId: string; name: string; provider: string }>)
            : [];
        const byId = new Map(catalog.map((m) => [m.modelId, m]));

        // Legacy rows keep the image inline as a multi-MB base64 data: URL. Pulling those
        // into every page saturated the DB link, so fetch URLs without them and point
        // inline images at the per-image route (downloaded once, then browser-cached).
        const ids = items.map((g) => g.id);
        const urlRows = ids.length
            ? await prisma.$queryRaw<{ id: string; url: string | null; inline: boolean }[]>`
                SELECT id,
                       CASE WHEN left("imageUrl", 5) = 'data:' THEN NULL ELSE "imageUrl" END AS url,
                       COALESCE(left("imageUrl", 5) = 'data:', false) AS inline
                FROM "Generation" WHERE id = ANY(${ids})`
            : [];
        const urlById = new Map(urlRows.map((r) => [r.id, r.inline ? `/api/generations/${r.id}/image` : r.url]));

        const enriched = items.map((g) => {
            const m = g.model ? byId.get(g.model) : undefined;
            return { ...g, imageUrl: urlById.get(g.id) ?? null, modelName: m?.name ?? null, modelProvider: m?.provider ?? null };
        });

        return NextResponse.json({
            generations: enriched,
            hasMore,
            nextCursor,
        });
    } catch (error: any) {
        console.error('Failed to fetch generations:', error);
        return NextResponse.json(
            { error: 'Failed to fetch generations' },
            { status: 500 }
        );
    }
}
