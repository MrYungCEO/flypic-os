import { redirect } from 'next/navigation';
import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { loadAdminStatusData } from '../statusActions';
import StatusAdminClient from '@/components/admin/StatusAdminClient';
import { isBootstrapAdminEmail } from '@/lib/auth/admin-email';

export const dynamic = 'force-dynamic';

export default async function AdminStatusPage() {
  const user = await currentUser();
  if (!user) redirect('/sign-in');
  const email = user.emailAddresses[0]?.emailAddress;
  if (!email) redirect('/sign-in');

  const dbUser = await prisma.user.findUnique({ where: { email } });
  if ((!dbUser || dbUser.role !== 'admin') && !isBootstrapAdminEmail(email)) {
    redirect('/');
  }

  const data = await loadAdminStatusData();
  return <StatusAdminClient initial={data} />;
}
