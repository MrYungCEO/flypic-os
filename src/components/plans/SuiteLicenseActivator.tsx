'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { refreshPlanFeatures } from '@/hooks/useFeature';
import { refreshProviderReadiness } from '@/hooks/useProviderReadiness';
import type { SuiteTier } from '@/lib/suite-offer';

export interface SuiteLicenseStatus {
  active: boolean;
  valid: boolean;
  tier: SuiteTier;
  apps: string[];
  email: string | null;
  exp: number | null;
  source: string;
}

interface SuiteLicenseActivatorProps {
  compact?: boolean;
  onActivated?: (status: SuiteLicenseStatus) => void;
  className?: string;
}

function formatExpiry(exp: number | null): string | null {
  if (!exp || !Number.isFinite(exp)) return null;
  try {
    return new Date(exp * 1000).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return null;
  }
}

/**
 * Shared "Have a Suite License Key? Activate" panel wired to /api/license.
 * Used in PricingModal, BillingPage, and FeatureUpgradeModal.
 */
export function SuiteLicenseActivator({
  compact = false,
  onActivated,
  className = '',
}: SuiteLicenseActivatorProps) {
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<SuiteLicenseStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/license')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        setStatus({
          active: !!data.active,
          valid: !!data.valid,
          tier: data.tier ?? 'free',
          apps: Array.isArray(data.apps) ? data.apps : [],
          email: data.email ?? null,
          exp: typeof data.exp === 'number' ? data.exp : null,
          source: data.source ?? 'none',
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setError('Paste your Suite license key to activate.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch('/api/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not verify this Suite license key.');
        return;
      }

      const nextStatus: SuiteLicenseStatus = {
        active: !!data.active,
        valid: !!data.valid,
        tier: data.tier ?? 'pro',
        apps: Array.isArray(data.apps) ? data.apps : ['flypic'],
        email: data.email ?? null,
        exp: typeof data.exp === 'number' ? data.exp : null,
        source: data.source ?? 'file',
      };
      setStatus(nextStatus);
      setToken('');
      setSuccessMessage(
        `${nextStatus.tier === 'agency' ? 'Agency' : 'Suite Pro'} license activated locally.`,
      );

      await Promise.allSettled([refreshPlanFeatures(), refreshProviderReadiness()]);
      onActivated?.(nextStatus);
    } catch {
      setError('Network error while activating license. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const expiryText = formatExpiry(status?.exp ?? null);

  return (
    <div
      className={`fp-chip rounded-2xl border border-white/10 ${compact ? 'p-3.5' : 'p-5'} ${className}`}
      data-testid="suite-license-activator"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="fp-accent h-4 w-4 flex-shrink-0" aria-hidden />
          <p className="fp-text text-sm font-semibold">Have a Suite License Key? Activate</p>
        </div>
        {status?.active && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            {status.tier === 'agency' ? 'Agency Active' : 'Suite Pro Active'}
          </span>
        )}
      </div>

      {status?.active ? (
        <p className="fp-text-2 mt-1.5 text-xs leading-relaxed">
          Verified offline for{' '}
          <span className="fp-text font-medium">{status.email || 'this workstation'}</span>
          {status.apps.length > 0 ? ` (${status.apps.join(' + ')})` : ''}
          {expiryText ? ` · valid through ${expiryText}` : ''}.
        </p>
      ) : (
        <p className="fp-text-2 mt-1 text-xs leading-relaxed">
          Paste your Ed25519 Suite license key from InfiniBot Cloud to unlock Pro offline in{' '}
          <code className="rounded bg-white/5 px-1 py-0.5 text-[11px]">~/.infinibot/license.jwt</code>.
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9..."
          aria-label="Suite license key"
          data-testid="suite-license-input"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-violet-400/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={submitting}
          data-testid="suite-license-activate-btn"
          className="fp-btn fp-btn--secondary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 sm:w-auto"
        >
          {submitting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Verifying…
            </>
          ) : (
            'Activate'
          )}
        </button>
      </form>

      {successMessage && (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-300" role="status">
          <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
          {successMessage}
        </p>
      )}
      {error && (
        <p className="fp-pain mt-2 text-xs font-medium" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
