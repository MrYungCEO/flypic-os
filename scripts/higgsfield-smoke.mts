/**
 * Live smoke test: POST a minimal valid body (built by the real catalog
 * builders) to each of the 6 Higgsfield endpoints and print status + body.
 *
 *   HIGGSFIELD_API_KEY=<key_id>:<key_secret> npx tsx scripts/higgsfield-smoke.mts
 *
 * Skips when HIGGSFIELD_API_KEY is unset. The key is never printed. Note: a
 * successful POST queues a real (billed) generation on that account.
 */
import { HIGGSFIELD_MODELS } from '../src/lib/higgsfield-catalog';

const BASE = 'https://api.higgsfield.ai';
const SAMPLE_IMAGE = 'https://upload.wikimedia.org/wikipedia/commons/a/a7/Camponotus_flavomarginatus_ant.jpg';

const key = process.env.HIGGSFIELD_API_KEY;
if (!key) {
    console.log('HIGGSFIELD_API_KEY not set — live smoke skipped.');
    process.exit(0);
}

let bad = 0;
for (const m of HIGGSFIELD_MODELS) {
    const body = m.buildInput({
        prompt: 'A calm ocean at sunrise, gentle waves',
        ...(m.mode === 'image-to-video' ? { imageUrl: SAMPLE_IMAGE } : {}),
    });
    const res = await fetch(`${BASE}${m.endpoint}`, {
        method: 'POST',
        headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
    });
    const text = (await res.text()).slice(0, 300);
    if (res.status === 400 || res.status === 422) bad++;
    console.log(`${res.status} POST ${m.endpoint}\n  body: ${JSON.stringify(body)}\n  resp: ${text}`);
}
process.exit(bad ? 1 : 0);
