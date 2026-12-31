'use client';

import { AuthenticateWithRedirectCallback } from '@clerk/nextjs';
import { useEffect, useState } from 'react';

export default function SignInSSOCallback() {
    // The ?ref= param was dropped by Clerk during the OAuth round-trip.
    // Recover it from localStorage so the redirect back to /app carries it
    // (important when a user clicks a referral link but chooses "sign in"
    // because their OAuth account already exists).
    const [redirectUrl, setRedirectUrl] = useState<string | null>(null);

    useEffect(() => {
        let ref = '';
        try { ref = localStorage.getItem('flypic_ref_code') || ''; } catch {}
        setRedirectUrl(ref ? `/app?ref=${encodeURIComponent(ref)}` : '/app');
    }, []);

    if (!redirectUrl) return null;

    return (
        <AuthenticateWithRedirectCallback
            signInForceRedirectUrl={redirectUrl}
            signUpForceRedirectUrl={redirectUrl}
        />
    );
}
