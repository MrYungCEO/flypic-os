# Error Monitoring with Sentry

FlyPic uses [Sentry](https://sentry.io) for error tracking and performance monitoring across the Next.js client, server (Node API routes), and edge runtimes. This doc covers how the integration is wired, how to configure environments, and how to respond when an alert fires.

The system has two tiers:

1. **Sentry** — canonical error store, stack traces, perf spans, replays, source maps.
2. **In-app dashboard** (`/admin/monitoring`) — Postgres-backed mirror of captured errors so admins can browse, group, and alert without Sentry API access. Powered by the `ErrorEvent` / `MonitorAlert` tables and the `/api/cron/monitor-alerts` evaluator.

---

## 1. Architecture

The integration spans four files and a helper library:

| File                                  | Role                                                                 |
| :------------------------------------ | :------------------------------------------------------------------- |
| `sentry.client.config.ts`             | Browser SDK init (replay, tracing, extension-noise filter).          |
| `sentry.server.config.ts`             | Node runtime SDK init (API routes, server components, actions).      |
| `sentry.edge.config.ts`               | Edge runtime SDK init (middleware, edge routes).                     |
| `instrumentation.ts`                  | Next.js hook that loads the right config per runtime + `onRequestError`. |
| `src/lib/monitoring/sentry.ts`        | **Primary app surface** — typed wrappers all app code should use.    |
| `src/lib/monitoring/event-log.ts`     | Persists every captured error to Postgres (`ErrorEvent`). Best-effort; never throws. |
| `src/lib/monitoring/health.ts`        | API health probes used by `/admin/monitoring` and `/api/admin/monitoring/health`. |
| `src/lib/monitoring/dashboard.ts`     | Aggregates `ErrorEvent` into the data shape consumed by the dashboard UI. |
| `src/lib/monitoring/alerts.ts`        | Threshold-based alert evaluator + notifier (email + Slack).          |
| `src/app/admin/monitoring/page.tsx`   | Admin dashboard route.                                               |
| `src/components/admin/MonitoringDashboard.tsx` | Dashboard UI: stats, timeline, surfaces, top issues, recent feed. |
| `src/app/api/health/route.ts`         | Public liveness probe (GET + HEAD) used by uptime monitors.          |
| `src/app/api/cron/monitor-alerts/route.ts` | Vercel cron target — runs the alert evaluator every 3 min.     |
| `src/app/error.tsx`                   | App-router segment error boundary.                                   |
| `src/app/global-error.tsx`            | Root error boundary (catches errors in the root layout).             |

`next.config.ts` is wrapped with `withSentryConfig` so source maps are uploaded on builds that have `SENTRY_AUTH_TOKEN` set (usually Vercel / CI).

Client tunnel route `/monitoring` is used to bypass ad-blockers that block requests to `*.sentry.io`.

---

## 2. Environment variables

Set these in `.env.local` for dev and in your hosting provider (Vercel) for each target environment.

### Public (safe for the browser)

| Variable                           | Required            | Notes                                                                  |
| :--------------------------------- | :------------------ | :--------------------------------------------------------------------- |
| `NEXT_PUBLIC_SENTRY_DSN`           | **Yes (prod)**      | DSN from your Sentry project. `https://<hash>@o123.ingest.sentry.io/...` |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT`   | Optional            | Override for the client `environment` tag. Defaults to `NEXT_PUBLIC_VERCEL_ENV` or `NODE_ENV`. |
| `NEXT_PUBLIC_SENTRY_RELEASE`       | Optional (Vercel auto-sets via build)  | Release slug used for source-map matching.        |

### Server-only

| Variable                         | Required            | Notes                                                                                        |
| :------------------------------- | :------------------ | :------------------------------------------------------------------------------------------- |
| `SENTRY_DSN`                     | Falls back to `NEXT_PUBLIC_SENTRY_DSN` | Usually the same value.                                             |
| `SENTRY_ENVIRONMENT`             | Optional            | Override for server env tag. Defaults to `VERCEL_ENV` or `NODE_ENV`.                          |
| `SENTRY_TRACES_SAMPLE_RATE`      | Optional            | `0.0`–`1.0`. Defaults: prod `0.2`, dev `1.0`.                                                |
| `SENTRY_PROFILES_SAMPLE_RATE`    | Optional            | `0.0`–`1.0`. Defaults: prod `0.1`, dev `0.5`.                                                |
| `SENTRY_ORG`                     | Build only          | e.g. `flypic`.                                                                               |
| `SENTRY_PROJECT`                 | Build only          | e.g. `flypic-web`.                                                                           |
| `SENTRY_AUTH_TOKEN`              | Build only (CI)     | Token with `project:write` scope. Enables source-map upload. Omitted → upload skipped.       |
| `SENTRY_DEBUG`                   | Optional            | Set to `1` to print SDK init logs during dev.                                                |
| `ALERT_EMAIL_TO`                 | Optional            | Destination address for automated alert emails. Falls back to `ADMIN_EMAIL` then bootstrap admin. |
| `SLACK_ALERT_WEBHOOK_URL`        | Optional            | Incoming webhook URL — alerts post to this channel in addition to email when set.             |

### Recommended values per environment

| Environment | DSN  | Traces rate | Profiles rate | Upload source maps |
| :---------- | :--- | :---------- | :------------ | :----------------- |
| `development` | same | 1.0 (on) | 0.5 | No (`SENTRY_AUTH_TOKEN` unset) |
| `preview` / `staging` | same | 0.5 | 0.2 | Yes |
| `production` | same | 0.2 | 0.1 | Yes |

> **Tip:** in Vercel set the Sentry env vars once at the project level, then override `SENTRY_TRACES_SAMPLE_RATE` per environment.

---

## 3. How to capture errors in app code

**Never use a bare `console.error` for anything that represents a real failure.** Use the wrappers in `src/lib/monitoring/sentry.ts`:

```ts
import {
  captureException,
  captureGenerationFailure,
  captureWebhookFailure,
  captureExternalApiFailure,
  withGenerationSpan,
  withSpan,
  fireAndForget,
  setUserContext,
  addBreadcrumb,
} from '@/lib/monitoring/sentry';
```

### Capture an arbitrary error

```ts
try {
  await riskyThing();
} catch (err) {
  captureException(err, {
    surface: 'billing.refund',
    userId,
    tags: { plan: 'pro' },
    extras: { reservedCredits },
  });
  // still return a response to the user
}
```

### Capture a generation failure (tags model, action, provider)

```ts
captureGenerationFailure(err, {
  userId,
  model: 'black-forest-labs/flux-1.1-pro',
  action: 'generate',
  provider: 'replicate',
  prompt,
});
```

### Capture a webhook failure (tags by provider + event type)

```ts
captureWebhookFailure('stripe', err, {
  eventType: event.type,
  eventId: event.id,
});
```

### Track performance of a slow operation

```ts
const result = await withGenerationSpan(
  { action: 'motion-transfer', model: MODEL_KEY, provider: 'replicate', userId },
  () => runGeneration()
);
```

### Replace silent `.catch(() => {})`

```ts
// Before:
logPlatformEvent(...).catch(() => {});

// After:
fireAndForget(logPlatformEvent(...), { surface: 'audit.log', userId });
```

---

## 4. What's already instrumented

| Surface                                            | File                                                               |
| :------------------------------------------------- | :----------------------------------------------------------------- |
| Image/video generation                             | `src/app/api/generate/route.ts`, `src/lib/ai-generation.ts`        |
| Motion transfer (Kling)                            | `src/app/api/motion-transfer/route.ts`                             |
| OpenRouter API failures                            | `src/lib/ai-generation.ts`                                         |
| Replicate upscale failures                         | `src/lib/ai-generation.ts` (`autoUpscale`)                         |
| Stripe webhook                                     | `src/app/api/stripe/webhook/route.ts`                              |
| Unified payments webhook (Whop + Stripe + others)  | `src/app/api/payments/webhook/route.ts`                            |
| Clerk webhook                                      | `src/app/api/webhooks/clerk/route.ts`                              |
| Telegram design-agent webhook                      | `src/app/api/telegram/design-agent/webhook/route.ts`               |
| Credit refund failures                             | `src/app/api/motion-transfer/route.ts` (marked `fatal`)            |
| React render errors                                | `src/app/error.tsx`, `src/app/global-error.tsx`                    |
| RSC / Server Component errors                      | `instrumentation.ts` → `onRequestError`                            |

When adding a new API route, webhook, or external integration, import the appropriate helper and wrap the failure path before shipping.

---

## 5. Recommended alert rules

Two layers: the in-app evaluator (below) runs on a cron and persists open alerts to `MonitorAlert`. Configure additional Sentry → Alerts → Create Alert rules for anything that needs Sentry-native filtering (replays, perf). The tags are set automatically by the helpers in `src/lib/monitoring/sentry.ts`.

### In-app alert evaluator (`src/lib/monitoring/alerts.ts`)

| Rule key                       | Severity  | Window  | Threshold | Surface filter             |
| :----------------------------- | :-------- | :------ | --------: | :------------------------- |
| `webhook.stripe.failing`       | critical  | 10 min  |         3 | `webhook.stripe`           |
| `webhook.payments.failing`     | critical  | 10 min  |         3 | `webhook.payments`         |
| `webhook.clerk.failing`        | critical  | 15 min  |         3 | `webhook.clerk`            |
| `billing.refund.fatal`         | critical  | 60 min  |         1 | `billing.refund` (level=fatal) |
| `generation.spike`             | warning   | 10 min  |        10 | `generation`               |
| `external.replicate`           | warning   | 5 min   |        10 | `external.replicate`       |
| `external.openrouter`          | warning   | 5 min   |        10 | `external.openrouter`      |
| `global.spike`                 | warning   | 5 min   |        50 | (all)                      |

Edit the `ALERT_RULES` array in `src/lib/monitoring/alerts.ts` to tune. Alerts re-notify every 30 minutes while still triggering and close automatically when the condition clears.

### Sentry-native rules (optional — richer filtering)

### Critical (page on-call)

| Name                              | Condition                                                                                 | Action                        |
| :-------------------------------- | :---------------------------------------------------------------------------------------- | :---------------------------- |
| **Payment webhook failing**       | `surface:webhook.stripe` OR `surface:webhook.payments` — `>2 events / 10 min`             | Email + Slack `#alerts-prod`  |
| **Refund failed (user paid, no service)** | `surface:billing.refund` — `any new event`                                         | Email + Slack + PagerDuty     |
| **Clerk signup webhook failing**  | `surface:webhook.clerk` — `>3 events / 15 min`                                            | Email + Slack `#alerts-prod`  |
| **Generation provider down**      | `surface:external.openrouter` OR `surface:external.replicate` — `>10 events / 5 min`      | Slack `#alerts-prod`          |
| **Global error spike**            | `environment:production event.count > 50 / 5 min`                                         | Slack `#alerts-prod`          |

### Warning (async follow-up)

| Name                              | Condition                                                          | Action                   |
| :-------------------------------- | :----------------------------------------------------------------- | :----------------------- |
| **Individual generation failure** | `surface:generation` — `>5 events / 10 min for same model tag`     | Slack `#alerts-warn`     |
| **Slow generation**               | Performance: `op:ai.generation` p95 > 90s                          | Slack `#alerts-warn`     |
| **Telegram webhook degraded**     | `surface:webhook.telegram` — `>5 events / 30 min`                  | Email `eng@flypic.ai`    |
| **Audit log failing**             | `surface:audit.log` — `>20 events / 1 hour`                        | Slack `#alerts-warn`     |

### Performance dashboards to create

1. **Generation p50/p95 latency by model** — Sentry Dashboards → add widget, group by tag `generation.model`, op `ai.generation`.
2. **Webhook processing latency by provider** — group by `webhook.provider`.
3. **Error rate per surface** — issues grouped by `surface` tag.

### In-app dashboard

`/admin/monitoring` ships with:
- System health banner + per-provider health cards (DB, Replicate, OpenRouter, Sentry, web).
- Rolling counts (5 min / 1 hour / 24 hour window) and a time-series timeline.
- Errors grouped by surface, provider, level.
- Top issues (grouped by fingerprint) with first/last-seen and affected user counts.
- Dedicated generation-failure and webhook-failure breakdowns.
- Live acknowledge / resolve for open `MonitorAlert` rows.
- Optional auto-refresh (30-second tick).

---

## 6. Runbook: responding to an alert

### 6.1 Triage (first 5 minutes)

1. Open the Sentry issue from the alert link.
2. Check **tags** — `surface`, `user_id`, `generation.model`, `webhook.provider` etc. tell you the blast radius.
3. Check **Events** — how many users? Is it growing? Is it one model / provider / user?
4. Check **Breadcrumbs / Spans** — what happened right before the throw?
5. Decide severity:
   - Single user, recoverable → warning, file ticket, continue.
   - Multiple users, payment/refund path → **page on-call**.
   - External provider (OpenRouter/Replicate) returning errors → check provider status page, decide whether to fail the affected feature gracefully.

### 6.2 Common runbooks

**Stripe / payments webhook failures**
- Signature verification failures → check `STRIPE_WEBHOOK_SECRET` matches the endpoint in Stripe dashboard.
- Handler errors → look at the `extras.raw` / event payload; usually a schema change in a provider field.
- If webhooks are queuing up in Stripe, fix and then replay via Stripe dashboard.

**`surface:billing.refund` fatal**
- User paid via motion-transfer and generation failed, but we also failed to refund credits.
- Look at `extras.reservedCredits` and `user_id`, then manually credit the user in the admin panel.
- Then investigate the original cause in `extras.originalError`.

**`surface:external.openrouter` spike**
- Check [openrouter.ai/status](https://openrouter.ai/status).
- If provider is down, consider temporarily removing affected models from the UI (edit `prisma.config` or `AiModel` rows).

**`surface:webhook.clerk` signature verification**
- `CLERK_WEBHOOK_SECRET` mismatch or rotated. Re-copy from Clerk Dashboard → Webhooks.

**React render error (`global-error.tsx` / `error.tsx`)**
- Source maps should resolve the stack trace to real file paths. If they don't, the release-name match failed — verify `SENTRY_RELEASE` and source-map upload ran in the build (check Sentry project → Settings → Releases).

### 6.3 Resolve

Once fixed:
1. Mark the issue **Resolved** in Sentry (or `Resolved in next release` if it depends on a deploy).
2. Add a one-line postmortem in `docs/INCIDENTS.md` (create if missing) for anything that hit customers.
3. If the alert rule was noisy or missed the real issue, tune it and note why.

---

## 7. Local testing

Quick smoke test after env vars are set:

```bash
# In one terminal
npm run dev

# In another
curl -X POST http://localhost:3000/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"__force_error__"}'
```

You should see the error in your Sentry project within ~30 seconds, tagged with `surface:api.generate`.

To verify the client SDK, add this temporarily to any client component and click it:

```tsx
<button onClick={() => { throw new Error('client test'); }}>Test Sentry</button>
```

---

## 8. PII and data hygiene

- `sendDefaultPii: false` is set on the server — we attach user id/email explicitly via `setUserContext` only after auth.
- Prompts are truncated to 500 chars in `captureGenerationFailure` so long user text doesn't bloat the Sentry payload.
- Webhook raw bodies are **not** captured by default — add to `extras` only when needed for debugging.
- Source maps are uploaded but `hideSourceMaps: true` keeps them out of the public bundle.

---

## 9. Changing sample rates without a redeploy

Traces and profiles sampling can be changed at runtime by updating the env var in Vercel and redeploying just the affected env — no code change needed. For emergency cost control (Sentry quota spike), set `SENTRY_TRACES_SAMPLE_RATE=0` in prod; error capture continues but perf spans stop.
