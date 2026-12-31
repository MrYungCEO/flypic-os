'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Crown, KeyRound } from 'lucide-react';
import { type PlanTier } from '@/lib/plans/features';
import { CATALOG_PLANS, BYOK_UNLIMITED_LABEL, planFeatureList } from '@/lib/plans/catalog';
import { PLAN_PRICES } from '@/lib/plans/features';
import {
    ByokValueStrip,
    CollapsibleComparison,
    PLAN_ICONS,
    PlanCards,
    PricingTrustRow,
    useCheckout,
} from '@/components/plans/PricingKit';

interface Plan {
    id: PlanTier;
    name: string;
    price: number;
    features: string[];
    popular?: boolean;
    icon: React.ElementType;
    description: string;
}

// Re-exported for existing callers (BillingPage etc.).
export { BYOK_UNLIMITED_LABEL, PLAN_PRICES, planFeatureList };

/** Free / Starter $9 / Pro $29 — the only plans sold (Creator/Studio are archived). */
export const PLANS: Plan[] = CATALOG_PLANS.map((p) => ({ ...p, icon: PLAN_ICONS[p.id] }));

interface PricingModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentPlan?: string;
    /** @deprecated credits are retired (BYOK) — accepted for caller compatibility, never rendered. */
    credits?: number;
    /** 'feature_lock' frames the dialog around a locked feature; anything else is a generic upgrade prompt. */
    trigger?: string;
    title?: string;
    subtitle?: string;
}

/**
 * Plan picker dialog: BYOK value strip → Free / Starter / Pro cards →
 * collapsible feature comparison → trust row. UpgradeModal renders this too.
 */
export function PricingModal({ isOpen, onClose, currentPlan = 'free', trigger, title, subtitle }: PricingModalProps) {
    const { subscribing, error, checkout } = useCheckout();

    useEffect(() => {
        if (!isOpen) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = prev;
            window.removeEventListener('keydown', onKey);
        };
    }, [isOpen, onClose]);

    const featureLock = trigger === 'feature_lock';

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fp-kit fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4"
                >
                    <div className="fp-backdrop absolute inset-0" onClick={onClose} />

                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="pricing-modal-title"
                        data-testid="pricing-modal"
                        initial={{ opacity: 0, y: 28, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 28, scale: 0.98 }}
                        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                        className="fp-sheet relative max-h-[94dvh] w-full max-w-5xl overflow-y-auto overscroll-contain rounded-t-[28px] sm:rounded-[28px]"
                    >
                        <div className="h-[2px] w-full" style={{ background: 'linear-gradient(90deg, transparent, #8b5cf6, #d946ef, #ec4899, transparent)' }} />

                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close"
                            className="fp-close absolute right-4 top-4 z-20 rounded-xl p-2 sm:right-5 sm:top-5"
                        >
                            <X className="h-5 w-5" />
                        </button>

                        <div className="px-5 pb-6 pt-7 sm:px-8 sm:pt-9">
                            {/* Header — value prop first */}
                            <div className="mx-auto max-w-2xl pr-8 text-left sm:pr-0 sm:text-center">
                                <span className="fp-chip fp-accent inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.16em]">
                                    {featureLock ? <Crown className="h-3.5 w-3.5" /> : <KeyRound className="h-3.5 w-3.5" />}
                                    {featureLock ? 'Paid feature' : 'Bring your own keys'}
                                </span>
                                <h2 id="pricing-modal-title" className="fp-text mt-3 text-[26px] font-extrabold leading-tight tracking-tight sm:text-[32px]">
                                    {title || (featureLock ? 'Unlock this with a plan' : <>Your keys. <span className="fp-gradient-text">No markup.</span> Unlimited creating.</>)}
                                </h2>
                                <p className="fp-text-2 mt-2 text-sm leading-relaxed">
                                    {subtitle || 'Every plan generates without limits on your own AI keys. Upgrade for faster, smarter ways to create — at a flat monthly price.'}
                                </p>
                            </div>

                            <div className="mt-6">
                                <ByokValueStrip compact />
                            </div>

                            <div className="mt-6">
                                <PlanCards currentPlan={currentPlan} onSelect={checkout} subscribing={subscribing} compact />
                            </div>

                            {error && <p role="alert" className="fp-pain mt-4 text-center text-sm">{error}</p>}

                            <div className="mt-6">
                                <CollapsibleComparison currentPlan={currentPlan} />
                            </div>

                            <PricingTrustRow className="mt-6" />
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
