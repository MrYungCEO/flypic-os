'use client';

import React from 'react';
import { KeyRound, Infinity as InfinityIcon, ArrowRight, X } from 'lucide-react';

interface ByokStatusBannerProps {
  loading?: boolean;
  byokEnabled: boolean;
  /** @deprecated credits are gone; ignored */
  credits?: number;
  isLight?: boolean;
  /** Go to the "Connect your AI" page. Omit to hide the button (e.g. on that page). */
  onConnect?: () => void;
  /** Slim one-line version for the creation surfaces */
  compact?: boolean;
  /** Show a dismiss button (compact only) */
  onDismiss?: () => void;
}

/**
 * BYOK status: "you're on your own keys — unlimited" when any key is saved,
 * otherwise a prompt to add one (nothing runs without the user's own key).
 */
export function ByokStatusBanner({ loading, byokEnabled, isLight, onConnect, compact, onDismiss }: ByokStatusBannerProps) {
  if (loading) return null;

  if (compact) {
    const tone = byokEnabled
      ? isLight ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-200'
      : isLight ? 'border-violet-200 bg-violet-50 text-violet-900' : 'border-violet-500/20 bg-violet-500/[0.06] text-violet-100';
    return (
      <div className="mx-4 mt-2" data-testid="byok-banner" data-byok={byokEnabled ? 'on' : 'off'} data-compact>
        <div className={`flex items-center gap-2.5 rounded-xl border px-3 py-1.5 text-xs ${tone}`}>
          {byokEnabled ? <InfinityIcon className="h-3.5 w-3.5 flex-shrink-0" /> : <KeyRound className="h-3.5 w-3.5 flex-shrink-0" />}
          <span className="min-w-0 flex-1 truncate">
            {byokEnabled
              ? 'Unlimited with your own keys — models marked “Ready” are good to go.'
              : 'Add your AI keys to start generating — unlimited with your own keys.'}
          </span>
          {onConnect && (
            <button onClick={onConnect} className="flex-shrink-0 rounded-md px-2 py-1 font-semibold underline-offset-2 hover:underline">
              {byokEnabled ? 'Manage keys' : 'Add my AI keys'}
            </button>
          )}
          {onDismiss && (
            <button onClick={onDismiss} aria-label="Hide" className="flex-shrink-0 rounded-md p-1 opacity-60 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (byokEnabled) {
    return (
      <div className="mx-4 mt-3 mb-1" data-testid="byok-banner" data-byok="on">
        <div
          className={`flex flex-col items-start gap-3 rounded-2xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
            isLight ? 'border-emerald-200 bg-emerald-50' : 'border-emerald-500/20 bg-emerald-500/[0.06]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${
                isLight ? 'bg-emerald-100' : 'border border-emerald-500/20 bg-emerald-500/10'
              }`}
            >
              <InfinityIcon className={`h-4 w-4 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} />
            </div>
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${isLight ? 'text-emerald-900' : 'text-emerald-200'}`}>
                You&apos;re on BYOK — unlimited generations with your own keys
              </p>
              <p className={`text-[11px] ${isLight ? 'text-emerald-700/80' : 'text-emerald-400/60'}`}>
                Models marked “Ready” run on a key you connected. Add more keys to unlock more models.
              </p>
            </div>
          </div>
          {onConnect && (
            <button
              onClick={onConnect}
              className={`flex-shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                isLight
                  ? 'text-emerald-700 hover:bg-emerald-100'
                  : 'text-emerald-300 hover:bg-emerald-500/10'
              }`}
            >
              Manage keys
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-4 mt-3 mb-1" data-testid="byok-banner" data-byok="off">
      <div
        className={`flex flex-col items-start gap-3 rounded-2xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
          isLight ? 'border-violet-200 bg-violet-50' : 'border-violet-500/20 bg-violet-500/[0.06]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${
              isLight ? 'bg-violet-100' : 'border border-violet-500/20 bg-violet-500/10'
            }`}
          >
            <KeyRound className={`h-4 w-4 ${isLight ? 'text-violet-600' : 'text-violet-400'}`} />
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${isLight ? 'text-violet-900' : 'text-violet-100'}`}>
              Add your AI keys to start generating
            </p>
            <p className={`text-[11px] ${isLight ? 'text-violet-700/80' : 'text-violet-300/60'}`}>
              FlyPic runs on your own AI keys — unlimited, with nothing extra to buy. Setup takes about a minute.
            </p>
          </div>
        </div>
        {onConnect && (
          <button
            onClick={onConnect}
            className="flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            Connect your AI
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
