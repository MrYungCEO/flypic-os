'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth, UserButton } from '@clerk/nextjs';
import { Layers, Image as ImageIcon, Wand2, Film, LayoutGrid, LayoutDashboard, Settings, LogOut, User, Workflow, Calendar, GitBranch, Shuffle, CreditCard, Menu, X, Palette, Check, Bot, Video, Users, Camera, MapPin, Package, FolderOpen, ChevronLeft, PanelLeftClose, PanelLeft, Activity, Crop, ZoomIn, Eraser, BookOpen, PenTool, Sparkles, Gift, HelpCircle, Bug, Plug, KeyRound } from 'lucide-react';
import { UnifiedStudio } from '@/components/UnifiedStudio';
import { StoryboardStudioRevamped as StoryboardStudio } from '@/components/storyboard';
import { FaceSwapClient } from '@/components/FaceSwapClient';
import MotionTransferPage from '@/components/MotionTransferPage';
import WorkflowsPage from '@/components/WorkflowsPage';
import ScheduledWorkflowsPage from '@/components/ScheduledWorkflowsPage';
import WorkflowBuilder from '@/components/WorkflowBuilder';
import { GeneratedImage, AppMode } from '@/types';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { InteractiveBackground } from '@/components/InteractiveBackground';
import { redeemPurchaseCredits } from './actions';
import { THEMES, DEFAULT_THEME, Theme } from '@/lib/themes';
import { StudioNavItem } from './StudioNavItem';
import { usePlanFeatures } from '@/hooks/useFeature';
import { FeatureUpgradeHost } from '@/components/plans/FeatureUpgradeModal';
import { ByokStatusBanner } from '@/components/byok/ByokStatusBanner';
import { ProviderSetupHost } from '@/components/byok/ProviderSetupModal';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import AgentChat from '@/components/StickyAgent/AgentChat';
import RemoteAutopilotBridge from '@/components/RemoteAutopilotBridge';
import DesignAgentPage from '@/components/DesignAgentPage';
import { UsagePage } from '@/components/UsagePage';
import { PricingModal } from '@/components/PricingModal';
import { CropperPage } from '@/components/CropperPage';
import { UpscaleTab } from '@/components/UpscaleTab';
import { BgRemoveTab } from '@/components/BgRemoveTab';
import { CharactersPage } from '@/components/CharactersPage';
import { AssetsPage } from '@/components/AssetsPage';
import { PromptLibraryPage } from '@/components/PromptLibraryPage';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { UpgradeIncentives } from '@/components/UpgradeIncentives';
import ProjectsPage from '@/components/ProjectsPage';
import { DashboardView } from '@/components/DashboardView';
import { HistoryPage } from '@/components/HistoryPage';
import { BillingPage } from '@/components/BillingPage';
import { SettingsPage } from '@/components/SettingsPage';
import { ReferralDashboard } from '@/components/referral/ReferralDashboard';
import { ReferralGiftModal } from '@/components/referral/ReferralGiftModal';
import { CommunityPage } from '@/components/CommunityPage';
import CanvasStudioClient from '@/components/CanvasStudioClient';
import { GuidedCoursesPage } from '@/components/GuidedCoursesPage';
import { getActiveGenerationModels } from './actions';
import { ChevronRight } from 'lucide-react';
import { WalkthroughProvider, useWalkthrough, useAutoTour, TOURS } from '@/components/Walkthrough';
import { StudioMobileDock } from '@/components/navigation/StudioMobileDock';
import { MobileDesktopNotice } from '@/components/ui/MobileDesktopNotice';
import { TosAcceptanceModal } from '@/components/TosAcceptanceModal';
import { useAutonomySubscribe } from '@/lib/agent-autonomy/bus';
import SupportWidget from '@/components/support/SupportWidget';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { LocalGpuPill } from '@/components/local/LocalGpuPill';

/** Triggers page-specific walkthrough tours on tab change */
function WalkthroughAutoTrigger({ activeTab, suppressWelcome }: { activeTab: string; suppressWelcome?: boolean }) {
    useAutoTour(activeTab);

    // Trigger welcome tour on very first visit (but not while the referral
    // gift modal is showing — let the user dismiss that first).
    const { startTourIfNew, activeTour } = useWalkthrough();
    const welcomeTriggered = React.useRef(false);
    React.useEffect(() => {
        if (suppressWelcome) return;
        if (!welcomeTriggered.current && !activeTour) {
            welcomeTriggered.current = true;
            const timer = setTimeout(() => {
                startTourIfNew(TOURS.welcome);
            }, 1500);
            return () => clearTimeout(timer);
        }
    }, [suppressWelcome]);
    return null;
}

interface StudioClientProps {
    initialCredits: number;
    initialIsAdmin: boolean;
    initialWorkflow?: any; // Add this
    initialReferralCredits?: number;
}

