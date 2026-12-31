'use client';

import React from 'react';
import { Ban, Infinity as InfinityIcon, KeyRound, Monitor } from 'lucide-react';
import { LOCAL_BADGE } from '@/lib/local-provider/catalog';
import { useProviderReadiness, type ReadinessModel } from '@/hooks/useProviderReadiness';
import { openProviderSetup } from './providerSetupBus';

interface ModelReadinessBadgeProps {
  model: ReadinessModel;
  className?: string;
  /** Icon only + tooltip, for tight rows */
  compact?: boolean;
  /** Short label ("Ready" / "Setup needed") for medium-width rows */
  short?: boolean;
}

/**
 * Per-model badge for pickers (pure BYOK — there are no credits):
 *   Ready — unlimited with your key   the user's own key runs it
 *   Setup needed                      needs a key — tap to add one
 *   Runs on your machine              `local` model, FlyPic Desktop online (free, no key)
 *   Open FlyPic Desktop               `local` model, desktop offline — tap for how to enable
 */
export function ModelReadinessBadge({ model, className = '', compact, short }: ModelReadinessBadgeProps) {
  const { loaded, statusFor } = useProviderReadiness();
  if (!loaded) return null;

  const r = statusFor(model);
  const base = `inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold leading-none whitespace-nowrap ${className}`;

  // Local model: runs on the user's own GPU through FlyPic Desktop — never a key prompt.
  if (r.local) {
    if (r.status === 'ready') {
      return (
        <span
          data-testid="model-readiness" data-status="local-ready"
          title={`${LOCAL_BADGE} — free, no provider key needed`}
          className={`${base} border-sky-400/30 bg-sky-400/10 text-sky-200`}
        >
          <Monitor className="h-2.5 w-2.5" />
          {!compact && (short ? 'On your machine' : LOCAL_BADGE)}
        </span>
      );
    }
    const openLocal = (e: React.SyntheticEvent) => {
      e.stopPropagation();
      openProviderSetup({ local: true, modelName: model.name ?? undefined });
    };
    return (
      <span
        role="button"
        tabIndex={0}
        onClick={openLocal}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openLocal(e)}
        data-testid="model-readiness" data-status="local-offline"
        title={`${LOCAL_BADGE}. Open FlyPic Desktop to enable it.`}
        className={`${base} cursor-pointer border-sky-400/30 bg-sky-400/5 text-sky-300/80 transition-colors hover:bg-sky-400/15`}
      >
        <Monitor className="h-2.5 w-2.5" />
        {!compact && (short ? 'Open desktop app' : 'Open FlyPic Desktop to enable')}
      </span>
    );
  }

  if (r.status === 'ready') {
    return (
      <span
        data-testid="model-readiness" data-status="ready"
        title={`Unlimited with your ${r.providerName} key`}
        className={`${base} border-emerald-500/30 bg-emerald-500/10 text-emerald-300`}
      >
        <InfinityIcon className="h-2.5 w-2.5" />
        {!compact && (short ? 'Ready' : 'Ready — unlimited with your key')}
      </span>
    );
  }

  // No bring-your-own-key option → can't be used at all.
  if (!r.provider) {
    return (
      <span
        data-testid="model-readiness" data-status="unavailable"
        title="This model can't run on your own key yet, so it isn't available"
        className={`${base} border-white/10 bg-white/5 text-neutral-400`}
      >
        <Ban className="h-2.5 w-2.5" />
        {!compact && 'Not available'}
      </span>
    );
  }

  const open = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    openProviderSetup({ provider: r.provider, modelName: model.name ?? undefined });
  };

  return (
    <span
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open(e)}
      data-testid="model-readiness" data-status="setup-needed"
      title={`Add your ${r.providerName} key to use this model`}
      className={`${base} cursor-pointer border-amber-500/40 bg-amber-500/10 text-amber-300 transition-colors hover:bg-amber-500/20`}
    >
      <KeyRound className="h-2.5 w-2.5" />
      {!compact && 'Setup needed'}
    </span>
  );
}

/** "Unlimited with your key" — shown where a price used to be. */
export function UnlimitedIndicator({ className = '', short }: { className?: string; short?: boolean }) {
  return (
    <span
      data-testid="byok-unlimited"
      title="Runs on your own key — unlimited"
      className={`inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 ${className}`}
    >
      <InfinityIcon className="h-3 w-3" />
      {short ? 'Unlimited' : 'Unlimited with your key'}
    </span>
  );
}
