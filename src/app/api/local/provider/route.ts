import { NextResponse } from 'next/server';
import { setupErrorResponse, setupGuard } from '@/lib/local-models/setup-http';
import {
    connectLocalProvider,
    disconnectLocalProvider,
    localProviderStatus,
    startLocalProvider,
    stopLocalProvider,
} from '@/lib/local-provider/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Local provider — this machine's ComfyUI as a provider on the user's cloud
 * FlyPic account (protocol: docs/LOCAL_PROVIDER_PROTOCOL.md). Loopback-only,
 * like the setup routes; the token never leaves this machine except to FlyPic.
 *
 *   GET    → status (connected, worker state, current job)
 *   POST   { action: "connect", token, baseUrl? } → save the token + start
 *          { action: "start" }                    → start with the saved token
 *          { action: "stop" }                     → deregister + stop (keeps the token;
 *                                                   the Electron shell calls this on quit)
 *   DELETE → disconnect: deregister + forget the token
 */
export async function GET(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    return NextResponse.json(localProviderStatus());
}

export async function POST(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    try {
        const body = await req.json().catch(() => ({})) as { action?: unknown; token?: unknown; baseUrl?: unknown };
        switch (body.action) {
            case 'connect': return NextResponse.json(await connectLocalProvider({ token: body.token, baseUrl: body.baseUrl }));
            case 'start': return NextResponse.json(await startLocalProvider());
            case 'stop': return NextResponse.json(await stopLocalProvider('shutdown'));
            default: return NextResponse.json({ error: 'action must be connect, start or stop' }, { status: 400 });
        }
    } catch (err) {
        return setupErrorResponse(err);
    }
}

export async function DELETE(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    try {
        return NextResponse.json(await disconnectLocalProvider());
    } catch (err) {
        return setupErrorResponse(err);
    }
}
