import { NextResponse } from "next/server";
import { after } from "next/server";
import { auth, currentUser } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { prisma } from "@/lib/db";
import { maybeActivateReferral } from "@/lib/referral/activate";
import { sanitizeProviderError } from "@/lib/errors";

export const maxDuration = 300; // Allow up to 300 seconds for AI generation

import { GenerationParams } from "@/lib/ai-generation";
import { logPlatformEvent } from "@/lib/audit";
import {
  captureException,
  fireAndForget,
  setUserContext,
} from "@/lib/monitoring/sentry";
import { enqueueGeneration } from "@/lib/queue/enqueue";
import { runJob } from "@/lib/queue/worker";
import { drainUserQueue } from "@/lib/queue/drain";
import { resolveJobKeySource } from "@/lib/byok/job-source";
import { providerSetupResponse } from "@/lib/byok/guard";
import { getUserPlan, hasFeature, requiredFeatureForProvider } from "@/lib/plans/features";
import { buildFeatureCheck, featureLockedResponse } from "@/lib/plans/guard";
import { resolveImageKeyAccess } from "@/lib/plans/daily-limit-server";
import { DAILY_LIMIT_CODE, DAILY_LIMIT_STATUS, FREE_DAILY_IMAGE_LIMIT, dailyLimitPayload } from "@/lib/plans/daily-limit";
import { routeLocalGeneration } from "@/lib/local-provider/route";
import { isLocalModelId } from "@/lib/local-models/registry";



