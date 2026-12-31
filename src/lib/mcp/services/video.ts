/**
 * Service-layer wrapper for video generation. Mirrors POST /api/video.
 *
 * We intentionally skip a lot of the route's provider/model-specific param
 * massaging — the MCP-facing surface only exposes prompt + model + duration +
 * aspectRatio + optional start image (+ a source video for models that take
 * one). Power users who need the full schema can still use the studio UI.
 */

import { prisma } from '@/lib/db';
import { put, isStorageConfigured } from '@/lib/storage';
import { createPrediction, waitForPrediction, resolveReplicateKey } from '@/lib/replicate';
import { createAtlasTask, waitForAtlasTask, getAtlasCloudToken } from '@/lib/atlas-cloud';
import { providerSetupMessage } from '@/lib/byok/policy';
import { estimateVideoCost } from '@/lib/billingUtils';
import { checkProviderAccess } from '@/lib/plans/guard';
import { resolveHiggsfieldKey, runHiggsfield, isHiggsfieldModel, isHiggsfieldInputError, isHiggsfieldJobError, GENJUTSU_MOTION_TRANSFER_ID } from '@/lib/higgsfield';
import { videoInputFor, checkVideoInput, validateVideoFile, videoInputBody } from '@/lib/video-input';
import { ensureHiggsfieldModelRow } from '@/lib/higgsfield-models';
import { handoffHiggsfieldTimeout, handoffReplicateTimeout } from '@/lib/provider-jobs/handoff';
import { resolveModelVideoLength } from '@/lib/video-length';
import { sourceVideoSeconds } from '@/lib/video-probe';
import type { ProviderJobOutput } from '@/lib/provider-jobs/service';

export interface VideoInput {
    userId: string;
    userEmail: string;
    prompt: string;
    modelId?: string;
    duration?: string | number; // e.g. "5", "5s" or 5 — snapped to the model's real lengths
    aspectRatio?: string;
    startImage?: string;
    /** Extra reference images (public URLs), sent after startImage to Higgsfield. */
    referenceImages?: string[];
    /**
     * Source/reference video (public https URL) — only for models whose API
     * takes one (see `videoInputFor`); rejected for every other model.
     */
    videoUrl?: string;
    /** Output resolution for models that take one (e.g. Genjutsu 480p/720p/1080p). */
    resolution?: string;
    isPublic?: boolean;
}

export type VideoResult =
    | { kind: 'failed'; error: string; code?: string }
    /** Queued on the user's FlyPic Desktop (`local` provider) — finish with poll_job. */
    | { kind: 'job'; jobId: string; message: string }
    | { kind: 'video'; videoUrl: string; creditsUsed: number; predictionId: string };

