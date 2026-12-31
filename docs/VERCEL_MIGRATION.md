# Moving FlyPic off Vercel → Fly.io container

Runbook for deploying flypic.ai as a long-running container (`next start` /
standalone server) on Fly.io, with S3-compatible object storage instead of
Vercel Blob and an in-app scheduler instead of Vercel Cron.

Branch: `feat/off-vercel`. Nothing in this branch has been deployed; every
step below is for the owner to run.

## What changed in the code

| Vercel lock-in | Replacement |
| --- | --- |
| Serverless functions with `maxDuration: 300` / `memory: 3008` (`vercel.json`) | One always-on container. No per-function timeout; the web VM has 4 GB. |
| `@vercel/blob` (26 server files) | `src/lib/storage.ts` — `put / del / head / list / presignPut` on `@aws-sdk/client-s3` |
| `@vercel/blob/client` `upload()` + `handleUpload` token route | `src/lib/storage-client.ts` `upload()` + `/api/upload/token` returning a presigned PUT |
| `process.env.BLOB_READ_WRITE_TOKEN` checks | `isStorageConfigured()` |
| Vercel Cron (`vercel.json` `crons`) | `scripts/cron-runner.mjs`, run as the Fly `cron` process group |
| `x-vercel-cron` header trust / optional secret | `src/lib/cron-auth.ts` — `CRON_SECRET` required in production |
| Clerk middleware wrapping every route | `/api/health/*` and `/api/cron/*` excluded from the middleware matcher, so the platform health check and the cron runner work even if Clerk is misconfigured |
| `vercel.json` | Deleted. It had no headers or redirects, so nothing moved into `next.config.ts`. |

New files: `Dockerfile`, `.dockerignore`, `deploy/fly/fly.toml`,
`src/app/api/health/live/route.ts`, `scripts/migrate-blobs.ts`,
`src/lib/__tests__/storage.test.ts`.

`next.config.ts` gained `output: 'standalone'`, and Sentry's
`automaticVercelMonitors` was removed.

## Read these first — things that can bite

1. **Fly's proxy closes HTTP connections that are idle for about 60 seconds.**
   The container itself has no timeout, but a request that sends *no bytes at
   all* for a minute can still be cut by the edge proxy. `/api/generate`,
   `/api/video` and `/api/motion-transfer` hold the request open while the
   provider works. This was not testable locally. Run the long-generation
   smoke test in step 9 before moving DNS. If requests are cut, the fix is to
   stream keep-alive bytes or switch those routes to start-then-poll; that is
   not done in this branch.
2. **Do not put Cloudflare's proxy (orange cloud) in front of the app.**
   Cloudflare cuts origin responses at 100 seconds on standard plans. Use
   Cloudflare for DNS only (grey cloud) on `flypic.ai` and `www`.
3. **The DNS zone holds more than the website.** Clerk's production instance
   (`clerk.flypic.ai`, `accounts.`, the DKIM CNAMEs) and the email records
   (SPF / DKIM / MX) live in the same Vercel DNS zone. Copy every record
   before changing nameservers or sign-in and email break.
4. **Existing files stay on Vercel Blob until you migrate them.** URLs stored
   in the database still point at `*.public.blob.vercel-storage.com`. They keep
   working only as long as that Blob store does. With the Vercel project at
   `402 DEPLOYMENT_DISABLED`, treat the store as at risk and run step 6 early.
5. **Client uploads now need bucket CORS** (step 2). Without it, motion-transfer
   uploads from the browser fail.
6. **`NEXT_PUBLIC_*` values are build-time.** They go in `[build.args]` in
   `deploy/fly/fly.toml`, not in `fly secrets`. A wrong or missing Clerk
   publishable key needs a rebuild, not a restart.
7. **Request bodies through middleware are capped at 10 MB by Next.** This is
   higher than Vercel's 4.5 MB, so nothing regresses, but large uploads must
   keep using the presigned direct-upload path.

## 0. Prerequisites

- `flyctl` installed and logged in (`fly auth login`).
- A Cloudflare account (for DNS, and R2 if you choose it).
- The current env values. `vercel env pull .env.vercel` gives the full set, or
  use the existing `.env.local`, which is a `vercel env pull` snapshot.

## 1. Create the Fly app

```bash
fly apps create flypic-web          # pick the real name
```

Then edit `deploy/fly/fly.toml`:

