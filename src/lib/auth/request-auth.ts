/**
 * Drop-in for `auth()` / `currentUser()` from '@clerk/nextjs/server' that also
 * accepts FlyPic OAuth bearer tokens (connected apps such as InfiniBot and the
 * embedded studio), so the existing route handlers serve both without forking.
 *
 *   - No `Authorization: Bearer fpo_…` header → exactly Clerk's behaviour.
 *   - Bearer present → Clerk is NOT consulted. The token must be valid, the
 *     route must be listed in BEARER_ROUTE_RULES (src/lib/oauth/scopes.ts;
 *     middleware forwards the required scope as `x-flypic-oauth-scope`) and
 *     the token must carry that scope. Otherwise the route sees a signed-out
 *     request (userId null) and answers 401 as it always has.
 *   - Agent/API access tokens additionally need the plan feature from
 *     agentFeature() (default "mcp"); embed sessions don't (they ARE the web app).
 *
 * Only routes that import from here accept bearer tokens; everything else
 * stays Clerk-only.
 */

import { auth as clerkAuth, currentUser as clerkCurrentUser } from '@clerk/nextjs/server';
import { headers } from 'next/headers';
import { agentAccessFor, looksLikeOAuthBearer, resolveOAuthBearer, type BearerPrincipal } from '@/lib/oauth/store';
import { isOAuthScope } from '@/lib/oauth/scopes';

export const OAUTH_SCOPE_HEADER = 'x-flypic-oauth-scope';

type ClerkAuth = Awaited<ReturnType<typeof clerkAuth>>;
type ClerkUser = Awaited<ReturnType<typeof clerkCurrentUser>>;

function bearerFrom(value: string | null): string | null {
    const m = value?.match(/^Bearer\s+(.+)$/i);
    return m ? m[1].trim() : null;
}

/**
 * The OAuth principal for this request, `null` when it carries a bearer token
 * that may not be used here, or `undefined` when there is no FlyPic bearer
 * (fall back to Clerk).
 */
export async function resolveRequestPrincipal(): Promise<BearerPrincipal | null | undefined> {
    let h: Awaited<ReturnType<typeof headers>>;
    try {
        h = await headers();
    } catch (err) {
        // Called outside a request (route handlers invoked directly in tests,
        // scripts): no bearer to read, so defer to Clerk as before.
        if (err instanceof Error && /outside a request scope/i.test(err.message)) return undefined;
        throw err;
    }
    const token = bearerFrom(h.get('authorization'));
    if (!token || !looksLikeOAuthBearer(token)) return undefined;
    const principal = await resolveOAuthBearer(token);
    if (!principal) return null;
    const required = h.get(OAUTH_SCOPE_HEADER);
    if (!required || !isOAuthScope(required) || !principal.scopes.includes(required)) return null;
    if (principal.kind === 'access') {
        const access = await agentAccessFor(principal.userId);
        if (!access.allowed) return null;
    }
    return principal;
}

function signedOutAuth(userId: string | null): ClerkAuth {
    // Only the fields FlyPic's routes read; the rest mirror a signed-out Clerk object.
    return {
        userId,
        sessionId: null,
        sessionClaims: null,
        orgId: null,
        orgRole: null,
        orgSlug: null,
        actor: null,
        getToken: async () => null,
        has: () => false,
        redirectToSignIn: () => {
            throw new Error('redirectToSignIn is not available for OAuth bearer requests');
        },
    } as unknown as ClerkAuth;
}

export async function auth(): Promise<ClerkAuth> {
    const principal = await resolveRequestPrincipal();
    if (principal === undefined) return clerkAuth();
    return signedOutAuth(principal?.userId ?? null);
}

export async function currentUser(): Promise<ClerkUser> {
    const principal = await resolveRequestPrincipal();
    if (principal === undefined) return clerkCurrentUser();
    if (!principal) return null;
    const email = principal.email ? [{ id: 'oauth', emailAddress: principal.email }] : [];
    return {
        id: principal.userId,
        emailAddresses: email,
        primaryEmailAddress: email[0] ?? null,
        primaryEmailAddressId: email[0]?.id ?? null,
        firstName: null,
        lastName: null,
        fullName: null,
        username: null,
        imageUrl: '',
        publicMetadata: {},
        privateMetadata: {},
        unsafeMetadata: {},
    } as unknown as ClerkUser;
}
