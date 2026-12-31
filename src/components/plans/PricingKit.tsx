'use client';

/**
 * Pricing kit — the one set of pricing UI every surface uses:
 * landing pricing, Plan & Billing, PricingModal / UpgradeModal and the
 * feature / daily-limit upgrade panel.
 *
 * Plan data comes from src/lib/plans (features.ts → catalog.ts →
 * comparison.ts); nothing here hard-codes a price, limit or feature.
 */

import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleX,
  Crown,
  KeyRound,
  Loader2,
  Minus,
  ShieldCheck,
  Sparkles,
  Star,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { PLAN_LABELS, PLAN_PRICES, PLAN_TIERS, normalizeTier, type PlanTier } from '@/lib/plans/features';
import { POPULAR_TIER, planFeatureList } from '@/lib/plans/catalog';
import {
  BYOK_PAINS,
  PLAN_PITCH,
  PRICING_FAQ,
  buildComparison,
  perDayLabel,
  planAdds,
  type ComparisonCell,
} from '@/lib/plans/comparison';
import './pricing-kit.css';

export const PLAN_ICONS: Record<PlanTier, LucideIcon> = { free: Star, starter: Zap, pro: Crown };

// ─── Checkout ────────────────────────────────────────────────────

/** POST /api/payments/checkout → Whop redirect. Shared by every upgrade CTA. */
export function useCheckout() {
  const [subscribing, setSubscribing] = useState<PlanTier | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkout = async (tier: PlanTier) => {
    if (tier === 'free') return;
    setSubscribing(tier);
    setError(null);
    try {
      const response = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: tier }),
      });
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setError(data.error || 'Checkout failed. Please try again.');
    } catch {
      setError('Something went wrong. Please try again.');
    }
    setSubscribing(null);
  };

  return { subscribing, error, checkout, clearError: () => setError(null) };
}

// ─── BYOK value strip ────────────────────────────────────────────

