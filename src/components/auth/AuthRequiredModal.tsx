'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, Zap, Image as ImageIcon, Film, Shield, Star, Check, Crown } from 'lucide-react';
import { SignIn, SignUp } from '@clerk/nextjs';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';

interface AuthRequiredModalProps {
    isOpen: boolean;
    onClose: () => void;
    action?: string;
    defaultTab?: 'signin' | 'signup';
}

export function AuthRequiredModal({ isOpen, onClose, action, defaultTab = 'signin' }: AuthRequiredModalProps) {
    const [tab, setTab] = React.useState<'signin' | 'signup'>(defaultTab);

    React.useEffect(() => { setTab(defaultTab); }, [defaultTab]);

    if (!isOpen) return null;

    const clerkAppearance = {
        elements: {
            rootBox: 'w-full',
            card: 'bg-transparent shadow-none p-0',
            headerTitle: 'hidden',
            headerSubtitle: 'hidden',
            socialButtonsBlockButton: 'bg-white/[0.06] border-white/[0.08] text-white hover:bg-white/[0.12] rounded-xl transition-all',
            socialButtonsBlockButton__google: 'bg-white/[0.1] border-violet-500/30 text-white hover:bg-white/[0.15] rounded-xl transition-all py-3 shadow-lg shadow-violet-500/10 ring-1 ring-violet-500/20',
            socialButtonsBlockButtonText: 'text-sm font-medium',
            socialButtonsBlockButtonText__google: 'text-sm font-bold text-white',
            formButtonPrimary: 'bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 rounded-xl text-sm font-bold shadow-lg shadow-violet-600/20 transition-all',
            formFieldInput: 'bg-white/[0.05] border-white/[0.08] text-white rounded-xl focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/20 transition-all',
            formFieldLabel: 'text-neutral-400 text-xs font-medium',
            footerActionLink: 'text-violet-400 hover:text-violet-300 font-medium',
            identityPreviewEditButton: 'text-violet-400 hover:text-violet-300',
            dividerLine: 'bg-white/[0.06]',
            dividerText: 'text-neutral-500 text-xs',
            formFieldAction: 'text-violet-400 hover:text-violet-300 text-xs',
            footer: 'hidden',
        },
    };

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            >
                {/* Backdrop */}
                <motion.div
                    initial={{ backdropFilter: 'blur(0px)' }}
                    animate={{ backdropFilter: 'blur(20px)' }}
                    className="absolute inset-0 bg-black/70"
                    onClick={onClose}
                />

                {/* Ambient glow */}
                <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[500px] h-[500px] bg-violet-600/8 rounded-full blur-[180px] pointer-events-none" />

                {/* Modal */}
                <motion.div
                    initial={{ opacity: 0, scale: 0.92, y: 25 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 15 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className="relative w-full max-w-[440px] rounded-[28px] overflow-hidden"
                    style={{
                        background: 'linear-gradient(170deg, rgba(15,12,28,0.98), rgba(8,6,16,0.99))',
                        border: '1px solid rgba(139,92,246,0.12)',
                        boxShadow: '0 0 80px -20px rgba(139,92,246,0.2), 0 32px 64px -20px rgba(0,0,0,0.6)',
                    }}
                >
                    {/* Animated gradient bar */}
                    <motion.div
                        animate={{ backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'] }}
                        transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
                        className="h-[2px] w-full"
                        style={{ backgroundImage: 'linear-gradient(90deg, #8b5cf6, #a855f7, #d946ef, #a855f7, #8b5cf6)', backgroundSize: '200% 100%' }}
                    />

                    {/* Left edge shine */}
                    <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/10 to-transparent" />

                    {/* Close */}
                    <button
                        onClick={onClose}
                        className="absolute top-5 right-5 z-10 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-neutral-500 hover:text-white transition-all"
                    >
                        <X className="w-4 h-4" />
                    </button>

                    {/* Header */}
                    <div className="flex flex-col items-center pt-8 pb-5 px-6">
                        {/* Logo with animated glow */}
                        <div className="relative mb-5">
                            <motion.div
                                animate={{ opacity: [0.2, 0.4, 0.2], scale: [1, 1.15, 1] }}
                                transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                                className="absolute inset-0 bg-violet-500/20 blur-2xl rounded-full scale-150"
                            />
                            <motion.div animate={{ y: [0, -3, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
                                <FlyPicLogo size={60} gradient="from-violet-500 to-purple-600" className="relative" />
                            </motion.div>
                        </div>

                        <h2 className="text-[22px] font-extrabold text-white text-center tracking-tight">
                            {tab === 'signin' ? 'Welcome Back' : 'Create Your Free Account'}
                        </h2>
                        <p className="text-sm text-neutral-400 mt-1.5 text-center max-w-[300px]">
                            {action
                                ? `Sign in to ${action}`
                                : tab === 'signin'
                                    ? 'Sign in to continue creating with AI'
                                    : 'Bring your own AI keys — unlimited generations, no card required'
                            }
                        </p>

                        {/* What you get — signup only */}
                        {tab === 'signup' && (
                            <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                className="mt-4 flex items-center gap-4"
                            >
                                {[
                                    { icon: Zap, text: 'Unlimited with your AI keys' },
                                    { icon: Sparkles, text: '50+ AI models' },
                                    { icon: Shield, text: 'No card needed' },
                                ].map((b, i) => (
                                    <div key={i} className="flex items-center gap-1.5">
                                        <b.icon className="w-3 h-3 text-violet-400" />
                                        <span className="text-[10px] text-neutral-500 font-medium">{b.text}</span>
                                    </div>
                                ))}
                            </motion.div>
                        )}
                    </div>

                    {/* Tab Switcher */}
                    <div className="px-6 pb-4">
                        <div className="flex p-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                            {(['signin', 'signup'] as const).map(t => (
                                <button
                                    key={t}
                                    onClick={() => setTab(t)}
                                    className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold transition-all duration-200 ${
                                        tab === t
                                            ? 'text-white shadow-sm'
                                            : 'text-neutral-500 hover:text-neutral-300'
                                    }`}
                                    style={tab === t ? {
                                        background: 'linear-gradient(135deg, rgba(124,58,237,0.15), rgba(147,51,234,0.15))',
                                        border: '1px solid rgba(139,92,246,0.2)',
                                    } : undefined}
                                >
                                    {t === 'signin' ? 'Sign In' : 'Sign Up'}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Clerk Auth */}
                    <div className="px-6 pb-5">
                        {tab === 'signin' ? (
                            <SignIn appearance={clerkAppearance} routing="hash" />
                        ) : (
                            <SignUp appearance={clerkAppearance} routing="hash" />
                        )}
                    </div>

                    {/* Benefits Footer */}
                    <div className="px-6 pb-6 pt-4 border-t border-white/[0.04]">
                        <div className="flex flex-col items-center gap-3">
                            <div className="flex items-center gap-4">
                                {[
                                    { icon: Zap, text: 'Unlimited with your AI keys' },
                                    { icon: ImageIcon, text: '4K images' },
                                    { icon: Film, text: 'Video generation' },
                                    { icon: Crown, text: 'All AI models' },
                                ].map((b, i) => (
                                    <div key={i} className="flex items-center gap-1.5 text-[10px] text-neutral-500">
                                        <b.icon className="w-3 h-3 text-violet-400/60" />
                                        <span>{b.text}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="flex items-center gap-1">
                                <Shield className="w-3 h-3 text-emerald-400/60" />
                                <span className="text-[10px] text-neutral-600 ml-1">Free forever plan available</span>
                            </div>
                        </div>
                    </div>

                    {/* Bottom shine */}
                    <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-purple-500/15 to-transparent" />
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
}
