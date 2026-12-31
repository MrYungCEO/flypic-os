import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { listProviderJobsForOwner } from '@/lib/provider-jobs/status';

export async function GET(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);

  // ?active=1 — the owner's in-flight (and just-finished) provider jobs, so
  // generating cards come back after a reload / on another device.
  if (url.searchParams.get('active') === '1') {
    const kinds = url.searchParams.get('kinds')?.split(',').map((k) => k.trim()).filter(Boolean);
    const r = await listProviderJobsForOwner(userId, { kinds });
    return NextResponse.json(r.body, { status: r.status, headers: { 'Cache-Control': 'no-store' } });
  }

  const status = url.searchParams.get('status');
  const limitRaw = Number(url.searchParams.get('limit') ?? '20');
  const limit = Math.min(Math.max(limitRaw, 1), 100);

  const jobs = await prisma.job.findMany({
    where: {
      userId,
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      status: true,
      type: true,
      modelId: true,
      resultUrl: true,
      resultText: true,
      error: true,
      errorCode: true,
      createdAt: true,
      startedAt: true,
      finishedAt: true,
    },
  });

  return NextResponse.json({ jobs });
}
