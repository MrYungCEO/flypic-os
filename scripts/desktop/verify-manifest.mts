/**
 * Check every download in the requirements manifest against its host
 * (owner tool — needs the network, never run by the tests):
 *
 *   npx tsx scripts/desktop/verify-manifest.mts
 *   HF_TOKEN=hf_… npx tsx scripts/desktop/verify-manifest.mts     # also checks gated repos
 *   npx tsx scripts/desktop/verify-manifest.mts --strict          # also fail on skipped/optional items
 *
 * Exit code: 1 when a sourced public item is unreachable or its size / sha256
 * differs from the manifest. Entries with no public source yet (`krea2-unet`)
 * and gated repos that require a user-supplied HF_TOKEN (`klein-unet`) are
 * reported as SKIP/OPTIONAL when HF_TOKEN is unset and only fail with --strict.
 *
 * Uses HEAD requests only (nothing is downloaded): follows 301/302/307/308
 * redirects while stopping on Hugging Face responses that carry `X-Linked-Size`
 * and `X-Linked-ETag` (before the final CDN hop strips those headers).
 */

import { REQUIREMENTS, isModelRequirement } from '../../src/lib/local-models/requirements';

const REDIRECT_STATUSES = new Set([301, 302, 307, 308]);
const MAX_REDIRECTS = 5;

/** HEAD with retries — a flaky connection must not read as "the manifest is wrong". */
async function headOnce(url: string, headers: Record<string, string>): Promise<Response> {
    let last: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
        try {
            return await fetch(url, { method: 'HEAD', redirect: 'manual', headers, signal: AbortSignal.timeout(30_000) });
        } catch (err) {
            last = err;
            await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
        }
    }
    throw last;
}

/**
 * Perform a HEAD request following 301/302/307/308 redirects safely.
 * For Hugging Face model files, stops as soon as a response includes
 * `x-linked-etag` (Hugging Face's LFS checksum header) so repo renames (307)
 * are followed to the canonical repo while CDN redirects (302) preserve metadata.
 */
async function headFollow(url: string, initialHeaders: Record<string, string>, stopOnHfLinked: boolean): Promise<Response> {
    let currentUrl = url;
    let currentHeaders = { ...initialHeaders };

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const res = await headOnce(currentUrl, currentHeaders);
        const hasHfLinked = Boolean(res.headers.get('x-linked-etag') || res.headers.get('x-linked-size'));
        if (stopOnHfLinked && hasHfLinked) return res;

        if (!REDIRECT_STATUSES.has(res.status)) return res;

        const location = res.headers.get('location');
        if (!location) return res;

        const prevOrigin = new URL(currentUrl).origin;
        const next = new URL(location, currentUrl);
        if (stopOnHfLinked && next.hostname !== 'huggingface.co') {
            // Crossing from huggingface.co to CDN without x-linked-* headers: return current response.
            return res;
        }
        if (next.origin !== prevOrigin) {
            // Never forward Authorization across origins.
            const { Authorization: _drop, ...rest } = currentHeaders;
            void _drop;
            currentHeaders = rest;
        }
        currentUrl = next.toString();
    }
    throw new Error(`too many redirects (>${MAX_REDIRECTS}) for ${url}`);
}

let bad = 0;
const skipped: string[] = [];
const strict = process.argv.includes('--strict');
const hasHfToken = Boolean(process.env.HF_TOKEN);

for (const r of REQUIREMENTS) {
    if (r.kind === 'workflow') continue;
    if (r.source === null) {
        skipped.push(r.id);
        console.log(`○ ${r.id}: SKIP/OPTIONAL — no public source URL yet (BYO local file)`);
        continue;
    }
    const isHf = new URL(r.source).hostname === 'huggingface.co';
    const isGated = isModelRequirement(r) && r.auth === 'huggingface';
    const headers: Record<string, string> = isHf && hasHfToken ? { Authorization: `Bearer ${process.env.HF_TOKEN}` } : {};

    try {
        const res = await headFollow(r.source, headers, isModelRequirement(r) && isHf);
        if (res.status === 401 || res.status === 403) {
            if (!hasHfToken || isGated) {
                skipped.push(r.id);
                console.log(`○ ${r.id}: SKIP/OPTIONAL — gated (HTTP ${res.status}); set HF_TOKEN to verify`);
                continue;
            }
            bad++;
            console.log(`✗ ${r.id}: HTTP ${res.status} with HF_TOKEN set ${r.source}`);
            continue;
        }
        if (res.status >= 400) {
            bad++;
            console.log(`✗ ${r.id}: HTTP ${res.status} ${r.source}`);
            continue;
        }
        if (!isModelRequirement(r) || !isHf) {
            console.log(`✓ ${r.id}: reachable (HTTP ${res.status})`);
            continue;
        }
        const size = Number(res.headers.get('x-linked-size'));
        const sha = (res.headers.get('x-linked-etag') || '').replace(/"/g, '');
        const problems = [
            size && size !== r.sizeBytes ? `size ${size} ≠ manifest ${r.sizeBytes}` : '',
            sha && r.sha256 && sha !== r.sha256 ? `sha256 ${sha} ≠ manifest ${r.sha256}` : '',
            !sha ? 'host sent no checksum (redirect did not resolve to x-linked-etag)' : '',
        ].filter(Boolean);
        if (problems.length) bad++;
        console.log(`${problems.length ? '✗' : '✓'} ${r.id}${problems.length ? `: ${problems.join('; ')}` : ''}`);
    } catch (err) {
        bad++;
        console.log(`✗ ${r.id}: could not reach the host after 5 tries (${err instanceof Error ? err.message : err})`);
    }
}

console.log(bad ? `\n${bad} sourced item(s) failed (unreachable, or size / sha256 differs from the manifest)` : '\nEvery checked source matches the manifest');
if (skipped.length) console.log(`${skipped.length} SKIP/OPTIONAL item(s) not checked: ${skipped.join(', ')}`);
process.exit(bad || (strict && skipped.length) ? 1 : 0);
