import { setupGuard } from '@/lib/local-models/setup-http';
import { setupJob, type SetupJobSnapshot } from '@/lib/local-models/setup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/local/setup/events — Server-Sent Events stream of setup-job
 * snapshots (`event: setup`), same shape as the generation job stream. Closes
 * after the job's final snapshot.
 */
export async function GET(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;

    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            let closed = false;
            const close = () => {
                if (closed) return;
                closed = true;
                clearInterval(heartbeat);
                unlisten();
                try { controller.close(); } catch { /* already closed */ }
            };
            const send = (snap: SetupJobSnapshot) => {
                if (closed) return;
                controller.enqueue(encoder.encode(`event: setup\ndata: ${JSON.stringify(snap)}\n\n`));
                if (snap.status !== 'running') close();
            };
            const heartbeat = setInterval(() => {
                if (!closed) controller.enqueue(encoder.encode(': ping\n\n'));
            }, 15_000);
            const unlisten = setupJob.listen(send);
            cleanup = close;
            req.signal.addEventListener('abort', close);
            send(setupJob.snapshot());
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
