import { Suspense } from 'react';
import { ensureDefaultServices, getPublicSnapshot } from '@/lib/status/service';
import StatusPageClient from '@/components/status/StatusPageClient';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';
export const revalidate = 30;

export const metadata: Metadata = {
  title: 'System status',
  description: 'Real-time status of the FlyPic platform, AI providers, and generation pipeline.',
};

export default async function StatusPage() {
  await ensureDefaultServices();
  const snapshot = await getPublicSnapshot(90);
  return (
    <Suspense fallback={null}>
      <StatusPageClient snapshot={snapshot} />
    </Suspense>
  );
}
