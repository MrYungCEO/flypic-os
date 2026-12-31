'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ChevronRight, ChevronDown, Check, Lock, Sparkles, Zap, Gift, Play,
    Image as ImageIcon, Video, Bot, Workflow, Layers, Settings, Download,
    Wand2, PenTool, Mouse, ArrowRight, X, Crown, Star, Palette, Film,
    LayoutDashboard, BookOpen, Cpu, GitBranch, Sliders, Type,
} from 'lucide-react';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { AppMode } from '@/types';
import { onOnboardingComplete } from '@/lib/onboarding-events';
import { STEP_TOURS, useWalkthrough } from '@/components/Walkthrough';

// ── Course & Step Definitions ──────────────────────────────────

interface CourseStep {
    id: string;
    title: string;
    description: string;
    action: string;          // CTA button text
    icon: React.ElementType;
    navigateTo?: AppMode;    // where to send the user
    tip?: string;            // pro tip shown after completion
}

interface Course {
    id: string;
    title: string;
    subtitle: string;
    icon: React.ElementType;
    gradient: string;
    glowColor: string;
    steps: CourseStep[];
}

const COURSES: Course[] = [
    {
        id: 'getting-started',
        title: 'Getting Started',
        subtitle: 'Learn the basics and make your first creation',
        icon: LayoutDashboard,
        gradient: 'from-emerald-500 to-teal-500',
        glowColor: 'rgba(16,185,129,0.15)',
        steps: [
            {
                id: 'explore-dashboard',
                title: 'Explore Your Dashboard',
                description: 'Your dashboard shows recent creations, your AI keys, and quick-launch tools. Take a look around to get oriented.',
                action: 'Open Dashboard',
                icon: LayoutDashboard,
                navigateTo: AppMode.DASHBOARD,
                tip: 'Your dashboard updates in real-time as you create. Pin your favorite tools for quick access.',
            },
            {
                id: 'first-generation',
                title: 'Create Your First Image',
                description: 'Type any prompt and hit Generate. Try something simple like "a sunset over mountains" to see the magic happen.',
                action: 'Go to Image Studio',
                icon: ImageIcon,
                navigateTo: AppMode.GENERATE,
                tip: 'Detailed prompts get better results. Include style, lighting, and mood for professional-quality output.',
            },
            {
                id: 'download-creation',
                title: 'Download a Creation',
                description: 'After generating an image, click the download button to save it. Your creations are yours to keep and use commercially.',
                action: 'View Your History',
                icon: Download,
                navigateTo: AppMode.HISTORY,
                tip: 'All your creations are saved in History. You can re-download, remix, or share them anytime.',
            },
            {
                id: 'explore-settings',
                title: 'Personalize Your Experience',
                description: 'Set your display name, avatar, and choose a theme that matches your style. Make FlyPic yours.',
                action: 'Open Settings',
                icon: Settings,
                navigateTo: AppMode.SETTINGS,
                tip: 'Your theme affects the entire app. Try "Aurora" or "Sunset" for a fresh look.',
            },
        ],
    },
    {
        id: 'image-generation',
        title: 'Image Generation Mastery',
        subtitle: 'Master prompts, models, and settings for stunning results',
        icon: ImageIcon,
        gradient: 'from-violet-500 to-purple-600',
        glowColor: 'rgba(139,92,246,0.15)',
        steps: [
            {
                id: 'choose-model',
                title: 'Choose an AI Model',
                description: 'FlyPic offers 50+ AI models. Each has strengths — FLUX for photorealism, Recraft for illustration, GPT-5 Image for creative concepts. Try switching models.',
                action: 'Browse Models',
                icon: Cpu,
                navigateTo: AppMode.GENERATE,
                tip: 'FLUX Schnell is fastest. FLUX Pro gives the highest quality. Match the model to your need.',
            },
            {
                id: 'write-prompt',
                title: 'Write an Advanced Prompt',
                description: 'Great prompts include subject, style, lighting, camera angle, and mood. Try: "Professional headshot, soft studio lighting, shallow depth of field, warm tones".',
                action: 'Try a Prompt',
                icon: Type,
                navigateTo: AppMode.GENERATE,
                tip: 'Use the Prompt Library for inspiration. Browse hundreds of curated prompts organized by category.',
            },
            {
                id: 'adjust-settings',
                title: 'Adjust Quality & Count',
                description: 'Change resolution (720p to 4K), aspect ratio, and batch count. Generate up to 4 images at once to pick the best variation.',
                action: 'Explore Settings',
                icon: Sliders,
                navigateTo: AppMode.GENERATE,
                tip: 'Standard quality is great for drafts and iterations. Switch to HD (2K) or Ultra (4K) for final output.',
            },
            {
                id: 'use-enhance',
                title: 'Use Prompt Enhancement',
                description: 'Toggle "Enhance Prompt" to let AI expand your simple prompt into a detailed, optimized version. Watch a 5-word prompt become a masterpiece.',
                action: 'Try Enhance',
                icon: Wand2,
                navigateTo: AppMode.GENERATE,
                tip: 'Enhancement works best with short, conceptual prompts. It adds professional photography and art direction details automatically.',
            },
        ],
    },
    {
        id: 'canvas-studio',
        title: 'Canvas Studio',
        subtitle: 'Compose, layer, and edit like a pro designer',
        icon: Layers,
        gradient: 'from-cyan-500 to-blue-500',
        glowColor: 'rgba(6,182,212,0.15)',
        steps: [
            {
                id: 'open-canvas',
                title: 'Open the Canvas',
                description: 'Canvas is your infinite workspace. Drag images, add text, combine AI generations, and build complete designs — all in one place.',
                action: 'Launch Canvas',
                icon: Layers,
                navigateTo: AppMode.CANVAS,
                tip: 'Canvas auto-saves your work. You can create multiple projects and switch between them.',
            },
            {
                id: 'add-element',
                title: 'Add an Element',
                description: 'Click the "+" button to add images, text, or shapes to your canvas. Try dragging an AI-generated image onto the workspace.',
                action: 'Open Canvas',
                icon: PenTool,
                navigateTo: AppMode.CANVAS,
                tip: 'You can generate images directly inside Canvas — no need to switch tabs. Right-click any element for more options.',
            },
            {
                id: 'use-layers',
                title: 'Work with Layers',
                description: 'Use the layers panel to reorder, hide, or group elements. Layers give you precise control over complex compositions.',
                action: 'Open Canvas',
                icon: Layers,
                navigateTo: AppMode.CANVAS,
                tip: 'Hold Shift to select multiple layers. Group them with Ctrl+G for easier management.',
            },
        ],
    },
    {
        id: 'design-agent',
        title: 'Design Agent',
        subtitle: 'Your AI creative partner that builds for you',
        icon: Bot,
        gradient: 'from-pink-500 to-rose-500',
        glowColor: 'rgba(236,72,153,0.15)',
        steps: [
            {
                id: 'open-agent',
                title: 'Meet Your Design Agent',
                description: 'The Design Agent is an AI assistant that understands your brand and creates designs conversationally. Just tell it what you need in plain English.',
                action: 'Open Design Agent',
                icon: Bot,
                navigateTo: AppMode.DESIGN_AGENT,
                tip: 'The agent remembers your brand colors, style, and preferences. Set these up for consistently on-brand designs.',
            },
            {
                id: 'send-message',
                title: 'Give It a Task',
                description: 'Try asking: "Create a social media post for a coffee shop promotion" or "Design a YouTube thumbnail with bold text". Be specific about what you need.',
                action: 'Chat with Agent',
                icon: Type,
                navigateTo: AppMode.DESIGN_AGENT,
                tip: 'You can attach reference images to your messages. The agent will match the style and composition.',
            },
            {
                id: 'apply-design',
                title: 'Use & Iterate',
                description: 'Review the agent\'s output, then ask for changes: "Make the text bigger" or "Try a darker background". Iterate until it\'s perfect, then download.',
                action: 'Open Design Agent',
                icon: Sparkles,
                navigateTo: AppMode.DESIGN_AGENT,
                tip: 'The agent learns from your feedback. The more you use it, the better it understands your preferences.',
            },
        ],
    },
    {
        id: 'workflows-builder',
        title: 'Workflows & Builder',
        subtitle: 'Automate multi-step creative pipelines',
        icon: GitBranch,
        gradient: 'from-amber-500 to-orange-500',
        glowColor: 'rgba(245,158,11,0.15)',
        steps: [
            {
                id: 'browse-templates',
                title: 'Browse Workflow Templates',
                description: 'Explore pre-built workflows created by the community — batch image generation, style transfer chains, content pipelines, and more.',
                action: 'Browse Workflows',
                icon: BookOpen,
                navigateTo: AppMode.WORKFLOWS,
                tip: 'Templates are one-click to use. You can customize any template after importing it.',
            },
            {
                id: 'run-workflow',
                title: 'Run a Workflow',
                description: 'Pick any workflow and hit Run. Watch as it executes multiple AI operations in sequence — generating, editing, and refining automatically.',
                action: 'View Workflows',
                icon: Play,
                navigateTo: AppMode.WORKFLOWS,
                tip: 'Schedule workflows to run automatically on a timer. Great for daily content generation.',
            },
            {
                id: 'create-workflow',
                title: 'Build Your Own Workflow',
                description: 'Open the visual Builder to connect nodes: prompts, models, filters, and outputs. Drag connections between them to create your own automation.',
                action: 'Open Builder',
                icon: GitBranch,
                navigateTo: AppMode.BUILDER,
                tip: 'Start simple — connect a Prompt node to a Generate node to an Output node. Then add complexity as you learn.',
            },
        ],
    },
    {
        id: 'video-creation',
        title: 'Video Creation',
        subtitle: 'Generate AI videos from text or images',
        icon: Film,
        gradient: 'from-rose-500 to-red-500',
        glowColor: 'rgba(244,63,94,0.15)',
        steps: [
            {
                id: 'choose-video-model',
                title: 'Explore Video Models',
                description: 'FlyPic supports cutting-edge video AI: Kling, Wan, Luma Ray, and more. Each model has different strengths for motion, style, and duration.',
                action: 'Open Video Studio',
                icon: Film,
                navigateTo: AppMode.VIDEO,
                tip: 'Wan 2.1 is great for quick clips. Kling v2.1 produces the most cinematic results.',
            },
            {
                id: 'generate-video',
                title: 'Generate Your First Video',
                description: 'Enter a prompt describing a scene with motion: "Waves crashing on a beach at sunset, cinematic slow motion". Hit generate and watch it come to life.',
                action: 'Create a Video',
                icon: Video,
                navigateTo: AppMode.VIDEO,
                tip: 'Start with 3-5 second clips to experiment, then go longer once you find your style.',
            },
        ],
    },
];

