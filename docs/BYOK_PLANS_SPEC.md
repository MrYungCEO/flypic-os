# flypic BYOK + plan-gated features + Higgsfield provider

**Branch:** `feat/byok-model` off `feat/off-vercel`, in this worktree
(`/home/bigceo/Desktop/Development/flypic-off-vercel`). Commit per phase.
Do NOT deploy (the owner deploys). No secrets in commits.

## Core principle
Plans sell **feature access**, not usage volume. **BYOK = the user supplies their
own provider API keys → unlimited usage, zero credit charge.** Platform-held keys
stay for free-trial / non-BYOK users and are credit-charged exactly as today.
The Whop purchase line stays fully functional end-to-end: buying a plan sets the
user's tier, which **unlocks features** (MCP, workflows, scheduled workflows,
batch, premium providers, higher concurrency, etc.). It must never break.

Keep BOTH models working side by side: a user with their own key for the provider
a job uses pays 0 credits and is never usage-blocked; a user on platform keys is
charged/limited as now.

## Phase 1 — BYOK data + crypto + key resolution
- `prisma/schema.prisma`: add
  `model UserProviderKey { id String @id @default(cuid()) userId String provider String
   encrypted String iv String authTag String last4 String label String? status String @default("active")
   createdAt DateTime @default(now()) updatedAt DateTime @updatedAt
   user User @relation(fields:[userId], references:[id], onDelete: Cascade)
   @@unique([userId, provider]) @@index([userId]) }` and the `userProviderKeys UserProviderKey[]` back-relation on `User`. Add `byokEnabled Boolean @default(false)` on User (convenience flag kept in sync when they save/remove keys). Create a Prisma migration.
- `src/lib/byok/crypto.ts`: AES-256-GCM using `BYOK_ENCRYPTION_KEY` (64-hex = 32 bytes). `encryptSecret(plain) -> {encrypted, iv, authTag}`, `decryptSecret(...) -> plain`. Throw clearly if the env key is missing/wrong length. Unit-test a round-trip.
- `src/lib/byok/providers.ts`: the **provider catalog** — one entry per provider with: `id`, display `name`, `envVar` (platform fallback), what it `powers`, a `getKeyUrl` ("where do I get this key"), key `prefix`/format hint, and a `validate(key)` that makes a cheap live call (or a documented stub if none is free). Providers: `openrouter`, `replicate`, `gemini`, `elevenlabs`, `fal`, `flux`, `kling`, `runway`, `veo`, `hedra`, `nano_banana`, and the new `higgsfield`.
- `src/lib/byok/resolve.ts`: `resolveProviderKey(userId, provider) -> { key: string|null, source: 'byok'|'platform'|'none' }`. Returns the user's decrypted active key if present, else the platform env var, else none. Central — every provider call goes through it.

## Phase 2 — Wire resolution into every provider lib
Thread `userId` through the generation path (queue job already carries the user —
confirm and pass it down). Replace direct `process.env.<PROVIDER>` reads in:
`src/lib/replicate.ts`, `src/lib/nano-banana-pro.ts`, `src/lib/openrouter.ts`,
`src/lib/elevenlabs.ts` (its admin-Config key becomes the platform fallback — keep
that), `src/lib/ai-generation.ts`, `src/lib/design-agent/*`, and the new higgsfield
client — each resolves the per-user key via `resolveProviderKey`, falling back to
platform. Record the resolved `source` on the job/UsageLog.

## Phase 3 — Credit bypass under BYOK
In the charge/limit path (`src/lib/credits/*`, `src/lib/queue/enqueue.ts`, worker,
and the `credits <= 0` / "Insufficient credits" guards in the generate /
motion-transfer / tts routes): if the key used for the job is `source === 'byok'`,
charge **0** credits and do **not** block on balance or plan usage caps. If
`platform`, charge and gate exactly as today. Persist `keySource` on the generation
/ UsageLog so analytics can separate BYOK vs platform usage.

