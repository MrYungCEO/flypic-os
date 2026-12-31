# Managing Environment Variables

This document provides a comprehensive guide to the environment variables used in the `nanocanvas-workflow_builder` project.

## 1. Quick Setup & Rules
-   **File Location:** `.env` (in the project root).
-   **Syntax:** `KEY="Value"` (No spaces around `=`, quotes recommended).
-   **Application:** Restart the server (`Ctrl+C`, then `npm run dev`) after ANY change.
-   **Security:**
    -   `NEXT_PUBLIC_...`: exposed to the browser. **Safe data only.**
    -   (No Prefix): Server-side only. **Secrets go here.**

---

## 2. Variable Reference

### 🗄️ Database (Neon / Prisma)
Used to connect the Next.js application to your PostgreSQL database hosted on Neon.

| Variable | Description | Where to Get It |
| :--- | :--- | :--- |
| `DATABASE_URL` | The main connection string for your database. It uses the connection pooler for better performance in serverless environments. | **Neon Dashboard:** Project Settings > Connection Details > Connection String (Pooled). |
| `DIRECT_URL` | A direct connection string to the database, bypassing the pooler. Required for running Prisma migrations. | **Neon Dashboard:** Project Settings > Connection Details > Connection String (Direct). |
| `DATABASE_URL_UNPOOLED` | Often an alias for `DIRECT_URL` in some configurations. Same as above. | **Neon Dashboard:** Same as `DIRECT_URL`. |

**Why it's needed:** Without these, the app cannot fetch or save any data (users, workflows, etc.).

### 🔐 Authentication (Clerk)
Used for user management, sign-ups, and sign-ins.

| Variable | Description | Where to Get It |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | The public identifier for your Clerk application. Safe for the browser. | **Clerk Dashboard:** API Keys > Publishable Key. |
| `CLERK_SECRET_KEY` | The secret key used by the server to verify sessions and manage users. **Keep private.** | **Clerk Dashboard:** API Keys > Secret Key. |

**Why it's needed:** Handles the logic for "Sign In with Google", user profiles, and session security.

###  Payments (Stripe)
Used to process subscription payments.

| Variable | Description | Where to Get It |
| :--- | :--- | :--- |
| `STRIPE_SECRET_KEY` | The secret API key to communicate with Stripe's servers. | **Stripe Dashboard:** Developers > API keys > Secret key. |
| `STRIPE_PRICE_ID_PRO` | The specific ID of the "Pro Plan" product in Stripe. | **Stripe Dashboard:** Search for your "Pro" product > Pricing section > API ID (starts with `price_`). |
| `STRIPE_PRICE_ID_CREATOR` | The specific ID of the "Creator Plan" product in Stripe. | **Stripe Dashboard:** Search for your "Creator" product > Pricing section > API ID (starts with `price_`). |

**Why it's needed:** Enables the checkout flow and verifying payment status for premium features.

### 🤖 AI (OpenRouter)
Used to generate text and content using various LLMs (Large Language Models).

| Variable | Description | Where to Get It |
| :--- | :--- | :--- |
| `OPENROUTER_API_KEY` | The API key needed to authorize requests to OpenRouter. | **OpenRouter Console:** Keys > Create Key. |

**Why it's needed:** Powers the AI features of the workflow builder (generating nodes, text completion, etc.).

### 🔑 BYOK (bring your own key) + Higgsfield
Lets users connect their own provider API keys (unlimited usage, no credit charge). See `docs/BYOK.md`.

| Variable | Description | Where to Get It |
| :--- | :--- | :--- |
| `BYOK_ENCRYPTION_KEY` | **Required.** 64 hex characters (32 bytes). AES-256-GCM master key that encrypts users' provider keys at rest. Never rotate without re-encrypting stored keys. | Generate: `openssl rand -hex 32` |
| `HIGGSFIELD_API_KEY` | Optional. Platform-held Higgsfield key (`<key_id>:<key_secret>`) used for users without their own Higgsfield key (credit-charged). | **Higgsfield dashboard:** API keys. |

**Why it's needed:** Without `BYOK_ENCRYPTION_KEY` users cannot save their own keys (the "Connect your AI" page reports it as unavailable); everything else keeps working on platform keys.

