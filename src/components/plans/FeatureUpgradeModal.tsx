'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Lock, Check, Loader2, ArrowRight, KeyRound, ImageIcon, CircleX } from 'lucide-react';
import {
  PLAN_FEATURES,
  PLAN_LABELS,
  PLAN_PRICES,
  PLAN_TIERS,
  featureLabel,
  minimumPlanFor,
  type Feature,
  type PlanTier,
} from '@/lib/plans/features';
import { FREE_DAILY_IMAGE_LIMIT } from '@/lib/plans/daily-limit';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { onFeatureUpgrade, type UpgradeRequest } from './featureUpgradeBus';
import { PLAN_PITCH, perDayLabel } from '@/lib/plans/comparison';
import { PricingTrustRow } from './PricingKit';

interface FeatureUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  feature: Feature;
  /** Plan to upgrade to; defaults to the cheapest plan with the feature */
  upgradeTo?: PlanTier | null;
  message?: string;
  /**
   * 'daily_limit' = the free tier's 7 images for today are used up: offer
   * "add your own key (unlimited)" first, then the Starter upgrade.
   */
  variant?: 'feature' | 'daily_limit';
  /** daily_limit only */
  used?: number;
  limit?: number;
  resetsAt?: string;
}

/** Paid plans above `tier` (what else could unlock it). */
function higherPaidPlans(tier: PlanTier): PlanTier[] {
  return PLAN_TIERS.slice(PLAN_TIERS.indexOf(tier) + 1).filter((t) => t !== 'free');
}

function priceLabel(tier: PlanTier): string {
  return PLAN_PRICES[tier] > 0 ? ` — $${PLAN_PRICES[tier]}/mo` : '';
}

