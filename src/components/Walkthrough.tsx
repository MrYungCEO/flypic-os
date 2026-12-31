'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronRight, ChevronLeft, Sparkles, SkipForward } from 'lucide-react';
import { dispatchOnboardingComplete } from '@/lib/onboarding-events';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

export interface TourStep {
    /** data-tour attribute value on the target element */
    target: string;
    /** Title shown in the tooltip */
    title: string;
    /** Description/body text */
    content: string;
    /** Preferred placement of the tooltip */
    placement?: 'top' | 'bottom' | 'left' | 'right' | 'auto';
    /** Optional action label for the primary button (defaults to "Next") */
    action?: string;
    /** Optional callback when this step becomes active */
    onEnter?: () => void;
    /** Spotlight padding around the target element */
    spotlightPadding?: number;
}

export interface Tour {
    id: string;
    /** Display name shown in the header */
    name: string;
    /** Steps in order */
    steps: TourStep[];
}

interface WalkthroughState {
    activeTour: Tour | null;
    currentStep: number;
    completedTours: string[];
    startTour: (tour: Tour) => void;
    nextStep: () => void;
    prevStep: () => void;
    skipTour: () => void;
    endTour: () => void;
    isTourCompleted: (tourId: string) => boolean;
    startTourIfNew: (tour: Tour) => void;
    /** Get tour for a step key, preferring DB-managed over hardcoded */
    getTour: (key: string) => Tour | undefined;
}

// ═══════════════════════════════════════════════════════════════
// PER-STEP WALKTHROUGH TOURS
// Each onboarding step gets its own mini-tour that guides the user
// to actually complete the task, not just visit the page.
// ═══════════════════════════════════════════════════════════════

