'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
    Play, Globe, Calendar, Search,
    Sparkles, // Generation
    Wand2, // Editing
    Maximize, // Enhancement/Upscaling
    LayoutTemplate, // Default for templates
    Share2, // For template button
    ArrowLeft, X
} from 'lucide-react';

// Lazy load the modal
const SaveAsTemplateModal = dynamic(() => import('./SaveAsTemplateModal'), { ssr: false });

interface WorkflowNode {
    type: string;
    data: any;
}

interface WorkflowData {
    id: string;
    name: string;
    description?: string;
    updatedAt: Date | string;
    isPublic: boolean;
    nodes: any;
    user?: {
        displayName: string | null;
        avatarUrl: string | null;
    };
}

interface WorkflowsViewProps {
    publicWorkflows: WorkflowData[];
    personalWorkflows: WorkflowData[];
    userId?: string | null;
}

type TabType = 'explore' | 'mine';

// Helper to infer metadata
const enrichWorkflow = (wf: WorkflowData) => {
    let nodes: WorkflowNode[] = [];
    try {
        nodes = Array.isArray(wf.nodes) ? wf.nodes : JSON.parse(JSON.stringify(wf.nodes));
    } catch (e) {
        console.warn('Failed to parse nodes for workflow', wf.id);
    }

    // Calculate Input Count
    const inputCount = nodes.filter(n =>
        ['text-input', 'image-set', 'user-input'].includes(n.type) ||
        (n.type === 'ai-text' && !n.data?.userPrompt) // AI Text without prompt acts as input sometimes
    ).length;

    // Infer Category
    let category = 'Generation';
    let icon = Sparkles;

    const types = new Set(nodes.map(n => n.type));

    if (types.has('ai-image')) {
        category = 'Generation';
        icon = Sparkles;
    }

    // Check specific nodes for Editing
    if (nodes.some(n => n.type === 'image-set' && n.data?.imageCategory === 'model')) {
        category = 'Editing';
        icon = Wand2;
    }

    // Check for enhancement keywords in nodes or description
    const isEnhancement = wf.name.toLowerCase().includes('upscale') || wf.name.toLowerCase().includes('enhance');
    if (isEnhancement) {
        category = 'Enhancement';
        icon = Maximize;
    }

    return { ...wf, inputCount, category, Icon: icon };
};


