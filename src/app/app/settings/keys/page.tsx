import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { ConnectAiClient } from '@/components/byok/ConnectAiClient';

export const metadata = {
    title: 'Connect your AI · FlyPic',
    description: 'Add your own AI keys to generate as much as you like — unlimited with your own keys.',
};

export default async function ConnectAiPage() {
    const { userId } = await auth();
    if (!userId) redirect('/sign-in?redirect_url=/app/settings/keys');

    return <ConnectAiClient />;
}
