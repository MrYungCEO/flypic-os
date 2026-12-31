#!/usr/bin/env bash
# =============================================================================
# flypic.ai — off-Vercel go-live (Fly.io + Tigris object storage)
#
#   Run from the repo root:   bash deploy/go-live.sh
#
# What it does (idempotent — safe to re-run):
#   1. fly apps create flypic-web            (skipped if it exists)
#   2. fly storage create --public (Tigris)  → injects AWS_*/BUCKET_NAME secrets,
#                                              gives us the public media origin
#   3. fly secrets set …                     from .env.local, filtered:
#        - DROP   VERCEL_* / NX_* / TURBO_* (build noise, Vercel-only)
#        - DROP   NEXT_PUBLIC_* (compiled into the client at build time instead)
#        - DROP   empty AWS_*/FLYPIC_S3_*/S3_* (Tigris provides the real ones)
#        - DROP   BLOB_READ_WRITE_TOKEN (migration-only, used locally below)
#        - ADD    CRON_SECRET (generated here if absent)
#   4. fly deploy -c deploy/fly/fly.toml     with NEXT_PUBLIC_*/S3 build args
#   5. migrate Vercel Blob objects → Tigris  (scripts/migrate-blobs.ts)
#   6. rewrite stored Vercel-Blob URLs → Tigris in Postgres (rewrite-db-urls.ts)
#   7. print the exact Cloudflare DNS records to move flypic.ai off vercel-dns
#
# Secrets are read from .env.local and piped straight into `fly secrets set`.
# No value is ever echoed, logged, or committed.
# =============================================================================
set -euo pipefail

