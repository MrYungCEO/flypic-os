/**
 * FlyPic OAuth 2.1 authorization server — persistence + protocol rules.
 *
 * Route handlers under src/app/api/oauth/* and src/app/oauth/authorize are
 * thin wrappers over this module so the whole flow is testable against a
 * database without a Next server (src/lib/oauth/__tests__).
 *
 *   register   RFC 7591 dynamic client registration (public clients, PKCE)
 *   authorize  validate → consent → one-time code (60 s, S256-bound)
 *   token      authorization_code → access (1 h) + refresh (30 d)
 *              refresh_token → rotated pair; replaying a used refresh token
 *              revokes the whole grant (reuse detection)
 *   revoke     RFC 7009; refresh/grant revocation disconnects the app
 *   embed      access token → single-use ticket (60 s) → embed session token
 *              (15 min) for the framed studio, bound to an allowed parent origin
 */

import { prisma } from '@/lib/db';
import { getUserPlan, hasFeature, minimumPlanFor, PLAN_FEATURES, PLAN_LABELS, type Feature } from '@/lib/plans/features';
import { PREFIX, randomSecret, sha256Hex, verifyPkce, isValidCodeChallenge } from './crypto';
import { checkRedirectUri, redirectOrigins } from './redirect';
import { formatScopes, isOAuthScope, parseScopes, type OAuthScope } from './scopes';

export const TTL = {
    codeSec: 60,
    accessSec: 60 * 60,
    refreshSec: 30 * 24 * 60 * 60,
    embedTicketSec: 60,
    embedSec: 15 * 60,
} as const;

export class OAuthError extends Error {
    constructor(
        readonly error: string,
        readonly description: string,
        readonly status = 400,
    ) {
        super(description);
        this.name = 'OAuthError';
    }
    toJSON() {
        return { error: this.error, error_description: this.description };
    }
}

export function issuerFrom(requestOrigin?: string): string {
    const configured = process.env.OAUTH_ISSUER || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
    return (configured || requestOrigin || 'https://flypic.ai').replace(/\/+$/, '');
}

const now = () => new Date();
const inSeconds = (s: number) => new Date(Date.now() + s * 1000);

// ── Clients ────────────────────────────────────────────────────────────

export type RegisterInput = {
    client_name?: unknown;
    redirect_uris?: unknown;
    software_id?: unknown;
    software_version?: unknown;
    client_uri?: unknown;
    token_endpoint_auth_method?: unknown;
    grant_types?: unknown;
    response_types?: unknown;
};

function cleanText(value: unknown, max: number): string | undefined {
    if (typeof value !== 'string') return undefined;
    // eslint-disable-next-line no-control-regex
    const text = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return text ? text.slice(0, max) : undefined;
}

export async function registerClient(input: RegisterInput) {
    const softwareId = cleanText(input.software_id, 64) ?? null;
    const name = cleanText(input.client_name, 80);
    if (!name) throw new OAuthError('invalid_client_metadata', 'client_name is required');
    if (input.token_endpoint_auth_method !== undefined && input.token_endpoint_auth_method !== 'none') {
        throw new OAuthError('invalid_client_metadata', 'Only public clients are supported (token_endpoint_auth_method "none" with PKCE)');
    }
    if (Array.isArray(input.grant_types) && input.grant_types.some((g) => g !== 'authorization_code' && g !== 'refresh_token')) {
        throw new OAuthError('invalid_client_metadata', 'grant_types may only contain authorization_code and refresh_token');
    }
    if (Array.isArray(input.response_types) && input.response_types.some((r) => r !== 'code')) {
        throw new OAuthError('invalid_client_metadata', 'response_types may only contain code');
    }
    const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
    if (uris.length < 1 || uris.length > 5) {
        throw new OAuthError('invalid_redirect_uri', 'redirect_uris must list 1 to 5 URIs');
    }
    const redirectUris: string[] = [];
    for (const raw of uris) {
        const check = checkRedirectUri(raw, { softwareId });
        if (!check.ok) throw new OAuthError('invalid_redirect_uri', check.reason);
        if (!redirectUris.includes(check.uri)) redirectUris.push(check.uri);
    }
    let clientUri: string | null = null;
    const rawClientUri = cleanText(input.client_uri, 500);
    if (rawClientUri) {
        try {
            const u = new URL(rawClientUri);
            if (u.protocol === 'https:' || u.protocol === 'http:') clientUri = u.toString();
        } catch {
            // drop invalid client_uri
        }
    }
    const client = await prisma.oAuthClient.create({
        data: {
            clientId: randomSecret(PREFIX.client, 18),
            clientName: name,
            redirectUris,
            clientUri,
            softwareId,
            softwareVersion: cleanText(input.software_version, 40) ?? null,
        },
    });
    return client;
}

