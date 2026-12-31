/**
 * POST /api/oauth/embed/ticket — a connected app (server side, with its access
 * token) asks for a single-use 60 s ticket plus the signed /embed URL for one
 * parent origin. The ticket goes in the iframe URL fragment and is redeemed by
 * the embed page itself (POST /api/oauth/embed/session).
 */
import { getClient, issuerFrom, mintEmbedTicket, OAuthError, resolveOAuthBearer } from '@/lib/oauth/store';
import { bearerOf, oauthError, oauthJson, readParams } from '@/lib/oauth/http';
import { redirectOrigins } from '@/lib/oauth/redirect';
import { signEmbedContext } from '@/lib/oauth/embed-context';

export const dynamic = 'force-dynamic';

const CTX_TTL_SEC = 12 * 60 * 60;

export async function POST(req: Request) {
    try {
        const principal = await resolveOAuthBearer(bearerOf(req));
        if (!principal || principal.kind !== 'access') throw new OAuthError('invalid_token', 'Missing, expired or revoked FlyPic access token', 401);
        const params = await readParams(req);
        const client = await getClient(principal.clientId);
        const parentOrigin = params.parent_origin || '';
        if (!client || !redirectOrigins(client.redirectUris).includes(parentOrigin)) {
            throw new OAuthError('invalid_request', 'parent_origin must be the origin of one of this app\'s registered redirect URIs');
        }
        const { ticket, expires_in } = await mintEmbedTicket(principal);
        const ctx = await signEmbedContext({ c: client.clientId, o: parentOrigin, exp: Math.floor(Date.now() / 1000) + CTX_TTL_SEC });
        const view = params.view === 'feed' ? 'feed' : params.view === 'video' ? 'video' : 'studio';
        const embedUrl = `${issuerFrom(new URL(req.url).origin)}/embed?view=${view}&ctx=${encodeURIComponent(ctx)}`;
        return oauthJson({ ticket, expires_in, ctx, embed_url: embedUrl });
    } catch (error) {
        return oauthError(error);
    }
}
