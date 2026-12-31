#!/usr/bin/env bash
# Local, offline verification of the off-Vercel container. Uses a throwaway
# Postgres and caller-supplied env vars; touches no real infrastructure.
#   DATABASE_URL="postgresql://postgres:<pw>@127.0.0.1:55439/flypic" \
#   POSTGRES_PASSWORD="<pw>" \
#     docker build -t flypic-web:off-vercel . && bash scripts/verify-off-vercel.sh
set -uo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "FAIL  Missing required environment variable: DATABASE_URL (e.g. postgresql://postgres:<pw>@127.0.0.1:55439/flypic)" >&2
  exit 1
fi
if [ -z "${POSTGRES_PASSWORD:-}" ]; then
  echo "FAIL  Missing required environment variable: POSTGRES_PASSWORD (for the throwaway verification container)" >&2
  exit 1
fi

IMAGE=${IMAGE:-flypic-web:off-vercel}
NET=offvercel-verify
CRON_SECRET_TEST=${CRON_SECRET:-$(openssl rand -hex 16 2>/dev/null || echo "verify-ephemeral-cron-token")}
CONTAINER_DATABASE_URL=${CONTAINER_DATABASE_URL:-$(printf '%s' "$DATABASE_URL" | sed -E 's/@(127\.0\.0\.1|localhost):[0-9]+/@ov-pg:5432/')}
FAILED=0
cleanup() { docker rm -f ov-web ov-web-nosecret ov-pg >/dev/null 2>&1; docker network rm $NET >/dev/null 2>&1; }
trap cleanup EXIT
cleanup

expect() { # name expected actual
  if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; else echo "FAIL  $1 (expected $2, got $3)"; FAILED=1; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
wait_up() { for _ in $(seq 1 40); do [ "$(code "$1/api/health/live")" = 200 ] && return; sleep 1; done; }

echo "image: $(docker images "$IMAGE" --format '{{.Repository}}:{{.Tag}} size={{.Size}}')"

# 1. No @vercel/blob left
n=$(grep -rnE "from ['\"]@vercel/blob|require\(['\"]@vercel/blob" src scripts --include=*.ts --include=*.tsx --include=*.mjs --include=*.js | wc -l)
expect "@vercel/blob imports in src/ + scripts/" 0 "$n"
expect "@vercel/blob in package.json + package-lock.json" 0 "$(cat package.json package-lock.json | grep -c '@vercel/blob')"
expect "vercel.json removed" absent "$([ -e vercel.json ] && echo present || echo absent)"

# 2. Container + throwaway Postgres
docker network create $NET >/dev/null
docker run -d --name ov-pg --network $NET -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" -e POSTGRES_DB=flypic -p 127.0.0.1:55439:5432 postgres:16-alpine >/dev/null
for _ in $(seq 1 30); do docker exec ov-pg pg_isready -q -U postgres && break; sleep 1; done
DATABASE_URL="$DATABASE_URL" DIRECT_URL="${DIRECT_URL:-$DATABASE_URL}" \
  npx prisma db push --skip-generate >/dev/null 2>&1
docker run -d --name ov-web --network $NET -p 127.0.0.1:3917:3000 -e HOSTNAME=:: -e CRON_SECRET="$CRON_SECRET_TEST" \
  -e DATABASE_URL="$CONTAINER_DATABASE_URL" -e DIRECT_URL="$CONTAINER_DATABASE_URL" "$IMAGE" >/dev/null
B=http://127.0.0.1:3917; wait_up $B

expect "container PID 1 is the standalone next-server" next-server "$(docker exec ov-web sh -c 'tr "\0" " " </proc/1/cmdline' | awk '{print $1}')"
expect "container user" node "$(docker exec ov-web id -un)"
expect "GET /api/health/live" 200 "$(code $B/api/health/live)"
expect "GET /api/health (DB reachable)" 200 "$(code $B/api/health)"
expect "cron, no auth header" 401 "$(code $B/api/cron/email-queue)"
expect "cron, spoofed x-vercel-cron" 401 "$(code -H 'x-vercel-cron: 1' $B/api/cron/email-queue)"
expect "cron, wrong bearer" 401 "$(code -H 'Authorization: Bearer nope' $B/api/cron/email-queue)"
expect "cron, correct bearer" 200 "$(code -H "Authorization: Bearer $CRON_SECRET_TEST" $B/api/cron/email-queue)"

# 3. Cron runner from the same image
out=$(docker run --rm --network $NET -e CRON_SECRET="$CRON_SECRET_TEST" -e CRON_BASE_URL=http://ov-web:3000 "$IMAGE" \
  node scripts/cron-runner.mjs --once /api/cron/email-queue 2>&1); rc=$?
echo "      $out"
expect "cron-runner --once exit code" 0 "$rc"
expect "cron-runner jobs listed" 8 "$(docker run --rm "$IMAGE" node scripts/cron-runner.mjs --list | wc -l)"

# 4. Production with no CRON_SECRET fails closed
docker run -d --name ov-web-nosecret --network $NET -p 127.0.0.1:3918:3000 "$IMAGE" >/dev/null
wait_up http://127.0.0.1:3918
expect "cron, CRON_SECRET unset in production" 503 "$(code http://127.0.0.1:3918/api/cron/email-queue)"

[ $FAILED = 0 ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
exit $FAILED
