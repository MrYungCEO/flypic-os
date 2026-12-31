/**
 * GET /api/oauth/me — the connected FlyPic account (scope account:read): email,
 * plan, features, connected AI providers (ids + last4, never keys) and whether
 * agent/API access is on this plan. Powers InfiniBot's connected-account chip.
 */
import { accountSummary, resolveOAuthBearer } from '@/lib/oauth/store';
import { bearerOf, oauthJson } from '@/lib/oauth/http';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    const principal = await resolveOAuthBearer(bearerOf(req));
    if (!principal) {
        return oauthJson({ error: 'invalid_token', error_description: 'Missing, expired or revoked FlyPic access token' }, 401, {
            'WWW-Authenticate': 'Bearer error="invalid_token"',
        });
    }
    if (!principal.scopes.includes('account:read')) {
        return oauthJson({ error: 'insufficient_scope', error_description: 'This connection was not granted account:read' }, 403, {
            'WWW-Authenticate': 'Bearer error="insufficient_scope" scope="account:read"',
        });
    }
    return oauthJson(await accountSummary(principal));
}
