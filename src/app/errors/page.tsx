import type { Metadata } from 'next';
import { BugsIndexClient } from '@/components/bugs/BugsIndexClient';

export const metadata: Metadata = {
  title: 'Reported issues · FlyPic',
  description: 'A public changelog of reported bugs and their fix status. Contribute new reports or comment on existing ones.',
};

export const dynamic = 'force-dynamic';

export default function ErrorsPage() {
  return <BugsIndexClient />;
}
