---
name: verify-csp-before-push
description: Verify Content-Security-Policy changes (especially Clerk's clerkMiddleware contentSecurityPolicy option) locally before pushing to production
---
# Verify CSP Before Push

## When to use
- Modifying `clerkMiddleware({ contentSecurityPolicy: ... })` or any other middleware that emits a `Content-Security-Policy` header.
- Changing `script-src`, `img-src`, `connect-src`, or `frame-src` directives anywhere in middleware or `next.config.ts` headers.
- Re-attempting a CSP fix after a previous CSP push broke production.
- Reviewing a PR that touches `src/middleware.ts` or any Clerk auth wrapper.

## How to apply
1. **Enumerate every external origin the app loads** before touching CSP. Grep `next.config.ts` `images.remotePatterns`, `<img src>`, `fetch(`, `<iframe>`, `<script src>` for third-party hosts (Vercel Blob `*.public.blob.vercel-storage.com`, Replicate `replicate.delivery`, Stripe, Cloudflare Turnstile `challenges.cloudflare.com`, Google Maps, placeholders, analytics, etc.). Write this list down — it is the ground truth for what each CSP directive must allow.
2. **Predict the CSP Clerk will emit** by invoking Clerk's CSP generator directly from Node (`node -e "..."` importing `@clerk/nextjs/server`) rather than trusting docs. Clerk's `strict: true` flag silently adds `'strict-dynamic'` to `script-src`, which **invalidates every other script-src entry** in browsers that support it — this is what broke the earlier push (`c35fbac`).
3. **Diff the predicted CSP against the origin list from step 1.** If any required origin is missing from `img-src`, `connect-src`, `frame-src`, or `script-src`, the push will regress production. Clerk's default `img-src` is only `'self' https://img.clerk.com` — almost always too restrictive for image-generation or media apps.
4. **Run the four gates locally and record each result before any push:**
   - Gate 1 — dev server healthy: `curl -I http://localhost:3000/<auth-route>` returns 200, no compile errors in dev log.
   - Gate 2 — CSP shape correct: verify directives via the Node generator call from step 2. Note explicitly that **Turbopack dev does not propagate middleware response headers to curl**, so absence of a CSP header in curl is not evidence of anything — only the generator output is authoritative for dev.
   - Gate 3 — protected page renders without console errors in a real browser.
   - Gate 4 — the actual failing user flow (e.g., "Continue with Google" → reaches `accounts.google.com`) completes end-to-end.
5. **If Gate 2 cannot be verified in dev** (Turbopack header stripping) AND the change touches directives beyond the one being fixed, run `next build && next start` and curl against the production server before pushing. Do not rely on "it looked right in the generator."
6. **Push only when all four gates pass.** Report each gate's result and evidence to the user before pushing; if any gate fails or is unverifiable, stop and surface the blocker.

## Rules
- Never push a CSP change without running all four gates and reporting the evidence.
- Never trust curl in Turbopack dev as proof a CSP header is present or absent — Turbopack strips middleware headers in dev.
- Never enable Clerk's `contentSecurityPolicy: { strict: true }` without auditing every script source in the app; `'strict-dynamic'` invalidates allowlisted script-src entries.
- Never accept Clerk's default `img-src` / `connect-src` / `frame-src` without cross-checking against `next.config.ts` `remotePatterns` and every third-party origin the app uses.
- Always enumerate required origins from the codebase first, then design the CSP to match — not the other way around.
- Always re-verify in a production build (`next build && next start`) when dev cannot expose the real header.
- Always report "pushed: yes/no" with per-gate evidence when finishing a CSP task.