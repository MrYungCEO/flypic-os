import { ClerkProvider } from '@clerk/nextjs';

export const metadata = {
    title: 'FlyPic Studio - AI Design Platform',
    description: 'Create stunning visuals with AI workflows, scheduling, and design agents.',
};

// Note: the Support widget is now launched from the sidebar inside
// StudioClient rather than floating globally, so it isn't mounted here.
export default function AppLayout({ children }: { children: React.ReactNode }) {
    return (
        <ClerkProvider>
            <div className="h-screen bg-[#050505] text-white overflow-hidden">
                {children}
            </div>
        </ClerkProvider>
    );
}
