'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth, UserButton } from '@clerk/nextjs';
import { Layers, Image as ImageIcon, Wand2, Film, LayoutGrid, LayoutDashboard, Settings, LogOut, User, Workflow, Calendar, GitBranch, Shuffle, Coins, Menu, X, Palette, Check, Bot, Video, Users, Camera, MapPin, Package, FolderOpen } from 'lucide-react';
import { UnifiedStudio } from '@/components/UnifiedStudio';
import { StoryboardStudioRevamped as StoryboardStudio } from '@/components/storyboard';
import { FaceSwapClient } from '@/components/FaceSwapClient';
import WorkflowsPage from '@/components/WorkflowsPage';
import ScheduledWorkflowsPage from '@/components/ScheduledWorkflowsPage';
import WorkflowBuilder from '@/components/WorkflowBuilder';
import { GeneratedImage, AppMode } from '@/types';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { InteractiveBackground } from '@/components/InteractiveBackground';
import { THEMES, DEFAULT_THEME, Theme } from '@/lib/themes';
import { StudioNavItem } from './app/StudioNavItem';
import AgentChat from '@/components/StickyAgent/AgentChat';
import DesignAgentPage from '@/components/DesignAgentPage';
import { CharactersPage } from '@/components/CharactersPage';
import { AssetsPage } from '@/components/AssetsPage';
import ProjectsPage from '@/components/ProjectsPage';
import { DashboardView } from '@/components/DashboardView';
import { HistoryPage } from '@/components/HistoryPage';
import { BillingPage } from '@/components/BillingPage';
import { SettingsPage } from '@/components/SettingsPage';
import { CommunityPage } from '@/components/CommunityPage';
import { ChevronRight, LogIn } from 'lucide-react';
import { useAuthRequired } from '@/contexts/AuthRequiredContext';

/**
 * PreviewStudioClient - A version of StudioClient that allows unauthenticated preview.
 * Users can browse the UI but actions that require auth will prompt for login.
 */
