/**
 * Recover a provider job we lost track of (e.g. our old in-request wait timed
 * out while the provider kept running and billing it). GET-only: looks the
 * request up with the USER'S stored BYOK key, and if it completed, saves the
 * output into that user's feed through the normal durable-job finalizer.
 *
 * Used by scripts/recover-provider-job.mts. Never POSTs to a provider: a fetch
 * guard rejects any non-GET to a provider host for the whole run, and the
 * adopted job is marked as already at its submit limit so nothing resubmits it.
 */

import { prisma as defaultPrisma } from '@/lib/db';
import { DEFAULT_ADAPTERS } from './adapters';
import { MAX_SUBMITS, type ProviderJobKind, type ProviderJobProvider } from './config';
import {
    adoptProviderRequest,
    defaultProviderJobDeps,
    findProviderJobByRequestId,
    providerJobView,
    tickProviderJob,
    type ProviderJobDeps,
    type ProviderJobView,
} from './service';

export const PROVIDER_HOSTS = ['api.higgsfield.ai', 'api.replicate.com'];

/** Run `fn` with a global fetch that throws on any non-GET/HEAD request to a provider API host. */
export async function withGetOnlyProviderFetch<T>(fn: () => Promise<T>): Promise<T> {
    const real = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
        const method = String(init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
        let host = '';
        try { host = new URL(url).host; } catch { /* relative */ }
        if (PROVIDER_HOSTS.includes(host) && method !== 'GET' && method !== 'HEAD') {
            throw new Error(`recovery guard: refusing ${method} ${host} — recovery is GET-only`);
        }
        return real(input as any, init);
    }) as typeof fetch;
    try {
        return await fn();
    } finally {
        globalThis.fetch = real;
    }
}

export interface RecoverInput {
    provider: ProviderJobProvider;
    requestId: string;
    userId: string;
    /** Feed metadata — the provider status body doesn't say which model ran. */
    modelId: string;
    kind?: ProviderJobKind;
    prompt?: string;
    label?: string;
    /** Report only: no DB writes, no storage upload. */
    dryRun?: boolean;
}

export type RecoverResult =
    | { outcome: 'already_saved'; job: ProviderJobView }
    | { outcome: 'saved'; job: ProviderJobView }
    | { outcome: 'adopted_pending'; job: ProviderJobView | null; providerStatus: string }
    | { outcome: 'would_save' | 'would_adopt'; providerStatus: string; outputUrl?: string }
    | { outcome: 'provider_failed'; providerStatus: string; message: string }
    | { outcome: 'error'; message: string };

export async function recoverProviderJob(input: RecoverInput, depsIn?: Partial<ProviderJobDeps>): Promise<RecoverResult> {
    const deps = { ...defaultProviderJobDeps(), ...(depsIn ?? {}) };
    const db = deps.prisma ?? defaultPrisma;
    return withGetOnlyProviderFetch(async () => {
        const user = await db.user.findUnique({ where: { id: input.userId }, select: { id: true } });
        if (!user) return { outcome: 'error', message: `No user ${input.userId}` };

        // Idempotent: a job for this request id already exists → never save twice.
        const existing = await findProviderJobByRequestId(input.provider, input.requestId, deps);
        if (existing) {
            if (existing.userId !== input.userId) return { outcome: 'error', message: `Request ${input.requestId} belongs to a different user's job` };
            if (existing.status === 'succeeded') return { outcome: 'already_saved', job: providerJobView(existing, deps.now()) };
            if (!input.dryRun && existing.status !== 'failed') {
                await tickProviderJob(existing.id, { force: true, minIntervalMs: 0, deps });
                const fresh = await db.job.findUnique({ where: { id: existing.id } });
                const v = providerJobView(fresh, deps.now());
                return v.state === 'succeeded' ? { outcome: 'saved', job: v } : { outcome: 'adopted_pending', job: v, providerStatus: v.providerStatus ?? 'unknown' };
            }
        }

        const key = await deps.resolveKey(input.userId, input.provider);
        if (!key) return { outcome: 'error', message: `User ${input.userId} has no stored ${input.provider} BYOK key` };
        const adapter = (deps.adapters ?? DEFAULT_ADAPTERS)[input.provider];
        let poll;
        try {
            poll = await adapter.poll(input.requestId, key, {});
        } catch (err) {
            return { outcome: 'error', message: (err as Error).message };
        }
        if (poll.state === 'failed') return { outcome: 'provider_failed', providerStatus: poll.status, message: poll.message };
        if (input.dryRun) {
            return poll.state === 'succeeded'
                ? { outcome: 'would_save', providerStatus: poll.status, outputUrl: poll.outputUrl }
                : { outcome: 'would_adopt', providerStatus: poll.status };
        }

        const kind = input.kind ?? 'video';
        const { jobId } = await adoptProviderRequest(
            {
                userId: input.userId,
                provider: input.provider,
                modelId: input.modelId,
                kind,
                keySource: 'byok',
                requestId: input.requestId,
                origin: 'recovery',
                // At the submit limit: nothing ever resubmits a recovered job.
                attempts: MAX_SUBMITS,
                params: {
                    submitModelId: input.modelId,
                    input: {},
                    label: input.label ?? input.modelId,
                    output: {
                        prompt: input.prompt ?? (kind === 'motion-transfer' ? 'Motion transfer (recovered)' : 'Video (recovered)'),
                        model: input.modelId,
                        generationType: kind === 'image' ? 'image' : 'video',
                        isPublic: false,
                        keySource: 'byok',
                        creditsUsed: 0,
                        storagePrefix: kind === 'motion-transfer' ? 'motion-transfer/recovered' : 'video/recovered',
                        contentType: kind === 'image' ? 'image/png' : 'video/mp4',
                        ext: kind === 'image' ? 'png' : 'mp4',
                    },
                },
            },
            deps
        );
        await tickProviderJob(jobId, { force: true, minIntervalMs: 0, deps });
        const v = providerJobView(await db.job.findUnique({ where: { id: jobId } }), deps.now());
        if (v.state === 'succeeded') return { outcome: 'saved', job: v };
        return { outcome: 'adopted_pending', job: v, providerStatus: v.providerStatus ?? poll.status };
    });
}
