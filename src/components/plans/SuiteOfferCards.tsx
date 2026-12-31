'use client';

import React from 'react';
import {
  ArrowRight,
  Bot,
  Building2,
  Check,
  Crown,
  ExternalLink,
  Film,
  Mic,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { SUITE_PRO_OFFER, type SuiteApp, type SuiteTier } from '@/lib/suite-offer';
import './pricing-kit.css';

const APP_ICONS: Record<SuiteApp, React.ElementType> = {
  infinibot: Bot,
  flypic: Film,
  robovoice: Mic,
};

const TIER_ICONS: Record<SuiteTier, React.ElementType> = {
  free: Star,
  pro: Crown,
  agency: Building2,
};

interface SuiteBundleStripProps {
  compact?: boolean;
}

/**
 * Explicit 3-app bundle breakdown: One License = InfiniBot + FlyPic + RoboVoice.
 */
export function SuiteBundleStrip({ compact = false }: SuiteBundleStripProps) {
  return (
    <div
      className={`rounded-2xl border border-violet-500/25 bg-gradient-to-br from-violet-500/[0.08] via-fuchsia-500/[0.04] to-transparent ${compact ? 'p-3.5' : 'p-5'}`}
      data-testid="suite-bundle-strip"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="fp-accent h-4 w-4 flex-shrink-0" aria-hidden />
          <p className="fp-text text-sm font-bold tracking-tight">{SUITE_PRO_OFFER.headline}</p>
        </div>
        <a
          href={SUITE_PRO_OFFER.pricingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="fp-accent inline-flex items-center gap-1 text-xs font-semibold hover:underline"
        >
          cloud.infinibotos.com/pricing
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      </div>

      <div className={`mt-3 grid grid-cols-1 sm:grid-cols-3 ${compact ? 'gap-2' : 'gap-3'}`}>
        {SUITE_PRO_OFFER.apps.map((app) => {
          const Icon = APP_ICONS[app.id];
          return (
            <div
              key={app.id}
              className={`fp-chip rounded-xl ${compact ? 'p-2.5' : 'p-3.5'}`}
            >
              <div className="flex items-center gap-2">
                <span className="fp-icon-tile flex h-7 w-7 items-center justify-center rounded-lg">
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                </span>
                <p className="fp-text text-xs font-bold">{app.name}</p>
              </div>
              <p className="fp-text-2 mt-1.5 text-[11.5px] leading-snug">{app.tagline}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface SuiteOfferCardsProps {
  currentTier?: string | null;
  compact?: boolean;
}

/**
 * Unified Open Core ($0) / Suite Pro ($49/mo) / Agency ($199/mo) cards.
 */
export function SuiteOfferCards({ currentTier, compact = false }: SuiteOfferCardsProps) {
  const normalizedCurrent =
    currentTier === 'agency'
      ? 'agency'
      : currentTier === 'pro' || currentTier === 'creator' || currentTier === 'studio'
        ? 'pro'
        : currentTier === 'free'
          ? 'free'
          : null;

  return (
    <div
      className={`grid grid-cols-1 md:grid-cols-3 items-stretch ${compact ? 'gap-4 md:gap-3 pt-3' : 'gap-5 md:gap-4 pt-4'}`}
      data-testid="suite-offer-cards"
    >
      {SUITE_PRO_OFFER.tierOrder.map((tierId) => {
        const tier = SUITE_PRO_OFFER.tiers[tierId];
        const Icon = TIER_ICONS[tierId];
        const isCurrent = normalizedCurrent === tierId;
        const popular = !!tier.popular;

        return (
          <div
            key={tier.id}
            data-testid={`suite-tier-card-${tier.id}`}
            data-popular={popular || undefined}
            className={`fp-card relative flex flex-col rounded-[22px] ${compact ? 'p-5' : 'p-6'} ${popular ? 'fp-card--popular order-first md:order-none md:-mt-2 md:mb-[-8px] z-10' : ''} ${isCurrent ? 'fp-card--current' : ''}`}
          >
            {popular && (
              <span className="fp-badge-popular absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em]">
                {tier.badge || 'Most popular'}
              </span>
            )}

            <div className="flex items-center gap-3">
              <span className="fp-icon-tile flex h-10 w-10 items-center justify-center rounded-xl">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="fp-text text-lg font-bold leading-tight">{tier.name}</h3>
                <p className="fp-muted text-[12px] leading-snug">{tier.tagline}</p>
              </div>
            </div>

            <div className="mt-5 flex items-baseline gap-1.5">
              <span className="fp-text text-[40px] font-extrabold leading-none tracking-tight tabular-nums">
                ${tier.priceMonthlyUsd}
              </span>
              <span className="fp-muted text-sm">{tier.intervalLabel}</span>
            </div>

            <div className="mt-5">
              {isCurrent ? (
                <div className={`fp-btn fp-btn--current w-full rounded-xl text-sm ${compact ? 'py-3' : 'py-3.5'}`}>
                  <ShieldCheck className="h-4 w-4" aria-hidden /> Current plan
                </div>
              ) : tier.ctaUrl ? (
                <a
                  href={tier.ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`suite-cta-${tier.id}`}
                  className={`fp-btn w-full rounded-xl text-sm ${compact ? 'py-3' : 'py-3.5'} ${popular ? 'fp-btn--primary' : 'fp-btn--secondary'}`}
                >
                  <span className="relative z-10 flex items-center gap-2">
                    {tier.ctaLabel}
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </span>
                </a>
              ) : (
                <div className={`fp-btn fp-btn--ghost w-full rounded-xl text-sm font-semibold ${compact ? 'py-3' : 'py-3.5'}`}>
                  {tier.ctaLabel}
                </div>
              )}
            </div>

            <div className="my-5 h-px" style={{ background: 'var(--fp-line)' }} />

            <ul className="flex-1 space-y-2">
              {tier.features.map((feature) => (
                <li key={feature} className="fp-text-2 flex items-start gap-2 text-[12.5px] leading-snug">
                  <Check
                    className={`mt-0.5 h-3.5 w-3.5 flex-shrink-0 ${popular ? 'fp-accent' : 'fp-ok'}`}
                    strokeWidth={3}
                    aria-hidden
                  />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