export const STEP_TOURS: Record<string, Tour> = {
    // ── Getting Started ────────────────────────────────────────
    'getting-started:explore-dashboard': {
        id: 'getting-started:explore-dashboard',
        name: 'Explore Dashboard',
        steps: [
            { target: 'dashboard-credits', title: 'Your AI Keys & Stats', content: 'This card shows your AI keys and creation stats. Add your own keys for unlimited generations.', placement: 'bottom', spotlightPadding: 8 },
            { target: 'dashboard-tools', title: 'Creation Tools', content: 'Quick-launch any tool from here — image generation, video, AI agent, face swap, and more.', placement: 'bottom' },
            { target: 'dashboard-recent', title: 'Recent Creations', content: 'Your latest generations show up here. Click any to view, download, or remix.', placement: 'top' },
            { target: 'onboarding-courses', title: 'Learn FlyPic', content: 'Complete short courses to master FlyPic. You\'re doing it right now!', placement: 'top', action: 'Complete Step!' },
        ],
    },
    'getting-started:first-generation': {
        id: 'getting-started:first-generation',
        name: 'Create Your First Image',
        steps: [
            { target: 'prompt-input', title: 'Type Your Prompt', content: 'Describe what you want to create. Try something like "a sunset over mountains with dramatic clouds". Be descriptive!', placement: 'top', spotlightPadding: 8 },
            { target: 'generation-settings', title: 'Adjust Settings', content: 'Choose your model, aspect ratio, quality, and batch size here. Each model has different strengths.', placement: 'top' },
            { target: 'generate-button', title: 'Hit Generate!', content: 'Click this button to create your image. Your step will complete automatically when generation finishes.', placement: 'top', action: 'I\'ll generate now!' },
        ],
    },
    'getting-started:download-creation': {
        id: 'getting-started:download-creation',
        name: 'Download a Creation',
        steps: [
            { target: 'history-search', title: 'Find Your Image', content: 'Search through your creations by prompt text. All your generations are saved here.', placement: 'bottom', spotlightPadding: 6 },
            { target: 'history-gallery', title: 'Click to Download', content: 'Hover over any image and click the download button. This step completes when you download an image.', placement: 'top', action: 'I\'ll download one!' },
        ],
    },
    'getting-started:explore-settings': {
        id: 'getting-started:explore-settings',
        name: 'Personalize Your Experience',
        steps: [
            { target: 'settings-profile', title: 'Set Your Profile', content: 'Add your display name and avatar. This is how you appear in the community.', placement: 'bottom', spotlightPadding: 8 },
            { target: 'settings-preferences', title: 'Your Preferences', content: 'Set default quality, privacy, and notification preferences. Make FlyPic work the way you like.', placement: 'bottom', action: 'Complete Step!' },
        ],
    },

    // ── Image Generation Mastery ───────────────────────────────
    'image-generation:choose-model': {
        id: 'image-generation:choose-model',
        name: 'Choose an AI Model',
        steps: [
            { target: 'model-selector', title: 'Open Model Selector', content: 'Click here to see all available AI models. Each one produces different styles — FLUX for photorealism, Gemini for creative art.', placement: 'top', spotlightPadding: 4 },
            { target: 'model-selector', title: 'Select a Different Model', content: 'Pick any model from the list. This step completes when you change to a new model.', placement: 'top', action: 'I\'ll pick one!' },
        ],
    },
    'image-generation:write-prompt': {
        id: 'image-generation:write-prompt',
        name: 'Write an Advanced Prompt',
        steps: [
            { target: 'prompt-input', title: 'Write a Detailed Prompt', content: 'Great prompts include subject, style, lighting, camera angle, and mood. Try: "Professional headshot, soft studio lighting, shallow depth of field, warm tones".', placement: 'top', spotlightPadding: 8 },
            { target: 'prompt-input', title: 'Type at Least 20 Characters', content: 'Write a detailed description. This step completes once you type 20+ characters in the prompt box.', placement: 'top', action: 'I\'ll write one!' },
        ],
    },
    'image-generation:adjust-settings': {
        id: 'image-generation:adjust-settings',
        name: 'Adjust Quality & Settings',
        steps: [
            { target: 'generation-settings', title: 'Tweak Your Settings', content: 'Change aspect ratio, quality (Standard/HD/Ultra), or batch count. Each setting affects the output.', placement: 'top', spotlightPadding: 4 },
            { target: 'generation-settings', title: 'Change Any Setting', content: 'Click any setting button to change it. This step completes when you adjust a setting.', placement: 'top', action: 'I\'ll adjust!' },
        ],
    },
    'image-generation:use-enhance': {
        id: 'image-generation:use-enhance',
        name: 'Use Prompt Enhancement',
        steps: [
            { target: 'enhance-toggle', title: 'Toggle Prompt Enhancement', content: 'This switch tells AI to expand your simple prompt into a detailed, optimized version automatically. Try it!', placement: 'top', spotlightPadding: 4 },
            { target: 'enhance-toggle', title: 'Turn Enhancement On', content: 'Click this toggle to enable enhancement. This step completes when you switch it on.', placement: 'top', action: 'I\'ll toggle it!' },
        ],
    },

    // ── Canvas Studio ──────────────────────────────────────────
    'canvas-studio:open-canvas': {
        id: 'canvas-studio:open-canvas',
        name: 'Open Canvas Studio',
        steps: [
            { target: 'canvas-workspace', title: 'Your Canvas Workspace', content: 'This is your infinite design canvas. Drag images, add text, combine AI generations — all in one place.', placement: 'bottom', spotlightPadding: 8, action: 'Complete Step!' },
        ],
    },
    'canvas-studio:add-element': {
        id: 'canvas-studio:add-element',
        name: 'Add an Element',
        steps: [
            { target: 'canvas-add-button', title: 'Add Something!', content: 'Click the "+" button to add images, text, or shapes. This step completes when you add an element.', placement: 'bottom', spotlightPadding: 4, action: 'I\'ll add one!' },
        ],
    },
    'canvas-studio:use-layers': {
        id: 'canvas-studio:use-layers',
        name: 'Work with Layers',
        steps: [
            { target: 'canvas-layers', title: 'Layers Panel', content: 'Use layers to reorder, group, and manage elements. This step completes when you interact with the layers panel.', placement: 'left', spotlightPadding: 4, action: 'I\'ll try it!' },
        ],
    },

    // ── Design Agent ───────────────────────────────────────────
    'design-agent:open-agent': {
        id: 'design-agent:open-agent',
        name: 'Meet Your Design Agent',
        steps: [
            { target: 'agent-chat', title: 'Your AI Design Partner', content: 'The Design Agent understands your brand and creates designs through conversation. Just tell it what you need!', placement: 'top', spotlightPadding: 8 },
            { target: 'agent-input', title: 'Start Chatting', content: 'Type a message to get started. This step completes when you view the agent interface.', placement: 'top', action: 'Complete Step!' },
        ],
    },
    'design-agent:send-message': {
        id: 'design-agent:send-message',
        name: 'Give It a Task',
        steps: [
            { target: 'agent-input', title: 'Send a Design Request', content: 'Try: "Create a social media post for a coffee shop" or "Design a logo for my brand". This step completes when you send a message.', placement: 'top', spotlightPadding: 6, action: 'I\'ll send one!' },
        ],
    },
    'design-agent:apply-design': {
        id: 'design-agent:apply-design',
        name: 'Use & Iterate',
        steps: [
            { target: 'agent-chat', title: 'Review & Download', content: 'When the agent generates a design, you can download it or ask for changes. This step completes when you download an agent creation.', placement: 'top', spotlightPadding: 8, action: 'I\'ll try it!' },
        ],
    },

    // ── Workflows & Builder ────────────────────────────────────
    'workflows-builder:browse-templates': {
        id: 'workflows-builder:browse-templates',
        name: 'Browse Templates',
        steps: [
            { target: 'workflows-templates', title: 'Workflow Templates', content: 'Browse pre-built workflows created by the community. Each chains multiple AI steps together.', placement: 'bottom', spotlightPadding: 6 },
            { target: 'workflows-templates', title: 'Explore the Library', content: 'Click on any template to see details. This step completes as you browse.', placement: 'bottom', action: 'Complete Step!' },
        ],
    },
    'workflows-builder:run-workflow': {
        id: 'workflows-builder:run-workflow',
        name: 'Run a Workflow',
        steps: [
            { target: 'workflows-templates', title: 'Pick & Run', content: 'Select any workflow and click the Run button. This step completes when you execute a workflow.', placement: 'bottom', spotlightPadding: 6, action: 'I\'ll run one!' },
        ],
    },
    'workflows-builder:create-workflow': {
        id: 'workflows-builder:create-workflow',
        name: 'Build Your Own',
        steps: [
            { target: 'workflows-create', title: 'Workflow Builder', content: 'Connect nodes to create your own automation pipeline. This step completes when you save a workflow.', placement: 'bottom', spotlightPadding: 4, action: 'I\'ll build one!' },
        ],
    },

    // ── Video Creation ─────────────────────────────────────────
    'video-creation:choose-video-model': {
        id: 'video-creation:choose-video-model',
        name: 'Explore Video Models',
        steps: [
            { target: 'model-selector', title: 'Video AI Models', content: 'FlyPic supports Kling, Wan, Luma Ray and more. Each model has different strengths for motion and style.', placement: 'top', spotlightPadding: 4 },
            { target: 'model-selector', title: 'Pick a Video Model', content: 'Select a model to continue. This step completes when you change the model.', placement: 'top', action: 'I\'ll pick one!' },
        ],
    },
    'video-creation:generate-video': {
        id: 'video-creation:generate-video',
        name: 'Generate a Video',
        steps: [
            { target: 'prompt-input', title: 'Describe a Scene', content: 'Enter a prompt with motion: "Waves crashing on a beach at sunset, cinematic slow motion".', placement: 'top', spotlightPadding: 8 },
            { target: 'generate-button', title: 'Generate Video', content: 'Hit generate! This step completes when video generation starts.', placement: 'top', action: 'I\'ll generate!' },
        ],
    },
};

