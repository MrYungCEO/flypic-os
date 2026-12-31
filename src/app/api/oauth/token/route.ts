/** POST /api/oauth/token — authorization_code (PKCE) and refresh_token (rotating) grants. */
import { exchangeAuthorizationCode, OAuthError, refreshTokens } from '@/lib/oauth/store';
import { oauthError, oauthJson, readParams } from '@/lib/oauth/http';
import { getClientIp, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        if (!rateLimit(`oauth-token:${getClientIp(req)}`, 120, 60 * 1000).success) {
            throw new OAuthError('too_many_requests', 'Slow down', 429);
        }
        const params = await readParams(req);
        switch (params.grant_type) {
            case 'authorization_code':
                return oauthJson(await exchangeAuthorizationCode(params));
            case 'refresh_token':
                return oauthJson(await refreshTokens(params));
            default:
                throw new OAuthError('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token');
        }
    } catch (error) {
        return oauthError(error);
    }
}
