import React from 'react';
import {
    Zap,
    Check,
    Loader2,
    ExternalLink,
    Sparkles,
    Crown,
    Star,
    ArrowRight,
    KeyRound,
} from 'lucide-react';
import {
    FEATURE_LABELS,
    PLAN_LABELS,
    PLAN_TIERS,
    featureLabel,
    getConcurrency,
    hasFeature,
    isPlanTier,
    type BaseFeature,
    type PlanTier,
} from '@/lib/plans/features';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { BYOK_UNLIMITED_LABEL, FREE_DAILY_LABEL, PLAN_DESCRIPTIONS, planFeatureList } from '@/lib/plans/catalog';
import { PLAN_PRICES, normalizeTier } from '@/lib/plans/features';
import { FreeImagesCounter } from '@/components/plans/FreeImagesCounter';
import { ByokValueStrip, PlanCards, PlanComparison, PricingFaq, PricingTrustRow } from '@/components/plans/PricingKit';

// ─── Types ───────────────────────────────────────────────────────

interface PlanFeature {
    text: string;
    included: boolean;
}

interface Plan {
    id: PlanTier;
    name: string;
    subtitle: string;
    price: number;
    features: PlanFeature[];
    popular?: boolean;
    accentColor: 'silver' | 'blue' | 'purple' | 'pink' | 'amber';
    icon: React.ElementType;
}

// ─── Plan Data ───────────────────────────────────────────────────
// Plans sell feature access only. Everything shown here is derived from the
// PLAN_FEATURES matrix in src/lib/plans/features.ts.

// Only Free / Starter $9 / Pro $29 are sold — Creator/Studio are archived.
const PLAN_STYLE: Record<PlanTier, Pick<Plan, 'subtitle' | 'accentColor' | 'icon' | 'popular'>> = {
    free: { subtitle: PLAN_DESCRIPTIONS.free, accentColor: 'silver', icon: Star },
    starter: { subtitle: PLAN_DESCRIPTIONS.starter, accentColor: 'blue', icon: Zap },
    pro: { subtitle: PLAN_DESCRIPTIONS.pro, accentColor: 'purple', icon: Crown, popular: true },
};

const BASE_FEATURES = Object.keys(FEATURE_LABELS) as BaseFeature[];

const PLANS: Plan[] = PLAN_TIERS.map((tier) => ({
    id: tier,
    name: PLAN_LABELS[tier].toUpperCase(),
    price: PLAN_PRICES[tier],
    features: [
        ...(tier === 'free' ? [{ text: FREE_DAILY_LABEL, included: true }] : []),
        { text: BYOK_UNLIMITED_LABEL, included: true },
        { text: featureLabel(`concurrency:${getConcurrency(tier)}`), included: true },
        ...BASE_FEATURES.map((f) => ({ text: featureLabel(f), included: hasFeature(tier, f) })),
    ],
    ...PLAN_STYLE[tier],
}));

const ACCENT = {
    silver: { from: 'from-neutral-400', to: 'to-slate-500', text: 'text-neutral-300', glow: 'rgba(163,163,163,', border: 'border-neutral-500/20' },
    blue: { from: 'from-blue-400', to: 'to-cyan-500', text: 'text-blue-400', glow: 'rgba(59,130,246,', border: 'border-blue-500/20' },
    purple: { from: 'from-violet-400', to: 'to-purple-500', text: 'text-violet-400', glow: 'rgba(139,92,246,', border: 'border-violet-500/25' },
    pink: { from: 'from-pink-400', to: 'to-rose-500', text: 'text-pink-400', glow: 'rgba(236,72,153,', border: 'border-pink-500/20' },
    amber: { from: 'from-amber-400', to: 'to-orange-500', text: 'text-amber-400', glow: 'rgba(245,158,11,', border: 'border-amber-500/20' },
};

// ─── Main Component ──────────────────────────────────────────────