export function clientRegistrationResponse(client: {
    clientId: string;
    clientName: string;
    redirectUris: string[];
    createdAt: Date;
    softwareId: string | null;
    softwareVersion: string | null;
    clientUri: string | null;
}) {
    return {
        client_id: client.clientId,
        client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        ...(client.softwareId ? { software_id: client.softwareId } : {}),
        ...(client.softwareVersion ? { software_version: client.softwareVersion } : {}),
        ...(client.clientUri ? { client_uri: client.clientUri } : {}),
    };
}

export async function getClient(clientId: unknown) {
    if (typeof clientId !== 'string' || !clientId.startsWith(PREFIX.client)) return null;
    return prisma.oAuthClient.findUnique({ where: { clientId } });
}

// ── Authorize ──────────────────────────────────────────────────────────

export type AuthorizeParams = {
    response_type?: string | null;
    client_id?: string | null;
    redirect_uri?: string | null;
    scope?: string | null;
    state?: string | null;
    code_challenge?: string | null;
    code_challenge_method?: string | null;
};

export type ValidAuthorize = {
    client: NonNullable<Awaited<ReturnType<typeof getClient>>>;
    redirectUri: string;
    scopes: OAuthScope[];
    state: string;
    codeChallenge: string;
};

/**
 * `fatal` errors (unknown client, unregistered redirect) are shown on FlyPic
 * and never redirected — redirecting would turn the endpoint into an open
 * redirector. Everything else goes back to the client's redirect_uri.
 */
export type AuthorizeValidation =
    | { ok: true; value: ValidAuthorize }
    | { ok: false; fatal: true; error: string; description: string }
    | { ok: false; fatal: false; redirectUri: string; state: string | null; error: string; description: string };

export async function validateAuthorizeRequest(params: AuthorizeParams): Promise<AuthorizeValidation> {
    const client = await getClient(params.client_id);
    if (!client) return { ok: false, fatal: true, error: 'invalid_client', description: 'Unknown client_id. Reconnect from the app that sent you here.' };
    const redirectUri = params.redirect_uri ?? '';
    if (!client.redirectUris.includes(redirectUri)) {
        return { ok: false, fatal: true, error: 'invalid_redirect_uri', description: 'redirect_uri does not exactly match one registered for this app.' };
    }
    const state = typeof params.state === 'string' && params.state ? params.state : null;
    const back = (error: string, description: string): AuthorizeValidation => ({ ok: false, fatal: false, redirectUri, state, error, description });
    if (params.response_type !== 'code') return back('unsupported_response_type', 'response_type must be "code"');
    if (!state || state.length < 8 || state.length > 500) return back('invalid_request', 'state is required (8–500 chars)');
    if (params.code_challenge_method !== 'S256') return back('invalid_request', 'PKCE with code_challenge_method=S256 is required');
    if (!isValidCodeChallenge(params.code_challenge)) return back('invalid_request', 'code_challenge must be a base64url S256 challenge');
    const scopes = parseScopes(params.scope);
    if (!scopes) return back('invalid_scope', 'Unknown scope requested');
    return { ok: true, value: { client, redirectUri, scopes, state, codeChallenge: params.code_challenge! } };
}

