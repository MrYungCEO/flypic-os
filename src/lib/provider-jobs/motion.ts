/**
 * Motion-swap submit: the ONE place a MOTION_MODELS entry is turned into a
 * durable provider job (docs/DURABLE_JOBS.md). /api/motion-transfer calls it
 * after its own validation / plan / BYOK gates, for every model — nothing
 * here waits for the provider to finish.
 */

import { motionHiggsfieldParams, motionLength, type MotionModel, type MotionProvider } from '@/lib/motion-models';
import type { createPrediction } from '@/lib/replicate';
import { submitHiggsfieldJob, submitReplicateJob, type ProviderJobAccepted } from './submit';
import type { ProviderJobDeps, ProviderJobOutput } from './service';

/** Which durable submit adapter a motion provider goes through. */
export const MOTION_SUBMIT_ADAPTERS: Record<MotionProvider, 'submitHiggsfieldJob' | 'submitReplicateJob'> = {
    higgsfield: 'submitHiggsfieldJob',
    replicate: 'submitReplicateJob',
};

export interface MotionJobRequest {
    userId: string;
    /** The user's own provider key (Higgsfield only; Replicate resolves it by userId). */
    key?: string | null;
    /** What the user typed. */
    prompt: string;
    videoUrl: string;
    /** Character image(s), first = main. */
    imageUrls: readonly string[];
    resolution?: string | null;
    /** Source video length from the client (seconds), when known. */
    sourceSec?: number | null;
    /** User-chosen output length (reference-guided models only; motion control follows the source). */
    outputSec?: number | null;
    /** @deprecated Replicate Kling motion control has no duration field — ignored. */
    duration?: number | null;
}

/** Replicate Kling motion-control body. */
export function replicateMotionInput(req: MotionJobRequest): Record<string, unknown> {
    const input: Record<string, unknown> = {
        image: req.imageUrls[0],
        video: req.videoUrl,
        mode: req.resolution === '1080p' ? 'pro' : 'std',
    };
    if (req.prompt.trim()) input.prompt = req.prompt.trim();
    // No `duration`: the schema has none — the output follows the motion video.
    return input;
}

const roundSec = (n: number | null | undefined) => (typeof n === 'number' && n > 0 ? Math.round(n) : null);

function feedOutput(model: MotionModel, prompt: string, storagePrefix: string): ProviderJobOutput {
    return {
        prompt: prompt.trim() || (model.provider === 'replicate' ? 'Motion transfer' : `Motion transfer (${model.label})`),
        model: model.modelId,
        generationType: 'video',
        isPublic: false,
        keySource: 'byok',
        creditsUsed: 0,
        storagePrefix,
        contentType: 'video/mp4',
        ext: 'mp4',
    };
}

/**
 * Submit one motion-swap job: ONE provider POST, a persisted Job row, and the
 * 202 payload. Throws HiggsfieldInputError (bad input, before any paid call)
 * or ProviderSubmitError (the POST failed; the job row is marked failed).
 */
export async function submitMotionJob(
    model: MotionModel,
    req: MotionJobRequest,
    opts: { deps?: Partial<ProviderJobDeps>; createPrediction?: typeof createPrediction } = {}
): Promise<ProviderJobAccepted> {
    const provider: MotionProvider = model.provider;
    switch (provider) {
        case 'higgsfield': {
            if (!req.key) throw new Error(`${model.label} needs the user's Higgsfield key`);
            return submitHiggsfieldJob({
                userId: req.userId,
                modelId: model.modelId,
                key: req.key,
                kind: 'motion-transfer',
                label: model.label,
                params: motionHiggsfieldParams(model, req),
                requestedSeconds: roundSec(motionLength(model, { sourceSec: req.sourceSec, requestedSec: req.outputSec }).seconds) ?? roundSec(req.sourceSec),
                output: feedOutput(model, req.prompt, `motion-transfer/${model.key}`),
                deps: opts.deps,
            });
        }
        case 'replicate': {
            const [ownerAndName, version] = model.modelId.split(':');
            const [owner, name] = ownerAndName.split('/');
            return submitReplicateJob({
                userId: req.userId,
                modelId: model.modelId,
                owner,
                name,
                version,
                input: replicateMotionInput(req),
                kind: 'motion-transfer',
                label: model.label,
                requestedSeconds: roundSec(req.sourceSec) ?? req.duration ?? null,
                output: feedOutput(model, req.prompt, 'motion-transfer/kling'),
                deps: opts.deps,
                createPrediction: opts.createPrediction,
            });
        }
        default: {
            const never: never = provider;
            throw new Error(`motion provider ${String(never)} has no durable submit adapter`);
        }
    }
}
