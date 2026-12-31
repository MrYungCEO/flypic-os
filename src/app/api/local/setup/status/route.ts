import { NextResponse } from 'next/server';
import { logsDir } from '@/lib/desktop/logger';
import { setupErrorResponse, setupGuard } from '@/lib/local-models/setup-http';
import { overview } from '@/lib/local-models/setup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/local/setup/status — everything the setup wizard shows: is ComfyUI
 * there (and running), the GPU tier, the checklist of what is present / missing
 * for the chosen features, saved state and the current setup job.
 * `?features=a,b` previews the checklist for another selection.
 */
export async function GET(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    try {
        const raw = new URL(req.url).searchParams.get('features');
        const result = await overview(raw === null ? undefined : raw.split(',').filter(Boolean));
        return NextResponse.json({ ...result, logsDir: logsDir(), desktop: process.env.FLYPIC_DESKTOP === '1' }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (err) {
        return setupErrorResponse(err);
    }
}
