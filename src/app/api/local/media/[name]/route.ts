import { createReadStream, promises as fs } from 'node:fs';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { isValidMediaName, localMediaPath } from '@/lib/local-models/storage';
import { localDisabledResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteParams {
    params: Promise<{ name: string }>;
}

const MIME: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/**
 * GET /api/local/media/:name — serve a local generation stored on disk
 * (FLYPIC_LOCAL_STORAGE=disk). Supports Range so <video> can seek.
 */
export async function GET(req: Request, { params }: RouteParams) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;
    const { name } = await params;
    if (!isValidMediaName(name)) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const filePath = localMediaPath(name);
    let size: number;
    try {
        size = (await fs.stat(filePath)).size;
    } catch {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    const headers: Record<string, string> = {
        'Content-Type': MIME[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=31536000, immutable',
    };

    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
    if (range) {
        const start = range[1] ? parseInt(range[1], 10) : Math.max(0, size - parseInt(range[2] || '0', 10));
        const end = range[1] && range[2] ? Math.min(parseInt(range[2], 10), size - 1) : size - 1;
        if (start >= size || start > end) {
            return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
        }
        const body = Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream;
        return new Response(body, {
            status: 206,
            headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
        });
    }
    const body = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
    return new Response(body, { headers: { ...headers, 'Content-Length': String(size) } });
}
