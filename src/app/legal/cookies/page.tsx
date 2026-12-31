'use client';

import { useState } from 'react';
import { setCookiePreferences, readCookiePreferences, type CookiePreferences } from '@/lib/cookies';

export default function CookiePolicyPage() {
    const [prefs, setPrefs] = useState<CookiePreferences>(() => readCookiePreferences());
    const [saved, setSaved] = useState(false);

    const update = (key: keyof CookiePreferences, value: boolean) => {
        setPrefs((p) => ({ ...p, [key]: value }));
        setSaved(false);
    };

    const save = () => {
        setCookiePreferences(prefs);
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
    };

    return (
        <>
            <h1>Cookie Policy</h1>
            <span className="effective">Last updated: April 20, 2026 &middot; Effective: April 20, 2026</span>

            <p>
                This Cookie Policy explains how FlyPic uses cookies and similar technologies (localStorage,
                sessionStorage, pixels, SDKs) on flypic.ai. It supplements our{' '}
                <a href="/legal/privacy">Privacy Policy</a>.
            </p>

            <h2>1. What are cookies?</h2>
            <p>
                Cookies are small text files stored on your device by your browser. They let a site remember your
                preferences, keep you signed in, and understand how its features are used. &ldquo;First-party&rdquo;
                cookies are set by flypic.ai; &ldquo;third-party&rdquo; cookies are set by other services we embed.
            </p>

            <h2>2. Categories we use</h2>
            <table>
                <thead>
                    <tr>
                        <th>Category</th>
                        <th>Purpose</th>
                        <th>Examples</th>
                        <th>Typical duration</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td><strong>Strictly necessary</strong></td>
                        <td>Authentication, session management, security, load balancing, fraud prevention. These are required and cannot be disabled.</td>
                        <td>__clerk_*, __session, csrf_token, flypic_consent</td>
                        <td>Session &ndash; 1 year</td>
                    </tr>
                    <tr>
                        <td><strong>Preferences</strong></td>
                        <td>Remember theme, locale, dismissed tips, last-used generation model.</td>
                        <td>flypic_theme, flypic_locale, flypic_walkthrough</td>
                        <td>1 year</td>
                    </tr>
                    <tr>
                        <td><strong>Analytics</strong></td>
                        <td>Aggregate product usage so we can improve features. We use cookieless or first-party analytics where possible.</td>
                        <td>ph_* (PostHog), _pl_* (Plausible)</td>
                        <td>30 days &ndash; 1 year</td>
                    </tr>
                    <tr>
                        <td><strong>Marketing</strong></td>
                        <td>Measure campaign performance on third-party platforms. Only set with your consent.</td>
                        <td>_fbp, _ttp, _gcl_au</td>
                        <td>Up to 13 months</td>
                    </tr>
                </tbody>
            </table>

            <h2>3. Your choices</h2>
            <p>
                When you first visit FlyPic, a consent banner lets you accept all cookies, reject non-essential
                cookies, or customize per category. You can change your choice at any time below, or by clicking
                &ldquo;Cookie settings&rdquo; in the footer. Your preference is stored in the{' '}
                <code>flypic_consent</code> cookie for one year.
            </p>

            <div className="callout">
                <strong>Manage cookies for this browser</strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.9rem' }}>
                        <input type="checkbox" checked disabled />
                        <span><strong>Strictly necessary</strong> &mdash; always on</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.9rem', cursor: 'pointer' }}>
                        <input type="checkbox" checked={prefs.preferences} onChange={(e) => update('preferences', e.target.checked)} />
                        <span><strong>Preferences</strong></span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.9rem', cursor: 'pointer' }}>
                        <input type="checkbox" checked={prefs.analytics} onChange={(e) => update('analytics', e.target.checked)} />
                        <span><strong>Analytics</strong></span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.9rem', cursor: 'pointer' }}>
                        <input type="checkbox" checked={prefs.marketing} onChange={(e) => update('marketing', e.target.checked)} />
                        <span><strong>Marketing</strong></span>
                    </label>
                </div>
                <button
                    onClick={save}
                    style={{
                        marginTop: '1rem',
                        padding: '0.5rem 1rem',
                        borderRadius: '0.5rem',
                        background: 'linear-gradient(to right, #7c3aed, #a855f7)',
                        color: 'white',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        border: 'none',
                        cursor: 'pointer',
                    }}
                >
                    {saved ? 'Saved ✓' : 'Save preferences'}
                </button>
            </div>

            <h2>4. Browser controls</h2>
            <p>
                You can also block or delete cookies through your browser settings. Note that blocking strictly
                necessary cookies may prevent you from signing in or completing a purchase. See:
                <a href="https://support.google.com/chrome/answer/95647"> Chrome</a>,{' '}
                <a href="https://support.mozilla.org/en-US/kb/clear-cookies-and-site-data-firefox"> Firefox</a>,{' '}
                <a href="https://support.apple.com/guide/safari/manage-cookies-sfri11471/mac"> Safari</a>,{' '}
                <a href="https://support.microsoft.com/en-us/windows/manage-cookies-in-microsoft-edge"> Edge</a>.
            </p>

            <h2>5. Do Not Track &amp; Global Privacy Control</h2>
            <p>
                We honor the <a href="https://globalprivacycontrol.org/">Global Privacy Control (GPC)</a> signal. When
                we detect GPC or a DNT header from your browser, we treat it as an opt-out of analytics and marketing
                cookies for that session.
            </p>

            <h2>6. Changes</h2>
            <p>
                We&apos;ll update this page when we add or remove tracking technologies. The &ldquo;Last updated&rdquo;
                date at the top reflects the most recent change.
            </p>

            <h2>7. Contact</h2>
            <p>
                Questions? <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a>
            </p>
        </>
    );
}
