'use client';

import { useState, useCallback, useEffect, Suspense, lazy } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import MobileNavDock, { NavSection } from './MobileNavDock';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { 
    Sparkles, Zap, ArrowRight, Clock, Workflow, Calendar, Bot, 
    TrendingUp, Activity, Image as ImageIcon, Layers, Star, Plus,
    Palette, Wand2, Film, Users, KeyRound, Heart
} from 'lucide-react';

// Lazy load heavy components
const WorkflowBuilder = lazy(() => import('../WorkflowBuilder'));
const ScheduledWorkflowsPage = lazy(() => import('../ScheduledWorkflowsPage'));
const DesignAgentPage = lazy(() => import('../DesignAgentPage'));
const AssetsPage = lazy(() => import('../AssetsPage'));
const CharactersPage = lazy(() => import('../CharactersPage'));
const ProjectsPage = lazy(() => import('../ProjectsPage'));

// Loading placeholder
function SectionLoader() {
    return (
        <div className="flex items-center justify-center h-full">
            <div className="flex flex-col items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 flex items-center justify-center animate-pulse">
                    <Sparkles className="w-6 h-6 text-purple-400" />
                </div>
                <div className="h-1 w-32 bg-neutral-800 rounded-full overflow-hidden">
                    <div className="h-full w-1/2 bg-gradient-to-r from-purple-500 to-pink-500 animate-[shimmer_1s_ease-in-out_infinite]" />
                </div>
            </div>
        </div>
    );
}

