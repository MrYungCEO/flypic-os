'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    DEFAULT_PREFERENCES,
    detectGPC,
    hasConsentDecision,
    readCookiePreferences,
    setCookiePreferences,
    type CookiePreferences,
} from '@/lib/cookies';

export function CookieConsent() {
    const [visible, setVisible] = useState(false);
    const [showCustomize, setShowCustomize] = useState(false);
    const [prefs, setPrefs] = useState<CookiePreferences>(DEFAULT_PREFERENCES);

    useEffect(() => {
        // The embedded studio (flypic.ai/embed inside a connected app) sets no
        // cookies and has no room for a banner; the OAuth consent screen must
        // keep its Allow/Cancel buttons unobstructed.
        if (/^\/(embed|oauth)(\/|$)/.test(window.location.pathname)) return;
        if (hasConsentDecision()) return;
        // Respect Global Privacy Control: auto-deny non-essential and record it.
        if (detectGPC()) {
            setCookiePreferences({ preferences: false, analytics: false, marketing: false });
            return;
        }
        setPrefs(readCookiePreferences());
        setVisible(true);
    }, []);

    const acceptAll = () => {
        setCookiePreferences({ preferences: true, analytics: true, marketing: true });
        setVisible(false);
    };

    const rejectAll = () => {
        setCookiePreferences({ preferences: false, analytics: false, marketing: false });
        setVisible(false);
    };

    const saveCustom = () => {
        setCookiePreferences(prefs);
        setVisible(false);
    };

    if (!visible) return null;

    return (
        <div
            role="dialog"
            aria-label="Cookie preferences"
            aria-modal="false"
            className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-[9999] max-w-md"
        >
            <div
                className="rounded-2xl border border-white/[0.08] bg-[#0d0a14]/95 backdrop-blur-xl shadow-[0_20px_60px_-10px_rgba(0,0,0,0.6)] p-5"
                style={{ boxShadow: '0 20px 60px -10px rgba(0,0,0,0.6), 0 0 40px -10px rgba(139,92,246,0.15)' }}
            >
                <div className="flex items-start gap-3 mb-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500/20 to-purple-600/20 border border-violet-500/20 flex items-center justify-center flex-shrink-0">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-violet-400">
                            <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" />
                            <circle cx="8.5" cy="8.5" r=".5" fill="currentColor" />
                            <circle cx="15.5" cy="11.5" r=".5" fill="currentColor" />
                            <circle cx="10.5" cy="15.5" r=".5" fill="currentColor" />
                        </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold text-white mb-1">We use cookies</h3>
                        <p className="text-xs text-neutral-400 leading-relaxed">
                            We use strictly necessary cookies to run FlyPic, plus optional cookies for analytics and
                            marketing. You can change this any time. See our{' '}
                            <Link href="/legal/cookies" className="text-violet-400 hover:text-violet-300 underline">
                                Cookie Policy
                            </Link>
                            .
                        </p>
                    </div>
                </div>

                {showCustomize && (
                    <div className="mb-4 space-y-2 border-t border-white/[0.06] pt-3">
                        <Row label="Strictly necessary" description="Required for sign-in, billing, and security." checked disabled />
                        <Row
                            label="Preferences"
                            description="Remember your theme, locale, and tips you&apos;ve dismissed."
                            checked={prefs.preferences}
                            onChange={(v) => setPrefs((p) => ({ ...p, preferences: v }))}
                        />
                        <Row
                            label="Analytics"
                            description="Aggregate, de-identified usage data so we can improve features."
                            checked={prefs.analytics}
                            onChange={(v) => setPrefs((p) => ({ ...p, analytics: v }))}
                        />
                        <Row
                            label="Marketing"
                            description="Measure the performance of ad campaigns you arrived from."
                            checked={prefs.marketing}
                            onChange={(v) => setPrefs((p) => ({ ...p, marketing: v }))}
                        />
                    </div>
                )}

                <div className="flex flex-wrap gap-2">
                    {showCustomize ? (
                        <>
                            <button
                                onClick={saveCustom}
                                className="flex-1 px-3 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-semibold hover:from-violet-500 hover:to-purple-500 transition-colors"
                            >
                                Save preferences
                            </button>
                            <button
                                onClick={() => setShowCustomize(false)}
                                className="px-3 py-2 rounded-lg border border-white/[0.08] text-neutral-400 text-xs hover:text-white hover:border-white/[0.15] transition-colors"
                            >
                                Back
                            </button>
                        </>
                    ) : (
                        <>
                            <button
                                onClick={acceptAll}
                                className="flex-1 px-3 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-semibold hover:from-violet-500 hover:to-purple-500 transition-colors"
                            >
                                Accept all
                            </button>
                            <button
                                onClick={rejectAll}
                                className="flex-1 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-neutral-200 text-xs font-medium hover:bg-white/[0.08] transition-colors"
                            >
                                Reject non-essential
                            </button>
                            <button
                                onClick={() => setShowCustomize(true)}
                                className="px-3 py-2 rounded-lg text-neutral-400 text-xs hover:text-white transition-colors"
                            >
                                Customize
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

function Row({
    label,
    description,
    checked,
    onChange,
    disabled,
}: {
    label: string;
    description: string;
    checked: boolean;
    onChange?: (v: boolean) => void;
    disabled?: boolean;
}) {
    return (
        <label className={`flex items-start gap-3 ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
            <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange?.(e.target.checked)}
                className="mt-0.5 accent-violet-600"
            />
            <div className="flex-1 min-w-0">
                <div className="text-xs font-medium text-white">{label}</div>
                <div className="text-[11px] text-neutral-500 leading-snug">{description}</div>
            </div>
        </label>
    );
}
