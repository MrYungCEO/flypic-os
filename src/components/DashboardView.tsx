'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Sparkles, Zap, Image as ImageIcon, ArrowUpRight, Wand2, Film,
    Bot, Shuffle, Video, Users, Layers, Activity, Crown, Cpu, Clock,
    Calendar, Play, Heart, ChevronRight, ChevronLeft, Plus, TrendingUp, GitBranch,
    Workflow, RefreshCw, KeyRound, FolderOpen, BarChart3, PieChart,
    Target, Award, Flame, ArrowDown, ArrowUp, Compass, Eye, Share2,
} from 'lucide-react';
import { AppMode } from '@/types';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import { SocialProofToasts, StreakBadge, MilestoneProgress } from './PsychTriggers';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart as RechartsPie, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { OnboardingCourses } from './OnboardingCourses';

// ── Types ────────────────────────────────────────────────────

interface DashboardViewProps {
    /** @deprecated credits are retired (BYOK) — accepted for caller compatibility, never rendered. */
    credits?: number;
    onNavigate: (mode: AppMode) => void;
    theme?: Theme;
    isPreview?: boolean;
}

interface RecentGeneration {
    id: string;
    imageUrl: string;
    prompt: string;
    createdAt: string;
    type: 'image' | 'video';
}

interface CommunityImage {
    id: string;
    imageUrl: string;
    prompt: string;
    likes: number;
    views: number;
    author: string;
}

interface ScheduledWorkflow {
    id: string;
    name: string;
    scheduledAt: string;
    status: 'pending' | 'running' | 'completed';
}

interface CarouselItem {
    id: string;
    title: string;
    description: string | null;
    imageUrl: string;
    toolId: string;
    badgeText: string | null;
    badgeColor: string | null;
}

interface FeaturedWorkflow {
    id: string;
    name: string;
    description?: string;
    thumbnail?: string;
    thumbnailType?: string;
    category?: string;
    user?: { displayName?: string; avatarUrl?: string };
}

// /api/analytics/credits still returns `balance` and per-bucket `credits`;
// credits are retired (BYOK), so only generation counts are read here.
interface AnalyticsData {
    plan: string;
    summary: { totalGenerations: number; rangeGenerations?: number; successRate: number };
    dailyUsage: { date: string; generations?: number }[];
    featureBreakdown: { name: string; count: number }[];
    modelBreakdown: { name: string; count: number }[];
    generationTypes: { name: string; count: number }[];
}

// ── Theme Helper ────────────────────────────────────────────

function tc(theme: Theme) {
    const u = theme.uiColors;
    const light = !!theme.isLight;
    return {
        btnGrad: u.buttonGradient, txtGrad: u.textGradient, accent: u.accent, icon: u.icon,
        border: u.border, ring: u.ring,
        glowColor: theme.colors ? `rgba(${Math.round(theme.colors[0]*255)}, ${Math.round(theme.colors[1]*255)}, ${Math.round(theme.colors[2]*255)}, ` : 'rgba(139, 92, 246, ',
        shine: light ? 'from-transparent via-black/[0.04] to-transparent' : 'from-transparent via-white/10 to-transparent',
        bgSubtle: light ? 'bg-black/[0.02]' : 'bg-white/[0.04]',
        bgSubtleHover: light ? 'hover:bg-black/[0.04]' : 'hover:bg-white/[0.08]',
        borderSubtle: light ? 'border-black/[0.06]' : 'border-white/[0.06]',
        borderSubtleHover: light ? 'hover:border-black/[0.12]' : 'hover:border-white/[0.12]',
        hoverText: light ? 'hover:text-slate-900' : 'hover:text-white',
        barBg: light ? 'bg-slate-100' : 'bg-white/[0.04]',
        chipBg: light ? 'bg-slate-50 border-slate-100' : 'bg-white/[0.03] border-white/[0.04]',
    };
}

// ── Main Component ───────────────────────────────────────────