export function PreviewStudioClient() {
    const { isSignedIn, isLoaded } = useAuth();
    const { showAuthModal } = useAuthRequired();
    const router = useRouter();
    const searchParams = useSearchParams();
    const [activeTab, setActiveTab] = useState<AppMode>(AppMode.GENERATE);
    const [history, setHistory] = useState<GeneratedImage[]>([]);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    // Theme State
    const [currentTheme, setCurrentTheme] = useState<Theme>(DEFAULT_THEME);
    const [showThemeSelector, setShowThemeSelector] = useState(false);
    const [showAgent, setShowAgent] = useState(false);

    // Initialize theme from local storage
    useEffect(() => {
        const savedThemeId = localStorage.getItem('nano_theme_id');
        if (savedThemeId) {
            const foundTheme = THEMES.find(t => t.id === savedThemeId);
            if (foundTheme) {
                setCurrentTheme(foundTheme);
            }
        }
    }, []);

    const handleThemeChange = (theme: Theme) => {
        setCurrentTheme(theme);
        localStorage.setItem('nano_theme_id', theme.id);
    };

    // Hover State for Flyout
    const [hoveredMenu, setHoveredMenu] = useState<'image' | 'video' | null>(null);
    const [menuTop, setMenuTop] = useState(0);
    const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    const handleMouseEnter = (type: 'image' | 'video', e: React.MouseEvent) => {
        if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
        setHoveredMenu(type);
        setMenuTop(e.currentTarget.getBoundingClientRect().top);
    };

    const handleMouseLeave = () => {
        closeTimeoutRef.current = setTimeout(() => {
            setHoveredMenu(null);
        }, 300);
    };

    const handleMenuEnter = () => {
        if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    };

    // Handle tab change
    useEffect(() => {
        const mode = searchParams.get('mode');
        if (mode && Object.values(AppMode).includes(mode as AppMode)) {
            setActiveTab(mode as AppMode);
        }
    }, [searchParams]);

    // Handlers
    const handleImageGenerated = (image: GeneratedImage) => {
        setHistory(prev => [image, ...prev]);
    };

    const handleEditImage = (imageUrl: string) => {
        setActiveTab(AppMode.EDIT);
    };

    // Show loading state while auth is loading
    if (!isLoaded) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-black text-white">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-purple-500"></div>
            </div>
        );
    }

    // Redirect if signed in
    useEffect(() => {
        if (isLoaded && isSignedIn) {
            router.push('/app');
        }
    }, [isLoaded, isSignedIn, router]);

    const handleSignIn = () => {
        showAuthModal(undefined, 'signin');
    };

    const handleSignUp = () => {
        showAuthModal(undefined, 'signup');
    };

    return (
        <div className="flex h-screen bg-black text-white overflow-hidden font-sans selection:bg-purple-500/30">
            {/* Ambient Background */}
            <div className="fixed inset-0 z-0 pointer-events-none">
                <div className="absolute inset-0 bg-[#050505]" />
                <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-purple-900/10 blur-[120px] animate-pulse-slow" />
                <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] rounded-full bg-blue-900/10 blur-[120px] animate-pulse-slow delay-1000" />
            </div>

            <InteractiveBackground activeTab={activeTab} theme={currentTheme} />

            {/* Mobile Navigation Drawer */}
            {isMobileMenuOpen && (
                <div className="fixed inset-0 z-50 lg:hidden font-sans">
                    <div className={`absolute inset-0 ${currentTheme.isLight ? 'bg-black/40' : 'bg-black/80'} backdrop-blur-sm`} onClick={() => setIsMobileMenuOpen(false)} />
                    <div className={`absolute left-0 top-0 bottom-0 w-3/4 max-w-xs ${currentTheme.isLight ? 'bg-white border-slate-200' : 'bg-[#0a0a0a] border-white/10'} border-r shadow-2xl flex flex-col animate-slide-in-left`}>
                        <div className={`p-6 flex items-center justify-between ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} border-b`}>
                            <div className="flex items-center">
                                <div className="w-20 h-20 flex items-center justify-center">
                                    <img src="https://i.ibb.co/ch8zNPYR/logo2-transparent2.png" alt="FlyPic" className="w-full h-full object-contain" />
                                </div>
                            </div>
                            <button onClick={() => setIsMobileMenuOpen(false)} className={`p-2 -mr-2 ${currentTheme.isLight ? 'text-slate-400 hover:text-slate-900' : 'text-white/60 hover:text-white'}`}>
                                <X className="w-6 h-6" />
                            </button>
                        </div>
                        <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-1">
                            <div className={`text-xs font-semibold px-3 py-2 uppercase tracking-wider ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                Navigation
                            </div>
                            <StudioNavItem
                                icon={<LayoutDashboard />}
                                label="Dashboard"
                                isActive={activeTab === AppMode.DASHBOARD}
                                onClick={() => { setActiveTab(AppMode.DASHBOARD); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary}
                                isLightTheme={currentTheme.isLight}
                            />

                            <div className={`mt-6 text-xs font-semibold px-3 py-2 uppercase tracking-wider ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                Creation
                            </div>
                            <StudioNavItem
                                icon={<Wand2 />}
                                label="Generate"
                                isActive={activeTab === AppMode.GENERATE}
                                onClick={() => { setActiveTab(AppMode.GENERATE); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary}
                                isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<ImageIcon />}
                                label="Edit"
                                isActive={activeTab === AppMode.EDIT}
                                onClick={() => { setActiveTab(AppMode.EDIT); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary}
                                isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Video />}
                                label="Video"
                                isActive={activeTab === AppMode.VIDEO}
                                onClick={() => { setActiveTab(AppMode.VIDEO); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary}
                                isLightTheme={currentTheme.isLight}
                            />
                        </nav>
                        {/* Sign In Button in Mobile Menu */}
                        <div className="p-4 border-t border-white/5">
                            <button
                                onClick={handleSignIn}
                                className="w-full py-3 px-4 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 rounded-lg font-medium flex items-center justify-center gap-2"
                            >
                                <LogIn className="w-4 h-4" />
                                Sign In
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Desktop Sidebar */}
            <aside className={`hidden lg:flex flex-col w-64 ${currentTheme.isLight ? 'bg-white/80 border-slate-200' : 'bg-[#0a0a0a]/80 border-white/5'} border-r backdrop-blur-xl z-10`}>
                {/* Logo */}
                <div className={`p-4 ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} border-b`}>
                    <div className="flex items-center">
                        <div className="w-16 h-16 flex items-center justify-center">
                            <img src="https://i.ibb.co/ch8zNPYR/logo2-transparent2.png" alt="FlyPic" className="w-full h-full object-contain" />
                        </div>
                    </div>
                </div>


                <nav className="flex-1 px-3 space-y-1.5 overflow-y-auto custom-scrollbar">
                    <div className={`text-xs font-semibold px-3 py-2 uppercase tracking-wider hidden lg:block ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                        Navigation
                    </div>
                    <StudioNavItem
                        icon={<LayoutDashboard />}
                        label="Dashboard"
                        isActive={activeTab === AppMode.DASHBOARD}
                        onClick={() => setActiveTab(AppMode.DASHBOARD)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />

                    <div className={`mt-4 pt-4 ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} border-t`}>
                        <div className={`text-xs font-semibold px-3 py-2 uppercase tracking-wider hidden lg:block ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                            Creation
                        </div>
                    </div>
                    <StudioNavItem
                        icon={<Wand2 />}
                        label="Generate"
                        isActive={activeTab === AppMode.GENERATE}
                        onClick={() => setActiveTab(AppMode.GENERATE)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />
                    <StudioNavItem
                        icon={<ImageIcon />}
                        label="Edit"
                        isActive={activeTab === AppMode.EDIT}
                        onClick={() => setActiveTab(AppMode.EDIT)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />
                    <StudioNavItem
                        icon={<Shuffle />}
                        label="Face Swap"
                        isActive={activeTab === AppMode.FACE_SWAP}
                        onClick={() => setActiveTab(AppMode.FACE_SWAP)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />
                    {/* Storyboard nav item temporarily disabled
                    <StudioNavItem
                        icon={<LayoutGrid />}
                        label="Storyboard"
                        isActive={activeTab === AppMode.STORYBOARD}
                        onClick={() => setActiveTab(AppMode.STORYBOARD)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />
                    */}
                    <StudioNavItem
                        icon={<Video />}
                        label="Video"
                        isActive={activeTab === AppMode.VIDEO}
                        onClick={() => setActiveTab(AppMode.VIDEO)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />

                    <div className={`mt-4 pt-4 ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} border-t`}>
                        <div className={`text-xs font-semibold px-3 py-2 uppercase tracking-wider hidden lg:block ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                            Automation
                        </div>
                    </div>
                    <StudioNavItem
                        icon={<GitBranch />}
                        label="Workflows"
                        isActive={activeTab === AppMode.WORKFLOWS}
                        onClick={() => setActiveTab(AppMode.WORKFLOWS)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />
                    <StudioNavItem
                        icon={<Workflow />}
                        label="Builder"
                        isActive={activeTab === AppMode.BUILDER}
                        onClick={() => setActiveTab(AppMode.BUILDER)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />

                    <div className={`mt-4 pt-4 ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} border-t`}>
                        <div className={`text-xs font-semibold px-3 py-2 uppercase tracking-wider hidden lg:block ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                            Community
                        </div>
                    </div>
                    <StudioNavItem
                        icon={<Users />}
                        label="Community"
                        isActive={activeTab === AppMode.COMMUNITY}
                        onClick={() => setActiveTab(AppMode.COMMUNITY)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary}
                        isLightTheme={currentTheme.isLight}
                    />
                </nav>

                {/* Auth Buttons */}
                <div className={`p-4 ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} border-t space-y-2`}>
                    <button
                        onClick={handleSignIn}
                        className="w-full py-2.5 px-4 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 rounded-lg font-medium flex items-center justify-center gap-2 transition-all"
                    >
                        <LogIn className="w-4 h-4" />
                        Sign In
                    </button>
                    <button
                        onClick={handleSignUp}
                        className={`w-full py-2.5 px-4 ${currentTheme.isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-900' : 'bg-white/10 hover:bg-white/20 text-white'} rounded-lg font-medium transition-all`}
                    >
                        Create Account
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className="flex-1 flex flex-col overflow-hidden z-10">
                {/* Top Header for Mobile */}
                <header className={`lg:hidden flex items-center justify-between p-4 ${currentTheme.isLight ? 'bg-white/80 border-slate-200' : 'bg-[#0a0a0a]/80 border-white/5'} border-b backdrop-blur-xl`}>
                    <button
                        onClick={() => setIsMobileMenuOpen(true)}
                        className={`p-2 -ml-2 ${currentTheme.isLight ? 'text-slate-600 hover:text-slate-900' : 'text-white/60 hover:text-white'}`}
                    >
                        <Menu className="w-6 h-6" />
                    </button>
                    <div className="w-12 h-12">
                        <img src="https://i.ibb.co/ch8zNPYR/logo2-transparent2.png" alt="FlyPic" className="w-full h-full object-contain" />
                    </div>
                    <button
                        onClick={handleSignIn}
                        className="p-2 px-4 bg-gradient-to-r from-purple-600 to-blue-600 rounded-lg text-sm font-medium"
                    >
                        Sign In
                    </button>
                </header>

                {/* Content Area */}
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    {activeTab === AppMode.DASHBOARD && (
                        <DashboardView
                            theme={currentTheme}
                            onNavigate={setActiveTab}
                            isPreview={true}
                        />
                    )}
                    {activeTab === AppMode.GENERATE && (
                        <UnifiedStudio
                            onImageGenerated={handleImageGenerated}
                            theme={currentTheme}
                            initialMode="image"
                        />
                    )}
                    {activeTab === AppMode.EDIT && (
                        <UnifiedStudio
                            onImageGenerated={handleImageGenerated}
                            theme={currentTheme}
                            initialMode="edit"
                        />
                    )}
                    {activeTab === AppMode.VIDEO && (
                        <UnifiedStudio
                            onImageGenerated={handleImageGenerated}
                            theme={currentTheme}
                            initialMode="video"
                        />
                    )}
                    {activeTab === AppMode.FACE_SWAP && (
                        <FaceSwapClient theme={currentTheme} />
                    )}
                    {activeTab === AppMode.STORYBOARD && (
                        <StoryboardStudio
                            onImageGenerated={handleImageGenerated}
                            theme={currentTheme}
                        />
                    )}
                    {activeTab === AppMode.WORKFLOWS && (
                        <WorkflowsPage theme={currentTheme} />
                    )}
                    {activeTab === AppMode.BUILDER && (
                        <WorkflowBuilder theme={currentTheme} />
                    )}
                    {activeTab === AppMode.COMMUNITY && (
                        <CommunityPage theme={currentTheme} />
                    )}
                </div>
            </main>

            {/* Agent Chat Toggle */}
            <AgentChat theme={currentTheme} isOpen={showAgent} onToggle={() => setShowAgent(!showAgent)} />
        </div>
    );
}
