import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { requiredScopeFor } from "@/lib/oauth/scopes";
import { verifyEmbedContext } from "@/lib/oauth/embed-context";
import { CLOUD_UNAVAILABLE_MESSAGE, LOCAL_ROUTE_HEADER, clerkConfigured, isDesktopBuild, isLocalOnlyPath } from "@/lib/desktop/mode";

// Must match OAUTH_SCOPE_HEADER in src/lib/auth/request-auth.ts.
const OAUTH_SCOPE_HEADER = "x-flypic-oauth-scope";

const isProtectedRoute = createRouteMatcher([
    '/admin(.*)',
    '/app(.*)',
    '/api/fix-workflows',
]);

const isPublicRoute = createRouteMatcher([
    '/sign-in(.*)',
    '/sign-up(.*)',
    '/sso-callback(.*)',
    '/__clerk(.*)',
    '/help(.*)',
    '/download',
    '/',
    // OAuth for connected apps (InfiniBot): the authorize page checks the
    // Clerk session itself; the embed page authenticates with a bearer token.
    '/oauth(.*)',
    '/embed(.*)',
    '/.well-known/oauth-authorization-server',
]);

const isApiRoute = createRouteMatcher(['/api(.*)']);
const isReferralRoute = createRouteMatcher(['/r/(.*)']);

// CORS headers for mobile app
const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Max-Age': '86400',
};

// Referral cookie configuration
const REFERRAL_COOKIE_DAYS = parseInt(process.env.REFERRAL_COOKIE_DAYS || '30', 10);

/**
 * Handle referral link redirects
 * /r/{code} -> /sign-up with referral cookie
 */
function handleReferralLink(req: NextRequest): NextResponse | null {
    const url = req.nextUrl;
    
    if (!url.pathname.startsWith('/r/')) {
        return null;
    }

    const code = url.pathname.split('/')[2];
    
    // Validate code (minimum 6 chars)
    if (!code || code.length < 3) {
        // Invalid code - redirect to home
        return NextResponse.redirect(new URL('/', url));
    }

    // Track click asynchronously (fire and forget)
    // We use the internal API to avoid edge runtime limitations
    fetch(`${url.origin}/api/referral/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
    }).catch(() => {
        // Don't block on tracking errors
        console.log('[Referral] Click tracking failed for code:', code);
    });

    // Redirect to signup with referral code in both the URL (survives OAuth
    // redirects) and a cookie (backup if URL param is stripped).
    const signUpUrl = new URL('/sign-up', url);
    signUpUrl.searchParams.set('ref', code);
    const response = NextResponse.redirect(signUpUrl);

    response.cookies.set('ref', code, {
        maxAge: REFERRAL_COOKIE_DAYS * 24 * 60 * 60,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
    });

    console.log(`[Referral] Redirecting /r/${code} to /sign-up with cookie`);
    
    return response;
}

/**
 * Request headers forwarded to route handlers: never trust an inbound
 * x-flypic-oauth-scope; set it only for FlyPic OAuth bearer requests to a
 * route listed in BEARER_ROUTE_RULES.
 */
function forwardedHeaders(req: NextRequest): Headers {
    const headers = new Headers(req.headers);
    headers.delete(OAUTH_SCOPE_HEADER);
    const authz = req.headers.get("authorization") || "";
    if (/^Bearer\s+fpo_/i.test(authz)) {
        const scope = requiredScopeFor(req.method, req.nextUrl.pathname);
        if (scope) headers.set(OAUTH_SCOPE_HEADER, scope);
    }
    return headers;
}

/** /embed may only be framed by the parent origin in its signed ctx; /oauth never. */
async function withFrameHeaders(req: NextRequest, res: NextResponse): Promise<NextResponse> {
    const path = req.nextUrl.pathname;
    if (path.startsWith("/oauth")) {
        res.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
        res.headers.set("X-Frame-Options", "DENY");
    } else if (path === "/embed" || path.startsWith("/embed/")) {
        const ctx = await verifyEmbedContext(req.nextUrl.searchParams.get("ctx"));
        res.headers.set("Content-Security-Policy", `frame-ancestors ${ctx ? ctx.o : "'none'"}`);
        res.headers.set("Referrer-Policy", "no-referrer");
    }
    return res;
}

const withClerk = clerkMiddleware(async (auth, req) => {
    const requestHeaders = forwardedHeaders(req);
    const next = () => NextResponse.next({ request: { headers: requestHeaders } });

    // Handle referral links FIRST (before any auth checks)
    const referralResponse = handleReferralLink(req);
    if (referralResponse) {
        return referralResponse;
    }

    // Handle CORS preflight
    if (req.method === 'OPTIONS') {
        return new NextResponse(null, { status: 200, headers: corsHeaders });
    }

    // Add CORS headers to API routes
    if (isApiRoute(req)) {
        const response = next();
        Object.entries(corsHeaders).forEach(([key, value]) => {
            response.headers.set(key, value);
        });
        
        // Don't protect public API routes, let individual routes handle auth
        if (!isProtectedRoute(req)) {
            return response;
        }
    }

    // Don't protect public routes
    if (isPublicRoute(req)) {
        return withFrameHeaders(req, next());
    }

    if (isProtectedRoute(req)) {
        auth.protect();
    }
    return next();
}, {
    clockSkewInMs: 1000 * 60 * 60 * 10,
    // Disable Clerk's auto-CSP entirely — restores the pre-attempt-1 production
    // state where Cloudflare Turnstile can call eval(). No CSP directives are
    // emitted, so no risk of img-src or other regressions. Re-enable with
    // tight directives only when migrating off Hobby-plan bot protection.
    contentSecurityPolicy: false,
});

/**
 * Desktop app: local-only routes (setup wizard, local studio, local generation
 * API) skip Clerk entirely so the app boots offline. Without cloud keys every
 * other route is cloud-only: pages go to the local studio, APIs answer 503.
 */
export default function middleware(req: NextRequest, event: NextFetchEvent) {
    if (isDesktopBuild()) {
        const { pathname } = req.nextUrl;
        if (isLocalOnlyPath(pathname)) {
            const headers = new Headers(req.headers);
            headers.set(LOCAL_ROUTE_HEADER, '1');
            return NextResponse.next({ request: { headers } });
        }
        if (!clerkConfigured()) {
            if (pathname.startsWith('/api/')) {
                return NextResponse.json({ error: CLOUD_UNAVAILABLE_MESSAGE, code: 'cloud_unavailable' }, { status: 503 });
            }
            return NextResponse.redirect(new URL('/desktop', req.url));
        }
    }
    return withClerk(req, event);
}

export const config = {
    matcher: [
        // Referral links
        '/r/:code*',
        // Skip Next.js internals and all static files, unless found in search params.
        // /api/health and /api/cron are also skipped: platform health checks and the
        // cron runner must work without Clerk (cron routes check CRON_SECRET themselves).
        '/((?!_next|api/health|api/cron|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        // Always run for API routes
        '/((?:api|trpc)(?!/health|/cron).*)',
    ],
};
