'use client';

/**
 * "5/7 free images left today" — the free tier's daily platform allowance.
 * Renders nothing unless the user is on the free allowance (free tier, a
 * platform key is configured, and no OpenRouter key of their own).
 */

import React from 'react';
import { ImageIcon } from 'lucide-react';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { openDailyLimitUpgrade } from './featureUpgradeBus';
import './pricing-kit.css';

export function useFreeImages() {
  const { freeImages, providers, loaded } = useProviderReadiness();
  const active = !!(loaded && freeImages?.eligible && freeImages.platformAvailable && !providers.openrouter?.configured);
  return { active, freeImages: active ? freeImages! : null };
}

export function freeImagesLabel(remaining: number, limit: number, short = false): string {
  return short ? `${remaining}/${limit} free` : `${remaining}/${limit} free images left today`;
}

export function FreeImagesCounter({ className = '' }: { className?: string }) {
  const { active, freeImages } = useFreeImages();
  if (!active || !freeImages) return null;
  const out = freeImages.remaining <= 0;
  return (
    <button
      type="button"
      data-testid="free-images-counter"
      onClick={() => openDailyLimitUpgrade({ used: freeImages.used, limit: freeImages.limit, resetsAt: freeImages.resetsAt })}
      title="Free images reset every day (UTC). Add your own API key for unlimited."
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
        out
          ? 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/15'
          : 'border-violet-500/25 bg-violet-500/10 text-violet-200 hover:bg-violet-500/15'
      } ${className}`}
    >
      <ImageIcon className="h-3 w-3" />
      {freeImagesLabel(Math.max(0, freeImages.remaining), freeImages.limit)}
    </button>
  );
}
