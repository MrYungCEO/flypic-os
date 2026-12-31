'use client';

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, ArrowRight, Zap, Clock, Shield, Check, Image as ImageIcon, Film, Crown, Layers } from 'lucide-react';
import { analytics } from '@/lib/analytics';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { BYOK_PAINS } from '@/lib/plans/comparison';

interface ConversionPopupsProps {
    onLaunch: () => void;
    isSignedIn?: boolean;
}

/**
 * Landing page conversion popups — premium animated modals:
 * 1. Scroll-triggered (50%) — value prop
 * 2. Timed (45s) — bring-your-own-keys offer
 * 3. Exit-intent — last chance
 */
export default function ConversionPopups({ onLaunch, isSignedIn }: ConversionPopupsProps) {
    const [activePopup, setActivePopup] = useState<'scroll' | 'timed' | 'exit' | null>(null);
    const [dismissed, setDismissed] = useState<Set<string>>(new Set());

    const showPopup = useCallback((type: 'scroll' | 'timed' | 'exit') => {
        if (isSignedIn || dismissed.has(type) || activePopup) return;
        setActivePopup(type);
        analytics.track('popup_shown', { type }, 'conversion');
    }, [isSignedIn, dismissed, activePopup]);

    const closePopup = (type: string) => {
        setActivePopup(null);
        setDismissed(prev => new Set(prev).add(type));
        analytics.track('popup_dismissed', { type }, 'conversion');
    };

    const handleCTA = (type: string) => {
        analytics.conversion('popup_cta_click', { type });
        setActivePopup(null);
        setDismissed(prev => new Set(prev).add(type));
        onLaunch();
    };

    // ── Scroll Trigger (50% depth) ────────────────────────────
    useEffect(() => {
        if (isSignedIn) return;
        let triggered = false;
        const handleScroll = () => {
            if (triggered) return;
            const scrollPct = window.scrollY / (document.body.scrollHeight - window.innerHeight);
            if (scrollPct > 0.5) { triggered = true; showPopup('scroll'); }
        };
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, [isSignedIn, showPopup]);

    // ── Timed Trigger (45s) ───────────────────────────────────
    useEffect(() => {
        if (isSignedIn) return;
        const timer = setTimeout(() => showPopup('timed'), 45000);
        return () => clearTimeout(timer);
    }, [isSignedIn, showPopup]);

    // ── Exit Intent ────────────────────────────────────────────
    useEffect(() => {
        if (isSignedIn) return;
        const handleMouseLeave = (e: MouseEvent) => { if (e.clientY <= 0) showPopup('exit'); };
        document.addEventListener('mouseleave', handleMouseLeave);
        return () => document.removeEventListener('mouseleave', handleMouseLeave);
    }, [isSignedIn, showPopup]);

    if (!activePopup) return null;

    return (
        <AnimatePresence>
            <motion.div
                key="popup-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[70] flex items-center justify-center p-4"
                onClick={() => closePopup(activePopup)}
            >
                <motion.div
                    initial={{ backdropFilter: 'blur(0px)' }}
                    animate={{ backdropFilter: 'blur(16px)' }}
                    className="absolute inset-0 bg-black/65"
                />

                {/* ══════════════════════════════════════════════
                     1. SCROLL POPUP — What You Get
                   ══════════════════════════════════════════════ */}
                {activePopup === 'scroll' && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.92, y: 30 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                        className="relative w-full max-w-[440px] rounded-[28px] overflow-hidden"
                        style={{
                            background: 'linear-gradient(170deg, rgba(15,12,28,0.98), rgba(8,6,16,0.99))',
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

                        <button onClick={() => closePopup('scroll')} className="absolute top-5 right-5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-neutral-500 hover:text-white transition-all z-10">
                            <X className="w-4 h-4" />
                        </button>

                        <div className="relative px-8 pt-8 pb-9 text-center">
                            <div className="relative flex justify-center mb-6">
                                <div className="absolute inset-0 flex justify-center items-center">
                                    <div className="w-20 h-20 bg-violet-500/20 rounded-full blur-2xl" />
                                </div>
                                <motion.div animate={{ y: [0, -4, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
                                    <FlyPicLogo size={56} gradient="from-violet-500 to-purple-600" />
                                </motion.div>
                            </div>

                            <h3 className="text-[26px] font-extrabold text-white mb-2 tracking-tight leading-tight">
                                One Studio.<br />Every AI Model.
                            </h3>
                            <p className="text-sm text-neutral-400 mb-7 max-w-[340px] mx-auto leading-relaxed">
                                Stop switching between tools. Generate images, videos, motion transfers, and designs from a single workspace — using whichever AI model fits the job.
                            </p>

                            {/* Real capabilities */}
                            <div className="space-y-2.5 mb-7 text-left max-w-[330px] mx-auto">
                                {[
                                    { icon: Layers, text: '20+ AI models — FLUX, Kling, Seedance, Veo, and more', color: 'text-violet-400', bg: 'bg-violet-500/15' },
                                    { icon: Film, text: 'Image, video, motion transfer, face swap in one place', color: 'text-fuchsia-400', bg: 'bg-fuchsia-500/15' },
                                    { icon: Zap, text: 'Visual workflow builder — automate recurring content', color: 'text-cyan-400', bg: 'bg-cyan-500/15' },
                                    { icon: Shield, text: 'Free tier with no credit card — upgrade only if you want', color: 'text-emerald-400', bg: 'bg-emerald-500/15' },
                                ].map((item, i) => (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, x: -15 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: 0.2 + i * 0.08 }}
                                        className="flex items-start gap-2.5"
                                    >
                                        <div className={`flex-shrink-0 w-5 h-5 rounded-full ${item.bg} flex items-center justify-center mt-0.5`}>
                                            <item.icon className={`w-3 h-3 ${item.color}`} />
                                        </div>
                                        <span className="text-[13px] text-neutral-300 leading-snug">{item.text}</span>
                                    </motion.div>
                                ))}
                            </div>

                            <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.97 }}
                                onClick={() => handleCTA('scroll')}
                                className="group relative w-full py-4 rounded-2xl text-white font-bold text-[15px] overflow-hidden transition-shadow duration-300 hover:shadow-[0_8px_40px_-8px_rgba(139,92,246,0.5)]"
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
                                    Start Creating — It's Free
                                    <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" />
                                </span>
                            </motion.button>
                            <p className="text-[11px] text-neutral-600 mt-3">Bring your own AI keys — unlimited generations, no card required</p>
                        </div>
                    </motion.div>
                )}

                {/* ══════════════════════════════════════════════
                     2. TIMED POPUP — Bring Your Own Keys
                   ══════════════════════════════════════════════ */}
                {activePopup === 'timed' && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.92, y: 30 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                        className="relative w-full max-w-[440px] rounded-[28px] overflow-hidden"
                        style={{
                            background: 'linear-gradient(170deg, rgba(20,14,8,0.98), rgba(12,8,4,0.99))',
                            border: '1px solid rgba(245,158,11,0.15)',
                            boxShadow: '0 0 80px -20px rgba(245,158,11,0.2), 0 32px 64px -20px rgba(0,0,0,0.7)',
                        }}
                        onClick={e => e.stopPropagation()}
                    >
                        <motion.div
                            animate={{ backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'] }}
                            transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
                            className="h-1 w-full"
                            style={{ backgroundImage: 'linear-gradient(90deg, #f59e0b, #f97316, #ef4444, #f97316, #f59e0b)', backgroundSize: '200% 100%' }}
                        />

                        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-80 h-80 bg-amber-500/8 rounded-full blur-[120px] pointer-events-none" />

                        <button onClick={() => closePopup('timed')} className="absolute top-5 right-5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-neutral-500 hover:text-white transition-all z-10">
                            <X className="w-4 h-4" />
                        </button>

                        <div className="relative px-8 pt-8 pb-9 text-center">
                            <div className="relative flex justify-center mb-5">
                                <div className="absolute inset-0 flex justify-center items-center">
                                    <div className="w-20 h-20 bg-amber-500/15 rounded-full blur-2xl" />
                                </div>
                                <motion.div animate={{ rotate: [0, 3, -3, 0] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}>
                                    <FlyPicLogo size={52} gradient="from-amber-500 to-orange-500" />
                                </motion.div>
                            </div>

                            <motion.div
                                animate={{ scale: [1, 1.03, 1] }}
                                transition={{ duration: 2, repeat: Infinity }}
                                className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/[0.1] border border-amber-500/25 mb-5"
                            >
                                <Clock className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                                <span className="text-xs font-bold text-amber-300 uppercase tracking-wider">Still browsing?</span>
                            </motion.div>

                            <h3 className="text-[26px] font-extrabold text-white mb-2 tracking-tight">
                                Create Without Limits<br />With Your Own AI Keys
                            </h3>
                            <p className="text-sm text-neutral-400 mb-6 max-w-[340px] mx-auto leading-relaxed">
                                Sign up in 10 seconds with Google, add your own AI keys, and generate as much as you like. FlyPic never meters your usage — paid plans only unlock extra features.
                            </p>

                            {/* Pain → relief (true on every plan) */}
                            <div className="space-y-2 mb-7 text-left max-w-[340px] mx-auto">
                                {BYOK_PAINS.map((item, i) => (
                                    <motion.div
                                        key={item.pain}
                                        initial={{ opacity: 0, x: -15 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: 0.25 + i * 0.08 }}
                                        className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2"
                                    >
                                        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300/90">
                                            <X className="w-3 h-3" />
                                            {item.pain}
                                        </p>
                                        <p className="mt-0.5 flex items-start gap-1.5 text-[13px] text-neutral-200">
                                            <Check className="mt-0.5 w-3.5 h-3.5 flex-shrink-0 text-amber-400" />
                                            {item.relief}
                                        </p>
                                    </motion.div>
                                ))}
                            </div>

                            <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.97 }}
                                onClick={() => handleCTA('timed')}
                                className="group relative w-full py-4 rounded-2xl text-white font-bold text-[15px] overflow-hidden transition-shadow duration-300 hover:shadow-[0_8px_40px_-8px_rgba(245,158,11,0.5)]"
                                style={{
                                    background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                                    border: '1px solid rgba(245,158,11,0.4)',
                                    boxShadow: '0 8px 32px -4px rgba(245,158,11,0.3), inset 0 1px 0 rgba(255,255,255,0.15)',
                                }}
                            >
                                <motion.div
                                    animate={{ x: ['-100%', '200%'] }}
                                    transition={{ duration: 2.5, repeat: Infinity, repeatDelay: 3, ease: 'easeInOut' }}
                                    className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-[-20deg]"
                                />
                                <span className="relative flex items-center justify-center gap-2">
                                    <Zap className="w-4.5 h-4.5" />
                                    Start Creating Free
                                    <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" />
                                </span>
                            </motion.button>
                            <button onClick={() => closePopup('timed')} className="text-xs text-neutral-600 mt-3 hover:text-neutral-400 transition-colors">
                                Maybe later
                            </button>
                        </div>
                    </motion.div>
                )}

                {/* ══════════════════════════════════════════════
                     3. EXIT INTENT — Last Chance
                   ══════════════════════════════════════════════ */}
                {activePopup === 'exit' && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.92, y: 30 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                        className="relative w-full max-w-[440px] rounded-[28px] overflow-hidden"
                        style={{
                            background: 'linear-gradient(170deg, rgba(18,8,20,0.98), rgba(10,6,14,0.99))',
                            border: '1px solid rgba(236,72,153,0.15)',
                            boxShadow: '0 0 80px -20px rgba(236,72,153,0.2), 0 32px 64px -20px rgba(0,0,0,0.7)',
                        }}
                        onClick={e => e.stopPropagation()}
                    >
                        <motion.div
                            animate={{ backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'] }}
                            transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
                            className="h-1 w-full"
                            style={{ backgroundImage: 'linear-gradient(90deg, #ec4899, #8b5cf6, #ec4899, #8b5cf6, #ec4899)', backgroundSize: '200% 100%' }}
                        />

                        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-80 h-80 bg-pink-500/8 rounded-full blur-[120px] pointer-events-none" />

                        <button onClick={() => closePopup('exit')} className="absolute top-5 right-5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-neutral-500 hover:text-white transition-all z-10">
                            <X className="w-4 h-4" />
                        </button>

                        <div className="relative px-8 pt-8 pb-9 text-center">
                            <div className="relative flex justify-center mb-6">
                                <div className="absolute inset-0 flex justify-center items-center">
                                    <div className="w-20 h-20 bg-pink-500/15 rounded-full blur-2xl" />
                                </div>
                                <motion.div animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}>
                                    <FlyPicLogo size={56} gradient="from-rose-500 to-fuchsia-600" />
                                </motion.div>
                            </div>

                            <h3 className="text-[26px] font-extrabold text-white mb-2 tracking-tight">
                                Wait — You Haven't<br />Tried It Yet
                            </h3>
                            <p className="text-sm text-neutral-400 mb-6 max-w-[340px] mx-auto leading-relaxed">
                                Most creators spend hours juggling Midjourney, Runway, and Canva. FlyPic puts 20+ AI models in one place — type a prompt, pick a model, and generate. That's it.
                            </p>

                            {/* Concrete stats */}
                            <div className="grid grid-cols-3 gap-2.5 mb-7">
                                {[
                                    { value: '20+', label: 'AI Models', icon: Sparkles, color: 'text-violet-400', bg: 'bg-violet-500/10 border-violet-500/15' },
                                    { value: '$0', label: 'To Start', icon: Shield, color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/15' },
                                    { value: '10s', label: 'To Sign Up', icon: Zap, color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/15' },
                                ].map((s, i) => (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: 0.2 + i * 0.1 }}
                                        className={`p-3 rounded-2xl border ${s.bg}`}
                                    >
                                        <s.icon className={`w-4 h-4 ${s.color} mx-auto mb-1.5`} />
                                        <div className="text-lg font-bold text-white">{s.value}</div>
                                        <div className="text-[10px] text-neutral-500 font-medium">{s.label}</div>
                                    </motion.div>
                                ))}
                            </div>

                            <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.97 }}
                                onClick={() => handleCTA('exit')}
                                className="group relative w-full py-4 rounded-2xl text-white font-bold text-[15px] overflow-hidden transition-shadow duration-300 hover:shadow-[0_8px_40px_-8px_rgba(236,72,153,0.5)]"
                                style={{
                                    background: 'linear-gradient(135deg, #ec4899, #8b5cf6)',
                                    border: '1px solid rgba(236,72,153,0.4)',
                                    boxShadow: '0 8px 32px -4px rgba(236,72,153,0.3), inset 0 1px 0 rgba(255,255,255,0.15)',
                                }}
                            >
                                <motion.div
                                    animate={{ x: ['-100%', '200%'] }}
                                    transition={{ duration: 2.5, repeat: Infinity, repeatDelay: 3, ease: 'easeInOut' }}
                                    className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-[-20deg]"
                                />
                                <span className="relative flex items-center justify-center gap-2">
                                    <Sparkles className="w-4.5 h-4.5" />
                                    Try FlyPic Free
                                    <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" />
                                </span>
                            </motion.button>
                            <p className="text-[11px] text-neutral-600 mt-3">Google sign-in — no passwords, no credit card</p>
                        </div>
                    </motion.div>
                )}
            </motion.div>
        </AnimatePresence>
    );
}