// ── Types ──────────────────────────────────────────────────────

interface CourseProgress {
    completedSteps: string[];
    /** Legacy field from the server — always 0 now (credits are retired). */
    creditsAwarded?: number;
    completedAt?: string;
}

interface OnboardingProgress {
    courses: Record<string, CourseProgress>;
}

interface OnboardingCoursesProps {
    onNavigate: (mode: AppMode) => void;
}

// ── Component ──────────────────────────────────────────────────

export function OnboardingCourses({ onNavigate }: OnboardingCoursesProps) {
    const [progress, setProgress] = useState<OnboardingProgress>({ courses: {} });
    const [expandedCourse, setExpandedCourse] = useState<string | null>(null);
    const [completing] = useState<string | null>(null); // legacy — kept for UI reference
    const [rewardPopup, setRewardPopup] = useState<{ stepTitle: string; courseComplete: boolean; courseTitle?: string; courseGradient?: string } | null>(null);
    const [loaded, setLoaded] = useState(false);

    // Fetch progress on mount
    useEffect(() => {
        fetch('/api/user/onboarding')
            .then(r => r.ok ? r.json() : null)
            .then(data => {
                if (data?.progress) setProgress(data.progress);
                setLoaded(true);
            })
            .catch(() => setLoaded(true));
    }, []);

    // Auto-expand first incomplete course
    useEffect(() => {
        if (!loaded) return;
        const firstIncomplete = COURSES.find(c => {
            const cp = progress.courses[c.id];
            return !cp?.completedAt;
        });
        if (firstIncomplete && !expandedCourse) {
            setExpandedCourse(firstIncomplete.id);
        }
    }, [loaded, progress, expandedCourse]);

    // Get walkthrough context (may not be available if not wrapped)
    let walkthrough: ReturnType<typeof useWalkthrough> | null = null;
    try { walkthrough = useWalkthrough(); } catch {}

    // ── Server-side step completion (called by event listener) ──
    const markStepDone = useCallback(async (courseId: string, stepId: string) => {
        const course = COURSES.find(c => c.id === courseId);
        const step = course?.steps.find(s => s.id === stepId);
        if (!course || !step) return;

        // Already done?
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

                if ((data.success && !data.alreadyCompleted) || data.courseComplete) {
                    setRewardPopup({
                        stepTitle: step.title,
                        courseComplete: data.courseComplete,
                        courseTitle: course.title,
                        courseGradient: course.gradient,
                    });
                    setTimeout(() => setRewardPopup(null), data.courseComplete ? 6000 : 3500);
                }
            }
        } catch (e) {
            console.error('Onboarding step error:', e);
        }
    }, [progress]);

    // ── Listen for real action completion events from pages ──
    useEffect(() => {
        const unsub = onOnboardingComplete(({ courseId, stepId }) => {
            markStepDone(courseId, stepId);
        });
        return unsub;
    }, [markStepDone]);

    // ── CTA button: navigate + start walkthrough (does NOT complete step) ──
    const startStep = useCallback((course: Course, step: CourseStep) => {
        const cp = progress.courses[course.id];
        if (cp?.completedSteps?.includes(step.id)) {
            // Already completed — just navigate
            if (step.navigateTo) onNavigate(step.navigateTo);
            return;
        }

        // Navigate first
        if (step.navigateTo) onNavigate(step.navigateTo);

        // Start the per-step walkthrough tour after a delay for page to render
        const tourKey = `${course.id}:${step.id}`;
        const tour = walkthrough?.getTour?.(tourKey) || STEP_TOURS[tourKey];
        if (tour && walkthrough) {
            setTimeout(() => {
                walkthrough!.startTourIfNew(tour);
            }, 1000);
        }
    }, [progress, onNavigate, walkthrough]);

    // Calculate totals
    const totalStepsCompleted = Object.values(progress.courses).reduce((sum, c) => sum + (c.completedSteps?.length || 0), 0);
    const totalSteps = COURSES.reduce((sum, c) => sum + c.steps.length, 0);
    const allComplete = totalStepsCompleted === totalSteps;

    if (!loaded) return null;
    if (allComplete) return null; // Hide once all courses are done

    const overallPct = Math.round((totalStepsCompleted / totalSteps) * 100);

    return (
        <>
            {/* ═══ Step complete toast (non-course-completion) ═══ */}
            <AnimatePresence>
                {rewardPopup && !rewardPopup.courseComplete && (
                    <motion.div
                        initial={{ opacity: 0, y: 30, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -20, scale: 0.95 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                        className="fixed top-6 left-1/2 -translate-x-1/2 z-[90]"
                    >
                        <div className="relative flex items-center gap-3 px-6 py-4 rounded-2xl overflow-hidden backdrop-blur-2xl"
                            style={{
                                background: 'linear-gradient(135deg, rgba(16,185,129,0.15), rgba(6,182,212,0.08), rgba(139,92,246,0.06))',
                                border: '1px solid rgba(16,185,129,0.25)',
                                boxShadow: '0 12px 40px -8px rgba(16,185,129,0.25), 0 0 0 1px rgba(16,185,129,0.1)',
                            }}
                        >
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent" />
                            <motion.div
                                initial={{ rotate: -30, scale: 0 }}
                                animate={{ rotate: 0, scale: 1 }}
                                transition={{ type: 'spring', damping: 8, delay: 0.1 }}
                                className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/20"
                            >
                                <Zap className="w-5 h-5 text-emerald-400" />
                            </motion.div>
                            <div>
                                <motion.p
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: 0.15 }}
                                    className="text-sm font-bold text-emerald-300"
                                >
                                    Step complete!
                                </motion.p>
                                <p className="text-[11px] text-emerald-400/60">{rewardPopup.stepTitle}</p>
                            </div>
                            <motion.div
                                initial={{ opacity: 0, scale: 0 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ delay: 0.25, type: 'spring', damping: 10 }}
                            >
                                <Check className="w-5 h-5 text-emerald-400" />
                            </motion.div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ═══ Course Completion Celebration Modal ═══ */}
            <AnimatePresence>
                {rewardPopup?.courseComplete && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4"
                        onClick={() => setRewardPopup(null)}
                    >
                        {/* Backdrop */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/70 backdrop-blur-xl"
                        />

                        {/* Particle burst — animated dots radiating outward */}
                        <div className="absolute inset-0 overflow-hidden pointer-events-none">
                            {Array.from({ length: 30 }).map((_, i) => {
                                const angle = (i / 30) * 360;
                                const distance = 120 + Math.random() * 200;
                                const size = 3 + Math.random() * 5;
                                const delay = Math.random() * 0.3;
                                const colors = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#f97316'];
                                const color = colors[i % colors.length];
                                return (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, x: 0, y: 0, scale: 0 }}
                                        animate={{
                                            opacity: [0, 1, 1, 0],
                                            x: Math.cos((angle * Math.PI) / 180) * distance,
                                            y: Math.sin((angle * Math.PI) / 180) * distance,
                                            scale: [0, 1.5, 1, 0],
                                        }}
                                        transition={{ duration: 1.8, delay: 0.3 + delay, ease: 'easeOut' }}
                                        className="absolute left-1/2 top-1/2 rounded-full"
                                        style={{
                                            width: size,
                                            height: size,
                                            background: color,
                                            boxShadow: `0 0 ${size * 3}px ${color}`,
                                        }}
                                    />
                                );
                            })}
                        </div>

                        {/* Expanding ring effects */}
                        {[0, 0.2, 0.4].map((delay, i) => (
                            <motion.div
                                key={i}
                                initial={{ opacity: 0, scale: 0.3 }}
                                animate={{ opacity: [0, 0.4, 0], scale: [0.3, 1.5, 2] }}
                                transition={{ duration: 1.5, delay: 0.2 + delay, ease: 'easeOut' }}
                                className="absolute w-64 h-64 rounded-full pointer-events-none"
                                style={{
                                    border: '2px solid',
                                    borderColor: i === 0 ? 'rgba(139,92,246,0.4)' : i === 1 ? 'rgba(6,182,212,0.3)' : 'rgba(16,185,129,0.3)',
                                }}
                            />
                        ))}

                        {/* Main card */}
                        <motion.div
                            initial={{ opacity: 0, y: 40, scale: 0.85 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 20, scale: 0.95 }}
                            transition={{ type: 'spring', stiffness: 300, damping: 25, delay: 0.1 }}
                            className="relative w-full max-w-sm z-10"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="relative rounded-3xl overflow-hidden backdrop-blur-2xl"
                                style={{
                                    background: 'linear-gradient(170deg, rgba(139,92,246,0.12), rgba(6,182,212,0.06), rgba(16,185,129,0.04))',
                                    border: '1px solid rgba(255,255,255,0.12)',
                                    boxShadow: '0 32px 64px -16px rgba(0,0,0,0.5), 0 0 80px -20px rgba(139,92,246,0.2), inset 0 1px 0 rgba(255,255,255,0.1)',
                                }}
                            >
                                {/* Top accent */}
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/40 to-transparent" />

                                {/* Glow orbs */}
                                <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full blur-[80px] pointer-events-none" style={{
                                    background: `linear-gradient(135deg, rgba(139,92,246,0.25), rgba(6,182,212,0.15))`,
                                }} />

                                <div className="relative px-8 pt-10 pb-8 flex flex-col items-center text-center">
                                    {/* Trophy / Badge */}
                                    <motion.div
                                        initial={{ scale: 0, rotate: -20 }}
                                        animate={{ scale: 1, rotate: 0 }}
                                        transition={{ type: 'spring', stiffness: 300, damping: 15, delay: 0.3 }}
                                        className="relative mb-6"
                                    >
                                        {/* Spinning glow ring */}
                                        <motion.div
                                            animate={{ rotate: 360 }}
                                            transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
                                            className="absolute -inset-4 rounded-full"
                                            style={{
                                                background: `conic-gradient(from 0deg, transparent, rgba(139,92,246,0.3), transparent, rgba(6,182,212,0.2), transparent, rgba(16,185,129,0.3), transparent)`,
                                            }}
                                        />
                                        {/* Badge container */}
                                        <div className="relative w-20 h-20 rounded-2xl flex items-center justify-center"
                                            style={{
                                                background: `linear-gradient(135deg, rgba(139,92,246,0.2), rgba(16,185,129,0.15))`,
                                                border: '2px solid rgba(255,255,255,0.15)',
                                                boxShadow: '0 0 40px -10px rgba(139,92,246,0.4), inset 0 1px 0 rgba(255,255,255,0.2)',
                                            }}
                                        >
                                            <motion.div
                                                initial={{ scale: 0 }}
                                                animate={{ scale: [0, 1.3, 1] }}
                                                transition={{ delay: 0.5, duration: 0.5 }}
                                            >
                                                <Crown className="w-10 h-10 text-amber-400 drop-shadow-[0_0_12px_rgba(245,158,11,0.5)]" />
                                            </motion.div>
                                        </div>
                                        {/* Sparkle accents */}
                                        {[
                                            { x: -28, y: -8, delay: 0.6, size: 14 },
                                            { x: 28, y: -12, delay: 0.7, size: 12 },
                                            { x: 0, y: 32, delay: 0.8, size: 10 },
                                            { x: -32, y: 20, delay: 0.65, size: 11 },
                                            { x: 32, y: 18, delay: 0.75, size: 13 },
                                        ].map((s, i) => (
                                            <motion.div
                                                key={i}
                                                initial={{ opacity: 0, scale: 0 }}
                                                animate={{ opacity: [0, 1, 0.6, 1], scale: [0, 1.2, 0.8, 1] }}
                                                transition={{ delay: s.delay, duration: 0.6, repeat: Infinity, repeatDelay: 2 }}
                                                className="absolute"
                                                style={{ left: `calc(50% + ${s.x}px)`, top: `calc(50% + ${s.y}px)` }}
                                            >
                                                <Sparkles className="text-amber-400/80" style={{ width: s.size, height: s.size }} />
                                            </motion.div>
                                        ))}
                                    </motion.div>

                                    {/* Title */}
                                    <motion.div
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.4 }}
                                    >
                                        <p className="text-[10px] font-bold text-violet-400/70 uppercase tracking-[0.25em] mb-2">Course Complete</p>
                                        <h2 className="text-2xl font-bold text-white mb-1">{rewardPopup.courseTitle}</h2>
                                        <p className="text-sm text-neutral-400">You&apos;ve mastered this course!</p>
                                    </motion.div>

                                    {/* Achievement badge row */}
                                    <motion.div
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.9 }}
                                        className="flex items-center gap-2"
                                    >
                                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
                                            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                                            <span className="text-[11px] font-semibold text-amber-300">Achievement Unlocked</span>
                                        </div>
                                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/10 border border-violet-500/15">
                                            <Check className="w-3 h-3 text-violet-400" />
                                            <span className="text-[11px] font-semibold text-violet-300">New Course Available</span>
                                        </div>
                                    </motion.div>

                                    {/* Close button */}
                                    <motion.button
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={{ delay: 1.2 }}
                                        onClick={() => setRewardPopup(null)}
                                        className="mt-6 px-8 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-sm font-semibold shadow-lg shadow-violet-500/20 transition-all hover:shadow-violet-500/30 active:scale-95"
                                    >
                                        Continue Learning
                                    </motion.button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Main courses panel */}
            <div className="relative rounded-2xl overflow-hidden" style={{
                background: 'linear-gradient(170deg, rgba(139,92,246,0.04), rgba(6,182,212,0.02), transparent)',
                border: '1px solid rgba(255,255,255,0.06)',
            }}>
                {/* Header */}
                <div className="px-5 pt-5 pb-4">
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-3">
                            <FlyPicLogo size={32} gradient="from-violet-500 to-purple-600" />
                            <div>
                                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                    Learn FlyPic
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/15 text-[10px] font-bold text-emerald-400">
                                        {totalSteps - totalStepsCompleted} steps left
                                    </span>
                                </h3>
                                <p className="text-[11px] text-neutral-500">Short guided courses to help you master FlyPic</p>
                            </div>
                        </div>
                        <div className="text-right">
                            <span className="text-lg font-bold text-white tabular-nums">{overallPct}%</span>
                            <p className="text-[10px] text-neutral-500">{totalStepsCompleted}/{totalSteps} steps</p>
                        </div>
                    </div>

                    {/* Overall progress bar */}
                    <div className="h-2 rounded-full bg-white/[0.04] overflow-hidden">
                        <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.max(overallPct, 3)}%` }}
                            transition={{ duration: 0.8, ease: 'easeOut' }}
                            className="h-full rounded-full"
                            style={{ background: 'linear-gradient(90deg, #8b5cf6, #06b6d4, #10b981)' }}
                        />
                    </div>
                </div>

                {/* Course list */}
                <div className="px-3 pb-3 space-y-1.5">
                    {COURSES.map(course => {
                        const cp = progress.courses[course.id];
                        const completedSteps = cp?.completedSteps || [];
                        const isComplete = !!cp?.completedAt;
                        const isExpanded = expandedCourse === course.id;
                        const stepsComplete = completedSteps.length;
                        const coursePct = Math.round((stepsComplete / course.steps.length) * 100);
                        const CourseIcon = course.icon as any;

                        // Determine if locked (previous course not done yet)
                        const courseIndex = COURSES.indexOf(course);
                        const prevCourse = courseIndex > 0 ? COURSES[courseIndex - 1] : null;
                        const isLocked = prevCourse ? !progress.courses[prevCourse.id]?.completedAt : false;

                        return (
                            <div key={course.id} className="rounded-xl overflow-hidden" style={{
                                background: isExpanded ? 'rgba(255,255,255,0.02)' : 'transparent',
                                border: isExpanded ? '1px solid rgba(255,255,255,0.06)' : '1px solid transparent',
                            }}>
                                {/* Course header */}
                                <button
                                    onClick={() => !isLocked && setExpandedCourse(isExpanded ? null : course.id)}
                                    disabled={isLocked}
                                    className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all ${
                                        isLocked ? 'opacity-40 cursor-not-allowed' : 'hover:bg-white/[0.02] cursor-pointer'
                                    }`}
                                >
                                    {/* Course icon */}
                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                                        isComplete ? 'bg-emerald-500/15 border border-emerald-500/20' : `bg-gradient-to-br ${course.gradient} bg-opacity-15`
                                    }`} style={!isComplete ? {
                                        background: `linear-gradient(135deg, ${course.glowColor}, transparent)`,
                                        border: `1px solid rgba(255,255,255,0.08)`,
                                    } : undefined}>
                                        {isComplete ? (
                                            <Check className="w-4.5 h-4.5 text-emerald-400" />
                                        ) : isLocked ? (
                                            <Lock className="w-4 h-4 text-neutral-500" />
                                        ) : (
                                            <CourseIcon className="w-4.5 h-4.5 text-white/80" />
                                        )}
                                    </div>

                                    {/* Course info */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className={`text-sm font-semibold ${isComplete ? 'text-emerald-400' : 'text-white'}`}>
                                                {course.title}
                                            </span>
                                            {isComplete && (
                                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/15 uppercase">
                                                    Done
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-neutral-500 truncate">{course.subtitle}</p>
                                    </div>

                                    {/* Progress */}
                                    <div className="flex items-center gap-3 flex-shrink-0">
                                        <div className="w-10 h-1.5 rounded-full bg-white/[0.04] overflow-hidden">
                                            <div
                                                className={`h-full rounded-full transition-all duration-500 ${isComplete ? 'bg-emerald-500' : 'bg-gradient-to-r ' + course.gradient}`}
                                                style={{ width: `${Math.max(coursePct, isLocked ? 0 : 5)}%` }}
                                            />
                                        </div>
                                        <motion.div animate={{ rotate: isExpanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
                                            <ChevronDown className="w-4 h-4 text-neutral-500" />
                                        </motion.div>
                                    </div>
                                </button>

                                {/* Expanded steps */}
                                <AnimatePresence>
                                    {isExpanded && !isLocked && (
                                        <motion.div
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            transition={{ duration: 0.25, ease: 'easeInOut' }}
                                            className="overflow-hidden"
                                        >
                                            <div className="px-4 pb-4 space-y-2">
                                                {course.steps.map((step, stepIdx) => {
                                                    const isDone = completedSteps.includes(step.id);
                                                    const isActive = !isDone && completedSteps.length === stepIdx;
                                                    const isStepLocked = !isDone && completedSteps.length < stepIdx;
                                                    const isCompleting = completing === `${course.id}:${step.id}`;
                                                    const StepIcon = step.icon as any;

                                                    return (
                                                        <motion.div
                                                            key={step.id}
                                                            initial={{ opacity: 0, x: -10 }}
                                                            animate={{ opacity: 1, x: 0 }}
                                                            transition={{ delay: stepIdx * 0.05 }}
                                                            className={`relative rounded-xl p-4 transition-all ${
                                                                isActive
                                                                    ? 'bg-white/[0.03] border border-white/[0.08]'
                                                                    : isDone
                                                                        ? 'bg-emerald-500/[0.03] border border-emerald-500/10'
                                                                        : 'border border-transparent opacity-50'
                                                            }`}
                                                        >
                                                            {/* Step connector line */}
                                                            {stepIdx < course.steps.length - 1 && (
                                                                <div className={`absolute left-[26px] top-[52px] bottom-[-12px] w-px ${
                                                                    isDone ? 'bg-emerald-500/20' : 'bg-white/[0.04]'
                                                                }`} />
                                                            )}

                                                            <div className="flex gap-3">
                                                                {/* Step number/check */}
                                                                <div className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold ${
                                                                    isDone
                                                                        ? 'bg-emerald-500/15 border border-emerald-500/20 text-emerald-400'
                                                                        : isActive
                                                                            ? 'bg-white/[0.06] border border-white/[0.1] text-white'
                                                                            : 'bg-white/[0.02] border border-white/[0.04] text-neutral-600'
                                                                }`}>
                                                                    {isDone ? (
                                                                        <Check className="w-4 h-4" />
                                                                    ) : (
                                                                        stepIdx + 1
                                                                    )}
                                                                </div>

                                                                {/* Step content */}
                                                                <div className="flex-1 min-w-0">
                                                                    <div className="flex items-center gap-2 mb-1">
                                                                        <StepIcon className={`w-3.5 h-3.5 ${isDone ? 'text-emerald-400' : isActive ? 'text-white/70' : 'text-neutral-600'}`} />
                                                                        <span className={`text-sm font-semibold ${isDone ? 'text-emerald-400' : isActive ? 'text-white' : 'text-neutral-500'}`}>
                                                                            {step.title}
                                                                        </span>
                                                                    </div>

                                                                    <p className={`text-[12px] leading-relaxed mb-3 ${isDone ? 'text-emerald-400/50' : isActive ? 'text-neutral-400' : 'text-neutral-600'}`}>
                                                                        {step.description}
                                                                    </p>

                                                                    {/* Tip (shown after completion) */}
                                                                    {isDone && step.tip && (
                                                                        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-emerald-500/[0.04] border border-emerald-500/10 mb-2">
                                                                            <Sparkles className="w-3 h-3 text-emerald-400 mt-0.5 flex-shrink-0" />
                                                                            <p className="text-[11px] text-emerald-400/70 leading-relaxed">{step.tip}</p>
                                                                        </div>
                                                                    )}

                                                                    {/* Action button */}
                                                                    {(isActive || isDone) && !isStepLocked && (
                                                                        <motion.button
                                                                            whileHover={{ scale: 1.02 }}
                                                                            whileTap={{ scale: 0.98 }}
                                                                            onClick={() => startStep(course, step)}
                                                                            disabled={!!completing}
                                                                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                                                                                isDone
                                                                                    ? 'bg-white/[0.03] border border-white/[0.06] text-neutral-400 hover:text-white hover:bg-white/[0.06]'
                                                                                    : 'text-white'
                                                                            } ${isCompleting ? 'opacity-60' : ''}`}
                                                                            style={!isDone ? {
                                                                                background: `linear-gradient(135deg, ${course.glowColor.replace('0.15', '0.3')}, ${course.glowColor.replace('0.15', '0.15')})`,
                                                                                border: `1px solid ${course.glowColor.replace('0.15', '0.3')}`,
                                                                            } : undefined}
                                                                        >
                                                                            {isCompleting ? (
                                                                                <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}>
                                                                                    <Sparkles className="w-3.5 h-3.5" />
                                                                                </motion.div>
                                                                            ) : isDone ? (
                                                                                <>
                                                                                    <ArrowRight className="w-3 h-3" />
                                                                                    Revisit
                                                                                </>
                                                                            ) : (
                                                                                <>
                                                                                    <Play className="w-3 h-3" />
                                                                                    {step.action}
                                                                                    <ArrowRight className="w-3 h-3" />
                                                                                </>
                                                                            )}
                                                                        </motion.button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </motion.div>
                                                    );
                                                })}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        );
                    })}
                </div>

                {/* Cross-suite InfiniBot Learn ($19/mo Learn + Cloud) promotion */}
                <a
                    href="https://cloud.infinibotos.com/learn?utm_source=flypic&utm_medium=onboarding_courses&utm_campaign=learn_19"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-500/10 via-violet-500/10 to-transparent px-4 py-3.5 transition-all hover:border-amber-400/45 hover:bg-amber-500/15"
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30">
                            <BookOpen className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">
                                Unlock InfiniBot Learn + Cloud · $19/mo
                            </p>
                            <p className="text-[11px] text-neutral-400 truncate">
                                Full FlyPic workflows, AI agent courses, 7-Day Launch Challenge &amp; your own wake-on-use InfiniBot Cloud workspace.
                            </p>
                        </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                        Start Learning <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                </a>
            </div>
        </>
    );
}

export default OnboardingCourses;
