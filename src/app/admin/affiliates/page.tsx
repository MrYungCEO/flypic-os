import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import { AffiliatesAdminClient } from './AffiliatesAdminClient';

export default async function AffiliatesAdminPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect('/sign-in');
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });

  if (user?.role !== 'admin') {
    redirect('/app');
  }

  return <AffiliatesAdminClient />;
}
