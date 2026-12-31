import { NextResponse } from 'next/server';
import { appendUploadChunk, InputError } from '@/lib/local-models/inputs';
import { localDisabledResponse, localErrorResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/local/upload/chunk — upload a large input in ≤8 MB raw pieces
 * (Next's proxy truncates request bodies over 10 MB).
 *
 * Headers: x-upload-id, x-chunk-offset, x-upload-total, x-file-name, x-file-type
 * Body:    the chunk bytes
 * Returns { done: false } until the last chunk, then { done: true, asset }.
 */
export async function POST(req: Request) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;

    const h = req.headers;
    try {
        const asset = await appendUploadChunk({
            uploadId: h.get('x-upload-id') || '',
            offset: Number(h.get('x-chunk-offset')),
            total: Number(h.get('x-upload-total')),
            chunk: Buffer.from(await req.arrayBuffer()),
            name: decodeURIComponent(h.get('x-file-name') || 'upload'),
            mime: h.get('x-file-type') || '',
        });
        return NextResponse.json(asset ? { done: true, asset } : { done: false });
    } catch (err) {
        if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: 400 });
        return localErrorResponse(err, 'Upload to the local backend failed');
    }
}