// Page-level tours (kept for first-visit orientation)
export const TOURS: Record<string, Tour> = {
    welcome: {
        id: 'welcome',
        name: 'Welcome to FlyPic',
        steps: [
            { target: 'sidebar-nav', title: 'Your Creative Hub', content: 'This is your navigation sidebar. Access all tools — image generation, video, AI design agent, workflows, and more.', placement: 'right', spotlightPadding: 8 },
            { target: 'credits-display', title: 'Your AI keys', content: 'Your AI keys — add your own keys for unlimited generations', placement: 'bottom' },
            { target: 'user-menu', title: 'Your Account', content: 'Access your profile, settings, themes, and subscription here.', placement: 'bottom' },
        ],
    },
};

// Map AppMode to page-level tour (welcome only now)
export const PAGE_TOUR_MAP: Record<string, string> = {};

// Tours that complete the onboarding step when the tour itself finishes.
// These are "explore" steps where going through the guided tour IS the task.
const TOUR_COMPLETES_ONBOARDING = new Set([
    'getting-started:explore-dashboard',
    'design-agent:open-agent',
    'workflows-builder:browse-templates',
    'canvas-studio:open-canvas',
]);

// ═══════════════════════════════════════════════════════════════
// CONTEXT
// ═══════════════════════════════════════════════════════════════

