'use client';

import { SignUp } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense, useEffect } from "react";
import { FlyPicLogo } from "@/components/ui/FlyPicLogo";

function SignUpCard() {
    const searchParams = useSearchParams();
    const ref = searchParams.get('ref') || '';

    // Persist the code to localStorage as a second fallback — cookies can get
    // stripped through the OAuth redirect chain in some browsers.
    useEffect(() => {
        if (ref) {
            try { localStorage.setItem('flypic_ref_code', ref); } catch {}
        }
    }, [ref]);

    const redirectUrl = ref ? `/app?ref=${encodeURIComponent(ref)}` : '/app';

    return (
        <SignUp
            forceRedirectUrl={redirectUrl}
            signInForceRedirectUrl={redirectUrl}
            appearance={{
                elements: {
                    rootBox: 'w-full',
                    card: 'bg-transparent shadow-none rounded-none border-none',
                    headerTitle: 'text-white text-xl font-bold',
                    headerSubtitle: 'text-neutral-400',
                    socialButtonsBlockButton: 'bg-white/[0.06] border-white/[0.08] text-white hover:bg-white/[0.12] rounded-xl transition-all',
                    socialButtonsBlockButton__google: 'bg-white/[0.1] border-violet-500/30 text-white hover:bg-white/[0.15] rounded-xl transition-all py-3 shadow-lg shadow-violet-500/10 ring-1 ring-violet-500/20',
                    socialButtonsBlockButtonText: 'text-sm font-medium text-neutral-200',
                    socialButtonsBlockButtonText__google: 'text-sm font-bold text-white',
                    formButtonPrimary: 'bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 rounded-xl text-sm font-bold shadow-lg shadow-violet-600/20',
                    formFieldInput: 'bg-white/[0.05] border-white/[0.08] text-white rounded-xl focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/20',
                    formFieldLabel: 'text-neutral-400 text-xs font-medium',
                    footerActionLink: 'text-violet-400 hover:text-violet-300 font-medium',
                    identityPreviewEditButton: 'text-violet-400',
                    dividerLine: 'bg-white/[0.06]',
                    dividerText: 'text-neutral-500 text-xs',
                    formFieldAction: 'text-violet-400 hover:text-violet-300 text-xs',
                    footerAction: 'text-neutral-500',
                    footerActionText: 'text-neutral-500',
                },
            }}
        />
    );
}

export default function Page() {
    return (
        <div className="flex h-screen w-full items-center justify-center bg-[#08080c] relative overflow-hidden">
            {/* Background effects */}
            <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-violet-600/10 rounded-full blur-[150px]" />
            <div className="absolute bottom-[-15%] right-[-10%] w-[40%] h-[40%] bg-purple-600/8 rounded-full blur-[120px]" />
            <div className="absolute inset-0 opacity-[0.02]" style={{
                backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.6) 1px, transparent 1px)`,
                backgroundSize: '12px 12px',
            }} />

            {/* Logo + Card */}
            <div className="relative z-10 flex flex-col items-center">
                {/* Logo */}
                <div className="mb-8">
                    <FlyPicLogo size={56} gradient="from-violet-500 to-purple-600" />
                </div>

                {/* Clerk card */}
                <div className="relative rounded-3xl overflow-hidden border border-white/[0.08] shadow-[0_0_60px_-15px_rgba(139,92,246,0.15)]" style={{ background: 'linear-gradient(165deg, rgba(15,12,25,0.97), rgba(8,6,14,0.98))' }}>
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/30 to-transparent" />
                    <Suspense fallback={null}>
                        <SignUpCard />
                    </Suspense>
                    <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-purple-500/15 to-transparent" />
                </div>

                {/* Subtext */}
                <p className="mt-6 text-[11px] text-neutral-600 text-center">
                    Unlimited with your own AI keys · No credit card required
                </p>

                {/* Legal acceptance notice */}
                <p className="mt-3 max-w-sm text-[11px] leading-relaxed text-neutral-500 text-center">
                    By creating an account, you agree to our{' '}
                    <Link href="/legal/terms" className="text-violet-400 hover:text-violet-300 underline">
                        Terms of Service
                    </Link>
                    ,{' '}
                    <Link href="/legal/acceptable-use" className="text-violet-400 hover:text-violet-300 underline">
                        Acceptable Use Policy
                    </Link>
                    , and acknowledge our{' '}
                    <Link href="/legal/privacy" className="text-violet-400 hover:text-violet-300 underline">
                        Privacy Policy
                    </Link>
                    .
                </p>
            </div>
        </div>
    );
}
