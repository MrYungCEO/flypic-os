/**
 * Live check of the Genjutsu motion-transfer contract through the real client
 * (body builder, source pre-check, poll, retry). BILLED per input second.
 *
 *   HIGGSFIELD_API_KEY=<key_id>:<key_secret> \
 *   GENJUTSU_VIDEO_URL=<public https mp4, 4–30s> GENJUTSU_IMAGE_URL=<public https image> \
 *   npx tsx scripts/higgsfield-genjutsu-smoke.mts
 *
 * Uses 480p (cheapest). Skips when any variable is unset. The key is never printed.
 */
import { runHiggsfield, GENJUTSU_MOTION_TRANSFER_ID, prepareHiggsfieldRequest } from '../src/lib/higgsfield';

const key = process.env.HIGGSFIELD_API_KEY;
const videoUrl = process.env.GENJUTSU_VIDEO_URL;
const imageUrl = process.env.GENJUTSU_IMAGE_URL;
if (!key || !videoUrl || !imageUrl) {
    console.log('HIGGSFIELD_API_KEY / GENJUTSU_VIDEO_URL / GENJUTSU_IMAGE_URL not set — live Genjutsu smoke skipped.');
    process.exit(0);
}
const params = { prompt: '', videoUrl, imageUrl, resolution: '480p' };
console.log('body:', JSON.stringify(prepareHiggsfieldRequest(GENJUTSU_MOTION_TRANSFER_ID, params).input));
try {
    const r = await runHiggsfield(GENJUTSU_MOTION_TRANSFER_ID, params, { key, maxWaitMs: 900_000 });
    console.log(`OK request_id=${r.request.request_id} output=${r.url}`);
} catch (err) {
    console.log(`FAILED: ${(err as Error).message}`);
    process.exit(1);
}
