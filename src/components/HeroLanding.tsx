'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
const MagicRings = dynamic(() => import('@/components/MagicRings'), { ssr: false });
const DecayCard = dynamic(() => import('@/components/DecayCard'), { ssr: false });
const ImageTrail = dynamic(() => import('@/components/ImageTrail'), { ssr: false });
const BounceCards = dynamic(() => import('@/components/BounceCards'), { ssr: false });
const GridScan = dynamic(() => import('@/components/GridScan'), { ssr: false });
const MetallicPaint = dynamic(() => import('@/components/MetallicPaint'), { ssr: false });
const PixelCard = dynamic(() => import('@/components/PixelCard'), { ssr: false });
const LandingGallery = dynamic(() => import('@/components/LandingGallery'), { ssr: false });
import { UnifiedStudio } from '@/components/UnifiedStudio';
import { DEFAULT_THEME } from '@/lib/themes';
import { GeneratedImage } from '@/types';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { Download } from 'lucide-react';
import LogoLoop from '@/components/LogoLoop';
import ConversionPopups from '@/components/ConversionPopups';
import { analytics, captureUtmParams } from '@/lib/analytics';
import { LandingPricing } from '@/components/plans/LandingPricing';

const Aurora = dynamic(() => import('@/components/Aurora'), { ssr: false });

// ── Icons (inline SVGs to avoid deps) ──────────────────────────
function IconSparkles({ className = 'w-5 h-5' }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.912 5.813a2 2 0 001.275 1.275L21 12l-5.813 1.912a2 2 0 00-1.275 1.275L12 21l-1.912-5.813a2 2 0 00-1.275-1.275L3 12l5.813-1.912a2 2 0 001.275-1.275L12 3z" />
        </svg>
    );
}

function IconFilm({ className = 'w-5 h-5' }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="2" width="20" height="20" rx="2.18" />
            <line x1="7" y1="2" x2="7" y2="22" /><line x1="17" y1="2" x2="17" y2="22" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <line x1="2" y1="7" x2="7" y2="7" /><line x1="2" y1="17" x2="7" y2="17" />
            <line x1="17" y1="7" x2="22" y2="7" /><line x1="17" y1="17" x2="22" y2="17" />
        </svg>
    );
}

function IconWand({ className = 'w-5 h-5' }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 4V2m0 2v2m0-2h2m-2 0h-2" /><path d="M8 9l-5 5 9 9 5-5-9-9z" /><path d="M7.5 15.5l3-3" />
            <path d="M20 9V7m0 2v2m0-2h2m-2 0h-2" /><path d="M9 4V2m0 2v2m0-2h2M9 4H7" />
        </svg>
    );
}

function IconZap({ className = 'w-5 h-5' }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
    );
}

function IconLayers({ className = 'w-5 h-5' }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 2 7 12 12 22 7 12 2" />
            <polyline points="2 17 12 22 22 17" />
            <polyline points="2 12 12 17 22 12" />
        </svg>
    );
}

function IconShield({ className = 'w-5 h-5' }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
    );
}

function IconArrowRight({ className = 'w-4 h-4' }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
        </svg>
    );
}

// ── Scroll-triggered fade-in hook ──────────────────────────────
function useInView(threshold = 0.15) {
    const ref = useRef<HTMLDivElement>(null);
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const obs = new IntersectionObserver(
            ([entry]) => { if (entry.isIntersecting) { setIsVisible(true); obs.disconnect(); } },
            { threshold }
        );
        obs.observe(el);
        return () => obs.disconnect();
    }, [threshold]);

    return { ref, isVisible };
}

// ── Reusable Glass HUD Panel ──────────────────────────────────
function GlassPanel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
    return (
        <div className={`relative rounded-2xl border border-white/[0.08] overflow-hidden ${className}`}
            style={{
                background: 'linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)',
                backdropFilter: 'blur(24px) saturate(150%)',
                WebkitBackdropFilter: 'blur(24px) saturate(150%)',
            }}>
            {/* Corner brackets — HUD aesthetic */}
            <div className="absolute top-0 left-0 w-5 h-5 border-t border-l border-violet-500/30 rounded-tl-2xl" />
            <div className="absolute top-0 right-0 w-5 h-5 border-t border-r border-violet-500/30 rounded-tr-2xl" />
            <div className="absolute bottom-0 left-0 w-5 h-5 border-b border-l border-violet-500/30 rounded-bl-2xl" />
            <div className="absolute bottom-0 right-0 w-5 h-5 border-b border-r border-violet-500/30 rounded-br-2xl" />
            {children}
        </div>
    );
}

