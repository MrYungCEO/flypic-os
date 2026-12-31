import { NextResponse } from "next/server";
import { auth, currentUser } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from "@/lib/db";
import { resolveReplicateKey } from "@/lib/replicate";
import {
    createAtlasTask,
    waitForAtlasTask,
    getAtlasCloudToken
} from "@/lib/atlas-cloud";
import { put, isStorageConfigured } from "@/lib/storage";
import { getUserPlan, hasFeature, requiredFeatureForProvider } from "@/lib/plans/features";
import { buildFeatureCheck, featureLockedResponse } from "@/lib/plans/guard";
import { resolveHiggsfieldKey, isHiggsfieldModel, isHiggsfieldInputError } from "@/lib/higgsfield";
import { submitHiggsfieldJob, submitReplicateJob, providerJobAcceptedResponse } from "@/lib/provider-jobs/submit";
import { ProviderSubmitError } from "@/lib/provider-jobs/service";
import { ensureHiggsfieldModelRow } from "@/lib/higgsfield-models";
import { isLocalModelId } from "@/lib/local-models/registry";
import { estimateVideoCost } from "@/lib/billingUtils";
import { providerSetupResponse } from "@/lib/byok/guard";
import { errorResponse } from "@/lib/errors";
import { logPlatformEvent } from '@/lib/audit';
import { videoInputFor, checkVideoInput, validateVideoFile, videoInputBody } from "@/lib/video-input";
import { routeLocalGeneration } from "@/lib/local-provider/route";
import { resolveModelVideoLength } from "@/lib/video-length";
import { sourceVideoSeconds } from "@/lib/video-probe";

