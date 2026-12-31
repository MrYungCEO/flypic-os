'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Zap, Sparkles, ArrowRight, Gift, Flame, Rocket, KeyRound } from 'lucide-react';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { PLAN_FEATURES, PLAN_PRICES, featureLabel, getConcurrency } from '@/lib/plans/features';

// ── Types ──────────────────────────────────────────────────────

interface UpgradeIncentivesProps {
    /** @deprecated credits are retired (BYOK) — accepted for caller compatibility, ignored. */
    credits?: number;
    currentPlan?: string;
    generationCount?: number;
    onUpgrade: () => void;
}

// ── Session helpers ────────────────────────────────────────────

const DEAL_SHOWN_KEY = 'flypic_deal_shown_session';
const MILESTONE_SHOWN_KEY = 'flypic_milestone_shown';

const MILESTONE_GENERATIONS = 5;

/** Features paid plans unlock (everything the top plan has that Free doesn't), from PLAN_FEATURES. */
const PAID_FEATURE_LABELS: string[] = PLAN_FEATURES.pro
    .filter((f) => !f.startsWith('concurrency:') && !PLAN_FEATURES.free.includes(f))
    .map(featureLabel);
const MAX_CONCURRENCY_LABEL = `Up to ${featureLabel(`concurrency:${getConcurrency('pro')}`)}`;

// ════════════════════════════════════════════════════════════════
// LOW CREDIT BANNER — Inline, top of workspace
// ════════════════════════════════════════════════════════════════

/** Retired: there are no credits anymore (BYOK). Kept so existing callers compile; renders nothing. */
export function LowCreditBanner(_props: { credits?: number; currentPlan?: string; onUpgrade?: () => void }) {
    return null;
}

// ════════════════════════════════════════════════════════════════
// CREDITS DEPLETED MODAL — Full-screen interstitial
// ════════════════════════════════════════════════════════════════

/** Retired: there are no credits anymore (BYOK). Kept so existing callers compile; renders nothing. */
export function CreditDepletedModal(_props: { credits?: number; onUpgrade?: () => void; onClose?: () => void }) {
    return null;
}

// ════════════════════════════════════════════════════════════════
// MILESTONE POPUP — After N generations
// ════════════════════════════════════════════════════════════════

