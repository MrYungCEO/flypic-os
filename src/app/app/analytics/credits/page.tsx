import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { CreditsAnalyticsClient } from './CreditsAnalyticsClient';

export const metadata = {
    title: 'Usage Analytics - FlyPic',
    description: 'See how many generations you have made, by feature and model.',
};

export default async function CreditsAnalyticsPage() {
    const { userId } = await auth();
    if (!userId) redirect('/sign-in');

    return <CreditsAnalyticsClient />;
}