function resetLabel(resetsAt?: string): string | null {
  if (!resetsAt) return null;
  const d = new Date(resetsAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * Shared upgrade panel for every plan gate:
 *   - feature gate  → "X needs the <Plan> plan" + one-click Whop checkout
 *   - daily limit   → "You've used your 7 free images today" + add key / upgrade
 * The checkout CTA goes through POST /api/payments/checkout → Whop redirect.
 */
export function FeatureUpgradeModal({
  isOpen,
  onClose,
  feature,
  upgradeTo,
  message,
  variant = 'feature',
  used,
  limit = FREE_DAILY_IMAGE_LIMIT,
  resetsAt,
}: FeatureUpgradeModalProps) {
  const isDailyLimit = variant === 'daily_limit';
  const targetPlan: PlanTier | null = isDailyLimit ? 'starter' : upgradeTo ?? minimumPlanFor(feature);
  const [subscribing, setSubscribing] = useState<PlanTier | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleUpgrade = async (plan: PlanTier) => {
    setSubscribing(plan);
    setError(null);
    try {
      const response = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: plan }),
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

  const handleAddKey = () => {
    onClose();
    openProviderSetup({ provider: 'openrouter', modelName: 'unlimited image generation' });
  };

  const name = featureLabel(feature);
  const planName = targetPlan ? PLAN_LABELS[targetPlan] : null;
  const included = targetPlan
    ? PLAN_FEATURES[targetPlan].filter((f) => !f.startsWith('concurrency:')).map(featureLabel)
    : [];
  const concurrency = targetPlan
    ? PLAN_FEATURES[targetPlan].find((f) => f.startsWith('concurrency:'))
    : undefined;
  const alternatives = targetPlan ? higherPaidPlans(targetPlan) : [];
  const resetAt = resetLabel(resetsAt);

  const title = isDailyLimit
    ? `You've used your ${limit} free images today`
    : planName
      ? `${name} needs the ${planName} plan`
      : `${name} isn't available yet`;

  const subtitle = isDailyLimit
    ? `Add your own API key for unlimited images, or upgrade.${resetAt ? ` Your free images reset at ${resetAt}.` : ''}`
    : message && !/needs the .+ plan/i.test(message)
      ? message
      : planName
        ? `Upgrade to ${planName} to unlock it — along with everything below.`
        : 'This feature is not part of any plan right now.';

  const pitchPain = !isDailyLimit && targetPlan
    ? PLAN_PITCH[targetPlan].pains.find((p) => p.feature === feature)
    : undefined;
  const perDay = targetPlan ? perDayLabel(targetPlan) : null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fp-kit fixed inset-0 z-[10000] flex items-end justify-center sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="fp-backdrop absolute inset-0" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feature-upgrade-title"
            data-testid={isDailyLimit ? 'daily-limit-modal' : 'feature-upgrade-modal'}
            className="fp-sheet relative max-h-[94dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[26px] p-6 sm:rounded-[26px] sm:p-7"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          >
            <button
              onClick={onClose}
              aria-label="Close"
              className="fp-close absolute right-4 top-4 rounded-lg p-1.5"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="fp-icon-tile mb-4 flex h-12 w-12 items-center justify-center rounded-2xl">
              {isDailyLimit ? <ImageIcon className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>

            <h2 id="feature-upgrade-title" className="fp-text pr-6 text-[21px] font-bold leading-tight tracking-tight">
              {title}
            </h2>
            <p className="fp-text-2 mt-2 text-sm leading-relaxed">{subtitle}</p>

            {pitchPain && (
              <div className="mt-4 text-[13px] leading-snug">
                <span className="fp-pain-chip fp-pain inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                  <CircleX className="h-3 w-3" aria-hidden />
                  {pitchPain.pain}
                </span>
                <span className="fp-text mt-1 flex items-start gap-1.5 font-medium">
                  <Check className="fp-ok mt-0.5 h-3.5 w-3.5 flex-shrink-0" strokeWidth={3} aria-hidden />
                  {pitchPain.relief}
                </span>
              </div>
            )}

            {isDailyLimit && (
              <div className="mt-4" aria-label={`${Math.min(used ?? limit, limit)} of ${limit} free images used today`}>
                <div className="flex gap-1">
                  {Array.from({ length: limit }).map((_, i) => (
                    <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: 'linear-gradient(90deg,#8b5cf6,#d946ef)' }} />
                  ))}
                </div>
                <p className="fp-muted mt-1.5 text-[11px]">0/{limit} free images left today</p>
              </div>
            )}

            {isDailyLimit && (
              <>
                <button
                  onClick={handleAddKey}
                  data-testid="daily-limit-add-key"
                  className="fp-btn fp-btn--light mt-5 w-full rounded-xl px-4 py-3 text-sm"
                >
                  <KeyRound className="h-4 w-4" />
                  Add your own API key — unlimited
                </button>
                <p className="fp-muted mt-2 text-center text-[11px]">Free on every plan · your provider bills you directly, no markup</p>
              </>
            )}

            {targetPlan && planName && (
              <div className="fp-card fp-card--popular mt-5 rounded-2xl p-4" style={{ transform: 'none' }}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="fp-text text-sm font-bold">
                    {isDailyLimit ? `Or get ${planName}` : planName}
                  </p>
                  <p className="fp-text text-sm font-bold tabular-nums">
                    ${PLAN_PRICES[targetPlan]}<span className="fp-muted font-normal">/mo</span>
                  </p>
                </div>
                {perDay && <p className="fp-muted text-[11px]">About {perDay}/day · cancel anytime</p>}
                {included.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {included.map((item) => (
                      <li key={item} className="fp-text-2 flex items-center gap-2 text-[13px]">
                        <Check className="fp-accent h-3.5 w-3.5 flex-shrink-0" strokeWidth={3} />
                        <span className={!isDailyLimit && item === name ? 'fp-text font-semibold' : ''}>{item}</span>
                      </li>
                    ))}
                    {concurrency && (
                      <li className="fp-text-2 flex items-center gap-2 text-[13px]">
                        <Check className="fp-accent h-3.5 w-3.5 flex-shrink-0" strokeWidth={3} />
                        <span>{featureLabel(concurrency)}</span>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            )}

            {!isDailyLimit && (
              <div className="fp-chip fp-text-2 mt-4 flex items-start gap-2.5 rounded-xl p-3 text-xs leading-relaxed">
                <KeyRound className="fp-accent mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <span>
                  Plans unlock features, not limits. Generations stay unlimited on your own AI keys — FlyPic adds no markup.
                </span>
              </div>
            )}

            {error && <p role="alert" className="fp-pain mt-4 text-sm">{error}</p>}

            {planName && targetPlan && (
              <button
                onClick={() => handleUpgrade(targetPlan)}
                disabled={subscribing !== null}
                data-testid="feature-upgrade-cta"
                className="fp-btn fp-btn--primary mt-5 w-full rounded-xl px-4 py-3.5 text-sm disabled:opacity-60"
              >
                {subscribing === targetPlan ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span className="relative z-10 flex items-center gap-2">
                    Upgrade to {planName}
                    {priceLabel(targetPlan)}
                    <ArrowRight className="h-4 w-4" />
                  </span>
                )}
              </button>
            )}
            {alternatives.map((alt) => (
              <button
                key={alt}
                onClick={() => handleUpgrade(alt)}
                disabled={subscribing !== null}
                data-testid={`feature-upgrade-cta-${alt}`}
                className="fp-btn fp-btn--secondary mt-2 w-full rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                {subscribing === alt ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>Or get {PLAN_LABELS[alt]}{priceLabel(alt)}</>
                )}
              </button>
            ))}
            <PricingTrustRow className="mt-4" />
            <a
              href="/app?mode=billing"
              className="fp-accent mt-3 block text-center text-xs font-semibold hover:underline"
            >
              Compare all plans
            </a>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Mount once near the app root. Opens the panel whenever anything calls
 * `openFeatureUpgrade()` / `openDailyLimitUpgrade()` / `handleFeatureLocked()` /
 * `handleDailyLimit()` / `useFeature().requireFeature()`.
 */
export function FeatureUpgradeHost() {
  const [request, setRequest] = useState<UpgradeRequest | null>(null);

  useEffect(() => onFeatureUpgrade(setRequest), []);

  const daily = request?.kind === 'daily_limit' ? request : null;
  const feature = request && request.kind !== 'daily_limit' ? request : null;

  return (
    <FeatureUpgradeModal
      isOpen={!!request}
      onClose={() => setRequest(null)}
      variant={daily ? 'daily_limit' : 'feature'}
      feature={feature?.feature ?? 'workflows'}
      upgradeTo={feature?.upgradeTo}
      message={feature?.message}
      used={daily?.used}
      limit={daily?.limit}
      resetsAt={daily?.resetsAt}
    />
  );
}