/** Pain → relief for bring-your-own-key, true on every plan. */
export function ByokValueStrip({ compact = false }: { compact?: boolean }) {
  return (
    <ul className={`grid grid-cols-1 sm:grid-cols-3 ${compact ? 'gap-2' : 'gap-3'}`} data-testid="byok-value-strip">
      {BYOK_PAINS.map((p) => (
        <li key={p.pain} className={`fp-chip rounded-2xl ${compact ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
          <p className="fp-pain flex items-center gap-1.5 text-[11px] font-semibold">
            <CircleX className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
            {p.pain}
          </p>
          <p className={`fp-text mt-1 flex items-start gap-1.5 font-medium leading-snug ${compact ? 'text-[12px]' : 'text-[13px]'}`}>
            <Check className="fp-ok mt-0.5 h-3.5 w-3.5 flex-shrink-0" strokeWidth={3} aria-hidden />
            {p.relief}
          </p>
        </li>
      ))}
    </ul>
  );
}

// ─── Plan cards ──────────────────────────────────────────────────

interface PlanCardsProps {
  currentPlan?: string | null;
  /** In-app: start checkout for a paid tier. */
  onSelect?: (tier: PlanTier) => void;
  subscribing?: PlanTier | null;
  /** Marketing: every CTA links here (e.g. /sign-up) instead of checking out. */
  ctaHref?: string;
  onCtaClick?: (tier: PlanTier) => void;
  /** Tighter spacing for modals. */
  compact?: boolean;
}

export function PlanCards({ currentPlan, onSelect, subscribing = null, ctaHref, onCtaClick, compact = false }: PlanCardsProps) {
  const current = currentPlan ? normalizeTier(currentPlan) : null;
  return (
    <div className={`grid grid-cols-1 md:grid-cols-3 items-stretch ${compact ? 'gap-4 md:gap-3 pt-3' : 'gap-5 md:gap-4 pt-4'}`} data-testid="plan-cards">
      {PLAN_TIERS.map((tier) => (
        <PlanCard
          key={tier}
          tier={tier}
          isCurrent={current === tier}
          onSelect={onSelect}
          isLoading={subscribing === tier}
          disabled={subscribing !== null}
          ctaHref={ctaHref}
          onCtaClick={onCtaClick}
          compact={compact}
        />
      ))}
    </div>
  );
}

function PlanCard({ tier, isCurrent, onSelect, isLoading, disabled, ctaHref, onCtaClick, compact }: {
  tier: PlanTier;
  isCurrent: boolean;
  onSelect?: (tier: PlanTier) => void;
  isLoading: boolean;
  disabled: boolean;
  ctaHref?: string;
  onCtaClick?: (tier: PlanTier) => void;
  compact: boolean;
}) {
  const pitch = PLAN_PITCH[tier];
  const popular = tier === POPULAR_TIER;
  const Icon = PLAN_ICONS[tier];
  const price = PLAN_PRICES[tier];
  const perDay = perDayLabel(tier);
  const { base, added } = planAdds(tier);
  const included = tier === 'free' ? planFeatureList('free') : added;

  const ctaClass = `fp-btn w-full rounded-xl text-sm ${compact ? 'py-3' : 'py-3.5'}`;
  let cta: React.ReactNode;
  if (isCurrent) {
    cta = (
      <div className={`${ctaClass} fp-btn--current`}>
        <ShieldCheck className="h-4 w-4" /> Current plan
      </div>
    );
  } else if (ctaHref) {
    cta = (
      <a href={ctaHref} onClick={() => onCtaClick?.(tier)} className={`${ctaClass} ${popular ? 'fp-btn--primary' : 'fp-btn--secondary'}`} data-testid={`plan-cta-${tier}`}>
        <span className="relative z-10 flex items-center gap-2">{pitch.cta}<ArrowRight className="h-4 w-4" /></span>
      </a>
    );
  } else if (tier === 'free') {
    cta = <div className={`${ctaClass} fp-btn--ghost font-semibold`}>Included free</div>;
  } else {
    cta = (
      <button
        type="button"
        onClick={() => onSelect?.(tier)}
        disabled={disabled}
        className={`${ctaClass} ${popular ? 'fp-btn--primary' : 'fp-btn--secondary'} disabled:opacity-60`}
        data-testid={`plan-cta-${tier}`}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <span className="relative z-10 flex items-center gap-2">{pitch.cta}<ArrowRight className="h-4 w-4" /></span>
        )}
      </button>
    );
  }

  return (
    <div
      className={`fp-card flex flex-col rounded-[22px] ${compact ? 'p-5' : 'p-6'} ${popular ? 'fp-card--popular order-first md:order-none md:-mt-2 md:mb-[-8px] z-10' : ''} ${isCurrent ? 'fp-card--current' : ''}`}
      data-testid={`plan-card-${tier}`}
      data-popular={popular || undefined}
    >
      {popular && (
        <span className="fp-badge-popular absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em]">
          Most popular
        </span>
      )}

      <div className="flex items-center gap-3">
        <span className="fp-icon-tile flex h-10 w-10 items-center justify-center rounded-xl">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="fp-text text-lg font-bold leading-tight">{PLAN_LABELS[tier]}</h3>
          <p className="fp-muted text-[12px] leading-snug">{pitch.audience}</p>
        </div>
      </div>

      <div className="mt-5 flex items-baseline gap-1.5">
        <span className="fp-text text-[40px] font-extrabold leading-none tracking-tight tabular-nums">${price}</span>
        <span className="fp-muted text-sm">{price > 0 ? '/month' : 'forever'}</span>
      </div>
      <p className="fp-muted mt-1.5 text-[11.5px]">
        {perDay ? <>About <span className="fp-text-2 font-semibold">{perDay}/day</span> · cancel anytime</> : 'No card needed'}
      </p>

      <div className="mt-5">{cta}</div>

      <ul className="mt-5 space-y-2.5" aria-label={`Problems ${PLAN_LABELS[tier]} solves`}>
        {pitch.pains.map((p) => (
          <li key={p.pain} className="text-[12.5px] leading-snug">
            <span className="fp-pain-chip inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold">
              <CircleX className="fp-pain h-3 w-3" aria-hidden />
              <span className="fp-pain">{p.pain}</span>
            </span>
            <span className="fp-text mt-1 flex items-start gap-1.5 font-medium">
              <Check className="fp-ok mt-0.5 h-3.5 w-3.5 flex-shrink-0" strokeWidth={3} aria-hidden />
              {p.relief}
            </span>
          </li>
        ))}
      </ul>

      <div className="my-5 h-px" style={{ background: 'var(--fp-line)' }} />

      <p className="fp-muted mb-2.5 text-[10.5px] font-semibold uppercase tracking-[0.14em]">
        {base ? `Everything in ${PLAN_LABELS[base]}, plus` : 'Includes'}
      </p>
      <ul className="flex-1 space-y-2">
        {included.map((f) => (
          <li key={f} className="fp-text-2 flex items-start gap-2 text-[12.5px] leading-snug">
            <Check className={`mt-0.5 h-3.5 w-3.5 flex-shrink-0 ${popular ? 'fp-accent' : 'fp-ok'}`} strokeWidth={3} aria-hidden />
            {f}
          </li>
        ))}
        {tier !== 'free' && (
          <li className="fp-text-2 flex items-start gap-2 text-[12.5px] leading-snug">
            <KeyRound className={`mt-0.5 h-3.5 w-3.5 flex-shrink-0 ${popular ? 'fp-accent' : 'fp-ok'}`} aria-hidden />
            Unlimited generations on your own keys
          </li>
        )}
      </ul>
    </div>
  );
}

// ─── Comparison matrix ───────────────────────────────────────────

function Cell({ value, tier }: { value: ComparisonCell; tier: PlanTier }) {
  if (value === true) {
    return (
      <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${tier === POPULAR_TIER ? 'fp-check fp-check--pro' : 'fp-check'}`}>
        <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
        <span className="sr-only">Included</span>
      </span>
    );
  }
  if (value === false) {
    return (
      <span className="fp-dash inline-flex h-6 items-center">
        <Minus className="h-4 w-4" aria-hidden />
        <span className="sr-only">Not included</span>
      </span>
    );
  }
  return <span className="fp-text text-[13px] font-semibold tabular-nums">{value}</span>;
}

const GRID = 'grid grid-cols-3 md:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))]';

/** Free / Starter / Pro capability matrix. Collapses to label-over-values rows on phones. */
export function PlanComparison({ currentPlan, stickyTop }: { currentPlan?: string | null; /** Pin the plan header while scrolling (px from the scroll container's top). */ stickyTop?: number }) {
  const current = currentPlan ? normalizeTier(currentPlan) : null;
  const groups = buildComparison();
  return (
    <div role="table" aria-label="Compare plans" className="fp-card overflow-clip rounded-[22px]" style={{ transform: 'none' }} data-testid="plan-comparison">
      <div role="rowgroup" className={`fp-table-head z-10 border-b fp-line ${stickyTop !== undefined ? 'sticky' : ''}`} style={stickyTop !== undefined ? { top: stickyTop } : undefined}>
        <div role="row" className={`${GRID} items-end`}>
          <div role="columnheader" className="fp-muted hidden px-5 py-4 text-[11px] font-semibold uppercase tracking-[0.14em] md:block">
            Compare plans
          </div>
          {PLAN_TIERS.map((tier) => (
            <div role="columnheader" key={tier} className={`px-2 py-3.5 text-center md:py-4 ${tier === POPULAR_TIER ? 'fp-col-pro' : ''}`}>
              <div className="fp-text flex items-center justify-center gap-1 text-[13px] font-bold md:text-sm">
                {PLAN_LABELS[tier]}
                {tier === POPULAR_TIER && <Sparkles className="fp-accent h-3.5 w-3.5" aria-hidden />}
              </div>
              <div className="fp-muted text-[11px] tabular-nums">
                {PLAN_PRICES[tier] > 0 ? `$${PLAN_PRICES[tier]}/mo` : 'Free'}
                {current === tier && <span className="fp-ok"> · yours</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {groups.map((group) => (
        <div role="rowgroup" key={group.id}>
          <div role="row" className="border-b fp-line px-5 pb-2 pt-5">
            <span role="columnheader" className="fp-accent text-[10.5px] font-bold uppercase tracking-[0.16em]">{group.label}</span>
          </div>
          {group.rows.map((row) => (
            <div role="row" key={row.id} className={`fp-row ${GRID} items-center border-b fp-line last:border-b-0`} data-row={row.id}>
              <div role="rowheader" className="col-span-3 px-5 pt-3 md:col-span-1 md:py-3.5">
                <div className="fp-text text-[13px] font-medium leading-snug">{row.label}</div>
                {row.hint && (
                  <div className="fp-muted text-[11px] leading-snug">
                    {row.href ? <a href={row.href} target="_blank" rel="noopener" className="fp-accent underline underline-offset-2 hover:opacity-80">{row.hint}</a> : row.hint}
                  </div>
                )}
              </div>
              {PLAN_TIERS.map((tier) => (
                <div role="cell" key={tier} className={`flex h-full items-center justify-center px-2 py-2.5 md:py-3.5 ${tier === POPULAR_TIER ? 'fp-col-pro' : ''}`}>
                  <Cell value={row.values[tier]} tier={tier} />
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** <details> wrapper so modals can tuck the matrix away. */
export function CollapsibleComparison({ currentPlan, defaultOpen = false }: { currentPlan?: string | null; defaultOpen?: boolean }) {
  return (
    <details className="fp-details group" open={defaultOpen}>
      <summary className="fp-chip fp-text flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors hover:border-violet-400/40">
        Compare every feature
        <ChevronDown className="fp-chevron h-4 w-4" aria-hidden />
      </summary>
      <div className="mt-3">
        <PlanComparison currentPlan={currentPlan} stickyTop={0} />
      </div>
    </details>
  );
}

// ─── Trust + FAQ ─────────────────────────────────────────────────

/** Only claims that are true of the product: Whop checkout, instant unlock, cancel anytime. */
export function PricingTrustRow({ className = '' }: { className?: string }) {
  const items = [
    { icon: ShieldCheck, text: 'Secure checkout via Whop' },
    { icon: Zap, text: 'Features unlock instantly' },
    { icon: Check, text: 'Cancel anytime' },
    { icon: KeyRound, text: 'Your keys, your costs' },
  ];
  return (
    <ul className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-2 ${className}`} data-testid="pricing-trust">
      {items.map(({ icon: I, text }) => (
        <li key={text} className="fp-muted flex items-center gap-1.5 text-[11.5px]">
          <I className="fp-ok h-3.5 w-3.5" aria-hidden />
          {text}
        </li>
      ))}
    </ul>
  );
}

export function PricingFaq() {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="pricing-faq">
      {PRICING_FAQ.map((f) => (
        <div key={f.q} className="fp-chip rounded-2xl p-4">
          <p className="fp-text text-[13.5px] font-semibold">{f.q}</p>
          <p className="fp-text-2 mt-1.5 text-[12.5px] leading-relaxed">{f.a}</p>
        </div>
      ))}
    </div>
  );
}