APP="${FLY_APP:-flypic-web}"
REGION="${FLY_REGION:-iad}"
BUCKET="${TIGRIS_BUCKET:-flypic-media}"
ENV_FILE="${ENV_FILE:-.env.local}"
FLY_TOML="deploy/fly/fly.toml"
MIGRATE="${MIGRATE:-ask}"        # ask | yes | no

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
info() { printf '  \033[36m→\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

command -v fly >/dev/null 2>&1 || die "fly CLI not found. Install: https://fly.io/docs/flyctl/install/"
[ -f "$FLY_TOML" ] || die "$FLY_TOML not found."

# .env.local is gitignored, so a git worktree won't have its own copy. Look in
# this dir first, then the repo's MAIN worktree, then a sibling ../flypic.
if [ ! -f "$ENV_FILE" ]; then
  for cand in \
    "$(git -C "$ROOT" worktree list --porcelain 2>/dev/null | awk '/^worktree /{print $2; exit}')/.env.local" \
    "$ROOT/../flypic/.env.local"; do
    if [ -n "$cand" ] && [ -f "$cand" ]; then ENV_FILE="$cand"; break; fi
  done
fi
[ -f "$ENV_FILE" ] || die ".env.local not found. Pass ENV_FILE=/path/to/.env.local (it lives in the main checkout, ~/Desktop/Development/flypic)."
info "env file: $ENV_FILE"
fly auth whoami >/dev/null 2>&1 || die "Not signed in to Fly. Run: fly auth login"

# ---------------------------------------------------------------------------
# Safe .env loader — NO `source`. DATABASE_URL carries '&channel_binding=...'
# and other shell metacharacters that `source` mis-parses. We read raw
# KEY=VALUE lines verbatim into an associative array.
# ---------------------------------------------------------------------------
declare -A ENV
while IFS= read -r line || [ -n "$line" ]; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue          # comment
  [[ "$line" =~ ^[[:space:]]*$ ]] && continue          # blank
  [[ "$line" =~ ^[[:space:]]*export[[:space:]] ]] && line="${line#*export }"
  key="${line%%=*}"
  val="${line#*=}"
  key="$(printf '%s' "$key" | tr -d '[:space:]')"
  [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue  # skip non-KEY=VALUE
  # strip one layer of surrounding quotes if present
  if [[ "$val" == \"*\" && "$val" == *\" ]]; then val="${val:1:-1}"; fi
  if [[ "$val" == \'*\' && "$val" == *\' ]]; then val="${val:1:-1}"; fi
  ENV["$key"]="$val"
done < "$ENV_FILE"

# Which keys are secrets (runtime) vs. dropped vs. build-time?
is_dropped() {
  case "$1" in
    VERCEL*|NX_*|TURBO_*) return 0 ;;                   # Vercel/monorepo build noise
    NEXT_PUBLIC_*) return 0 ;;                          # compiled at build → build args
    BLOB_READ_WRITE_TOKEN) return 0 ;;                  # migration-only, used locally
    AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|AWS_REGION|AWS_ENDPOINT_URL_S3|BUCKET_NAME) return 0 ;;  # Tigris sets these
    FLYPIC_S3_*|S3_*) [ -z "${ENV[$1]:-}" ] && return 0 ;; # drop only if empty
  esac
  return 1
}

bold "flypic.ai → Fly  (app: $APP, region: $REGION, bucket: $BUCKET)"
echo

# ---------------------------------------------------------------------------
# 1. App
# ---------------------------------------------------------------------------
bold "1. App"
if fly apps list 2>/dev/null | awk '{print $1}' | grep -qx "$APP"; then
  info "app '$APP' already exists — reusing"
else
  info "creating app '$APP'"
  fly apps create "$APP" --org "${FLY_ORG:-personal}"
fi
# keep fly.toml's app name in sync with $APP
if ! grep -qE "^app = \"$APP\"" "$FLY_TOML"; then
  warn "fly.toml app name differs from '$APP' — pass FLY_APP to match, or edit $FLY_TOML"
fi

# ---------------------------------------------------------------------------
# 2. Object storage (Tigris) — sets AWS_*/BUCKET_NAME secrets on the app.
#    storage.ts maps those to S3_* automatically (module-load shim).
# ---------------------------------------------------------------------------
bold "2. Object storage (Tigris)"
TIGRIS_OUT="$(mktemp)"
trap 'rm -f "$TIGRIS_OUT"' EXIT
if fly storage list -a "$APP" 2>/dev/null | grep -q "$BUCKET"; then
  info "Tigris bucket '$BUCKET' already provisioned — reusing"
else
  info "creating public Tigris bucket '$BUCKET'"
  fly storage create --public --yes -n "$BUCKET" -a "$APP" 2>&1 | tee "$TIGRIS_OUT" || \
    die "fly storage create failed (if the name is taken globally, set TIGRIS_BUCKET=flypic-media-<suffix>)"
fi

# Public origin served by Tigris for a public bucket (path-style).
S3_PUBLIC_BASE_URL="${S3_PUBLIC_BASE_URL:-https://fly.storage.tigris.dev/$BUCKET}"
info "public media origin: $S3_PUBLIC_BASE_URL"
# make the client build read the same origin
fly secrets set "S3_PUBLIC_BASE_URL=$S3_PUBLIC_BASE_URL" -a "$APP" --stage >/dev/null

# ---------------------------------------------------------------------------
# 3. Runtime secrets (filtered) — staged, applied once with the deploy.
# ---------------------------------------------------------------------------
bold "3. Secrets"
declare -a SECRET_ARGS=()
SECRET_COUNT=0
for key in "${!ENV[@]}"; do
  is_dropped "$key" && continue
  [ -z "${ENV[$key]}" ] && continue                     # skip empty
  SECRET_ARGS+=("$key=${ENV[$key]}")
  SECRET_COUNT=$((SECRET_COUNT+1))
done
# CRON_SECRET — generate if not already in the env file
if [ -z "${ENV[CRON_SECRET]:-}" ]; then
  CRON_SECRET="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  SECRET_ARGS+=("CRON_SECRET=$CRON_SECRET")
  SECRET_COUNT=$((SECRET_COUNT+1))
  info "generated a fresh CRON_SECRET"
fi
info "staging $SECRET_COUNT runtime secrets"
fly secrets set "${SECRET_ARGS[@]}" -a "$APP" --stage >/dev/null
info "staged (dropped: VERCEL_*/NX_*/TURBO_*/NEXT_PUBLIC_*/BLOB token/empty S3)"

# ---------------------------------------------------------------------------
# 4. Deploy (NEXT_PUBLIC_* + S3_PUBLIC_BASE_URL are build args)
# ---------------------------------------------------------------------------
bold "4. Deploy"
declare -a BUILD_ARGS=("--build-arg" "S3_PUBLIC_BASE_URL=$S3_PUBLIC_BASE_URL")
for key in NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY NEXT_PUBLIC_CLERK_SIGN_IN_URL \
           NEXT_PUBLIC_CLERK_SIGN_UP_URL NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL \
           NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL NEXT_PUBLIC_APP_URL \
           NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_SENTRY_DSN; do
  [ -n "${ENV[$key]:-}" ] && BUILD_ARGS+=("--build-arg" "$key=${ENV[$key]}")
done
info "fly deploy -c $FLY_TOML (applies staged secrets)"
fly deploy -c "$FLY_TOML" -a "$APP" "${BUILD_ARGS[@]}"

# ---------------------------------------------------------------------------
# 5. Migrate Vercel Blob → Tigris
# ---------------------------------------------------------------------------
bold "5. Blob migration (Vercel → Tigris)"
run_migration() {
  # Tigris write creds live as Fly secrets; pull them for this local run.
  # Parse `printenv` by KEY (robust to ssh banners / unset-var line shifts) —
  # positional parsing silently mis-maps the bucket to the endpoint.
  info "fetching Tigris credentials for the local migration run"
  local creds; creds="$(fly ssh console -a "$APP" -C printenv 2>/dev/null || true)"
  envget() { printf '%s' "$creds" | grep -m1 "^$1=" | cut -d= -f2- | tr -d '\r'; }
  local ak sk; ak="$(envget AWS_ACCESS_KEY_ID)"; sk="$(envget AWS_SECRET_ACCESS_KEY)"
  if [ -z "$ak" ] || [ -z "$sk" ]; then
    warn "could not read Tigris creds over ssh (machine may still be booting)."
    warn "re-run migration later:  MIGRATE=yes bash deploy/go-live.sh"
    return 0
  fi
  # Set S3_* explicitly (bypass the AWS_*→S3_* shim ambiguity).
  export S3_ACCESS_KEY_ID="$ak" S3_SECRET_ACCESS_KEY="$sk"
  export S3_ENDPOINT="$(envget AWS_ENDPOINT_URL_S3)"
  export S3_REGION="$(envget AWS_REGION)"
  export S3_BUCKET="$(envget BUCKET_NAME)"
  export S3_PUBLIC_BASE_URL BLOB_READ_WRITE_TOKEN="${ENV[BLOB_READ_WRITE_TOKEN]:-}"
  [ -n "$S3_BUCKET" ] || { warn "BUCKET_NAME not found on the app — skipping migration"; return 0; }
  [ -n "$BLOB_READ_WRITE_TOKEN" ] || { warn "no BLOB_READ_WRITE_TOKEN — skipping migration"; return 0; }
  info "bucket=$S3_BUCKET endpoint=$S3_ENDPOINT — copying Vercel blobs → Tigris"
  run_tsx scripts/migrate-blobs.ts
  info "copied — wrote blob-migration-map.json"
}

# tsx runner shared by migration + DB rewrite
run_tsx() {
  if command -v tsx >/dev/null 2>&1; then tsx "$@"
  elif [ -x node_modules/.bin/tsx ]; then node_modules/.bin/tsx "$@"
  else npx -y tsx "$@"; fi
}

# Rewrite stored Vercel-Blob URLs → Tigris URLs in Postgres, from the map.
run_db_rewrite() {
  if [ ! -f blob-migration-map.json ]; then
    warn "blob-migration-map.json not found — run the blob migration first; skipping DB rewrite."
    return 0
  fi
  export DATABASE_URL="${ENV[DATABASE_URL]:-}" DIRECT_URL="${ENV[DIRECT_URL]:-}"
  if [ -z "$DATABASE_URL" ] && [ -z "$DIRECT_URL" ]; then
    warn "no DATABASE_URL/DIRECT_URL in $ENV_FILE — skipping DB rewrite."
    return 0
  fi
  info "dry run (counts only, no writes)…"
  run_tsx scripts/rewrite-db-urls.ts || { warn "dry run failed — skipping apply"; return 0; }
  local a="${DB_REWRITE:-ask}"
  if [ "$a" = "ask" ]; then read -rp "  Apply the DB URL rewrite now (inside a transaction)? [y/N] " r; a="$r"; fi
  if [[ "$a" =~ ^[Yy] ]]; then
    info "applying DB URL rewrite…"
    run_tsx scripts/rewrite-db-urls.ts --apply
  else
    info "skipped apply — run later:  tsx scripts/rewrite-db-urls.ts --apply"
  fi
}

case "$MIGRATE" in
  yes) run_migration ;;
  no)  info "skipped (MIGRATE=no)" ;;
  *)   read -rp "  Run the Vercel→Tigris blob migration now? [y/N] " a
       [[ "$a" =~ ^[Yy] ]] && run_migration || info "skipped — run later with MIGRATE=yes" ;;