// ── Feature Card ──────────────────────────────────────────────
function FeatureCard({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
    return (
        <div className="group relative p-5 rounded-xl border border-white/[0.06] hover:border-violet-500/20 transition-all duration-500 hover:bg-white/[0.02]">
            <div className="flex items-start gap-4">
                <div className="shrink-0 w-10 h-10 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 group-hover:text-violet-300 group-hover:bg-violet-500/15 transition-all duration-500">
                    {icon}
                </div>
                <div>
                    <h4 className="text-sm font-medium text-neutral-200 mb-1">{title}</h4>
                    <p className="text-xs text-neutral-500 leading-relaxed">{description}</p>
                </div>
            </div>
        </div>
    );
}

// ── Model Badge ───────────────────────────────────────────────
function ModelBadge({ name, tier }: { name: string; tier: 'free' | 'pro' | 'ultra' }) {
    const colors = {
        free: 'border-emerald-500/20 text-emerald-400/80 bg-emerald-500/5',
        pro: 'border-violet-500/20 text-violet-400/80 bg-violet-500/5',
        ultra: 'border-amber-500/20 text-amber-400/80 bg-amber-500/5',
    };
    return (
        <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-medium tracking-wide ${colors[tier]}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${tier === 'free' ? 'bg-emerald-400' : tier === 'pro' ? 'bg-violet-400' : 'bg-amber-400'} animate-pulse`} />
            {name}
        </span>
    );
}

// ── Stat counter ──────────────────────────────────────────────
function StatBlock({ value, label }: { value: string; label: string }) {
    return (
        <div className="text-center">
            <div className="text-2xl lg:text-3xl font-light tracking-tight bg-gradient-to-b from-white to-neutral-400 bg-clip-text text-transparent">
                {value}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1 uppercase tracking-widest">{label}</div>
        </div>
    );
}

// ════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ════════════════════════════════════════════════════════════════

export default function HeroLanding() {
    const router = useRouter();
    const [scrolled, setScrolled] = useState(false);
    const [showBelowDock, setShowBelowDock] = useState(false);
    const [guestResult, setGuestResult] = useState<{ url: string; prompt: string } | null>(null);
    const [guestGenerating, setGuestGenerating] = useState(false);

    const handleImageGenerated = useCallback((image: GeneratedImage) => {
        analytics.conversion('cta_click', { cta: 'hero_generate', section: 'hero' });
        // If the dock triggers, try guest generation first
        if (!guestResult && !guestGenerating) {
            setGuestGenerating(true);
            fetch('/api/generate/guest', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: image.prompt || 'Beautiful AI-generated artwork' }),
            })
                .then(r => r.json())
                .then(d => {
                    if (d.url) {
                        setGuestResult({ url: d.url, prompt: image.prompt || '' });
                        analytics.conversion('guest_generation', { section: 'hero' });
                    } else {
                        router.push('/sign-up');
                    }
                })
                .catch(() => router.push('/sign-up'))
                .finally(() => setGuestGenerating(false));
        } else {
            router.push('/sign-up');
        }
    }, [router, guestResult, guestGenerating]);

    // Track scroll position for navbar transparency + below-dock reveal
    useEffect(() => {
        const onScroll = () => {
            setScrolled(window.scrollY > 50);
            if (window.scrollY > 200) setShowBelowDock(true);
        };
        onScroll(); // check initial state
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Analytics: page view + individual section tracking
    useEffect(() => {
        analytics.page('/');
        analytics.track('landing_page_view', {}, 'conversion');
        captureUtmParams();

        if (typeof IntersectionObserver === 'undefined') return;
        const seen = new Set<string>();
        let observer: IntersectionObserver;

        const timer = setTimeout(() => {
            const sections = document.querySelectorAll('[data-section]');
            observer = new IntersectionObserver(
                (entries) => {
                    entries.forEach(entry => {
                        const name = (entry.target as HTMLElement).dataset.section;
                        if (entry.isIntersecting && name && !seen.has(name)) {
                            seen.add(name);
                            analytics.track('section_viewed', { section: name, page: 'landing' }, 'conversion');
                        }
                    });
                },
                { threshold: 0.25 }
            );
            sections.forEach(s => observer.observe(s));
        }, 1500);

        return () => { clearTimeout(timer); observer?.disconnect(); };
    }, []);

    // Scroll-reveal refs
    const imageGen = useInView();
    const motionShowcase = useInView();
    const painPoint = useInView();
    const automation = useInView();
    const designAgent = useInView(0.1);
    const motionVidRef = useRef<HTMLVideoElement>(null);
    const resultVidRef = useRef<HTMLVideoElement>(null);

    // Force-play videos when section becomes visible
    useEffect(() => {
        if (motionShowcase.isVisible) {
            motionVidRef.current?.play().catch(() => {});
            resultVidRef.current?.play().catch(() => {});
        }
    }, [motionShowcase.isVisible]);
    const models = useInView();
    const cta = useInView();

    return (
        <div className="min-h-screen flex flex-col bg-[#08080c] text-white relative">

            {/* ═══ Background: Aurora + Halftone (fixed behind everything) ═══ */}
            <div className="fixed inset-0 pointer-events-none z-0">
                <div className="absolute inset-0 opacity-70">
                    <Aurora
                        colorStops={['#3b0764', '#7c3aed', '#6d28d9']}
                        blend={0.6}
                        amplitude={1.2}
                        speed={0.6}
                    />
                </div>
                <HalftoneOverlay />
                <div className="absolute inset-0"
                    style={{
                        background: 'radial-gradient(ellipse at center, transparent 30%, rgba(8,8,12,0.7) 100%)',
                    }}
                />
                <div className="absolute inset-x-0 top-0 h-[40%] bg-gradient-to-b from-[#08080c]/60 to-transparent" />
            </div>

            {/* ═══ First screen — fills viewport so below-dock content is hidden ═══ */}
            <div className="min-h-screen flex flex-col">

            {/* ═══ Navigation (sticky) ═══ */}
            <nav className={`sticky top-0 z-50 flex items-center justify-between px-4 lg:px-16 pt-4 pb-3 transition-all duration-300 ${scrolled ? 'bg-[#08080c]/60 backdrop-blur-xl border-b border-white/[0.04]' : 'border-b border-transparent'}`}>
                <div className="flex items-center gap-2">
                    <FlyPicLogo size={62} gradient="from-violet-500 to-purple-600" />
                    <span className="text-base font-semibold tracking-tight">Flypic</span>
                    <span className="px-1.5 py-px rounded bg-white/[0.07] text-[7px] font-bold text-neutral-400 uppercase tracking-[0.12em]">Beta</span>
                </div>
                <div className="flex items-center gap-2 sm:gap-3">
                <Link
                    href="/download"
                    data-testid="nav-download-desktop"
                    onClick={() => analytics.track('cta_click', { cta: 'download_desktop', section: 'navbar' }, 'conversion')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/10 px-3 sm:px-4 text-[13px] font-medium text-neutral-300 hover:text-white hover:border-white/20 transition-colors"
                >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Download Desktop</span>
                    <span className="sm:hidden">Desktop</span>
                </Link>
                <Link
                    href="/sign-up"
                    onClick={() => analytics.conversion('cta_click', { cta: 'try_now', section: 'navbar' })}
                    className="px-5 py-2 rounded-full bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-[13px] font-medium text-white transition-all shadow-lg shadow-violet-600/20"
                >
                    Try Now
                </Link>
                </div>
            </nav>

            {/* ═══ Hero Section ═══ */}
            <section data-section="hero" className="relative z-10 flex flex-col items-center justify-center flex-1 py-12 lg:py-28 px-6 cursor-crosshair">
                {/* ImageTrail — full hero background */}
                <div className="absolute inset-0 z-0 overflow-hidden">
                    <ImageTrail items={[
                        'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091048976.png',
                        'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091018379.png',
                        'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776000406218.png',
                        'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1775981371308.png',
                        'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776090999578.png',
                        'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776081023953.png',
                        'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091037554.png',
                    ]} />
                </div>

                {/* Text content above trail */}
                <div className="relative z-10 pointer-events-none flex flex-col items-center">
                    <h1
                        className="text-center leading-[0.95] tracking-[-0.04em] max-w-[900px]"
                        style={{ fontSize: 'clamp(3rem, 9vw, 7.5rem)', fontWeight: 200 }}
                    >
                        Generate Anything
                        <br />
                        <span className="bg-gradient-to-r from-violet-300 via-purple-200 to-fuchsia-300 bg-clip-text text-transparent">
                            On The Fly
                        </span>
                    </h1>

                    <p className="mt-6 text-[clamp(0.9rem,2vw,1.15rem)] text-neutral-400 text-center max-w-lg leading-relaxed" style={{ fontWeight: 300 }}>
                        Transform ideas into stunning images, videos, and designs — powered by AI
                    </p>

                    <p className="mt-10 text-[10px] text-neutral-600 animate-pulse">Move your mouse to explore</p>
                </div>

                <div className="flex-1" />

            </section>

            {/* ═══ Guest Result Overlay ═══ */}
            {(guestResult || guestGenerating) && (
                <div className="relative z-30 flex justify-center px-4 -mt-8 mb-4">
                    <div className="relative max-w-sm w-full rounded-2xl overflow-hidden border border-white/[0.1] bg-[rgba(10,8,16,0.95)] shadow-2xl shadow-violet-500/10 backdrop-blur-xl">
                        {guestGenerating && !guestResult ? (
                            <div className="flex flex-col items-center justify-center py-16 gap-3">
                                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-violet-500" />
                                <p className="text-sm text-neutral-400">Creating your image...</p>
                            </div>
                        ) : guestResult && (
                            <>
                                <img src={guestResult.url} alt="Generated" className="w-full h-auto" />
                                <div className="p-4 space-y-3">
                                    <p className="text-xs text-neutral-500 line-clamp-2">{guestResult.prompt}</p>
                                    <div className="flex gap-2">
                                        <Link
                                            href="/sign-up"
                                            onClick={() => analytics.conversion('guest_signup_cta', { section: 'hero_result' })}
                                            className="flex-1 py-2.5 rounded-xl text-center text-sm font-bold text-white bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 transition-all"
                                        >
                                            Sign Up to Download
                                        </Link>
                                        <Link
                                            href="/sign-up"
                                            className="px-4 py-2.5 rounded-xl text-sm font-medium text-neutral-400 bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] transition-all"
                                        >
                                            Generate More
                                        </Link>
                                    </div>
                                    <p className="text-[10px] text-neutral-600 text-center">Free to start — no card required</p>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ═══ Generation Dock ═══ */}
            <div className="relative z-20 shrink-0">
                <UnifiedStudio
                    onImageGenerated={handleImageGenerated}
                    theme={DEFAULT_THEME}
                    initialMode="image"
                />
            </div>

            </div>{/* End first-screen viewport wrapper */}

            {/* ═══ Below-dock content — hidden until scroll ═══ */}
            <div className={`transition-all duration-1000 ${showBelowDock ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}>


            {/* ═══════════════════════════════════════════════════════════
                SECTION 1: LOGO SLIDER — Powered by the best
                ═══════════════════════════════════════════════════════════ */}
            <section
                data-section="logo-slider"
                ref={imageGen.ref}
                className={`relative z-10 py-20 transition-all duration-1000 ${imageGen.isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-12'}`}
            >
                {/* Section header */}
                <div className="text-center mb-8 lg:mb-14 px-6">
                    <span className="text-[11px] font-medium text-violet-400/80 uppercase tracking-[0.25em]">Powered by the best in AI</span>
                    <h2 className="mt-3 text-2xl lg:text-4xl font-light tracking-tight text-neutral-300">
                        Every top model.{' '}
                        <span className="bg-gradient-to-r from-violet-300 to-fuchsia-300 bg-clip-text text-transparent">One studio.</span>
                    </h2>
                </div>

                {/* Single row — all models, monochrome white, large */}
                <LogoLoop
                    logos={[
                        { label: 'OpenAI', node: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z"/></svg> },
                        { label: 'Google', node: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg> },
                        { label: 'FLUX', node: <span style={{ fontSize: '1.4em', fontWeight: 900, letterSpacing: '-0.05em' }}>FLUX</span> },
                        { label: 'Stability AI', node: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.18L19.35 8 12 11.82 4.65 8 12 4.18zM3.5 8.82l8 4v8.36l-8-4V8.82zm9.5 12.36V12.8l8-4v8.38l-8 4z"/></svg> },
                        { label: 'Ideogram', node: <span style={{ fontSize: '1.8em', fontWeight: 300, fontFamily: 'Georgia, serif' }}>I</span> },
                        { label: 'Recraft', node: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 3v18M3 12h18M7.5 7.5l9 9M16.5 7.5l-9 9" strokeLinecap="round"/></svg> },
                        { label: 'Kling AI', node: <span style={{ fontSize: '1em', fontWeight: 800, letterSpacing: '-0.02em' }}>KLING</span> },
                        { label: 'Luma', node: <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg> },
                        { label: 'MiniMax', node: <span style={{ fontSize: '0.85em', fontWeight: 800 }}>MiniMax</span> },
                        { label: 'Gemini', node: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/><path d="M12 2c3 3.6 3 14.4 0 20M12 2c-3 3.6-3 14.4 0 20M2 12h20"/></svg> },
                        { label: 'DALL-E', node: <span style={{ fontSize: '1em', fontWeight: 700, letterSpacing: '0.02em' }}>DALL-E</span> },
                        { label: 'GPT-5', node: <span style={{ fontSize: '0.9em', fontWeight: 800 }}>GPT-5</span> },
                        { label: 'WAN', node: <span style={{ fontSize: '1em', fontWeight: 800 }}>WAN</span> },
                    ]}
                    speed={70}
                    direction="left"
                    logoHeight={88}
                    gap={64}
                    hoverSpeed={0}
                    scaleOnHover
                    fadeOut
                    glassEffect
                    monochrome
                />

                {/* Decorative line beneath */}
                <div className="mt-8 mx-auto max-w-md h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
            </section>

            {/* ═══════════════════════════════════════════════════════════
                MOTION TRANSFER SHOWCASE
                ═══════════════════════════════════════════════════════════ */}
            <section
                data-section="motion-transfer"
                ref={motionShowcase.ref}
                className={`scroll-section relative z-10 px-4 lg:px-16 py-14 lg:py-24 overflow-hidden ${motionShowcase.isVisible ? 'in-view' : ''}`}
            >
                {/* MagicRings background — large, interactive, behind content */}
                <div className="absolute -inset-32 lg:-inset-48 z-0 pointer-events-none">
                    <MagicRings
                        color="#a855f7"
                        colorTwo="#d946ef"
                        ringCount={6}
                        speed={1}
                        attenuation={10}
                        lineThickness={2}
                        baseRadius={0.35}
                        radiusStep={0.1}
                        scaleRate={0.1}
                        opacity={1}
                        blur={0}
                        noiseAmount={0.1}
                        rotation={0}
                        ringGap={1.5}
                        fadeIn={0.7}
                        fadeOut={0.5}
                        followMouse={true}
                        mouseInfluence={0.2}
                        hoverScale={1.2}
                        parallax={0.05}
                        clickBurst={true}
                    />
                </div>

                <div className="relative z-10 max-w-7xl mx-auto">
                    {/* Header */}
                    <div className="scroll-clip text-center mb-10 lg:mb-16">
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-fuchsia-500/20 bg-fuchsia-500/[0.06] mb-5">
                            <div className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 animate-pulse" />
                            <span className="text-[10px] font-bold text-fuchsia-400 uppercase tracking-[0.2em]">Viral Feature</span>
                        </div>
                        <h2 className="text-3xl lg:text-5xl font-light tracking-tight mb-4">
                            Your face.{' '}
                            <span className="bg-gradient-to-r from-fuchsia-300 via-pink-300 to-rose-300 bg-clip-text text-transparent">Any motion.</span>
                        </h2>
                        <p className="text-neutral-500 max-w-lg mx-auto text-sm lg:text-base leading-relaxed">
                            Upload a photo and a dance video. AI transfers the exact motion to your character — creating viral-ready content in seconds.
                        </p>
                    </div>

                    {/* 3-panel showcase: Source + Reference = Result */}
                    <div className="flex flex-col lg:flex-row items-center gap-3 lg:gap-5">

                        {/* Source Photo */}
                        <div className="scroll-panel scroll-panel-1 relative flex-1 w-full max-w-[280px] lg:max-w-none mx-auto group">
                            <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-fuchsia-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                            <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-black/40 hover:border-fuchsia-500/30 transition-all duration-500 hover:shadow-[0_0_40px_-10px_rgba(217,70,239,0.15)]">
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-fuchsia-400/20 to-transparent z-10" />
                                <div className="relative w-full bg-neutral-900" style={{ paddingBottom: '155.5%' }}>
                                    <img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/motion-source.png" alt="Source character" className="absolute inset-0 w-full h-full object-cover" loading="eager" />
                                </div>
                                <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
                                    <div className="flex items-center gap-2">
                                        <div className="w-6 h-6 rounded-full bg-fuchsia-500/30 flex items-center justify-center">
                                            <span className="text-[9px] font-bold text-fuchsia-300">1</span>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-fuchsia-400 font-bold uppercase tracking-wider">Your Photo</p>
                                            <p className="text-[9px] text-neutral-500">Any character or selfie</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Plus sign — hidden on mobile */}
                        <div className="scroll-operator scroll-operator-1 shrink-0 hidden lg:flex items-center justify-center">
                            <div className="w-12 h-12 rounded-full bg-white/[0.06] border border-white/[0.1] flex items-center justify-center backdrop-blur-sm">
                                <span className="text-xl lg:text-2xl font-light text-white/50">+</span>
                            </div>
                        </div>

                        {/* Reference Motion Video */}
                        <div className="scroll-panel scroll-panel-2 relative flex-1 w-full max-w-[280px] lg:max-w-none mx-auto group">
                            <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-cyan-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                            <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-black/40 hover:border-cyan-500/30 transition-all duration-500 hover:shadow-[0_0_40px_-10px_rgba(6,182,212,0.15)]">
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent z-10" />
                                <div className="relative w-full bg-neutral-900" style={{ paddingBottom: '155.5%' }}>
                                    {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                                    <video ref={motionVidRef} autoPlay loop muted playsInline preload="auto" className="absolute inset-0 w-full h-full object-cover" src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/motion-ref-v2.mp4" />
                                </div>
                                <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
                                    <div className="flex items-center gap-2">
                                        <div className="w-6 h-6 rounded-full bg-cyan-500/30 flex items-center justify-center">
                                            <span className="text-[9px] font-bold text-cyan-300">2</span>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider">Motion Video</p>
                                            <p className="text-[9px] text-neutral-500">Dance, gesture, or action</p>
                                        </div>
                                    </div>
                                </div>
                                {/* Play indicator */}
                                <div className="absolute top-3 right-3 w-7 h-7 rounded-full bg-black/50 backdrop-blur-sm border border-white/10 flex items-center justify-center">
                                    <div className="w-0 h-0 border-l-[6px] border-l-white/70 border-t-[4px] border-t-transparent border-b-[4px] border-b-transparent ml-0.5" />
                                </div>
                            </div>
                        </div>

                        {/* Equals sign — hidden on mobile */}
                        <div className="scroll-operator scroll-operator-2 shrink-0 hidden lg:flex items-center justify-center">
                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-fuchsia-500/20 to-emerald-500/20 border border-white/[0.1] flex items-center justify-center backdrop-blur-sm">
                                <span className="text-2xl font-light text-white/60">=</span>
                            </div>
                        </div>

                        {/* AI Result */}
                        <div className="scroll-panel scroll-panel-3 relative flex-1 w-full max-w-[280px] lg:max-w-none mx-auto group">
                            <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-emerald-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
                            <div className="relative rounded-2xl overflow-hidden border border-emerald-500/20 bg-black/40 hover:border-emerald-400/40 transition-all duration-500 shadow-[0_0_30px_-8px_rgba(16,185,129,0.1)] hover:shadow-[0_0_50px_-10px_rgba(16,185,129,0.2)]">
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent z-10" />
                                <div className="relative w-full bg-neutral-900" style={{ paddingBottom: '155.5%' }}>
                                    {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                                    <video ref={resultVidRef} autoPlay loop muted playsInline preload="auto" className="absolute inset-0 w-full h-full object-cover" src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/motion-result.mp4" />
                                </div>
                                <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
                                    <div className="flex items-center gap-2">
                                        <div className="w-6 h-6 rounded-full bg-emerald-500/30 flex items-center justify-center">
                                            <span className="text-[9px] font-bold text-emerald-300">3</span>
                                        </div>
                                        <div>
                                            <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">AI Result</p>
                                            <p className="text-[9px] text-neutral-500">Viral-ready in seconds</p>
                                        </div>
                                    </div>
                                </div>
                                {/* Sparkle badge */}
                                <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 backdrop-blur-sm flex items-center gap-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    <span className="text-[8px] font-bold text-emerald-300 uppercase tracking-wider">AI</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* CTA */}
                    <div className="scroll-panel-cta mt-12 text-center">
                        <a href="/app?mode=motion-transfer" onClick={() => analytics.conversion('cta_click', { cta: 'motion_transfer', section: 'motion_transfer' })} className="glass-cta group inline-flex items-center gap-3 px-7 py-3.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white font-bold text-sm transition-all">
                            <span>Try Motion Transfer Free</span>
                            <svg className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                        </a>
                        <p className="mt-3 text-[11px] text-neutral-600">No credit card required</p>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════
                PAIN POINT — Still Making Photos Manually?
                ═══════════════════════════════════════════════════════════ */}
            <section
                data-section="pain-point"
                ref={painPoint.ref}
                className={`relative z-10 px-4 lg:px-16 py-14 lg:py-24 overflow-hidden transition-all duration-1000 ${painPoint.isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-12'}`}
            >
                <div className="max-w-7xl mx-auto">
                    <div className="flex flex-col lg:flex-row items-center gap-8 lg:gap-20">
                        {/* Left — Copy */}
                        <div className="flex-1 max-w-xl">
                            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-rose-500/20 bg-rose-500/[0.06] mb-5">
                                <span className="text-[10px] font-bold text-rose-400 uppercase tracking-[0.2em]">The Problem</span>
                            </div>
                            <h2 className="text-3xl lg:text-5xl font-light tracking-tight mb-6">
                                Still making photos{' '}
                                <span className="bg-gradient-to-r from-rose-300 to-orange-300 bg-clip-text text-transparent">manually?</span>
                            </h2>
                            <div className="space-y-4 text-neutral-400 text-sm lg:text-base leading-relaxed">
                                <p>Hours tweaking prompts. Dozens of failed generations. Inconsistent styles across your brand. Sound familiar?</p>
                                <p>Most creators waste <span className="text-white font-medium">80% of their time</span> on repetitive tasks instead of being creative.</p>
                            </div>
                            <div className="mt-8 space-y-3">
                                {[
                                    'Spending hours getting ONE right image',
                                    'Re-doing the same edits for every post',
                                    'Inconsistent brand look across content',
                                    'Manual prompt engineering every single time',
                                ].map((pain, i) => (
                                    <div key={i} className="flex items-center gap-3">
                                        <div className="w-5 h-5 rounded-full bg-rose-500/15 border border-rose-500/20 flex items-center justify-center shrink-0">
                                            <span className="text-rose-400 text-[10px]">x</span>
                                        </div>
                                        <span className="text-sm text-neutral-400">{pain}</span>
                                    </div>
                                ))}
                            </div>
                            <a href="/app" onClick={() => analytics.conversion('cta_click', { cta: 'automate_it_all', section: 'pain_point' })} className="glass-cta group inline-flex items-center gap-3 mt-10 px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white font-bold text-sm transition-all">
                                <span>Automate It All</span>
                                <svg className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                            </a>
                        </div>

                        {/* Right — DecayCard with showcase image */}
                        <div className="flex-1 flex items-center justify-center">
                            <DecayCard
                                width={340}
                                height={450}
                                image="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091048976.png"
                                filterId="painFilter"
                            >
                                <p className="text-white text-3xl">Stop<br/>Wasting<br/><span className="text-rose-400">Time.</span></p>
                            </DecayCard>
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════
                WORKFLOW BUILDER — Automate Everything
                ═══════════════════════════════════════════════════════════ */}
            <section
                data-section="workflows"
                ref={automation.ref}
                className={`scroll-section relative z-10 px-4 lg:px-16 py-14 lg:py-24 overflow-hidden ${automation.isVisible ? 'in-view' : ''}`}
            >
                {/* GridScan background */}
                <div className="absolute inset-0 z-0 pointer-events-none">
                    <GridScan
                        linesColor="#0f2a6e"
                        scanColor="#3b82f6"
                        scanOpacity={0.5}
                        gridScale={0.1}
                        lineThickness={1}
                        sensitivity={0.55}
                        noiseIntensity={0.008}
                    />
                </div>

                <div className="max-w-7xl mx-auto relative z-10">
                    <div className="flex flex-col lg:flex-row items-center gap-10 lg:gap-16">
                        {/* Left — Copy */}
                        <div className="scroll-left flex-1 max-w-xl">
                            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-cyan-500/20 bg-cyan-500/[0.06] mb-5">
                                <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-[0.2em]">Visual Workflows</span>
                            </div>
                            <h2 className="text-3xl lg:text-5xl font-light tracking-tight mb-6">
                                Build once.{' '}
                                <span className="bg-gradient-to-r from-cyan-300 to-blue-300 bg-clip-text text-transparent">Run forever.</span>
                            </h2>
                            <p className="text-neutral-400 text-sm lg:text-base leading-relaxed mb-8">
                                Drag-and-drop AI nodes, connect them visually, schedule recurring runs, and publish results to Telegram — all without writing a single line of code.
                            </p>

                            {/* Workflow features */}
                            <div className="space-y-4">
                                {[
                                    { icon: '🔗', title: 'Node-Based Builder', desc: 'Connect AI text, image, video, and action nodes in any order' },
                                    { icon: '🔄', title: 'Loop & Batch', desc: 'Generate hundreds of variations with JSON multi-output' },
                                    { icon: '📅', title: 'Scheduled Runs', desc: 'Set it and forget it — workflows run on your schedule' },
                                    { icon: '📤', title: 'Auto-Publish', desc: 'Send results directly to Telegram, save to projects, or export' },
                                ].map((f, i) => (
                                    <div key={i} className="flex items-start gap-3 group">
                                        <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0 text-base group-hover:bg-cyan-500/20 transition-colors">
                                            {f.icon}
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-semibold text-white">{f.title}</h4>
                                            <p className="text-xs text-neutral-500">{f.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <a href="/app?mode=workflows" onClick={() => analytics.conversion('cta_click', { cta: 'explore_workflows', section: 'workflows' })} className="group inline-flex items-center gap-3 mt-10 px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 text-white font-bold text-sm hover:opacity-90 transition-all hover:scale-[1.02] shadow-lg shadow-cyan-500/20">
                                <span>Explore Workflows</span>
                                <svg className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                            </a>
                        </div>

                        {/* Right — Clean sequential workflow diagram */}
                        <div className="scroll-right flex-1 flex items-center justify-center overflow-hidden">
                            <div className="relative py-4">
                                {/* Title */}
                                <div className="text-center mb-5">
                                    <span className="px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[8px] text-neutral-400 font-medium">Viral Famous Carousels</span>
                                </div>

                                {/* Main horizontal flow */}
                                <div className="flex items-start gap-0">
                                    {[
                                        { name: 'List Picker', color: 'orange', dot: 'bg-orange-400', border: 'border-orange-500/30', bg: 'rgba(249,115,22,0.08)', glow: 'shadow-orange-500/5', lines: ['Dwayne Johnson', 'Leonardo DiCaprio', 'Beyonce, Drake...'], badge: 'Pick 4 random' },
                                        { name: 'AI Text', color: 'blue', dot: 'bg-blue-400', border: 'border-blue-500/30', bg: 'rgba(59,130,246,0.08)', glow: 'shadow-blue-500/5', lines: ['Gemini 2.5 Flash', 'Generate prompt...'], badge: 'Loop 2x' },
                                        { name: 'AI Image', color: 'purple', dot: 'bg-purple-400', border: 'border-purple-500/30', bg: 'rgba(168,85,247,0.08)', glow: 'shadow-purple-500/5', lines: ['Nano Banana Pro'], badge: '9:16 HD' },
                                        { name: 'Telegram', color: 'sky', dot: 'bg-sky-400', border: 'border-sky-500/30', bg: 'rgba(56,189,248,0.08)', glow: 'shadow-sky-500/5', lines: ['@channel'], badge: 'Auto-publish' },
                                    ].map((node, i, arr) => (
                                        <div key={node.name} className="flex items-center">
                                            {/* Node card */}
                                            <div className={`w-[95px] lg:w-[115px] shrink-0 rounded-xl ${node.border} overflow-hidden shadow-lg ${node.glow}`} style={{ background: `linear-gradient(to bottom, ${node.bg}, rgba(0,0,0,0.5))` }}>
                                                <div className={`px-2.5 py-2 border-b border-white/[0.06] flex items-center gap-1.5`}>
                                                    <div className={`w-2.5 h-2.5 rounded-full ${node.dot} shadow-[0_0_8px_currentColor]`} />
                                                    <span className="text-[9px] font-bold text-white tracking-wide">{node.name}</span>
                                                </div>
                                                <div className="px-2.5 py-2 space-y-0.5">
                                                    {node.lines.map((l, j) => <p key={j} className="text-[7px] text-neutral-500 truncate">{l}</p>)}
                                                    <p className={`text-[7px] text-${node.color}-400 font-bold mt-0.5`}>{node.badge}</p>
                                                </div>
                                            </div>
                                            {/* Connector arrow (except last) */}
                                            {i < arr.length - 1 && (
                                                <div className="flex items-center shrink-0 mx-1.5">
                                                    <div className={`w-6 h-[2px] bg-gradient-to-r from-${node.color}-500/40 to-${arr[i+1].color}-500/40`} />
                                                    <div className={`w-0 h-0 border-t-[4px] border-t-transparent border-b-[4px] border-b-transparent border-l-[6px] border-l-${arr[i+1].color}-500/50`} />
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                {/* Image Set — secondary input feeding into AI Image */}
                                <div className="hidden lg:flex items-start mt-2 pl-[260px]">
                                    <div className="flex flex-col items-center mr-1.5">
                                        <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[5px] border-b-pink-500/50" />
                                        <div className="w-[2px] h-3 bg-gradient-to-t from-pink-500/40 to-purple-500/30" />
                                    </div>
                                    <div className="w-[115px] rounded-xl border border-pink-500/30 overflow-hidden shadow-lg shadow-pink-500/5" style={{ background: 'linear-gradient(to bottom, rgba(236,72,153,0.08), rgba(0,0,0,0.5))' }}>
                                        <div className="px-2.5 py-2 border-b border-white/[0.06] flex items-center gap-1.5">
                                            <div className="w-2.5 h-2.5 rounded-full bg-pink-400 shadow-[0_0_8px_currentColor]" />
                                            <span className="text-[9px] font-bold text-white tracking-wide">Image Set</span>
                                        </div>
                                        <div className="px-2.5 py-2">
                                            <div className="grid grid-cols-3 gap-0.5">
                                                {[1,2,3].map(k => <div key={k} className="aspect-square rounded bg-white/[0.05] border border-white/[0.08]" />)}
                                            </div>
                                            <p className="text-[7px] text-pink-400 font-bold mt-1">Clothing refs</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Glow */}
                                <div className="absolute inset-0 -z-10 bg-gradient-to-br from-cyan-500/[0.04] to-purple-500/[0.04] rounded-3xl blur-3xl scale-110" />
                            </div>
                        </div>
                    </div>
                </div>
            </section>


            {/* ═══════════════════════════════════════════════════════════
                DESIGN AGENT — Your AI Graphic Designer
                ═══════════════════════════════════════════════════════════ */}
            <section
                data-section="design-agent"
                ref={designAgent.ref}
                className={`scroll-section relative z-10 px-4 lg:px-16 py-14 lg:py-24 overflow-hidden ${designAgent.isVisible ? 'in-view' : ''}`}
            >
                <div className="absolute top-1/3 left-0 w-[500px] h-[500px] bg-violet-600/[0.04] rounded-full blur-[150px] pointer-events-none" />

                <div className="max-w-7xl mx-auto relative z-10">
                    <div className="flex flex-col-reverse lg:flex-row items-center gap-10 lg:gap-16">
                        {/* Left — MetallicPaint logo + BounceCards showcase */}
                        <div className="scroll-left flex-1 flex flex-col items-center justify-center gap-4">
                            {/* Floating MetallicPaint FlyPic logo */}
                            <div className="w-[160px] h-[160px] lg:w-[180px] lg:h-[180px] animate-float-slow">
                                <MetallicPaint
                                    imageSrc="/flypic-logo.svg"
                                    seed={42}
                                    scale={4}
                                    patternSharpness={1}
                                    noiseScale={0.5}
                                    speed={0.3}
                                    liquid={0.75}
                                    mouseAnimation={false}
                                    brightness={2}
                                    contrast={0.5}
                                    refraction={0.01}
                                    blur={0.015}
                                    chromaticSpread={2}
                                    fresnel={1}
                                    angle={0}
                                    waveAmplitude={1}
                                    distortion={1}
                                    contour={0.2}
                                    lightColor="#ffffff"
                                    darkColor="#000000"
                                    tintColor="#c084fc"
                                />
                            </div>
                            <BounceCards
                                images={[
                                    'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091048976.png',
                                    'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776000406218.png',
                                    'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776090999578.png',
                                    'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091037554.png',
                                    'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091018379.png',
                                ]}
                                containerWidth={340}
                                containerHeight={300}
                                animationDelay={0.6}
                                animationStagger={0.08}
                                easeType="elastic.out(1, 0.5)"
                                transformStyles={[
                                    'rotate(5deg) translate(-150px)',
                                    'rotate(0deg) translate(-70px)',
                                    'rotate(-5deg)',
                                    'rotate(5deg) translate(70px)',
                                    'rotate(-5deg) translate(150px)',
                                ]}
                                enableHover
                                inView={designAgent.isVisible}
                            />
                        </div>

                        {/* Right — Copy */}
                        <div className="scroll-right flex-1 max-w-xl">
                            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-violet-500/20 bg-violet-500/[0.06] mb-5">
                                <span className="text-[10px] font-bold text-violet-400 uppercase tracking-[0.2em]">AI Design Agent</span>
                            </div>
                            <h2 className="text-3xl lg:text-5xl font-light tracking-tight mb-6">
                                Your personal{' '}
                                <span className="bg-gradient-to-r from-violet-300 to-fuchsia-300 bg-clip-text text-transparent">graphic designer.</span>
                            </h2>
                            <p className="text-neutral-400 text-sm lg:text-base leading-relaxed mb-8">
                                Chat with an AI that knows your brand. It generates images, reverse-engineers styles, saves to your library, and learns your aesthetic over time.
                            </p>

                            <div className="space-y-4">
                                {[
                                    { icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>, title: 'Natural Conversation', desc: 'Just describe what you want — the agent handles prompts, models, and settings' },
                                    { icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>, title: 'Reverse Engineer Any Image', desc: 'Upload a reference and get the exact prompt, style, and composition' },
                                    { icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>, title: 'Brand Memory', desc: 'Your agent learns your colors, fonts, and aesthetic from every conversation' },
                                    { icon: <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>, title: 'Project Management', desc: 'Save images to projects, organize by campaign, export anywhere' },
                                ].map((f, i) => (
                                    <div key={i} className="flex items-start gap-3 group">
                                        <div className="w-9 h-9 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center shrink-0 text-violet-400 group-hover:bg-violet-500/20 group-hover:text-violet-300 transition-colors">
                                            {f.icon}
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-semibold text-white">{f.title}</h4>
                                            <p className="text-xs text-neutral-500">{f.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <a href="/app?mode=design-agent" onClick={() => analytics.conversion('cta_click', { cta: 'meet_your_agent', section: 'design_agent' })} className="glass-cta group inline-flex items-center gap-3 mt-10 px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-bold text-sm transition-all">
                                <span>Meet Your Agent</span>
                                <svg className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                            </a>
                        </div>
                    </div>
                </div>
            </section>

            {/* ═══════════════════════════════════════════════════════════
                COMMUNITY GALLERY — Real creations from users
                ═══════════════════════════════════════════════════════════ */}
            <LandingGallery />

            {/* ═══════════════════════════════════════════════════════════
                PRICING PLANS
                ═══════════════════════════════════════════════════════════ */}
            <section
                data-section="pricing"
                ref={models.ref}
                className={`scroll-section relative z-10 px-4 lg:px-16 py-14 lg:py-24 ${models.isVisible ? 'in-view' : ''}`}
            >
                <LandingPricing />
            </section>

            {/* ═══════════════════════════════════════════════════════════
                SECTION 5: CTA
                ═══════════════════════════════════════════════════════════ */}
            <section
                data-section="final-cta"
                ref={cta.ref}
                className={`scroll-section relative z-10 px-6 lg:px-16 py-32 ${cta.isVisible ? 'in-view' : ''}`}
            >
                <div className="scroll-clip max-w-3xl mx-auto text-center">
                    <h2
                        className="text-3xl lg:text-6xl font-light tracking-tight mb-6"
                        style={{ lineHeight: 1.1 }}
                    >
                        Ready to create{' '}
                        <span className="bg-gradient-to-r from-violet-300 via-fuchsia-300 to-pink-300 bg-clip-text text-transparent">
                            something extraordinary
                        </span>
                        ?
                    </h2>
                    <p className="text-neutral-500 mb-10 text-sm lg:text-base max-w-md mx-auto">
                        Start free with your own AI keys. No credit card required. Generate your first image in under 30 seconds.
                    </p>
                    <div className="flex items-center justify-center gap-4">
                        <Link
                            href="/sign-up"
                            onClick={() => analytics.conversion('cta_click', { cta: 'start_creating', section: 'footer_cta' })}
                            className="glass-cta group inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-sm font-medium text-white transition-all duration-300"
                        >
                            Start creating
                            <IconArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                        <Link
                            href="/sign-in"
                            onClick={() => analytics.track('cta_click', { cta: 'sign_in', section: 'footer_cta' }, 'conversion')}
                            className="px-8 py-3.5 rounded-full border border-white/[0.08] hover:border-white/[0.15] text-sm font-medium text-neutral-400 hover:text-white transition-all duration-300"
                        >
                            Sign in
                        </Link>
                    </div>
                </div>
            </section>

            {/* ═══ Footer ═══ */}
            <footer className="relative z-10 border-t border-white/[0.04] px-8 lg:px-16 py-8">
                <div className="max-w-6xl mx-auto flex flex-col gap-6">
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-2">
                            <FlyPicLogo size={28} gradient="from-violet-500 to-purple-600" />
                            <span className="text-xs text-neutral-600">Flypic &mdash; Generate anything on the fly</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-neutral-500">
                            <Link href="/download" className="hover:text-white transition-colors">Download Desktop</Link>
                            <Link href="/legal/terms" className="hover:text-white transition-colors">Terms</Link>
                            <Link href="/legal/privacy" className="hover:text-white transition-colors">Privacy</Link>
                            <Link href="/legal/acceptable-use" className="hover:text-white transition-colors">Acceptable Use</Link>
                            <Link href="/legal/cookies" className="hover:text-white transition-colors">Cookies</Link>
                            <Link href="/legal/dmca" className="hover:text-white transition-colors">DMCA</Link>
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-4 border-t border-white/[0.03]">
                        <span className="text-[11px] text-neutral-700">Built with AI</span>
                        <span className="text-[11px] text-neutral-700">&copy; {new Date().getFullYear()} FlyPic. All rights reserved.</span>
                    </div>
                </div>
            </footer>

            </div>{/* end below-dock wrapper */}

            {/* Conversion Popups */}
            <ConversionPopups onLaunch={() => router.push('/sign-up')} />
        </div>
    );
}

// ── Halftone dot overlay with mouse warp effect ──────────────

function HalftoneOverlay() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const mouse = useRef({ x: -9999, y: -9999 });
    const smoothMouse = useRef({ x: -9999, y: -9999 });
    const raf = useRef(0);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        const spacing = 14;
        const baseRadius = 1.3;
        const warpRadius = 220;
        const warpStrength = 35;
        const lerp = 0.25;

        let w = 0, h = 0;

        function resize() {
            w = window.innerWidth;
            h = window.innerHeight;
            canvas!.width = w * dpr;
            canvas!.height = h * dpr;
            canvas!.style.width = `${w}px`;
            canvas!.style.height = `${h}px`;
        }

        function draw() {
            raf.current = requestAnimationFrame(draw);

            smoothMouse.current.x += (mouse.current.x - smoothMouse.current.x) * lerp;
            smoothMouse.current.y += (mouse.current.y - smoothMouse.current.y) * lerp;
            const mx = smoothMouse.current.x;
            const my = smoothMouse.current.y;

            ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx!.clearRect(0, 0, w, h);

            const cols = Math.ceil(w / spacing) + 1;
            const rows = Math.ceil(h / spacing) + 1;

            for (let row = 0; row < rows; row++) {
                for (let col = 0; col < cols; col++) {
                    let x = col * spacing;
                    let y = row * spacing;

                    const dx = x - mx;
                    const dy = y - my;
                    const dist = Math.sqrt(dx * dx + dy * dy);

                    let dotRadius = baseRadius;

                    if (dist < warpRadius) {
                        const factor = 1 - dist / warpRadius;
                        const ease = factor * factor;
                        const pushX = (dx / (dist || 1)) * warpStrength * ease;
                        const pushY = (dy / (dist || 1)) * warpStrength * ease;
                        x += pushX;
                        y += pushY;
                        dotRadius = baseRadius + 1.5 * ease;
                    }

                    ctx!.beginPath();
                    ctx!.arc(x, y, dotRadius, 0, Math.PI * 2);
                    ctx!.fillStyle = `rgba(255, 255, 255, 0.045)`;
                    ctx!.fill();
                }
            }
        }

        function onMouseMove(e: MouseEvent) {
            mouse.current.x = e.clientX;
            mouse.current.y = e.clientY;
        }

        function onMouseLeave() {
            mouse.current.x = -9999;
            mouse.current.y = -9999;
        }

        resize();
        window.addEventListener('resize', resize);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseleave', onMouseLeave);
        raf.current = requestAnimationFrame(draw);

        return () => {
            cancelAnimationFrame(raf.current);
            window.removeEventListener('resize', resize);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseleave', onMouseLeave);
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            className="absolute inset-0 pointer-events-none"
            style={{ zIndex: 1 }}
        />
    );
}
