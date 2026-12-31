import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import { RevenueAdminClient } from './RevenueAdminClient';

export default async function RevenueAdminPage() {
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

  return <RevenueAdminClient />;
}