const WalkthroughContext = createContext<WalkthroughState | null>(null);

export function useWalkthrough() {
    const ctx = useContext(WalkthroughContext);
    if (!ctx) throw new Error('useWalkthrough must be used within WalkthroughProvider');
    return ctx;
}

// ═══════════════════════════════════════════════════════════════
// PROVIDER
// ═══════════════════════════════════════════════════════════════

const STORAGE_KEY = 'flypic_walkthrough_completed';

export function WalkthroughProvider({ children }: { children: React.ReactNode }) {
    const [activeTour, setActiveTour] = useState<Tour | null>(null);
    const [currentStep, setCurrentStep] = useState(0);
    const [dbTours, setDbTours] = useState<Record<string, Tour>>({});
    const [completedTours, setCompletedTours] = useState<string[]>(() => {
        if (typeof window !== 'undefined') {
            try {
                return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
            } catch { return []; }
        }
        return [];
    });

    // Load admin-managed tours from DB (override hardcoded ones)
    useEffect(() => {
        fetch('/api/guided-tours')
            .then(r => r.ok ? r.json() : null)
            .then(data => { if (data?.tours) setDbTours(data.tours); })
            .catch(() => {});
    }, []);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(completedTours));
        }
    }, [completedTours]);

    const markCompleted = useCallback((tourId: string) => {
        setCompletedTours(prev => prev.includes(tourId) ? prev : [...prev, tourId]);
        // For "explore" tours, completing the tour = completing the onboarding step
        if (TOUR_COMPLETES_ONBOARDING.has(tourId)) {
            const [courseId, stepId] = tourId.split(':');
            if (courseId && stepId) {
                dispatchOnboardingComplete(courseId, stepId);
            }
        }
    }, []);

    const startTour = useCallback((tour: Tour) => {
        setActiveTour(tour);
        setCurrentStep(0);
        tour.steps[0]?.onEnter?.();
    }, []);

    const startTourIfNew = useCallback((tour: Tour) => {
        if (!completedTours.includes(tour.id)) {
            startTour(tour);
        }
    }, [completedTours, startTour]);

    const nextStep = useCallback(() => {
        if (!activeTour) return;
        if (currentStep < activeTour.steps.length - 1) {
            const next = currentStep + 1;
            setCurrentStep(next);
            activeTour.steps[next]?.onEnter?.();
        } else {
            markCompleted(activeTour.id);
            setActiveTour(null);
            setCurrentStep(0);
        }
    }, [activeTour, currentStep, markCompleted]);

    const prevStep = useCallback(() => {
        if (currentStep > 0) {
            const prev = currentStep - 1;
            setCurrentStep(prev);
            activeTour?.steps[prev]?.onEnter?.();
        }
    }, [activeTour, currentStep]);

    const skipTour = useCallback(() => {
        if (activeTour) {
            markCompleted(activeTour.id);
            setActiveTour(null);
            setCurrentStep(0);
        }
    }, [activeTour, markCompleted]);

    const endTour = useCallback(() => {
        setActiveTour(null);
        setCurrentStep(0);
    }, []);

    const isTourCompleted = useCallback((tourId: string) => completedTours.includes(tourId), [completedTours]);

    // DB tours override hardcoded ones
    const getTour = useCallback((key: string): Tour | undefined => {
        return dbTours[key] || STEP_TOURS[key];
    }, [dbTours]);

    return (
        <WalkthroughContext.Provider value={{
            activeTour, currentStep, completedTours,
            startTour, nextStep, prevStep, skipTour, endTour,
            isTourCompleted, startTourIfNew, getTour,
        }}>
            {children}
            <WalkthroughOverlay />
        </WalkthroughContext.Provider>
    );
}

// ═══════════════════════════════════════════════════════════════
// OVERLAY COMPONENT — Spotlight + Tooltip
// ═══════════════════════════════════════════════════════════════

