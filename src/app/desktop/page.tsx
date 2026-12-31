import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { DesktopStudio } from '@/components/desktop/DesktopStudio';
import { clerkConfigured } from '@/lib/desktop/mode';
import { localSetupEnabled } from '@/lib/local-models/setup-service';
import { readSetupState } from '@/lib/local-models/setup-state';

export const metadata: Metadata = {
    title: 'Local Studio',
    robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

/**
 * The desktop app's home: the offline Local Studio. The very first launch (no
 * finished setup yet) goes to the setup wizard instead.
 */
export default function DesktopPage() {
    if (!localSetupEnabled()) redirect('/app');
    if (!readSetupState().completedAt) redirect('/setup');
    return <DesktopStudio cloudAvailable={clerkConfigured()} />;
}
