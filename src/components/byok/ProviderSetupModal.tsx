'use client';

/**
 * Provider setup, right where a model is picked.
 *
 *   <ProviderSetupModal provider="openrouter" />  one provider: 3 plain steps,
 *                                                 paste → test → save → done
 *   <ProviderSetupModal provider={null} />        "manage all providers"
 *
 * <ProviderSetupHost /> listens on the providerSetupBus so any picker can
 * open it with `openProviderSetup(...)`, and shows the first-run nudge.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, CheckCircle2, Infinity as InfinityIcon, KeyRound, Lock, Sparkles, X } from 'lucide-react';
import { PROVIDER_CATALOG, PROVIDER_IDS, type ProviderId } from '@/lib/byok/providers';
import { PLAN_LABELS } from '@/lib/plans/features';
import { refreshPlanFeatures } from '@/hooks/useFeature';
import { useProviderReadiness, type ProviderStatus } from '@/hooks/useProviderReadiness';
import { ProviderKeyCard, type ProviderCard } from './ProviderKeyCard';
import { onProviderSetup, openProviderSetup, type ProviderSetupRequest } from './providerSetupBus';
import { LocalDesktopModal } from './LocalDesktopModal';

const SETTINGS_PATH = '/app/settings/keys';

interface ProviderSetupModalProps extends ProviderSetupRequest {
  isOpen: boolean;
  onClose: () => void;
}

function toCard(id: ProviderId, status: ProviderStatus | undefined): ProviderCard {
  const { validate: _validate, envVar: _envVar, ...meta } = PROVIDER_CATALOG[id];
  return {
    ...meta,
    saved: status?.last4 ? { last4: status.last4 } : null,
    requiresPlan: status?.requiresPlan ?? null,
  };
}

export function ProviderSetupModal({ isOpen, onClose, provider, modelName, unavailable }: ProviderSetupModalProps) {
  const readiness = useProviderReadiness();
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (isOpen) setJustSaved(false);
  }, [isOpen, provider]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const onChanged = useCallback(async () => {
    await readiness.refresh();
    void refreshPlanFeatures();
  }, [readiness.refresh]);

  const manageIds = useMemo(
    () => [...PROVIDER_IDS].sort((a, b) => Number(!!PROVIDER_CATALOG[b].recommended) - Number(!!PROVIDER_CATALOG[a].recommended)),
    []
  );

  const entry = provider ? PROVIDER_CATALOG[provider] : null;
  const status = provider ? readiness.providers[provider] : undefined;
  const disabled = !readiness.cryptoConfigured;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={onClose}
          data-testid="provider-setup-modal"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-label={entry ? `Connect ${entry.name}` : 'Connect your AI'}
            onClick={(e) => e.stopPropagation()}
            className={`relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0b0b0f] text-white shadow-2xl sm:rounded-3xl ${
              entry ? 'sm:max-w-lg' : 'sm:max-w-3xl'
            }`}
          >
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-violet-600/20 blur-[90px]" />

            {/* Header */}
            <div className="relative flex items-start justify-between gap-4 px-6 pb-4 pt-6">
              <div className="min-w-0">
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                  <KeyRound className="h-3 w-3 text-violet-300" />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-200">
                    {entry ? 'One-time setup' : 'Your AI connections'}
                  </span>
                </div>
                <h2 className="text-xl font-bold leading-tight sm:text-2xl">
                  {entry ? `Connect ${entry.name}` : 'Connect your AI'}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-400">
                  {entry
                    ? modelName
                      ? `${modelName} runs through ${entry.name}. Add your ${entry.name} key once and you can create with it as much as you like.`
                      : `Add your ${entry.name} key once and you can create with it as much as you like.`
                    : unavailable
                      ? `${modelName || 'That model'} can't run on your own key yet, so it isn't available. Pick another model — or connect one of the AI services below.`
                      : 'FlyPic runs on your own AI keys — add one and create as much as you like. Each key takes about a minute to set up.'}
                </p>
              </div>
              <button
                onClick={onClose}
                aria-label="Close"
                className="flex-shrink-0 rounded-full p-2 text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative flex-1 overflow-y-auto px-6 pb-6">
              {disabled && (
                <p className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2.5 text-xs leading-relaxed text-amber-100">
                  Saving your own keys isn&apos;t switched on for this workspace yet. Please contact support to enable it.
                </p>
              )}

              {entry && provider ? (
                justSaved ? (
                  <div className="py-4 text-center" data-testid="provider-setup-success">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
                      <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                    </div>
                    <h3 className="text-lg font-semibold">You&apos;re connected</h3>
                    <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-neutral-400">
                      Everything that runs on {entry.name} is now unlimited with your key.
                    </p>
                    {status?.requiresPlan && <PlanNote name={entry.name} plan={PLAN_LABELS[status.requiresPlan]} />}
                    <button
                      onClick={onClose}
                      className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90"
                    >
                      Start creating
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <ol className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {[
                        ['1', `Tap “Get your key” to open ${entry.name}`],
                        ['2', 'Copy the key it gives you'],
                        ['3', 'Paste it below and save'],
                      ].map(([n, text]) => (
                        <li key={n} className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                          <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-[11px] font-bold text-violet-200">
                            {n}
                          </span>
                          <span className="text-xs leading-snug text-neutral-300">{text}</span>
                        </li>
                      ))}
                    </ol>

                    <ProviderKeyCard
                      provider={toCard(provider, status)}
                      disabled={disabled}
                      onChanged={onChanged}
                      onSaved={() => setJustSaved(true)}
                    />
                    {status?.requiresPlan && <PlanNote name={entry.name} plan={PLAN_LABELS[status.requiresPlan]} />}

                    <p className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-neutral-300" data-testid="provider-setup-required-note">
                      {modelName ? `${modelName} can't` : "This can't"} run until your {entry.name} key is added — FlyPic
                      uses your own keys for everything, so there&apos;s nothing else to buy.
                    </p>

                    <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">
                      Your key is locked away the moment you save it — we only ever show the last four characters, and
                      you can remove it any time.
                    </p>

                  </>
                )
              ) : (
                <>
                  <div className="mb-4 flex items-start gap-3 rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-4">
                    <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0 text-violet-300" />
                    <p className="text-sm leading-relaxed text-neutral-300">
                      <span className="font-semibold text-white">Not sure where to start?</span> Add OpenRouter — one key
                      covers most image models. Want video too? Add Replicate next. Everything else is optional.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {manageIds.map((id) => (
                      <ProviderKeyCard
                        key={id}
                        provider={toCard(id, readiness.providers[id])}
                        disabled={disabled}
                        onChanged={onChanged}
                      />
                    ))}
                  </div>
                  <div className="mt-5 flex items-center justify-between gap-3">
                    <Link
                      href={SETTINGS_PATH}
                      onClick={onClose}
                      className="text-xs font-medium text-violet-300 transition-colors hover:text-violet-200"
                    >
                      Open the full Connect your AI page →
                    </Link>
                    <button
                      onClick={onClose}
                      className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-neutral-200 transition-colors hover:bg-white/5"
                    >
                      Done
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Pinned footer (outside the scroll area) so Cancel stays reachable on short phone screens */}
            {entry && provider && !justSaved && (
              <div className="relative flex flex-shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] px-6 py-3">
                <button
                  onClick={() => openProviderSetup({})}
                  className="text-xs font-medium text-neutral-400 transition-colors hover:text-white"
                >
                  See all AI services
                </button>
                <button
                  onClick={onClose}
                  data-testid="provider-setup-cancel"
                  className="rounded-xl px-4 py-2 text-xs font-medium text-neutral-400 transition-colors hover:text-white"
                >
                  Cancel
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function PlanNote({ name, plan }: { name: string; plan: string }) {
  return (
    <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2.5 text-left text-xs leading-relaxed text-amber-100">
      <Lock className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-400" />
      <span>
        Heads up: {name} models are part of the {plan} plan. You can save your key now and it will be ready when you
        upgrade.
      </span>
    </p>
  );
}

const NUDGE_KEY = 'flypic_byok_nudge_seen';

/**
 * First-run nudge: shown to a signed-in user with no keys connected, until
 * they dismiss it. A top-corner card (clear of the prompt bar), not a blocking dialog — the hard gate is at
 * model selection / generation.
 */
function ByokFirstRunNudge() {
  const { loaded, configuredCount } = useProviderReadiness();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!loaded || configuredCount > 0) return;
    try {
      if (window.localStorage.getItem(NUDGE_KEY)) return;
    } catch {
      return;
    }
    const t = setTimeout(() => setShow(true), 1200);
    return () => clearTimeout(t);
  }, [loaded, configuredCount]);

  const dismiss = () => {
    setShow(false);
    try {
      window.localStorage.setItem(NUDGE_KEY, '1');
    } catch {
      /* private mode — it will simply show again next visit */
    }
  };

  return (
    <AnimatePresence>
      {show && configuredCount === 0 && (
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          role="dialog"
          aria-label="Add your AI keys"
          data-testid="byok-first-run-nudge"
          className="fixed left-4 right-4 top-36 z-[110] rounded-2xl border border-violet-500/30 bg-[#0e0b16]/95 p-4 text-white shadow-2xl backdrop-blur-xl sm:left-auto sm:right-6 sm:w-[360px]"
        >
          <button
            onClick={dismiss}
            aria-label="Dismiss"
            className="absolute right-2.5 top-2.5 rounded-full p-1.5 text-neutral-500 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-start gap-3 pr-6">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600">
              <InfinityIcon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Add your AI keys to start generating</p>
              <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                FlyPic runs on your own AI keys — unlimited, with nothing extra to buy. It takes about a minute, and
                we&apos;ll walk you through it.
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => {
                dismiss();
                openProviderSetup({});
              }}
              className="flex-1 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
            >
              Add my AI keys
            </button>
            <button
              onClick={dismiss}
              className="flex-1 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-neutral-200 transition-colors hover:bg-white/5"
            >
              Later
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Mount once per app surface: the bus-driven setup modal + first-run nudge. */
export function ProviderSetupHost({ nudge = true }: { nudge?: boolean }) {
  const [request, setRequest] = useState<ProviderSetupRequest | null>(null);

  useEffect(() => onProviderSetup(setRequest), []);

  return (
    <>
      <LocalDesktopModal
        isOpen={request !== null && !!request.local}
        onClose={() => setRequest(null)}
        modelName={request?.modelName}
      />
      <ProviderSetupModal
        isOpen={request !== null && !request.local}
        onClose={() => setRequest(null)}
        provider={request?.provider ?? null}
        modelName={request?.modelName}
        unavailable={request?.unavailable}
      />
      {nudge && <ByokFirstRunNudge />}
    </>
  );
}
