export type CookiePreferences = {
    necessary: true;
    preferences: boolean;
    analytics: boolean;
    marketing: boolean;
    timestamp?: string;
    version?: number;
};

const CONSENT_VERSION = 1;
const CONSENT_COOKIE = 'flypic_consent';
const CONSENT_MAX_AGE_DAYS = 365;

export const DEFAULT_PREFERENCES: CookiePreferences = {
    necessary: true,
    preferences: false,
    analytics: false,
    marketing: false,
};

export function readCookiePreferences(): CookiePreferences {
    if (typeof document === 'undefined') return DEFAULT_PREFERENCES;
    try {
        const match = document.cookie.match(new RegExp(`${CONSENT_COOKIE}=([^;]+)`));
        if (!match) return DEFAULT_PREFERENCES;
        const parsed = JSON.parse(decodeURIComponent(match[1])) as CookiePreferences;
        return { ...DEFAULT_PREFERENCES, ...parsed, necessary: true };
    } catch {
        return DEFAULT_PREFERENCES;
    }
}

export function setCookiePreferences(prefs: Partial<CookiePreferences>): void {
    if (typeof document === 'undefined') return;
    const full: CookiePreferences = {
        ...DEFAULT_PREFERENCES,
        ...readCookiePreferences(),
        ...prefs,
        necessary: true,
        timestamp: new Date().toISOString(),
        version: CONSENT_VERSION,
    };
    const value = encodeURIComponent(JSON.stringify(full));
    const maxAge = CONSENT_MAX_AGE_DAYS * 24 * 60 * 60;
    const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${CONSENT_COOKIE}=${value}; path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('flypic:consent-changed', { detail: full }));
    }
}

export function hasConsentDecision(): boolean {
    if (typeof document === 'undefined') return true;
    return document.cookie.includes(`${CONSENT_COOKIE}=`);
}

export function detectGPC(): boolean {
    if (typeof navigator === 'undefined') return false;
    // @ts-expect-error globalPrivacyControl is a non-standard (but widely implemented) property
    return navigator.globalPrivacyControl === true;
}
