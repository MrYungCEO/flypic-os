#!/usr/bin/env bash
# FlyPic go-live for release/flypic-2026-10-03 (plans + Higgsfield fix + Genjutsu/video
# inputs + unlocked Motion picker + durable provider jobs + InfiniBot OAuth).
#
#   cd ~/Desktop/Development/flypic-release && bash scripts/go-live-2026-10-03.sh
#
# 1. reads the prod DATABASE_URL from a running machine (never printed)
# 2. applies the additive OAuth migration (20261003000000_add_oauth)
# 3. deploys with the PRODUCTION build args (pk_live key, fly.toml URLs)
# 4. verifies health + the live Clerk key in the bundle
set -euo pipefail
cd "$(dirname "$0")/.."

APP=flypic-web
MIGRATION=20261003000000_add_oauth
PROD_ENV=../flypic/.env.local.bak-prod-clerk
NM=../flypic-off-vercel/node_modules

[ -e node_modules ] || ln -s "$NM" node_modules
trap '[ -L node_modules ] && rm -f node_modules' EXIT

echo "==> releases on $APP (make sure nothing newer than v19 is someone else's)"
fly releases -a "$APP" | sed -n 1,4p
read -r -p "Continue? [y/N] " ok; [ "$ok" = "y" ] || exit 1

echo "==> reading DATABASE_URL from a running machine"
MACHINE=$(fly machines list -a "$APP" --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const m=JSON.parse(s).find(x=>x.state==="started"&&(x.config?.metadata?.fly_process_group||"web")==="web");process.stdout.write(m?m.id:"")})')
DB=$(fly ssh console -a "$APP" --machine "$MACHINE" -C 'printenv DATABASE_URL' 2>/dev/null | tr -d '\r' | grep -E '^postgres' | tail -1)
[ -n "$DB" ] || { echo "could not read DATABASE_URL"; exit 1; }
export DATABASE_URL="$DB" DIRECT_URL="$DB"

echo "==> migration status"
STATUS=$(npx prisma migrate status 2>&1 || true)
echo "$STATUS" | grep -v -i "postgres://" | tail -8
if echo "$STATUS" | grep -q "Database schema is up to date"; then
  echo "    nothing pending"
elif echo "$STATUS" | grep -q "$MIGRATION" && ! echo "$STATUS" | grep -qiE "drift|failed|not found locally"; then
  echo "==> prisma migrate deploy"
  npx prisma migrate deploy
else
  echo "==> history not in sync (schema was db-pushed): applying $MIGRATION directly"
  npx prisma db execute --file "prisma/migrations/$MIGRATION/migration.sql" --schema prisma/schema.prisma
  npx prisma migrate resolve --applied "$MIGRATION"
fi

echo "==> deploy"
PK=$(grep -E '^NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=' "$PROD_ENV" | cut -d= -f2- | tr -d '"')
DSN=$(grep -E '^NEXT_PUBLIC_SENTRY_DSN=' "$PROD_ENV" | cut -d= -f2- | tr -d '"')
case "$PK" in pk_live_*) ;; *) echo "not a live Clerk key in $PROD_ENV — abort"; exit 1;; esac
fly deploy -c deploy/fly/fly.toml -a "$APP" --remote-only \
  --build-arg "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$PK" \
  --build-arg "NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/app" \
  --build-arg "NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/app" \
  --build-arg "NEXT_PUBLIC_SENTRY_DSN=$DSN" \
  --build-arg "S3_PUBLIC_BASE_URL=https://flypic-media.fly.storage.tigris.dev"

echo "==> verify"
for u in / /sign-in /api/health /.well-known/oauth-authorization-server; do
  curl -s -o /dev/null -w "  $u %{http_code}\n" -m 30 "https://flypic.ai$u"
done
HTML=$(curl -s -m 30 https://flypic.ai/sign-in)
KEY=""
for js in $(echo "$HTML" | grep -oE '/_next/static/chunks/[A-Za-z0-9_./~-]+\.js' | sort -u | head -40); do
  KEY=$(curl -s -m 30 "https://flypic.ai$js" | grep -oE 'pk_(live|test)_' | head -1 || true); [ -n "$KEY" ] && break
done
echo "  bundle Clerk key: ${KEY:-not found}"
[ "$KEY" = "pk_live_" ] || echo "  !! WRONG KEY — roll back: fly releases -a $APP, then fly deploy --image <previous image>"
echo "done."