/** User approved: upsert the grant and mint a one-time code. Returns the redirect URL. */
export async function approveAuthorization(userId: string, v: ValidAuthorize, issuer: string): Promise<string> {
    const grant = await prisma.oAuthGrant.upsert({
        where: { clientId_userId: { clientId: v.client.clientId, userId } },
        create: { clientId: v.client.clientId, userId, scopes: v.scopes },
        update: { scopes: v.scopes, revokedAt: null },
    });
    const code = randomSecret(PREFIX.code);
    await prisma.oAuthAuthorizationCode.create({
        data: {
            codeHash: sha256Hex(code),
            grantId: grant.id,
            redirectUri: v.redirectUri,
            scopes: v.scopes,
            codeChallenge: v.codeChallenge,
            expiresAt: inSeconds(TTL.codeSec),
        },
    });
    const url = new URL(v.redirectUri);
    url.searchParams.set('code', code);
    url.searchParams.set('state', v.state);
    url.searchParams.set('iss', issuer);
    return url.toString();
}

export function denyRedirect(redirectUri: string, state: string | null, error = 'access_denied', description = 'The user denied access'): string {
    const url = new URL(redirectUri);
    url.searchParams.set('error', error);
    url.searchParams.set('error_description', description);
    if (state) url.searchParams.set('state', state);
    return url.toString();
}

// ── Tokens ─────────────────────────────────────────────────────────────

async function accountFor(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, subscriptionStatus: true, role: true },
    });
    const plan = getUserPlan(user);
    return { id: userId, email: user?.email ?? null, plan, plan_label: PLAN_LABELS[plan] };
}

async function issueTokenPair(grant: { id: string; userId: string; scopes: string[] }) {
    const access = randomSecret(PREFIX.access);
    const refresh = randomSecret(PREFIX.refresh);
    const [, refreshRow] = await prisma.$transaction([
        prisma.oAuthToken.create({
            data: { tokenHash: sha256Hex(access), kind: 'access', grantId: grant.id, scopes: grant.scopes, expiresAt: inSeconds(TTL.accessSec) },
        }),
        prisma.oAuthToken.create({
            data: { tokenHash: sha256Hex(refresh), kind: 'refresh', grantId: grant.id, scopes: grant.scopes, expiresAt: inSeconds(TTL.refreshSec) },
        }),
        prisma.oAuthGrant.update({ where: { id: grant.id }, data: { lastUsedAt: now() } }),
    ]);
    return {
        refreshRowId: refreshRow.id,
        body: {
            access_token: access,
            token_type: 'Bearer',
            expires_in: TTL.accessSec,
            refresh_token: refresh,
            scope: formatScopes(grant.scopes),
            flypic_account: await accountFor(grant.userId),
        },
    };
}

/** Revoke a grant and every token/code under it. */
export async function revokeGrant(grantId: string) {
    const at = now();
    await prisma.$transaction([
        prisma.oAuthGrant.update({ where: { id: grantId }, data: { revokedAt: at } }),
        prisma.oAuthToken.updateMany({ where: { grantId, revokedAt: null }, data: { revokedAt: at } }),
        prisma.oAuthAuthorizationCode.updateMany({ where: { grantId, consumedAt: null }, data: { consumedAt: at } }),
    ]);
}

