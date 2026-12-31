'use client';

/**
 * "Connect your AI" — beginner-friendly BYOK setup.
 * One card per provider: what it powers, where to get a key, paste, test, save.
 * Keys are sent once to POST /api/byok/keys (encrypted server-side) and are
 * never shown again — only the last 4 characters.
 */

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { KeyRound, Loader2, ShieldCheck, Sparkles, AlertCircle } from 'lucide-react';
import { ByokStatusBanner } from './ByokStatusBanner';
import { ProviderKeyCard, type ProviderCard } from './ProviderKeyCard';
import { refreshPlanFeatures } from '@/hooks/useFeature';
import { refreshProviderReadiness } from '@/hooks/useProviderReadiness';
import type { PlanTier } from '@/lib/plans/features';

interface KeysResponse {
  configured: boolean;
  byokEnabled: boolean;
  plan: PlanTier;
  providers: ProviderCard[];
}

export function ConnectAiClient() {
  const [data, setData] = useState<KeysResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/byok/keys');
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'Could not load your keys');
      setData(await res.json());
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load your keys');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onChanged = useCallback(async () => {
    await load();
    void refreshPlanFeatures();
    void refreshProviderReadiness();
  }, [load]);

  const providers = data
    ? [...data.providers].sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended))
    : [];
  const openRouter = data?.providers.find((p) => p.id === 'openrouter');
  const showStarter = !!data && !openRouter?.saved;

  return (
    <div className="h-screen overflow-y-auto bg-[#050505] text-white">
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute left-[-10%] top-[-20%] h-[60%] w-[60%] rounded-full bg-purple-900/10 blur-[150px]" />
        <div className="absolute bottom-[-20%] right-[-10%] h-[50%] w-[50%] rounded-full bg-pink-900/10 blur-[150px]" />
      </div>

      <div className="relative z-10 mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
        <Link href="/app" className="block w-fit text-sm text-neutral-500 transition-colors hover:text-neutral-300">
          ← Back to studio
        </Link>

        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-purple-500/20 via-pink-500/10 to-transparent p-7 sm:p-10">
          <div className="pointer-events-none absolute right-0 top-0 h-80 w-80 rounded-full bg-purple-500/30 blur-[120px]" />
          <div className="relative">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1">
              <KeyRound className="h-3.5 w-3.5 text-purple-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-purple-300">Your own keys</span>
            </div>
            <h1 className="mb-3 text-3xl font-bold leading-tight sm:text-5xl">
              Connect{' '}
              <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-amber-400 bg-clip-text text-transparent">
                your AI
              </span>
            </h1>
            <p className="max-w-2xl text-base text-neutral-300 sm:text-lg">
              Add a key from an AI service you already use and FlyPic will create with it directly. You pay that
              service for what you make — so you can generate as much as you like. FlyPic runs entirely on
              your own keys: there are no credits to buy.
            </p>
          </div>
        </section>

        {/* Status */}
        {data && (
          <div className="-mx-4">
            <ByokStatusBanner byokEnabled={data.byokEnabled} />
          </div>
        )}

        {loadError && (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-200">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span className="flex-1">{loadError}</span>
            <button onClick={() => void load()} className="text-xs font-semibold text-rose-100 underline">
              Try again
            </button>
          </div>
        )}

        {data && !data.configured && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-sm text-amber-100">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-400" />
            <span>
              Saving your own keys isn&apos;t switched on for this workspace yet. You can still look around — please
              contact support to enable it.
            </span>
          </div>
        )}

        {/* Recommended minimal setup */}
        {showStarter && (
          <section
            data-testid="byok-recommended"
            className="flex items-start gap-4 rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-5"
          >
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold">Not sure where to start? Add OpenRouter.</h2>
              <p className="mt-1 text-sm leading-relaxed text-neutral-300">
                One OpenRouter key unlocks most of FlyPic in a single step — images, prompt help and the design
                assistant. Want video too? Add Replicate next. Everything else is optional.
              </p>
            </div>
          </section>
        )}

        {/* Provider cards */}
        {!data && !loadError && (
          <div className="flex items-center gap-2 text-sm text-neutral-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading your connections…
          </div>
        )}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {providers.map((p) => (
            <ProviderKeyCard key={p.id} provider={p} disabled={!data?.configured} onChanged={onChanged} />
          ))}
        </section>

        {/* Reassurance */}
        {data && (
          <section className="grid grid-cols-1 gap-4 pb-8 sm:grid-cols-3">
            <Reassure
              icon={<ShieldCheck className="h-4 w-4 text-emerald-400" />}
              title="Stored safely"
              body="Your key is locked away the moment you save it. We only ever show the last four characters."
            />
            <Reassure
              icon={<KeyRound className="h-4 w-4 text-violet-400" />}
              title="You stay in control"
              body="Remove or replace a key any time. Models that need it simply ask for it again."
            />
            <Reassure
              icon={<Sparkles className="h-4 w-4 text-amber-400" />}
              title="Unlimited with your key"
              body="There are no credits or usage caps here. Your plan unlocks features; your keys do the creating."
            />
          </section>
        )}
      </div>
    </div>
  );
}

function Reassure({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
      </div>
      <p className="text-xs leading-relaxed text-neutral-400">{body}</p>
    </div>
  );
}
