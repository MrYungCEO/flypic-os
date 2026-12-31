import { NextResponse } from "next/server";
import { auth, currentUser } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { put } from "@/lib/storage";
import { estimateVideoCost } from "@/lib/billingUtils";
import { providerSetupResponse } from "@/lib/byok/guard";
import { getPrediction, resolveReplicateKey } from "@/lib/replicate";
import { prisma } from "@/lib/db";
import { captureGenerationFailure } from "@/lib/monitoring/sentry";
import { errorResponse } from "@/lib/errors";
import { getUserPlan, hasFeature } from "@/lib/plans/features";
import { buildFeatureCheck, featureLockedResponse } from "@/lib/plans/guard";
import { resolveHiggsfieldKey, isHiggsfieldInputError } from "@/lib/higgsfield";
import { videoInputFor, checkVideoInput, validateVideoFile, isPublicVideoUrl } from "@/lib/video-input";
import { DEFAULT_MOTION_MODEL_KEY, getMotionModel, motionLength, type MotionModel } from "@/lib/motion-models";
import { sourceVideoSeconds } from "@/lib/video-probe";
import { providerJobAcceptedResponse } from "@/lib/provider-jobs/submit";
import { submitMotionJob } from "@/lib/provider-jobs/motion";
import { ProviderSubmitError, findProviderJobByRequestId, providerJobView, tickProviderJob } from "@/lib/provider-jobs/service";
import { routeLocalGeneration } from "@/lib/local-provider/route";
import { localMotionBody } from "@/lib/local-provider/motion-local";

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Every model returns { jobId } at once (durable provider jobs —
// docs/DURABLE_JOBS.md); clients poll GET /api/jobs/:id. The selectable
// models (`model` form field) are MOTION_MODELS in src/lib/motion-models.ts —
// shared with the studio Motion mode and the page.
export const maxDuration = 300;

/** The Replicate motion model (the only non-Higgsfield entry in MOTION_MODELS). */
const MODEL_KEY = getMotionModel(DEFAULT_MOTION_MODEL_KEY)!.modelId;

export async function POST(req: Request) {
    let reservedCredits: number = 0;
    let userId: string | null = null;

    try {
        const { userId: authUserId } = await auth();
        const user = await currentUser();

        if (!authUserId || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        userId = authUserId;

        // Clone request to avoid body consumption issues
        const clonedReq = req.clone();
        
        let formData: FormData;
        try {
            formData = await clonedReq.formData();
        } catch (parseError: unknown) {
            console.error('[motion-transfer] Failed to parse FormData:', parseError);
            return NextResponse.json({ error: "We couldn't read your upload. Please try again." }, { status: 400 });
        }
        
        const imageFile = formData.get("image") as File | null;
        const videoFile = formData.get("video") as File | null;
        const preUploadedImageUrl = formData.get("imageUrl") as string | null;
        const preUploadedVideoUrl = formData.get("videoUrl") as string | null;
        const prompt = (formData.get("prompt") as string) || "";
        const resolution = (formData.get("resolution") as string) || "720p";
        const durationStr = formData.get("duration") as string | null;
        const modelKey = ((formData.get("model") as string) || DEFAULT_MOTION_MODEL_KEY).trim();
        const motionModel = getMotionModel(modelKey);

        if (!motionModel) {
            // `local` models (Motion Swap = MiniMax H3 character replacement on the
            // user's FlyPic Desktop): queued for their desktop worker as a
            // 'motion-transfer' job — free, no provider key, no credits.
            const local = await routeLocalGeneration({ userId: authUserId, modelId: modelKey, body: localMotionBody(formData) });
            if (local) return NextResponse.json(local.body, { status: local.status });
            return NextResponse.json({ error: `Unknown motion transfer model: ${modelKey}` }, { status: 400 });
        }
        if (motionModel.provider === 'higgsfield') {
            return higgsfieldMotionTransfer(motionModel, authUserId, user.emailAddresses[0]?.emailAddress ?? null, formData);
        }

        // Output follows the motion video (≤10s in image orientation); this is
        // the estimate/job length only — Kling motion control takes no duration.
        const sourceHint = parseFloat((formData.get("videoDurationSec") as string) || durationStr || '');
        const sourceSec = await sourceVideoSeconds(preUploadedVideoUrl, Number.isFinite(sourceHint) ? sourceHint : null);
        const parsedDuration = sourceSec ?? 5;
        const duration = Math.min(Math.round(parsedDuration), 10);

        // Validation — accept either file or pre-uploaded URL
        if (!imageFile && !preUploadedImageUrl) {
            return NextResponse.json({
                error: "Character Image is required",
                field: "image"
            }, { status: 400 });
        }

        if (!videoFile && !preUploadedVideoUrl) {
            return NextResponse.json({
                error: "Motion Video is required",
                field: "video"
            }, { status: 400 });
        }

        // Validate file types (only if files provided, not URLs)
        if (imageFile && !imageFile.type.startsWith('image/')) {
            return NextResponse.json({
                error: `Invalid image type: ${imageFile.type}. Please upload an image file.`,
                field: "image"
            }, { status: 400 });
        }

        if (videoFile && !videoFile.type.startsWith('video/')) {
            return NextResponse.json({
                error: `Invalid video type: ${videoFile.type}. Please upload a video file.`,
                field: "video"
            }, { status: 400 });
        }

        console.log('[motion-transfer] Processing request:', {
            imageFile: imageFile?.name || preUploadedImageUrl,
            videoFile: videoFile?.name || preUploadedVideoUrl,
            imageType: imageFile?.type || 'pre-uploaded',
            videoType: videoFile?.type || 'pre-uploaded',
            imageSize: imageFile?.size || 'N/A',
            videoSize: videoFile?.size || 'N/A',
            prompt: prompt?.substring(0, 50),
            resolution,
            duration
        });

        const locked = await planGate(motionModel, userId);
        if (locked) return locked;

        // 1. Calculate Estimated Cost
        // Pure BYOK: runs on the user's own Replicate key or not at all.
        const { source: keySource } = await resolveReplicateKey(userId);
        if (keySource !== 'byok') {
            return providerSetupResponse('replicate');
        }
        const estimate = await estimateVideoCost(userId, MODEL_KEY, duration, keySource);
        if (!estimate.canProceed) {
            return NextResponse.json({
                error: estimate.blockReason || "This video is longer than the model allows"
            }, { status: 403 });
        }
        // No credits are reserved or charged.
        reservedCredits = 0;

        // 3. Use pre-uploaded URLs or upload files to Blob Storage
        let finalImageUrl: string;
        let finalVideoUrl: string;

        if (preUploadedImageUrl && preUploadedVideoUrl) {
            // Files already uploaded to blob by client
            finalImageUrl = preUploadedImageUrl;
            finalVideoUrl = preUploadedVideoUrl;
            console.log('[motion-transfer] Using pre-uploaded URLs');
        } else {
            console.log('[motion-transfer] Uploading files to blob storage...');
            const timestamp = Date.now();

            const [imageUpload, videoUpload] = await Promise.all([
                imageFile ? put(`motion-transfer/image-${timestamp}-${imageFile.name}`, imageFile, {
                    access: 'public', contentType: imageFile.type
                }) : Promise.resolve({ url: preUploadedImageUrl! }),
                videoFile ? put(`motion-transfer/video-${timestamp}-${videoFile.name}`, videoFile, {
                    access: 'public', contentType: videoFile.type
                }) : Promise.resolve({ url: preUploadedVideoUrl! }),
            ]);

            finalImageUrl = imageUpload.url;
            finalVideoUrl = videoUpload.url;
        }

        console.log('[motion-transfer] Files ready:', { imageUrl: finalImageUrl, videoUrl: finalVideoUrl });

        // Source video limits from the model's schema (type/size via HEAD,
        // length from the client's <video> metadata).
        const klingCap = videoInputFor(MODEL_KEY);
        if (klingCap && preUploadedVideoUrl) {
            const meta = await headVideo(finalVideoUrl);
            const fileError = validateVideoFile(klingCap, {
                type: meta?.type ?? null,
                name: finalVideoUrl,
                size: meta?.size ?? null,
                durationSec: sourceSec,
            });
            if (fileError) return NextResponse.json({ error: fileError, field: "video" }, { status: 400 });
        }

        // 4. Create the prediction and persist it as a durable job — the
        // cron drain saves the result to the feed even if the tab is closed.
        try {
            const accepted = await submitMotionJob(motionModel, {
                userId,
                prompt,
                videoUrl: finalVideoUrl,
                imageUrls: [finalImageUrl],
                resolution,
                sourceSec,
            });
            console.log('[motion-transfer] Prediction created:', accepted.requestId, 'job', accepted.jobId);
            return providerJobAcceptedResponse(accepted, { reservedCredits, keySource, model: motionModel.modelId });
        } catch (err) {
            throw err instanceof ProviderSubmitError ? err.cause : err;
        }

    } catch (error: any) {
        captureGenerationFailure(error, {
            userId: userId || undefined,
            model: MODEL_KEY,
            action: 'motion-transfer',
            provider: 'replicate',
            extras: { reservedCredits },
        });


        return errorResponse(error, { context: 'motion-transfer' });
    }
}

/**
 * GET /api/motion-transfer?predictionId=xxx
 * Poll prediction status
 */
export async function GET(request: Request) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const predictionId = searchParams.get('predictionId');
        if (!predictionId) {
            return NextResponse.json({ error: 'predictionId required' }, { status: 400 });
        }

        // Predictions created by POST are durable jobs: the drain saves them to
        // the feed, so answer from the job (never create a second Generation).
        const job = await findProviderJobByRequestId('replicate', predictionId);
        if (job && job.userId === userId) {
            await tickProviderJob(job.id, { force: true });
            const view = providerJobView((await prisma.job.findUnique({ where: { id: job.id } })) ?? job);
            if (view.state === 'succeeded') return NextResponse.json({ status: 'completed', videoUrl: view.resultUrl, jobId: view.id });
            if (view.state === 'failed') return NextResponse.json({ status: 'failed', error: view.error, jobId: view.id });
            return NextResponse.json({ status: 'processing', progress: view.providerStatus ?? '', jobId: view.id });
        }

        const prediction = await getPrediction(predictionId, userId);

        if (prediction.status === 'succeeded') {
            let videoUrl: string;
            if (typeof prediction.output === 'string') {
                videoUrl = prediction.output;
            } else if (Array.isArray(prediction.output)) {
                videoUrl = prediction.output[0];
            } else {
                return NextResponse.json({ error: 'Unexpected output format' }, { status: 500 });
            }

            // Save to history
            try {
                const user = await currentUser();
                await prisma.generation.create({
                    data: {
                        userId,
                        prompt: `Motion transfer`,
                        imageUrl: videoUrl,
                        type: 'video',
                        keySource: (await resolveReplicateKey(userId)).source,
                        isPublic: false,
                    }
                });
            } catch {}

            return NextResponse.json({ status: 'completed', videoUrl });
        }

        if (prediction.status === 'failed') {
            return NextResponse.json({
                status: 'failed',
                error: prediction.error || 'Motion transfer failed',
            });
        }

        // Still processing
        return NextResponse.json({
            status: prediction.status || 'processing',
            progress: prediction.logs?.split('\n').pop() || '',
        });
    } catch (error: unknown) {
        return errorResponse(error, { context: 'motion-transfer:poll' });
    }
}

