'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ChevronRight, Check, Lock, Sparkles, Zap, Gift, Play,
    Image as ImageIcon, Video, Bot, Layers, Settings, Download,
    Wand2, ArrowRight, Crown, Star, Film, Award, Trophy,
    LayoutDashboard, BookOpen, Cpu, GitBranch, Sliders, Type,
    Target, Flame, ChevronDown, PenTool, Mouse,
} from 'lucide-react';
import { AppMode } from '@/types';
import { onOnboardingComplete } from '@/lib/onboarding-events';
import { STEP_TOURS, useWalkthrough } from '@/components/Walkthrough';

// ── Course & Step Definitions (shared with OnboardingCourses) ──

interface CourseStep {
    id: string;
    title: string;
    description: string;
    action: string;
    icon: React.ElementType;
    navigateTo?: AppMode;
    tip?: string;
}

interface Course {
    id: string;
    title: string;
    subtitle: string;
    icon: React.ElementType;
    gradient: string;
    glowColor: string;
    steps: CourseStep[];
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    estimatedTime: string;
}

const COURSES: Course[] = [
    {
        id: 'getting-started',
        title: 'Getting Started',
        subtitle: 'Learn the basics and make your first creation',
        icon: LayoutDashboard,
        gradient: 'from-emerald-500 to-teal-500',
        glowColor: 'rgba(16,185,129,0.15)',
        difficulty: 'Beginner',
        estimatedTime: '5 min',
        steps: [
            { id: 'explore-dashboard', title: 'Explore Your Dashboard', description: 'Your dashboard shows recent creations, your AI keys, and quick-launch tools. Take a look around to get oriented.', action: 'Open Dashboard', icon: LayoutDashboard, navigateTo: AppMode.DASHBOARD, tip: 'Your dashboard updates in real-time as you create. Pin your favorite tools for quick access.' },
            { id: 'first-generation', title: 'Create Your First Image', description: 'Type any prompt and hit Generate. Try something simple like "a sunset over mountains" to see the magic happen.', action: 'Go to Image Studio', icon: ImageIcon, navigateTo: AppMode.GENERATE, tip: 'Detailed prompts get better results. Include style, lighting, and mood for professional-quality output.' },
            { id: 'download-creation', title: 'Download a Creation', description: 'After generating an image, click the download button to save it. Your creations are yours to keep.', action: 'View Your History', icon: Download, navigateTo: AppMode.HISTORY, tip: 'All your creations are saved in History. You can re-download, remix, or share them anytime.' },
            { id: 'explore-settings', title: 'Personalize Your Experience', description: 'Set your display name, avatar, and choose a theme that matches your style.', action: 'Open Settings', icon: Settings, navigateTo: AppMode.SETTINGS, tip: 'Your theme affects the entire app. Try "Aurora" or "Sunset" for a fresh look.' },
        ],
    },
    {
        id: 'image-generation',
        title: 'Image Generation Mastery',
        subtitle: 'Master prompts, models, and settings for stunning results',
        icon: ImageIcon,
        gradient: 'from-violet-500 to-purple-600',
        glowColor: 'rgba(139,92,246,0.15)',
        difficulty: 'Beginner',
        estimatedTime: '8 min',
        steps: [
            { id: 'choose-model', title: 'Choose an AI Model', description: 'FlyPic offers 50+ AI models. Each has strengths — FLUX for photorealism, Recraft for illustration.', action: 'Browse Models', icon: Cpu, navigateTo: AppMode.GENERATE, tip: 'FLUX Schnell is fastest. FLUX Pro gives the highest quality.' },
            { id: 'write-prompt', title: 'Write an Advanced Prompt', description: 'Great prompts include subject, style, lighting, camera angle, and mood.', action: 'Try a Prompt', icon: Type, navigateTo: AppMode.GENERATE, tip: 'Use the Prompt Library for inspiration.' },
            { id: 'adjust-settings', title: 'Adjust Quality & Count', description: 'Change resolution, aspect ratio, and batch count. Generate up to 4 images at once.', action: 'Explore Settings', icon: Sliders, navigateTo: AppMode.GENERATE, tip: 'Standard is great for quick drafts. Switch to HD (2K) or Ultra (4K) for final output.' },
            { id: 'use-enhance', title: 'Use Prompt Enhancement', description: 'Toggle "Enhance Prompt" to let AI expand your simple prompt into a detailed version.', action: 'Try Enhance', icon: Wand2, navigateTo: AppMode.GENERATE, tip: 'Enhancement works best with short, conceptual prompts.' },
        ],
    },
    {
        id: 'canvas-studio',
        title: 'Canvas Studio',
        subtitle: 'Compose, layer, and edit like a pro designer',
        icon: Layers,
        gradient: 'from-cyan-500 to-blue-500',
        glowColor: 'rgba(6,182,212,0.15)',
        difficulty: 'Intermediate',
        estimatedTime: '10 min',
        steps: [
            { id: 'open-canvas', title: 'Open the Canvas', description: 'Canvas is your infinite workspace for composing designs.', action: 'Launch Canvas', icon: Layers, navigateTo: AppMode.CANVAS, tip: 'Canvas auto-saves your work.' },
            { id: 'add-element', title: 'Add an Element', description: 'Click shape tools to add rectangles, ellipses, or lines to your canvas.', action: 'Open Canvas', icon: PenTool, navigateTo: AppMode.CANVAS, tip: 'You can generate images directly inside Canvas.' },
            { id: 'use-layers', title: 'Work with Layers', description: 'Use the select tool to interact with elements. Reorder and manage layers.', action: 'Open Canvas', icon: Layers, navigateTo: AppMode.CANVAS, tip: 'Hold Shift to select multiple layers.' },
        ],
    },
    {
        id: 'design-agent',
        title: 'Design Agent',
        subtitle: 'Your AI creative partner that builds for you',
        icon: Bot,
        gradient: 'from-pink-500 to-rose-500',
        glowColor: 'rgba(236,72,153,0.15)',
        difficulty: 'Beginner',
        estimatedTime: '5 min',
        steps: [
            { id: 'open-agent', title: 'Meet Your Design Agent', description: 'The Design Agent creates designs conversationally. Just tell it what you need.', action: 'Open Design Agent', icon: Bot, navigateTo: AppMode.DESIGN_AGENT, tip: 'The agent remembers your brand preferences.' },
            { id: 'send-message', title: 'Give It a Task', description: 'Try: "Create a social media post for a coffee shop promotion".', action: 'Chat with Agent', icon: Type, navigateTo: AppMode.DESIGN_AGENT, tip: 'Attach reference images for style matching.' },
            { id: 'apply-design', title: 'Use & Iterate', description: 'Review output, ask for changes, then download when perfect.', action: 'Open Design Agent', icon: Sparkles, navigateTo: AppMode.DESIGN_AGENT, tip: 'The agent learns from your feedback.' },
        ],
    },
    {
        id: 'workflows-builder',
        title: 'Workflows & Builder',
        subtitle: 'Automate multi-step creative pipelines',
        icon: GitBranch,
        gradient: 'from-amber-500 to-orange-500',
        glowColor: 'rgba(245,158,11,0.15)',
        difficulty: 'Advanced',
        estimatedTime: '12 min',
        steps: [
            { id: 'browse-templates', title: 'Browse Workflow Templates', description: 'Explore pre-built workflows — batch generation, style transfer, content pipelines.', action: 'Browse Workflows', icon: BookOpen, navigateTo: AppMode.WORKFLOWS, tip: 'Templates are one-click to use.' },
            { id: 'run-workflow', title: 'Run a Workflow', description: 'Pick any workflow and hit Run. Watch it chain multiple AI operations.', action: 'View Workflows', icon: Play, navigateTo: AppMode.WORKFLOWS, tip: 'Schedule workflows to run on a timer.' },
            { id: 'create-workflow', title: 'Build Your Own Workflow', description: 'Open the visual Builder to connect nodes and create your own automation.', action: 'Open Builder', icon: GitBranch, navigateTo: AppMode.BUILDER, tip: 'Start simple — connect Prompt, Generate, and Output nodes.' },
        ],
    },
    {
        id: 'video-creation',
        title: 'Video Creation',
        subtitle: 'Generate AI videos from text or images',
        icon: Film,
        gradient: 'from-rose-500 to-red-500',
        glowColor: 'rgba(244,63,94,0.15)',
        difficulty: 'Intermediate',
        estimatedTime: '8 min',
        steps: [
            { id: 'choose-video-model', title: 'Explore Video Models', description: 'Kling, Wan, Luma Ray and more. Each has different strengths for motion and style.', action: 'Open Video Studio', icon: Film, navigateTo: AppMode.VIDEO, tip: 'Wan 2.1 is great for quick clips. Kling produces the most cinematic results.' },
            { id: 'generate-video', title: 'Generate Your First Video', description: 'Enter a scene prompt with motion and hit generate.', action: 'Create a Video', icon: Video, navigateTo: AppMode.VIDEO, tip: 'Start with 3-5 second clips to experiment.' },
        ],
    },
];