esac

# ---------------------------------------------------------------------------
# 6. Rewrite stored DB URLs (Vercel Blob → Tigris)
# ---------------------------------------------------------------------------
bold "6. Rewrite stored DB URLs"
case "${DB_REWRITE:-$MIGRATE}" in
  no) info "skipped (DB_REWRITE=no)" ;;
  *)  run_db_rewrite ;;
esac

# ---------------------------------------------------------------------------
# 7. DNS cutover
# ---------------------------------------------------------------------------
IPV4="$(fly ips list -a "$APP" 2>/dev/null | awk '/v4/{print $2; exit}')"
IPV6="$(fly ips list -a "$APP" 2>/dev/null | awk '/v6/{print $2; exit}')"
[ -n "$IPV4" ] || { info "allocating a dedicated IPv4"; fly ips allocate-v4 -a "$APP" >/dev/null 2>&1 || true; IPV4="$(fly ips list -a "$APP" 2>/dev/null | awk '/v4/{print $2; exit}')"; }
[ -n "$IPV6" ] || { fly ips allocate-v6 -a "$APP" >/dev/null 2>&1 || true; IPV6="$(fly ips list -a "$APP" 2>/dev/null | awk '/v6/{print $2; exit}')"; }

bold "7. DNS — move flypic.ai off vercel-dns.com (set at your registrar / Cloudflare)"
cat <<EOF

  First attach the cert:   fly certs add flypic.ai -a $APP   (and: fly certs add www.flypic.ai -a $APP)

  Then DELETE the Vercel A/CNAME records and add (DNS-only / grey-cloud in Cloudflare):

    Type   Name            Value
    A      flypic.ai       ${IPV4:-<run: fly ips list -a $APP>}
    AAAA   flypic.ai       ${IPV6:-<run: fly ips list -a $APP>}
    CNAME  www             $APP.fly.dev

  Verify cert issuance:   fly certs show flypic.ai -a $APP

EOF
bold "✓ Deploy complete — https://$APP.fly.dev  (cutover live once DNS + cert resolve)"
