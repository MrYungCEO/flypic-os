#!/usr/bin/env bash
# Type-check gate for a feature branch on a base that is not tsc-clean.
#
# `npx tsc --noEmit` already fails on the base branch (pre-existing errors;
# next.config.ts sets typescript.ignoreBuildErrors). This script runs tsc and
# fails only if a file ADDED by this branch has a type error.
#
#   scripts/check-branch-types.sh [base-branch]   (default: feat/off-vercel)
set -uo pipefail
BASE="${1:-feat/off-vercel}"
cd "$(dirname "$0")/.."

LOG="$(mktemp)"
npx tsc --noEmit >"$LOG" 2>&1
TOTAL=$(grep -cE "error TS" "$LOG" || true)

ADDED="$(git diff --name-only --diff-filter=A "$BASE"..HEAD)"
BAD=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  if grep -F "$f(" "$LOG" | grep -q "error TS"; then
    grep -F "$f(" "$LOG" | grep "error TS"
    BAD=1
  fi
done <<< "$ADDED"

echo "tsc: $TOTAL total error(s) in the repo; files added since $BASE: $(echo "$ADDED" | grep -c .)"
if [ "$BAD" -ne 0 ]; then
  echo "FAIL: type errors in files added by this branch"
  exit 1
fi
echo "OK: no type errors in files added by this branch"
