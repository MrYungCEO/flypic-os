# BYOK, plans and Higgsfield

## The model in one paragraph

FlyPic is **pure BYOK** (bring your own key). There are **no credits**: no
balances, no per-generation prices, no credit packs or top-ups. Every AI job
runs on the signed-in user's **own** provider API key, so usage is unlimited and
the provider bills the user directly. Plans sell **feature access** only
(workflows, batch, scheduling, MCP & API, premium providers, Higgsfield, more
generations at once) — never usage volume.

## How a key is chosen

`resolveProviderKey(userId, provider)` in `src/lib/byok/resolve.ts` is the single
entry point. It returns `{ key, source }`:

1. `byok` — the user's own active key for that provider (decrypted). `veo` and
   `nano_banana` also accept the user's `gemini` key.
2. `platform` — the provider's env var, then the admin `Config` row of the same
   name. Used only by platform-only surfaces (see below), never to run a
   signed-in user's job.
3. `none` — nothing configured.

A user job whose provider has no user key is refused with HTTP **428**
`{ code: 'provider_setup_required', provider, providerName, error }`
(`src/lib/byok/policy.ts`, `src/lib/byok/guard.ts`). The client turns that into
the guided provider-setup modal (`handleProviderSetupError` in
`src/hooks/useProviderReadiness.ts`).

Key rows are cached in-process for 15 seconds, so after a user removes a key
another machine may use it for up to 15 seconds.

`source` is recorded as `keySource` on `Job` and `Generation`.

### What BYOK covers

| Path | Provider key used |
| --- | --- |
| Image / text generation, prompt enhance, chat, design assistant, autopilot planner, transcription | OpenRouter |
| Video, motion transfer, upscale, background removal, workflow video nodes | Replicate |
| Background removal (fal service) | fal |
| Text-to-speech | ElevenLabs |
| Nano Banana edits, design-assistant image analysis | Gemini |
| Higgsfield models | Higgsfield |

Rules worth knowing:

- **Auxiliary steps.** Image generation falls back to Replicate when
  OpenRouter fails, and auto-upscales through Replicate. These only run if the
  user also has their own Replicate key — a user job must not spend the
  platform's balance. Without it the user gets the OpenRouter error / the
  native resolution instead.
- **Models with no BYOK path** (e.g. Atlas Cloud) cannot run on a user key and
  are therefore not available to users.
- **Platform-only surfaces** (admin tools, cron, guest generation, health
  probes) still read the platform env keys directly.
- `fal`, `flux`, `kling`, `runway`, `veo`, `hedra` are in the catalog so users
  can store keys, but only `fal` (background removal) has a code path today;
  the others take effect when a direct integration for them is added.

## Storage and crypto

- `UserProviderKey` (one row per user + provider): `encrypted`, `iv`, `authTag`,
  `last4`, `label`, `status`. `User.byokEnabled` mirrors "has any active key".
- AES-256-GCM with a fresh 96-bit IV per secret (`src/lib/byok/crypto.ts`).
- Plaintext is accepted once on `POST /api/byok/keys`, never logged, never
  returned. The UI only ever sees `•••• last4`.

## API

| Route | Purpose |
| --- | --- |
| `GET /api/byok/keys` | Catalog + the user's saved state (last4 only), BYOK status, plan |
| `GET /api/byok/status` | Per-provider readiness (`configured`, `last4`, `requiresPlan`) — booleans and last4 only |
| `POST /api/byok/keys` `{ provider, key }` | Test, encrypt and save. A key the provider rejects is not saved. |
| `DELETE /api/byok/keys` `{ provider }` | Remove a key |
| `POST /api/byok/validate` `{ provider, key? }` | Test a pasted key, or the saved one when `key` is omitted |
| `GET /api/plans/features` | The user's plan + features (drives `useFeature()`) |
| `GET /api/plans` | Plan list: `{ plans: [{ id, name, price, interval, features[], popular }] }` (no credits) |

Live key tests exist for OpenRouter, Replicate, Gemini/Veo/Nano Banana and
ElevenLabs. fal, FLUX, Kling, Runway, Hedra and Higgsfield are format checks
only (no free verification endpoint).

UI: `/app/settings/keys` ("Connect your AI"), linked from the studio sidebar as
**Connect AI**; a status banner shows on the dashboard.

## Plans and features

Tiers are the existing Whop subscription plans; the tier lives on
`User.subscriptionStatus` (set by the payments webhook). Admins get the top
tier. The matrix is `PLAN_FEATURES` in `src/lib/plans/features.ts` — edit it
there to move a feature.

| Feature | Free | Starter | Creator | Pro | Studio |
| --- | :-: | :-: | :-: | :-: | :-: |
| Unlimited generate / edit / video with your own AI keys | ✓ | ✓ | ✓ | ✓ | ✓ |
| Price per month | $0 | $9 | $29 | $59 | $149 |
| Concurrent generations (`concurrency:<n>`) | 1 | 2 | 3 | 5 | 10 |
| Run workflows (`workflows`) | – | ✓ | ✓ | ✓ | ✓ |
| Visual workflow builder (`visualWorkflows`) | – | – | ✓ | ✓ | ✓ |
| Batch generation (`batch`) | – | – | ✓ | ✓ | ✓ |
| Premium providers (`premiumProviders`) | – | – | ✓ | ✓ | ✓ |
| Scheduled workflows (`scheduledWorkflows`) | – | – | – | ✓ | ✓ |
| MCP & API tokens (`mcp`) | – | – | – | ✓ | ✓ |
| Higgsfield (`higgsfield`) | – | – | – | ✓ | ✓ |