// Higgsfield + Replicate return { jobId } at once (durable provider jobs —
// docs/DURABLE_JOBS.md). Only the Atlas Cloud path still waits inline; it is
// unreachable under pure BYOK (no Atlas BYOK key exists).
export const maxDuration = 300;

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        const user = await currentUser();

        if (!userId || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        // Ensure user exists in DB
        const email = user.emailAddresses[0]?.emailAddress;
        if (!email) {
            return NextResponse.json({ error: "Email required" }, { status: 400 });
        }

        let dbUser = await prisma.user.findUnique({ where: { id: userId } });
        if (!dbUser) {
            dbUser = await prisma.user.findUnique({ where: { email } });
            if (dbUser) {
                dbUser = await prisma.user.update({ where: { email }, data: { id: userId } });
            } else {
                dbUser = await prisma.user.create({
                    data: { id: userId, email, role: 'user' },
                });
            }
        }

        const body = await req.json();
        const { prompt, modelId, duration, aspectRatio, loop, promptOptimizer, startImage, endImage } = body;

        // `local` models (e.g. Motion Swap) run on the user's FlyPic Desktop:
        // free, no provider key, no plan gate. Queued as a durable provider job
        // (202 { jobId }) or 409 { code: 'local_worker_required' } when no
        // desktop is online — never a provider-key prompt.
        if (typeof modelId === 'string' && modelId) {
            const local = await routeLocalGeneration({ userId, modelId, body });
            if (local) return NextResponse.json(local.body, { status: local.status });
        }

        // Debug logging
        console.log('[video-api] Request received:', {
            prompt: prompt?.substring(0, 50),
            modelId,
            duration,
            aspectRatio,
            hasStartImage: !!startImage,
            hasEndImage: !!endImage,
            startImagePreview: startImage ? `${startImage.substring(0, 50)}...` : null,
        });

        // Prompt is optional only when a source video drives the model
        // (re-checked against the model's video capability below).
        const hasSourceVideo = typeof body.videoUrl === 'string' && body.videoUrl.trim() !== '';
        if (!prompt && !hasSourceVideo) {
            return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
        }

        // Local (ComfyUI) models aren't DB rows — without this guard the lookup
        // below would silently fall back to a paid cloud model.
        if (isLocalModelId(modelId)) {
            return NextResponse.json({ error: "Local models run through /api/generate/local" }, { status: 400 });
        }

        // Get video model from database or use default
        let model;
        if (modelId) {
            model = await prisma.aiModel.findUnique({
                where: { modelId }
            });
            // Higgsfield catalog models are registered on first use.
            if (!model && isHiggsfieldModel(modelId)) {
                model = await ensureHiggsfieldModelRow(modelId, { userId });
            }
        } else {
            // Get default video model
            model = await prisma.aiModel.findFirst({
                where: {
                    type: 'video',
                    isDefault: true,
                    isActive: true,
                }
            });
        }

        if (!model) {
            // Fallback to a popular video model
            model = await prisma.aiModel.findFirst({
                where: {
                    type: 'video',
                    isActive: true,
                }
            });
        }

        const videoModelId = model?.modelId || 'minimax/video-01';
        const provider = model?.provider || 'replicate';

        // Source/reference video: only for models whose API takes one.
        const sourceVideoUrl = typeof body.videoUrl === 'string' && body.videoUrl.trim() ? body.videoUrl.trim() : null;
        const videoCap = videoInputFor(model ?? videoModelId);
        const videoGateError = checkVideoInput(videoCap, sourceVideoUrl);
        if (videoGateError) {
            return NextResponse.json({ error: videoGateError, field: 'video' }, { status: 400 });
        }
        // Real source length (MP4 header probe; the client hint can be stale).
        const sourceSec = videoCap && sourceVideoUrl ? await sourceVideoSeconds(sourceVideoUrl, body.videoDurationSec) : null;
        if (videoCap && sourceVideoUrl) {
            const fileError = validateVideoFile(videoCap, {
                name: sourceVideoUrl,
                type: typeof body.videoMimeType === 'string' ? body.videoMimeType : null,
                durationSec: sourceSec,
            });
            if (fileError) return NextResponse.json({ error: fileError, field: 'video' }, { status: 400 });
        }

        // Clip length: the model's real contract (video-length.ts — the same
        // function the pickers use). Snapped/clamped, never silently dropped;
        // no length the model can make (combined reference + output cap) → 400.
        const length = resolveModelVideoLength(model ?? { modelId: videoModelId }, duration, { sourceSec });
        if (length.impossible) {
            return NextResponse.json({ error: length.message, field: 'duration', duration: lengthInfo(length) }, { status: 400 });
        }

        // Plan feature gate: premium / Higgsfield model selection.
        const providerFeature = requiredFeatureForProvider(provider);
        if (providerFeature) {
            const plan = getUserPlan(dbUser);
            if (!hasFeature(plan, providerFeature)) {
                return featureLockedResponse(buildFeatureCheck(plan, providerFeature));
            }
        }

        const higgsfieldKey = provider === 'higgsfield' ? await resolveHiggsfieldKey(userId) : null;

        // Pure BYOK: the job runs on the user's own key or not at all. Atlas
        // Cloud has no bring-your-own-key option, so it is unavailable.
        const replicateKey = await resolveReplicateKey(userId);
        const keySource = provider === 'atlas-cloud' ? 'none' : higgsfieldKey ? higgsfieldKey.source : replicateKey.source;
        if (keySource !== 'byok') {
            return providerSetupResponse(
                provider === 'atlas-cloud' ? null : provider === 'higgsfield' ? 'higgsfield' : 'replicate'
            );
        }

        // Build input based on model-specific parameters
        const input: Record<string, any> = {
            prompt,
        };

        // Model-specific parameter mapping
        const modelLower = videoModelId.toLowerCase();

        // Aspect ratio - most models support this
        if (aspectRatio) {
            input.aspect_ratio = aspectRatio;
        }

        // Duration: only when the model has a length field (resolved above).
        if (length.send && length.seconds != null) input.duration = length.seconds;
        // Seconds for the estimate / job row / audit: what will really be produced.
        const durationSeconds = Math.max(1, Math.round(length.seconds ?? sourceSec ?? 5));
        const durationExtra = { duration: lengthInfo(length) };

        // Model/duration limits (no credits are charged — estimate is always 0)
        const costEstimate = await estimateVideoCost(userId, videoModelId, durationSeconds, keySource);
        if (!costEstimate.canProceed) {
            return NextResponse.json({
                error: costEstimate.blockReason || "Cannot proceed with video generation"
            }, { status: 403 });
        }
        const creditCost = costEstimate.estimatedCredits;


        // ── Atlas Cloud / WAN 2.6 ───────────────────────────────────
        if (provider === 'atlas-cloud') {
            const atlasToken = await getAtlasCloudToken();
            if (!atlasToken) {
                return NextResponse.json({
                    error: "Atlas Cloud API key not configured. Add ATLAS_CLOUD_API_KEY in admin settings."
                }, { status: 500 });
            }

            // WAN 2.6 image-to-video parameters (Atlas Cloud flat body format)
            if (startImage) {
                input.images = [startImage];
            }
            if (body.negative_prompt) {
                input.negative_prompt = body.negative_prompt;
            }
            if (body.mode) {
                input.mode = body.mode;
            }
            if (body.resolution) {
                input.size = body.resolution;
            }

            console.log('[video-api] Sending to Atlas Cloud:', {
                model: videoModelId,
                inputKeys: Object.keys(input),
                hasImages: !!input.images,
            });

            const task = await createAtlasTask(videoModelId, input);
            const completedTask = await waitForAtlasTask(task.id, 300000);

            // Atlas Cloud returns outputs[0] with the URL
            const videoUrl = completedTask.outputs?.[0];
            if (!videoUrl) {
                return NextResponse.json({ error: "No video generated" }, { status: 500 });
            }

            // Upload to Vercel Blob for permanent storage
            let finalVideoUrl = videoUrl;
            if (isStorageConfigured()) {
                try {
                    const videoRes = await fetch(videoUrl);
                    const videoBlob = await videoRes.blob();
                    const filename = `video-${userId}-${Date.now()}.mp4`;
                    const blob = await put(filename, videoBlob, { access: 'public' });
                    finalVideoUrl = blob.url;
                } catch (error) {
                    console.error("Vercel Blob upload failed:", error);
                }
            }

            // Deduct per-second credits and save to history
            const isPublic = body.isPublic !== false;

            await prisma.$transaction([
                prisma.generation.create({
                    data: {
                        userId,
                        prompt: prompt || 'Video-to-video',
                        imageUrl: finalVideoUrl,
                        type: 'video',
                        model: videoModelId,
                        aspectRatio: aspectRatio || undefined,
                        creditsUsed: creditCost,
                        keySource,
                        isPublic,
                    }
                })
            ]);

            logPlatformEvent({
                action: 'video.generated',
                entityType: 'generation',
                entityId: task.id,
                userId,
                userEmail: email,
                newValue: { model: videoModelId, duration: durationSeconds, credits: creditCost, provider: 'atlas-cloud' },
            }).catch(() => {});

            return NextResponse.json({
                success: true,
                videoUrl: finalVideoUrl,
                predictionId: task.id,
                predictTime: completedTask.metrics?.predict_time,
            });
        }

        // ── Higgsfield ──────────────────────────────────────────────
        if (provider === 'higgsfield') {
            if (!higgsfieldKey?.key) {
                return NextResponse.json({
                    error: "Higgsfield isn't connected. Add your Higgsfield key under Connect your AI."
                }, { status: 400 });
            }

            // Higgsfield takes the start frame as a URL, so an inline
            // data: image is uploaded to storage first.
            let startImageUrl: string | null = startImage || null;
            if (startImageUrl && startImageUrl.startsWith('data:')) {
                if (!isStorageConfigured()) {
                    return NextResponse.json({
                        error: "This model needs the start image as a public URL, and file storage isn't configured to host it."
                    }, { status: 400 });
                }
                const [meta, b64] = startImageUrl.split(',');
                const mime = meta.match(/^data:([^;]+)/)?.[1] || 'image/png';
                const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
                const uploaded = await put(
                    `video-start-${userId}-${Date.now()}.${ext}`,
                    new Blob([Buffer.from(b64, 'base64')], { type: mime }),
                    { access: 'public' }
                );
                startImageUrl = uploaded.url;
            }

            // Durable job: submit once, persist, return { jobId } at once. The
            // cron drain (and the owner's status polls) collect the result into
            // the feed — no request ever waits for Higgsfield to finish.
            try {
                const accepted = await submitHiggsfieldJob({
                    userId,
                    modelId: videoModelId,
                    key: higgsfieldKey.key,
                    kind: 'video',
                    label: model?.name ?? videoModelId,
                    requestedSeconds: durationSeconds,
                    params: {
                        prompt,
                        imageUrl: startImageUrl,
                        // Extra references follow the start frame, in the endpoint's own
                        // field (i2v: scalar image_url = first only; reference-to-video:
                        // image_urls). Public https only — collectImages drops data:/LAN urls.
                        referenceImages: Array.isArray(body.referenceImages)
                            ? body.referenceImages.filter((u: unknown): u is string => typeof u === 'string')
                            : undefined,
                        // Explicit so discovered (generic-body) models get it too.
                        duration: length.send ? length.seconds : null,
                        explicit: length.send ? { duration: length.seconds } : null,
                        negativePrompt: body.negative_prompt,
                        cfgScale: typeof body.cfg_scale === 'number' ? body.cfg_scale : undefined,
                        promptOptimizer: typeof promptOptimizer === 'boolean' ? promptOptimizer : undefined,
                        videoUrl: sourceVideoUrl,
                    },
                    output: {
                        prompt: prompt || 'Video-to-video',
                        model: videoModelId,
                        generationType: 'video',
                        aspectRatio: aspectRatio || null,
                        isPublic: body.isPublic !== false,
                        keySource,
                        creditsUsed: creditCost,
                        storagePrefix: 'video',
                        contentType: 'video/mp4',
                        ext: 'mp4',
                        audit: { duration: durationSeconds, credits: creditCost },
                    },
                });
                return providerJobAcceptedResponse(accepted, durationExtra);
            } catch (err: any) {
                // e.g. an image-to-video model picked without a source image:
                // caught before any API call, message is user-facing.
                if (isHiggsfieldInputError(err)) {
                    return NextResponse.json({ error: err.message }, { status: 400 });
                }
                throw err instanceof ProviderSubmitError ? err.cause : err;
            }
        }

        // ── Replicate provider (default) ────────────────────────────
        const replicateToken = replicateKey.key;
        console.log('[video-api] Token check:', {
            hasResolvedToken: !!replicateToken,
            keySource,
        });
        if (!replicateToken) {
            return NextResponse.json({
                error: "Replicate API token not configured. Please add REPLICATE_API_TOKEN to Vercel environment variables."
            }, { status: 500 });
        }

        // Parse model ID (format: "owner/name" or "owner/name:version")
        const [ownerAndName, version] = videoModelId.split(':');
        const [owner, name] = ownerAndName.split('/');

        if (!owner || !name) {
            return NextResponse.json({
                error: "Invalid model ID format"
            }, { status: 400 });
        }

        // Loop - supported by Luma Ray
        if (loop !== undefined && (modelLower.includes('luma') || modelLower.includes('ray'))) {
            input.loop = loop;
        }

        // Prompt optimizer - supported by minimax/video-01
        if (promptOptimizer !== undefined && modelLower.includes('minimax')) {
            input.prompt_optimizer = promptOptimizer;
        }

        // Image inputs for image-to-video generation
        // Different models use different parameter names
        if (startImage) {
            if (modelLower.includes('motion-control')) {
                // Kling motion control: the character image is `image` (schema: image + video required).
                input.image = startImage;
            } else if (modelLower.includes('minimax')) {
                input.first_frame_image = startImage;
            } else if (modelLower.includes('luma') || modelLower.includes('ray')) {
                input.start_image = startImage;
            } else if (modelLower.includes('kling') || modelLower.includes('kwaivgi')) {
                input.start_image = startImage;
            } else {
                input.image = startImage;
            }
        }

        if (endImage) {
            // Resolve the end-frame param from the model's inputSchema rather than guessing
            // by name. Providers disagree: luma/ray and kwaivgi/kling use `end_image`, but
            // kling-ai/* uses `tail_image`. The previous substring whitelist silently dropped
            // the end frame on any other model and still charged the user.
            const endSchema = model?.inputSchema as
                | { inputs?: Array<{ name?: string }>; supports?: { endFrame?: boolean } }
                | null;
            const endParamCandidates = ['end_image', 'tail_image', 'image_tail', 'end_frame'];
            const endParam = endSchema?.inputs?.find(
                (i) => typeof i?.name === 'string' && endParamCandidates.includes(i.name.toLowerCase())
            )?.name;

            if (endParam) {
                input[endParam] = endImage;
            } else if (endSchema?.supports?.endFrame) {
                input.end_image = endImage;
            } else {
                return NextResponse.json({
                    error: `Model "${videoModelId}" does not support an end frame. Remove the end frame or pick a model that supports it (e.g. Luma Ray, Kling 2.1).`
                }, { status: 400 });
            }
        }

        // Grok Imagine Video (xAI Aurora) specific parameters
        if (modelLower.includes('grok') || modelLower.includes('xai')) {
            if (startImage) {
                input.image = startImage;
            }
            if (body.mode) {
                input.mode = body.mode;
            }
            if (body.audio_prompt) {
                input.audio_prompt = body.audio_prompt;
            }
        }

        // Kling-specific parameters
        if (modelLower.includes('kling') || modelLower.includes('kwaivgi')) {
            if (body.mode) {
                input.mode = body.mode;
            }
            if (body.negative_prompt) {
                input.negative_prompt = body.negative_prompt;
            }
            if (modelLower.includes('v3')) {
                if (body.shots) {
                    input.shots = body.shots;
                }
                if (body.audio_prompt) {
                    input.audio_prompt = body.audio_prompt;
                }
                if (body.enable_audio !== undefined) {
                    input.enable_audio = body.enable_audio;
                }
            }
            if (modelLower.includes('motion-control')) {
                if (body.motion_type) {
                    input.motion_type = body.motion_type;
                }
                if (body.motion_intensity) {
                    input.motion_intensity = body.motion_intensity;
                }
            }
        }

        // Source/reference video in the model's own field (gated above).
        if (videoCap && sourceVideoUrl) {
            Object.assign(input, videoInputBody(videoCap, sourceVideoUrl));
        }

        // Log the final input being sent
        console.log('[video-api] Sending to Replicate:', {
            model: videoModelId,
            inputKeys: Object.keys(input),
            hasFirstFrameImage: !!input.first_frame_image,
            hasStartImage: !!input.start_image,
            hasImage: !!input.image,
            hasEndImage: !!input.end_image,
            hasTailImage: !!input.tail_image,
        });

        // Durable job: create the prediction (returns at once), persist it,
        // return { jobId }. The cron drain saves the output to the feed.
        try {
            const accepted = await submitReplicateJob({
                userId,
                modelId: videoModelId,
                owner,
                name,
                version,
                input,
                kind: 'video',
                label: model?.name ?? videoModelId,
                requestedSeconds: durationSeconds,
                output: {
                    prompt: prompt || 'Video-to-video',
                    model: modelId || videoModelId,
                    generationType: 'video',
                    aspectRatio: aspectRatio || null,
                    isPublic: body.isPublic !== false,
                    keySource,
                    creditsUsed: creditCost,
                    storagePrefix: 'video',
                    contentType: 'video/mp4',
                    ext: 'mp4',
                    audit: { duration: durationSeconds, credits: creditCost },
                },
            });
            return providerJobAcceptedResponse(accepted, durationExtra);
        } catch (err) {
            throw err instanceof ProviderSubmitError ? err.cause : err;
        }

    } catch (error: unknown) {
        return errorResponse(error, { context: 'video' });
    }
}