export async function exchangeAuthorizationCode(input: {
    client_id?: unknown;
    code?: unknown;
    redirect_uri?: unknown;
    code_verifier?: unknown;
}) {
    const client = await getClient(input.client_id);
    if (!client) throw new OAuthError('invalid_client', 'Unknown client_id', 401);
    if (typeof input.code !== 'string' || !input.code.startsWith(PREFIX.code)) throw new OAuthError('invalid_grant', 'Invalid authorization code');
    if (typeof input.code_verifier !== 'string') throw new OAuthError('invalid_request', 'code_verifier is required');
    const row = await prisma.oAuthAuthorizationCode.findUnique({ where: { codeHash: sha256Hex(input.code) }, include: { grant: true } });
    if (!row || row.grant.clientId !== client.clientId) throw new OAuthError('invalid_grant', 'Invalid authorization code');
    if (row.consumedAt) {
        // RFC 6749 §4.1.2: a replayed code revokes what it issued.
        await revokeGrant(row.grantId);
        throw new OAuthError('invalid_grant', 'Authorization code was already used');
    }
    if (row.expiresAt < now()) throw new OAuthError('invalid_grant', 'Authorization code expired');
    if (row.redirectUri !== input.redirect_uri) throw new OAuthError('invalid_grant', 'redirect_uri does not match the authorization request');
    if (!verifyPkce(input.code_verifier, row.codeChallenge)) throw new OAuthError('invalid_grant', 'PKCE verification failed');
    if (row.grant.revokedAt) throw new OAuthError('invalid_grant', 'Access was revoked');
    const consumed = await prisma.oAuthAuthorizationCode.updateMany({ where: { id: row.id, consumedAt: null }, data: { consumedAt: now() } });
    if (consumed.count !== 1) {
        await revokeGrant(row.grantId);
        throw new OAuthError('invalid_grant', 'Authorization code was already used');
    }
    prisma.oAuthClient.update({ where: { id: client.id }, data: { lastUsedAt: now() } }).catch(() => {});
    const { body } = await issueTokenPair({ id: row.grantId, userId: row.grant.userId, scopes: row.scopes });
    return body;
}

export async function refreshTokens(input: { client_id?: unknown; refresh_token?: unknown; scope?: unknown }) {
    const client = await getClient(input.client_id);
    if (!client) throw new OAuthError('invalid_client', 'Unknown client_id', 401);
    if (typeof input.refresh_token !== 'string' || !input.refresh_token.startsWith(PREFIX.refresh)) {
        throw new OAuthError('invalid_grant', 'Invalid refresh token');
    }
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256Hex(input.refresh_token) }, include: { grant: true } });
    if (!row || row.kind !== 'refresh' || row.grant.clientId !== client.clientId) throw new OAuthError('invalid_grant', 'Invalid refresh token');
    if (row.revokedAt || row.grant.revokedAt) throw new OAuthError('invalid_grant', 'Refresh token was revoked');
    if (row.usedAt) {
        // Reuse of a rotated refresh token: assume theft, kill the family.
        await revokeGrant(row.grantId);
        throw new OAuthError('invalid_grant', 'Refresh token was already used; access has been revoked for safety. Reconnect FlyPic.');
    }
    if (row.expiresAt < now()) throw new OAuthError('invalid_grant', 'Refresh token expired');
    let scopes = row.scopes;
    if (typeof input.scope === 'string' && input.scope.trim()) {
        const narrowed = parseScopes(input.scope);
        if (!narrowed || narrowed.some((s) => !row.scopes.includes(s))) throw new OAuthError('invalid_scope', 'Requested scope exceeds the original grant');
        scopes = narrowed;
    }
    const claimed = await prisma.oAuthToken.updateMany({ where: { id: row.id, usedAt: null, revokedAt: null }, data: { usedAt: now() } });
    if (claimed.count !== 1) {
        await revokeGrant(row.grantId);
        throw new OAuthError('invalid_grant', 'Refresh token was already used; access has been revoked for safety. Reconnect FlyPic.');
    }
    const { body, refreshRowId } = await issueTokenPair({ id: row.grantId, userId: row.grant.userId, scopes });
    await prisma.oAuthToken.update({ where: { id: row.id }, data: { replacedById: refreshRowId } });
    return body;
}