## Phase 4 — Higgsfield provider (proper integration)
- First `grep -ri higgsfield` — integrate cleanly if any stub exists.
- `src/lib/higgsfield.ts`: a typed client. Put base URL + endpoints + model ids in
  one `HIGGSFIELD` config constant at the top so they're trivial to correct. Auth via
  the resolved key (BYOK or `HIGGSFIELD_API_KEY` platform fallback). Support its
  image/video generation; map request/response to flypic's `GenerationParams` shape
  and the existing job/polling flow (mirror `replicate.ts`).
- Register Higgsfield in the model/provider registries: `src/lib/design-agent/model-registry.ts`,
  `src/lib/credits/model-pricing.ts` (pricing for platform-key users), any `AiModel`
  seed, and the generation router so a Higgsfield model is selectable and routes to the
  new client. Add it to the BYOK provider catalog (Phase 1) with its `getKeyUrl`.
- Document `HIGGSFIELD_API_KEY` in `docs/VERCEL_MIGRATION.md`/env docs. If an endpoint
  detail is uncertain, implement against the documented Higgsfield API shape and leave
  a clear `// VERIFY:` comment — do not block the build on it.

## Phase 5 — Plan → feature gating (gate features, not usage)
- `src/lib/plans/features.ts`: define the tiers aligned to the EXISTING Whop plans
  (read `src/app/api/plans/route.ts`, the Plan models, `src/lib/billingUtils.ts`,
  `payments/webhook` — do not invent plan ids). Export `PLAN_FEATURES: Record<tier, Feature[]>`
  where features include at least: `mcp`, `workflows`, `scheduledWorkflows`, `batch`,
  `premiumProviders`, `higgsfield`, `concurrency:<n>`, `visualWorkflows`. Export
  `getUserPlan(user)`, `hasFeature(plan, feature)`.
- Server guard `src/lib/plans/guard.ts`: `requireFeature(feature)` → 402/403 JSON
  `{ error, upgradeTo }`. Apply to the MCP endpoints, workflow + scheduled-workflow
  routes, batch, and Higgsfield/premium-provider selection. **Gating is on the feature
  surface, not on how many times a BYOK user runs it.**
- Client: `useFeature(feature)` hook + a reusable **upgrade modal** ("X needs the N
  plan") whose CTA calls the existing Whop checkout. Lock icons on gated nav/actions.

## Phase 6 — Beginner-friendly, assisted BYOK UI
- A "Connect your AI" page/section (e.g. `/app/settings/keys` or an onboarding step).
  Per provider: a card with name, "what this powers", a **"Get your key →"** link, a
  paste field, a **Test** button that calls a new `POST /api/byok/validate` (runs the
  catalog `validate`), clear success/fail, and a saved state showing `•••• last4` + a
  Remove button. CRUD via `POST/DELETE /api/byok/keys` (encrypt on save; never return
  the plaintext).
- A clear **status banner**: "You're on BYOK — unlimited generations with your own
  keys" when any key is set; otherwise show the free-credit balance and a nudge.
- A **recommended minimal setup** callout (e.g. "Add OpenRouter to unlock most
  features in one step"). Keep copy friendly and non-technical; no jargon.

## Phase 7 — Keep the purchase line e2e + verify
- Confirm Whop checkout → `payments/webhook` → sets `user.planId`/tier → features
  unlock. Make the webhook idempotent; map every Whop plan id to a tier in
  `PLAN_FEATURES`. Do not break any existing credit top-up purchase if one exists.
- Verify: `npx tsc --noEmit` clean; `pnpm build` (next build) green; unit tests for
  crypto round-trip, resolve fallback (byok→platform→none), `hasFeature` map, and
  webhook plan→tier mapping. Add a short `docs/BYOK.md` explaining the model, the env
  vars (`BYOK_ENCRYPTION_KEY`, `HIGGSFIELD_API_KEY`), and the plan/feature matrix.
- Report: branch, commits per phase, files touched, test output, any `// VERIFY:`
  items (esp. Higgsfield endpoints), and the exact new env vars the owner must set on
  Fly before deploy.