Gating is on the feature surface only — never on how many times it is used.

- Server: `requireFeature(feature)` (`src/lib/plans/guard.ts`) returns HTTP 402
  `{ error, code: 'feature_locked', feature, plan, upgradeTo }`. Applied to the
  MCP endpoint and token creation, workflow run/save/schedule routes and server
  actions, batch generation, and premium / Higgsfield model selection.
- Client: `useFeature(feature)` (`src/hooks/useFeature.ts`) and the shared
  `FeatureUpgradeModal`, whose button goes through the existing
  `POST /api/payments/checkout` (Whop). Locked nav items show a lock badge.
- Saving a key for a gated provider is always allowed; *using* its models needs
  the plan.

## Purchase line

Whop checkout → `POST /api/payments/webhook` → `resolvePurchase(planId)`:

| Whop plan id | Result |
| --- | --- |
| `starter`, `creator`, `pro`, `studio` | `subscriptionStatus` set to that tier → features unlock |
| anything else | tier unchanged |

Credit packs / top-ups are retired: `POST /api/payments/checkout` rejects
`type: 'credit-pack'`. Plan checkout is unchanged
(`POST /api/payments/checkout { planId }` → `{ url }`).

The grant is idempotent: the payment id is claimed in `Payment.providerPaymentId`
(unique) in the same transaction that sets the tier, so a redelivered webhook
cannot grant twice. `membership.deactivated` still returns the user to `free`.

## Higgsfield

`src/lib/higgsfield-catalog.ts` is the one place models are defined (flypic id,
exact API path, type, picker name, per-model `buildInput`). `src/lib/higgsfield.ts`
is the API client. Endpoints are the model paths from the public OpenAPI spec
(https://docs.higgsfield.ai/docs/openapi.json):

| flypic id | type | endpoint |
| --- | --- | --- |
| `higgsfield/soul` | image | `/higgsfield-ai/soul/standard` |
| `higgsfield/kling-2.5-turbo-pro-t2v` | video | `/kling-video/v2.5-turbo/pro/text-to-video` |
| `higgsfield/kling-2.5-turbo-pro-i2v` | video | `/kling-video/v2.5-turbo/pro/image-to-video` |
| `higgsfield/kling-2.5-turbo-standard-i2v` | video | `/kling-video/v2.5-turbo/standard/image-to-video` |
| `higgsfield/hailuo-2.3-standard-t2v` | video | `/minimax/hailuo-2.3/standard/text-to-video` |
| `higgsfield/hailuo-2.3-standard-i2v` | video | `/minimax/hailuo-2.3/standard/image-to-video` |

Plus one model documented on its own Higgsfield model page (not in openapi.json),
kept in `HIGGSFIELD_DOC_MODELS`:

| flypic id | type | endpoint |
| --- | --- | --- |
| `higgsfield/genjutsu-motion-transfer` | video (video-to-video) | `/higgsfield/genjutsu/motion-transfer/v1.0` |

Every Higgsfield endpoint that takes a video (Genjutsu, Kling motion control,
Kling O3/Omni, Seedance, Wan, MiniMax H3, Cinema Studio) has a documented
contract in `HIGGSFIELD_VIDEO_ENDPOINTS`; see
[MOTION_TRANSFER_AND_VIDEO_INPUTS.md](./MOTION_TRANSFER_AND_VIDEO_INPUTS.md).

`npx tsx scripts/higgsfield-sync-catalog.mts` diffs the catalog against the live
spec and prints stubs for newly published endpoints. Models that are only in the
Higgsfield console (DoP, Seedance, Wan, ...) are not in the public spec and are
not shipped. Items marked `// VERIFY:` (costs, key validation) have not been
checked against a live Higgsfield account.

The models are listed in the pickers without seeding and their `AiModel` row is
created on first use; running the seed also switches off stale rows:


```
npx tsx prisma/seed-higgsfield.ts
```

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `BYOK_ENCRYPTION_KEY` | Yes | 64 hex chars (32 bytes): `openssl rand -hex 32`. Without it users cannot save keys, and so cannot run any AI job. Changing it makes stored keys unreadable (users re-enter them). |
| `HIGGSFIELD_API_KEY` | Optional | Platform Higgsfield key, `<key_id>:<key_secret>`, for platform-only surfaces. User jobs always run on the user's own Higgsfield key. |

## Deploy checklist

1. `fly secrets set BYOK_ENCRYPTION_KEY=$(openssl rand -hex 32)` (and
   `HIGGSFIELD_API_KEY=…` if wanted).
2. `npx prisma migrate deploy` (migration `20261002000000_add_byok_provider_keys`).
3. `npx tsx prisma/seed-higgsfield.ts` once the Higgsfield `// VERIFY:` items
   are confirmed.

## Tests

```
npm run test:byok
```

Covers the crypto round-trip, key resolution (byok → platform → none), the
`hasFeature` matrix, Whop plan → tier mapping, purchase effects and the
Higgsfield request mapping.
