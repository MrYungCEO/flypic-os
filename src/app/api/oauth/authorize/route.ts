/**
 * POST /api/oauth/authorize — the consent form's decision. The signed consent
 * payload (from /oauth/authorize) is bound to the signed-in user and expires
 * after 10 minutes; the request is re-validated against the client before a
 * code is minted. Same-origin form posts only.
 */
import { NextResponse } from 'next/server';
import { verifyPayload } from '@/lib/oauth/crypto';
import { consentUser } from '@/lib/oauth/session-user';
import { approveAuthorization, denyRedirect, issuerFrom, validateAuthorizeRequest } from '@/lib/oauth/store';
import { formatScopes } from '@/lib/oauth/scopes';

export const dynamic = 'force-dynamic';

type Consent = { u: string; c: string; r: string; s: string[]; st: string; cc: string; exp: number };

function sameOrigin(req: Request): boolean {
    const origin = req.headers.get('origin');
    const site = req.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return false;
    if (!origin) return site === 'same-origin';
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    try {
        return new URL(origin).host === host;
    } catch {
        return false;
    }
}

function plainError(message: string, status = 400) {
    return new NextResponse(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

export async function POST(req: Request) {
    if (!sameOrigin(req)) return plainError('Cross-site consent submissions are not allowed.', 403);
    const form = await req.formData();
    const consent = verifyPayload<Consent>(form.get('consent'));
    if (!consent || consent.exp * 1000 < Date.now()) return plainError('This consent screen expired. Go back to the app and connect again.');
    const user = await consentUser();
    if (!user || user.id !== consent.u) return plainError('You are signed in as a different FlyPic user than the one who opened this screen.', 403);

    const check = await validateAuthorizeRequest({
        response_type: 'code',
        client_id: consent.c,
        redirect_uri: consent.r,
        scope: formatScopes(consent.s),
        state: consent.st,
        code_challenge: consent.cc,
        code_challenge_method: 'S256',
    });
    if (!check.ok) return plainError(check.description);

    if (form.get('decision') !== 'allow') {
        return NextResponse.redirect(denyRedirect(check.value.redirectUri, check.value.state), 303);
    }
    const location = await approveAuthorization(user.id, check.value, issuerFrom(new URL(req.url).origin));
    return NextResponse.redirect(location, 303);
}
