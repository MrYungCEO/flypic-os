import { NextResponse } from 'next/server';
import { getLocalGpuStatus } from '@/lib/local-models/gpu';
import { currentUserIdOrNull, localDisabledResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/local/gpu-status — live local-GPU status for the studio's GPU pill: load,
 * VRAM (ComfyUI vs other processes), temperature, power, fan, clocks, driver,
 * ComfyUI queue/version, and the Flypic job on the GPU (stage, step, server
 * timestamps; ids only for the caller's own job). Hardware reads are cached ~1 s.
 */
export async function GET() {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;
    const t0 = performance.now();
    const userId = await currentUserIdOrNull().catch(() => null);
    const t1 = performance.now();
    const status = await getLocalGpuStatus(userId);
    const t2 = performance.now();
    return NextResponse.json(status, {
        headers: {
            'Cache-Control': 'no-store',
            'Server-Timing': `auth;dur=${(t1 - t0).toFixed(1)}, gpu;dur=${(t2 - t1).toFixed(1)}`,
        },
    });
}