### 🔌 MCP Server / Autopilot (optional)
Controls the `autopilot_run` MCP tool's execution policy. All optional with safe defaults.

| Variable | Description | Default |
| :--- | :--- | :--- |
| `FLYPIC_AUTOPILOT_FALLBACK` | `headless` \| `none`. When `headless`, `autopilot_run` completes the request via a non-visible fallback if no live studio tab is attached (or the live tab drops mid-run). When `none`, it instead returns an error asking the user to open a studio tab. | `headless` |
| `FLYPIC_HEADLESS_BROWSER` | `1`/`0`. When `1` (and fallback is `headless`), the fallback may launch a real headless Chromium (Playwright) that signs in as the user and drives the studio SPA. When `0`, the fallback skips the browser and replays the plan against the internal generation services directly. | `1` |

**Why it's needed:** Lets operators disable the autopilot fallback (`=none`) or force the lighter, browser-free service interpreter (`FLYPIC_HEADLESS_BROWSER=0`) in environments without a Chromium binary. The real headless-browser path additionally requires `npx playwright install chromium` on the host and a reachable `CLERK_SECRET_KEY` (used to mint a short-lived sign-in ticket for the headless tab).

### 🐞 Error Monitoring (Sentry)
See `docs/SENTRY.md` for the full architecture and alert runbook.

| Variable | Description | Where to Get It |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SENTRY_DSN` | Public DSN used by both client and server. | **Sentry Dashboard:** Settings > Projects > {project} > Client Keys (DSN). |
| `SENTRY_DSN` | Optional server-side DSN override. Defaults to `NEXT_PUBLIC_SENTRY_DSN`. | Same as above. |
| `SENTRY_ENVIRONMENT` / `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | `development` / `preview` / `production`. Auto-filled from Vercel env if unset. | — |
| `SENTRY_TRACES_SAMPLE_RATE` | `0.0`–`1.0` performance sample rate. Defaults: prod `0.2`, dev `1.0`. | — |
| `SENTRY_PROFILES_SAMPLE_RATE` | `0.0`–`1.0` profiling sample rate. Defaults: prod `0.1`, dev `0.5`. | — |
| `SENTRY_ORG` | Sentry org slug. Used at build time for source-map upload. | **Sentry Dashboard:** URL slug. |
| `SENTRY_PROJECT` | Sentry project slug. | **Sentry Dashboard:** Settings > Projects. |
| `SENTRY_AUTH_TOKEN` | Build-time token with `project:releases` + `project:write`. Enables source-map upload. | **Sentry Dashboard:** Settings > Account > API > Auth Tokens. |

**Why it's needed:** Captures runtime errors from the browser, Next.js API routes, and webhooks; powers alerting for payment / generation failures.

### ☁️ Storage (Vercel Blob)
Used for storing user-uploaded files and assets.

| Variable | Description | Where to Get It |
| :--- | :--- | :--- |
| `BLOB_READ_WRITE_TOKEN` | The authentication token allowing the app to upload/read files. | **Vercel Dashboard:** Storage > Blob > Settings/Tokens. |

**Why it's needed:** Stores images or assets generated or uploaded within the workflows.

---

## 3. Example .env File
```bash
# Database
DATABASE_URL="prisma+postgres://..."
DIRECT_URL="postgres://..."

# Auth (Clerk)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_..."
CLERK_SECRET_KEY="sk_test_..."

# Payments
STRIPE_SECRET_KEY="sk_live_..."
STRIPE_PRICE_ID_PRO="price_..."

# AI
OPENROUTER_API_KEY="sk-..."

# Storage
BLOB_READ_WRITE_TOKEN="vercel_blob_..."

# Error monitoring (Sentry)
NEXT_PUBLIC_SENTRY_DSN="https://...@o0.ingest.sentry.io/..."
SENTRY_ORG="flypic"
SENTRY_PROJECT="flypic-web"
SENTRY_AUTH_TOKEN="sntrys_..."         # CI/Vercel only — enables source-map upload
SENTRY_TRACES_SAMPLE_RATE="0.2"
SENTRY_PROFILES_SAMPLE_RATE="0.1"
```
