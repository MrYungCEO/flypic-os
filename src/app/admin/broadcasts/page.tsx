import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import { BroadcastComposer } from '@/components/admin/BroadcastComposer';

export const dynamic = 'force-dynamic';

export default async function BroadcastsAdminPage({ searchParams }: { searchParams?: Promise<{ bugId?: string }> }) {
  const { userId } = await auth();
  if (!userId) redirect('/sign-in');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role !== 'admin') redirect('/app');

  const sp = (await searchParams) || {};
  const prefillBugId = typeof sp.bugId === 'string' ? sp.bugId : null;

  return (
    <div className="min-h-screen bg-[#08080C] text-neutral-200">
      <div className="max-w-5xl mx-auto px-5 py-8">
        <BroadcastComposer prefillBugId={prefillBugId} />
      </div>
    </div>
  );
}
