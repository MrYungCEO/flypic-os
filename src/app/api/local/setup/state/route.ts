import { NextResponse } from 'next/server';
import { appLog } from '@/lib/desktop/logger';
import { isComfyRoot } from '@/lib/local-models/comfy-detect';
import { isFeatureId } from '@/lib/local-models/requirements';
import { setupErrorResponse, setupGuard } from '@/lib/local-models/setup-http';
import { publicSetupState, readSetupState, writeSetupState, type SetupState } from '@/lib/local-models/setup-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/local/setup/state — saved setup state (tokens are never returned, only "is one saved"). */
export async function GET(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    return NextResponse.json({ state: publicSetupState() }, { headers: { 'Cache-Control': 'no-store' } });
}

/**
 * POST /api/local/setup/state — small, explicit updates from the wizard:
 *   { completed: true|false }            finish the wizard / show it again
 *   { comfyPath: "/path/to/ComfyUI" }    the user pointed at their ComfyUI folder
 *   { features: [...] }                  remember the selection
 *   { token: { host: "huggingface"|"civitai", value: "…" } }   ("" clears it)
 */
export async function POST(req: Request) {
    const denied = setupGuard(req);
    if (denied) return denied;
    try {
        const body = await req.json().catch(() => ({})) as {
            completed?: unknown; comfyPath?: unknown; features?: unknown; token?: { host?: unknown; value?: unknown };
        };
        const patch: Partial<SetupState> = {};

        if (typeof body.completed === 'boolean') patch.completedAt = body.completed ? Date.now() : undefined;

        if (typeof body.comfyPath === 'string') {
            const dir = body.comfyPath.trim().replace(/^["']|["']$/g, '');
            if (!isComfyRoot(dir)) {
                return NextResponse.json({
                    error: 'That folder doesn’t look like ComfyUI. Pick the folder that contains “models” and “custom_nodes”.',
                }, { status: 422 });
            }
            patch.comfyPath = dir;
        }

        if (Array.isArray(body.features)) patch.features = body.features.filter(isFeatureId);

        if (body.token && (body.token.host === 'huggingface' || body.token.host === 'civitai') && typeof body.token.value === 'string') {
            const value = body.token.value.trim();
            if (value && !/^[\w.-]{8,200}$/.test(value)) {
                return NextResponse.json({ error: 'That doesn’t look like an access token.' }, { status: 422 });
            }
            patch.tokens = { ...readSetupState().tokens, [body.token.host]: value || undefined };
        }

        const state = writeSetupState(patch);
        // Log which keys changed — never token values.
        appLog('setup', 'info', 'Setup state updated', { keys: Object.keys(patch) });
        return NextResponse.json({ state: publicSetupState(state) });
    } catch (err) {
        return setupErrorResponse(err);
    }
}
