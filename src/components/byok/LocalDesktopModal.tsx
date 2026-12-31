'use client';

/**
 * "Runs on your machine" panel for `local` models (FlyPic Desktop). Opened
 * through the providerSetupBus with `{ local: true }` instead of the key
 * setup — a local model needs no provider key and costs nothing, it only
 * needs the desktop app online. Re-checks every few seconds while open.
 */

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Cpu, Crown, Download, Monitor, RefreshCw, X } from 'lucide-react';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { LOCAL_BADGE, localHint } from '@/lib/local-provider/catalog';
import { DESKTOP_DOWNLOAD_PATH, DESKTOP_VERSION } from '@/lib/desktop-release';

const RECHECK_MS = 5_000;

export function LocalDesktopModal({ isOpen, onClose, modelName }: { isOpen: boolean; onClose: () => void; modelName?: string }) {
  const readiness = useProviderReadiness();
  const online = !!readiness.local?.online;
  // FlyPic Desktop is Pro-only (enforced server-side on register/claim) — non-Pro sees the upgrade state.
  const locked = readiness.loaded && readiness.local?.entitled === false;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const t = setInterval(() => void readiness.refresh(), RECHECK_MS);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearInterval(t);
    };
  }, [isOpen, onClose, readiness.refresh]);

  const steps = [
    'Install FlyPic Desktop, open it and sign in with this account.',
    'Make sure ComfyUI is running — the desktop app sets it up for you.',
    `Come back here — ${modelName || 'the model'} turns on by itself once your machine is connected.`,
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={onClose}
          data-testid="local-desktop-modal"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-label="Open FlyPic Desktop"
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-neutral-950 text-white shadow-2xl sm:max-w-lg sm:rounded-3xl"
          >
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-sky-500/20 blur-[90px]" />
            <div className="relative flex items-start justify-between gap-4 px-6 pb-4 pt-6">
              <div className="min-w-0">
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
                  <Monitor className="h-3 w-3 text-sky-300" />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-200">{LOCAL_BADGE}</span>
                </div>
                <h2 className="text-xl font-bold leading-tight sm:text-2xl">
                  {locked ? 'FlyPic Desktop is a Pro feature' : online ? 'FlyPic Desktop is connected' : 'Open FlyPic Desktop'}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-neutral-400">
                  {locked
                    ? `Run local models — MiniMax H3 Motion Swap and more — on your own GPU. Upgrade to Pro to use ${modelName || 'local models'}.`
                    : localHint(modelName, online)}
                </p>
              </div>
              <button onClick={onClose} aria-label="Close" className="flex-shrink-0 rounded-full p-2 text-neutral-400 transition-colors hover:bg-white/10 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative space-y-4 overflow-y-auto px-6 pb-6">
              {locked ? (
                <a
                  href="/app?mode=billing"
                  data-testid="local-desktop-upgrade"
                  className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition-[filter] hover:brightness-110"
                  style={{ background: 'linear-gradient(90deg, #7c3aed, #9333ea)', color: '#ffffff' }}
                >
                  <span className="inline-flex items-center gap-2 whitespace-nowrap">
                    <Crown className="h-4 w-4" />
                    Upgrade to Pro
                  </span>
                  <span className="whitespace-nowrap text-[11px] font-medium" style={{ color: 'rgba(255,255,255,0.8)' }}>$29/mo</span>
                </a>
              ) : online ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-3 py-2.5 text-sm text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                  {readiness.local?.workersOnline === 1 ? 'Your machine is online.' : `${readiness.local?.workersOnline} machines online.`}
                  {modelName && !readiness.local?.models.length ? ` It isn't offering ${modelName} yet — finish its setup in the desktop app.` : ''}
                </div>
              ) : (
                <ol className="space-y-2.5">
                  {steps.map((step, i) => (
                    <li key={i} className="flex gap-3 text-sm leading-relaxed text-neutral-300">
                      <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-xs font-semibold text-sky-200">{i + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              )}
              {!online && !locked && (
                <a
                  href={DESKTOP_DOWNLOAD_PATH}
                  target="_blank"
                  rel="noopener"
                  data-testid="local-desktop-download"
                  className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition-[filter] hover:brightness-110"
                  style={{ background: 'linear-gradient(90deg, #7c3aed, #0ea5e9)', color: '#ffffff' }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Download className="h-4 w-4" />
                    <span><span className="hidden sm:inline">Don&apos;t have it yet? </span>Download FlyPic Desktop</span>
                  </span>
                  <span className="whitespace-nowrap text-[11px] font-medium" style={{ color: 'rgba(255,255,255,0.8)' }}>v{DESKTOP_VERSION}</span>
                </a>
              )}
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs leading-relaxed text-neutral-400">
                <Cpu className="h-4 w-4 flex-shrink-0 text-sky-300" />
                {locked ? 'Pro feature · runs on your own GPU with no provider key.' : 'Runs on your own GPU — no credits and no provider key.'}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => void readiness.refresh()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-neutral-200 transition-colors hover:bg-white/10"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${readiness.loading ? 'animate-spin' : ''}`} />
                  Check again
                </button>
                <button onClick={onClose} className="rounded-xl border border-white/10 bg-white px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-neutral-200">
                  {online ? 'Done' : 'Close'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
