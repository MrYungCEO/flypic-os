/**
 * GET /api/autopilot/stream
 *
 * Server-Sent Events stream for the browser side of the remote autopilot
 * channel. A logged-in studio tab subscribes here; MCP-side `enqueue()` calls
 * land as `command` events on the stream, which the browser bridge replays
 * through the local autonomyBus and acks via /api/autopilot/ack.
 */

import { auth } from '@clerk/nextjs/server';
import { remoteChannel } from '@/lib/agent-autonomy/remote-channel';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
    const { userId } = await auth();
    if (!userId) {
        return new Response('Unauthorized', { status: 401 });
    }

    const { iterator, release } = remoteChannel.subscribe(userId);

    const stream = new ReadableStream({
        async start(controller) {
            const encoder = new TextEncoder();
            const write = (data: string) => {
                try { controller.enqueue(encoder.encode(data)); } catch { /* closed */ }
            };

            // SSE preamble + hello so the browser knows it's attached.
            write(`retry: 3000\n\n`);
            write(`event: hello\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);

            // Heartbeat every 20s — keeps proxies from closing the connection
            // and gives the browser a clean place to detect dead sockets.
            const heartbeat = setInterval(() => {
                write(`event: ping\ndata: ${Date.now()}\n\n`);
            }, 20_000);

            let alive = true;
            const finish = () => {
                if (!alive) return;
                alive = false;
                clearInterval(heartbeat);
                release();
                try { controller.close(); } catch { /* already closed */ }
            };

            // Pump commands onto the wire.
            (async () => {
                try {
                    for await (const envelope of iterator) {
                        if (!alive) break;
                        write(`event: command\ndata: ${JSON.stringify(envelope)}\n\n`);
                    }
                } catch (err) {
                    write(`event: error\ndata: ${JSON.stringify({ message: err instanceof Error ? err.message : 'stream error' })}\n\n`);
                } finally {
                    finish();
                }
            })();
        },
        cancel() {
            release();
        },
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    });
}
