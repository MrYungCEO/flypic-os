import { NextResponse } from 'next/server';
import { setupErrorResponse, setupGuard } from '@/lib/local-models/setup-http';
import { setupJob } from '@/lib/local-models/setup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/local/setup/run — "Set everything up" / "Repair": start the installer
 * in the background for `{ features }` (default: the saved or recommended set).
 * A second POST while it runs returns the same job. Follow it on …/setup/events.
 */
export async function POST(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    try {
        const body = await req.json().catch(() => ({})) as { features?: unknown };
        return NextResponse.json({ job: await setupJob.start(body.features) });
    } catch (err) {
        return setupErrorResponse(err);
    }
}

/** DELETE /api/local/setup/run — stop. Partial downloads are kept and resume next time. */
export async function DELETE(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    return NextResponse.json({ job: setupJob.cancel() });
}
