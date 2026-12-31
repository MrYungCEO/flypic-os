import { NextResponse } from 'next/server';
import { getLocalBackendStatus } from '@/lib/local-models/registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/local/status — is the local ComfyUI backend reachable, which local
 * models are runnable (missing nodes/weights listed), GPU + queue depth.
 * `?fresh=1` bypasses the 20s cache.
 */
export async function GET(req: Request) {
    const fresh = new URL(req.url).searchParams.get('fresh') === '1';
    const status = await getLocalBackendStatus({ fresh });
    return NextResponse.json(status, { headers: { 'Cache-Control': 'no-store' } });
}