/** What the client shows: asked vs. produced, and why they differ. */
function lengthInfo(l: ReturnType<typeof resolveModelVideoLength>) {
    return { requested: l.requested, seconds: l.seconds, adjusted: l.adjusted, impossible: l.impossible, message: l.message };
}

// GET endpoint to check video generation status (for async polling if needed)
export async function GET(req: Request) {
    try {
        const { userId } = await auth();
        const { searchParams } = new URL(req.url);
        const predictionId = searchParams.get('predictionId');
        const providerParam = searchParams.get('provider');

        if (!predictionId) {
            return NextResponse.json({ error: "Prediction ID required" }, { status: 400 });
        }

        // Atlas Cloud polling
        if (providerParam === 'atlas-cloud') {
            const { getAtlasTask } = await import("@/lib/atlas-cloud");
            const task = await getAtlasTask(predictionId);

            return NextResponse.json({
                status: task.status === 'completed' ? 'succeeded' : task.status,
                output: task.outputs?.[0] || null,
                error: task.error,
            });
        }

        // Default: Replicate polling
        const { getPrediction } = await import("@/lib/replicate");
        const prediction = await getPrediction(predictionId, userId);

        return NextResponse.json({
            status: prediction.status,
            output: prediction.output,
            error: prediction.error,
        });
    } catch (error: unknown) {
        return errorResponse(error, { context: 'video:status' });
    }
}