export function BillingPage() {
    const [currentPlan, setCurrentPlan] = React.useState<string>('free');
    const [isLoading, setIsLoading] = React.useState(true);
    const [subscribing, setSubscribing] = React.useState<string | null>(null);
    const [successModal, setSuccessModal] = React.useState<{ plan: string } | null>(null);

    React.useEffect(() => { fetchUserData(); }, []);

    // Detect ?success=true&plan=xxx after redirect from Whop
    React.useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('success') === 'true') {
            const plan = params.get('plan') || '';

            // Clean the URL
            window.history.replaceState({}, '', window.location.pathname);

            // Poll for the updated plan (webhook may take a few seconds)
            let attempts = 0;
            const poll = async () => {
                attempts++;
                try {
                    const res = await fetch('/api/user');
                    if (res.ok) {
                        const data = await res.json();
                        setCurrentPlan(normalizeTier(data.subscriptionStatus));

                        // If the plan updated, or we've polled enough, show modal
                        if (data.subscriptionStatus !== 'free' || attempts >= 6) {
                            setSuccessModal({ plan });
                            return;
                        }
                    }
                } catch {}
                if (attempts < 6) {
                    setTimeout(poll, 2000);
                } else {
                    // Show modal anyway after ~12s
                    setSuccessModal({ plan });
                }
            };
            poll();
        }
    }, []);

    const fetchUserData = async () => {
        try {
            const res = await fetch('/api/user');
            if (res.ok) {
                const data = await res.json();
                setCurrentPlan(normalizeTier(data.subscriptionStatus));
            }
        } catch (error) {
            console.error('Failed to fetch user data:', error);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSubscribe = async (planId: string) => {
        if (planId === 'free') return;
        setSubscribing(planId);
        try {
            const response = await fetch('/api/payments/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ planId }),
            });
            const data = await response.json();
            if (data.url) {
                window.location.href = data.url;
            } else {
                alert(data.error || 'Checkout failed. Please try again.');
            }
        } catch (error) {
            console.error('Checkout error:', error);
            alert('An error occurred. Please try again.');
        } finally {
            setSubscribing(null);
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 className="w-10 h-10 animate-spin text-violet-400" />
            </div>
        );
    }

    const currentPlanData = PLANS.find(p => p.id === currentPlan) || PLANS[0];
    const successTier: PlanTier | null = successModal && isPlanTier(successModal.plan) ? successModal.plan : null;

    return (
        <div className="min-h-full pb-20 overflow-y-auto">
            {/* Success Modal */}
            {successModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center" onClick={() => setSuccessModal(null)}>
                    <div className="absolute inset-0 bg-black/80 backdrop-blur-xl" />
                    <div
                        className="relative mx-4 w-full max-w-md rounded-3xl overflow-hidden border border-violet-500/30 bg-[rgba(12,12,18,0.97)] shadow-2xl shadow-violet-600/20"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Glow */}
                        <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-60 h-60 bg-violet-500/20 rounded-full blur-[100px]" />
                        <div className="absolute -bottom-20 left-1/2 -translate-x-1/2 w-40 h-40 bg-emerald-500/15 rounded-full blur-[80px]" />

                        <div className="relative p-8 text-center">
                            {/* Icon */}
                            <div className="mx-auto mb-5 w-20 h-20 rounded-full bg-gradient-to-br from-emerald-500/20 to-violet-500/20 border border-emerald-500/30 flex items-center justify-center">
                                <Sparkles className="w-10 h-10 text-emerald-400" />
                            </div>

                            <h2 className="text-2xl font-bold text-white mb-2">Payment Successful!</h2>
                            <p className="text-neutral-400 mb-6">
                                Your <span className="text-white font-semibold capitalize">{successModal.plan}</span> plan is now active.
                            </p>

                            {/* What the plan unlocks */}
                            {successTier && (
                                <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 to-violet-500/10 border border-emerald-500/20 text-left">
                                    <p className="text-[11px] text-neutral-500 uppercase tracking-widest font-semibold mb-2">Now unlocked</p>
                                    <ul className="space-y-1.5">
                                        {planFeatureList(successTier).map((f) => (
                                            <li key={f} className="flex items-start gap-2 text-sm text-neutral-300">
                                                <Check className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" strokeWidth={2.5} />
                                                {f}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            <div className="flex gap-3">
                                <button
                                    onClick={() => setSuccessModal(null)}
                                    className="flex-1 py-3 rounded-xl bg-white/5 border border-white/10 text-white font-medium hover:bg-white/10 transition-colors"
                                >
                                    Close
                                </button>
                                <a
                                    href="/app"
                                    className="flex-1 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-purple-700 text-white font-medium text-center hover:opacity-90 transition-opacity"
                                >
                                    Start Creating
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Ambient background */}
            <div className="fixed inset-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[10%] left-[15%] w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] lg:w-[600px] lg:h-[600px] bg-violet-600/[0.04] rounded-full blur-[200px]" />
                <div className="absolute bottom-[20%] right-[10%] w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] lg:w-[500px] lg:h-[500px] bg-cyan-500/[0.03] rounded-full blur-[180px]" />
                <div className="absolute top-[50%] right-[30%] w-[250px] h-[250px] sm:w-[300px] sm:h-[300px] lg:w-[400px] lg:h-[400px] bg-purple-700/[0.03] rounded-full blur-[150px]" />
            </div>

            <div className="relative max-w-[1400px] mx-auto px-4 lg:px-8 py-8 space-y-10">
                {/* Header */}
                <div>
                    <h1 className="text-3xl font-bold text-current tracking-tight">Plan & Billing</h1>
                    <p className="text-sm text-neutral-500 mt-1 tracking-wide">Your plan decides which features you can use. Generations are unlimited with your own AI keys.</p>
                </div>

                {/* Current plan */}
                <CurrentPlanCard currentPlanData={currentPlanData} />

                {/* Plans */}
                <section className="fp-kit space-y-8" data-testid="billing-plans">
                    <div className="mx-auto max-w-2xl text-center">
                        <h2 className="fp-text text-2xl font-extrabold tracking-tight sm:text-3xl">
                            Your keys. <span className="fp-gradient-text">No markup.</span> Unlimited creating.
                        </h2>
                        <p className="fp-text-2 mt-2 text-sm leading-relaxed">
                            Every plan generates without limits on your own AI keys. Upgrade for faster, smarter ways to create — at a flat monthly price.
                        </p>
                    </div>
                    <div className="mx-auto max-w-5xl space-y-8">
                        <ByokValueStrip />
                        <PlanCards currentPlan={currentPlan} onSelect={(tier) => handleSubscribe(tier)} subscribing={isPlanTier(subscribing) ? subscribing : null} />
                        <PricingTrustRow />
                        <div className="space-y-3">
                            <h3 className="fp-text text-lg font-bold">Compare every feature</h3>
                            <PlanComparison currentPlan={currentPlan} stickyTop={0} />
                        </div>
                        <PricingFaq />
                    </div>
                </section>

                {/* Manage Subscription */}
                <div className="fp-panel relative rounded-2xl overflow-hidden border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] backdrop-blur-xl">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                    <div className="p-6 lg:p-8">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div>
                                <h3 className="text-lg font-semibold text-current mb-1">Manage Subscription</h3>
                                <p className="text-sm text-neutral-500">Update payment method, view invoices, or cancel your subscription.</p>
                            </div>
                            <a
                                href="/api/billing-portal"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group relative inline-flex items-center gap-2.5 px-6 py-3 rounded-xl overflow-hidden text-white font-medium transition-all duration-300 hover:shadow-[0_0_20px_-4px_rgba(139,92,246,0.35)] flex-shrink-0"
                            >
                                <div className="absolute inset-0 bg-gradient-to-r from-white/[0.06] to-white/[0.03] border border-white/[0.08] rounded-xl group-hover:from-violet-500/15 group-hover:to-purple-600/10 group-hover:border-violet-500/25 transition-all duration-300" />
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                                <ExternalLink className="w-4 h-4 relative z-10 text-neutral-400 group-hover:text-violet-300 transition-colors" />
                                <span className="relative z-10">Billing Portal</span>
                                <ArrowRight className="w-4 h-4 relative z-10 text-neutral-500 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ─── Current Plan ────────────────────────────────────────────────

function CurrentPlanCard({ currentPlanData }: { currentPlanData: Plan }) {
    const accent = ACCENT[currentPlanData.accentColor];
    const Icon = currentPlanData.icon as React.ComponentType<{ className?: string }>;
    const unlocked = planFeatureList(currentPlanData.id);

    return (
        <div className="relative rounded-2xl overflow-hidden border border-white/[0.06] bg-gradient-to-b from-white/[0.05] to-white/[0.015] backdrop-blur-xl"
            style={{ boxShadow: `0 0 60px -15px ${accent.glow}0.12), 0 20px 40px -15px rgba(0,0,0,0.3)` }}
        >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
            <div className={`absolute -top-20 -left-20 w-60 h-60 rounded-full blur-[100px] opacity-20 bg-gradient-to-br ${accent.from} ${accent.to}`} />

            <div className="relative p-6 lg:p-8">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                    <div className="flex items-center gap-5">
                        <div className={`relative w-16 h-16 rounded-2xl bg-gradient-to-br ${accent.from} ${accent.to} flex items-center justify-center`}
                            style={{ boxShadow: `0 0 25px -5px ${accent.glow}0.4)` }}
                        >
                            <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                            <Icon className="w-8 h-8 text-white relative z-10 drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)]" />
                        </div>
                        <div>
                            <p className="text-[11px] text-neutral-500 uppercase tracking-[0.2em] font-semibold mb-1">Current Plan</p>
                            <span className="block text-4xl font-bold text-white">{PLAN_LABELS[currentPlanData.id]}</span>
                            {currentPlanData.id === 'free' && <FreeImagesCounter className="mt-2" />}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => openProviderSetup()}
                        className={`relative flex items-center gap-3 px-5 py-3 rounded-xl overflow-hidden border ${accent.border} bg-gradient-to-b from-white/[0.06] to-white/[0.02] hover:from-white/[0.1] hover:to-white/[0.04] transition-colors text-left`}
                    >
                        <KeyRound className={`w-5 h-5 ${accent.text}`} />
                        <div>
                            <p className="text-base font-bold text-white">Manage your AI keys</p>
                            <p className="text-[11px] text-neutral-500">Unlimited generations with your own keys</p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-neutral-500" />
                    </button>
                </div>

                <div className="mt-6">
                    <p className="text-neutral-500 text-xs uppercase tracking-wider font-medium mb-3">What your plan unlocks</p>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2">
                        {unlocked.map((f) => (
                            <li key={f} className="flex items-start gap-2 text-sm text-neutral-300">
                                <Check className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" strokeWidth={2.5} />
                                {f}
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </div>
    );
}
