/**
 * Who is calling a /api/providers/local/* endpoint. FlyPic Desktop reuses the
 * cloud connection it already has:
 *   - a FlyPic OAuth bearer (`fpo_…`, scope `generate`) — Connect FlyPic / InfiniBot
 *   - a FlyPic API token (`fp_…`, the MCP token from /mcp)
 *   - or a normal Clerk session (desktop embedding the web app)
 * A worker is always scoped to the user that registered it.
 */

import { auth } from '@/lib/auth/request-auth';
import { resolveApiToken, extractBearer } from '@/lib/mcp/auth';
import { looksLikeApiToken } from '@/lib/mcp/token';

export async function localCallerUserId(req: Request): Promise<string | null> {
    const bearer = extractBearer(req);
    if (bearer && looksLikeApiToken(bearer)) {
        const resolved = await resolveApiToken(bearer).catch(() => null);
        return resolved?.userId ?? null;
    }
    const { userId } = await auth().catch(() => ({ userId: null as string | null }));
    return userId ?? null;
}
