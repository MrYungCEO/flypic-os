# FlyPic as an OAuth server for InfiniBot ("Connect FlyPic")

Branch `feat/infinibot-oauth` turns flypic.ai into an OAuth 2.1 authorization server for connected apps. The first of these is InfiniBot's FlyPic plugin (`extensions/flypic` in InfiniBot). Users click **Connect FlyPic**, sign in with Clerk, approve a consent screen, and are sent back to their gateway. From then on InfiniBot can:

- frame flypic.ai's own studio and library (`/embed`) inside InfiniBot, 1:1
- call the same API routes the studio uses, on behalf of that user, limited to the granted scopes

BYOK is unchanged: every generation runs on the FlyPic user's own provider keys, through the same route handlers as flypic.ai.

## Endpoints

| Endpoint | What |
| --- | --- |
| `GET /.well-known/oauth-authorization-server` | RFC 8414 metadata |
| `POST /api/oauth/register` | RFC 7591 dynamic client registration (JSON). Public clients only (`token_endpoint_auth_method: "none"`), 1–5 redirect URIs, rate-limited to 20/hour per IP |
| `GET /oauth/authorize` | consent page: `response_type=code`, `client_id`, `redirect_uri` (exact match), `scope`, `state` (8–500 chars), `code_challenge` + `code_challenge_method=S256` (required) |
| `POST /api/oauth/authorize` | the consent form's decision (same-origin only; signed, user-bound, 10-minute payload) |
| `POST /api/oauth/token` | `authorization_code` (+ `code_verifier`) and `refresh_token`; form or JSON; `Cache-Control: no-store` |
| `POST /api/oauth/revoke` | RFC 7009. A refresh token revokes the whole connection; unknown tokens return 200 |
| `GET /api/oauth/me` | scope `account:read`: email, plan, features, connected providers (id + last4), `agent_access`, connection |
| `POST /api/oauth/embed/ticket` | Bearer access token + `parent_origin` (+ `view`) → single-use 60 s `ticket` and the signed `embed_url` |
| `POST /api/oauth/embed/session` | called by `/embed` itself: ticket → 15-minute embed session token |
| `GET /api/oauth/grants`, `DELETE /api/oauth/grants/:id` | Settings › Connected apps (Clerk session only, never a bearer token) |
| `GET /embed?view=studio\|video\|feed&ctx=…#ticket=…` | the framed studio/library |

Codes live 60 s and are single use. Replaying a code revokes what it issued. Access tokens live 1 hour. Refresh tokens live 30 days and rotate on every use; reusing a rotated refresh token revokes the whole grant. Every secret is stored as a sha256 hash: codes, access/refresh/embed tokens, tickets.

## Scopes → existing routes

Bearer tokens only reach routes listed in `BEARER_ROUTE_RULES` (`src/lib/oauth/scopes.ts`). `middleware.ts` looks the request up there, drops any spoofed `x-flypic-oauth-scope` header, and forwards the required scope. `src/lib/auth/request-auth.ts` provides drop-in `auth()` / `currentUser()` functions that accept a bearer only when its scope covers that route. The route handlers themselves are unchanged apart from that one import, so the logic isn't forked.

| Scope | Routes |
| --- | --- |
| `generate` | `POST /api/generate`, `POST /api/video`, `/api/motion-transfer`, `POST /api/upscale`, `POST /api/bg-remove`, `POST /api/remove-background`, `POST /api/upload`, `POST /api/upload/token`, `GET /api/jobs/:id`, `POST /api/queue/drain`, `GET /api/models`, `/api/prompt-templates`, `/api/characters(/image)` |
| `library:read` | `GET /api/generations/history`, `GET /api/generations/search`, `GET /api/generations/:id`, `GET /api/community/like` |
| `library:write` | `DELETE /api/generations/:id`, `POST /api/generations/delete-batch`, `POST /api/community/like` |
| `account:read` | `GET /api/byok/status`, `GET /api/plans/features`, `GET /api/oauth/me` |

Everything else stays Clerk-session only: provider-key management (`/api/byok/keys`), billing, admin, user deletion and connected-apps management.

**Plan gate.** An agent/API access token also needs the plan feature in `FLYPIC_OAUTH_AGENT_FEATURE`. The default is `mcp` ("MCP & API access", Pro and Studio), the same gate as API tokens and `/api/mcp`. Without it the routes answer 401, and `/api/oauth/me` explains why (`agent_access.error`). Set it to `none` to turn the gate off. Embed sessions are not gated, because the embed is flypic.ai itself; routes still apply their own plan gates, exactly as on flypic.ai.

## Client registration and the redirect-URI decision

InfiniBot is self-hosted. Each gateway lives on its own origin: `localhost`, a LAN IP, a Tailscale name or a public domain. A single pre-registered client can't list them all, and wildcard redirects are unsafe. So:

