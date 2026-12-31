import React from 'react';
import {
    Check,
    Loader2,
    ExternalLink,
    Sparkles,
    Crown,
    Star,
    Building2,
    ArrowRight,
    KeyRound,
} from 'lucide-react';
import {
    isPlanTier,
    normalizeTier,
    type PlanTier,
} from '@/lib/plans/features';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { planFeatureList } from '@/lib/plans/catalog';
import { FreeImagesCounter } from '@/components/plans/FreeImagesCounter';
import { SUITE_PRO_OFFER, type SuiteTier } from '@/lib/suite-offer';
import { SuiteBundleStrip, SuiteOfferCards } from '@/components/plans/SuiteOfferCards';
import { SuiteLicenseActivator, type SuiteLicenseStatus } from '@/components/plans/SuiteLicenseActivator';

// ─── Main Component ──────────────────────────────────────────────

export function BillingPage() {
    const [currentPlan, setCurrentPlan] = React.useState<SuiteTier>('free');
    const [licenseStatus, setLicenseStatus] = React.useState<SuiteLicenseStatus | null>(null);
    const [isLoading, setIsLoading] = React.useState(true);
    const [successModal, setSuccessModal] = React.useState<{ plan: string } | null>(null);

    React.useEffect(() => {
        void fetchAccountAndLicense();
    }, []);

    // Detect ?success=true&plan=xxx after redirect from checkout
    React.useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('success') === 'true') {
            const plan = params.get('plan') || 'pro';
            window.history.replaceState({}, '', window.location.pathname);
            setSuccessModal({ plan });
            void fetchAccountAndLicense();
        }
    }, []);

    const fetchAccountAndLicense = async () => {
        try {
            const [userRes, licenseRes] = await Promise.allSettled([
                fetch('/api/user'),
                fetch('/api/license'),
            ]);

            let resolvedTier: SuiteTier = 'free';

            if (userRes.status === 'fulfilled' && userRes.value.ok) {
                const data = await userRes.value.json();
                const norm = normalizeTier(data.subscriptionStatus);
                if (norm === 'pro') resolvedTier = 'pro';
            }

            if (licenseRes.status === 'fulfilled' && licenseRes.value.ok) {
                const lic = await licenseRes.value.json();
                const parsed: SuiteLicenseStatus = {
                    active: !!lic.active,
                    valid: !!lic.valid,
                    tier: lic.tier ?? 'free',
                    apps: Array.isArray(lic.apps) ? lic.apps : [],
                    email: lic.email ?? null,
                    exp: typeof lic.exp === 'number' ? lic.exp : null,
                    source: lic.source ?? 'none',
                };
                setLicenseStatus(parsed);
                if (parsed.active) {
                    resolvedTier = parsed.tier === 'agency' ? 'agency' : 'pro';
                }
            }

            setCurrentPlan(resolvedTier);
        } catch (error) {
            console.error('Failed to fetch billing status:', error);
        } finally {
            setIsLoading(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 className="w-10 h-10 animate-spin text-violet-400" />
            </div>
        );
    }

    const currentOffer = SUITE_PRO_OFFER.tiers[currentPlan];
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
                        <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-60 h-60 bg-violet-500/20 rounded-full blur-[100px]" />
                        <div className="absolute -bottom-20 left-1/2 -translate-x-1/2 w-40 h-40 bg-emerald-500/15 rounded-full blur-[80px]" />

                        <div className="relative p-8 text-center">
                            <div className="mx-auto mb-5 w-20 h-20 rounded-full bg-gradient-to-br from-emerald-500/20 to-violet-500/20 border border-emerald-500/30 flex items-center justify-center">
                                <Sparkles className="w-10 h-10 text-emerald-400" />
                            </div>

                            <h2 className="text-2xl font-bold text-white mb-2">Suite Plan Active!</h2>
                            <p className="text-neutral-400 mb-6">
                                Your <span className="text-white font-semibold capitalize">{successModal.plan}</span> access is now active.
                            </p>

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
                    <h1 className="text-3xl font-bold text-current tracking-tight">Plan &amp; Suite License</h1>
                    <p className="text-sm text-neutral-500 mt-1 tracking-wide">
                        Local GPU models, single renders, storyboard, and pure BYOK are free forever. Upgrade once for Suite Pro across InfiniBot, FlyPic &amp; RoboVoice.
                    </p>
                </div>

                {/* Current plan */}
                <CurrentPlanCard
                    tier={currentPlan}
                    name={currentOffer.name}
                    features={currentOffer.features}
                    licenseActive={!!licenseStatus?.active}
                />

                {/* Suite License Key activation */}
                <section className="fp-kit mx-auto max-w-5xl">
                    <SuiteLicenseActivator
                        onActivated={(next) => {
                            setLicenseStatus(next);
                            if (next.active) {
                                setCurrentPlan(next.tier === 'agency' ? 'agency' : 'pro');
                            }
                        }}
                    />
                </section>

                {/* Unified Suite Plans */}
                <section className="fp-kit space-y-8" data-testid="billing-plans">
                    <div className="mx-auto max-w-2xl text-center">
                        <h2 className="fp-text text-2xl font-extrabold tracking-tight sm:text-3xl">
                            One License. <span className="fp-gradient-text">InfiniBot + FlyPic + RoboVoice.</span>
                        </h2>
                        <p className="fp-text-2 mt-2 text-sm leading-relaxed">
                            {SUITE_PRO_OFFER.subheadline}
                        </p>
                    </div>
                    <div className="mx-auto max-w-5xl space-y-6">
                        <SuiteBundleStrip />
                        <SuiteOfferCards currentTier={currentPlan} />
                    </div>
                </section>

                {/* Manage Subscription / Suite Cloud Pricing */}
                <div className="fp-panel relative rounded-2xl overflow-hidden border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] backdrop-blur-xl">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                    <div className="p-6 lg:p-8">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div>
                                <h3 className="text-lg font-semibold text-current mb-1">Manage Suite Subscription</h3>
                                <p className="text-sm text-neutral-500">
                                    Purchase a unified Suite Pro ($49/mo) or Agency ($199/mo) license, or manage an existing cloud billing plan.
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-3">
                                <a
                                    href={SUITE_PRO_OFFER.pricingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="group relative inline-flex items-center gap-2.5 px-6 py-3 rounded-xl overflow-hidden text-white font-medium bg-gradient-to-r from-violet-600 to-purple-600 hover:brightness-110 transition-all flex-shrink-0"
                                >
                                    <span>Suite Pricing</span>
                                    <ExternalLink className="w-4 h-4" />
                                </a>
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
        </div>
    );
}

