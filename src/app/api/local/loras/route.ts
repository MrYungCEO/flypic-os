import { NextResponse } from 'next/server';
import { localImageLoraStatus } from '@/lib/local-models/image/loras';
import { localDisabledResponse, localErrorResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/local/loras — per local image model, every allowlisted style LoRA
 * and whether this ComfyUI can load it (missing and half-downloaded files are
 * reported with a plain-language `problem`). `?fresh=1` bypasses the 30s cache.
 */
export async function GET(req: Request) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;
    try {
        const fresh = new URL(req.url).searchParams.get('fresh') === '1';
        const loras = await localImageLoraStatus({ fresh });
        return NextResponse.json({ loras }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (err) {
        return localErrorResponse(err, 'Could not read the LoRA list from ComfyUI');
    }
}
