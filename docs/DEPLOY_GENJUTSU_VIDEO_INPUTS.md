# Deploy note — Genjutsu motion transfer + video inputs (branch `feat/genjutsu-video-inputs`)

Base: `54b6a59` (live on flypic.ai as Fly release v15). No schema migration and
no new env vars or secrets. The new code reuses the existing Higgsfield BYOK key
and storage (`S3_PUBLIC_BASE_URL`).

The deploy is not run from this branch. To ship it:

1. Merge to the deploy branch (expect a small overlap in `UnifiedStudio.tsx`
   with `feat/infinibot-oauth`: an import, a state hook, the `/api/video`
   body, and one JSX block next to the End-frame button).
2. Build args come from `deploy/fly/fly.toml` `[build.args]`. The Clerk
   publishable key must be the **production** `pk_live_…` from
   `../flypic/.env.local.bak-prod-clerk`. Never use `../flypic/.env.local`,
   which holds the dev key.

   ```bash
   PK=$(grep -E '^NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=' ../flypic/.env.local.bak-prod-clerk | cut -d= -f2- | tr -d '"')
   case "$PK" in pk_live_*) ;; *) echo "not a pk_live key — stop"; exit 1;; esac
   fly deploy -c deploy/fly/fly.toml -a flypic-web --remote-only \
     --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="$PK" \
     --build-arg S3_PUBLIC_BASE_URL="<the Tigris public base used for v15>"
   ```
   (The other build args — sign-in/up URLs, app/site URL — are already set in
   `fly.toml`. If `fly.toml` still has empty `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   / `S3_PUBLIC_BASE_URL`, pass them as above.)
3. Verify the prod key went into the bundle:
   ```bash
   curl -s https://flypic.ai/sign-in | grep -oE '/_next/static/chunks/[^"]+\.js' | sort -u \
     | while read c; do curl -s "https://flypic.ai$c" | grep -q pk_live_ && echo "pk_live in $c"; done
   ```
   At least one chunk must contain `pk_live_`, and none may contain `pk_test_`.
4. Smoke test after deploy with a test account that has a Higgsfield key:
   Motion Transfer → Higgsfield Genjutsu, 1 image + a 4–6s MP4 at 480p
   (cheapest: about $0.318/s). Expect a video in the feed. On failure the
   toast shows `request <id>`; search the Fly logs for that id
   (`[Higgsfield] request_id=…`).
5. Roll back: `fly releases -a flypic-web`, then
   `fly deploy -a flypic-web --image <v15 image>`.