- **Each install registers itself** (RFC 7591) with its exact callback, `<origin>/plugins/flypic/oauth/callback`, and `/oauth/authorize` accepts only an exact string match. Unknown clients and unregistered redirect URIs are shown as an error on FlyPic and never redirected, so this can't become an open redirect.
- **Allowed redirect URIs** (`src/lib/oauth/redirect.ts`): `https://` on any host, or `http://` only on hosts that can't be reached from the public internet: `localhost`, `127/8`, `::1`, `10/8`, `172.16/12`, `192.168/16`, `100.64/10` (Tailscale), `*.local`, `*.lan`, `*.internal`, `*.home.arpa`, `*.ts.net` and single-label names. Rejected: custom schemes, public http, fragments, userinfo and wildcards. Clients with `software_id: "infinibot"` must also use the plugin's callback path.
- **Why this is acceptable:**
  - Codes are bound to the client's PKCE verifier (S256 only), single use and valid for 60 s, so a code seen on a LAN or in a log can't be redeemed.
  - The consent page always shows the redirect host and, for self-registered clients, an "only continue if you started this from your own InfiniBot" warning. That is the defence against a look-alike client registered by someone else.
  - The consent page can't be framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY`).
  - The consent POST must be same-origin and carry a payload signed for the signed-in user.
  - `iss` is returned on the redirect (RFC 9207), and the plugin checks it.
- An admin can set `OAuthClient.verified = true` for first-party clients to swap the warning for a "Verified app" badge.

## Embedded studio (`/embed`)

- The gateway asks for `POST /api/oauth/embed/ticket` with its own page origin as `parent_origin`. That origin must be the origin of one of the client's registered redirect URIs. FlyPic returns a ticket and an `embed_url` whose `ctx` is HMAC-signed `{client, parent origin, 12 h expiry}`.
- `middleware.ts` verifies `ctx` and answers `/embed` with `Content-Security-Policy: frame-ancestors <that origin>`. Without a valid ctx the answer is `'none'`.
- The page reads `#ticket=…` (fragments never reach server logs), clears it, and redeems the ticket for a 15-minute embed token held only in memory. It then patches `fetch` so same-origin `/api/*` calls carry the bearer. No third-party cookies are needed, so it works in Safari and in Chrome with third-party cookies blocked.
- It renders the same `UnifiedStudio` and `HistoryPage` components as `/app`:
  - `useStudioUser` and `StaticAuthRequiredProvider` stand in for Clerk's hooks.
  - `HistoryPage` gained an optional `onQuickAction` (reuse in the studio). flypic.ai's own history page doesn't pass it, so it's unchanged.
  - `UnifiedStudio` gained an optional one-shot `initialAction`.