export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    const user = await currentUser();

    if (!userId || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    setUserContext({ id: userId, email: user.emailAddresses[0]?.emailAddress });

    // Ensure user exists in DB using upsert to avoid race conditions
    const email = user.emailAddresses[0]?.emailAddress;
    if (!email) return NextResponse.json({ error: "Email required" }, { status: 400 });

    let dbUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!dbUser) {
      // User not found by Clerk ID — check if email already exists (re-registration / different auth provider)
      dbUser = await prisma.user.findUnique({ where: { email } });
      if (dbUser) {
        // Link existing email-based record to this Clerk ID
        dbUser = await prisma.user.update({ where: { email }, data: { id: userId } });
      } else {
        dbUser = await prisma.user.create({
          data: { id: userId, email, role: 'user' },
        });
      }
    }

    const body = await req.json();

    // `local` models run on the user's FlyPic Desktop (free, no key, no plan
    // gate): queued as a durable job, or 409 "open FlyPic Desktop".
    if (typeof body.model === 'string' && body.model) {
      const local = await routeLocalGeneration({ userId, modelId: body.model, body });
      if (local) return NextResponse.json(local.body, { status: local.status });
    }

    // Plan feature gates (surface, not usage): batch generation and
    // premium / Higgsfield model selection.
    const plan = getUserPlan(dbUser);
    if ((Number(body.count) > 1 || Number(body.batchSize) > 1) && !hasFeature(plan, 'batch')) {
      return featureLockedResponse(buildFeatureCheck(plan, 'batch'));
    }

    const { action, prompt } = body;

    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    // Local (ComfyUI) models run on this machine's GPU — sending their ids to the
    // cloud providers fails with a confusing provider error (and burns a fallback).
    if (isLocalModelId(body.model)) {
      return NextResponse.json(
        { error: "This is a local GPU model — it runs through /api/generate/local, not the cloud image route" },
        { status: 400 },
      );
    }

    const jobType =
      action === 'storyboard' ? 'storyboard'
      : action === 'text' || action === 'enhance' || action === 'adjust' ? 'text'
      : 'image';

    // Key gate: the user's own provider key (unlimited) — or, for FREE-tier
    // image jobs only, the platform key within FREE_DAILY_IMAGE_LIMIT/day.
    const keyInfo = await resolveJobKeySource(userId, body.model, 'openrouter');
    const providerFeature = requiredFeatureForProvider(keyInfo.rawProvider);
    if (providerFeature && !hasFeature(plan, providerFeature)) {
      return featureLockedResponse(buildFeatureCheck(plan, providerFeature));
    }
    let keySource: 'byok' | 'platform' = 'byok';
    let freeImagesRemaining: number | undefined;
    if (keyInfo.source !== 'byok') {
      if (keyInfo.provider !== 'openrouter' || jobType !== 'image') {
        return providerSetupResponse(keyInfo.provider);
      }
      const { access } = await resolveImageKeyAccess(userId, 'openrouter', {
        isImage: true,
        plan,
        includeInFlight: true,
      });
      if (access.kind === 'limit_reached') {
        return NextResponse.json(dailyLimitPayload(access.used, access.limit), { status: DAILY_LIMIT_STATUS });
      }
      if (access.kind !== 'platform') {
        return providerSetupResponse(keyInfo.provider);
      }
      keySource = 'platform';
      freeImagesRemaining = access.remaining - 1;
    }

    const params: GenerationParams = {
      action: action as any,
      prompt: prompt,
      model: body.model,
      image: body.image,
      images: body.images,
      referenceImages: body.referenceImages,
      aspectRatio: body.aspectRatio,
      count: body.count,
      quality: body.quality,
      systemPrompt: body.systemPrompt,
      mimeType: body.mimeType,
      imageCategory: body.imageCategory,
    };

    const enq = await enqueueGeneration({
      userId,
      planTier: dbUser.subscriptionStatus,
      modelId: params.model ?? 'default',
      type: jobType,
      params,
      creditsReserved: 0,
      provider: keyInfo.rawProvider,
      keySource,
    });

    if (enq.kind === 'rate_limited') {
      return NextResponse.json(
        {
          error: `Rate limit reached (${enq.perMinute}/min for your plan). Try again in a moment.`,
          code: 'rate_limited',
        },
        { status: 429, headers: { 'Retry-After': String(enq.retryAfterSec) } },
      );
    }

    if (enq.kind === 'queued') {
      // Schedule a drain attempt once this response is sent, in case the
      // cron would otherwise take up to a minute to notice. The client will
      // also nudge /api/queue/drain while polling, so this is belt-and-braces.
      after(async () => {
        try { await drainUserQueue(userId); } catch (e) { console.error('[api/generate] after() drain failed', e); }
      });
      return NextResponse.json(
        { jobId: enq.jobId, status: 'queued', queuePosition: enq.position, freeImagesRemaining },
        { status: 202 },
      );
    }

    // Inline path: the job row is already `running`. Execute it, passing
    // params + email in-memory so we don't round-trip the JSON params blob
    // through the DB.
    await runJob(enq.jobId, { params, userEmail: email });
    const job = await prisma.job.findUnique({ where: { id: enq.jobId } });

    // Do NOT drain inline before responding — that adds latency to the
    // user's request for work that belongs to other requests. after() fires
    // once the response is sent, and the polling client also nudges
    // /api/queue/drain every ~6s, so queued jobs still get picked up
    // promptly without slowing the happy path.
    after(async () => {
      try { await drainUserQueue(userId); } catch (e) { console.error('[api/generate] after() drain failed', e); }
    });

    if (job?.status === 'failed' && job.errorCode === DAILY_LIMIT_CODE) {
      // Lost a race with another request — the worker re-check refused it.
      return NextResponse.json(dailyLimitPayload(FREE_DAILY_IMAGE_LIMIT), { status: DAILY_LIMIT_STATUS });
    }
    if (!job || job.status === 'failed') {
      const errMsg = job?.error || 'Generation failed';
      const errCode = job?.errorCode ?? undefined;
      return NextResponse.json(
        { error: errMsg, code: errCode, jobId: enq.jobId },
        { status: 500 },
      );
    }

    // Audit + referral side effects on success (preserve previous behavior)
    fireAndForget(
      logPlatformEvent({
        action: 'generation.created',
        entityType: 'generation',
        userId, userEmail: email,
        newValue: { model: params.model, action: params.action, creditsUsed: job.creditsCharged },
        metadata: { quality: params.quality, aspectRatio: params.aspectRatio, imageUrl: job.resultUrl, prompt: params.prompt },
      }),
      { surface: 'audit.log', userId, userEmail: email }
    );

    fireAndForget(maybeActivateReferral(userId), {
      surface: 'referral.activate',
      userId,
      userEmail: email,
    });

    // Preserve the legacy response shape so existing clients keep working.
    if (job.resultUrl) return NextResponse.json({ imageUrl: job.resultUrl, jobId: enq.jobId, freeImagesRemaining });
    if (job.resultText) return NextResponse.json({ text: job.resultText, jobId: enq.jobId });
    if (job.resultScenarios) return NextResponse.json({ scenarios: job.resultScenarios, jobId: enq.jobId });
    return NextResponse.json({ success: true, jobId: enq.jobId });

  } catch (error: unknown) {
    captureException(error, {
      surface: 'api.generate',
      level: 'error',
      tags: { route: '/api/generate' },
    });
    const safe = sanitizeProviderError(error, { context: 'generate' });
    const rawMsg = error instanceof Error ? error.message : String(error || '');
    const detail = rawMsg.length < 500 ? rawMsg : rawMsg.slice(0, 500);
    return NextResponse.json({ error: safe.message, detail }, { status: safe.status });
  }
}
