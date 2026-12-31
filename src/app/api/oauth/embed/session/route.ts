/**
 * POST /api/oauth/embed/session — the framed /embed page trades its one-time
 * ticket for a 15-minute embed session token. Same-origin call from flypic.ai;
 * the token lives only in that page's memory (no cookies, so it works where
 * third-party cookies are blocked).
 */
import { redeemEmbedTicket } from '@/lib/oauth/store';
import { oauthError, oauthJson, readParams } from '@/lib/oauth/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        return oauthJson(await redeemEmbedTicket(await readParams(req)));
    } catch (error) {
        return oauthError(error);
    }
}
