'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Lock,
  Check,
  ArrowRight,
  KeyRound,
  ImageIcon,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import {
  featureLabel,
  type Feature,
  type PlanTier,
} from '@/lib/plans/features';
import { FREE_DAILY_IMAGE_LIMIT } from '@/lib/plans/daily-limit';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { onFeatureUpgrade, type UpgradeRequest } from './featureUpgradeBus';
import { SUITE_PRO_OFFER } from '@/lib/suite-offer';
import { SuiteLicenseActivator } from './SuiteLicenseActivator';
import './pricing-kit.css';

interface FeatureUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  feature: Feature;
  /** Kept for caller compatibility; all paid features unlock via Suite Pro / Agency. */
  upgradeTo?: PlanTier | null;
  message?: string;
  /**
   * 'daily_limit' = the free tier's 7 platform images for today are used up:
   * offer "add your own key (unlimited)" first, then Suite Pro.
   */
  variant?: 'feature' | 'daily_limit';
  /** daily_limit only */
  used?: number;
  limit?: number;
  resetsAt?: string;
}

function resetLabel(resetsAt?: string): string | null {
  if (!resetsAt) return null;
  const d = new Date(resetsAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * Shared upgrade panel for every plan gate:
 *   - Presents Suite Pro ($49/mo) and Agency ($199/mo)
 *   - Explicit 3-app bundle breakdown: One License = InfiniBot + FlyPic + RoboVoice
 *   - Direct CTA to https://cloud.infinibotos.com/pricing
 *   - Inline "Have a Suite License Key? Activate" input wired to /api/license
 */
export function FeatureUpgradeModal({
  isOpen,
  onClose,
  feature,
  message,
  variant = 'feature',
  used,
  limit = FREE_DAILY_IMAGE_LIMIT,
  resetsAt,
}: FeatureUpgradeModalProps) {
  const isDailyLimit = variant === 'daily_limit';

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleAddKey = () => {
    onClose();
    openProviderSetup({ provider: 'openrouter', modelName: 'unlimited image generation' });
  };

  const name = featureLabel(feature);
  const resetAt = resetLabel(resetsAt);
  const proOffer = SUITE_PRO_OFFER.tiers.pro;
  const agencyOffer = SUITE_PRO_OFFER.tiers.agency;

  const title = isDailyLimit
    ? `You've used your ${limit} free images today`
    : `${name} requires Suite Pro`;

  const subtitle = isDailyLimit
    ? `Add your own API key for unlimited free BYOK renders, or unlock Suite Pro.${resetAt ? ` Your free platform images reset at ${resetAt}.` : ''}`
    : message && !/needs the .+ plan/i.test(message)
      ? message
      : 'Local GPU models, single renders, storyboard, and BYOK are always free. Upgrade once to unlock Pro across InfiniBot + FlyPic + RoboVoice.';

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
            className="fp-sheet relative max-h-[94dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[26px] p-6 sm:rounded-[26px] sm:p-7"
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

            {isDailyLimit && (
              <div className="mt-4" aria-label={`${Math.min(used ?? limit, limit)} of ${limit} free images used today`}>
                <div className="flex gap-1">
                  {Array.from({ length: limit }).map((_, i) => (
                    <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: 'linear-gradient(90deg,#8b5cf6,#d946ef)' }} />
                  ))}
                </div>
                <p className="fp-muted mt-1.5 text-[11px]">0/{limit} free platform images left today</p>
                <button
                  onClick={handleAddKey}
                  data-testid="daily-limit-add-key"
                  className="fp-btn fp-btn--light mt-4 w-full rounded-xl px-4 py-3 text-sm"
                >
                  <KeyRound className="h-4 w-4" />
                  Add your own API key — unlimited free
                </button>
              </div>
            )}

            {/* 3-App Suite Bundle Callout */}
            <div className="fp-card fp-card--popular mt-5 rounded-2xl p-4" style={{ transform: 'none' }}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="fp-accent h-4 w-4" aria-hidden />
                  <p className="fp-text text-sm font-bold">{proOffer.name}</p>
                </div>
                <p className="fp-text text-base font-extrabold tabular-nums">
                  ${proOffer.priceMonthlyUsd}<span className="fp-muted text-xs font-normal">/mo</span>
                </p>
              </div>
              <p className="fp-accent mt-1 text-xs font-semibold">
                {SUITE_PRO_OFFER.headline}
              </p>
              <ul className="mt-3 space-y-1.5">
                {proOffer.features.map((item) => (
                  <li key={item} className="fp-text-2 flex items-start gap-2 text-[12.5px] leading-snug">
                    <Check className="fp-accent mt-0.5 h-3.5 w-3.5 flex-shrink-0" strokeWidth={3} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Direct Checkout CTAs */}
            <a
              href={proOffer.ctaUrl || SUITE_PRO_OFFER.pricingUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="feature-upgrade-cta"
              className="fp-btn fp-btn--primary mt-4 w-full rounded-xl px-4 py-3.5 text-sm"
            >
              <span className="relative z-10 flex items-center gap-2">
                {proOffer.ctaLabel}
                <ArrowRight className="h-4 w-4" />
              </span>
            </a>

            <a
              href={agencyOffer.ctaUrl || SUITE_PRO_OFFER.pricingUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="feature-upgrade-cta-agency"
              className="fp-btn fp-btn--secondary mt-2 w-full rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              <span className="flex items-center gap-2">
                {agencyOffer.ctaLabel} — Teams &amp; White-Label
                <ExternalLink className="h-3.5 w-3.5" />
              </span>
            </a>

            {/* Inline Offline Suite License Activator */}
            <SuiteLicenseActivator compact className="mt-4" onActivated={() => onClose()} />

            <a
              href={SUITE_PRO_OFFER.pricingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="fp-accent mt-3 block text-center text-xs font-semibold hover:underline"
            >
              Compare all plans at cloud.infinibotos.com/pricing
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
