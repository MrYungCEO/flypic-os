'use client';

/**
 * One provider's key: what it powers, where to get a key, paste, test, save.
 * Shared by the "Connect your AI" page and the provider-setup modal.
 */

import React, { useState } from 'react';
import { ArrowUpRight, CheckCircle2, Eye, EyeOff, Loader2, Lock, Trash2, XCircle } from 'lucide-react';
import { PLAN_LABELS, type PlanTier } from '@/lib/plans/features';

export interface SavedKey {
  last4: string;
}

export interface ProviderCard {
  id: string;
  name: string;
  powers: string;
  getKeyUrl: string;
  prefix?: string;
  formatHint: string;
  aliasOf?: string;
  recommended?: boolean;
  premium?: boolean;
  saved: SavedKey | null;
  requiresPlan: PlanTier | null;
}

interface TestResult {
  ok: boolean;
  live: boolean;
  message: string;
}

export function ProviderKeyCard({
  provider,
  disabled,
  onChanged,
  onSaved,
}: {
  provider: ProviderCard;
  disabled: boolean;
  onChanged: () => Promise<void>;
  /** Called once a key has been tested and saved */
  onSaved?: () => void;
}) {
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<'test' | 'save' | 'remove' | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);
  const [replacing, setReplacing] = useState(false);

  const saved = provider.saved;
  const showForm = !saved || replacing;

  const test = async () => {
    setBusy('test');
    setResult(null);
    try {
      const res = await fetch('/api/byok/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: provider.id, ...(showForm ? { key } : {}) }),
      });
      const json = await res.json();
      setResult(
        res.ok
          ? { ok: !!json.ok, live: !!json.live, message: json.message }
          : { ok: false, live: false, message: json.error || 'Could not test the key.' }
      );
    } catch {
      setResult({ ok: false, live: false, message: 'Could not test the key. Check your connection and try again.' });
    }
    setBusy(null);
  };

  const save = async () => {
    setBusy('save');
    setResult(null);
    try {
      const res = await fetch('/api/byok/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: provider.id, key }),
      });
      const json = await res.json();
      if (!res.ok) {
        setResult({ ok: false, live: false, message: json.error || 'Could not save your key.' });
      } else {
        setKey('');
        setShow(false);
        setReplacing(false);
        setResult({
          ok: true,
          live: !!json.validation?.live,
          message: json.validation?.ok ? `Saved. ${json.validation.message}` : 'Saved. We could not test it just now — try the Test button in a moment.',
        });
        await onChanged();
        onSaved?.();
      }
    } catch {
      setResult({ ok: false, live: false, message: 'Could not save your key. Check your connection and try again.' });
    }
    setBusy(null);
  };

  const remove = async () => {
    setBusy('remove');
    setResult(null);
    try {
      const res = await fetch('/api/byok/keys', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: provider.id }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setResult({ ok: false, live: false, message: json?.error || 'Could not remove your key.' });
      } else {
        await onChanged();
      }
    } catch {
      setResult({ ok: false, live: false, message: 'Could not remove your key. Check your connection and try again.' });
    }
    setBusy(null);
  };

  return (
    <article
      data-testid={`byok-card-${provider.id}`}
      className={`flex flex-col rounded-2xl border p-5 transition-colors ${
        saved ? 'border-emerald-500/25 bg-emerald-500/[0.03]' : 'border-white/[0.08] bg-white/[0.02]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{provider.name}</h3>
            {provider.recommended && (
              <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                Start here
              </span>
            )}
            {provider.requiresPlan && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300"
                title={`Models from ${provider.name} need the ${PLAN_LABELS[provider.requiresPlan]} plan`}
              >
                <Lock className="h-2.5 w-2.5" />
                {PLAN_LABELS[provider.requiresPlan]} plan
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-neutral-400">{provider.powers}</p>
        </div>
        {saved && <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-400" aria-label="Connected" />}
      </div>

      <a
        href={provider.getKeyUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex w-fit items-center gap-1 text-sm font-medium text-violet-300 transition-colors hover:text-violet-200"
      >
        Get your key
        <ArrowUpRight className="h-3.5 w-3.5" />
      </a>

      <div className="mt-4 flex-1">
        {saved && !replacing ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-emerald-400/80">Connected</p>
              <p className="font-mono text-sm text-neutral-200" data-testid={`byok-last4-${provider.id}`}>
                •••• {saved.last4}
              </p>
            </div>
            <div className="flex flex-shrink-0 items-center gap-1.5">
              <button
                onClick={test}
                disabled={busy !== null}
                className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/5 disabled:opacity-50"
              >
                {busy === 'test' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Test'}
              </button>
              <button
                onClick={() => {
                  setReplacing(true);
                  setResult(null);
                }}
                disabled={busy !== null || disabled}
                className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/5 disabled:opacity-50"
              >
                Replace
              </button>
              <button
                onClick={remove}
                disabled={busy !== null}
                aria-label={`Remove ${provider.name} key`}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/20 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/10 disabled:opacity-50"
              >
                {busy === 'remove' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Remove
              </button>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor={`byok-input-${provider.id}`} className="sr-only">
              {provider.name} key
            </label>
            <div className="relative">
              <input
                id={`byok-input-${provider.id}`}
                type={show ? 'text' : 'password'}
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setResult(null);
                }}
                placeholder="Paste your key here"
                autoComplete="off"
                spellCheck={false}
                disabled={disabled}
                className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-3 pr-10 font-mono text-sm text-white placeholder:font-sans placeholder:text-neutral-600 focus:border-violet-500/50 focus:outline-none disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? 'Hide key' : 'Show key'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-neutral-500 hover:text-neutral-300"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-neutral-500">{provider.formatHint}</p>
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={test}
                disabled={!key.trim() || busy !== null || disabled}
                className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-neutral-200 transition-colors hover:bg-white/5 disabled:opacity-40"
              >
                {busy === 'test' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Test'}
              </button>
              <button
                onClick={save}
                disabled={!key.trim() || busy !== null || disabled}
                className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save key'}
              </button>
              {replacing && (
                <button
                  onClick={() => {
                    setReplacing(false);
                    setKey('');
                    setResult(null);
                  }}
                  className="px-2 py-2 text-xs text-neutral-500 hover:text-neutral-300"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {result && (
        <p
          role="status"
          data-testid={`byok-result-${provider.id}`}
          className={`mt-3 flex items-start gap-2 text-xs leading-relaxed ${result.ok ? 'text-emerald-300' : 'text-rose-300'}`}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          ) : (
            <XCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          )}
          <span>{result.message}</span>
        </p>
      )}
    </article>
  );
}
