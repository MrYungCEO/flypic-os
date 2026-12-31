import { redirect } from 'next/navigation';
import { currentUser } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { loadDashboardData } from '@/lib/monitoring/dashboard';
import { buildHealthReport } from '@/lib/monitoring/health';
import MonitoringDashboard from '@/components/admin/MonitoringDashboard';
import { isBootstrapAdminEmail } from '@/lib/auth/admin-email';

export const dynamic = 'force-dynamic';

export default async function AdminMonitoringPage() {
  const user = await currentUser();
  if (!user) redirect('/sign-in');
  const email = user.emailAddresses[0]?.emailAddress;
  if (!email) redirect('/sign-in');

  const dbUser = await prisma.user.findUnique({ where: { email } });
  if ((!dbUser || dbUser.role !== 'admin') && !isBootstrapAdminEmail(email)) {
    redirect('/');
  }

  const [data, health] = await Promise.all([
    loadDashboardData(24),
    buildHealthReport(),
  ]);

  return <MonitoringDashboard initialData={data} initialHealth={health} />;
}
