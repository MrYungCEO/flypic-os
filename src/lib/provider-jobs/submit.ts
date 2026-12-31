/**
 * Route helpers: submit a long provider job and return at once.
 * Callers do their own validation / plan / BYOK gates first, exactly as before.
 */

import { NextResponse } from 'next/server';
import { createHiggsfieldRequest, prepareAndCheckHiggsfield, type HiggsfieldGenParams } from '@/lib/higgsfield';
import { createPrediction } from '@/lib/replicate';
import { submitProviderJob, ProviderSubmitError, type ProviderJobOutput, type ProviderJobDeps } from './service';
import type { ProviderJobKind } from './config';

export interface ProviderJobAccepted {
    jobId: string;
    provider: 'higgsfield' | 'replicate' | 'local';
    requestId: string;
    typicalSec: number;
    maxAgeSec: number;
}

/**
 * Higgsfield: prepare + reachability-check (throws HiggsfieldInputError before
 * any paid call), POST once, persist the job. Throws ProviderSubmitError if
 * the POST itself fails (job row is marked failed).
 */
export async function submitHiggsfieldJob(args: {
    userId: string;
    /** The model the user picked (t2v/i2v variant is resolved from it). */
    modelId: string;
    params: HiggsfieldGenParams;
    key: string;
    kind: ProviderJobKind;
    label?: string;
    output: ProviderJobOutput;
    requestedSeconds?: number | null;
    deps?: Partial<ProviderJobDeps>;
}): Promise<ProviderJobAccepted> {
    const { model, input } = await prepareAndCheckHiggsfield(args.modelId, args.params, args.key);
    const r = await submitProviderJob(
        {
            userId: args.userId,
            provider: 'higgsfield',
            modelId: args.modelId,
            kind: args.kind,
            keySource: 'byok',
            requestedSeconds: args.requestedSeconds,
            params: { submitModelId: model.id, input, label: args.label, output: args.output },
        },
        async () => {
            const created = await createHiggsfieldRequest(model.id, input, null, args.key);
            return { requestId: created.request_id, statusUrl: created.status_url ?? null, raw: created };
        },
        args.deps
    );
    return { ...r, provider: 'higgsfield' };
}

/** Replicate: create the prediction (returns at once), persist the job. */
export async function submitReplicateJob(args: {
    userId: string;
    modelId: string;
    owner: string;
    name: string;
    version?: string;
    input: Record<string, unknown>;
    kind: ProviderJobKind;
    label?: string;
    output: ProviderJobOutput;
    requestedSeconds?: number | null;
    deps?: Partial<ProviderJobDeps>;
    /** Test seam (defaults to the real Replicate client). */
    createPrediction?: typeof createPrediction;
}): Promise<ProviderJobAccepted> {
    const create = args.createPrediction ?? createPrediction;
    const submitModelId = `${args.owner}/${args.name}${args.version ? `:${args.version}` : ''}`;
    const r = await submitProviderJob(
        {
            userId: args.userId,
            provider: 'replicate',
            modelId: args.modelId,
            kind: args.kind,
            keySource: 'byok',
            requestedSeconds: args.requestedSeconds,
            params: { submitModelId, input: args.input, label: args.label, output: args.output },
        },
        async () => {
            const p = await create(args.owner, args.name, args.input, args.version, args.userId);
            return { requestId: p.id, statusUrl: null, raw: { id: p.id, status: p.status } };
        },
        args.deps
    );
    return { ...r, provider: 'replicate' };
}

/**
 * 202 body every long-job route returns. `predictionId` / `requestId` stay
 * for old clients; new clients bind a generating card to `jobId`.
 */
export function providerJobAcceptedResponse(a: ProviderJobAccepted, extra: Record<string, unknown> = {}) {
    return NextResponse.json(
        {
            jobId: a.jobId,
            status: 'processing',
            provider: a.provider,
            requestId: a.requestId,
            predictionId: a.requestId,
            typicalSec: a.typicalSec,
            maxAgeSec: a.maxAgeSec,
            ...extra,
        },
        { status: 202 }
    );
}
