import {
    getPublicVisualWorkflows,
    getUserVisualWorkflows,
} from '@/app/admin/visualWorkflowActions';
import { currentUser } from '@clerk/nextjs/server';
import Link from 'next/link';
import { ArrowLeft, Sparkles } from 'lucide-react';
import WorkflowsView from '@/components/WorkflowsView';

// Force dynamic rendering to avoid SSG database queries
export const dynamic = 'force-dynamic';

export default async function WorkflowsPage() {
    const publicWorkflows = await getPublicVisualWorkflows();
    const personalWorkflows = await getUserVisualWorkflows();
    const user = await currentUser();

    return (
        <div className="min-h-screen bg-neutral-950 text-neutral-200">
            {/* Desktop-only header — mobile uses a single merged bar inside WorkflowsView */}
            <header className="hidden sm:flex h-16 border-b border-white/5 bg-[#0a0a0a] items-center justify-between px-8 sticky top-0 z-50 backdrop-blur-xl">
                <div className="flex items-center gap-4 min-w-0">
                    <Link href="/app" className="p-2 hover:bg-white/10 rounded-full transition-colors shrink-0">
                        <ArrowLeft className="w-5 h-5 text-neutral-400" />
                    </Link>
                    <h1 className="text-xl font-bold bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent truncate">
                        Workflows
                    </h1>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                    <Link
                        href="/workflows/templates"
                        className="px-4 py-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 text-white text-sm font-medium transition-colors flex items-center gap-2"
                        title="Templates"
                    >
                        <Sparkles className="w-4 h-4 text-purple-400" />
                        <span>Templates</span>
                    </Link>
                    <Link
                        href="/app?mode=builder"
                        className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors whitespace-nowrap"
                    >
                        Create New
                    </Link>
                </div>
            </header>

            <WorkflowsView
                publicWorkflows={publicWorkflows as any}
                personalWorkflows={personalWorkflows as any}
                userId={user?.id}
            />
        </div>
    );
}
