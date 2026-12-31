import { NextResponse } from 'next/server';
import { ingestInput, InputError, readRemoteInput } from '@/lib/local-models/inputs';
import { localDisabledResponse, localErrorResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/local/upload — place an input (image / video / audio) in the local
 * ComfyUI input folder.
 *
 *   multipart/form-data  file=<File>
 *   application/json     { url: "data:…" | "https://…blob…" | "/api/local/media/…" }
 *
 * Returns { asset: LocalAssetRef } to reference from a local generation request.
 */
export async function POST(req: Request) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;

    try {
        const contentType = req.headers.get('content-type') || '';
        let asset;
        if (contentType.includes('multipart/form-data')) {
            const form = await req.formData();
            const file = form.get('file');
            if (!(file instanceof File)) return NextResponse.json({ error: 'Missing "file"' }, { status: 400 });
            asset = await ingestInput(Buffer.from(await file.arrayBuffer()), file.name || 'upload', file.type);
        } else {
            const body = await req.json().catch(() => ({}));
            if (typeof body?.url !== 'string') return NextResponse.json({ error: 'Missing "url"' }, { status: 400 });
            const remote = await readRemoteInput(body.url);
            asset = await ingestInput(remote.data, typeof body.name === 'string' ? body.name : remote.name, remote.mime);
        }
        return NextResponse.json({ asset });
    } catch (err) {
        if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: 400 });
        return localErrorResponse(err, 'Upload to the local backend failed');
    }
}
