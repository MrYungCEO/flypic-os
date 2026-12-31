/** POST /api/oauth/revoke — RFC 7009. Revoking a refresh token disconnects the app. */
import { revokeToken } from '@/lib/oauth/store';
import { oauthError, readParams } from '@/lib/oauth/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        await revokeToken(await readParams(req));
        return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        return oauthError(error);
    }
}
