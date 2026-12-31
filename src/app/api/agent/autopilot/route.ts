/**
 * Agent Autopilot Planner (Clerk-authed)
 *
 * POST /api/agent/autopilot — sits in front of the shared planner so the
 * in-browser AgentChat can call it via the user's cookie session. The MCP
 * tools call `runAutopilotPlanner` directly instead of going through HTTP.
 */

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { errorResponse } from '@/lib/errors';
import { runAutopilotPlanner, PlannerError, type KnownAlias } from '@/lib/agent-autonomy/planner';

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await req.json().catch(() => null);
        if (!body || typeof body.message !== 'string') {
            return NextResponse.json({ error: 'Message required' }, { status: 400 });
        }

        const knownAliases: KnownAlias[] = Array.isArray(body.knownAliases)
            ? (body.knownAliases as unknown[])
                .filter((a): a is KnownAlias =>
                    !!a && typeof a === 'object'
                    && typeof (a as { alias?: unknown }).alias === 'string'
                    && typeof (a as { id?: unknown }).id === 'string'
                    && typeof (a as { imageUrl?: unknown }).imageUrl === 'string',
                )
            : [];
        const attachedImages: string[] = Array.isArray(body.attachedImages)
            ? body.attachedImages.filter((x: unknown): x is string => typeof x === 'string')
            : [];

        const result = await runAutopilotPlanner({
            userId,
            message: body.message,
            currentMode: typeof body.currentMode === 'string' ? body.currentMode : undefined,
            currentPrompt: typeof body.currentPrompt === 'string' ? body.currentPrompt : null,
            recentMessages: Array.isArray(body.recentMessages) ? body.recentMessages : [],
            knownAliases,
            attachedImages,
            model: typeof body.model === 'string' ? body.model : undefined,
        });

        return NextResponse.json(result);
    } catch (error: unknown) {
        if (error instanceof PlannerError) {
            return NextResponse.json({ error: error.message }, { status: error.status });
        }
        return errorResponse(error, { context: 'autopilot:plan' });
    }
}
