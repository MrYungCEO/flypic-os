/**
 * Generation-side routing for `local` models: used by /api/video,
 * /api/generate and the MCP tools before any BYOK / credit gate (it applies
 * its own Pro gate).
 *
 *   not a local model          → null (caller continues with the cloud path)
 *   caller not on Pro          → 402 { code: 'local_pro_required' } (FlyPic Desktop is a Pro feature)
 *   no online desktop worker   → 409 { code: 'local_worker_required', hint } (NOT a provider-key prompt)
 *   missing inputs             → 400
 *   otherwise                  → queued as a durable provider job → 202 { jobId, provider: 'local' }
 *
 * Free: no credits, no provider key.
 */

import { LOCAL_PROVIDER, LOCAL_WORKER_REQUIRED_CODE, LOCAL_BADGE, localHint, type LocalModelDef } from './catalog';
import { findLocalModel, localDeps, type AdvertisedModel, type LocalDeps } from './workers';
import { submitLocalJob } from '@/lib/provider-jobs/local';
import { localEntitlement, localProRequiredBody } from './entitlement';
import type { ProviderJobDeps } from '@/lib/provider-jobs/service';

export type LocalRouteResult = { status: number; body: Record<string, unknown> };

/** Media inputs the desktop downloads — must be fetchable URLs, never inline data. */
const MEDIA_FIELDS = ['video', 'referenceImage', 'startImage', 'endImage', 'image'] as const;
const SCALAR_FIELDS = [
    'prompt', 'negativePrompt', 'mode', 'aspectRatio', 'duration', 'resolution', 'width', 'height',
    'frames', 'length', 'fps', 'steps', 'cfg', 'seed', 'faceStrength', 'poseStrength', 'count',
    // Motion Swap (MiniMax H3 character replacement)
    'subject', 'aspect_ratio', 'durationSeconds', 'sampler', 'scheduler', 'keepAudio',
] as const;