export function DashboardView({ onNavigate, theme = DEFAULT_THEME, isPreview = false }: DashboardViewProps) {
    const [recentGenerations, setRecentGenerations] = useState<RecentGeneration[]>([]);
    const [communityImages, setCommunityImages] = useState<CommunityImage[]>([]);
    const [scheduledWorkflows, setScheduledWorkflows] = useState<ScheduledWorkflow[]>([]);
    const [carouselItems, setCarouselItems] = useState<CarouselItem[]>([]);
    const [featuredWorkflows, setFeaturedWorkflows] = useState<FeaturedWorkflow[]>([]);
    const [stats, setStats] = useState({ totalGenerations: 0, thisWeek: 0, savedWorkflows: 0 });
    const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
    const [engagement, setEngagement] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);

    const c = useMemo(() => tc(theme), [theme]);
    const workflowScrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => { fetchDashboardData(); }, []);

    // Onboarding: explore-dashboard completes when the user finishes the guided tour (see Walkthrough.tsx)

    // Update streak on mount
    useEffect(() => {
        fetch('/api/user/engagement', { method: 'POST' }).catch(() => {});
        fetch('/api/user/engagement').then(r => r.ok ? r.json() : null).then(d => d && setEngagement(d)).catch(() => {});
    }, []);

    const fetchDashboardData = async () => {
        try {
            const [profileRes, genRes, commRes, workflowRes, analyticsRes] = await Promise.all([
                fetch('/api/user/profile'),
                fetch('/api/generations/history?limit=12'),
                fetch('/api/community/feed?limit=6'),
                fetch('/api/workflows'),
                fetch('/api/analytics/credits?range=30'),
            ]);

            if (profileRes.ok) {
                const data = await profileRes.json();
                setStats(prev => ({ ...prev, totalGenerations: data.stats?.totalGenerations || 0 }));
            }

            if (genRes.ok) {
                const data = await genRes.json();
                const gens = (data.generations || []).map((g: any) => ({
                    id: g.id, imageUrl: g.imageUrl, prompt: g.prompt, createdAt: g.createdAt, type: g.type || 'image'
                }));
                setRecentGenerations(gens);
                const oneWeekAgo = new Date(); oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
                setStats(prev => ({ ...prev, thisWeek: gens.filter((g: RecentGeneration) => new Date(g.createdAt) > oneWeekAgo).length }));
            }

            if (commRes.ok) {
                const data = await commRes.json();
                setCommunityImages((data.items || []).map((item: any) => ({
                    id: item.id, imageUrl: item.imageUrl, prompt: item.prompt,
                    likes: item.likeCount || 0, views: 0, author: item.user?.displayName || 'Anonymous'
                })));
            }

            if (workflowRes.ok) {
                const data = await workflowRes.json();
                const vw = data.visualWorkflows || [];
                setStats(prev => ({ ...prev, savedWorkflows: vw.length }));
                setScheduledWorkflows((data.scheduledWorkflows || []).map((sw: any) => ({
                    id: sw.id, name: sw.workflowName || 'Unnamed', scheduledAt: new Date(sw.scheduledAt).toLocaleString(), status: sw.status || 'pending'
                })));
                // Public workflows as featured
                const pub = (data.publicWorkflows || vw.filter((w: any) => w.isPublic));
                setFeaturedWorkflows(pub.slice(0, 12).map((w: any) => ({
                    id: w.id, name: w.name, description: w.description, thumbnail: w.thumbnail,
                    thumbnailType: w.thumbnailType, category: w.category,
                    user: w.user ? { displayName: w.user.displayName, avatarUrl: w.user.avatarUrl } : undefined,
                })));
            }

            if (analyticsRes.ok) {
                setAnalytics(await analyticsRes.json());
            }

            // Fetch admin carousel items
            try {
                const carouselRes = await fetch('/api/carousel');
                if (carouselRes.ok) {
                    const data = await carouselRes.json();
                    setCarouselItems(data.items || data || []);
                }
            } catch {}

        } catch (error) {
            console.error('Failed to fetch dashboard data:', error);
        } finally {
            setIsLoading(false);
        }
    };

    const creationTools = [
        { icon: Wand2, label: 'Generate', desc: 'Text to image', mode: AppMode.GENERATE, color: 'from-violet-500 to-purple-600' },
        { icon: ImageIcon, label: 'Edit', desc: 'Transform images', mode: AppMode.EDIT, color: 'from-pink-500 to-rose-600' },
        { icon: Film, label: 'Video', desc: 'Animate ideas', mode: AppMode.VIDEO, color: 'from-cyan-500 to-blue-600' },
        { icon: Bot, label: 'AI Agent', desc: 'Design assistant', mode: AppMode.DESIGN_AGENT, color: 'from-emerald-500 to-teal-600' },
        { icon: Shuffle, label: 'Face Swap', desc: 'Swap faces', mode: AppMode.FACE_SWAP, color: 'from-amber-500 to-orange-600' },
        { icon: Video, label: 'Motion', desc: 'Motion transfer', mode: AppMode.MOTION_TRANSFER, color: 'from-fuchsia-500 to-pink-600' },
    ];

    const quickLinks = [
        { icon: Users, label: 'Characters', mode: AppMode.CHARACTERS },
        { icon: FolderOpen, label: 'Projects', mode: AppMode.PROJECTS },
        { icon: Layers, label: 'Assets', mode: AppMode.ASSETS },
        { icon: Workflow, label: 'Workflows', mode: AppMode.WORKFLOWS },
        { icon: GitBranch, label: 'Builder', mode: AppMode.BUILDER },
        { icon: Calendar, label: 'Scheduled', mode: AppMode.SCHEDULED },
    ];

    const light = !!theme.isLight;
    const cardBase = `relative rounded-2xl backdrop-blur-xl border overflow-hidden transition-all duration-300`;
    const cardBg = light
        ? 'bg-white/60 border-black/[0.06] hover:border-black/[0.12] shadow-sm'
        : 'bg-white/[0.03] border-white/[0.06] hover:border-white/[0.12]';
    const cardClass = `${cardBase} ${cardBg}`;
    const textPrimary = light ? 'text-slate-900' : 'text-white';
    const textSecondary = light ? 'text-slate-500' : 'text-neutral-400';
    const textMuted = light ? 'text-slate-400' : 'text-neutral-500';
    const labelClass = `text-[9px] uppercase tracking-[0.15em] font-semibold ${light ? 'text-slate-400' : 'text-white/40'}`;
    const shineLine = `bg-gradient-to-r ${c.shine}`;

    const scrollWorkflows = (dir: 'left' | 'right') => {
        workflowScrollRef.current?.scrollBy({ left: dir === 'left' ? -320 : 320, behavior: 'smooth' });
    };

    return (
        <div className="space-y-5 max-w-7xl mx-auto pb-20 relative px-4 lg:px-0">
            {/* Ambient Background */}
            <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
                <div className="absolute top-[15%] left-[20%] w-[500px] h-[500px] rounded-full blur-[180px]" style={{ background: `${c.glowColor}0.06)` }} />
                <div className="absolute bottom-[20%] right-[15%] w-[400px] h-[400px] rounded-full blur-[150px]" style={{ background: `${c.glowColor}0.04)` }} />
            </div>

            {/* ═══════ ROW 1: Hero + AI Keys + Quick Stats ═══════ */}
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 pt-2">
                {/* Hero Panel */}
                <div className={`lg:col-span-2 ${cardClass} group p-6`}>
                    <div className="absolute inset-0 opacity-[0.02]" style={{
                        backgroundImage: `linear-gradient(${c.glowColor}0.4) 1px, transparent 1px), linear-gradient(90deg, ${c.glowColor}0.4) 1px, transparent 1px)`,
                        backgroundSize: '48px 48px'
                    }} />
                    <div className="absolute top-0 right-0 w-72 h-72 rounded-full blur-[100px] -mr-36 -mt-36" style={{ background: `${c.glowColor}0.1)` }} />
                    <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />

                    <div className="relative z-10">
                        <div className="flex items-center gap-2 mb-3">
                            <div className={`p-2 rounded-xl bg-gradient-to-br ${c.btnGrad} shadow-lg border border-white/20`}>
                                <Sparkles className="w-4 h-4 text-white" />
                            </div>
                            <span className={labelClass}>CREATIVE STUDIO</span>
                        </div>
                        <h1 className={`text-3xl md:text-4xl font-bold ${textPrimary} mb-2 leading-tight`}>
                            Create <span className={`bg-gradient-to-r ${c.txtGrad} bg-clip-text text-transparent`}>anything</span>
                        </h1>
                        <p className={`text-sm max-w-md ${textSecondary} mb-5`}>
                            Generate stunning images, videos, and designs with AI.
                        </p>
                        <div className="flex items-center gap-3">
                            <button
                                onClick={() => onNavigate(AppMode.GENERATE)}
                                className={`flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r ${c.btnGrad} text-white font-semibold text-sm hover:shadow-lg hover:-translate-y-0.5 transition-all border border-white/10 group/btn`}
                            >
                                <Plus className="w-4 h-4" />
                                New Creation
                                <ArrowUpRight className="w-4 h-4 opacity-60 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 transition-transform" />
                            </button>
                            <button
                                onClick={() => onNavigate(AppMode.DESIGN_AGENT)}
                                className={`flex items-center gap-2 px-4 py-3 rounded-xl ${c.bgSubtle} border ${c.borderSubtle} ${c.borderSubtleHover} ${textSecondary} ${c.hoverText} text-sm font-medium transition-all hover:-translate-y-0.5`}
                            >
                                <Bot className="w-4 h-4" />
                                AI Agent
                            </button>
                        </div>
                    </div>
                </div>

                {/* AI Keys Card (unlimited usage with the user's own keys) */}
                <div data-tour="dashboard-credits" className={`${cardClass} p-5 flex flex-col justify-between`}>
                    <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />
                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                                <div className={`p-1.5 rounded-lg bg-gradient-to-br ${c.btnGrad} bg-opacity-20`}>
                                    <KeyRound className="w-4 h-4 text-white" />
                                </div>
                                <span className={labelClass}>YOUR AI KEYS</span>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[9px] font-mono border border-emerald-500/20">
                                {analytics?.plan?.toUpperCase() || 'ACTIVE'}
                            </span>
                        </div>
                        <div className={`text-3xl font-bold ${textPrimary} mb-1`}>Unlimited</div>
                        <div className={`text-[10px] ${textMuted} mt-1`}>
                            Generations run on your own AI keys
                            {analytics && <> · {(analytics.summary.rangeGenerations || 0).toLocaleString()} in the last 30 days</>}
                        </div>
                    </div>
                    <button
                        onClick={() => openProviderSetup()}
                        className={`mt-4 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl ${c.bgSubtle} ${c.bgSubtleHover} border ${c.borderSubtle} ${c.borderSubtleHover} text-sm ${textSecondary} ${c.hoverText} transition-all`}
                    >
                        <KeyRound className="w-4 h-4" />
                        Manage your AI keys
                        <ChevronRight className="w-4 h-4 opacity-50" />
                    </button>
                </div>

                {/* Quick Stats Stack */}
                <div className="flex flex-col gap-3">
                    {[
                        { icon: <ImageIcon className="w-3.5 h-3.5" />, label: 'GENERATED', value: isLoading ? '...' : stats.totalGenerations.toLocaleString(), color: 'from-pink-500 to-rose-500' },
                        { icon: <TrendingUp className="w-3.5 h-3.5" />, label: 'THIS WEEK', value: isLoading ? '...' : `+${stats.thisWeek}`, color: 'from-emerald-500 to-teal-500' },
                        { icon: <GitBranch className="w-3.5 h-3.5" />, label: 'WORKFLOWS', value: isLoading ? '...' : stats.savedWorkflows.toString(), color: 'from-cyan-500 to-blue-500' },
                        { icon: <Target className="w-3.5 h-3.5" />, label: 'SUCCESS', value: analytics ? `${analytics.summary.successRate}%` : '...', color: 'from-amber-500 to-orange-500' },
                    ].map((s, i) => (
                        <div key={i} className={`${cardClass} p-3 flex items-center gap-3`}>
                            <div className={`p-1.5 rounded-lg bg-gradient-to-br ${s.color} flex-shrink-0`}>
                                <span className="text-white">{s.icon}</span>
                            </div>
                            <div className="flex-1 min-w-0">
                                <span className={`text-[8px] uppercase tracking-wider font-semibold ${textMuted}`}>{s.label}</span>
                                <div className={`text-lg font-bold ${textPrimary} font-mono leading-tight`}>{s.value}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* ═══════ ENGAGEMENT TRIGGERS ═══════ */}
            {engagement && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {/* Streak Badge */}
                    {engagement.currentStreak > 0 && (
                        <StreakBadge currentStreak={engagement.currentStreak} longestStreak={engagement.longestStreak} />
                    )}

                    {/* Milestone Progress */}
                    <MilestoneProgress totalGenerations={engagement.totalGenerations || stats.totalGenerations} />
                </div>
            )}

            {/* Interactive Onboarding Courses */}
            <div data-tour="onboarding-courses">
                <OnboardingCourses onNavigate={onNavigate} />
            </div>

            {/* ═══════ ROW 2: Featured Carousel (Admin-controlled) ═══════ */}
            {carouselItems.length > 0 && (
                <section>
                    <SectionHeader icon={<Compass className="w-4 h-4" />} label="FEATURED" theme={theme} glowColor={c.glowColor} />
                    <div className={`${cardClass} p-5`}>
                        <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />
                        <div className="flex items-center gap-4">
                            <div className="flex-1 overflow-x-auto scrollbar-none">
                                <div className="flex gap-3">
                                    {carouselItems.map(item => (
                                        <button
                                            key={item.id}
                                            onClick={() => {
                                                const modeMap: Record<string, AppMode> = { generate: AppMode.GENERATE, edit: AppMode.EDIT, video: AppMode.VIDEO, storyboard: AppMode.STORYBOARD };
                                                onNavigate(modeMap[item.toolId] || AppMode.GENERATE);
                                            }}
                                            className="flex-shrink-0 w-44 rounded-xl overflow-hidden border border-white/[0.06] hover:border-white/[0.15] transition-all group hover:-translate-y-1"
                                        >
                                            {item.imageUrl ? (
                                                <div className="aspect-[16/10] overflow-hidden relative bg-white/[0.03]">
                                                    <img
                                                        src={item.imageUrl}
                                                        alt={item.title}
                                                        loading="lazy"
                                                        decoding="async"
                                                        className="w-full h-full object-cover opacity-0 transition-[opacity,transform] duration-500 group-hover:scale-105"
                                                        onLoad={(e) => { e.currentTarget.style.opacity = '1'; }}
                                                        onError={(e) => { e.currentTarget.style.opacity = '1'; }}
                                                    />
                                                    {item.badgeText && (
                                                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[8px] font-bold text-white" style={{ backgroundColor: item.badgeColor || '#a855f7' }}>
                                                            {item.badgeText}
                                                        </span>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className={`aspect-[16/10] ${c.bgSubtle} flex items-center justify-center`}>
                                                    <Layers className={`w-8 h-8 ${textMuted}`} />
                                                </div>
                                            )}
                                            <div className="p-2.5">
                                                <span className={`text-xs font-semibold ${textPrimary} block truncate`}>{item.title}</span>
                                                {item.description && <span className={`text-[10px] ${textMuted} block truncate mt-0.5`}>{item.description}</span>}
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            )}

            {/* ═══════ ROW 3: Featured Workflows Slider ═══════ */}
            {featuredWorkflows.length > 0 && (
                <section>
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                            <Workflow className={`w-4 h-4 ${c.icon}`} />
                            <span className={labelClass}>FEATURED WORKFLOWS</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <button onClick={() => scrollWorkflows('left')} className={`p-1.5 rounded-lg ${c.bgSubtle} border ${c.borderSubtle} hover:bg-white/[0.08] transition-colors`}>
                                <ChevronLeft className={`w-4 h-4 ${textMuted}`} />
                            </button>
                            <button onClick={() => scrollWorkflows('right')} className={`p-1.5 rounded-lg ${c.bgSubtle} border ${c.borderSubtle} hover:bg-white/[0.08] transition-colors`}>
                                <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                            </button>
                            <button onClick={() => onNavigate(AppMode.WORKFLOWS)} className={`text-[10px] uppercase tracking-widest ${c.accent} hover:opacity-80 flex items-center gap-1 transition-colors ml-2`}>
                                View All <ChevronRight className="w-3 h-3" />
                            </button>
                        </div>
                    </div>
                    <div ref={workflowScrollRef} className="overflow-x-auto scrollbar-none -mx-1 px-1">
                        <div className="flex gap-3 pb-2">
                            {featuredWorkflows.map(wf => (
                                <button
                                    key={wf.id}
                                    onClick={() => onNavigate(AppMode.BUILDER)}
                                    className={`flex-shrink-0 w-48 ${cardClass} group hover:-translate-y-1`}
                                >
                                    {wf.thumbnail ? (
                                        <div className="overflow-hidden rounded-t-[inherit] bg-black/20">
                                            <img
                                                src={wf.thumbnail}
                                                alt={wf.name}
                                                className="w-full h-auto max-h-48 object-contain group-hover:scale-105 transition-transform duration-300"
                                            />
                                        </div>
                                    ) : (
                                        <div className={`aspect-video bg-gradient-to-br ${c.btnGrad} bg-opacity-10 flex items-center justify-center`}>
                                            <Workflow className="w-8 h-8 text-white/20" />
                                        </div>
                                    )}
                                    <div className="p-2.5">
                                        <div className={`text-[11px] font-semibold ${textPrimary} truncate`}>{wf.name}</div>
                                        {wf.description && <div className={`text-[9px] ${textMuted} truncate mt-0.5`}>{wf.description}</div>}
                                        <div className="flex items-center gap-1.5 mt-1.5">
                                            {wf.category && (
                                                <span className={`px-1 py-px rounded text-[7px] font-bold uppercase ${c.bgSubtle} border ${c.borderSubtle} ${textMuted}`}>
                                                    {wf.category}
                                                </span>
                                            )}
                                            {wf.user?.displayName && (
                                                <span className={`text-[8px] ${textMuted}`}>by {wf.user.displayName}</span>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* ═══════ ROW 4: Creation Tools (with unique colors) ═══════ */}
            <section data-tour="dashboard-tools">
                <SectionHeader icon={<Wand2 className="w-4 h-4" />} label="CREATE" theme={theme} glowColor={c.glowColor} />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {creationTools.map((tool, i) => {
                        const Icon = tool.icon;
                        return (
                            <button key={i} onClick={() => onNavigate(tool.mode)} className={`${cardClass} p-4 text-left group hover:-translate-y-1`}>
                                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${tool.color} flex items-center justify-center mb-3 shadow-lg group-hover:scale-110 transition-all border border-white/10`}>
                                    <Icon className="w-5 h-5 text-white" />
                                </div>
                                <div className={`text-sm font-semibold ${textPrimary} mb-0.5`}>{tool.label}</div>
                                <div className={`text-[10px] ${textMuted}`}>{tool.desc}</div>
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* ═══════ ROW 5: Analytics & Data Visualization ═══════ */}
            {analytics && (() => {
                const CHART_COLORS = ['#a855f7', '#ec4899', '#06b6d4', '#10b981', '#f59e0b', '#8b5cf6'];
                const featuresByCount = [...analytics.featureBreakdown].sort((a, b) => b.count - a.count);
                const modelsByCount = [...(analytics.modelBreakdown || [])].sort((a, b) => b.count - a.count);
                // Weekly totals summed from the daily generation counts (week starts Sunday).
                const weeklyMap = new Map<string, number>();
                for (const d of analytics.dailyUsage) {
                    const date = new Date(d.date + 'T00:00:00Z');
                    date.setUTCDate(date.getUTCDate() - date.getUTCDay());
                    const key = date.toISOString().split('T')[0];
                    weeklyMap.set(key, (weeklyMap.get(key) || 0) + (d.generations ?? 0));
                }
                const weeklyGenerations = Array.from(weeklyMap.entries())
                    .map(([week, generations]) => ({ week, generations }))
                    .sort((a, b) => a.week.localeCompare(b.week));
                const ChartTooltipContent = ({ active, payload, label }: any) => {
                    if (!active || !payload?.length) return null;
                    return (
                        <div className="rounded-xl border border-white/10 bg-neutral-900/95 backdrop-blur-xl px-3 py-2 shadow-2xl text-xs">
                            <p className="text-neutral-400 mb-1">{label}</p>
                            {payload.map((e: any, i: number) => (
                                <div key={i} className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full" style={{ background: e.color }} />
                                    <span className="text-neutral-300">{e.name}:</span>
                                    <span className="font-bold text-white">{typeof e.value === 'number' ? e.value.toLocaleString() : e.value}</span>
                                </div>
                            ))}
                        </div>
                    );
                };

                return (
                <div className="space-y-4">
                    {/* Usage Area Chart */}
                    <div className={`${cardClass} p-5`}>
                        <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2">
                                <div className={`p-1.5 rounded-lg bg-gradient-to-br ${c.btnGrad} bg-opacity-15`}>
                                    <BarChart3 className="w-4 h-4 text-white" />
                                </div>
                                <span className={labelClass}>DAILY ACTIVITY (30 DAYS)</span>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className={`text-[10px] font-mono ${textMuted}`}>{analytics.summary.rangeGenerations || 0} gens</span>
                            </div>
                        </div>
                        <ResponsiveContainer width="100%" height={160}>
                            <AreaChart data={analytics.dailyUsage} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                                <defs>
                                    <linearGradient id="userGenGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.3} />
                                        <stop offset="100%" stopColor="#06b6d4" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
                                <XAxis dataKey="date" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={(v: string) => v?.slice(5) || v} />
                                <YAxis allowDecimals={false} tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 9 }} axisLine={false} tickLine={false} />
                                <Tooltip content={<ChartTooltipContent />} />
                                <Area type="monotone" dataKey="generations" name="Generations" stroke="#06b6d4" strokeWidth={2} fill="url(#userGenGrad)" isAnimationActive animationDuration={1200} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {/* Generation Types Donut */}
                        {analytics.generationTypes?.length > 0 && (
                            <div className={`${cardClass} p-5`}>
                                <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />
                                <div className="flex items-center gap-2 mb-3">
                                    <div className={`p-1.5 rounded-lg bg-gradient-to-br ${c.btnGrad} bg-opacity-15`}>
                                        <PieChart className="w-4 h-4 text-white" />
                                    </div>
                                    <span className={labelClass}>GENERATION TYPES</span>
                                </div>
                                <ResponsiveContainer width="100%" height={160}>
                                    <RechartsPie>
                                        <Pie
                                            data={analytics.generationTypes.map((t: any) => ({ name: t.name, value: t.count }))}
                                            cx="50%" cy="50%" innerRadius={40} outerRadius={65} paddingAngle={3} dataKey="value"
                                            isAnimationActive animationDuration={1200}
                                        >
                                            {analytics.generationTypes.map((_: any, i: number) => (
                                                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} stroke="transparent" />
                                            ))}
                                        </Pie>
                                        <Tooltip content={<ChartTooltipContent />} />
                                        <Legend iconType="circle" iconSize={8} formatter={(v: string) => <span className="text-[10px] text-neutral-400 ml-1 capitalize">{v}</span>} />
                                    </RechartsPie>
                                </ResponsiveContainer>
                            </div>
                        )}

                        {/* Feature Breakdown */}
                        <div className={`${cardClass} p-5`}>
                            <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />
                            <div className="flex items-center gap-2 mb-3">
                                <div className={`p-1.5 rounded-lg bg-gradient-to-br ${c.btnGrad} bg-opacity-15`}>
                                    <Activity className="w-4 h-4 text-white" />
                                </div>
                                <span className={labelClass}>BY FEATURE</span>
                            </div>
                            <div className="space-y-2">
                                {(featuresByCount.length > 0 ? featuresByCount.slice(0, 5) : [{ name: 'No data', count: 0 }]).map((f, i) => {
                                    const maxCount = featuresByCount[0]?.count || 1;
                                    const pct = (f.count / maxCount) * 100;
                                    return (
                                        <div key={i}>
                                            <div className="flex items-center justify-between mb-1">
                                                <span className={`text-[11px] font-medium ${textPrimary} capitalize`}>{f.name}</span>
                                                <span className={`text-[10px] font-mono ${textMuted}`}>{f.count}x</span>
                                            </div>
                                            <div className={`h-1.5 rounded-full ${c.barBg}`}>
                                                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(pct, 3)}%`, background: CHART_COLORS[i % CHART_COLORS.length] }} />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Model Usage */}
                        {modelsByCount.length > 0 && (
                            <div className={`${cardClass} p-5`}>
                                <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />
                                <div className="flex items-center gap-2 mb-3">
                                    <div className={`p-1.5 rounded-lg bg-gradient-to-br ${c.btnGrad} bg-opacity-15`}>
                                        <Cpu className="w-4 h-4 text-white" />
                                    </div>
                                    <span className={labelClass}>TOP MODELS</span>
                                </div>
                                <div className="space-y-2">
                                    {modelsByCount.slice(0, 5).map((m, i) => (
                                        <div key={i} className="flex items-center gap-2">
                                            <span className={`text-[10px] font-mono w-3 ${textMuted}`}>{i + 1}</span>
                                            <div className="flex-1 min-w-0">
                                                <span className={`text-[11px] font-medium ${textPrimary} truncate block`}>{m.name}</span>
                                            </div>
                                            <span className={`text-[10px] font-mono ${c.accent}`}>{m.count}x</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Weekly Trend */}
                    {weeklyGenerations.length > 1 && (
                        <div className={`${cardClass} p-5`}>
                            <div className={`absolute inset-x-0 top-0 h-px ${shineLine}`} />
                            <div className="flex items-center gap-2 mb-3">
                                <div className={`p-1.5 rounded-lg bg-gradient-to-br ${c.btnGrad} bg-opacity-15`}>
                                    <TrendingUp className="w-4 h-4 text-white" />
                                </div>
                                <span className={labelClass}>WEEKLY TREND</span>
                            </div>
                            <ResponsiveContainer width="100%" height={100}>
                                <BarChart data={weeklyGenerations} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                                    <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
                                    <XAxis dataKey="week" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={(v: string) => v?.slice(5) || v} />
                                    <YAxis allowDecimals={false} tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 9 }} axisLine={false} tickLine={false} />
                                    <Tooltip content={<ChartTooltipContent />} />
                                    <Bar dataKey="generations" name="Generations" fill="#a855f7" radius={[4, 4, 0, 0]} isAnimationActive animationDuration={1000} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>
                );
            })()}

            {/* ═══════ ROW 6: Recent + Community (wider) ═══════ */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
                {/* Recent Creations — wider */}
                <section data-tour="dashboard-recent" className="lg:col-span-3">
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                            <Clock className={`w-4 h-4 ${c.icon}`} />
                            <span className={labelClass}>RECENT CREATIONS</span>
                        </div>
                        <button onClick={() => onNavigate(AppMode.HISTORY)} className={`text-[10px] uppercase tracking-widest ${c.accent} hover:opacity-80 flex items-center gap-1 transition-colors`}>
                            View All <ChevronRight className="w-3 h-3" />
                        </button>
                    </div>
                    <div className={cardClass}>
                        {isLoading ? (
                            <div className="p-8 text-center">
                                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${c.btnGrad} bg-opacity-10 flex items-center justify-center mx-auto mb-3 animate-pulse`}>
                                    <ImageIcon className="w-5 h-5 text-white/50" />
                                </div>
                                <p className={`text-sm ${textMuted}`}>Loading...</p>
                            </div>
                        ) : recentGenerations.length > 0 ? (
                            <div className="grid grid-cols-4 md:grid-cols-6 gap-1 p-1">
                                {recentGenerations.slice(0, 12).map((gen, i) => (
                                    <div key={gen.id || i} className="relative aspect-square rounded-xl overflow-hidden group cursor-pointer bg-white/[0.03]">
                                        <img
                                            src={gen.imageUrl || '/placeholder.png'}
                                            alt=""
                                            loading={i < 6 ? 'eager' : 'lazy'}
                                            decoding="async"
                                            // @ts-expect-error - fetchpriority is a valid html attribute
                                            fetchpriority={i < 4 ? 'high' : 'auto'}
                                            className="w-full h-full object-cover opacity-0 transition-[opacity,transform] duration-500 group-hover:scale-105"
                                            onLoad={(e) => { e.currentTarget.style.opacity = '1'; }}
                                            onError={(e) => { e.currentTarget.style.opacity = '1'; }}
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                                            <div className="absolute bottom-1.5 left-1.5 right-1.5">
                                                <p className="text-[8px] text-white/80 line-clamp-2">{gen.prompt}</p>
                                            </div>
                                        </div>
                                        {gen.type === 'video' && <div className="absolute top-1.5 right-1.5 p-0.5 rounded bg-black/50"><Play className="w-2.5 h-2.5 text-white" /></div>}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-8 text-center">
                                <p className={`text-sm ${textMuted} mb-2`}>No creations yet</p>
                                <button onClick={() => onNavigate(AppMode.GENERATE)} className={`text-xs ${c.accent} hover:opacity-80`}>Create your first image →</button>
                            </div>
                        )}
                    </div>
                </section>

                {/* Community — narrower */}
                <section className="lg:col-span-2">
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                            <Users className={`w-4 h-4 ${c.icon}`} />
                            <span className={labelClass}>COMMUNITY</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                            </span>
                            <span className="text-[9px] uppercase tracking-widest text-emerald-400/70">LIVE</span>
                        </div>
                    </div>
                    <div className={cardClass}>
                        {communityImages.length > 0 ? (
                            <div className="grid grid-cols-2 gap-1 p-1">
                                {communityImages.slice(0, 6).map((img, i) => (
                                    <div key={img.id || i} className="relative aspect-square rounded-xl overflow-hidden group cursor-pointer bg-white/[0.03]">
                                        <img
                                            src={img.imageUrl || '/placeholder.png'}
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            className="w-full h-full object-cover opacity-0 transition-[opacity,transform] duration-500 group-hover:scale-105"
                                            onLoad={(e) => { e.currentTarget.style.opacity = '1'; }}
                                            onError={(e) => { e.currentTarget.style.opacity = '1'; }}
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                                            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
                                                <span className="text-[10px] text-white/60">@{img.author}</span>
                                                <span className="flex items-center gap-1 text-[10px] text-white/60"><Heart className="w-3 h-3" /> {img.likes}</span>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-8 text-center"><p className={`text-sm ${textMuted}`}>No community images yet</p></div>
                        )}
                    </div>
                </section>
            </div>

            {/* ═══════ ROW 7: Quick Links + Scheduled ═══════ */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                    <SectionHeader icon={<Activity className="w-4 h-4" />} label="QUICK ACCESS" theme={theme} glowColor={c.glowColor} />
                    <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                        {quickLinks.map((action, i) => {
                            const Icon = action.icon;
                            return (
                                <button key={i} onClick={() => onNavigate(action.mode)} className={`${cardClass} flex flex-col items-center gap-2 p-3 group hover:-translate-y-0.5`}>
                                    <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${c.btnGrad} flex items-center justify-center group-hover:scale-110 transition-transform border border-white/10`}>
                                        <Icon className="w-4 h-4 text-white" />
                                    </div>
                                    <span className={`text-[10px] font-medium ${textMuted}`}>{action.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div>
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                            <Calendar className={`w-4 h-4 ${c.icon}`} />
                            <span className={labelClass}>SCHEDULED</span>
                        </div>
                        {scheduledWorkflows.length > 0 && (
                            <button onClick={() => onNavigate(AppMode.SCHEDULED)} className={`text-[10px] uppercase tracking-widest ${c.accent} hover:opacity-80 flex items-center gap-1`}>
                                All <ChevronRight className="w-3 h-3" />
                            </button>
                        )}
                    </div>
                    {scheduledWorkflows.length > 0 ? (
                        <div className="space-y-2">
                            {scheduledWorkflows.slice(0, 3).map((wf, i) => (
                                <div key={wf.id || i} className={`${cardClass} flex items-center gap-3 p-3`}>
                                    <div className={`p-1.5 rounded-lg bg-gradient-to-br ${c.btnGrad} bg-opacity-15`}>
                                        <Clock className="w-3.5 h-3.5 text-white" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-xs font-medium ${textPrimary} truncate`}>{wf.name}</p>
                                        <p className={`text-[10px] ${textMuted} font-mono`}>{wf.scheduledAt}</p>
                                    </div>
                                    <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase ${
                                        wf.status === 'completed' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' :
                                        wf.status === 'running' ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20' :
                                        `${c.bgSubtle} ${textMuted} border ${c.borderSubtle}`
                                    }`}>{wf.status}</span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className={`${cardClass} p-6 text-center`}>
                            <p className={`text-xs ${textMuted}`}>No scheduled workflows</p>
                        </div>
                    )}
                </div>
            </div>

            {/* Social Proof Toasts (fixed position) */}
            <SocialProofToasts />
        </div>
    );
}

// ── Sub-components ───────────────────────────────────────────

function SectionHeader({ icon, label, theme, glowColor }: { icon: React.ReactNode; label: string; theme: Theme; glowColor: string }) {
    const u = theme.uiColors;
    return (
        <div className="flex items-center gap-4 mb-4">
            <div className="h-px flex-1" style={{ backgroundImage: `linear-gradient(to right, transparent, ${glowColor}0.12), transparent)` }} />
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border ${theme.isLight ? 'bg-white/60 border-black/[0.06]' : 'bg-white/[0.03] border-white/[0.06]'}`}>
                <span className={u.icon}>{icon}</span>
                <span className={`text-[9px] uppercase tracking-[0.15em] font-semibold ${theme.isLight ? 'text-slate-400' : 'text-white/40'}`}>{label}</span>
            </div>
            <div className="h-px flex-1" style={{ backgroundImage: `linear-gradient(to right, transparent, ${glowColor}0.12), transparent)` }} />
        </div>
    );
}

export default DashboardView;
