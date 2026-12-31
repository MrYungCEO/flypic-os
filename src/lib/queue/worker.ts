import { prisma } from '@/lib/db';
import { generateContent, type GenerationParams } from '@/lib/ai-generation';

/**
 * Run a single job that has already been marked `running`.
 * Writes result (or error) back to the Job row.
 *
 * Callers are responsible for claiming the job (status=running, startedAt set)
 * via an atomic updateMany before invoking this — don't call it on a `queued`
 * row or you'll race with the drainer.
 */
export async function runJob(jobId: string, overrides?: { params?: GenerationParams; userEmail?: string }): Promise<void> {
  // Inline callers already have the params + email in memory — let them skip
  // the JSON round-trip through the DB (meaningful for reference-image
  // payloads that can be multiple MB).
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: { status: true, userId: true, params: overrides?.params ? false : true },
  });
  if (!job) return;
  if (job.status !== 'running') return;

  let userEmail = overrides?.userEmail;
  if (!userEmail) {
    const user = await prisma.user.findUnique({
      where: { id: job.userId },
      select: { email: true },
    });
    userEmail = user?.email;
  }

  if (!userEmail) {
    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        error: 'User email not found',
        finishedAt: new Date(),
      },
    });
    return;
  }

  try {
    const params = overrides?.params ?? ((job as any).params as unknown as GenerationParams);
    const result = await generateContent(job.userId, userEmail, params);

    if (result.success) {
      await prisma.job.update({
        where: { id: jobId },
        data: {
          status: 'succeeded',
          resultUrl: result.imageUrl ?? null,
          resultText: result.text ?? null,
          resultScenarios: result.scenarios ? (result.scenarios as any) : undefined,
          creditsCharged: Math.round(result.creditsUsed ?? 0),
          keySource: result.keySource ?? null,
          finishedAt: new Date(),
        },
      });
    } else {
      await prisma.job.update({
        where: { id: jobId },
        data: {
          status: 'failed',
          error: result.error ?? 'Generation failed',
          errorCode: result.code ?? null,
          finishedAt: new Date(),
        },
      });
    }
  } catch (err: any) {
    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        error: err?.message ?? 'Internal error',
        finishedAt: new Date(),
      },
    });
  }
}