// Home Dashboard Section - FlyPic Studio
function HomeDashboard({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
    const [stats, setStats] = useState({
        imagesGenerated: 247,
        videosCreated: 18,
        favorites: 42
    });

    const creationTools = [
        { icon: <ImageIcon className="w-6 h-6" />, label: 'Generate Image', desc: 'Create from text', gradient: 'from-purple-500 to-pink-500', action: 'generate' },
        { icon: <Wand2 className="w-6 h-6" />, label: 'Edit Image', desc: 'Transform existing', gradient: 'from-blue-500 to-cyan-500', action: 'edit' },
        { icon: <Film className="w-6 h-6" />, label: 'Create Video', desc: 'Animate your ideas', gradient: 'from-emerald-500 to-teal-500', action: 'video' },
        { icon: <Bot className="w-6 h-6" />, label: 'Design Agent', desc: 'AI assistant', section: 'design-agent' as NavSection, gradient: 'from-pink-500 to-rose-500' },
    ];

    const quickTools = [
        { icon: <Users className="w-5 h-5" />, label: 'Face Swap', gradient: 'from-violet-500 to-purple-500' },
        { icon: <Sparkles className="w-5 h-5" />, label: 'Upscale', gradient: 'from-amber-500 to-orange-500' },
        { icon: <Layers className="w-5 h-5" />, label: 'Remove BG', gradient: 'from-cyan-500 to-blue-500' },
        { icon: <Zap className="w-5 h-5" />, label: 'Motion', gradient: 'from-rose-500 to-pink-500' },
    ];

    return (
        <div className="flex-1 overflow-y-auto">
            <div className="max-w-6xl mx-auto p-6 pb-32 space-y-8">
                {/* Hero Header */}
                <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-purple-500/20 via-pink-500/10 to-transparent border border-white/10 p-8">
                    <div className="absolute top-0 right-0 w-80 h-80 bg-purple-500/30 rounded-full blur-[120px]" />
                    <div className="absolute bottom-0 left-0 w-64 h-64 bg-pink-500/20 rounded-full blur-[100px]" />
                    
                    <div className="relative z-10">
                        <div className="flex items-center gap-3 mb-3">
                            <div className="p-2 bg-purple-500/20 rounded-lg">
                                <Sparkles className="w-5 h-5 text-purple-400" />
                            </div>
                            <span className="text-sm font-medium text-purple-400">FlyPic Studio</span>
                        </div>
                        <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
                            Create <span className="bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">anything</span>
                        </h1>
                        <p className="text-neutral-300 text-lg max-w-xl">
                            Generate stunning images, videos, and designs with the power of AI. Your creative studio awaits.
                        </p>
                    </div>
                </div>

                {/* Main Creation Tools */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {creationTools.map((tool, i) => (
                        <button
                            key={i}
                            onClick={() => tool.section ? onNavigate(tool.section) : console.log(tool.action)}
                            className="group relative p-6 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-white/20 transition-all text-left overflow-hidden"
                        >
                            <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${tool.gradient} flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 group-hover:shadow-xl transition-all`}>
                                {tool.icon}
                            </div>
                            <div className="text-base font-semibold text-white mb-1">{tool.label}</div>
                            <div className="text-sm text-neutral-500">{tool.desc}</div>
                            <ArrowRight className="absolute bottom-6 right-6 w-5 h-5 text-neutral-600 group-hover:text-white group-hover:translate-x-1 transition-all" />
                            
                            <div className={`absolute inset-0 bg-gradient-to-br ${tool.gradient} opacity-0 group-hover:opacity-[0.08] transition-opacity`} />
                        </button>
                    ))}
                </div>

                {/* Quick Tools Row */}
                <div>
                    <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                        <Zap className="w-5 h-5 text-amber-400" />
                        Quick Tools
                    </h2>
                    <div className="grid grid-cols-4 gap-3">
                        {quickTools.map((tool, i) => (
                            <button
                                key={i}
                                className="group flex flex-col items-center gap-2 p-4 rounded-xl bg-white/[0.02] border border-white/5 hover:border-white/15 transition-all"
                            >
                                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${tool.gradient} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                                    {tool.icon}
                                </div>
                                <span className="text-xs font-medium text-neutral-400 group-hover:text-white transition-colors">{tool.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                        { label: 'Images', value: stats.imagesGenerated, icon: <ImageIcon className="w-4 h-4" />, color: 'text-purple-400', bg: 'bg-purple-500/10' },
                        { label: 'Videos', value: stats.videosCreated, icon: <Film className="w-4 h-4" />, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
                        { label: 'AI keys', value: 'Unlimited', icon: <KeyRound className="w-4 h-4" />, color: 'text-amber-400', bg: 'bg-amber-500/10', onClick: () => openProviderSetup() },
                        { label: 'Favorites', value: stats.favorites, icon: <Heart className="w-4 h-4" />, color: 'text-pink-400', bg: 'bg-pink-500/10' },
                    ].map((stat, i) => (
                        <div 
                            key={i} 
                            onClick={stat.onClick}
                            role={stat.onClick ? 'button' : undefined}
                            className={`relative overflow-hidden p-5 rounded-2xl bg-white/[0.02] border border-white/5 group hover:border-white/10 transition-all ${stat.onClick ? 'cursor-pointer' : ''}`}
                        >
                            <div className={`flex items-center gap-2 mb-2 ${stat.color}`}>
                                <div className={`p-1.5 rounded-lg ${stat.bg}`}>
                                    {stat.icon}
                                </div>
                                <span className="text-xs uppercase tracking-wider font-medium">{stat.label}</span>
                            </div>
                            <div className="text-3xl font-bold text-white">{stat.value}</div>
                        </div>
                    ))}
                </div>

                {/* Recent Creations */}
                <div>
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                            <Clock className="w-5 h-5 text-blue-400" />
                            Recent Creations
                        </h2>
                        <button 
                            onClick={() => onNavigate('assets')}
                            className="text-sm text-purple-400 hover:text-purple-300 flex items-center gap-1 transition-colors"
                        >
                            View all <ArrowRight className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
                        {[1,2,3,4,5,6].map((i) => (
                            <div 
                                key={i}
                                className="aspect-square rounded-xl bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-white/5 hover:border-purple-500/30 transition-all cursor-pointer group overflow-hidden"
                            >
                                <div className="w-full h-full flex items-center justify-center">
                                    <ImageIcon className="w-8 h-8 text-neutral-600 group-hover:text-purple-400 transition-colors" />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}

// Settings Section
function SettingsSection() {
    return (
        <div className="flex-1 overflow-y-auto p-6 pb-32">
            <div className="max-w-2xl mx-auto">
                <h1 className="text-2xl font-light text-white mb-6">Settings</h1>
                
                <div className="space-y-4">
                    {/* Brand Settings */}
                    <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/5">
                        <div className="flex items-center gap-3 mb-4">
                            <Palette className="w-5 h-5 text-purple-400" />
                            <span className="font-medium text-white">Brand Profile</span>
                        </div>
                        <p className="text-sm text-neutral-400 mb-4">
                            Configure your brand colors, voice, and visual identity for consistent AI generations.
                        </p>
                        <button className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-sm font-medium text-white transition-colors">
                            Edit Brand Profile
                        </button>
                    </div>

                    {/* API Settings */}
                    <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/5">
                        <div className="flex items-center gap-3 mb-4">
                            <Layers className="w-5 h-5 text-blue-400" />
                            <span className="font-medium text-white">API & Integrations</span>
                        </div>
                        <p className="text-sm text-neutral-400 mb-4">
                            Manage your API keys, webhooks, and third-party integrations.
                        </p>
                        <button className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-sm font-medium text-neutral-300 transition-colors">
                            Manage APIs
                        </button>
                    </div>

                    {/* Subscription */}
                    <div className="p-6 rounded-2xl bg-gradient-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/20">
                        <div className="flex items-center gap-3 mb-4">
                            <Star className="w-5 h-5 text-amber-400" />
                            <span className="font-medium text-white">Subscription</span>
                            <span className="ml-auto px-2 py-0.5 bg-amber-500/20 text-amber-400 text-xs font-bold rounded">PRO</span>
                        </div>
                        <p className="text-sm text-neutral-400 mb-4">
                            Unlimited generations, priority processing, and advanced features.
                        </p>
                        <button className="px-4 py-2 bg-amber-500 hover:bg-amber-400 rounded-lg text-sm font-medium text-black transition-colors">
                            Manage Subscription
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// Main App Shell
export default function AppShell() {
    const [activeSection, setActiveSection] = useState<NavSection>('home');
    const router = useRouter();
    const pathname = usePathname();

    // Sync with URL
    useEffect(() => {
        if (pathname?.includes('workflows')) setActiveSection('workflows');
        else if (pathname?.includes('scheduler')) setActiveSection('scheduler');
        else if (pathname?.includes('design-agent')) setActiveSection('design-agent');
        else if (pathname?.includes('assets')) setActiveSection('assets');
        else if (pathname?.includes('characters')) setActiveSection('characters');
        else if (pathname?.includes('projects')) setActiveSection('projects');
        else if (pathname?.includes('settings')) setActiveSection('settings');
    }, [pathname]);

    const handleNavigate = useCallback((section: NavSection) => {
        setActiveSection(section);
        // Optionally update URL
        // router.push(`/app/${section}`);
    }, []);

    const handleAction = useCallback((action: string) => {
        const [category, type] = action.split(':');
        
        switch (action) {
            case 'workflow:new':
                setActiveSection('workflows');
                // Could pass state to open new workflow modal
                break;
            case 'workflow:open':
                setActiveSection('workflows');
                break;
            case 'schedule:new':
                setActiveSection('scheduler');
                break;
            case 'agent:chat':
            case 'agent:generate':
                setActiveSection('design-agent');
                break;
            case 'character:new':
            case 'character:browse':
                setActiveSection('characters');
                break;
            case 'project:new':
            case 'project:browse':
                setActiveSection('projects');
                break;
            default:
                console.log('Action:', action);
        }
    }, []);

    // Page transition variants
    const pageVariants = {
        initial: { opacity: 0, y: 20 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -20 }
    };

    return (
        <div className="h-screen flex flex-col bg-[#050505] text-white overflow-hidden">
            {/* Background gradients */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-0 left-1/4 w-[250px] h-[250px] sm:w-[350px] sm:h-[350px] lg:w-[500px] lg:h-[500px] bg-purple-500/5 rounded-full blur-[150px]" />
                <div className="absolute bottom-1/4 right-1/4 w-[200px] h-[200px] sm:w-[300px] sm:h-[300px] lg:w-[400px] lg:h-[400px] bg-pink-500/5 rounded-full blur-[120px]" />
            </div>

            {/* Main Content Area */}
            <main className="relative flex-1 flex flex-col overflow-hidden">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={activeSection}
                        variants={pageVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                        transition={{ duration: 0.2 }}
                        className="flex-1 flex flex-col"
                    >
                        <Suspense fallback={<SectionLoader />}>
                            {activeSection === 'home' && <HomeDashboard onNavigate={handleNavigate} />}
                            {activeSection === 'workflows' && <WorkflowBuilder />}
                            {activeSection === 'scheduler' && <ScheduledWorkflowsPage />}
                            {activeSection === 'design-agent' && <DesignAgentPage />}
                            {activeSection === 'assets' && <AssetsPage />}
                            {activeSection === 'characters' && <CharactersPage />}
                            {activeSection === 'projects' && <ProjectsPage />}
                            {activeSection === 'settings' && <SettingsSection />}
                        </Suspense>
                    </motion.div>
                </AnimatePresence>
            </main>

            {/* Mobile Navigation Dock */}
            <MobileNavDock 
                activeSection={activeSection}
                onNavigate={handleNavigate}
                onAction={handleAction}
            />
        </div>
    );
}
