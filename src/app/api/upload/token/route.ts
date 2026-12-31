import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth/request-auth'; // Clerk session or FlyPic OAuth bearer (scoped)
import { presignPut, isStorageConfigured } from '@/lib/storage';

const MAX_SIZE_BYTES = 100 * 1024 * 1024; // 100MB
const ALLOWED_PREFIXES = ['motion-transfer/', 'uploads/'];

/**
 * Client-upload handshake: returns a presigned PUT so the browser can send
 * large files straight to the bucket (see `upload` in `@/lib/storage-client`).
 */
export async function POST(request: Request): Promise<NextResponse> {
    const { userId } = await auth();
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isStorageConfigured()) {
        return NextResponse.json({ error: 'Storage not configured' }, { status: 503 });
    }

    const body = (await request.json().catch(() => null)) as
        | { pathname?: string; contentType?: string; size?: number }
        | null;
    const pathname = body?.pathname;
    const contentType = body?.contentType || '';
    const size = Number(body?.size);

    if (!pathname || !ALLOWED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
        return NextResponse.json({ error: 'Invalid upload path' }, { status: 400 });
    }
    if (!contentType.startsWith('image/') && !contentType.startsWith('video/')) {
        return NextResponse.json({ error: 'Only image and video files are allowed' }, { status: 400 });
    }
    if (!Number.isFinite(size) || size <= 0 || size > MAX_SIZE_BYTES) {
        return NextResponse.json({ error: 'File size must be less than 100MB' }, { status: 400 });
    }

    try {
        // Random suffix: S3 PUT overwrites, so a client-chosen key must never
        // be able to land on an existing object.
        const presigned = await presignPut(pathname, {
            contentType,
            contentLength: size,
            addRandomSuffix: true,
        });
        return NextResponse.json(presigned);
    } catch (error) {
        console.error('[Upload Token] Failed to presign:', error);
        return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
    }
}