/**
 * Higgsfield motion swap (Genjutsu, Kling motion control, Wan reference…):
 * source video + character image(s), already uploaded to public storage by
 * the client. Runs through the shared Higgsfield client — source video AND
 * images are reachability-checked before the paid submit, a generic failure
 * is retried once, and the real error + request id come back to the user.
 * Limits come from the model's catalog contract (MOTION_MODELS).
 */
async function higgsfieldMotionTransfer(model: MotionModel, userId: string, email: string | null, formData: FormData) {
    const modelId = model.modelId;
    const typedPrompt = ((formData.get("prompt") as string) || "").trim();
    const requestedResolution = ((formData.get("resolution") as string) || "").trim();
    const videoUrl = ((formData.get("videoUrl") as string) || "").trim();
    const imageUrls = [
        ...formData.getAll("imageUrls"),
        formData.get("imageUrl"),
    ]
        .filter((u): u is string => typeof u === 'string' && u.trim() !== '')
        .map((u) => u.trim());
    const uniqueImages = [...new Set(imageUrls)];
    // Real source length from the MP4 header; the client hint can be stale
    // (a trimmed clip sent with the original's length).
    const sourceSec = await sourceVideoSeconds(
        videoUrl || null,
        (formData.get("videoDurationSec") as string) || (formData.get("duration") as string) || null,
    );
    // The user's chosen output length (reference-guided models; motion control follows the source).
    const outputRaw = parseFloat((formData.get("outputSec") as string) || '');
    const outputSec = Number.isFinite(outputRaw) && outputRaw > 0 ? outputRaw : null;

    const cap = model.video;
    const videoError = checkVideoInput(cap, videoUrl);
    if (videoError) return NextResponse.json({ error: videoError, field: "video" }, { status: 400 });
    if (uniqueImages.length < model.images.min) {
        return NextResponse.json({ error: "Add at least one character image.", field: "image" }, { status: 400 });
    }
    if (uniqueImages.length > model.images.max) {
        return NextResponse.json({
            error: `${model.label} takes up to ${model.images.max} character image${model.images.max === 1 ? '' : 's'}.`,
            field: "image",
        }, { status: 400 });
    }
    let resolution: string | null = null;
    if (model.resolutions.length) {
        resolution = requestedResolution || model.defaultResolution;
        if (!resolution || !model.resolutions.includes(resolution)) {
            return NextResponse.json({ error: `Resolution must be ${model.resolutions.join(', ')}.`, field: "resolution" }, { status: 400 });
        }
    }

    const locked = await planGate(model, userId);
    if (locked) return locked;

    // Pure BYOK: the user's own Higgsfield key or nothing.
    const higgsfieldKey = await resolveHiggsfieldKey(userId);
    if (higgsfieldKey.source !== 'byok' || !higgsfieldKey.key) {
        return providerSetupResponse('higgsfield');
    }

    // Server-side source video check: type + size from the storage HEAD,
    // duration from the client's <video> metadata (when sent).
    const meta = await headVideo(videoUrl);
    const fileError = validateVideoFile(cap, {
        type: meta?.type ?? null,
        name: videoUrl,
        size: meta?.size ?? null,
        durationSec: sourceSec,
    });
    if (fileError) return NextResponse.json({ error: fileError, field: "video" }, { status: 400 });

    // Durable job: submit once and return { jobId } — the cron drain collects
    // the result into the feed (docs/DURABLE_JOBS.md). Every Higgsfield motion
    // model (Genjutsu, Kling MC, Wan R2V) can run past any HTTP timeout, and
    // Higgsfield bills it either way, so none of them waits in this request.
    try {
        const accepted = await submitMotionJob(model, {
            userId,
            key: higgsfieldKey.key,
            prompt: typedPrompt,
            videoUrl,
            imageUrls: uniqueImages,
            resolution,
            sourceSec,
            outputSec,
        });
        const length = motionLength(model, { sourceSec, requestedSec: outputSec });
        return providerJobAcceptedResponse(accepted, {
            model: modelId,
            duration: { requested: length.requested, seconds: length.seconds, adjusted: length.adjusted, message: length.message },
        });
    } catch (err) {
        if (isHiggsfieldInputError(err)) {
            return NextResponse.json({ error: err.message }, { status: 400 });
        }
        const cause = err instanceof ProviderSubmitError ? err.cause : err;
        captureGenerationFailure(cause, { userId, model: modelId, action: 'motion-transfer', provider: 'higgsfield' });
        return errorResponse(cause, { context: `motion-transfer:${model.key}` });
    }
}

/** Plan feature gate (same rule as /api/video): a 402 `feature_locked` response, or null. */
async function planGate(model: MotionModel, userId: string) {
    if (!model.planFeature) return null;
    const dbUser = await prisma.user.findUnique({ where: { id: userId } });
    const plan = getUserPlan(dbUser);
    return hasFeature(plan, model.planFeature) ? null : featureLockedResponse(buildFeatureCheck(plan, model.planFeature));
}

/** Content-Type / Content-Length of an uploaded source video (null if HEAD fails). */
async function headVideo(url: string): Promise<{ type: string | null; size: number | null } | null> {
    if (!isPublicVideoUrl(url)) return null;
    try {
        const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000), cache: 'no-store' });
        if (!res.ok) return null;
        const len = Number(res.headers.get('content-length'));
        return { type: res.headers.get('content-type'), size: Number.isFinite(len) && len > 0 ? len : null };
    } catch {
        return null;
    }
}