// ─── Current Plan ────────────────────────────────────────────────

function CurrentPlanCard({
    tier,
    name,
    features,
    licenseActive,
}: {
    tier: SuiteTier;
    name: string;
    features: readonly string[];
    licenseActive: boolean;
}) {
    const Icon = tier === 'agency' ? Building2 : tier === 'pro' ? Crown : Star;
    const accent =
        tier === 'agency'
            ? { from: 'from-amber-400', to: 'to-orange-500', text: 'text-amber-400', glow: 'rgba(245,158,11,', border: 'border-amber-500/20' }
            : tier === 'pro'
                ? { from: 'from-violet-400', to: 'to-purple-500', text: 'text-violet-400', glow: 'rgba(139,92,246,', border: 'border-violet-500/25' }
                : { from: 'from-neutral-400', to: 'to-slate-500', text: 'text-neutral-300', glow: 'rgba(163,163,163,', border: 'border-neutral-500/20' };

    return (
        <div
            className="relative rounded-2xl overflow-hidden border border-white/[0.06] bg-gradient-to-b from-white/[0.05] to-white/[0.015] backdrop-blur-xl"
            style={{ boxShadow: `0 0 60px -15px ${accent.glow}0.12), 0 20px 40px -15px rgba(0,0,0,0.3)` }}
        >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
            <div className={`absolute -top-20 -left-20 w-60 h-60 rounded-full blur-[100px] opacity-20 bg-gradient-to-br ${accent.from} ${accent.to}`} />

            <div className="relative p-6 lg:p-8">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                    <div className="flex items-center gap-5">
                        <div
                            className={`relative w-16 h-16 rounded-2xl bg-gradient-to-br ${accent.from} ${accent.to} flex items-center justify-center`}
                            style={{ boxShadow: `0 0 25px -5px ${accent.glow}0.4)` }}
                        >
                            <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                            <Icon className="w-8 h-8 text-white relative z-10 drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)]" />
                        </div>
                        <div>
                            <p className="text-[11px] text-neutral-500 uppercase tracking-[0.2em] font-semibold mb-1">
                                {licenseActive ? 'Active Suite License' : 'Current Plan'}
                            </p>
                            <span className="block text-4xl font-bold text-white">{name}</span>
                            {tier === 'free' && <FreeImagesCounter className="mt-2" />}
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
                        {features.map((f) => (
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