function WalkthroughOverlay() {
    const { activeTour, currentStep, nextStep, prevStep, skipTour } = useWalkthrough();
    const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
    const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number; placement: string }>({ top: 0, left: 0, placement: 'bottom' });
    const tooltipRef = useRef<HTMLDivElement>(null);
    const rafRef = useRef<number>(0);

    const step = activeTour?.steps[currentStep] ?? null;

    useEffect(() => {
        if (!step) {
            setTargetRect(null);
            return;
        }

        const findAndTrack = () => {
            const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
            if (el) {
                const rect = el.getBoundingClientRect();
                setTargetRect(rect);
                if (rect.top < 0 || rect.bottom > window.innerHeight) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            } else {
                setTargetRect(null);
            }
        };

        const timeout = setTimeout(findAndTrack, 150);
        const track = () => {
            findAndTrack();
            rafRef.current = requestAnimationFrame(track);
        };
        rafRef.current = requestAnimationFrame(track);

        return () => {
            clearTimeout(timeout);
            cancelAnimationFrame(rafRef.current);
        };
    }, [step]);

    useEffect(() => {
        if (!targetRect || !tooltipRef.current) return;

        const tooltip = tooltipRef.current;
        const tWidth = tooltip.offsetWidth;
        const tHeight = tooltip.offsetHeight;
        const padding = step?.spotlightPadding ?? 12;
        const gap = 16;
        const viewport = { width: window.innerWidth, height: window.innerHeight };

        let placement = step?.placement || 'auto';
        if (placement === 'auto') {
            const spaceBelow = viewport.height - targetRect.bottom - padding;
            const spaceAbove = targetRect.top - padding;
            const spaceRight = viewport.width - targetRect.right - padding;
            const spaceLeft = targetRect.left - padding;
            if (spaceBelow >= tHeight + gap) placement = 'bottom';
            else if (spaceAbove >= tHeight + gap) placement = 'top';
            else if (spaceRight >= tWidth + gap) placement = 'right';
            else if (spaceLeft >= tWidth + gap) placement = 'left';
            else placement = 'bottom';
        }

        let top = 0, left = 0;
        switch (placement) {
            case 'bottom': top = targetRect.bottom + padding + gap; left = targetRect.left + targetRect.width / 2 - tWidth / 2; break;
            case 'top': top = targetRect.top - padding - gap - tHeight; left = targetRect.left + targetRect.width / 2 - tWidth / 2; break;
            case 'right': top = targetRect.top + targetRect.height / 2 - tHeight / 2; left = targetRect.right + padding + gap; break;
            case 'left': top = targetRect.top + targetRect.height / 2 - tHeight / 2; left = targetRect.left - padding - gap - tWidth; break;
        }
        left = Math.max(12, Math.min(viewport.width - tWidth - 12, left));
        top = Math.max(12, Math.min(viewport.height - tHeight - 12, top));
        setTooltipPos({ top, left, placement });
    }, [targetRect, step]);

    if (!activeTour || !step) return null;
    // Don't render until we've found the target element
    if (!targetRect) return null;

    const totalSteps = activeTour.steps.length;
    const padding = step.spotlightPadding ?? 12;
    const isLast = currentStep === totalSteps - 1;

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-[99999] pointer-events-none">
                {/* Backdrop with spotlight hole */}
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3 }}
                    className="absolute inset-0 pointer-events-auto"
                    onClick={skipTour}
                >
                    <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                            <mask id="spotlight-mask">
                                <rect width="100%" height="100%" fill="white" />
                                {targetRect && (
                                    <motion.rect
                                        initial={{ opacity: 0 }}
                                        animate={{ x: targetRect.left - padding, y: targetRect.top - padding, width: targetRect.width + padding * 2, height: targetRect.height + padding * 2, opacity: 1 }}
                                        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                                        rx="16" ry="16" fill="black"
                                    />
                                )}
                            </mask>
                        </defs>
                        <rect width="100%" height="100%" fill="rgba(0,0,0,0.70)" mask="url(#spotlight-mask)" />
                    </svg>
                </motion.div>

                {/* Spotlight glow ring */}
                {targetRect && (
                    <motion.div
                        className="absolute rounded-2xl pointer-events-none"
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1, x: targetRect.left - padding - 2, y: targetRect.top - padding - 2, width: targetRect.width + padding * 2 + 4, height: targetRect.height + padding * 2 + 4 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                        style={{ boxShadow: '0 0 0 2px rgba(139,92,246,0.5), 0 0 30px 4px rgba(139,92,246,0.15), inset 0 0 20px rgba(139,92,246,0.05)' }}
                    />
                )}

                {/* Pulsing ring */}
                {targetRect && (
                    <motion.div
                        className="absolute rounded-2xl pointer-events-none border-2 border-violet-500/30"
                        animate={{ x: targetRect.left - padding - 6, y: targetRect.top - padding - 6, width: targetRect.width + padding * 2 + 12, height: targetRect.height + padding * 2 + 12, opacity: [0.5, 0, 0.5], scale: [1, 1.03, 1] }}
                        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                    />
                )}

                {/* Tooltip */}
                <motion.div
                    ref={tooltipRef}
                    key={`step-${currentStep}`}
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1, top: tooltipPos.top, left: tooltipPos.left }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    className="absolute w-[340px] max-w-[calc(100vw-24px)] pointer-events-auto"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="relative rounded-2xl overflow-hidden">
                        <div className="backdrop-blur-2xl bg-gradient-to-b from-white/[0.12] to-white/[0.04] border border-white/[0.12] rounded-2xl shadow-2xl shadow-black/40">
                            <div className="absolute top-0 left-6 right-6 h-px bg-gradient-to-r from-transparent via-violet-400/40 to-transparent" />

                            {/* Header */}
                            <div className="px-5 pt-4 pb-2 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <div className="p-1.5 rounded-lg bg-violet-500/15 border border-violet-500/20">
                                        <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                                    </div>
                                    <div>
                                        <p className="text-[9px] font-bold uppercase tracking-wider text-violet-400/70">{activeTour.name}</p>
                                        <h3 className="text-sm font-semibold text-white leading-tight">{step.title}</h3>
                                    </div>
                                </div>
                                <button onClick={skipTour} className="p-1.5 rounded-lg hover:bg-white/[0.08] transition-colors group">
                                    <X className="w-3.5 h-3.5 text-neutral-500 group-hover:text-white transition-colors" />
                                </button>
                            </div>

                            {/* Content */}
                            <div className="px-5 pb-3">
                                <p className="text-[13px] text-neutral-300 leading-relaxed">{step.content}</p>
                            </div>

                            {/* Footer */}
                            <div className="px-5 pb-4 flex items-center justify-between">
                                <div className="flex items-center gap-1.5">
                                    {Array.from({ length: totalSteps }).map((_, i) => (
                                        <div key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i === currentStep ? 'w-6 bg-gradient-to-r from-violet-500 to-purple-500' : i < currentStep ? 'w-1.5 bg-violet-500/40' : 'w-1.5 bg-white/[0.08]'}`} />
                                    ))}
                                    <span className="ml-2 text-[10px] text-neutral-600 tabular-nums">{currentStep + 1}/{totalSteps}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    {currentStep > 0 && (
                                        <button onClick={prevStep} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-all">
                                            <ChevronLeft className="w-3 h-3" /> Back
                                        </button>
                                    )}
                                    {!isLast && (
                                        <button onClick={skipTour} className="px-2.5 py-1.5 rounded-lg text-xs text-neutral-500 hover:text-neutral-300 transition-colors">Skip</button>
                                    )}
                                    <button onClick={nextStep} className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-xs font-semibold shadow-lg shadow-violet-500/20 transition-all hover:shadow-violet-500/30 active:scale-95">
                                        {step.action || (isLast ? 'Done' : 'Next')}
                                        {!isLast && !step.action && <ChevronRight className="w-3 h-3" />}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Arrow pointers */}
                        {targetRect && tooltipPos.placement === 'bottom' && (
                            <div className="absolute -top-2 left-1/2 -translate-x-1/2">
                                <div className="w-4 h-4 rotate-45 bg-gradient-to-br from-white/[0.12] to-white/[0.04] border-l border-t border-white/[0.12]" />
                            </div>
                        )}
                        {targetRect && tooltipPos.placement === 'top' && (
                            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2">
                                <div className="w-4 h-4 rotate-45 bg-gradient-to-br from-white/[0.04] to-white/[0.04] border-r border-b border-white/[0.12]" />
                            </div>
                        )}
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}

// ═══════════════════════════════════════════════════════════════
// AUTO-TRIGGER HOOK
// ═══════════════════════════════════════════════════════════════

export function useAutoTour(pageMode: string) {
    const { startTourIfNew, activeTour } = useWalkthrough();
    const hasTriggered = useRef<Record<string, boolean>>({});

    useEffect(() => {
        if (activeTour) return;
        const tourId = PAGE_TOUR_MAP[pageMode];
        if (!tourId || hasTriggered.current[tourId]) return;
        const tour = TOURS[tourId];
        if (!tour) return;
        hasTriggered.current[tourId] = true;
        const timer = setTimeout(() => { startTourIfNew(tour); }, 800);
        return () => clearTimeout(timer);
    }, [pageMode, activeTour, startTourIfNew]);
}