export default function WorkflowsView({ publicWorkflows, personalWorkflows, userId }: WorkflowsViewProps) {
    const [activeTab, setActiveTab] = useState<TabType>('explore');
    const [searchQuery, setSearchQuery] = useState('');
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
    const [templateModal, setTemplateModal] = useState<{ id: string; name: string } | null>(null);

    const enrichedPublic = useMemo(() => publicWorkflows.map(enrichWorkflow), [publicWorkflows]);
    const enrichedPersonal = useMemo(() => personalWorkflows.map(enrichWorkflow), [personalWorkflows]);

    const displayedWorkflows = useMemo(() => {
        const source = activeTab === 'explore' ? enrichedPublic : enrichedPersonal;
        if (!searchQuery) return source;
        return source.filter(wf =>
            wf.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            wf.description?.toLowerCase().includes(searchQuery.toLowerCase())
        );
    }, [activeTab, searchQuery, enrichedPublic, enrichedPersonal]);

    return (
        <>
            {/* Mobile-only merged bar: back + tabs + search toggle + templates + new, scrolls with the page */}
            <div className="sm:hidden bg-[#0a0a0a] border-b border-white/5">
                <div className="h-12 flex items-center gap-1.5 px-3">
                    {mobileSearchOpen ? (
                        <>
                            <div className="relative flex-1">
                                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-500" />
                                <input
                                    autoFocus
                                    type="text"
                                    placeholder="Search workflows…"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full bg-neutral-900 border border-white/10 rounded-lg py-1.5 pl-8 pr-3 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-blue-500/50"
                                />
                            </div>
                            <button
                                onClick={() => { setMobileSearchOpen(false); setSearchQuery(''); }}
                                className="p-1.5 hover:bg-white/10 rounded-full shrink-0"
                                aria-label="Close search"
                            >
                                <X className="w-4 h-4 text-neutral-400" />
                            </button>
                        </>
                    ) : (
                        <>
                            <Link href="/app" className="p-1.5 hover:bg-white/10 rounded-full shrink-0" aria-label="Back">
                                <ArrowLeft className="w-4 h-4 text-neutral-400" />
                            </Link>
                            <div className="p-0.5 bg-neutral-900 rounded-lg border border-white/10 flex gap-0.5 flex-1 min-w-0">
                                <button
                                    onClick={() => setActiveTab('explore')}
                                    className={`flex-1 px-2 py-1 rounded-md text-xs font-bold transition-colors ${activeTab === 'explore'
                                        ? 'bg-neutral-800 text-white shadow-sm'
                                        : 'text-neutral-500'
                                        }`}
                                >
                                    Community
                                </button>
                                <button
                                    onClick={() => setActiveTab('mine')}
                                    className={`flex-1 px-2 py-1 rounded-md text-xs font-bold transition-colors ${activeTab === 'mine'
                                        ? 'bg-neutral-800 text-white shadow-sm'
                                        : 'text-neutral-500'
                                        }`}
                                >
                                    Mine
                                </button>
                            </div>
                            <button
                                onClick={() => setMobileSearchOpen(true)}
                                className={`p-1.5 hover:bg-white/10 rounded-full shrink-0 ${searchQuery ? 'text-blue-400' : 'text-neutral-400'}`}
                                aria-label="Search"
                            >
                                <Search className="w-4 h-4" />
                            </button>
                            <Link
                                href="/workflows/templates"
                                className="p-1.5 hover:bg-white/10 rounded-full shrink-0"
                                aria-label="Templates"
                            >
                                <Sparkles className="w-4 h-4 text-purple-400" />
                            </Link>
                            <Link
                                href="/app?mode=builder"
                                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shrink-0"
                            >
                                + New
                            </Link>
                        </>
                    )}
                </div>
            </div>

            <main className="px-3 pt-2 pb-3 sm:p-8 max-w-7xl mx-auto flex flex-col gap-3 sm:gap-8">
                <p className="hidden sm:block text-neutral-500">Execute custom AI workflows or manage your own.</p>

                {/* Desktop-only controls row — mobile equivalents live in the merged bar above */}
                <div className="hidden sm:flex flex-row gap-4 items-center">
                    <div className="p-1 bg-neutral-900 rounded-xl border border-white/10 flex gap-1 shrink-0">
                        <button
                            onClick={() => setActiveTab('explore')}
                            className={`px-6 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === 'explore'
                                    ? 'bg-neutral-800 text-white shadow-sm'
                                    : 'text-neutral-500 hover:text-neutral-300'
                                }`}
                        >
                            Community
                        </button>
                        <button
                            onClick={() => setActiveTab('mine')}
                            className={`px-6 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === 'mine'
                                    ? 'bg-neutral-800 text-white shadow-sm'
                                    : 'text-neutral-500 hover:text-neutral-300'
                                }`}
                        >
                            My Workflows
                        </button>
                    </div>

                    <div className="relative w-64 ml-auto">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                        <input
                            type="text"
                            placeholder="Search…"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-neutral-900 border border-white/10 rounded-xl py-2 pl-10 pr-4 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-blue-500/50 transition-colors"
                        />
                    </div>
                </div>

                {/* Grid — compact horizontal cards on mobile, full cards on tablet+ */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-6">
                {displayedWorkflows.map((workflow) => (
                    <div key={workflow.id} className="group relative bg-neutral-900/40 border border-white/5 hover:border-white/10 rounded-xl sm:rounded-2xl overflow-hidden transition-all duration-300 hover:bg-neutral-900 flex flex-row md:flex-col">
                        {/* Status/Category Badge */}
                        {workflow.isPublic && (
                            <div className="absolute top-1.5 right-1.5 sm:top-4 sm:right-4 z-10">
                                <span className="px-1.5 py-0.5 sm:px-2 sm:py-1 bg-blue-500/20 text-blue-400 text-[9px] sm:text-xs font-bold rounded-full border border-blue-500/20 backdrop-blur-md">
                                    Public
                                </span>
                            </div>
                        )}

                        {/* Card Header / Color Strip — thumbnail on mobile, banner on desktop */}
                        <div className={`w-20 h-full md:w-full md:h-28 shrink-0 relative flex items-center justify-center bg-gradient-to-br transition-all duration-500 ${workflow.category === 'Generation' ? 'from-purple-500/10 to-blue-500/10 group-hover:from-purple-500/20 group-hover:to-blue-500/20' :
                                workflow.category === 'Editing' ? 'from-orange-500/10 to-red-500/10 group-hover:from-orange-500/20 group-hover:to-red-500/20' :
                                    'from-emerald-500/10 to-cyan-500/10 group-hover:from-emerald-500/20 group-hover:to-cyan-500/20'
                            }`}>
                            <workflow.Icon className={`w-7 h-7 md:w-12 md:h-12 transition-all duration-300 group-hover:scale-110 ${workflow.category === 'Generation' ? 'text-purple-400' :
                                    workflow.category === 'Editing' ? 'text-orange-400' :
                                        'text-emerald-400'
                                }`} />
                        </div>

                        {/* Content */}
                        <div className="p-3 sm:p-6 flex-grow flex flex-col min-w-0">
                            <h3 className="font-bold text-sm sm:text-lg text-white mb-0.5 sm:mb-2 line-clamp-1 group-hover:text-blue-200 transition-colors pr-14 sm:pr-0">
                                {workflow.name}
                            </h3>
                            <p className="text-xs sm:text-sm text-neutral-500 line-clamp-1 sm:line-clamp-2 mb-2 sm:mb-4 sm:flex-grow">
                                {workflow.description || "No description provided."}
                            </p>

                            {/* Tags and Metadata */}
                            <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-4">
                                <span className={`px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded sm:rounded-md text-[10px] sm:text-xs font-medium border ${workflow.category === 'Generation' ? 'bg-purple-500/10 border-purple-500/20 text-purple-400' :
                                        workflow.category === 'Editing' ? 'bg-orange-500/10 border-orange-500/20 text-orange-400' :
                                            'bg-neutral-800 border-white/10 text-neutral-400'
                                    }`}>
                                    {workflow.category}
                                </span>
                                <span className="text-[10px] sm:text-xs text-neutral-600">
                                    {workflow.inputCount} inputs
                                </span>
                            </div>

                            {/* Action Buttons */}
                            <div className="mt-auto flex gap-1.5 sm:gap-2">
                                <Link
                                    href={`/app?mode=builder&workflowId=${workflow.id}`}
                                    className="flex-1 py-1.5 sm:py-2 rounded-md sm:rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-white/5 text-white text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 sm:gap-2 transition-colors group/btn"
                                >
                                    <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 group-hover/btn:fill-current" />
                                    {activeTab === 'mine' ? 'Open' : 'Try'}
                                </Link>
                                {activeTab === 'mine' && (
                                    <button
                                        onClick={(e) => {
                                            e.preventDefault();
                                            setTemplateModal({ id: workflow.id, name: workflow.name });
                                        }}
                                        className="px-2 sm:px-3 py-1.5 sm:py-2 rounded-md sm:rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors"
                                        title="Save as Template"
                                    >
                                        <Share2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                ))}

                {displayedWorkflows.length === 0 && (
                    <div className="col-span-full py-12 sm:py-20 text-center text-neutral-600">
                        <div className="w-10 h-10 sm:w-12 sm:h-12 bg-neutral-900 rounded-full flex items-center justify-center mx-auto mb-3 sm:mb-4 border border-white/5">
                            <Search className="w-4 h-4 sm:w-5 sm:h-5 opacity-50" />
                        </div>
                        <p className="text-sm sm:text-base">No workflows found.</p>
                        {activeTab === 'mine' && (
                            <Link href="/app?mode=builder" className="text-blue-400 text-xs sm:text-sm hover:underline mt-2 block">
                                Create your first workflow
                            </Link>
                        )}
                    </div>
                )}
                </div>
            </main>

            {/* Save as Template Modal */}
            {templateModal && (
                <SaveAsTemplateModal
                    workflowId={templateModal.id}
                    workflowName={templateModal.name}
                    onClose={() => setTemplateModal(null)}
                    onSaved={() => {
                        setTemplateModal(null);
                        // Could show a toast or redirect to templates
                    }}
                />
            )}
        </>
    );
}