export function StudioClient({ initialCredits, initialIsAdmin, initialWorkflow, initialReferralCredits = 0 }: StudioClientProps) {
    const { isSignedIn, isLoaded } = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();
    // Plan → feature access (drives nav lock badges; the server enforces).
    const planFeatures = usePlanFeatures();
    // Compact BYOK banner on the creation surfaces — dismissible per session
    const [byokBannerHidden, setByokBannerHidden] = useState(false);
    useEffect(() => {
        try { setByokBannerHidden(sessionStorage.getItem('flypic_byok_banner_hidden') === '1'); } catch { /* ignore */ }
    }, []);
    const [activeTab, setActiveTabRaw] = useState<AppMode>(() => {
        // Restore from URL first, then sessionStorage, then default
        if (typeof window !== 'undefined') {
            const urlMode = new URLSearchParams(window.location.search).get('mode');
            if (urlMode && Object.values(AppMode).includes(urlMode as AppMode)) {
                return urlMode as AppMode;
            }
            const saved = sessionStorage.getItem('flypic_active_tab');
            if (saved && Object.values(AppMode).includes(saved as AppMode)) {
                return saved as AppMode;
            }
        }
        return AppMode.DASHBOARD;
    });
    const setActiveTab = (mode: AppMode) => {
        setActiveTabRaw(mode);
        sessionStorage.setItem('flypic_active_tab', mode);
        // Update URL without adding to history stack
        const url = new URL(window.location.href);
        url.searchParams.set('mode', mode);
        window.history.replaceState({}, '', url.toString());
    };

    // Autopilot: let the side-panel agent drive tab navigation
    useAutonomySubscribe(['navigate'], ({ command, ack }) => {
        if (command.kind === 'navigate') {
            setActiveTab(command.mode);
            ack(true);
        }
    }, 'studio-client');

    const [history, setHistory] = useState<GeneratedImage[]>([]);
    const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
    const [editInitialImage, setEditInitialImage] = useState<string | null>(null);
    // Pure BYOK: there is no credit balance. `credits` stays only as an inert
    // value for child props that have not dropped the prop from their types.
    void initialCredits;
    const credits = 0;
    const setCredits = (_next?: unknown) => {};
    void setCredits;
    const [autopilotStatus, setAutopilotStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');

    // Listen for autopilot bridge connection status (dispatched by RemoteAutopilotBridge).
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const onStatus = (evt: Event) => {
            const detail = (evt as CustomEvent).detail;
            if (detail === 'connecting' || detail === 'connected' || detail === 'disconnected') {
                setAutopilotStatus(detail);
            }
        };
        window.addEventListener('flypic:autopilot-status', onStatus);
        return () => window.removeEventListener('flypic:autopilot-status', onStatus);
    }, []);

    const toggleAutopilot = () => {
        if (typeof window === 'undefined') return;
        const next = autopilotStatus === 'disconnected'; // if currently off, turn on
        window.dispatchEvent(new CustomEvent('flypic:autopilot-toggle', { detail: { enabled: next } }));
    };
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [pendingPrompt, setPendingPrompt] = useState<string | undefined>(undefined);

    // Restore pending prompt from landing page (saved before sign-in redirect)
    useEffect(() => {
        try {
            const saved = localStorage.getItem('flypic_pending_prompt');
            if (saved) {
                const data = JSON.parse(saved);
                // Only restore if saved within the last 10 minutes
                if (data.prompt && Date.now() - data.timestamp < 10 * 60 * 1000) {
                    setPendingPrompt(data.prompt);
                    // Switch to the mode they selected on landing
                    if (data.mode === 'video') setActiveTab(AppMode.VIDEO);
                    else setActiveTab(AppMode.GENERATE);
                }
                localStorage.removeItem('flypic_pending_prompt');
            }
        } catch {}
    }, []);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem('flypic_sidebar_collapsed') === 'true';
        }
        return false;
    });

    const toggleSidebar = () => {
        setSidebarCollapsed(prev => {
            const next = !prev;
            localStorage.setItem('flypic_sidebar_collapsed', String(next));
            return next;
        });
    };

    // Theme State
    const [currentTheme, setCurrentTheme] = useState<Theme>(DEFAULT_THEME);
    const [showThemeSelector, setShowThemeSelector] = useState(false);
    const [showAgent, setShowAgent] = useState(false);
    const [showSupport, setShowSupport] = useState(false);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const [sessionGenerations, setSessionGenerations] = useState(0);
    const [cropImage, setCropImage] = useState<string | undefined>(undefined);
    const [genFlyoutTop, setGenFlyoutTop] = useState<number>(0);
    const [assetsFlyoutTop, setAssetsFlyoutTop] = useState<number>(0);

    // Auto-open support widget when landing from an email CTA (?support=1)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('support') === '1') {
            setShowSupport(true);
            params.delete('support');
            params.delete('ticket');
            const qs = params.toString();
            const cleanUrl = window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash;
            window.history.replaceState({}, '', cleanUrl);
        }
    }, []);

    // Initialize theme — localStorage first (instant), then sync from DB (cross-device)
    useEffect(() => {
        // 1. Instant load from localStorage
        const savedThemeId = localStorage.getItem('nano_theme_id');
        if (savedThemeId) {
            const foundTheme = THEMES.find(t => t.id === savedThemeId);
            if (foundTheme) setCurrentTheme(foundTheme);
        }

        // 2. Sync from DB (overrides localStorage if different)
        fetch('/api/user/preferences').then(res => res.ok ? res.json() : null).then(data => {
            if (data?.themeId) {
                const dbTheme = THEMES.find(t => t.id === data.themeId);
                if (dbTheme && dbTheme.id !== savedThemeId) {
                    setCurrentTheme(dbTheme);
                    localStorage.setItem('nano_theme_id', dbTheme.id);
                }
            }
        }).catch(() => {}); // Silent fail — localStorage is the fallback
    }, []);

    const handleThemeChange = (theme: Theme) => {
        setCurrentTheme(theme);
        localStorage.setItem('nano_theme_id', theme.id);
        // Persist to DB for cross-device sync (fire and forget)
        fetch('/api/user/preferences', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ themeId: theme.id }),
        }).catch(() => {});
    };

    // ── Referral attribution on first load after signup ──
    // Referral credit gifts are retired with the credit system.
    const [referralGift, setReferralGift] = useState<{ show: boolean; credits: number }>({ show: false, credits: 0 });

    // If the server already attributed, mark done and skip the client fallback.
    useEffect(() => {
        if (initialReferralCredits > 0) {
            localStorage.setItem('flypic_ref_attributed', '1');
            try { localStorage.removeItem('flypic_ref_code'); } catch {}
            // Strip ?ref= from the URL
            try {
                const cleaned = new URL(window.location.href);
                if (cleaned.searchParams.has('ref')) {
                    cleaned.searchParams.delete('ref');
                    window.history.replaceState({}, '', cleaned.toString());
                }
            } catch {}
        }
    }, [initialReferralCredits]);

    useEffect(() => {
        // Skip if server-side attribution already handled it
        if (initialReferralCredits > 0) return;
        // Only run once per user — skip if already finalized
        if (localStorage.getItem('flypic_ref_attributed')) return;

        // Pull the code from the URL first (survives OAuth redirects), then
        // localStorage (set on /sign-up), then fall back to the cookie on the server.
        let codeFromClient = '';
        try {
            const urlCode = new URLSearchParams(window.location.search).get('ref');
            if (urlCode) {
                codeFromClient = urlCode;
                // Strip ?ref= from the URL so it doesn't stick around in history
                const cleaned = new URL(window.location.href);
                cleaned.searchParams.delete('ref');
                window.history.replaceState({}, '', cleaned.toString());
            } else {
                codeFromClient = localStorage.getItem('flypic_ref_code') || '';
            }
        } catch {}

        let cancelled = false;
        let attempts = 0;

        const attemptAttribution = async () => {
            attempts++;
            try {
                const res = await fetch('/api/referral/attribute', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: codeFromClient }),
                });
                const data = await res.json();
                if (cancelled) return;

                if (data.success) {
                    try { localStorage.removeItem('flypic_ref_code'); } catch {}
                }

                // Server says "done" (no cookie, invalid code, already attributed) — don't retry
                if (data.noCode || data.finalized || data.success) {
                    localStorage.setItem('flypic_ref_attributed', '1');
                    try { localStorage.removeItem('flypic_ref_code'); } catch {}
                    return;
                }

                // Transient: user record not yet synced. Retry a few times.
                if (attempts < 4) {
                    setTimeout(attemptAttribution, 1500 * attempts);
                } else {
                    localStorage.setItem('flypic_ref_attributed', '1');
                }
            } catch {
                if (cancelled) return;
                if (attempts < 4) {
                    setTimeout(attemptAttribution, 1500 * attempts);
                } else {
                    localStorage.setItem('flypic_ref_attributed', '1');
                }
            }
        };

        attemptAttribution();
        return () => { cancelled = true; };
    }, []);

    // Fetch active models
    const [imageModels, setImageModels] = useState<any[]>([]);
    const [videoModels, setVideoModels] = useState<any[]>([]);
    // Configured providers first in the sidebar model flyout.
    const { sortByReadiness } = useProviderReadiness();

    useEffect(() => {
        getActiveGenerationModels('image').then(setImageModels);
        getActiveGenerationModels('video').then(setVideoModels);
    }, []);

    // ── Terms of Service acceptance ────────────────────────────────
    const [tosAccepted, setTosAccepted] = useState(true); // default true to avoid flash

    // ── First-run auto-generation ────────────────────────────────
    const [isFirstRun, setIsFirstRun] = useState(false);
    const [showCelebration, setShowCelebration] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const done = localStorage.getItem('flypic_first_gen_done');
        if (done) return;
        // Check if user already has generation history (existing user, new device)
        fetch('/api/generations/history?limit=1').then(r => r.json()).then(d => {
            const hasHistory = (d.generations || d.images || []).length > 0;
            if (hasHistory) {
                localStorage.setItem('flypic_first_gen_done', '1');
            } else {
                setIsFirstRun(true);
            }
        }).catch(() => {});
    }, []);

    const firstRunPrompt = 'A magical aurora over snow-capped mountains at twilight, cinematic 4K, volumetric lighting, ultra-detailed landscape photography';

    const handleFirstGenComplete = () => {
        localStorage.setItem('flypic_first_gen_done', '1');
        setIsFirstRun(false);
        setShowCelebration(true);
        setTimeout(() => setShowCelebration(false), 5000);
    };

    // Helper for navigation
    const handleModelSelect = (mode: AppMode, modelId: string) => {
        setActiveTab(mode);
        // Update URL without full reload
        const url = new URL(window.location.href);
        url.searchParams.set('mode', mode);
        url.searchParams.set('model', modelId);
        window.history.pushState({}, '', url.toString());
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

    const [successModal, setSuccessModal] = useState<{ plan: string; credits: number; newBalance: number; pending?: boolean } | null>(null);
    const [redeemingCredits, setRedeemingCredits] = useState(false);

    // Detect ?success=true&plan=xxx after purchase redirect — activate the plan (feature unlocks) server-side
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('success') === 'true') {
            const plan = params.get('plan') || '';
            const paymentId = params.get('payment_id') || params.get('receipt_id') || '';
            window.history.replaceState({}, '', '/app');

            setRedeemingCredits(true);
            (async () => {
                try {
                    const result = await redeemPurchaseCredits(paymentId, plan);
                    if (result.success) {
                        // The plan tier changed → reload feature access so locks open right away.
                        void planFeatures.refresh();
                        setSuccessModal({ plan: (result as { plan?: string }).plan || plan, credits: 0, newBalance: 0 });
                    } else {
                        // Not confirmed yet — the payment webhook activates the plan; re-check shortly.
                        setSuccessModal({ plan, credits: 0, newBalance: 0, pending: true });
                        setTimeout(() => void planFeatures.refresh(), 8000);
                    }
                } catch {
                    setSuccessModal({ plan, credits: 0, newBalance: 0, pending: true });
                } finally {
                    setRedeemingCredits(false);
                }
            })();
        }
    }, []);

    // Handle tab change
    useEffect(() => {
        const mode = searchParams.get('mode');
        if (mode && Object.values(AppMode).includes(mode as AppMode)) {
            setActiveTab(mode as AppMode);
        }

        // Check for edit image param
        const editImage = searchParams.get('editImage');
        if (editImage) {
            setEditInitialImage(editImage);
            setActiveTab(AppMode.EDIT);
        }
    }, [searchParams]);

    // Handlers
    const handleImageGenerated = (image: GeneratedImage) => {
        setHistory(prev => [image, ...prev]);
        setSessionGenerations(prev => prev + 1);
    };

    const handleEditImage = (imageUrl: string) => {
        setEditInitialImage(imageUrl);
        setActiveTab(AppMode.EDIT);
    };

    // Auto-attribute referral on first load (reads 'ref' cookie)
    useEffect(() => {
        if (!isSignedIn) return;
        fetch('/api/referral/attribute', { method: 'POST' }).catch(() => {});
    }, [isSignedIn]);

    // Protect route
    useEffect(() => {
        if (isLoaded && !isSignedIn) {
            router.push('/');
        }
    }, [isLoaded, isSignedIn, router]);

    // Render nothing while checking auth
    if (!isLoaded || !isSignedIn) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-black text-white">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-purple-500"></div>
            </div>
        );
    }

    return (
        <WalkthroughProvider>
        <TosAcceptanceModal onAccepted={() => setTosAccepted(true)} />
        <FeatureUpgradeHost />
        <ProviderSetupHost />
        <WalkthroughAutoTrigger activeTab={activeTab} suppressWelcome={referralGift.show || isFirstRun || !tosAccepted} />

        {/* First-run celebration overlay */}
        {showCelebration && (
            <div className="fixed inset-0 z-[300] flex items-center justify-center pointer-events-none">
                <div className="pointer-events-auto text-center animate-fade-in">
                    <div className="relative inline-flex flex-col items-center gap-4 p-8 rounded-3xl bg-[rgba(10,8,20,0.95)] border border-violet-500/20 shadow-2xl shadow-violet-500/20 backdrop-blur-xl">
                        <div className="text-5xl animate-bounce">&#127881;</div>
                        <h2 className="text-2xl font-bold text-white">Welcome to FlyPic!</h2>
                        <p className="text-sm text-neutral-400 max-w-xs">Your first image is generating. This is just the beginning — explore workflows, video, and more.</p>
                        <button onClick={() => setShowCelebration(false)} className="mt-2 px-6 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity">
                            Let's Go
                        </button>
                    </div>
                </div>
            </div>
        )}
        <div
            className="flex h-screen bg-black text-white overflow-hidden font-sans selection:bg-purple-500/30"
            data-theme-mode={currentTheme.isLight ? 'light' : 'dark'}
        >
            {/* Payment Success Modal — Glassmorphism HUD */}
            {(successModal || redeemingCredits) && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center" onClick={() => !redeemingCredits && setSuccessModal(null)}>
                    {/* Backdrop */}
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-2xl" />

                    {/* Ambient light effects */}
                    <div className="absolute inset-0 overflow-hidden pointer-events-none">
                        <div className="absolute top-1/3 left-1/4 w-[600px] h-[600px] bg-emerald-500/8 rounded-full blur-[200px] animate-pulse-slow" />
                        <div className="absolute bottom-1/3 right-1/4 w-[500px] h-[500px] bg-violet-600/8 rounded-full blur-[180px] animate-pulse-slow" style={{ animationDelay: '1s' }} />
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-cyan-500/5 rounded-full blur-[150px]" />
                    </div>

                    {/* Modal Card */}
                    <div
                        className="relative mx-4 w-full max-w-[440px] rounded-[28px] overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
                            backdropFilter: 'blur(40px) saturate(1.8)',
                            WebkitBackdropFilter: 'blur(40px) saturate(1.8)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            boxShadow: '0 32px 64px -12px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.05) inset, 0 -1px 0 0 rgba(255,255,255,0.02) inset',
                        }}
                    >
                        {/* Top highlight edge */}
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />

                        {/* Inner glow */}
                        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 bg-emerald-400/10 rounded-full blur-[100px] pointer-events-none" />

                        {/* Grid overlay */}
                        <div className="absolute inset-0 opacity-[0.015] pointer-events-none" style={{
                            backgroundImage: 'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)',
                            backgroundSize: '32px 32px'
                        }} />

                        <div className="relative p-10">
                            {redeemingCredits && !successModal ? (
                                /* Loading state */
                                <div className="flex flex-col items-center py-8">
                                    <div className="relative w-16 h-16 mb-6">
                                        <div className="absolute inset-0 rounded-full border-2 border-white/5" />
                                        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-emerald-400 animate-spin" />
                                        <div className="absolute inset-2 rounded-full border-2 border-transparent border-t-violet-400 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }} />
                                    </div>
                                    <p className="text-white/60 text-sm font-medium tracking-wide uppercase">Verifying Payment</p>
                                </div>
                            ) : successModal && (
                                /* Success state */
                                <>
                                    {/* Status badge */}
                                    <div className="flex justify-center mb-7">
                                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-emerald-500/20" style={{ background: 'rgba(16, 185, 129, 0.08)' }}>
                                            <div className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                                            <span className="text-emerald-300 text-xs font-semibold tracking-widest uppercase">Payment Verified</span>
                                        </div>
                                    </div>

                                    {/* Icon */}
                                    <div className="flex justify-center mb-6">
                                        <div className="relative">
                                            <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/30 to-violet-500/30 rounded-2xl blur-xl" />
                                            <div className="relative w-[72px] h-[72px] rounded-2xl flex items-center justify-center" style={{
                                                background: 'linear-gradient(135deg, rgba(16,185,129,0.15) 0%, rgba(139,92,246,0.15) 100%)',
                                                border: '1px solid rgba(16,185,129,0.2)',
                                                boxShadow: '0 0 40px rgba(16,185,129,0.1), inset 0 1px 0 rgba(255,255,255,0.05)',
                                            }}>
                                                <Sparkles className="w-9 h-9 text-emerald-400 drop-shadow-[0_0_12px_rgba(52,211,153,0.4)]" />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Title */}
                                    <h2 className="text-center text-[22px] font-bold text-white mb-1.5 tracking-tight">
                                        Welcome to <span className="capitalize">{successModal.plan}</span>
                                    </h2>
                                    <p className="text-center text-white/40 text-sm mb-8">
                                        {successModal.pending
                                            ? 'Thanks! We\'re confirming your payment — your plan\'s features unlock automatically in a moment.'
                                            : 'Your plan is active — its features are unlocked. Generation stays unlimited with your own AI keys.'}
                                    </p>


                                    {/* Divider */}
                                    <div className="h-px bg-gradient-to-r from-transparent via-white/8 to-transparent mb-6" />

                                    {/* CTA */}
                                    <button
                                        onClick={() => setSuccessModal(null)}
                                        className="group relative w-full py-3.5 rounded-2xl font-semibold text-sm text-white overflow-hidden transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]"
                                        style={{
                                            background: 'linear-gradient(135deg, rgba(139,92,246,0.8) 0%, rgba(168,85,247,0.7) 50%, rgba(139,92,246,0.8) 100%)',
                                            border: '1px solid rgba(168,85,247,0.4)',
                                            boxShadow: '0 8px 32px -4px rgba(139,92,246,0.3), inset 0 1px 0 rgba(255,255,255,0.15)',
                                        }}
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700" />
                                        <span className="relative flex items-center justify-center gap-2">
                                            <Sparkles className="w-4 h-4" />
                                            Start Creating
                                        </span>
                                    </button>
                                </>
                            )}
                        </div>

                        {/* Bottom highlight edge */}
                        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/5 to-transparent" />
                    </div>
                </div>
            )}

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
                                <div className="w-16 h-16 flex items-center justify-center">
                                    <FlyPicLogo size={64} gradient={currentTheme.uiColors.buttonGradient} />
                                </div>
                            </div>
                            <button onClick={() => setIsMobileMenuOpen(false)} className={`p-2 -mr-2 ${currentTheme.isLight ? 'text-slate-400 hover:text-slate-900' : 'text-white/60 hover:text-white'}`}>
                                <X className="w-6 h-6" />
                            </button>
                        </div>
                        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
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
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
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
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<ImageIcon />}
                                label="Edit"
                                isActive={activeTab === AppMode.EDIT}
                                onClick={() => { setActiveTab(AppMode.EDIT); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Crop />}
                                label="Crop"
                                isActive={activeTab === AppMode.CROP}
                                onClick={() => { setActiveTab(AppMode.CROP); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Shuffle />}
                                label="Face Swap"
                                isActive={activeTab === AppMode.FACE_SWAP}
                                onClick={() => { setActiveTab(AppMode.FACE_SWAP); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<PenTool />}
                                label="Canvas"
                                isActive={activeTab === AppMode.CANVAS}
                                onClick={() => { setActiveTab(AppMode.CANVAS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Layers />}
                                label="Gallery"
                                isActive={activeTab === AppMode.HISTORY}
                                onClick={() => { setActiveTab(AppMode.HISTORY); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            {/* Storyboard nav item temporarily disabled
                            <StudioNavItem
                                icon={<LayoutGrid />}
                                label="Storyboard"
                                isActive={activeTab === AppMode.STORYBOARD}
                                onClick={() => { setActiveTab(AppMode.STORYBOARD); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            */}
                            <StudioNavItem
                                icon={<FolderOpen />}
                                label="Projects"
                                isActive={activeTab === AppMode.PROJECTS}
                                onClick={() => { setActiveTab(AppMode.PROJECTS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Layers />}
                                label="All Assets"
                                isActive={activeTab === AppMode.ASSETS}
                                onClick={() => { setActiveTab(AppMode.ASSETS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Users />}
                                label="Characters"
                                isActive={activeTab === AppMode.CHARACTERS}
                                onClick={() => { setActiveTab(AppMode.CHARACTERS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<MapPin />}
                                label="Locations"
                                isActive={activeTab === AppMode.LOCATIONS}
                                onClick={() => { setActiveTab(AppMode.LOCATIONS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Package />}
                                label="Props"
                                isActive={activeTab === AppMode.PROPS}
                                onClick={() => { setActiveTab(AppMode.PROPS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Video />}
                                label="Video"
                                isActive={activeTab === AppMode.VIDEO}
                                onClick={() => { setActiveTab(AppMode.VIDEO); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Film />}
                                label="Motion"
                                isActive={activeTab === AppMode.MOTION_TRANSFER}
                                onClick={() => { setActiveTab(AppMode.MOTION_TRANSFER); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />

                            <div className={`mt-6 text-xs font-semibold px-3 py-2 uppercase tracking-wider ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                AI Assistant
                            </div>
                            <StudioNavItem
                                icon={<Bot />}
                                label="Design Agent"
                                isActive={activeTab === AppMode.DESIGN_AGENT}
                                onClick={() => { setActiveTab(AppMode.DESIGN_AGENT); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />

                            <div className={`mt-6 text-xs font-semibold px-3 py-2 uppercase tracking-wider ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                Automation
                            </div>
                            <StudioNavItem
                                icon={<GitBranch />}
                                label="Workflows"
                            locked={!planFeatures.loading && !planFeatures.can('workflows')}
                                isActive={activeTab === AppMode.WORKFLOWS}
                                onClick={() => { setActiveTab(AppMode.WORKFLOWS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Workflow />}
                                label="Builder"
                            locked={!planFeatures.loading && !planFeatures.can('visualWorkflows')}
                                isActive={activeTab === AppMode.BUILDER}
                                onClick={() => { setActiveTab(AppMode.BUILDER); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Calendar />}
                                label="Scheduled"
                            locked={!planFeatures.loading && !planFeatures.can('scheduledWorkflows')}
                                isActive={activeTab === AppMode.SCHEDULED}
                                onClick={() => { setActiveTab(AppMode.SCHEDULED); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />

                            <div className={`mt-6 text-xs font-semibold px-3 py-2 uppercase tracking-wider ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                Discover
                            </div>
                            <StudioNavItem
                                icon={<Users />}
                                label="Community"
                                isActive={activeTab === AppMode.COMMUNITY}
                                onClick={() => { setActiveTab(AppMode.COMMUNITY); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<BookOpen />}
                                label="Courses"
                                isActive={activeTab === AppMode.COURSES}
                                onClick={() => { setActiveTab(AppMode.COURSES); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />

                            <div className={`mt-6 text-xs font-semibold px-3 py-2 uppercase tracking-wider ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                Account
                            </div>
                            <StudioNavItem
                                icon={<Gift />}
                                label="Referrals"
                                isActive={activeTab === AppMode.REFERRALS}
                                onClick={() => { setActiveTab(AppMode.REFERRALS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<CreditCard />}
                                label="Billing"
                                isActive={activeTab === AppMode.BILLING}
                                onClick={() => { setActiveTab(AppMode.BILLING); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Settings />}
                                label="Settings"
                                isActive={activeTab === AppMode.SETTINGS}
                                onClick={() => { setActiveTab(AppMode.SETTINGS); setIsMobileMenuOpen(false); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<KeyRound />}
                                label="Connect AI"
                                isActive={false}
                                onClick={() => { setIsMobileMenuOpen(false); router.push('/app/settings/keys'); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                            <StudioNavItem
                                icon={<Plug />}
                                label="AI / MCP"
                            locked={!planFeatures.loading && !planFeatures.can('mcp')}
                                isActive={false}
                                onClick={() => { setIsMobileMenuOpen(false); router.push('/mcp'); }}
                                themeGradient={currentTheme.uiColors.buttonGradient}
                                themeTextColor={currentTheme.uiColors.textPrimary}
                                themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight}
                            />
                        </nav>

                        <div className={`p-4 border-t ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} space-y-2`}>
                            <button
                                onClick={() => { openProviderSetup(); setIsMobileMenuOpen(false); }}
                                data-testid="drawer-connect-ai"
                                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg ${currentTheme.isLight ? 'bg-slate-100' : 'bg-white/5'}`}
                            >
                                <span className={`text-sm ${currentTheme.isLight ? 'text-slate-600' : 'text-neutral-400'}`}>AI keys</span>
                                <span className={`flex items-center gap-1 text-sm font-semibold ${planFeatures.byokEnabled ? 'text-emerald-400' : 'text-violet-400'}`}>
                                    <KeyRound className="w-4 h-4" />
                                    {planFeatures.byokEnabled ? 'Unlimited' : 'Add keys'}
                                </span>
                            </button>

                            <button
                                onClick={() => { setShowSupport(true); setIsMobileMenuOpen(false); }}
                                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg ${currentTheme.isLight ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900' : 'text-neutral-400 hover:bg-white/5 hover:text-white'} transition-all duration-200 group`}
                            >
                                <HelpCircle className={`w-5 h-5 ${currentTheme.isLight ? 'group-hover:text-slate-900' : 'group-hover:text-white'} transition-colors`} />
                                <span className="font-medium">Help & Support</span>
                            </button>
                            <a
                                href="https://t.me/+k5-ekO56RNtiZDEx"
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg ${currentTheme.isLight ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900' : 'text-neutral-400 hover:bg-white/5 hover:text-white'} transition-all duration-200 group`}
                            >
                                <Bug className={`w-5 h-5 ${currentTheme.isLight ? 'group-hover:text-slate-900' : 'group-hover:text-white'} transition-colors`} />
                                <span className="font-medium">Report Bug</span>
                            </a>

                            {isAdmin && (
                                <Link
                                    href="/admin"
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg ${currentTheme.isLight ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900' : 'text-neutral-400 hover:bg-white/5 hover:text-white'} transition-all duration-200 group`}
                                >
                                    <Settings className={`w-5 h-5 ${currentTheme.isLight ? 'group-hover:text-slate-900' : 'group-hover:text-white'} transition-colors`} />
                                    <span className="font-medium">Admin</span>
                                </Link>
                            )}

                            <button
                                onClick={() => { setShowThemeSelector(true); setIsMobileMenuOpen(false); }}
                                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg ${currentTheme.isLight ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900' : 'text-neutral-400 hover:bg-white/5 hover:text-white'} transition-all duration-200 group`}
                            >
                                <Palette className={`w-5 h-5 ${currentTheme.isLight ? 'group-hover:text-slate-900' : 'group-hover:text-white'} transition-colors`} />
                                <span className="font-medium">Themes</span>
                            </button>

                            <div className={`flex items-center gap-3 px-3 py-2 ${currentTheme.isLight ? 'text-slate-600' : 'text-neutral-400'}`}>
                                <UserButton />
                                <span>Profile</span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <aside data-tour="sidebar-nav" className={`hidden lg:flex ${sidebarCollapsed ? 'w-[72px]' : 'w-64'} z-20 flex-col transition-all duration-300 relative ${
                currentTheme.isLight
                    ? 'border-r border-slate-200 bg-white'
                    : 'bg-[rgba(6,6,10,0.85)] backdrop-blur-2xl border-r border-white/[0.04]'
            }`}>
                {/* Right edge reflection — dark theme */}
                {!currentTheme.isLight && (
                    <div className="absolute right-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/10 to-transparent pointer-events-none z-10" />
                )}

                {/* Collapse toggle */}
                <button
                    onClick={toggleSidebar}
                    className={`absolute -right-3 top-20 z-30 w-6 h-6 rounded-full border flex items-center justify-center transition-all duration-300 ${
                        currentTheme.isLight
                            ? 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'
                            : 'bg-[rgba(10,10,14,0.9)] border-white/[0.08] text-neutral-600 hover:text-white hover:border-white/[0.15] hover:shadow-[0_0_10px_-3px_rgba(139,92,246,0.3)]'
                    }`}
                >
                    {sidebarCollapsed ? <PanelLeft className="w-3 h-3" /> : <PanelLeftClose className="w-3 h-3" />}
                </button>
                <div className={`${sidebarCollapsed ? 'px-4 py-3' : 'pl-[22px] py-3'} flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-start'} mb-1`}>
                    <FlyPicLogo
                        size={sidebarCollapsed ? 40 : 63}
                        gradient={currentTheme.uiColors.buttonGradient}
                        className="drop-shadow-[0_0_8px_rgba(139,92,246,0.25)] transition-all duration-300 flex-shrink-0"
                    />
                </div>


                <nav className="flex-1 px-3 space-y-1 overflow-y-auto custom-scrollbar">
                    <div className={`text-[10px] font-semibold px-3 py-2 uppercase tracking-[0.2em] hidden lg:block ${sidebarCollapsed ? '!hidden' : ''} ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-600'}`}>
                        Navigation
                    </div>
                    <StudioNavItem
                        icon={<LayoutDashboard />}
                        label="Dashboard"
                        isActive={activeTab === AppMode.DASHBOARD}
                        onClick={() => setActiveTab(AppMode.DASHBOARD)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />

                    <div className={`mt-5 text-[10px] font-semibold px-3 py-2 uppercase tracking-[0.2em] hidden lg:block ${sidebarCollapsed ? '!hidden' : ''} ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-600'}`}>
                        Creation
                    </div>
                    {/* Generate Dropdown - Combines Image, Edit, Video, Motion */}
                    {(() => {
                        const genActive = [AppMode.GENERATE, AppMode.EDIT, AppMode.CROP, AppMode.VIDEO, AppMode.MOTION_TRANSFER, AppMode.FACE_SWAP, AppMode.UPSCALE, AppMode.BG_REMOVE, AppMode.SKIN_ENHANCE].includes(activeTab);
                        return (
                    <div
                        className={`relative group/generate ${sidebarCollapsed ? 'px-1' : 'px-2'} py-[2px]`}
                        style={{ zIndex: 100 }}
                        onMouseEnter={(e) => setGenFlyoutTop(e.currentTarget.getBoundingClientRect().top)}
                    >
                        <button
                            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl transition-all duration-300 relative overflow-hidden ${
                                genActive
                                    ? currentTheme.isLight ? 'bg-red-50 text-slate-900' : 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] shadow-[0_0_20px_-6px_rgba(139,92,246,0.25)] text-white'
                                    : currentTheme.isLight ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900' : 'text-neutral-500 bg-transparent border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06] hover:text-neutral-200'
                            }`}
                        >
                            {genActive && !currentTheme.isLight && (
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/30 to-transparent" />
                            )}
                            {genActive && !sidebarCollapsed && (
                                <div className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-gradient-to-b ${currentTheme.uiColors.buttonGradient} shadow-[0_0_8px_1px_rgba(139,92,246,0.4)]`} />
                            )}
                            {genActive && !currentTheme.isLight && (
                                <div className="absolute inset-0 bg-gradient-to-r from-purple-500/[0.06] via-violet-500/[0.03] to-transparent pointer-events-none" />
                            )}
                            {genActive ? (
                                <div className={`relative p-1.5 rounded-lg ${sidebarCollapsed ? '' : 'flex-shrink-0'} bg-gradient-to-br ${currentTheme.uiColors.buttonGradient} shadow-[0_0_12px_-2px_rgba(139,92,246,0.5)]`}>
                                    <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                    <Wand2 className="w-5 h-5 text-white relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]" />
                                </div>
                            ) : (
                                <div className={`relative p-1.5 rounded-lg ${sidebarCollapsed ? '' : 'flex-shrink-0'} ${currentTheme.isLight ? 'bg-slate-100' : 'bg-white/[0.03] group-hover/generate:bg-white/[0.06] border border-white/[0.04] group-hover/generate:border-white/[0.08]'} transition-all duration-300`}>
                                    <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/[0.05] to-transparent pointer-events-none opacity-0 group-hover/generate:opacity-100 transition-opacity duration-300" />
                                    <Wand2 className={`w-5 h-5 relative z-10 ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500 group-hover/generate:text-neutral-300'} transition-colors duration-300`} />
                                </div>
                            )}
                            {!sidebarCollapsed && <span className="font-medium text-sm flex-1 text-left relative z-10">Generate</span>}
                            {!sidebarCollapsed && <ChevronRight className="w-4 h-4 opacity-40 group-hover/generate:rotate-90 transition-transform relative z-10" />}
                        </button>

                        {/* Submenu — glassmorphic flyout */}
                        <div className={`fixed py-2.5 px-1.5 min-w-[180px] rounded-2xl opacity-0 invisible group-hover/generate:opacity-100 group-hover/generate:visible focus-within:opacity-100 focus-within:visible transition-all duration-200 origin-left scale-95 group-hover/generate:scale-100 focus-within:scale-100 ${
                            currentTheme.isLight
                                ? 'bg-white border border-slate-200 shadow-xl'
                                : 'bg-gradient-to-b from-[rgba(14,14,20,0.97)] to-[rgba(8,8,12,0.97)] backdrop-blur-2xl border border-white/[0.08] shadow-[0_8px_40px_-8px_rgba(0,0,0,0.7),0_0_30px_-10px_rgba(139,92,246,0.15)]'
                        }`} style={{ zIndex: 9999, top: genFlyoutTop, left: sidebarCollapsed ? 76 : 268 }}>
                            {/* Edge reflections — dark only */}
                            {!currentTheme.isLight && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent rounded-t-2xl" />}
                            {!currentTheme.isLight && <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/15 to-transparent" />}
                            {!currentTheme.isLight && <div className="absolute right-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-white/[0.04] to-transparent" />}
                            {[
                                { mode: AppMode.GENERATE, icon: <ImageIcon className="w-4 h-4" />, label: 'Image' },
                                { mode: AppMode.EDIT, icon: <Wand2 className="w-4 h-4" />, label: 'Edit' },
                                { mode: AppMode.CROP, icon: <Crop className="w-4 h-4" />, label: 'Crop' },
                                { mode: AppMode.VIDEO, icon: <Video className="w-4 h-4" />, label: 'Video' },
                                { mode: AppMode.MOTION_TRANSFER, icon: <Film className="w-4 h-4" />, label: 'Motion' },
                                { mode: AppMode.FACE_SWAP, icon: <Shuffle className="w-4 h-4" />, label: 'Face Swap' },
                                { mode: AppMode.UPSCALE, icon: <ZoomIn className="w-4 h-4" />, label: 'Upscale' },
                                { mode: AppMode.BG_REMOVE, icon: <Eraser className="w-4 h-4" />, label: 'Bg Remove' },
                                { mode: AppMode.SKIN_ENHANCE, icon: <Sparkles className="w-4 h-4" />, label: 'Skin Enhance' },
                            ].map(item => {
                                const isItemActive = activeTab === item.mode;
                                return (
                                <button
                                    key={item.mode}
                                    onClick={() => setActiveTab(item.mode)}
                                    className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all duration-300 group/item overflow-hidden ${
                                        isItemActive
                                            ? currentTheme.isLight
                                                ? `bg-gradient-to-r ${currentTheme.uiColors.buttonGradient} text-white`
                                                : 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.3)]'
                                            : currentTheme.isLight
                                                ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                                                : 'text-neutral-500 hover:text-white border border-transparent hover:bg-gradient-to-b hover:from-white/[0.05] hover:to-white/[0.02] hover:border-white/[0.06]'
                                    }`}
                                >
                                    {/* Active top reflection */}
                                    {isItemActive && !currentTheme.isLight && (
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/30 to-transparent" />
                                    )}
                                    {/* Hover top reflection */}
                                    {!isItemActive && !currentTheme.isLight && (
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/0 group-hover/item:via-white/10 to-transparent transition-all duration-500" />
                                    )}
                                    {/* Icon with glass chip */}
                                    <div className={`relative p-1 rounded-lg flex-shrink-0 transition-all duration-300 ${
                                        isItemActive
                                            ? `bg-gradient-to-br ${currentTheme.uiColors.buttonGradient} shadow-[0_0_10px_-2px_rgba(139,92,246,0.4)]`
                                            : currentTheme.isLight ? '' : 'bg-white/[0.03] group-hover/item:bg-white/[0.06]'
                                    }`}>
                                        {isItemActive && <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />}
                                        <span className={`block relative z-10 ${isItemActive ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]' : ''}`}>{item.icon}</span>
                                    </div>
                                    <span className="text-sm font-medium">{item.label}</span>
                                </button>
                                );
                            })}
                        </div>
                    </div>
                        );
                    })()}
                    <StudioNavItem
                        icon={<Layers />}
                        label="Gallery"
                        isActive={activeTab === AppMode.HISTORY}
                        onClick={() => setActiveTab(AppMode.HISTORY)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    {/* Storyboard nav item temporarily disabled
                    <StudioNavItem
                        icon={<LayoutGrid />}
                        label="Storyboard"
                        isActive={activeTab === AppMode.STORYBOARD}
                        onClick={() => setActiveTab(AppMode.STORYBOARD)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    */}
                    <StudioNavItem
                        icon={<FolderOpen />}
                        label="Projects"
                        isActive={activeTab === AppMode.PROJECTS}
                        onClick={() => setActiveTab(AppMode.PROJECTS)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    
                    {/* Assets Dropdown - Characters, Locations, Props */}
                    {(() => {
                        const assetsActive = [AppMode.CHARACTERS, AppMode.ASSETS, AppMode.LOCATIONS, AppMode.PROPS, AppMode.PROMPT_LIBRARY].includes(activeTab);
                        return (
                    <div
                        className={`relative group/assets ${sidebarCollapsed ? 'px-1' : 'px-2'} py-[2px]`}
                        style={{ zIndex: 99 }}
                        onMouseEnter={(e) => setAssetsFlyoutTop(e.currentTarget.getBoundingClientRect().top)}
                    >
                        <button
                            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl transition-all duration-300 relative overflow-hidden ${
                                assetsActive
                                    ? currentTheme.isLight ? 'bg-red-50 text-slate-900' : 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] shadow-[0_0_20px_-6px_rgba(139,92,246,0.25)] text-white'
                                    : currentTheme.isLight ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900' : 'text-neutral-500 bg-transparent border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06] hover:text-neutral-200'
                            }`}
                        >
                            {assetsActive && !currentTheme.isLight && (
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/30 to-transparent" />
                            )}
                            {assetsActive && !sidebarCollapsed && (
                                <div className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-gradient-to-b ${currentTheme.uiColors.buttonGradient} shadow-[0_0_8px_1px_rgba(139,92,246,0.4)]`} />
                            )}
                            {assetsActive && !currentTheme.isLight && (
                                <div className="absolute inset-0 bg-gradient-to-r from-purple-500/[0.06] via-violet-500/[0.03] to-transparent pointer-events-none" />
                            )}
                            {assetsActive ? (
                                <div className={`relative p-1.5 rounded-lg ${sidebarCollapsed ? '' : 'flex-shrink-0'} bg-gradient-to-br ${currentTheme.uiColors.buttonGradient} shadow-[0_0_12px_-2px_rgba(139,92,246,0.5)]`}>
                                    <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                    <Layers className="w-5 h-5 text-white relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]" />
                                </div>
                            ) : (
                                <div className={`relative p-1.5 rounded-lg ${sidebarCollapsed ? '' : 'flex-shrink-0'} ${currentTheme.isLight ? 'bg-slate-100' : 'bg-white/[0.03] group-hover/assets:bg-white/[0.06] border border-white/[0.04] group-hover/assets:border-white/[0.08]'} transition-all duration-300`}>
                                    <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/[0.05] to-transparent pointer-events-none opacity-0 group-hover/assets:opacity-100 transition-opacity duration-300" />
                                    <Layers className={`w-5 h-5 relative z-10 ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500 group-hover/assets:text-neutral-300'} transition-colors duration-300`} />
                                </div>
                            )}
                            {!sidebarCollapsed && <span className="font-medium text-sm flex-1 text-left relative z-10">Assets</span>}
                            {!sidebarCollapsed && <ChevronRight className="w-4 h-4 opacity-40 group-hover/assets:rotate-90 transition-transform relative z-10" />}
                        </button>

                        {/* Assets Submenu — glassmorphic flyout */}
                        <div className={`fixed py-2.5 px-1.5 min-w-[180px] rounded-2xl opacity-0 invisible group-hover/assets:opacity-100 group-hover/assets:visible focus-within:opacity-100 focus-within:visible transition-all duration-200 origin-left scale-95 group-hover/assets:scale-100 focus-within:scale-100 ${
                            currentTheme.isLight
                                ? 'bg-white border border-slate-200 shadow-xl'
                                : 'bg-gradient-to-b from-[rgba(14,14,20,0.97)] to-[rgba(8,8,12,0.97)] backdrop-blur-2xl border border-white/[0.08] shadow-[0_8px_40px_-8px_rgba(0,0,0,0.7),0_0_30px_-10px_rgba(139,92,246,0.15)]'
                        }`} style={{ zIndex: 9999, top: assetsFlyoutTop, left: sidebarCollapsed ? 76 : 268 }}>
                            {/* Edge reflections — dark only */}
                            {!currentTheme.isLight && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent rounded-t-2xl" />}
                            {!currentTheme.isLight && <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/15 to-transparent" />}
                            {!currentTheme.isLight && <div className="absolute right-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-white/[0.04] to-transparent" />}
                            {[
                                { mode: AppMode.ASSETS, icon: <Layers className="w-4 h-4" />, label: 'All Assets' },
                                { mode: AppMode.CHARACTERS, icon: <Users className="w-4 h-4" />, label: 'Characters' },
                                { mode: AppMode.LOCATIONS, icon: <MapPin className="w-4 h-4" />, label: 'Locations' },
                                { mode: AppMode.PROPS, icon: <Package className="w-4 h-4" />, label: 'Props' },
                                { mode: AppMode.PROMPT_LIBRARY, icon: <BookOpen className="w-4 h-4" />, label: 'Prompt Library' },
                            ].map(item => {
                                const isItemActive = activeTab === item.mode;
                                return (
                                <button
                                    key={item.mode}
                                    onClick={() => setActiveTab(item.mode)}
                                    className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all duration-300 group/item overflow-hidden ${
                                        isItemActive
                                            ? currentTheme.isLight
                                                ? `bg-gradient-to-r ${currentTheme.uiColors.buttonGradient} text-white`
                                                : 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.3)]'
                                            : currentTheme.isLight
                                                ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                                                : 'text-neutral-500 hover:text-white border border-transparent hover:bg-gradient-to-b hover:from-white/[0.05] hover:to-white/[0.02] hover:border-white/[0.06]'
                                    }`}
                                >
                                    {isItemActive && !currentTheme.isLight && (
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/30 to-transparent" />
                                    )}
                                    {!isItemActive && !currentTheme.isLight && (
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/0 group-hover/item:via-white/10 to-transparent transition-all duration-500" />
                                    )}
                                    <div className={`relative p-1 rounded-lg flex-shrink-0 transition-all duration-300 ${
                                        isItemActive
                                            ? `bg-gradient-to-br ${currentTheme.uiColors.buttonGradient} shadow-[0_0_10px_-2px_rgba(139,92,246,0.4)]`
                                            : currentTheme.isLight ? '' : 'bg-white/[0.03] group-hover/item:bg-white/[0.06]'
                                    }`}>
                                        {isItemActive && <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />}
                                        <span className={`block relative z-10 ${isItemActive ? 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]' : ''}`}>{item.icon}</span>
                                    </div>
                                    <span className="text-sm font-medium">{item.label}</span>
                                </button>
                                );
                            })}
                        </div>
                    </div>
                        );
                    })()}

                    <div className={`mt-5 text-[10px] font-semibold px-3 py-2 uppercase tracking-[0.2em] hidden lg:block ${sidebarCollapsed ? '!hidden' : ''} ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-600'}`}>
                        AI Assistant
                    </div>
                    <StudioNavItem
                        icon={<Bot />}
                        label="Design Agent"
                        isActive={activeTab === AppMode.DESIGN_AGENT}
                        onClick={() => setActiveTab(AppMode.DESIGN_AGENT)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />

                    <div className={`mt-5 text-[10px] font-semibold px-3 py-2 uppercase tracking-[0.2em] hidden lg:block ${sidebarCollapsed ? '!hidden' : ''} ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-600'}`}>
                        Tools
                    </div>
                    <StudioNavItem
                        icon={<PenTool />}
                        label="Canvas"
                        isActive={activeTab === AppMode.CANVAS}
                        onClick={() => setActiveTab(AppMode.CANVAS)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />

                    <div className={`mt-5 text-[10px] font-semibold px-3 py-2 uppercase tracking-[0.2em] hidden lg:block ${sidebarCollapsed ? '!hidden' : ''} ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-600'}`}>
                        Automation
                    </div>

                    <StudioNavItem
                        icon={<GitBranch />}
                        label="Workflows"
                            locked={!planFeatures.loading && !planFeatures.can('workflows')}
                        isActive={activeTab === AppMode.WORKFLOWS}
                        onClick={() => setActiveTab(AppMode.WORKFLOWS)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<Workflow />}
                        label="Builder"
                            locked={!planFeatures.loading && !planFeatures.can('visualWorkflows')}
                        isActive={activeTab === AppMode.BUILDER}
                        onClick={() => setActiveTab(AppMode.BUILDER)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<Calendar />}
                        label="Scheduled"
                            locked={!planFeatures.loading && !planFeatures.can('scheduledWorkflows')}
                        isActive={activeTab === AppMode.SCHEDULED}
                        onClick={() => setActiveTab(AppMode.SCHEDULED)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />

                    <div className={`mt-5 text-[10px] font-semibold px-3 py-2 uppercase tracking-[0.2em] hidden lg:block ${sidebarCollapsed ? '!hidden' : ''} ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-600'}`}>
                        Discover
                    </div>
                    <StudioNavItem
                        icon={<Users />}
                        label="Community"
                        isActive={activeTab === AppMode.COMMUNITY}
                        onClick={() => setActiveTab(AppMode.COMMUNITY)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<BookOpen />}
                        label="Courses"
                        isActive={activeTab === AppMode.COURSES}
                        onClick={() => setActiveTab(AppMode.COURSES)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />

                    <div className={`mt-5 text-[10px] font-semibold px-3 py-2 uppercase tracking-[0.2em] hidden lg:block ${sidebarCollapsed ? '!hidden' : ''} ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-600'}`}>
                        Account
                    </div>
                    <StudioNavItem
                        icon={<Gift />}
                        label="Referrals"
                        isActive={activeTab === AppMode.REFERRALS}
                        onClick={() => setActiveTab(AppMode.REFERRALS)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<CreditCard />}
                        label="Billing"
                        isActive={activeTab === AppMode.BILLING}
                        onClick={() => setActiveTab(AppMode.BILLING)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<Activity />}
                        label="Usage"
                        isActive={activeTab === AppMode.USAGE}
                        onClick={() => setActiveTab(AppMode.USAGE)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<Settings />}
                        label="Settings"
                        isActive={activeTab === AppMode.SETTINGS}
                        onClick={() => setActiveTab(AppMode.SETTINGS)}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<KeyRound />}
                        label="Connect AI"
                        isActive={false}
                        onClick={() => router.push('/app/settings/keys')}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                    <StudioNavItem
                        icon={<Plug />}
                        label="AI / MCP"
                            locked={!planFeatures.loading && !planFeatures.can('mcp')}
                        isActive={false}
                        onClick={() => router.push('/mcp')}
                        themeGradient={currentTheme.uiColors.buttonGradient}
                        themeTextColor={currentTheme.uiColors.textPrimary}
                        themeIconColor={currentTheme.uiColors.textSecondary} isLightTheme={currentTheme.isLight} collapsed={sidebarCollapsed}
                    />
                </nav>



                <div className={`relative ${sidebarCollapsed ? 'p-2' : 'p-4'} space-y-1 ${
                    currentTheme.isLight ? 'border-t border-slate-200' : ''
                }`}>
                    {/* Top separator — dark theme only */}
                    {!currentTheme.isLight && (
                        <div className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                    )}

                    {/* Help & Support — opens the in-app support widget (knowledge base + tickets) */}
                    <button
                        onClick={() => setShowSupport((v) => !v)}
                        aria-pressed={showSupport}
                        className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl transition-all duration-300 group ${
                            showSupport
                                ? (currentTheme.isLight ? 'bg-purple-100 text-purple-900' : 'bg-violet-500/[0.12] text-white border border-violet-500/25')
                                : (currentTheme.isLight
                                    ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                    : 'text-neutral-600 hover:text-neutral-300 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]')
                        }`}
                    >
                        <div className={`relative p-1.5 rounded-lg flex-shrink-0 ${currentTheme.isLight ? 'bg-slate-100' : 'bg-white/[0.03] group-hover:bg-white/[0.06] border border-white/[0.04] group-hover:border-white/[0.08]'} transition-all duration-300`}>
                            <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/[0.05] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                            <HelpCircle className="w-4 h-4 relative z-10 transition-colors" />
                        </div>
                        {!sidebarCollapsed && <span className="font-medium text-sm">Help & Support</span>}
                    </button>
                    <a
                        href="https://t.me/+k5-ekO56RNtiZDEx"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl transition-all duration-300 group ${
                            currentTheme.isLight
                                ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                : 'text-neutral-600 hover:text-neutral-300 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'
                        }`}
                    >
                        <div className={`relative p-1.5 rounded-lg flex-shrink-0 ${currentTheme.isLight ? 'bg-slate-100' : 'bg-white/[0.03] group-hover:bg-white/[0.06] border border-white/[0.04] group-hover:border-white/[0.08]'} transition-all duration-300`}>
                            <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/[0.05] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                            <Bug className="w-4 h-4 relative z-10 transition-colors" />
                        </div>
                        {!sidebarCollapsed && <span className="font-medium text-sm">Report Bug</span>}
                    </a>

                    {isAdmin && (
                        <Link
                            href="/admin"
                            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl transition-all duration-300 group ${
                                currentTheme.isLight
                                    ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                    : 'text-neutral-600 hover:text-neutral-300 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'
                            }`}
                        >
                            <div className={`relative p-1.5 rounded-lg flex-shrink-0 ${currentTheme.isLight ? 'bg-slate-100' : 'bg-white/[0.03] group-hover:bg-white/[0.06] border border-white/[0.04] group-hover:border-white/[0.08]'} transition-all duration-300`}>
                                <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/[0.05] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                                <Settings className="w-4 h-4 relative z-10 transition-colors" />
                            </div>
                            {!sidebarCollapsed && <span className="font-medium text-sm">Admin</span>}
                        </Link>
                    )}

                    <button
                        onClick={() => setShowThemeSelector(true)}
                        className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl transition-all duration-300 group ${
                            currentTheme.isLight
                                ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                : 'text-neutral-600 hover:text-neutral-300 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'
                        }`}
                    >
                        <div className={`relative p-1.5 rounded-lg flex-shrink-0 ${currentTheme.isLight ? 'bg-slate-100' : 'bg-white/[0.03] group-hover:bg-white/[0.06] border border-white/[0.04] group-hover:border-white/[0.08]'} transition-all duration-300`}>
                            <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/[0.05] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                            <Palette className="w-4 h-4 relative z-10 transition-colors" />
                        </div>
                        {!sidebarCollapsed && <span className="font-medium text-sm">Themes</span>}
                    </button>

                    <div data-tour="user-menu" className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'} rounded-xl transition-all duration-300 group cursor-pointer ${
                        currentTheme.isLight
                            ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            : 'text-neutral-600 hover:text-neutral-300 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'
                    }`}>
                        <div className={`w-7 h-7 rounded-full overflow-hidden ring-2 flex-shrink-0 transition-all duration-300 ${
                            currentTheme.isLight ? 'ring-slate-200 group-hover:ring-slate-300' : 'ring-white/[0.08] group-hover:ring-white/20 group-hover:shadow-[0_0_10px_-3px_rgba(139,92,246,0.3)]'
                        }`}>
                            <UserButton afterSignOutUrl="/" />
                        </div>
                        {!sidebarCollapsed && <span className="font-medium text-sm">Profile</span>}
                    </div>
                </div>
            </aside>

            {/* Theme Selector Modal */}
            {
                showThemeSelector && (
                    <div className={`fixed inset-0 ${currentTheme.isLight ? 'bg-black/40' : 'bg-black/80'} backdrop-blur-xl z-[60] flex items-center justify-center p-4 animate-fade-in-up`}>
                        <div className={`${currentTheme.isLight ? 'bg-white border-slate-200' : 'bg-[#0a0a0a] border-white/10'} border rounded-3xl max-w-lg w-full shadow-2xl relative`}>
                            <div className={`p-8 border-b ${currentTheme.isLight ? 'border-slate-100' : 'border-white/5'} flex items-center justify-between`}>
                                <h3 className={`text-xl font-light tracking-wide ${currentTheme.isLight ? 'text-slate-900' : 'text-white'} uppercase flex items-center gap-2`}>
                                    <Palette className="w-5 h-5" />
                                    Select Theme
                                </h3>
                                <button onClick={() => setShowThemeSelector(false)} className={`p-2 ${currentTheme.isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'} rounded-full transition-colors`}><X className={`w-5 h-5 ${currentTheme.isLight ? 'text-slate-400' : 'text-neutral-400'}`} strokeWidth={1.5} /></button>
                            </div>
                            <div className="p-8 overflow-y-auto max-h-[70vh] custom-scrollbar">
                                <h3 className={`text-xs font-bold ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'} uppercase tracking-widest mb-4`}>Dynamic / Animated</h3>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-8">
                                    {THEMES.filter(t => t.type === 'dynamic').map((theme) => (
                                        <button
                                            key={theme.id}
                                            onClick={() => handleThemeChange(theme)}
                                            className={`group relative aspect-video rounded-xl border transition-all duration-300 overflow-hidden ${currentTheme.id === theme.id ? 'border-purple-500 shadow-lg shadow-purple-500/20 ring-1 ring-purple-500' : 'border-white/10 hover:border-white/30 hover:scale-105'}`}
                                        >
                                            <div
                                                className="absolute inset-0 opacity-80 group-hover:opacity-100 transition-opacity"
                                                style={{
                                                    background: `linear-gradient(135deg, rgb(${theme.colors[0] * 255},${theme.colors[1] * 255},${theme.colors[2] * 255}) 0%, #000 100%)`
                                                }}
                                            />
                                            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/90 to-transparent flex items-center justify-between">
                                                <span className="text-xs font-bold text-white tracking-wide uppercase shadow-black drop-shadow-md">{theme.name}</span>
                                                {currentTheme.id === theme.id && <Check className="w-3 h-3 text-purple-400" />}
                                            </div>
                                        </button>
                                    ))}
                                </div>

                                <h3 className={`text-xs font-bold ${currentTheme.isLight ? 'text-slate-500' : 'text-neutral-500'} uppercase tracking-widest mb-4`}>Static / Minimal</h3>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                    {THEMES.filter(t => t.type === 'static').map((theme) => (
                                        <button
                                            key={theme.id}
                                            onClick={() => handleThemeChange(theme)}
                                            className={`group relative aspect-video rounded-xl border transition-all duration-300 overflow-hidden ${currentTheme.id === theme.id ? 'border-white shadow-lg shadow-white/10 ring-1 ring-white' : 'border-white/10 hover:border-white/30 hover:scale-105'}`}
                                        >
                                            <div
                                                className={`absolute inset-0 group-hover:opacity-100 transition-opacity ${theme.className}`}
                                            />
                                            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/50 to-transparent flex items-center justify-between">
                                                <span className={`text-xs font-bold tracking-wide uppercase shadow-black drop-shadow-md ${theme.id === 'polar' ? 'text-black' : 'text-white'}`}>{theme.name}</span>
                                                {currentTheme.id === theme.id && <Check className="w-3 h-3 text-white" />}
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="p-6 border-t border-white/5 flex justify-end">
                                <button onClick={() => setShowThemeSelector(false)} className="bg-white text-black hover:bg-neutral-200 rounded-xl px-6 py-2.5 font-medium text-sm transition-colors">Done</button>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Main Content */}
            <main className="flex-1 min-w-0 relative z-10 flex flex-col h-[100dvh] lg:h-screen overflow-hidden pb-[calc(env(safe-area-inset-bottom)+4.25rem)] lg:pb-0">
                {/* Futuristic Header */}
                <header className={`h-20 border-b flex items-center justify-between px-4 lg:px-8 shrink-0 z-30 relative group ${
                    currentTheme.isLight
                        ? 'bg-white/80 backdrop-blur-xl border-slate-200/60'
                        : 'bg-gradient-to-r from-black/60 via-black/40 to-black/60 backdrop-blur-2xl border-white/5'
                }`}>
                    {/* Animated gradient border top */}
                    {!currentTheme.isLight && (
                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-purple-500/50 to-transparent opacity-50 group-hover:opacity-100 transition-opacity duration-500"></div>
                    )}

                    {/* Holographic effect overlay — dark only */}
                    {!currentTheme.isLight && (
                        <div className="absolute inset-0 bg-gradient-to-br from-purple-500/5 via-transparent to-cyan-500/5 pointer-events-none"></div>
                    )}

                    {/* Geometric accent - left — dark only */}
                    {!currentTheme.isLight && (
                        <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-transparent via-purple-500/30 to-transparent"></div>
                    )}

                    <div className="flex items-center gap-6 relative z-10">
                        {/* Hamburger removed on mobile in favor of bottom dock. Kept at xs only for tablets that hit md but not lg. */}
                        <button
                            className={`hidden md:flex lg:hidden p-2.5 -ml-2 rounded-xl transition-all duration-300 group/menu items-center ${
                                currentTheme.isLight
                                    ? 'bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                                    : 'bg-white/5 border border-white/10 text-neutral-400 hover:text-white hover:bg-white/10 hover:border-purple-500/50 backdrop-blur-xl'
                            }`}
                            onClick={() => setIsMobileMenuOpen(true)}
                            aria-label="Open navigation drawer"
                        >
                            <Menu className="w-5 h-5 group-hover/menu:scale-110 transition-transform" />
                        </button>

                        {/* Enhanced page title with icon */}
                        <div className="flex items-center gap-3">
                            <div className={`hidden md:flex w-10 h-10 rounded-xl bg-gradient-to-br ${currentTheme.uiColors.buttonGradient} items-center justify-center shadow-lg ${currentTheme.uiColors.shadow} ring-1 ring-white/10`}>
                                {(() => {
                                    switch (activeTab) {
                                        case AppMode.GENERATE: return <Wand2 className="w-5 h-5 text-white" />;
                                        case AppMode.EDIT: return <ImageIcon className="w-5 h-5 text-white" />;
                                        case AppMode.FACE_SWAP: return <Shuffle className="w-5 h-5 text-white" />;
                                        case AppMode.STORYBOARD: return <LayoutGrid className="w-5 h-5 text-white" />;
                                        case AppMode.CHARACTERS: return <Users className="w-5 h-5 text-white" />;
                                        case AppMode.ASSETS: return <Layers className="w-5 h-5 text-white" />;
                                        case AppMode.PROMPT_LIBRARY: return <BookOpen className="w-5 h-5 text-white" />;
                                        case AppMode.PROJECTS: return <FolderOpen className="w-5 h-5 text-white" />;
                                        case AppMode.LOCATIONS: return <MapPin className="w-5 h-5 text-white" />;
                                        case AppMode.PROPS: return <Package className="w-5 h-5 text-white" />;
                                        case AppMode.VIDEO: return <Video className="w-5 h-5 text-white" />;
                                        case AppMode.WORKFLOWS: return <GitBranch className="w-5 h-5 text-white" />;
                                        case AppMode.BUILDER: return <Workflow className="w-5 h-5 text-white" />;
                                        case AppMode.SCHEDULED: return <Calendar className="w-5 h-5 text-white" />;
                                        case AppMode.DESIGN_AGENT: return <Bot className="w-5 h-5 text-white" />;
                                        case AppMode.CANVAS: return <PenTool className="w-5 h-5 text-white" />;
                                        case AppMode.DASHBOARD: return <LayoutDashboard className="w-5 h-5 text-white" />;
                                        case AppMode.COMMUNITY: return <Users className="w-5 h-5 text-white" />;
                                        case AppMode.HISTORY: return <Layers className="w-5 h-5 text-white" />;
                                        case AppMode.BILLING: return <CreditCard className="w-5 h-5 text-white" />;
                                        case AppMode.USAGE: return <Activity className="w-5 h-5 text-white" />;
                                        case AppMode.CROP: return <Crop className="w-5 h-5 text-white" />;
                                        case AppMode.SETTINGS: return <Settings className="w-5 h-5 text-white" />;
                                        case AppMode.COURSES: return <BookOpen className="w-5 h-5 text-white" />;
                                        default: return <Wand2 className="w-5 h-5 text-white" />;
                                    }
                                })()}
                            </div>
                            <div>
                                <h2 className={`text-xl font-bold tracking-tight bg-gradient-to-r bg-clip-text text-transparent ${
                                    currentTheme.isLight
                                        ? 'from-slate-900 to-slate-600'
                                        : 'from-white to-neutral-300'
                                }`}>
                                    {(() => {
                                        switch (activeTab) {
                                            case AppMode.GENERATE: return 'Generate';
                                            case AppMode.EDIT: return 'Edit';
                                            case AppMode.FACE_SWAP: return 'Face Swap';
                                            case AppMode.STORYBOARD: return 'Storyboard';
                                            case AppMode.CHARACTERS: return 'Characters';
                                            case AppMode.ASSETS: return 'Assets';
                                            case AppMode.PROMPT_LIBRARY: return 'Prompt Library';
                                            case AppMode.PROJECTS: return 'Projects';
                                            case AppMode.LOCATIONS: return 'Locations';
                                            case AppMode.PROPS: return 'Props';
                                            case AppMode.VIDEO: return 'Video';
                                            case AppMode.WORKFLOWS: return 'Workflows';
                                            case AppMode.BUILDER: return 'Workflow Builder';
                                            case AppMode.SCHEDULED: return 'Scheduled Workflows';
                                            case AppMode.DESIGN_AGENT: return 'Design Agent';
                                            case AppMode.CANVAS: return 'Canvas';
                                            case AppMode.DASHBOARD: return 'Dashboard';
                                            case AppMode.COMMUNITY: return 'Community';
                                            case AppMode.HISTORY: return 'Gallery';
                                            case AppMode.BILLING: return 'Billing';
                                            case AppMode.USAGE: return 'Usage';
                                            case AppMode.CROP: return 'Crop & Resize';
                                            case AppMode.SETTINGS: return 'Settings';
                                            case AppMode.COURSES: return 'Learning Center';
                                            default: return 'Studio';
                                        }
                                    })()}
                                </h2>
                                <p className={`text-[10px] font-medium tracking-widest uppercase hidden md:block ${currentTheme.isLight ? 'text-slate-400' : 'text-neutral-500'}`}>
                                    AI Creation Studio
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* HUD Nav Cluster */}
                    <div className={`flex items-center gap-2 relative z-10 p-1.5 rounded-2xl backdrop-blur-2xl ${
                        currentTheme.isLight
                            ? 'bg-slate-100/80 border border-slate-200/60'
                            : 'bg-white/[0.03] border border-white/[0.06] shadow-[0_0_40px_-12px_rgba(139,92,246,0.15),inset_0_1px_0_0_rgba(255,255,255,0.05)]'
                    }`}>
                        {/* AI Agent */}
                        <button
                            onClick={() => setShowAgent(true)}
                            className={`relative flex items-center gap-2.5 px-4 py-2.5 rounded-xl transition-all duration-300 group overflow-hidden ${
                                currentTheme.isLight
                                    ? `bg-white border ${currentTheme.uiColors.border} hover:shadow-md`
                                    : 'bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/[0.08] backdrop-blur-xl hover:shadow-[0_0_20px_-4px_rgba(139,92,246,0.3)]'
                            }`}
                        >
                            {!currentTheme.isLight && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />}
                            <div className={`relative p-1 rounded-md bg-gradient-to-br ${currentTheme.uiColors.buttonGradient} z-10`}>
                                <div className="absolute inset-0 rounded-md bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                                <Bot className="w-3 h-3 text-white relative z-10" />
                            </div>
                            <span className={`text-sm font-semibold relative z-10 transition-colors ${currentTheme.isLight ? currentTheme.uiColors.textSecondary : 'text-white/80 group-hover:text-white'}`}>Agent</span>
                        </button>

                        {/* Connect AI — bring your own keys */}
                        <button
                            onClick={() => openProviderSetup()}
                            data-testid="topbar-connect-ai"
                            data-tour="credits-display"
                            title={planFeatures.byokEnabled ? 'Manage your AI keys' : 'Add your AI keys to start generating — unlimited with your own keys'}
                            className={`hidden md:flex relative items-center gap-2 px-3.5 py-2.5 rounded-xl transition-all duration-300 overflow-hidden ${
                                planFeatures.byokEnabled
                                    ? currentTheme.isLight
                                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-700 hover:shadow-md'
                                        : 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/15'
                                    : 'bg-gradient-to-r from-violet-600 to-fuchsia-600 border border-white/10 text-white hover:opacity-90'
                            }`}
                        >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span className="text-sm font-semibold whitespace-nowrap">
                                {planFeatures.byokEnabled ? 'AI keys' : 'Add AI keys'}
                            </span>
                        </button>

                        {/* Local GPU (ComfyUI) — only when this server has a reachable local backend */}
                        <LocalGpuPill isLight={currentTheme.isLight} />

                        {/* Live Status — click to connect/disconnect MCP autopilot bridge */}
                        {(() => {
                            const dotColor = autopilotStatus === 'connected'
                                ? 'from-emerald-400 to-green-500'
                                : autopilotStatus === 'connecting'
                                    ? 'from-amber-400 to-orange-500'
                                    : 'from-slate-400 to-slate-600';
                            const dotShadow = autopilotStatus === 'connected'
                                ? 'shadow-[0_0_8px_2px_rgba(52,211,153,0.5)]'
                                : autopilotStatus === 'connecting'
                                    ? 'shadow-[0_0_8px_2px_rgba(251,191,36,0.5)]'
                                    : 'shadow-none';
                            const label = autopilotStatus === 'connected'
                                ? 'Live'
                                : autopilotStatus === 'connecting'
                                    ? 'Connecting'
                                    : 'Offline';
                            const title = autopilotStatus === 'connected'
                                ? 'MCP autopilot bridge connected — click to disconnect'
                                : autopilotStatus === 'connecting'
                                    ? 'Connecting to MCP autopilot bridge…'
                                    : 'MCP autopilot bridge disconnected — click to connect';
                            return (
                                <button
                                    type="button"
                                    onClick={toggleAutopilot}
                                    title={title}
                                    aria-label={title}
                                    className={`hidden lg:flex relative items-center gap-2.5 px-4 py-2.5 rounded-xl transition-all duration-300 group overflow-hidden cursor-pointer ${
                                        currentTheme.isLight
                                            ? `bg-white border ${currentTheme.uiColors.border} hover:shadow-md`
                                            : 'bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/[0.08] backdrop-blur-xl hover:shadow-[0_0_20px_-4px_rgba(139,92,246,0.3)]'
                                    }`}
                                >
                                    {!currentTheme.isLight && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />}
                                    <div className="relative z-10">
                                        <div className={`w-2.5 h-2.5 rounded-full bg-gradient-to-br ${dotColor} ${dotShadow}`}></div>
                                        {autopilotStatus !== 'disconnected' && (
                                            <div className={`absolute inset-0 w-2.5 h-2.5 rounded-full bg-gradient-to-br ${dotColor} animate-ping opacity-30`}></div>
                                        )}
                                    </div>
                                    <span className={`text-sm font-semibold relative z-10 transition-colors ${currentTheme.isLight ? currentTheme.uiColors.textSecondary : 'text-white/80 group-hover:text-white'}`}>{label}</span>
                                </button>
                            );
                        })()}

                        {/* Theme */}
                        <button
                            onClick={() => setShowThemeSelector(true)}
                            className={`hidden lg:flex relative items-center justify-center w-10 h-10 rounded-xl transition-all duration-300 overflow-hidden ${
                                currentTheme.isLight
                                    ? `bg-white border ${currentTheme.uiColors.border} hover:shadow-md`
                                    : 'bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/[0.08] backdrop-blur-xl hover:shadow-[0_0_20px_-4px_rgba(139,92,246,0.3)]'
                            }`}
                        >
                            {!currentTheme.isLight && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />}
                            <div className={`relative p-1.5 rounded-lg bg-gradient-to-br ${currentTheme.uiColors.buttonGradient} z-10`}>
                                <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                                <Palette className="w-3.5 h-3.5 text-white relative z-10" />
                            </div>
                        </button>
                    </div>

                    {/* Geometric accent - right — dark only */}
                    {!currentTheme.isLight && (
                        <div className="absolute right-0 top-0 bottom-0 w-1 bg-gradient-to-b from-transparent via-cyan-500/30 to-transparent"></div>
                    )}
                </header>

                {/* Content Area */}
                <div className={`flex-1 overflow-hidden relative ${currentTheme.isLight ? 'text-slate-900' : 'text-white'}`}>
                    <div className="absolute inset-0 overflow-y-auto custom-scrollbar">
                        {activeTab === AppMode.DASHBOARD && (
                            <ByokStatusBanner
                                loading={planFeatures.loading}
                                byokEnabled={planFeatures.byokEnabled}
                                isLight={currentTheme.isLight}
                                onConnect={() => openProviderSetup()}
                            />
                        )}
                        {!byokBannerHidden && [AppMode.GENERATE, AppMode.EDIT, AppMode.VIDEO, AppMode.ANGLES, AppMode.UPSCALE, AppMode.BG_REMOVE, AppMode.SKIN_ENHANCE, AppMode.WORKFLOWS].includes(activeTab) && (
                            <ByokStatusBanner
                                compact
                                loading={planFeatures.loading}
                                byokEnabled={planFeatures.byokEnabled}
                                isLight={currentTheme.isLight}
                                onConnect={() => openProviderSetup()}
                                onDismiss={() => {
                                    setByokBannerHidden(true);
                                    try { sessionStorage.setItem('flypic_byok_banner_hidden', '1'); } catch { /* ignore */ }
                                }}
                            />
                        )}
                        <div className="h-full" key={activeTab}>
                            {(() => {
                                switch (activeTab) {
                                    case AppMode.GENERATE:
                                    case AppMode.EDIT:
                                    case AppMode.VIDEO:
                                    case AppMode.ANGLES:
                                    case AppMode.UPSCALE:
                                    case AppMode.BG_REMOVE:
                                    case AppMode.CROP:
                                    case AppMode.SKIN_ENHANCE:
                                        // Unified Studio handles these generation modes
                                        return (
                                            <div className="h-full">
                                                <UnifiedStudio
                                                    onImageGenerated={(img) => {
                                                        handleImageGenerated(img);
                                                        if (isFirstRun) handleFirstGenComplete();
                                                    }}
                                                    theme={currentTheme}
                                                    initialPrompt={isFirstRun ? firstRunPrompt : pendingPrompt}
                                                    autoGenerate={isFirstRun}
                                                    initialMode={
                                                        activeTab === AppMode.GENERATE ? 'image' :
                                                        activeTab === AppMode.EDIT ? 'edit' :
                                                        activeTab === AppMode.VIDEO ? 'video' :
                                                        activeTab === AppMode.ANGLES ? 'image' :
                                                        activeTab === AppMode.UPSCALE ? 'upscale' :
                                                        activeTab === AppMode.BG_REMOVE ? 'bgremove' :
                                                        activeTab === AppMode.CROP ? 'edit' :
                                                        activeTab === AppMode.SKIN_ENHANCE ? 'skin-enhance' :
                                                        'image'
                                                    }
                                                />
                                            </div>
                                        );
                                    case AppMode.MOTION_TRANSFER:
                                        // Dedicated Motion Transfer page with video input support
                                        return (
                                            <div className="h-full">
                                                <MotionTransferPage />
                                            </div>
                                        );
                                    case AppMode.FACE_SWAP:
                                        return (
                                            <div className="h-full">
                                                <FaceSwapClient />
                                            </div>
                                        );
                                    case AppMode.STORYBOARD:
                                        return (
                                            <div className="h-full">
                                                <StoryboardStudio
                                                    onImageGenerated={handleImageGenerated}
                                                    theme={currentTheme}
                                                    credits={credits}
                                                    onCreditsChange={setCredits}
                                                />
                                            </div>
                                        );
                                    case AppMode.CHARACTERS:
                                        return (
                                            <div className="h-full">
                                                <CharactersPage theme={currentTheme} />
                                            </div>
                                        );
                                    case AppMode.ASSETS:
                                        return (
                                            <div className="h-full">
                                                <AssetsPage theme={currentTheme} />
                                            </div>
                                        );
                                    case AppMode.PROMPT_LIBRARY:
                                        return (
                                            <div className="h-full">
                                                <PromptLibraryPage />
                                            </div>
                                        );
                                    case AppMode.PROJECTS:
                                        return (
                                            <div className="h-full">
                                                <ProjectsPage />
                                            </div>
                                        );
                                    case AppMode.LOCATIONS:
                                        return (
                                            <div className="h-full">
                                                <AssetsPage theme={currentTheme} filterType="location" />
                                            </div>
                                        );
                                    case AppMode.PROPS:
                                        return (
                                            <div className="h-full">
                                                <AssetsPage theme={currentTheme} filterType="prop" />
                                            </div>
                                        );
                                    case AppMode.WORKFLOWS:
                                        return (
                                            <div className="h-full">
                                                <WorkflowsPage setActiveTab={setActiveTab} />
                                            </div>
                                        );
                                    case AppMode.BUILDER:
                                        return (
                                            <div className="h-full">
                                                <MobileDesktopNotice
                                                    title="Workflow Builder"
                                                    description="The node-based builder uses drag-and-drop on a large canvas. It works on mobile, but a desktop or tablet gives you the room to actually wire nodes together."
                                                >
                                                    <WorkflowBuilder />
                                                </MobileDesktopNotice>
                                            </div>
                                        );
                                    case AppMode.SCHEDULED:
                                        return (
                                            <div className="h-full">
                                                <ScheduledWorkflowsPage />
                                            </div>
                                        );
                                    case AppMode.DESIGN_AGENT:
                                        return (
                                            <div className="h-full">
                                                <DesignAgentPage />
                                            </div>
                                        );
                                    case AppMode.CANVAS:
                                        return (
                                            <div className="h-full">
                                                <MobileDesktopNotice
                                                    title="Canvas Studio"
                                                    description="The vector canvas embeds a desktop-class editor that needs a wide screen for the toolbar and layers panels."
                                                >
                                                    <CanvasStudioClient
                                                        initialHistory={[]}
                                                        initialHistoryHasMore={false}
                                                        initialCommunity={[]}
                                                        initialCommunityHasMore={false}
                                                        theme={currentTheme}
                                                    />
                                                </MobileDesktopNotice>
                                            </div>
                                        );
                                    case AppMode.DASHBOARD:
                                        return (
                                            <div className="h-full p-6">
                                                <DashboardView credits={credits ?? 0} onNavigate={setActiveTab} theme={currentTheme} />
                                            </div>
                                        );
                                    case AppMode.COMMUNITY:
                                        return (
                                            <div className="h-full overflow-y-auto">
                                                <CommunityPage />
                                            </div>
                                        );
                                    case AppMode.HISTORY:
                                        return (
                                            <div className="h-full">
                                                <HistoryPage theme={currentTheme} />
                                            </div>
                                        );
                                    case AppMode.REFERRALS:
                                        return (
                                            <div className="h-full">
                                                <ReferralDashboard theme={currentTheme} />
                                            </div>
                                        );
                                    case AppMode.BILLING:
                                        return (
                                            <div className="h-full">
                                                <BillingPage />
                                            </div>
                                        );
                                    case AppMode.USAGE:
                                        return (
                                            <div className="h-full overflow-y-auto">
                                                <UsagePage />
                                            </div>
                                        );
                                    case AppMode.SETTINGS:
                                        return (
                                            <div className="h-full">
                                                <SettingsPage />
                                            </div>
                                        );
                                    case AppMode.COURSES:
                                        return (
                                            <div className="h-full overflow-y-auto">
                                                <GuidedCoursesPage onNavigate={setActiveTab} />
                                            </div>
                                        );
                                    default:
                                        return (
                                            <div className="h-full flex items-center justify-center text-neutral-500">
                                                Select a tab to get started
                                            </div>
                                        );
                                }
                            })()}
                        </div>
                    </div>
                </div>
            </main>

            {/* Mobile bottom dock — hidden on lg+ */}
            <StudioMobileDock
                activeTab={activeTab}
                onTabChange={(tab) => setActiveTab(tab)}
                isAdmin={isAdmin}
                credits={credits}
            />

            {/* Flyout Menu Portal */}
            {hoveredMenu && (
                <div
                    className="fixed left-64 ml-2 z-50 w-64 bg-[#0a0a0a] border border-white/10 rounded-2xl shadow-2xl p-2 animate-in fade-in zoom-in-95 duration-200"
                    style={{ top: menuTop }}
                    onMouseEnter={handleMenuEnter}
                    onMouseLeave={handleMouseLeave}
                >
                    <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest px-3 py-2 mb-1 border-b border-white/5">
                        {hoveredMenu === 'image' ? 'Select Model' : 'Select Video Model'}
                    </div>
                    <div className="space-y-1 max-h-96 overflow-y-auto custom-scrollbar">
                        <button
                            onClick={() => setActiveTab(hoveredMenu === 'image' ? AppMode.GENERATE : AppMode.VIDEO)}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/5 text-sm font-medium text-neutral-400 hover:text-white transition-colors"
                        >
                            Default
                        </button>
                        {sortByReadiness(hoveredMenu === 'image' ? imageModels : videoModels, hoveredMenu).map(model => (
                            <button
                                key={model.modelId}
                                onClick={() => handleModelSelect(hoveredMenu === 'image' ? AppMode.GENERATE : AppMode.VIDEO, model.modelId)}
                                className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/5 text-sm font-medium text-neutral-400 hover:text-white transition-colors flex items-center gap-2 group/model"
                            >
                                {model.iconUrl && (
                                    <img src={model.iconUrl} className="w-5 h-5 rounded-md bg-white/10 object-cover" alt="" />
                                )}
                                <span className="truncate flex-1">{model.name}</span>
                                <ChevronRight className="w-3 h-3 opacity-0 group-hover/model:opacity-100 transition-opacity" />
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* AI Agent */}
            <AgentChat externalOpen={showAgent} onOpenChange={setShowAgent} themeGradient={currentTheme.uiColors.buttonGradient} isLightTheme={currentTheme.isLight} />

            {/* MCP → autonomyBus relay: lets headless MCP clients drive this tab. */}
            <RemoteAutopilotBridge />

            {/* Global Pricing Modal */}
            <ReferralGiftModal
                isOpen={referralGift.show}
                credits={referralGift.credits}
                onClose={() => setReferralGift({ show: false, credits: 0 })}
                theme={currentTheme}
            />

            <PricingModal
                isOpen={showPricingModal}
                onClose={() => setShowPricingModal(false)}
                currentPlan={planFeatures.plan}
                credits={credits}
            />

            {/* Upgrade incentive overlays */}
            <UpgradeIncentives
                credits={credits}
                generationCount={sessionGenerations}
                onUpgrade={() => setShowPricingModal(true)}
            />

            <SupportWidget
                externalOpen={showSupport}
                onOpenChange={setShowSupport}
            />
        </div >
        </WalkthroughProvider>
    );
}
