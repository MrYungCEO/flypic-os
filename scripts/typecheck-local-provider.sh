#!/usr/bin/env bash
# Typecheck the whole program, fail only on errors in the local-provider change set.
# (The repo has pre-existing tsc errors elsewhere, so plain `tsc --noEmit` always exits 2.)
set -uo pipefail
cd "$(dirname "$0")/.."
TSC="./node_modules/.bin/tsc"
if [ ! -x "$TSC" ]; then
  echo "local-provider typecheck failed: missing $TSC (run pnpm install first)" >&2
  exit 1
fi
OUT=$("$TSC" --noEmit -p tsconfig.json 2>&1)
HITS=$(printf '%s\n' "$OUT" | grep -E '^src/.*error TS' | grep -E 'src/lib/local-provider/|src/lib/provider-jobs/|src/app/api/providers/local/|src/app/api/models/route|src/app/api/video/route|src/app/api/generate/route|src/app/api/byok/status|src/lib/mcp/|src/lib/oauth/scopes|src/hooks/useProviderReadiness|src/components/byok/|src/components/motion/|src/components/MotionTransferPage|src/hooks/useLocalMotionModels|src/app/api/motion-transfer/' || true)
TOTAL=$(printf '%s\n' "$OUT" | grep -cE 'error TS' || true)
echo "tsc errors repo-wide (pre-existing baseline): $TOTAL"
if [ -n "$HITS" ]; then echo "errors in local-provider change set:"; echo "$HITS"; exit 1; fi
echo "local-provider change set: 0 type errors"
