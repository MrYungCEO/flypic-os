/**
 * Admin (owner) only: recover a provider job by request id into a user's feed.
 * Same logic as scripts/recover-provider-job.mts, runnable inside production
 * (the runtime image has no tsx). GET-only against the provider, with the
 * USER'S stored BYOK key. Dry run unless `confirm: true`.
 *
 *   POST /api/admin/provider-jobs/recover
 *   { "provider": "higgsfield", "requestId": "...", "userId": "user_...",
 *     "modelId"?: "...", "kind"?: "motion-transfer", "prompt"?: "...", "confirm"?: true }
 */
import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { logPlatformEvent } from '@/lib/audit';
import { GENJUTSU_MOTION_TRANSFER_ID } from '@/lib/higgsfield';
import { recoverProviderJob } from '@/lib/provider-jobs/recover';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: Request) {
  const { userId: adminId } = await auth();
  if (!adminId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const admin = await prisma.user.findUnique({ where: { id: adminId }, select: { role: true, email: true } });
  if (admin?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const provider = body.provider;
  if (provider !== 'higgsfield' && provider !== 'replicate') return NextResponse.json({ error: 'provider must be higgsfield or replicate' }, { status: 400 });
  if (typeof body.requestId !== 'string' || !body.requestId.trim()) return NextResponse.json({ error: 'requestId required' }, { status: 400 });
  if (typeof body.userId !== 'string' || !body.userId.trim()) return NextResponse.json({ error: 'userId required' }, { status: 400 });
  const kind = ['motion-transfer', 'video', 'image'].includes(body.kind) ? body.kind : provider === 'higgsfield' ? 'motion-transfer' : 'video';
  const modelId = typeof body.modelId === 'string' && body.modelId.trim()
    ? body.modelId.trim()
    : kind === 'motion-transfer' && provider === 'higgsfield' ? GENJUTSU_MOTION_TRANSFER_ID : `${provider}/unknown`;
  const dryRun = body.confirm !== true;

  const result = await recoverProviderJob({
    provider, requestId: body.requestId.trim(), userId: body.userId.trim(), modelId, kind,
    prompt: typeof body.prompt === 'string' ? body.prompt : undefined, dryRun,
  });
  if (!dryRun) {
    logPlatformEvent({
      action: 'provider_job.recovered', entityType: 'job', entityId: body.requestId, userId: adminId, userEmail: admin.email ?? undefined,
      newValue: { provider, targetUserId: body.userId, modelId, outcome: result.outcome },
    }).catch(() => {});
  }
  return NextResponse.json({ dryRun, provider, requestId: body.requestId, userId: body.userId, modelId, kind, ...result });
}