- Provider-key setup and plan upgrades open flypic.ai in a new tab (they need the user's own session). The cookie banner is hidden on `/embed`.
- postMessage protocol (only with the ctx parent origin):
  - parent → embed: `flypic:ticket`, `flypic:navigate`
  - embed → parent: `flypic:ready`, `flypic:need-ticket`, `flypic:view`, `flypic:generated`, `flypic:error`

## Settings › Connected apps

A new section in `SettingsPage` (`src/components/settings/ConnectedAppsSection.tsx`) lists active grants: app name, redirect host, scopes, connected and last-used dates. **Disconnect** revokes the grant and every token immediately.

## Environment variables

| Var | Required | Notes |
| --- | --- | --- |
| `OAUTH_SIGNING_SECRET` | recommended | HMAC key for consent payloads and embed `ctx`. If unset, it is derived from `CLERK_SECRET_KEY`, so no new secret is strictly needed. Rotating it invalidates open consent screens and embed URLs only. |
| `OAUTH_ISSUER` | no | defaults to `NEXT_PUBLIC_APP_URL` (`https://flypic.ai`) |
| `FLYPIC_OAUTH_AGENT_FEATURE` | no | plan feature agent tokens need (default `mcp`; `none` disables the gate) |
| `FLYPIC_OAUTH_TEST_AUTH` | **never in prod** | `1` makes `next dev` accept a `flypic_test_user` cookie on the consent screen, for the e2e and screenshots. It is inert when `NODE_ENV=production`. |

## Database

Migration `prisma/migrations/20261003000000_add_oauth` adds `OAuthClient`, `OAuthGrant`, `OAuthAuthorizationCode` and `OAuthToken`. It is additive: new tables only, plus foreign keys to `User` with `ON DELETE CASCADE`.

## Tests

- `npm run test:oauth`
  - redirect, scope, PKCE and signing policy (pure)
  - the full DB flow: registration, authorize errors, code exchange (PKCE / redirect / client / single use / expiry), refresh rotation + reuse detection, revoke, connected apps, plan gate, embed tickets. Needs `FLYPIC_OAUTH_TEST_DB=1` and a throwaway local `DATABASE_URL`.
- `npm run test:oauth:e2e` runs 36 HTTP checks against a local `next dev` started with `FLYPIC_OAUTH_TEST_AUTH=1`: consent page, signed-out redirect, cross-site POST refused, deny, token exchange, bearer calls into the existing routes, the BYOK refusal passthrough, a spoofed scope header ignored, the plan gate, embed framing headers and session, rotation, reuse, and revoke.

Local database: `docker run -d --name flypic-oauth-pg -e POSTGRES_USER=flypic -e POSTGRES_PASSWORD=flypic -e POSTGRES_DB=flypic_oauth -p 127.0.0.1:55433:5432 postgres:16-alpine`, then `npx prisma migrate deploy && npx prisma db push --skip-generate`. The `db push` is needed because the migration history predates part of the schema.

## Deploy checklist (owner)

FlyPic goes first: the InfiniBot plugin needs these endpoints live before anyone clicks Connect.

1. **Review + merge** `feat/infinibot-oauth`. It is based on `54b6a59`, which is what runs on flypic.ai (Fly release v15).
2. **Database migration** (production Neon/Postgres, from a checkout with `DATABASE_URL` / `DIRECT_URL`):
   - `npx prisma migrate status`. If only `20261003000000_add_oauth` is pending, run `npx prisma migrate deploy`.
   - If the history isn't in sync (the schema was `db push`ed), apply just this file instead: `npx prisma db execute --file prisma/migrations/20261003000000_add_oauth/migration.sql --schema prisma/schema.prisma`, then `npx prisma migrate resolve --applied 20261003000000_add_oauth`.
3. **Secret** (optional but recommended): `fly secrets set OAUTH_SIGNING_SECRET=$(openssl rand -hex 32) -a flypic-web --stage`.
4. **Build with the PROD values.** Never use `../flypic/.env.local`: it now holds the dev Clerk key, and a build with it 500s every request.
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = the `pk_live_…` from `../flypic/.env.local.bak-prod-clerk`
   - `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up`, `NEXT_PUBLIC_APP_URL=https://flypic.ai`, `NEXT_PUBLIC_SITE_URL=https://flypic.ai` (from `deploy/fly/fly.toml`)
   - `S3_PUBLIC_BASE_URL=https://flypic-media.fly.storage.tigris.dev`
   - Then run:

   ```bash
   fly deploy -c deploy/fly/fly.toml -a flypic-web --remote-only \
     --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_… \
     --build-arg NEXT_PUBLIC_APP_URL=https://flypic.ai --build-arg NEXT_PUBLIC_SITE_URL=https://flypic.ai \
     --build-arg NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in --build-arg NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up \
     --build-arg S3_PUBLIC_BASE_URL=https://flypic-media.fly.storage.tigris.dev
   ```
5. **Verify on prod (read-only):**
   - `/sign-in` chunks contain `pk_live_`
   - `GET https://flypic.ai/.well-known/oauth-authorization-server` returns the metadata
   - `GET https://flypic.ai/oauth/authorize?client_id=fpc_x&redirect_uri=x` shows "This connection link isn't valid" and does not redirect
   - `/embed` without `ctx` responds with `frame-ancestors 'none'`
   - `/app` and generation still work signed in
6. **Rollback:** redeploy the previous image (`fly releases -a flypic-web`, then `fly deploy --image <v15 image>`). The new tables can stay; nothing reads them without this code.
7. **Then InfiniBot:** merge `feat/flypic-plugin-1to1`, build (`pnpm build && pnpm -C ui build`), and restart the gateway. On the FlyPic page click **Connect FlyPic**. Agents that should use FlyPic need the `flypic_*` tools in their allowlist.

## Files

- `prisma/schema.prisma`, `prisma/migrations/20261003000000_add_oauth/`
- `src/lib/oauth/{scopes,redirect,crypto,embed-context,store,http,session-user}.ts`, `src/lib/oauth/__tests__/`
- `src/lib/auth/request-auth.ts` (bearer-aware `auth()` / `currentUser()`)
- `src/middleware.ts` (scope forwarding, `/oauth` + `/embed` public, frame headers)
- `src/app/.well-known/oauth-authorization-server/route.ts`, `src/app/api/oauth/**`, `src/app/oauth/authorize/page.tsx`
- `src/app/embed/{page,EmbedClient,EmbedHosts}.tsx`, `src/lib/embed/EmbedSession.tsx`, `src/hooks/useStudioUser.ts`
- `src/components/settings/ConnectedAppsSection.tsx`, plus small additive props on `UnifiedStudio`, `HistoryPage`, `AuthRequiredContext` and `CookieConsent`
- `src/app/sign-in/[[...sign-in]]/page.tsx`: returns to `/oauth/authorize?…` after sign-in (same-origin consent URLs only)
- `scripts/oauth-e2e.mts`