function isFetchableUrl(v: unknown): v is string {
    if (typeof v !== 'string') return false;
    if (/^https:\/\//i.test(v)) return true;
    return process.env.NODE_ENV !== 'production' && /^http:\/\//i.test(v);
}

/**
 * Normalise a generation request body into the job input the desktop gets.
 * Aliases: videoUrl → video; referenceImage ← referenceImage | startImage | referenceImages[0] | image.
 * `params` (object) is merged last for model-specific knobs.
 */
export function localJobInput(body: Record<string, unknown>): { input: Record<string, unknown>; error: string | null } {
    const input: Record<string, unknown> = {};
    for (const k of SCALAR_FIELDS) {
        const v = body[k];
        if (v !== undefined && v !== null && v !== '' && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
            input[k] = typeof v === 'string' ? v.slice(0, 10_000) : v;
        }
    }
    const refs = Array.isArray(body.referenceImages) ? (body.referenceImages as unknown[]).filter((u) => typeof u === 'string') as string[] : [];
    const media: Record<string, unknown> = {
        video: body.video ?? body.videoUrl,
        referenceImage: body.referenceImage ?? body.startImage ?? refs[0] ?? body.image,
        startImage: body.startImage,
        endImage: body.endImage,
        image: body.image,
    };
    for (const k of MEDIA_FIELDS) {
        const v = typeof media[k] === 'string' ? (media[k] as string).trim() : media[k];
        if (v === undefined || v === null || v === '') continue;
        if (!isFetchableUrl(v)) return { input, error: `${k} must be an https URL (upload the file first; inline data can't be sent to FlyPic Desktop).` };
        input[k] = v;
    }
    if (refs.length) {
        if (!refs.every(isFetchableUrl)) return { input, error: 'referenceImages must be https URLs.' };
        input.referenceImages = refs.slice(0, 8);
    }
    if (body.params && typeof body.params === 'object' && !Array.isArray(body.params)) {
        try {
            if (JSON.stringify(body.params).length <= 8_000) Object.assign(input, body.params as Record<string, unknown>);
        } catch {
            /* ignore unserialisable params */
        }
    }
    return { input, error: null };
}

export function localWorkerRequiredBody(modelId: string, modelName: string | null | undefined): Record<string, unknown> {
    return {
        error: localHint(modelName, false),
        code: LOCAL_WORKER_REQUIRED_CODE,
        provider: LOCAL_PROVIDER,
        modelId,
        badge: LOCAL_BADGE,
        hint: localHint(modelName, false),
        action: 'open_flypic_desktop',
    };
}

/**
 * Route a generation for `modelId` to the user's desktop when it is a local
 * model. Returns null for every cloud model.
 */
export async function routeLocalGeneration(
    args: { userId: string; modelId: string | null | undefined; body: Record<string, unknown>; isPublic?: boolean },
    deps?: { local?: Partial<LocalDeps>; jobs?: Partial<ProviderJobDeps> }
): Promise<LocalRouteResult | null> {
    const found = await findLocalModel(args.userId, args.modelId, deps?.local);
    if (!found) return null;
    const def = found.def as LocalModelDef & AdvertisedModel;
    const modelId = def.modelId;

    // FlyPic Desktop is Pro-only — checked before the worker state so a non-Pro user gets the upgrade prompt.
    const ent = await localEntitlement(args.userId, localDeps(deps?.local).prisma);
    if (!ent.entitled) return { status: 402, body: { ...localProRequiredBody(ent.plan), provider: LOCAL_PROVIDER, modelId } };

    if (found.onlineWorkers.length === 0) {
        return { status: 409, body: localWorkerRequiredBody(modelId, def.name) };
    }

    const { input, error } = localJobInput(args.body);
    if (error) return { status: 400, body: { error, code: 'invalid_input', provider: LOCAL_PROVIDER } };
    // A single `referenceImage` satisfies `referenceImages` (the worker accepts it as an alias).
    const missing = (def.requiredInputs ?? []).filter(
        (k) => input[k] === undefined && !(k === 'referenceImages' && input.referenceImage !== undefined)
    );
    if (missing.length) {
        return { status: 400, body: { error: `${def.name} needs: ${missing.join(', ')}.`, code: 'missing_input', missing, provider: LOCAL_PROVIDER } };
    }
    if (!def.requiredInputs?.length && !input.prompt && !input.video && !input.referenceImage) {
        return { status: 400, body: { error: 'Prompt is required', code: 'missing_input', missing: ['prompt'], provider: LOCAL_PROVIDER } };
    }

    const isVideo = def.type === 'video';
    const accepted = await submitLocalJob(
        {
            userId: args.userId,
            modelId,
            kind: modelId === 'motion-swap' ? 'motion-transfer' : isVideo ? 'video' : 'image',
            input,
            label: def.name,
            output: {
                prompt: typeof input.prompt === 'string' ? input.prompt : def.name,
                model: modelId,
                generationType: isVideo ? 'video' : 'image',
                aspectRatio: typeof input.aspectRatio === 'string' ? input.aspectRatio : null,
                isPublic: args.isPublic ?? args.body.isPublic === true,
                contentType: isVideo ? 'video/mp4' : 'image/png',
                ext: isVideo ? 'mp4' : 'png',
                audit: { local: true },
            },
        },
        deps?.jobs
    );
    return {
        status: 202,
        body: {
            jobId: accepted.jobId,
            status: 'processing',
            provider: LOCAL_PROVIDER,
            requestId: accepted.requestId,
            predictionId: accepted.requestId,
            typicalSec: accepted.typicalSec,
            maxAgeSec: accepted.maxAgeSec,
            creditsUsed: 0,
            keySource: 'local',
            runsOn: 'desktop',
            message: `Sent to FlyPic Desktop — ${def.name} is running on your machine.`,
        },
    };
}
