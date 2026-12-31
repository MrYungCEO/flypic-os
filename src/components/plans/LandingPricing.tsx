'use client';

/** Landing-page pricing: value prop → BYOK pains → plan cards → comparison → FAQ. */

import React from 'react';
import { KeyRound } from 'lucide-react';
import { analytics } from '@/lib/analytics';
import { FREE_DAILY_IMAGE_LIMIT, PLAN_LABELS, type PlanTier } from '@/lib/plans/features';
import { PLAN_PITCH } from '@/lib/plans/comparison';
import { ByokValueStrip, PlanCards, PlanComparison, PricingFaq, PricingTrustRow } from './PricingKit';

export function LandingPricing() {
    const track = (tier: PlanTier) =>
        analytics.conversion('cta_click', { cta: PLAN_PITCH[tier].cta, section: 'pricing', plan: PLAN_LABELS[tier] });

    return (
        <div className="fp-kit mx-auto max-w-6xl" data-testid="landing-pricing">
            <div className="mx-auto mb-10 max-w-2xl text-center lg:mb-12">
                <span className="fp-chip fp-accent inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em]">
                    <KeyRound className="h-3.5 w-3.5" aria-hidden />
                    Simple, honest pricing
                </span>
                <h2 className="fp-text mt-5 text-3xl font-light tracking-tight lg:text-5xl">
                    Your keys. <span className="fp-gradient-text font-normal">No markup.</span>
                    <br className="hidden sm:block" /> Unlimited creating.
                </h2>
                <p className="fp-text-2 mx-auto mt-4 max-w-lg text-sm lg:text-base">
                    Bring your own AI keys and generate as much as you like — your provider bills you at its own price.
                    Start free with {FREE_DAILY_IMAGE_LIMIT} images a day, upgrade only for the features you need.
                </p>
            </div>

            <div className="mx-auto max-w-5xl space-y-10">
                <ByokValueStrip />
                <PlanCards ctaHref="/sign-up" onCtaClick={track} />
                <PricingTrustRow />
                <div className="space-y-4">
                    <h3 className="fp-text text-center text-xl font-semibold tracking-tight lg:text-2xl">Compare every feature</h3>
                    <PlanComparison />
                </div>
                <PricingFaq />
            </div>
        </div>
    );
}