/** RFC 7009. Unknown tokens are not an error. A refresh token disconnects the app. */
export async function revokeToken(input: { token?: unknown; client_id?: unknown }) {
    if (typeof input.token !== 'string' || !input.token) throw new OAuthError('invalid_request', 'token is required');
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256Hex(input.token) }, include: { grant: true } });
    if (!row) return;
    if (typeof input.client_id === 'string' && input.client_id && row.grant.clientId !== input.client_id) {
        throw new OAuthError('invalid_client', 'Token belongs to another client', 401);
    }
    if (row.kind === 'refresh') {
        await revokeGrant(row.grantId);
    } else {
        await prisma.oAuthToken.update({ where: { id: row.id }, data: { revokedAt: now() } });
    }
}

// ── Bearer resolution ──────────────────────────────────────────────────

export type BearerPrincipal = {
    userId: string;
    email: string | null;
    grantId: string;
    clientId: string;
    clientName: string;
    scopes: OAuthScope[];
    kind: 'access' | 'embed';
};

export function looksLikeOAuthBearer(token: string | null | undefined): boolean {
    return !!token && (token.startsWith(PREFIX.access) || token.startsWith(PREFIX.embed));
}

const lastTouched = new Map<string, number>();

export async function resolveOAuthBearer(token: string | null | undefined): Promise<BearerPrincipal | null> {
    if (!token || !looksLikeOAuthBearer(token)) return null;
    const row = await prisma.oAuthToken.findUnique({
        where: { tokenHash: sha256Hex(token) },
        include: { grant: { include: { client: { select: { clientName: true } }, user: { select: { email: true } } } } },
    });
    if (!row || (row.kind !== 'access' && row.kind !== 'embed')) return null;
    if (row.revokedAt || row.grant.revokedAt || row.expiresAt < now()) return null;
    const touched = lastTouched.get(row.id) ?? 0;
    if (Date.now() - touched > 60_000) {
        lastTouched.set(row.id, Date.now());
        prisma.oAuthToken.update({ where: { id: row.id }, data: { lastUsedAt: now() } }).catch(() => {});
        prisma.oAuthGrant.update({ where: { id: row.grantId }, data: { lastUsedAt: now() } }).catch(() => {});
    }
    return {
        userId: row.grant.userId,
        email: row.grant.user?.email ?? null,
        grantId: row.grantId,
        clientId: row.grant.clientId,
        clientName: row.grant.client.clientName,
        scopes: row.scopes.filter(isOAuthScope),
        kind: row.kind as 'access' | 'embed',
    };
}

/**
 * Plan feature an agent/API (non-embed) access token needs to call the API.
 * Same gate as FlyPic's MCP server and API tokens ("MCP & API access").
 * FLYPIC_OAUTH_AGENT_FEATURE=none turns it off. The embedded studio is
 * flypic.ai itself, so embed sessions are never gated here (routes still
 * apply their own plan gates exactly as on flypic.ai).
 */
export function agentFeature(): Feature | null {
    const raw = process.env.FLYPIC_OAUTH_AGENT_FEATURE?.trim();
    if (raw === 'none') return null;
    return (raw || 'mcp') as Feature;
}

export async function agentAccessFor(userId: string) {
    const feature = agentFeature();
    if (!feature) return { allowed: true as const, feature: null, requiredPlan: null, error: null };
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { subscriptionStatus: true, role: true } });
    const plan = getUserPlan(user);
    if (hasFeature(plan, feature)) return { allowed: true as const, feature, requiredPlan: null, error: null };
    const requiredPlan = minimumPlanFor(feature);
    return {
        allowed: false as const,
        feature,
        requiredPlan,
        error: `Agent access to FlyPic needs the ${requiredPlan ? PLAN_LABELS[requiredPlan] : 'a higher'} plan (MCP & API access). Upgrade at flypic.ai/pricing — the embedded studio keeps working on your current plan.`,
    };
}

// ── Embedded studio ────────────────────────────────────────────────────