// ── Types ────────────────────────────────────────────────

interface CourseProgress {
    completedSteps: string[];
    /** Legacy field from the server — always 0 now (credits are retired). */
    creditsAwarded?: number;
    completedAt?: string;
}

interface OnboardingProgress {
    courses: Record<string, CourseProgress>;
}

interface GuidedCoursesPageProps {
    onNavigate: (mode: AppMode) => void;
}

// ── Difficulty badge colors ──────────────────────────────

const difficultyColors: Record<string, string> = {
    Beginner: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    Intermediate: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    Advanced: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
};

// ══════════════════════════════════════════════════════════
// COMPONENT
// ══════════════════════════════════════════════════════════

export function GuidedCoursesPage({ onNavigate }: GuidedCoursesPageProps) {
    const [progress, setProgress] = useState<OnboardingProgress>({ courses: {} });
    const [loaded, setLoaded] = useState(false);
    const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
    const [rewardPopup, setRewardPopup] = useState<{ stepTitle: string } | null>(null);

    let walkthrough: ReturnType<typeof useWalkthrough> | null = null;
    try { walkthrough = useWalkthrough(); } catch {}

    // Fetch progress
    useEffect(() => {
        fetch('/api/user/onboarding')
            .then(r => r.ok ? r.json() : null)
            .then(data => { if (data?.progress) setProgress(data.progress); setLoaded(true); })
            .catch(() => setLoaded(true));
    }, []);

    // Listen for completions
    const markStepDone = useCallback(async (courseId: string, stepId: string) => {
        const course = COURSES.find(c => c.id === courseId);
        const step = course?.steps.find(s => s.id === stepId);
        if (!course || !step) return;
        const cp = progress.courses[courseId];
        if (cp?.completedSteps?.includes(stepId)) return;

        try {
            const res = await fetch('/api/user/onboarding', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ courseId, stepId }),
            });
            const data = await res.json();
            if (data.success || data.alreadyCompleted) {
                setProgress(data.progress);
                if (data.success && !data.alreadyCompleted) {
                    setRewardPopup({ stepTitle: step.title });
                    setTimeout(() => setRewardPopup(null), 3500);
                }
            }
        } catch (e) { console.error('Onboarding step error:', e); }
    }, [progress]);

    useEffect(() => {
        const unsub = onOnboardingComplete(({ courseId, stepId }) => { markStepDone(courseId, stepId); });
        return unsub;
    }, [markStepDone]);

    const startStep = useCallback((course: Course, step: CourseStep) => {
        if (step.navigateTo) onNavigate(step.navigateTo);
        const tourKey = `${course.id}:${step.id}`;
        const tour = walkthrough?.getTour?.(tourKey) || STEP_TOURS[tourKey];
        if (tour && walkthrough) {
            setTimeout(() => { walkthrough!.startTourIfNew(tour); }, 1000);
        }
    }, [onNavigate, walkthrough]);

    // ── Stats ────────────────────────────────────────────

    const totalStepsCompleted = Object.values(progress.courses).reduce((s, c) => s + (c.completedSteps?.length || 0), 0);
    const totalSteps = COURSES.reduce((s, c) => s + c.steps.length, 0);
    const coursesCompleted = COURSES.filter(c => progress.courses[c.id]?.completedAt).length;

    if (!loaded) return (
        <div className="flex items-center justify-center min-h-[60vh]">
            <div className="w-8 h-8 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
        </div>
    );

    const active = selectedCourse ? COURSES.find(c => c.id === selectedCourse) : null;

    return (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
            {/* ═══ Step Complete Toast ═══ */}
            <AnimatePresence>
                {rewardPopup && (
                    <motion.div
                        initial={{ opacity: 0, y: 30, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -20, scale: 0.95 }}
                        className="fixed top-6 left-1/2 -translate-x-1/2 z-[90]"
                    >
                        <div className="flex items-center gap-3 px-6 py-4 rounded-2xl backdrop-blur-2xl"
                            style={{ background: 'linear-gradient(135deg, rgba(16,185,129,0.15), rgba(6,182,212,0.08))', border: '1px solid rgba(16,185,129,0.25)', boxShadow: '0 12px 40px -8px rgba(16,185,129,0.25)' }}>
                            <Zap className="w-5 h-5 text-emerald-400" />
                            <div>
                                <p className="text-sm font-bold text-emerald-300">Step complete!</p>
                                <p className="text-[11px] text-emerald-400/60">{rewardPopup.stepTitle}</p>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ═══ Hero Header ═══ */}
            <div className="relative overflow-hidden rounded-3xl p-8 sm:p-10" style={{
                background: 'linear-gradient(135deg, rgba(139,92,246,0.08), rgba(6,182,212,0.04), rgba(16,185,129,0.03))',
                border: '1px solid rgba(255,255,255,0.06)',
            }}>
                <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-violet-500/30 to-transparent" />
                <div className="absolute -top-32 -right-32 w-64 h-64 rounded-full blur-[100px] bg-violet-500/10 pointer-events-none" />
                <div className="absolute -bottom-32 -left-32 w-64 h-64 rounded-full blur-[100px] bg-cyan-500/8 pointer-events-none" />

                <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                    <div>
                        <div className="flex items-center gap-3 mb-3">
                            <div className="p-2.5 rounded-2xl bg-gradient-to-br from-violet-500/20 to-purple-600/20 border border-violet-500/20">
                                <BookOpen className="w-6 h-6 text-violet-400" />
                            </div>
                            <div>
                                <h1 className="text-2xl font-bold text-white">Learning Center</h1>
                                <p className="text-sm text-neutral-400">Master FlyPic one short course at a time</p>
                            </div>
                        </div>
                    </div>

                    {/* Stats cards */}
                    <div className="flex items-center gap-4">
                        <div className="text-center px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                            <div className="text-xl font-black text-white tabular-nums">{totalStepsCompleted}<span className="text-neutral-600 font-normal text-sm">/{totalSteps}</span></div>
                            <p className="text-[10px] text-neutral-500 font-medium">Steps Done</p>
                        </div>
                        <div className="text-center px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                            <div className="text-xl font-black text-violet-400 tabular-nums">{coursesCompleted}<span className="text-violet-700 font-normal text-sm">/{COURSES.length}</span></div>
                            <p className="text-[10px] text-neutral-500 font-medium">Courses</p>
                        </div>
                    </div>
                </div>

                {/* Progress bar */}
                <div className="mt-6">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-neutral-500">Overall Progress</span>
                        <span className="text-xs font-bold text-white">{Math.round((totalStepsCompleted / totalSteps) * 100)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/[0.04] overflow-hidden">
                        <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-500 to-emerald-500"
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.max((totalStepsCompleted / totalSteps) * 100, 2)}%` }}
                            transition={{ duration: 1, ease: 'easeOut' }}
                        />
                    </div>
                </div>
            </div>

            {/* ═══ Course Grid / Detail View ═══ */}
            <AnimatePresence mode="wait">
                {!active ? (
                    /* ── Grid view ── */
                    <motion.div
                        key="grid"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                    >
                        {COURSES.map((course, idx) => {
                            const cp = progress.courses[course.id];
                            const completed = cp?.completedSteps?.length || 0;
                            const total = course.steps.length;
                            const isDone = !!cp?.completedAt;
                            const isLocked = idx > 0 && !progress.courses[COURSES[idx - 1].id]?.completedAt;
                            const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
                            const Icon = course.icon;

                            return (
                                <motion.button
                                    key={course.id}
                                    onClick={() => !isLocked && setSelectedCourse(course.id)}
                                    disabled={isLocked}
                                    whileHover={!isLocked ? { scale: 1.02, y: -2 } : undefined}
                                    whileTap={!isLocked ? { scale: 0.98 } : undefined}
                                    className={`relative text-left rounded-2xl overflow-hidden transition-all group ${isLocked ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                                    style={{
                                        background: isDone
                                            ? 'linear-gradient(135deg, rgba(16,185,129,0.06), rgba(16,185,129,0.02))'
                                            : 'linear-gradient(135deg, rgba(255,255,255,0.03), rgba(255,255,255,0.01))',
                                        border: isDone ? '1px solid rgba(16,185,129,0.15)' : '1px solid rgba(255,255,255,0.06)',
                                    }}
                                >
                                    {/* Glow on hover */}
                                    {!isLocked && (
                                        <div className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
                                            style={{ background: `radial-gradient(ellipse at center, ${course.glowColor}, transparent 70%)` }} />
                                    )}
                                    <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />

                                    <div className="relative p-5">
                                        {/* Header */}
                                        <div className="flex items-start justify-between mb-4">
                                            <div className={`p-2.5 rounded-xl bg-gradient-to-br ${course.gradient} bg-opacity-15`} style={{ background: course.glowColor }}>
                                                {isLocked ? <Lock className="w-5 h-5 text-neutral-400" /> :
                                                 isDone ? <Check className="w-5 h-5 text-emerald-400" /> :
                                                 <Icon className="w-5 h-5 text-white" />}
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-md border ${difficultyColors[course.difficulty]}`}>
                                                    {course.difficulty}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Title */}
                                        <h3 className="text-base font-bold text-white mb-1">{course.title}</h3>
                                        <p className="text-xs text-neutral-500 mb-4 line-clamp-2">{course.subtitle}</p>

                                        {/* Meta */}
                                        <div className="flex items-center gap-3 mb-3 text-[10px] text-neutral-500">
                                            <span className="flex items-center gap-1"><Target className="w-3 h-3" />{total} steps</span>
                                            <span className="flex items-center gap-1"><Flame className="w-3 h-3" />{course.estimatedTime}</span>
                                        </div>

                                        {/* Progress */}
                                        <div className="flex items-center gap-2">
                                            <div className="flex-1 h-1.5 rounded-full bg-white/[0.04] overflow-hidden">
                                                <div className={`h-full rounded-full transition-all duration-500 ${isDone ? 'bg-emerald-500' : `bg-gradient-to-r ${course.gradient}`}`} style={{ width: `${Math.max(pct, isLocked ? 0 : 3)}%` }} />
                                            </div>
                                            <span className="text-[10px] font-bold text-neutral-400 tabular-nums">{pct}%</span>
                                        </div>

                                        {isDone && (
                                            <div className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-emerald-400">
                                                <Trophy className="w-3 h-3" /> Course Completed
                                            </div>
                                        )}
                                    </div>
                                </motion.button>
                            );
                        })}
                    </motion.div>
                ) : (
                    /* ── Course Detail View ── */
                    <motion.div
                        key={`detail-${active.id}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                    >
                        {/* Back button */}
                        <button onClick={() => setSelectedCourse(null)}
                            className="flex items-center gap-1.5 text-xs text-neutral-500 hover:text-white transition-colors mb-5">
                            <ChevronRight className="w-3 h-3 rotate-180" /> Back to All Courses
                        </button>

                        {/* Course header card */}
                        <div className="rounded-2xl overflow-hidden mb-6" style={{
                            background: `linear-gradient(135deg, ${active.glowColor}, rgba(255,255,255,0.02))`,
                            border: '1px solid rgba(255,255,255,0.06)',
                        }}>
                            <div className="p-6 sm:p-8">
                                <div className="flex items-start gap-4 mb-4">
                                    <div className={`p-3 rounded-2xl bg-gradient-to-br ${active.gradient}`}>
                                        <active.icon className="w-7 h-7 text-white" />
                                    </div>
                                    <div className="flex-1">
                                        <h2 className="text-xl font-bold text-white mb-1">{active.title}</h2>
                                        <p className="text-sm text-neutral-400">{active.subtitle}</p>
                                        <div className="flex items-center gap-3 mt-2">
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${difficultyColors[active.difficulty]}`}>{active.difficulty}</span>
                                            <span className="text-[10px] text-neutral-500 flex items-center gap-1"><Flame className="w-3 h-3" />{active.estimatedTime}</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Course progress */}
                                {(() => {
                                    const cp = progress.courses[active.id];
                                    const completed = cp?.completedSteps?.length || 0;
                                    const pct = Math.round((completed / active.steps.length) * 100);
                                    return (
                                        <div>
                                            <div className="flex items-center justify-between mb-1.5">
                                                <span className="text-xs text-neutral-500">{completed}/{active.steps.length} steps completed</span>
                                                <span className="text-xs font-bold text-white">{pct}%</span>
                                            </div>
                                            <div className="h-2 rounded-full bg-white/[0.04] overflow-hidden">
                                                <motion.div
                                                    className={`h-full rounded-full bg-gradient-to-r ${active.gradient}`}
                                                    initial={{ width: 0 }}
                                                    animate={{ width: `${Math.max(pct, 3)}%` }}
                                                    transition={{ duration: 0.8 }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>

                        {/* Steps list */}
                        <div className="space-y-3">
                            {active.steps.map((step, stepIdx) => {
                                const cp = progress.courses[active.id];
                                const isDone = cp?.completedSteps?.includes(step.id);
                                const isActive = !isDone && stepIdx <= (cp?.completedSteps?.length || 0);
                                const StepIcon = step.icon;
                                const tourKey = `${active.id}:${step.id}`;
                                const hasTour = !!STEP_TOURS[tourKey];

                                return (
                                    <motion.div
                                        key={step.id}
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: stepIdx * 0.05 }}
                                        className={`relative rounded-2xl overflow-hidden transition-all ${
                                            isDone ? 'bg-emerald-500/[0.03] border border-emerald-500/10' :
                                            isActive ? 'bg-white/[0.03] border border-white/[0.08]' :
                                            'bg-white/[0.01] border border-white/[0.04] opacity-50'
                                        }`}
                                    >
                                        <div className="p-5 sm:p-6">
                                            <div className="flex items-start gap-4">
                                                {/* Step number / check */}
                                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                                                    isDone ? 'bg-emerald-500/15 border border-emerald-500/20' :
                                                    isActive ? `bg-gradient-to-br ${active.gradient} bg-opacity-15 border border-white/[0.08]` :
                                                    'bg-white/[0.03] border border-white/[0.06]'
                                                }`}>
                                                    {isDone ? (
                                                        <Check className="w-5 h-5 text-emerald-400" />
                                                    ) : (
                                                        <span className={`text-sm font-bold ${isActive ? 'text-white' : 'text-neutral-600'}`}>{stepIdx + 1}</span>
                                                    )}
                                                </div>

                                                {/* Content */}
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <StepIcon className={`w-4 h-4 ${isDone ? 'text-emerald-400' : isActive ? 'text-white' : 'text-neutral-600'}`} />
                                                        <h3 className={`text-sm font-semibold ${isDone ? 'text-emerald-300' : isActive ? 'text-white' : 'text-neutral-500'}`}>{step.title}</h3>
                                                        {hasTour && (
                                                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-400 border border-violet-500/20">
                                                                Guided
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className={`text-xs leading-relaxed mb-3 ${isDone ? 'text-emerald-400/50' : isActive ? 'text-neutral-400' : 'text-neutral-600'}`}>
                                                        {step.description}
                                                    </p>

                                                    {/* Tip (shown after completion) */}
                                                    {isDone && step.tip && (
                                                        <div className="mb-3 p-3 rounded-xl bg-emerald-500/[0.05] border border-emerald-500/[0.08]">
                                                            <div className="flex items-start gap-2">
                                                                <Sparkles className="w-3.5 h-3.5 text-emerald-400 mt-0.5 flex-shrink-0" />
                                                                <p className="text-[11px] text-emerald-400/70">{step.tip}</p>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Action button */}
                                                    {isActive && (
                                                        <button
                                                            onClick={() => startStep(active, step)}
                                                            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white transition-all hover:brightness-110 active:scale-95`}
                                                            style={{
                                                                background: `linear-gradient(135deg, ${active.glowColor.replace('0.15', '0.5')}, ${active.glowColor.replace('0.15', '0.3')})`,
                                                                border: `1px solid ${active.glowColor.replace('0.15', '0.25')}`,
                                                                boxShadow: `0 4px 20px -4px ${active.glowColor}`,
                                                            }}
                                                        >
                                                            <Play className="w-3.5 h-3.5" />
                                                            {step.action}
                                                            <ArrowRight className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                    {isDone && (
                                                        <button
                                                            onClick={() => startStep(active, step)}
                                                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] text-neutral-500 hover:text-white hover:bg-white/[0.04] transition-all"
                                                        >
                                                            <ArrowRight className="w-3 h-3" /> Revisit
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </div>

                        {/* Course completion badge */}
                        {progress.courses[active.id]?.completedAt && (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                className="mt-6 rounded-2xl p-6 text-center"
                                style={{
                                    background: 'linear-gradient(135deg, rgba(16,185,129,0.06), rgba(6,182,212,0.03))',
                                    border: '1px solid rgba(16,185,129,0.15)',
                                }}
                            >
                                <Trophy className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                                <h3 className="text-lg font-bold text-white mb-1">Course Completed!</h3>
                                <p className="text-sm text-neutral-400 mb-3">You've mastered {active.title}</p>
                                <button
                                    onClick={() => setSelectedCourse(null)}
                                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-semibold hover:from-violet-500 hover:to-purple-500 transition-all"
                                >
                                    Continue Learning
                                </button>
                            </motion.div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ═══ Achievements Section ═══ */}
            {coursesCompleted > 0 && !active && (
                <div className="rounded-2xl p-6" style={{
                    background: 'linear-gradient(135deg, rgba(255,255,255,0.02), rgba(255,255,255,0.01))',
                    border: '1px solid rgba(255,255,255,0.04)',
                }}>
                    <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                        <Award className="w-4 h-4 text-amber-400" /> Achievements
                    </h3>
                    <div className="flex flex-wrap gap-3">
                        {COURSES.map(course => {
                            const isDone = !!progress.courses[course.id]?.completedAt;
                            if (!isDone) return null;
                            return (
                                <div key={course.id} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className={`p-1.5 rounded-lg bg-gradient-to-br ${course.gradient}`}>
                                        <course.icon className="w-3.5 h-3.5 text-white" />
                                    </div>
                                    <div>
                                        <p className="text-[11px] font-semibold text-white">{course.title}</p>
                                        <p className="text-[9px] text-neutral-500">Completed</p>
                                    </div>
                                    <Star className="w-3.5 h-3.5 text-amber-400 ml-1" />
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
