'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Shield, Loader2 } from 'lucide-react';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { checkTosNeedsAcceptance, readTosMemo, writeTosMemo } from '@/lib/tos';

function safeLocalStorage(): Storage | null {
    try {
        return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
        return null;
    }
}

interface TosAcceptanceModalProps {
    onAccepted: () => void;
}

export function TosAcceptanceModal({ onAccepted }: TosAcceptanceModalProps) {
    const [loading, setLoading] = useState(true);
    const [needsAcceptance, setNeedsAcceptance] = useState(false);
    const [accepting, setAccepting] = useState(false);
    const [scrolledToBottom, setScrolledToBottom] = useState(false);

    // Parent passes an inline callback; keep it in a ref so the status check
    // runs once per mount instead of on every parent render.
    const onAcceptedRef = useRef(onAccepted);
    onAcceptedRef.current = onAccepted;

    useEffect(() => {
        if (readTosMemo(safeLocalStorage())) {
            onAcceptedRef.current();
            setLoading(false);
            return;
        }
        let cancelled = false;
        checkTosNeedsAcceptance((url) => fetch(url))
            .then(needs => {
                if (cancelled) return;
                if (needs) setNeedsAcceptance(true);
                else onAcceptedRef.current();
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleAccept = async () => {
        setAccepting(true);
        try {
            const res = await fetch('/api/user/tos', { method: 'POST' });
            if (res.ok) writeTosMemo(safeLocalStorage());
        } catch {
            // Even if API fails, let user through — we'll re-prompt next time
        }
        setNeedsAcceptance(false);
        onAcceptedRef.current();
        setAccepting(false);
    };

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 60) {
            setScrolledToBottom(true);
        }
    };

    if (loading || !needsAcceptance) return null;

    return (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xl">
            <div className="w-full max-w-2xl bg-[#0a0a10] border border-white/[0.08] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
                {/* Header */}
                <div className="p-5 sm:p-6 border-b border-white/[0.06] text-center shrink-0">
                    <div className="flex justify-center mb-3">
                        <FlyPicLogo size={44} gradient="from-violet-500 to-purple-600" />
                    </div>
                    <h2 className="text-lg font-bold text-white">Terms of Service</h2>
                    <p className="text-xs text-neutral-500 mt-1">Effective April 20, 2026 &middot; Please read and scroll to accept</p>
                </div>

                {/* Scrollable terms body */}
                <div
                    onScroll={handleScroll}
                    className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 scrollbar-styled"
                >
                    <div className="prose-sm text-[13px] text-neutral-400 leading-[1.75] space-y-4 max-w-none">
                        <p>
                            Welcome to FlyPic. These Terms of Service (&ldquo;Terms&rdquo;) form a binding legal agreement between you and
                            FlyPic governing your access to and use of flypic.ai, our applications, APIs, and related services (the &ldquo;Service&rdquo;).
                            By creating an account, clicking &ldquo;I Agree&rdquo;, or using the Service, you accept these Terms,
                            our <a href="/legal/privacy" target="_blank" className="text-violet-400 hover:text-violet-300 underline">Privacy Policy</a>,
                            and our <a href="/legal/acceptable-use" target="_blank" className="text-violet-400 hover:text-violet-300 underline">Acceptable Use Policy</a>.
                        </p>

                        <p className="text-white font-semibold text-sm">1. Eligibility &amp; Account</p>
                        <p>
                            You must be at least 16 years old to use FlyPic. You are responsible for all activity under your account and
                            for keeping your credentials secure. If you use the Service on behalf of an organization, you represent that
                            you have authority to bind that organization.
                        </p>

                        <p className="text-white font-semibold text-sm">2. The Service</p>
                        <p>
                            FlyPic provides tools to generate, edit, and transform images, videos, and media using AI models. Because these
                            models are probabilistic, outputs are generated on a best-effort basis. We do not guarantee that any output will
                            be unique, accurate, suitable for a specific purpose, or free from similarity to existing works.
                        </p>

                        <p className="text-white font-semibold text-sm">3. Your Content &amp; Outputs</p>
                        <p>
                            <span className="text-neutral-200">Your Inputs:</span> You retain all rights you have in content you upload or submit
                            (prompts, images, audio, video, characters, workflows). By submitting inputs, you grant FlyPic a worldwide,
                            non-exclusive, royalty-free license to host, reproduce, process, and transmit them solely as needed to operate the Service.
                        </p>
                        <p>
                            <span className="text-neutral-200">Your Outputs:</span> Subject to compliance with these Terms, FlyPic assigns to you
                            all right, title, and interest that FlyPic may have in the outputs you generate. You may use outputs for personal and
                            commercial purposes. AI-generated content may not be eligible for copyright protection in every jurisdiction and may
                            resemble content created by others.
                        </p>
                        <p>
                            <span className="text-neutral-200">License to FlyPic:</span> You grant FlyPic a worldwide, non-exclusive, royalty-free,
                            sublicensable, and transferable license to use, reproduce, distribute, display, adapt, and create derivative works from
                            your inputs and outputs for: (a) operating and improving the Service; (b) monitoring abuse and training safety classifiers;
                            (c) marketing, promoting, and advertising the Service, including featuring user-generated content in promotional materials,
                            social media, advertisements, case studies, and showcase galleries; and (d) creating compilations or derivative works that
                            incorporate multiple users&apos; outputs for display within the Service or in promotional contexts.
                        </p>
                        <p>
                            We will not use the content of your private (non-published) inputs or outputs to train public generative AI models without
                            your opt-in consent. Content you publish to the FlyPic Community (public feed, shared links, community galleries) is
                            additionally licensed for display, distribution, and promotion both within and outside the Service. This license survives
                            termination of your account with respect to content published to the Community or included in promotional materials prior
                            to termination.
                        </p>
                        <p>
                            <span className="text-neutral-200">Your Responsibility:</span> You represent that you own or have all necessary rights to
                            your inputs (including rights of publicity for likenesses of real people), that your use of outputs will not violate any law
                            or third-party right, and that you will comply with our Acceptable Use Policy.
                        </p>

                        <p className="text-white font-semibold text-sm">4. Your AI Keys, Subscriptions &amp; Payment</p>
                        <p>
                            Generation runs on your own AI provider keys, which you add to your account. FlyPic does not meter or limit how much
                            you generate; any usage charges are billed to you directly by your AI provider under that provider&apos;s terms. Paid plans
                            unlock additional features and auto-renew monthly until cancelled. You can cancel at any time; cancellation takes effect at the
                            end of the current billing period. Fees are exclusive of taxes. Subscriptions are non-refundable except where required by law.
                        </p>

                        <p className="text-white font-semibold text-sm">5. Prohibited Uses</p>
                        <p>
                            You may not: generate child sexual abuse material or content sexualizing minors; generate non-consensual sexual content or
                            deepfake sexual imagery of real persons; generate content intended to defame, harass, threaten, or incite violence; impersonate
                            real individuals in a misleading way; generate content promoting terrorism or weapons creation; generate fraudulent documents
                            or counterfeit materials; violate intellectual property or publicity rights; reverse-engineer the Service or use it to train
                            competing models; or use the Service in violation of any applicable law. Violations result in immediate account termination
                            and potential referral to law enforcement.
                        </p>

                        <p className="text-white font-semibold text-sm">6. Third-Party Models</p>
                        <p>
                            The Service integrates with third-party AI providers (Google, Replicate, fal.ai, OpenAI, etc.). Outputs routed through those
                            providers are also subject to their usage policies. We are not responsible for the availability or behavior of third-party services.
                        </p>

                        <p className="text-white font-semibold text-sm">7. Suspension &amp; Termination</p>
                        <p>
                            We may suspend or terminate your account with or without notice if we reasonably believe you have violated these Terms. You may
                            terminate your account at any time. Upon termination, your license to use the Service ends and we may delete your content subject
                            to our retention obligations.
                        </p>

                        <p className="text-white font-semibold text-sm">8. Disclaimers</p>
                        <p className="uppercase text-[11px] tracking-wide text-neutral-500">
                            The Service and all outputs are provided &ldquo;as is&rdquo; and &ldquo;as available.&rdquo; FlyPic disclaims all warranties,
                            express or implied, including merchantability, fitness for a particular purpose, non-infringement, and any warranty that outputs
                            will be original, accurate, or suitable for your intended use. AI models may produce unexpected, inaccurate, or offensive results.
                            You are responsible for reviewing outputs before use.
                        </p>

                        <p className="text-white font-semibold text-sm">9. Limitation of Liability</p>
                        <p className="uppercase text-[11px] tracking-wide text-neutral-500">
                            FlyPic&apos;s aggregate liability is limited to the greater of (a) the amounts you paid us in the 12 months before the event
                            giving rise to liability, or (b) USD $100. In no event will FlyPic be liable for indirect, incidental, special, consequential,
                            or punitive damages, including lost profits or data.
                        </p>

                        <p className="text-white font-semibold text-sm">10. Indemnification</p>
                        <p>
                            You agree to defend, indemnify, and hold harmless FlyPic and its officers, employees, and affiliates from any claim, demand, or
                            loss (including reasonable attorneys&apos; fees) arising out of your inputs, your use of outputs, your breach of these Terms, or
                            your violation of any law or third-party right.
                        </p>

                        <p className="text-white font-semibold text-sm">11. Governing Law &amp; Disputes</p>
                        <p>
                            These Terms are governed by the laws of the State of Delaware, USA. The parties consent to the exclusive jurisdiction of Delaware
                            courts. Before filing a claim, you agree to contact legal@flypic.ai and attempt to resolve the dispute in good faith for at least
                            30 days.
                        </p>

                        <p className="text-white font-semibold text-sm">12. Changes</p>
                        <p>
                            We may update these Terms from time to time. If changes are material, we will provide at least 14 days&apos; notice. Continuing to
                            use the Service after the effective date constitutes acceptance.
                        </p>

                        <div className="pt-4 border-t border-white/[0.06] mt-6">
                            <p className="text-xs text-neutral-600">
                                FlyPic &mdash; legal@flypic.ai &middot; Last updated April 20, 2026
                            </p>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="p-5 sm:p-6 border-t border-white/[0.06] shrink-0 space-y-3">
                    <button
                        onClick={handleAccept}
                        disabled={accepting || !scrolledToBottom}
                        className={`w-full py-3 rounded-xl text-sm font-bold text-white transition-all flex items-center justify-center gap-2 ${
                            scrolledToBottom
                                ? 'bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 shadow-lg shadow-violet-500/20'
                                : 'bg-white/[0.06] text-neutral-500 cursor-not-allowed'
                        }`}
                    >
                        {accepting ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : !scrolledToBottom ? (
                            'Scroll to the bottom to accept'
                        ) : (
                            <>
                                <Shield className="w-4 h-4" />
                                I Agree to the Terms of Service
                            </>
                        )}
                    </button>
                    <p className="text-[10px] text-neutral-600 text-center leading-relaxed">
                        By clicking &ldquo;I Agree&rdquo;, you accept our Terms of Service, Privacy Policy, and Acceptable Use Policy.
                    </p>
                </div>
            </div>
        </div>
    );
}
