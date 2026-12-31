/**
 * Resolve a bearer token from an MCP request into the owning Flypic user.
 *
 * The MCP route extracts the token from `Authorization: Bearer …` (or the
 * `?token=` query param as a fallback for clients that can't set headers) and
 * calls `resolveApiToken`. On success it bumps `lastUsedAt` so users can see
 * which tokens are actually active on the /mcp page.
 */

import { prisma } from '@/lib/db';
import { hashToken, looksLikeApiToken } from './token';

export interface ResolvedToken {
    userId: string;
    email: string;
    tokenId: string;
}

export async function resolveApiToken(token: string | null | undefined): Promise<ResolvedToken | null> {
    if (!token || !looksLikeApiToken(token)) return null;

    const hashed = hashToken(token);
    const row = await prisma.apiToken.findUnique({
        where: { hashedToken: hashed },
        include: {
            user: { select: { id: true, email: true } },
        },
    });
    if (!row || row.revokedAt) return null;
    if (!row.user) return null;

    // Fire-and-forget — don't block the request to update a timestamp.
    prisma.apiToken
        .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
        .catch(() => {});

    return {
        userId: row.user.id,
        email: row.user.email,
        tokenId: row.id,
    };
}

/** Pull the bearer token out of a Web Request. Accepts the `?token=` fallback. */
export function extractBearer(req: Request): string | null {
    const auth = req.headers.get('authorization') || req.headers.get('Authorization');
    if (auth) {
        const m = auth.match(/^Bearer\s+(.+)$/i);
        if (m) return m[1].trim();
    }
    try {
        const url = new URL(req.url);
        const q = url.searchParams.get('token');
        if (q) return q.trim();
    } catch {
        // ignore — Request.url is always parseable in practice
    }
    return null;
}
