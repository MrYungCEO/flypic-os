import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

type RouteParams = { params: Promise<{ id: string }> };

/**
 * Serves one generation's image. Legacy rows store the image inline as a base64
 * `data:` URL (up to a few MB each); the history API links here instead of shipping
 * those blobs in every gallery page, so each one is downloaded once and then cached.
 */
export async function GET(_req: Request, { params }: RouteParams) {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const generation = await prisma.generation.findFirst({
        where: { id, userId },
        select: { imageUrl: true },
    });
    const url = generation?.imageUrl;
    if (!url) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if (!url.startsWith('data:')) return NextResponse.redirect(url);

    const match = /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(url);
    if (!match) return NextResponse.json({ error: 'Unreadable image data' }, { status: 422 });
    const [, mime, isBase64, payload] = match;
    const body = isBase64 ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload));

    return new NextResponse(body, {
        headers: {
            'Content-Type': mime,
            'Content-Length': String(body.length),
            // A generation's image never changes; private because it's per-user.
            'Cache-Control': 'private, max-age=31536000, immutable',
        },
    });
}
