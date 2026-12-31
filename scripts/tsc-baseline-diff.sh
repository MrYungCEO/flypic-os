#!/usr/bin/env bash
# Type-check gate for a repo whose `tsc --noEmit` already fails on the base
# (next.config has ignoreBuildErrors). Exits 0 only if HEAD adds no NEW tsc
# errors compared with BASE (default 54b6a59); the plain `npx tsc --noEmit`
# exit code is 2 on both because of pre-existing errors.
#   scripts/tsc-baseline-diff.sh [base-ref]
set -u
BASE="${1:-54b6a59}"
ROOT="$(git rev-parse --show-toplevel)"
TMP="$(mktemp -d /dev/shm/tsc-base-XXXX)"
cleanup() { git -C "$ROOT" worktree remove --force "$TMP/wt" >/dev/null 2>&1; rm -rf "$TMP"; }
trap cleanup EXIT
git -C "$ROOT" worktree add --detach "$TMP/wt" "$BASE" >/dev/null 2>&1 || { echo "cannot create worktree for $BASE"; exit 3; }
ln -s "$ROOT/node_modules" "$TMP/wt/node_modules"
# file + error code only: tsc prints union members in an unstable order, so
# full messages differ between runs with no real change.
norm() { grep -E "error TS" | sed -E 's/\([0-9]+,[0-9]+\): error (TS[0-9]+).*/ \1/' | sort; }
(cd "$TMP/wt" && npx tsc --noEmit -p . 2>&1; echo "base tsc exit=$?" >&2) | norm > "$TMP/base.txt"
(cd "$ROOT" && npx tsc --noEmit -p . 2>&1; echo "head tsc exit=$?" >&2) | norm > "$TMP/head.txt"
echo "base errors: $(wc -l < "$TMP/base.txt")  head errors: $(wc -l < "$TMP/head.txt")"
NEW="$(diff <(uniq -c "$TMP/base.txt") <(uniq -c "$TMP/head.txt") | grep "^>" || true)"
if [ -n "$NEW" ]; then echo "NEW tsc errors:"; echo "$NEW"; exit 1; fi
echo "no new tsc errors vs $BASE"