export async function runVideoGeneration(input: VideoInput): Promise<VideoResult> {
    const dbUser = await prisma.user.findUnique({
        where: { id: input.userId },
        select: { credits: true },
    });
    if (!dbUser) return { kind: 'failed', error: 'User not found' };

    // `local` models (e.g. motion-swap) run on the user's FlyPic Desktop: free,
    // no provider key. Queued as a durable job, or a clear "open FlyPic Desktop".
    if (input.modelId) {
        const { routeLocalGeneration } = await import('@/lib/local-provider/route');
        const local = await routeLocalGeneration({
            userId: input.userId,
            modelId: input.modelId,
            body: {
                prompt: input.prompt,
                videoUrl: input.videoUrl,
                startImage: input.startImage,
                referenceImages: input.referenceImages,
                aspectRatio: input.aspectRatio,
                duration: input.duration,
                resolution: input.resolution,
                isPublic: input.isPublic,
            },
        });
        if (local) {
            if (local.status === 202) return { kind: 'job', jobId: String(local.body.jobId), message: String(local.body.message) };
            return { kind: 'failed', error: String(local.body.error), code: typeof local.body.code === 'string' ? local.body.code : undefined };
        }
    }

    const model = input.modelId
        ? (await prisma.aiModel.findUnique({ where: { modelId: input.modelId } }))
            ?? (isHiggsfieldModel(input.modelId) ? await ensureHiggsfieldModelRow(input.modelId, { userId: input.userId }) : null)
        : (await prisma.aiModel.findFirst({ where: { type: 'video', isDefault: true, isActive: true } }))
            ?? (await prisma.aiModel.findFirst({ where: { type: 'video', isActive: true } }));

    const videoModelId = model?.modelId || 'minimax/video-01';
    const provider = model?.provider || 'replicate';

    // Video gate: a video only goes to a model whose API takes one.
    const videoCap = videoInputFor(model ?? videoModelId);
    const sourceVideo = input.videoUrl?.trim() || null;
    const sourceSec = videoCap && sourceVideo ? await sourceVideoSeconds(sourceVideo, null) : null;
    const videoError = checkVideoInput(videoCap, sourceVideo)
        ?? (videoCap && sourceVideo ? validateVideoFile(videoCap, { name: sourceVideo, durationSec: sourceSec }) : null);
    if (videoError) return { kind: 'failed', error: videoError };
    // Same length contract as /api/video and the pickers (video-length.ts).
    const length = resolveModelVideoLength(model ?? { modelId: videoModelId }, input.duration, { sourceSec });
    if (length.impossible) return { kind: 'failed', error: length.message ?? 'No valid clip length for this model.' };
    // Prompt is optional only for video-driven models (e.g. Genjutsu motion transfer).
    if (!input.prompt?.trim() && !(videoCap && sourceVideo)) return { kind: 'failed', error: 'Prompt is required' };

    // Pure BYOK: runs on the user's own key or not at all.
    // Atlas Cloud is platform-only.
    const replicateKey = await resolveReplicateKey(input.userId);
    const providerLock = await checkProviderAccess(input.userId, provider);
    if (providerLock) return { kind: 'failed', error: providerLock.error || 'Upgrade required' };
    const higgsfieldKey = provider === 'higgsfield' ? await resolveHiggsfieldKey(input.userId) : null;
    const keySource = provider === 'atlas-cloud' ? 'none' : higgsfieldKey ? higgsfieldKey.source : replicateKey.source;
    if (keySource !== 'byok') {
        const needed = provider === 'atlas-cloud' ? null : provider === 'higgsfield' ? 'higgsfield' as const : 'replicate' as const;
        return { kind: 'failed', error: providerSetupMessage(needed) + ' Add it in FlyPic → Connect your AI.' };
    }

    // Only Higgsfield video models read extra reference images; elsewhere they
    // would be silently dropped (Replicate/Atlas take a single start frame).
    if (input.referenceImages?.length && provider !== 'higgsfield') {
        return {
            kind: 'failed',
            error: `Model "${videoModelId}" doesn't use referenceImages (only a single startImage). Pick a Higgsfield reference-to-video model (acceptsReference:true and maxReferences > 1 in list_models type=video) or pass the image as startImage.`,
        };
    }

    const durationSeconds = Math.max(1, Math.round(length.seconds ?? sourceSec ?? 5));

    const costEstimate = await estimateVideoCost(input.userId, videoModelId, durationSeconds, keySource);
    if (!costEstimate.canProceed) {
        return { kind: 'failed', error: costEstimate.blockReason || 'Cannot proceed with video generation' };
    }
    const creditCost = costEstimate.estimatedCredits;

    const baseInput: Record<string, any> = { prompt: input.prompt };
    if (input.aspectRatio) baseInput.aspect_ratio = input.aspectRatio;
    if (length.send && length.seconds != null) baseInput.duration = length.seconds;

    let videoUrl: string;
    let predictionId: string;
    // How a durable provider job saves the output if our inline wait runs out.
    const isMotion = videoModelId === GENJUTSU_MOTION_TRANSFER_ID;
    const handoffOutput = (): ProviderJobOutput => ({
        prompt: input.prompt || (isMotion ? 'Motion transfer (Genjutsu)' : sourceVideo ? 'Video-to-video' : 'Video'),
        model: videoModelId,
        generationType: 'video',
        aspectRatio: input.aspectRatio || null,
        isPublic: input.isPublic !== false,
        keySource,
        creditsUsed: creditCost,
        storagePrefix: isMotion ? 'motion-transfer/genjutsu' : 'video',
        contentType: 'video/mp4',
        ext: 'mp4',
    });

    if (provider === 'atlas-cloud') {
        const atlasToken = await getAtlasCloudToken();
        if (!atlasToken) return { kind: 'failed', error: 'Atlas Cloud API key not configured' };

        if (input.startImage) baseInput.images = [input.startImage];

        const task = await createAtlasTask(videoModelId, baseInput);
        const done = await waitForAtlasTask(task.id, 300_000);
        const out = done.outputs?.[0];
        if (!out) return { kind: 'failed', error: 'No video generated' };
        videoUrl = out;
        predictionId = task.id;
    } else if (provider === 'higgsfield') {
        if (!higgsfieldKey?.key) return { kind: 'failed', error: "Higgsfield isn't connected. Add your Higgsfield key under Connect your AI." };
        let run;
        try {
            run = await runHiggsfield(
                videoModelId,
                {
                    prompt: input.prompt ?? '',
                    imageUrl: input.startImage,
                    referenceImages: input.referenceImages,
                    duration: length.send ? length.seconds : null,
                    explicit: length.send ? { duration: length.seconds } : null,
                    videoUrl: sourceVideo,
                    resolution: input.resolution,
                },
                { userId: input.userId, key: higgsfieldKey.key, maxWaitMs: 280_000 },
            );
        } catch (err) {
            // User-facing: unreachable source image, or a failed job with its request id.
            if (isHiggsfieldInputError(err) || isHiggsfieldJobError(err)) return { kind: 'failed', error: (err as Error).message };
            // Our wait ended but Higgsfield is still running it: adopt, never resubmit.
            const handed = await handoffHiggsfieldTimeout(err, {
                userId: input.userId, modelId: videoModelId, kind: isMotion ? 'motion-transfer' : 'video', label: model?.name ?? videoModelId, output: handoffOutput(),
            });
            if (handed) return { kind: 'failed', error: handed.message };
            throw err;
        }
        videoUrl = run.url;
        predictionId = run.request.request_id;
    } else {
        const token = replicateKey.key;
        if (!token) return { kind: 'failed', error: 'Replicate API token not configured' };

        const [ownerAndName, version] = videoModelId.split(':');
        const [owner, name] = ownerAndName.split('/');
        if (!owner || !name) return { kind: 'failed', error: 'Invalid model ID format' };

        const modelLower = videoModelId.toLowerCase();
        if (input.startImage) {
            if (modelLower.includes('minimax')) baseInput.first_frame_image = input.startImage;
            else if (modelLower.includes('luma') || modelLower.includes('ray')) baseInput.start_image = input.startImage;
            else if (modelLower.includes('kling') || modelLower.includes('kwaivgi')) baseInput.start_image = input.startImage;
            else baseInput.image = input.startImage;
        }

        if (videoCap && sourceVideo) Object.assign(baseInput, videoInputBody(videoCap, sourceVideo));

        const prediction = await createPrediction(owner, name, baseInput, version, input.userId);
        const submittedAt = Date.now();
        let done;
        try {
            done = await waitForPrediction(prediction.id, 300_000, undefined, input.userId);
        } catch (err) {
            const handed = await handoffReplicateTimeout(err, {
                userId: input.userId, predictionId: prediction.id, modelId: videoModelId, submitModelId: videoModelId,
                input: baseInput, kind: 'video', label: model?.name ?? videoModelId, output: handoffOutput(), submittedAt,
            });
            if (handed) return { kind: 'failed', error: handed.message };
            throw err;
        }
        const out =
            typeof done.output === 'string'
                ? done.output
                : Array.isArray(done.output) && done.output.length > 0
                ? done.output[0]
                : null;
        if (!out) return { kind: 'failed', error: 'No video generated' };
        videoUrl = out;
        predictionId = done.id;
    }

    // Mirror /api/video: re-upload to Vercel Blob for permanence.
    let finalVideoUrl = videoUrl;
    if (isStorageConfigured()) {
        try {
            const res = await fetch(videoUrl);
            const blob = await res.blob();
            const stored = await put(`video-${input.userId}-${Date.now()}.mp4`, blob, { access: 'public' });
            finalVideoUrl = stored.url;
        } catch (e) {
            console.error('[mcp/video] Vercel Blob upload failed', e);
        }
    }

    await prisma.$transaction([
        prisma.generation.create({
            data: {
                userId: input.userId,
                prompt: input.prompt || (sourceVideo ? 'Video-to-video' : ''),
                imageUrl: finalVideoUrl,
                type: 'video',
                model: videoModelId,
                aspectRatio: input.aspectRatio || undefined,
                creditsUsed: creditCost,
                keySource,
                isPublic: input.isPublic !== false,
            },
        }),
    ]);

    return {
        kind: 'video',
        videoUrl: finalVideoUrl,
        creditsUsed: creditCost,
        predictionId,
    };
}

export interface MotionTransferInput {
    userId: string;
    userEmail: string;
    /** Public https URL of the source video whose motion is kept (4–30s). */
    videoUrl: string;
    /** 1–8 public https character reference images. */
    characterImages: string[];
    prompt?: string;
    resolution?: '480p' | '720p' | '1080p';
    isPublic?: boolean;
}

/** Higgsfield Genjutsu motion transfer — same pipeline as generate_video. */
export async function runMotionTransfer(input: MotionTransferInput): Promise<VideoResult> {
    const images = [...new Set(input.characterImages.map((u) => u.trim()).filter(Boolean))];
    if (!images.length) return { kind: 'failed', error: 'Add at least one character image.' };
    if (images.length > 8) return { kind: 'failed', error: 'Genjutsu takes up to 8 character images.' };
    return runVideoGeneration({
        userId: input.userId,
        userEmail: input.userEmail,
        prompt: input.prompt ?? '',
        modelId: GENJUTSU_MOTION_TRANSFER_ID,
        startImage: images[0],
        referenceImages: images.slice(1),
        videoUrl: input.videoUrl,
        resolution: input.resolution,
        isPublic: input.isPublic ?? false,
    });
}