- `app = "<name>"`
- `CRON_BASE_URL = "http://web.process.<name>.internal:3000"`
- `primary_region` — the database is Neon `us-east-1`, so `iad` is right.
- `[build.args]` — fill in `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and
  `S3_PUBLIC_BASE_URL` (from step 2). These are public values.

## 2. Create the bucket

Pick one. The app only needs the six `S3_*` variables.

### Option A — Cloudflare R2

1. Cloudflare dashboard → R2 → Create bucket `flypic-media`.
2. Bucket → Settings → Public access: connect a custom domain such as
   `cdn.flypic.ai` (preferred), or enable the `r2.dev` URL.
3. R2 → Manage API tokens → create a token with *Object Read & Write* on that
   bucket. Note the Access Key ID and Secret.
4. Bucket → Settings → CORS policy:

```json
[
  {
    "AllowedOrigins": ["https://flypic.ai", "https://www.flypic.ai"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Add `http://localhost:3000` to `AllowedOrigins` if you test uploads locally.

| Variable | Value |
| --- | --- |
| `S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `S3_REGION` | `auto` |
| `S3_BUCKET` | `flypic-media` |
| `S3_PUBLIC_BASE_URL` | `https://cdn.flypic.ai` |

Leave `S3_OBJECT_ACL` unset on R2.

### Option B — Fly Tigris

```bash
fly storage create --public -n flypic-media -a flypic-web
```

This prints credentials and sets `AWS_*` / `BUCKET_NAME` secrets on the app.
The code reads `S3_*`, so set those from the printed values:

| Variable | Value |
| --- | --- |
| `S3_ENDPOINT` | `https://fly.storage.tigris.dev` |
| `S3_REGION` | `auto` |
| `S3_BUCKET` | `flypic-media` |
| `S3_PUBLIC_BASE_URL` | `https://flypic-media.fly.storage.tigris.dev` |
| `S3_FORCE_PATH_STYLE` | `false` |

Set the same CORS rules from the Tigris console (`fly storage dashboard`).

### Option C — Backblaze B2

Use the bucket's S3 endpoint (`https://s3.<region>.backblazeb2.com`), set
`S3_REGION` to that region, make the bucket public, and apply the same CORS
rules.

## 3. Set secrets

Runtime secrets go in Fly. Put them in a local file that is **not** committed
(`.env*` is gitignored), then import over stdin so values never appear in
shell history:

```bash
fly secrets import --stage -a flypic-web < .env.fly
```

Full list. "Code" = read by code on this branch. "Vercel" = present in the
Vercel project env but not read on this branch; copy it anyway, since other
branches or the DB-configured providers may use it.

**New for this move**

| Variable | Notes |
| --- | --- |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` | From step 2 |
| `S3_FORCE_PATH_STYLE`, `S3_OBJECT_ACL` | Optional, see step 2 |
| `CRON_SECRET` | Generate: `openssl rand -hex 32`. Required — cron routes return 503 in production without it. |

**Database** (Code)

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | Pooled Neon URL. Copy as is. |
| `DIRECT_URL` | Direct Neon URL (Prisma `directUrl`). Copy as is. |

The database is already on Neon (`*.us-east-1.aws.neon.tech`), so there is no
data move. Check who owns the Neon project: if it was created through the
Vercel Storage / Marketplace integration, transfer it to a standalone Neon
account before the Vercel account lapses. If it is already in your own Neon
account, just carry the two URLs over.

**Auth — Clerk** (Code)

`CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`.
Build args (not secrets): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`,
`NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`,
`NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL`.

**AI providers** (Code)

`FAL_KEY`, `REPLICATE_API_TOKEN`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`,
`GEMINI_API_KEY`, `ATLAS_CLOUD_API_KEY`, `OLLAMA_API_KEY`, `OLLAMA_BASE_URL`.

**BYOK + Higgsfield** (new — see `docs/BYOK.md`)

`BYOK_ENCRYPTION_KEY` (required — 64 hex chars, `openssl rand -hex 32`; encrypts
users' own provider keys), `HIGGSFIELD_API_KEY` (optional platform fallback for
the Higgsfield provider, format `<key_id>:<key_secret>`).

**AI providers** (Vercel)

`ELEVENLABS_API_KEY`, `FLUX_API_KEY`, `HEDRA_API_KEY`, `KLING_ACCESS_KEY`,
`KLING_API_KEY`, `KLING_SECRET`, `NANO_BANANA_KEY`, `RUNWAY_API_KEY`,
`VEO_API_KEY`, `BRAVE_SEARCH_KEY`, `TAVILY_API_KEY`, `HMAC_CALLBACK_SECRET`.
No Modal or Together keys are read by code or present in the env snapshot.
Several provider keys are also stored in the database `Config` table; those
move with the database.

**Billing** (Code)

Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_CREATOR`,
`STRIPE_PRICE_ID_PRO`.
Whop: `WHOP_API_KEY`, `WHOP_COMPANY_ID`, `WHOP_PRODUCT_ID`,
`WHOP_WEBHOOK_SECRET`, `WHOP_PLAN_STARTER_ID`, `WHOP_PLAN_CREATOR_ID`,
`WHOP_PLAN_PRO_ID`, `WHOP_PLAN_STUDIO_ID`, `WHOP_PACK_CREATOR_ID`,
`WHOP_PACK_FOUNDERS_ID`, `WHOP_PACK_STARTER_DROP_ID`, `WHOP_PACK_STUDIO_ID`.

**Email and alerts** (Code)

`EMAIL_PROVIDER` (currently `smtp`), `EMAIL_FROM`, `STATUS_EMAIL_FROM`,
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `RESEND_API_KEY`,
`POSTMARK_SERVER_TOKEN`, `POSTMARK_MESSAGE_STREAM`, `LOOPS_API_KEY`,
`ADMIN_EMAIL`, `ALERT_EMAIL_TO`, `SLACK_ALERT_WEBHOOK_URL`,
`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`.

**App and misc** (Code)

`APP_URL` (`https://flypic.ai`), `UPSTASH_REDIS_REST_URL`,
`UPSTASH_REDIS_REST_TOKEN`, `TELEGRAM_DESIGN_BOT_TOKEN`,
`TELEGRAM_DESIGN_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`,
`REFERRAL_COOKIE_DAYS`, `FLYPIC_AUTOPILOT_FALLBACK`,
`FLYPIC_HEADLESS_BROWSER`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`,
`SENTRY_TRACES_SAMPLE_RATE`, `SENTRY_PROFILES_SAMPLE_RATE`.
Build args: `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL`,
`NEXT_PUBLIC_SENTRY_DSN`.

`NEXT_PUBLIC_APP_URL` and `APP_URL` are `http://localhost:3000` in the local
snapshot. Set both to `https://flypic.ai` for production.

**Other branches** (Vercel): `BYOK_ENCRYPTION_KEY`, `BYOK_MODE`,
`FLYPIC_FLOW_ENABLED` belong to `feat/byok-single-plan` and the Flow work.
Carry them if you deploy a branch that includes those.

**Do not copy**: `BLOB_READ_WRITE_TOKEN` (only `scripts/migrate-blobs.ts`
needs it, locally), every `VERCEL_*`, `TURBO_*`, `NX_DAEMON`.

## 4. Deploy

From the repo root:

```bash
fly deploy -c deploy/fly/fly.toml --ha=false
fly scale count web=1 cron=1 -a flypic-web
fly status -a flypic-web
```

`--ha=false` stops Fly from creating two machines per process group. **The
`cron` group must stay at exactly one machine**, or every job fires twice.
`web` can be scaled up later; `queue-drain` and friends are safe behind the
single cron machine.

The Fly builder runs the `Dockerfile`: `npm install --legacy-peer-deps`,
`npx prisma generate && npm run build`, then a slim runtime stage that runs
`node server.js` on `$PORT` (3000).

No database migration is part of this move. If you later need one, run
`npx prisma migrate deploy` from a checkout with `DATABASE_URL` and
`DIRECT_URL` set; the runtime image does not carry the Prisma CLI.

## 5. Crons

`vercel.json` crons are replaced by the `cron` process group, which runs
`scripts/cron-runner.mjs` from the same image and calls the web machine over
Fly's private network (`CRON_BASE_URL`) with `Authorization: Bearer
$CRON_SECRET`. Schedules are UTC, unchanged from Vercel:

| Route | Schedule |
| --- | --- |
| `/api/cron/queue-drain` | `* * * * *` |
| `/api/cron/status-check` | `*/2 * * * *` |
| `/api/cron/monitor-alerts` | `*/3 * * * *` |
| `/api/cron/execute-scheduled` | `*/5 * * * *` |
| `/api/cron/email-queue` | `*/5 * * * *` |
| `/api/cron/provider-alerts` | `*/30 * * * *` |
| `/api/cron/dunning-retry` | `0 * * * *` |
| `/api/cron/weekly-summary` | `0 14 * * 1` |

To add or change a job, edit `JOBS` in `scripts/cron-runner.mjs` and redeploy.

```bash
fly logs -a flypic-web | grep "\[cron\]"       # one line per call with status
fly ssh console -a flypic-web --process-group cron \
  -C "node scripts/cron-runner.mjs --once /api/cron/status-check"
```

A job never overlaps itself: if the previous call is still running, that tick
is skipped and logged.

The private-network address needs the web server to listen on IPv6, which is
why `fly.toml` sets `HOSTNAME = "::"`. If the cron logs show connection
errors, set `CRON_BASE_URL` to `https://flypic.ai` as a fallback; note that
route then passes through the Fly proxy and its idle timeout.

Why not Fly scheduled machines: `fly machine run --schedule` only offers
hourly / daily / weekly / monthly, which cannot express the every-minute and
every-few-minutes jobs here.

## 6. Migrate existing Blob data

Copies every object from Vercel Blob into the bucket under the same pathname.
It never deletes from Vercel and can be re-run; objects already copied are
skipped.

```bash
# dry run first — lists and writes the URL map, copies nothing
BLOB_READ_WRITE_TOKEN=... S3_ENDPOINT=... S3_REGION=auto S3_BUCKET=... \
S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... S3_PUBLIC_BASE_URL=... \
npx tsx scripts/migrate-blobs.ts --dry-run

# then for real
... npx tsx scripts/migrate-blobs.ts
```

Flags: `--prefix showcase/` to copy a subset, `--force` to re-copy.
Output: `blob-migration-map.json` (old URL → new URL, gitignored).

This script has not been run. Its listing call uses the same Vercel Blob HTTP
endpoint the SDK uses, but it has not been exercised against the real store.

### Point stored URLs at the new bucket

Because pathnames are preserved, old and new URLs differ only by origin.
After the copy reports `failed=0`, rewrite the origin in the database. Take a
Neon branch or backup first.

```sql
-- OLD: your Vercel Blob origin.  NEW: S3_PUBLIC_BASE_URL (no trailing slash).
DO $$
DECLARE
  old_origin text := 'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com';
  new_origin text := 'https://cdn.flypic.ai';
  col record;
  n bigint;
BEGIN
  FOR col IN
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND data_type IN ('text', 'character varying', 'json', 'jsonb')
  LOOP
    IF col.data_type IN ('json', 'jsonb') THEN
      EXECUTE format(
        'UPDATE %I SET %I = replace(%I::text, %L, %L)::%s WHERE %I::text LIKE %L',
        col.table_name, col.column_name, col.column_name, old_origin, new_origin,
        col.data_type, col.column_name, '%' || old_origin || '%');
    ELSE
      EXECUTE format(
        'UPDATE %I SET %I = replace(%I, %L, %L) WHERE %I LIKE %L',
        col.table_name, col.column_name, col.column_name, old_origin, new_origin,
        col.column_name, '%' || old_origin || '%');
    END IF;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN
      RAISE NOTICE '%.%: % rows', col.table_name, col.column_name, n;
    END IF;
  END LOOP;
END $$;
```

Confirm the old origin with
`SELECT "imageUrl" FROM "Generation" WHERE "imageUrl" LIKE '%vercel-storage%' LIMIT 1;`
before running it.

Still hardcoded to the old origin in source, and not changed in this branch:
the showcase images and videos in `src/components/HeroLanding.tsx`,
`src/components/admin/EmailDashboard.tsx` and
`src/lib/email/templates/layout.ts`. After the copy, replace that origin with
the new one in those three files.

## 7. Webhooks and third parties

If the domain stays `flypic.ai`, webhook URLs do not change. Check each one
still delivers after cutover: Stripe, Whop, Clerk, Telegram.

In Clerk, no change is needed while the domain stays the same. If you test on
`<app>.fly.dev` first, production Clerk keys will reject that origin; use the
smoke tests that do not need sign-in, or test with development keys.

## 8. DNS: Vercel DNS → Cloudflare → Fly

1. **Export the current zone.** In Vercel → Domains → flypic.ai, copy every
   record (or `vercel dns ls flypic.ai`). Expect Clerk CNAMEs, email
   SPF / DKIM / MX, and any verification TXT records.
2. **Add the site in Cloudflare** and recreate every record. Set all of them
   to *DNS only* (grey cloud).
3. **Issue certificates on Fly before switching:**

```bash
fly ips allocate-v4 -a flypic-web        # dedicated IPv4 (paid) — or use the shared one
fly ips allocate-v6 -a flypic-web
fly ips list -a flypic-web
fly certs add flypic.ai -a flypic-web
fly certs add www.flypic.ai -a flypic-web
fly certs show flypic.ai -a flypic-web   # prints the exact records to create
```

4. **In Cloudflare**, replace the Vercel records for the site:
   - `flypic.ai` → `A <fly IPv4>` and `AAAA <fly IPv6>`
   - `www` → `CNAME flypic-web.fly.dev`
   - `cdn` → the R2 custom domain (R2 creates this one itself; it may be proxied)
5. **Change nameservers at the registrar** from `ns1.vercel-dns.com` /
   `ns2.vercel-dns.com` to the two Cloudflare nameservers shown for the zone.
6. Wait for `fly certs check flypic.ai` to report the certificate as issued.

Lower the TTLs a day ahead if you can. Keep the Vercel project in place until
the smoke test passes on the real domain.

## 9. Smoke test

Run against `https://<app>.fly.dev` before DNS, then again on `https://flypic.ai`.

```bash
BASE=https://flypic-web.fly.dev

curl -s -o /dev/null -w '%{http_code}\n' $BASE/api/health/live      # 200  process up
curl -s $BASE/api/health                                            # {"ok":true,...}  DB reachable
curl -s -o /dev/null -w '%{http_code}\n' $BASE/                     # 200
curl -s -o /dev/null -w '%{http_code}\n' $BASE/api/cron/status-check                              # 401
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $CRON_SECRET" \
  $BASE/api/cron/status-check                                       # 200
curl -s -o /dev/null -w '%{http_code}\n' -X POST $BASE/api/upload/token   # 401 (signed out)
```

Then in a browser, signed in:

1. Generate an image. The result URL should start with `S3_PUBLIC_BASE_URL`.
2. Upload a reference image (server upload path, `/api/upload`).
3. Motion transfer with a video over 10 MB. This exercises the presigned
   browser upload; a CORS error here means step 2's CORS policy is missing.
4. **Long request:** start a video generation that takes more than 60 seconds
   and confirm the response arrives. This is the check for caveat 1.
5. `fly logs -a flypic-web | grep "\[cron\]"` shows `-> 200` lines each minute.
6. Delete a character image, then confirm the object is gone from the bucket.
7. Old content still renders (legacy Blob URLs, or new URLs after step 6).

## Rollback

Nothing here is destructive. DNS can be pointed back at Vercel by restoring
the nameservers, provided the Vercel project is re-enabled. Vercel Blob data
is never deleted by the migration script. Objects created on Fly after
cutover live only in the new bucket.

## What was verified locally

Run on the dev machine on `feat/off-vercel`, with no production secrets:

- `npm install --legacy-peer-deps`, then `npx prisma generate && npm run build`: exit 0.
- `docker build`: exit 0, image 526 MB. It runs the same install and build
  commands inside the image, on the final state of the branch.
- Container from that image, next to a throwaway local Postgres with the
  schema pushed: process is `next-server` as user `node`;
  `/api/health/live` 200; `/api/health` 200 (503 with no database).
- Cron guard in the container: no header 401, spoofed `x-vercel-cron` 401,
  bearer secret 200, no `CRON_SECRET` configured 503.
- `node scripts/cron-runner.mjs --once` from a second container of the same
  image, over the Docker network: 200 for `email-queue` and `queue-drain`.
- `npm run test:storage`: 13 of 13 pass (S3 client mocked; presigning is
  local signing with fake credentials).
- The URL-rewrite SQL in step 6, against a scratch table in the throwaway
  database, for both a text and a jsonb column.
- No `@vercel/blob` import remains in `src/` or `scripts/`, and the package is
  gone from `package.json` and `package-lock.json`.

Not verified: anything on real Fly (including the `.internal` cron address
and the proxy idle timeout), a real bucket or its CORS, the Vercel Blob
listing call in `scripts/migrate-blobs.ts`, DNS, signed-in browser flows, or
any real provider call.

Leftovers: `pnpm-lock.yaml` was not regenerated (the image builds with npm and
`package-lock.json`); `_legacy_vite/` still references `@vercel/blob` but is
not part of the build or the image.
