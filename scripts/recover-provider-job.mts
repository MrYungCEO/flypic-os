/**
 * Owner-only: recover a provider job whose result we never collected (our old
 * in-request wait timed out while the provider kept running — and billing — it).
 *
 *   npx tsx scripts/recover-provider-job.mts --provider higgsfield \
 *     --request-id <id> --user <clerkUserId> [--model <modelId>] [--kind motion-transfer|video|image] \
 *     [--prompt "..."] [--dry-run]
 *
 * Needs the app's server env (DATABASE_URL, BYOK_ENCRYPTION_KEY / whatever
 * src/lib/byok decrypts with, S3_* storage) — run it where the app runs (e.g.
 * `fly ssh console -a flypic-web -C "npx tsx scripts/recover-provider-job.mts ..."`).
 *
 * GET-only against the provider, with the USER'S stored BYOK key, server-side.
 * Never POSTs (a fetch guard throws on any non-GET to a provider host). If the
 * request completed, the output is copied to our storage and saved to that
 * user's feed exactly once (re-running is a no-op: "already_saved"). If it is
 * still running, it is adopted as a durable job and the cron finishes it.
 * --dry-run reports the provider status without writing anything.
 */
import { recoverProviderJob } from '../src/lib/provider-jobs/recover';
import { GENJUTSU_MOTION_TRANSFER_ID } from '../src/lib/higgsfield';

function arg(name: string): string | undefined {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : undefined;
}

const provider = arg('provider') as 'higgsfield' | 'replicate' | undefined;
const requestId = arg('request-id');
const userId = arg('user');
const dryRun = process.argv.includes('--dry-run');
if (!provider || !['higgsfield', 'replicate'].includes(provider) || !requestId || !userId) {
    console.error('usage: recover-provider-job.mts --provider higgsfield|replicate --request-id <id> --user <clerkUserId> [--model <id>] [--kind motion-transfer|video|image] [--prompt "..."] [--dry-run]');
    process.exit(2);
}
const kind = (arg('kind') as 'motion-transfer' | 'video' | 'image' | undefined) ?? (provider === 'higgsfield' ? 'motion-transfer' : 'video');
const modelId = arg('model') ?? (kind === 'motion-transfer' && provider === 'higgsfield' ? GENJUTSU_MOTION_TRANSFER_ID : `${provider}/unknown`);

const result = await recoverProviderJob({ provider, requestId, userId, modelId, kind, prompt: arg('prompt'), dryRun });
console.log(JSON.stringify({ provider, requestId, userId, modelId, kind, dryRun, ...result }, null, 2));
process.exit(result.outcome === 'error' ? 1 : 0);
