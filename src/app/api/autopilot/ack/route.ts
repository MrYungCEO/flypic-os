/**
 * POST /api/autopilot/ack
 *
 * The browser bridge posts here after running a command through the local
 * autonomyBus. Body shape:
 *   { commandId: string, ok: boolean, source?: string, message?: string, payload?: unknown }
 * or, for narration captions buffered for the MCP caller:
 *   { kind: 'narration', message: string, tone?: 'info'|'success'|'error', commandId?: string }
 */

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { remoteChannel } from '@/lib/agent-autonomy/remote-channel';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
    const { userId } = await auth();
    if (!userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
    }

    if ((body as { kind?: unknown }).kind === 'narration') {
        const message = typeof (body as { message?: unknown }).message === 'string'
            ? (body as { message: string }).message
            : '';
        if (!message) return NextResponse.json({ error: 'message required' }, { status: 400 });
        const tone = (body as { tone?: 'info' | 'success' | 'error' }).tone;
        const commandId = typeof (body as { commandId?: unknown }).commandId === 'string'
            ? (body as { commandId: string }).commandId
            : undefined;
        await remoteChannel.postNarration(userId, { message, tone, commandId });
        return NextResponse.json({ ok: true });
    }

    const commandId = typeof (body as { commandId?: unknown }).commandId === 'string'
        ? (body as { commandId: string }).commandId
        : '';
    if (!commandId) {
        return NextResponse.json({ error: 'commandId required' }, { status: 400 });
    }
    const ok = !!(body as { ok?: unknown }).ok;
    const source = typeof (body as { source?: unknown }).source === 'string' ? (body as { source: string }).source : undefined;
    const message = typeof (body as { message?: unknown }).message === 'string' ? (body as { message: string }).message : undefined;
    const payload = (body as { payload?: unknown }).payload;

    const accepted = await remoteChannel.postAck(userId, { commandId, ok, source, message, payload });
    return NextResponse.json({ ok: true, accepted });
}