export function MilestonePopup({ generationCount, currentPlan, onUpgrade }: {
    generationCount: number; credits?: number; currentPlan?: string; onUpgrade: () => void;
}) {
    const [visible, setVisible] = useState(false);
    const shownRef = useRef(false);

    useEffect(() => {
        if (currentPlan && currentPlan !== 'free') return;
        if (shownRef.current || generationCount < MILESTONE_GENERATIONS) return;
        try { if (sessionStorage.getItem(MILESTONE_SHOWN_KEY)) return; } catch {}
        shownRef.current = true;
        try { sessionStorage.setItem(MILESTONE_SHOWN_KEY, '1'); } catch {}
        const timer = setTimeout(() => setVisible(true), 1500);
        return () => clearTimeout(timer);
    }, [generationCount, currentPlan]);

    const dismiss = () => setVisible(false);
    if (!visible) return null;

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[80] flex items-center justify-center p-4"
                onClick={dismiss}
            >
                <motion.div initial={{ backdropFilter: 'blur(0px)' }} animate={{ backdropFilter: 'blur(16px)' }} className="absolute inset-0 bg-black/60" />
                <motion.div
                    initial={{ opacity: 0, scale: 0.9, y: 30 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className="relative w-full max-w-[420px] rounded-[28px] overflow-hidden"
                    style={{
                        background: 'linear-gradient(170deg, rgba(15,10,28,0.98), rgba(8,5,18,0.99))',
                        border: '1px solid rgba(139,92,246,0.15)',
                        boxShadow: '0 0 80px -20px rgba(139,92,246,0.25), 0 32px 64px -20px rgba(0,0,0,0.7)',
                    }}
                    onClick={e => e.stopPropagation()}
                >
                    <motion.div
                        animate={{ backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'] }}
                        transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
                        className="h-1 w-full"
                        style={{ backgroundImage: 'linear-gradient(90deg, #8b5cf6, #a855f7, #d946ef, #a855f7, #8b5cf6)', backgroundSize: '200% 100%' }}
                    />

                    <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-80 h-80 bg-violet-600/10 rounded-full blur-[120px] pointer-events-none" />

                    <button onClick={dismiss} className="absolute top-5 right-5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-neutral-500 hover:text-white transition-all z-10">
                        <X className="w-4 h-4" />
                    </button>

                    <div className="relative px-8 pt-8 pb-9 text-center">
                        {/* Logo */}
                        <div className="relative flex justify-center mb-5">
                            <motion.div animate={{ opacity: [0.3, 0.5, 0.3] }} transition={{ duration: 2, repeat: Infinity }} className="absolute w-24 h-24 bg-violet-500/15 rounded-full blur-2xl" />
                            <motion.div animate={{ y: [0, -5, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
                                <FlyPicLogo size={52} gradient="from-violet-500 to-fuchsia-600" />
                            </motion.div>
                        </div>

                        {/* Streak badge */}
                        <motion.div
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: 0.2, type: 'spring', damping: 12 }}
                            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-500/[0.08] border border-orange-500/20 mb-5"
                        >
                            <Flame className="w-4 h-4 text-orange-400" />
                            <span className="text-sm font-bold text-orange-300">{generationCount} creations this session</span>
                            <Flame className="w-4 h-4 text-orange-400" />
                        </motion.div>

                        <h3 className="text-[24px] font-extrabold text-white mb-2 tracking-tight">You're on a Roll</h3>
                        <p className="text-sm text-neutral-400 mb-3 leading-relaxed max-w-[320px] mx-auto">
                            You've created {generationCount} pieces already. Generations are unlimited with your own AI keys — a paid plan unlocks more ways to create.
                        </p>

                        {/* Upgrade benefits */}
                        <div className="space-y-2 mb-7 text-left max-w-[300px] mx-auto">
                            {[
                                { text: PAID_FEATURE_LABELS.slice(0, 3).join(', '), icon: Zap, color: 'text-amber-400 bg-amber-500/15' },
                                { text: PAID_FEATURE_LABELS.slice(3).join(', '), icon: Rocket, color: 'text-violet-400 bg-violet-500/15' },
                                { text: MAX_CONCURRENCY_LABEL, icon: Sparkles, color: 'text-cyan-400 bg-cyan-500/15' },
                            ].filter((item) => item.text).map((item, i) => (
                                <motion.div
                                    key={i}
                                    initial={{ opacity: 0, x: -15 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: 0.3 + i * 0.08 }}
                                    className="flex items-start gap-2.5"
                                >
                                    <div className={`flex-shrink-0 w-6 h-6 rounded-lg ${item.color} flex items-center justify-center`}>
                                        <item.icon className="w-3.5 h-3.5" />
                                    </div>
                                    <span className="text-[13px] text-neutral-300">{item.text}</span>
                                </motion.div>
                            ))}
                        </div>

                        {/* BYOK reassurance — no invented social proof */}
                        <div className="flex items-center justify-center gap-1.5 mb-6">
                            <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-[11px] text-emerald-400 font-medium">Your keys, no markup · plans from ${PLAN_PRICES.starter}/mo · cancel anytime</span>
                        </div>

                        {/* CTA */}
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.97 }}
                            onClick={() => { onUpgrade(); dismiss(); }}
                            className="group relative w-full py-4 rounded-2xl text-white font-bold text-[15px] overflow-hidden transition-shadow hover:shadow-[0_8px_40px_-8px_rgba(139,92,246,0.5)]"
                            style={{
                                background: 'linear-gradient(135deg, #7c3aed, #9333ea, #a855f7)',
                                border: '1px solid rgba(168,85,247,0.4)',
                                boxShadow: '0 8px 32px -4px rgba(139,92,246,0.3), inset 0 1px 0 rgba(255,255,255,0.15)',
                            }}
                        >
                            <motion.div
                                animate={{ x: ['-100%', '200%'] }}
                                transition={{ duration: 2.5, repeat: Infinity, repeatDelay: 3, ease: 'easeInOut' }}
                                className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-[-20deg]"
                            />
                            <span className="relative flex items-center justify-center gap-2">
                                <Sparkles className="w-4.5 h-4.5" />
                                See What Plans Unlock
                                <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" />
                            </span>
                        </motion.button>
                        <button onClick={dismiss} className="text-xs text-neutral-600 mt-3 hover:text-neutral-400 transition-colors">Maybe later</button>
                    </div>
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
}

// ════════════════════════════════════════════════════════════════
// DEAL TOAST — Bottom-right, once per session
// ════════════════════════════════════════════════════════════════

export function DealToast({ currentPlan, onUpgrade }: { credits?: number; currentPlan?: string; onUpgrade: () => void }) {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        if (currentPlan && currentPlan !== 'free') return;
        try { if (sessionStorage.getItem(DEAL_SHOWN_KEY)) return; } catch {}
        const timer = setTimeout(() => {
            try { sessionStorage.setItem(DEAL_SHOWN_KEY, '1'); } catch {}
            setVisible(true);
        }, 60_000);
        return () => clearTimeout(timer);
    }, [currentPlan]);

    useEffect(() => {
        if (!visible) return;
        const timer = setTimeout(() => setVisible(false), 18_000);
        return () => clearTimeout(timer);
    }, [visible]);

    if (!visible) return null;

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0, y: 80, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 80, scale: 0.95 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                className="fixed bottom-6 right-6 z-[65] w-[340px]"
            >
                <div className="relative overflow-hidden rounded-[22px]" style={{
                    background: 'linear-gradient(170deg, rgba(15,12,28,0.97), rgba(8,6,16,0.98))',
                    border: '1px solid rgba(139,92,246,0.15)',
                    boxShadow: '0 0 60px -15px rgba(139,92,246,0.15), 0 20px 40px -10px rgba(0,0,0,0.5)',
                }}>
                    {/* Animated top shine */}
                    <motion.div
                        animate={{ backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'] }}
                        transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
                        className="absolute inset-x-0 top-0 h-px"
                        style={{ backgroundImage: 'linear-gradient(90deg, transparent, rgba(139,92,246,0.4), transparent)', backgroundSize: '200% 100%' }}
                    />

                    <button onClick={() => setVisible(false)} className="absolute top-3.5 right-3.5 p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.04] text-neutral-500 hover:text-white transition-all z-10">
                        <X className="w-3.5 h-3.5" />
                    </button>

                    <div className="p-5">
                        <div className="flex items-start gap-3.5">
                            <motion.div animate={{ y: [0, -3, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
                                <FlyPicLogo size={40} gradient="from-violet-500 to-purple-600" />
                            </motion.div>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 mb-1.5">
                                    <Gift className="w-3.5 h-3.5 text-violet-400" />
                                    <span className="text-[11px] font-bold text-violet-300 uppercase tracking-wider">Plans from ${PLAN_PRICES.starter}/mo</span>
                                </div>
                                <p className="text-[13px] font-semibold text-white mb-1">Unlock More Ways to Create</p>
                                <p className="text-[11px] text-neutral-500 mb-3 leading-relaxed">{PAID_FEATURE_LABELS.slice(0, 4).join(', ')} and more. Generations stay unlimited with your own AI keys.</p>

                                {/* Pain → relief (true on every plan) */}
                                <div className="mb-3 rounded-lg bg-white/[0.03] border border-white/[0.05] px-2.5 py-1.5">
                                    <p className="text-[10px] font-semibold text-rose-300/90">Credits draining your wallet?</p>
                                    <p className="text-[10.5px] text-neutral-300">Your own keys, $0 markup, cancel anytime.</p>
                                </div>

                                <motion.button
                                    whileHover={{ scale: 1.02 }}
                                    whileTap={{ scale: 0.97 }}
                                    onClick={() => { onUpgrade(); setVisible(false); }}
                                    className="w-full relative py-2.5 rounded-xl text-white text-xs font-bold overflow-hidden"
                                    style={{
                                        background: 'linear-gradient(135deg, #7c3aed, #9333ea)',
                                        boxShadow: '0 4px 16px -2px rgba(139,92,246,0.3), inset 0 1px 0 rgba(255,255,255,0.12)',
                                    }}
                                >
                                    <motion.div
                                        animate={{ x: ['-100%', '200%'] }}
                                        transition={{ duration: 2, repeat: Infinity, repeatDelay: 4, ease: 'easeInOut' }}
                                        className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent skew-x-[-20deg]"
                                    />
                                    <span className="relative flex items-center justify-center gap-1.5">
                                        <Sparkles className="w-3.5 h-3.5" />
                                        See Plans
                                    </span>
                                </motion.button>
                            </div>
                        </div>
                    </div>

                    {/* Auto-dismiss timer bar */}
                    <motion.div
                        initial={{ scaleX: 1 }}
                        animate={{ scaleX: 0 }}
                        transition={{ duration: 18, ease: 'linear' }}
                        className="h-[3px] origin-left"
                        style={{ background: 'linear-gradient(90deg, #7c3aed, #a855f7)' }}
                    />
                </div>
            </motion.div>
        </AnimatePresence>
    );
}

// ════════════════════════════════════════════════════════════════
// POST-GENERATION NUDGE — Top-center toast
// ════════════════════════════════════════════════════════════════

/** Retired: this nudge was driven by the credit balance. Kept so existing callers compile; renders nothing. */
export function PostGenerationNudge(_props: { credits?: number; currentPlan?: string; onUpgrade?: () => void }) {
    return null;
}

// ════════════════════════════════════════════════════════════════
// COMBINED WRAPPER
// ════════════════════════════════════════════════════════════════

export function UpgradeIncentives({ currentPlan, generationCount = 0, onUpgrade }: UpgradeIncentivesProps) {
    return (
        <>
            <DealToast currentPlan={currentPlan} onUpgrade={onUpgrade} />
            <MilestonePopup generationCount={generationCount} currentPlan={currentPlan} onUpgrade={onUpgrade} />
        </>
    );
}

export default UpgradeIncentives;