export async function mintEmbedTicket(principal: BearerPrincipal) {
    const ticket = randomSecret(PREFIX.embedTicket);
    await prisma.oAuthToken.create({
        data: { tokenHash: sha256Hex(ticket), kind: 'embed_ticket', grantId: principal.grantId, scopes: principal.scopes, expiresAt: inSeconds(TTL.embedTicketSec) },
    });
    return { ticket, expires_in: TTL.embedTicketSec };
}

export async function redeemEmbedTicket(input: { ticket?: unknown; client_id?: unknown; parent_origin?: unknown }) {
    const client = await getClient(input.client_id);
    if (!client) throw new OAuthError('invalid_client', 'Unknown client_id', 401);
    if (typeof input.parent_origin !== 'string' || !redirectOrigins(client.redirectUris).includes(input.parent_origin)) {
        throw new OAuthError('invalid_request', 'parent_origin is not an origin registered for this app');
    }
    if (typeof input.ticket !== 'string' || !input.ticket.startsWith(PREFIX.embedTicket)) throw new OAuthError('invalid_grant', 'Invalid embed ticket');
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256Hex(input.ticket) }, include: { grant: true } });
    if (!row || row.kind !== 'embed_ticket' || row.grant.clientId !== client.clientId) throw new OAuthError('invalid_grant', 'Invalid embed ticket');
    if (row.revokedAt || row.grant.revokedAt || row.expiresAt < now()) throw new OAuthError('invalid_grant', 'Embed ticket expired or revoked');
    const claimed = await prisma.oAuthToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now() } });
    if (claimed.count !== 1) throw new OAuthError('invalid_grant', 'Embed ticket was already used');
    const token = randomSecret(PREFIX.embed);
    await prisma.oAuthToken.create({
        data: { tokenHash: sha256Hex(token), kind: 'embed', grantId: row.grantId, scopes: row.scopes, expiresAt: inSeconds(TTL.embedSec) },
    });
    return { access_token: token, token_type: 'Bearer', expires_in: TTL.embedSec, scope: formatScopes(row.scopes), user: await accountFor(row.grant.userId) };
}

// ── Account + connected apps ───────────────────────────────────────────

export async function accountSummary(principal: BearerPrincipal) {
    const [user, keys, access] = await Promise.all([
        prisma.user.findUnique({ where: { id: principal.userId }, select: { id: true, email: true, subscriptionStatus: true, role: true } }),
        prisma.userProviderKey.findMany({ where: { userId: principal.userId, status: 'active' }, select: { provider: true, last4: true } }),
        agentAccessFor(principal.userId),
    ]);
    const plan = getUserPlan(user);
    return {
        id: principal.userId,
        email: user?.email ?? principal.email,
        plan,
        plan_label: PLAN_LABELS[plan],
        features: PLAN_FEATURES[plan],
        providers: keys.map((k) => ({ id: k.provider, last4: k.last4 })),
        agent_access: access,
        connection: { client_id: principal.clientId, client_name: principal.clientName, scopes: principal.scopes },
    };
}

export async function listGrantsForUser(userId: string) {
    const grants = await prisma.oAuthGrant.findMany({
        where: { userId, revokedAt: null },
        include: { client: true },
        orderBy: { createdAt: 'desc' },
    });
    return grants.map((g) => ({
        id: g.id,
        clientName: g.client.clientName,
        clientId: g.clientId,
        verified: g.client.verified,
        redirectHosts: redirectOrigins(g.client.redirectUris).map((o) => new URL(o).host),
        scopes: g.scopes,
        createdAt: g.createdAt.toISOString(),
        lastUsedAt: g.lastUsedAt?.toISOString() ?? null,
    }));
}

export async function revokeGrantForUser(userId: string, grantId: string): Promise<boolean> {
    const grant = await prisma.oAuthGrant.findUnique({ where: { id: grantId } });
    if (!grant || grant.userId !== userId) return false;
    await revokeGrant(grantId);
    return true;
}
