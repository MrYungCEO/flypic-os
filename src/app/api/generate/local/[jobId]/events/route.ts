import { NextResponse } from 'next/server';
import { localJobs, type LocalJobSnapshot } from '@/lib/local-models/jobs';
import { currentUserIdOrNull, localDisabledResponse } from '@/lib/local-models/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteParams {
    params: Promise<{ jobId: string }>;
}

const TERMINAL = new Set(['completed', 'failed', 'cancelled']);

/**
 * GET /api/generate/local/:jobId/events — Server-Sent Events stream of job
 * snapshots (`event: job`). Closes after the terminal snapshot.
 */
export async function GET(req: Request, { params }: RouteParams) {
    const disabled = localDisabledResponse();
    if (disabled) return disabled;
    const { jobId } = await params;
    const job = localJobs.get(jobId);
    if (!job || (job.userId && job.userId !== (await currentUserIdOrNull()))) {
        return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            let closed = false;
            const send = (snap: LocalJobSnapshot) => {
                if (closed) return;
                controller.enqueue(encoder.encode(`event: job\ndata: ${JSON.stringify(snap)}\n\n`));
                if (TERMINAL.has(snap.status)) close();
            };
            const heartbeat = setInterval(() => {
                if (!closed) controller.enqueue(encoder.encode(': ping\n\n'));
            }, 15_000);
            const unlisten = localJobs.listen(jobId, send);
            const close = () => {
                if (closed) return;
                closed = true;
                clearInterval(heartbeat);
                unlisten();
                try { controller.close(); } catch { /* already closed */ }
            };
            cleanup = close;
            req.signal.addEventListener('abort', close);
            const initial = localJobs.snapshot(jobId);
            if (initial) send(initial);
        },
        cancel() {
            cleanup();
        },
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    });
}
