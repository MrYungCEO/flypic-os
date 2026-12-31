import type { Metadata } from 'next';
import { SetupWizard } from '@/components/local/setup/SetupWizard';

export const metadata: Metadata = {
    title: 'Set up',
    robots: { index: false, follow: false },
};

/** First-run setup for the desktop app (also reachable on a dev server). */
export default function SetupPage() {
    return <SetupWizard />;
}
