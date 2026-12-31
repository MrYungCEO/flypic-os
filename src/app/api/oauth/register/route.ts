/** POST /api/oauth/register — RFC 7591 dynamic client registration (public clients, PKCE). */
import { clientRegistrationResponse, OAuthError, registerClient } from '@/lib/oauth/store';
import { oauthError, oauthJson } from '@/lib/oauth/http';
import { getClientIp, rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        // Registration is open (every self-hosted gateway registers itself) but cheap to abuse.
        if (!rateLimit(`oauth-register:${getClientIp(req)}`, 20, 60 * 60 * 1000).success) {
            throw new OAuthError('too_many_requests', 'Too many client registrations from this address; try again later', 429);
        }
        const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body) throw new OAuthError('invalid_client_metadata', 'Expected a JSON body');
        const client = await registerClient(body);
        return oauthJson(clientRegistrationResponse(client), 201);
    } catch (error) {
        return oauthError(error);
    }
}
