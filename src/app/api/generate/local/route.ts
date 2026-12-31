import { NextResponse } from 'next/server';
import { getLocalModel } from '@/lib/local-models/registry';
import { localJobs } from '@/lib/local-models/jobs';
import { localDisabledResponse, localErrorResponse, resolveLocalUserId } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/generate/local — queue a generation on the local ComfyUI backend.
 *
 * Body: { modelId: "local/…", request: {…model-specific…}, isPublic?: boolean, clientRequestId?: string }
 * A repeated clientRequestId returns the original job (idempotent resubmits).
 * Returns 202 { jobId, job } immediately; follow progress via
 * GET /api/generate/local/:jobId (poll) or …/:jobId/events (SSE).
 * No credits are reserved or charged.
 */
export async function POST(req: Request) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;

    let body: { modelId?: string; request?: Record<string, unknown>; isPublic?: boolean; clientRequestId?: unknown };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const model = getLocalModel(body.modelId);
    if (!model) {
        return NextResponse.json({ error: `Unknown local model "${body.modelId ?? ''}"` }, { status: 400 });
    }

    const request = model.normalize(body.request ?? {});
    const problems = model.validate(request);
    if (!problems.length && model.preflight) problems.push(...await model.preflight(request));
    if (problems.length) {
        return NextResponse.json({ error: problems[0], problems }, { status: 400 });
    }

    try {
        const userId = await resolveLocalUserId();
        const clientRequestId = typeof body.clientRequestId === 'string' && /^[\w-]{8,64}$/.test(body.clientRequestId)
            ? body.clientRequestId
            : undefined;
        const job = await localJobs.submit({ model, request, userId, isPublic: body.isPublic === true, clientRequestId });
        return NextResponse.json({ jobId: job.id, job }, { status: 202 });
    } catch (err) {
        return localErrorResponse(err, 'Could not queue the local generation');
    }
}
