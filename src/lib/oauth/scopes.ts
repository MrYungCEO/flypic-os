/**
 * OAuth scopes FlyPic grants to connected apps (InfiniBot), and which existing
 * API routes each scope unlocks for a bearer token.
 *
 * The route map is the ONLY place a bearer token can reach a cookie-auth
 * route: middleware.ts looks the request up here and forwards the required
 * scope to src/lib/auth/request-auth.ts, which checks it against the token.
 * Anything not listed stays Clerk-session only.
 */

export const OAUTH_SCOPES = ['generate', 'library:read', 'library:write', 'account:read'] as const;
export type OAuthScope = (typeof OAUTH_SCOPES)[number];

export const SCOPE_INFO: Record<OAuthScope, { title: string; description: string }> = {
    generate: {
        title: 'Create images and videos',
        description: 'Generate and edit images and videos, upload reference images, and check job progress. Runs on your own AI provider keys.',
    },
    'library:read': {
        title: 'See your library',
        description: 'Browse and search your generations and see the details of each one.',
    },
    'library:write': {
        title: 'Organize your library',
        description: 'Delete generations and like or unlike them.',
    },
    'account:read': {
        title: 'See your account',
        description: 'Your email, plan, plan features and which AI providers you have connected (never the keys).',
    },
};

export function isOAuthScope(value: string): value is OAuthScope {
    return (OAUTH_SCOPES as readonly string[]).includes(value);
}

/** Parse a space-separated scope string. Unknown scopes → null (invalid_scope). */
export function parseScopes(raw: string | null | undefined): OAuthScope[] | null {
    const parts = (raw ?? '').split(/\s+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return [...OAUTH_SCOPES];
    const out: OAuthScope[] = [];
    for (const part of parts) {
        if (!isOAuthScope(part)) return null;
        if (!out.includes(part)) out.push(part);
    }
    return out;
}

export function formatScopes(scopes: readonly string[]): string {
    return [...scopes].join(' ');
}

type RouteRule = { method: string | '*'; pattern: RegExp; scope: OAuthScope };

/**
 * Bearer-accessible routes. These are the same handlers flypic.ai's studio and
 * library call — the embedded studio and InfiniBot's agent tools reuse them
 * instead of a parallel API.
 */
export const BEARER_ROUTE_RULES: RouteRule[] = [
    // Generation (studio + agent tools)
    { method: 'POST', pattern: /^\/api\/generate$/, scope: 'generate' },
    { method: 'POST', pattern: /^\/api\/video$/, scope: 'generate' },
    { method: '*', pattern: /^\/api\/motion-transfer$/, scope: 'generate' },
    { method: 'POST', pattern: /^\/api\/upscale$/, scope: 'generate' },
    { method: 'POST', pattern: /^\/api\/bg-remove$/, scope: 'generate' },
    { method: 'POST', pattern: /^\/api\/remove-background$/, scope: 'generate' },
    { method: 'POST', pattern: /^\/api\/upload$/, scope: 'generate' },
    { method: 'POST', pattern: /^\/api\/upload\/token$/, scope: 'generate' },
    { method: 'GET', pattern: /^\/api\/jobs\/[^/]+$/, scope: 'generate' },
    { method: 'POST', pattern: /^\/api\/queue\/drain$/, scope: 'generate' },
    { method: 'GET', pattern: /^\/api\/models$/, scope: 'generate' },
    { method: '*', pattern: /^\/api\/prompt-templates(\/.*)?$/, scope: 'generate' },
    { method: '*', pattern: /^\/api\/characters(\/.*)?$/, scope: 'generate' },
    // FlyPic Desktop as the user's `local` provider (register / heartbeat / job pull-worker)
    { method: '*', pattern: /^\/api\/providers\/local(\/.*)?$/, scope: 'generate' },
    // Library
    { method: 'GET', pattern: /^\/api\/generations\/history$/, scope: 'library:read' },
    { method: 'GET', pattern: /^\/api\/generations\/search$/, scope: 'library:read' },
    { method: 'GET', pattern: /^\/api\/generations\/[^/]+$/, scope: 'library:read' },
    { method: 'GET', pattern: /^\/api\/community\/like$/, scope: 'library:read' },
    { method: 'DELETE', pattern: /^\/api\/generations\/[^/]+$/, scope: 'library:write' },
    { method: 'POST', pattern: /^\/api\/generations\/delete-batch$/, scope: 'library:write' },
    { method: 'POST', pattern: /^\/api\/video\/trim$/, scope: 'library:write' },
    { method: 'POST', pattern: /^\/api\/community\/like$/, scope: 'library:write' },
    // Account
    { method: 'GET', pattern: /^\/api\/byok\/status$/, scope: 'account:read' },
    { method: 'GET', pattern: /^\/api\/plans\/features$/, scope: 'account:read' },
    { method: 'GET', pattern: /^\/api\/oauth\/me$/, scope: 'account:read' },
];

/** Scope a bearer token needs for `method path`, or null when bearer tokens may not call it. */
export function requiredScopeFor(method: string, pathname: string): OAuthScope | null {
    const m = method.toUpperCase();
    // Strip an optional basePath-free trailing slash.
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    for (const rule of BEARER_ROUTE_RULES) {
        if ((rule.method === '*' || rule.method === m) && rule.pattern.test(path)) return rule.scope;
    }
    return null;
}
