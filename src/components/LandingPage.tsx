'use client';

import React, { useState, useEffect } from 'react';
import { ArrowRight, Play, Aperture, Layers, Clapperboard, Sparkles, Zap, Check, MousePointer2, Clock, Workflow, Timer, TrendingUp, Calendar, Bolt, RefreshCw, Target, Rocket, Eye, Heart, Users, Video, Menu, X } from 'lucide-react';
import { Button } from './ui/Button';
import { AnimatedGallery } from './AnimatedGallery';
import { CommunityFeed } from './CommunityFeed';
import LiquidEther from './LiquidEther';
import StarBorder from './StarBorder';
import CardSwap, { Card } from './CardSwap';
import ConversionPopups from './ConversionPopups';
import { analytics } from '@/lib/analytics';
import { PLAN_PRICES } from '@/lib/plans/features';
import { PLAN_DESCRIPTIONS, planFeatureList as planBullets } from '@/lib/plans/catalog';

interface LandingPageProps {
    onLaunch: () => void;
    onSignIn?: () => void;
    isSignedIn?: boolean;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onLaunch, onSignIn, isSignedIn }) => {
    const [heroImage, setHeroImage] = useState<string>("https://images.unsplash.com/photo-1625120673368-842771ca26b6?q=80&w=2400&auto=format&fit=crop");
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    // Tracked CTA wrapper
    const trackAndLaunch = (ctaName: string, section: string) => {
        analytics.conversion('cta_click', { cta: ctaName, section, page: 'landing' });
        onLaunch();
    };
    const trackAndSignIn = (ctaName: string) => {
        analytics.track('signin_click', { cta: ctaName, page: 'landing' }, 'conversion');
        (onSignIn || onLaunch)();
    };

    // Track section visibility
    useEffect(() => {
        if (typeof IntersectionObserver === 'undefined') return;
        const sections = document.querySelectorAll('[id]');
        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        analytics.track('section_viewed', { section: entry.target.id, page: 'landing' }, 'conversion');
                    }
                });
            },
            { threshold: 0.3 }
        );
        sections.forEach(s => observer.observe(s));
        return () => observer.disconnect();
    }, []);
    const [timelineImages, setTimelineImages] = useState<string[]>([]);

    useEffect(() => {
        const fetchImages = async () => {
            try {
                const res = await fetch('/api/gallery');
                const data = await res.json();
                if (data.images && data.images.length > 0) {
                    const randomImage = data.images[Math.floor(Math.random() * data.images.length)];
                    setHeroImage(randomImage);
                    // Pick 4 random images for timeline
                    const shuffled = [...data.images].sort(() => 0.5 - Math.random());
                    setTimelineImages(shuffled.slice(0, 4));
                }
            } catch (error) {
                console.error("Failed to fetch hero image", error);
            }
        };
        fetchImages();
    }, []);

    return (
        <div className="h-screen w-full overflow-y-auto overflow-x-hidden bg-[#050505] text-neutral-300 font-sans scroll-smooth selection:bg-accent-500/30 selection:text-accent-400 relative">
            {/* Liquid Ether Background */}
            <div className="fixed inset-0 z-0 pointer-events-none">
                <LiquidEther
                    colors={['#5227FF', '#FF9FFC', '#B19EEF']}
                    mouseForce={25}
                    cursorSize={120}
                    autoDemo={true}
                    autoSpeed={0.4}
                    autoIntensity={2.5}
                />
            </div>

            {/* --- NAV --- */}
            <nav className="fixed top-0 w-full z-50 border-b border-white/10 bg-black/20 backdrop-blur-3xl shadow-2xl shadow-black/40">
                <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 lg:h-24 flex items-center justify-between">
                    {/* Logo Section */}
                    <div
                        className="flex items-center gap-4 group cursor-pointer relative"
                        onClick={onLaunch}
                    >
                        {/* Logo with glow effect */}
                        <div className="relative w-12 h-12 sm:w-16 sm:h-16 lg:w-20 lg:h-20 rounded-xl overflow-hidden p-1 shadow-lg shadow-purple-500/20 transition-all duration-300 group-hover:shadow-purple-500/40 group-hover:scale-105">
                            <img
                                src="https://i.ibb.co/ch8zNPYR/logo2-transparent2.png"
                                alt="FlyPic Logo"
                                className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-110"
                            />
                            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-blue-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                        </div>

                        {/* Brand Name */}
                        <div className="flex flex-col">
                            <span className="font-bold text-white tracking-tight text-lg sm:text-xl lg:text-2xl leading-none group-hover:text-transparent group-hover:bg-clip-text group-hover:bg-gradient-to-r group-hover:from-purple-400 group-hover:to-blue-400 transition-all duration-300">
                                FlyPic
                            </span>
                            <span className="text-[9px] sm:text-[10px] text-neutral-500 font-medium tracking-wider uppercase">
                                Studio
                            </span>
                        </div>

                        {/* Subtle animated line */}
                        <div className="absolute -bottom-1 left-0 h-[2px] w-0 bg-gradient-to-r from-purple-500 to-blue-500 group-hover:w-full transition-all duration-500 ease-out"></div>
                    </div>

                    {/* Navigation Links */}
                    <div className="hidden lg:flex items-center gap-12 text-sm font-medium">
                        <a
                            href="#engine"
                            className="relative text-neutral-400 hover:text-white transition-colors duration-300 py-2 group/link"
                        >
                            <span className="relative z-10">Engine</span>
                            <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gradient-to-r from-purple-500 to-pink-500 group-hover/link:w-full transition-all duration-300"></div>
                        </a>
                        <a
                            href="#workflow"
                            className="relative text-neutral-400 hover:text-white transition-colors duration-300 py-2 group/link"
                        >
                            <span className="relative z-10">Studio</span>
                            <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gradient-to-r from-purple-500 to-pink-500 group-hover/link:w-full transition-all duration-300"></div>
                        </a>
                        <a
                            href="#automation"
                            className="relative text-neutral-400 hover:text-white transition-colors duration-300 py-2 group/link"
                        >
                            <span className="relative z-10">Automation</span>
                            <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gradient-to-r from-purple-500 to-pink-500 group-hover/link:w-full transition-all duration-300"></div>
                        </a>
                        <a
                            href="#gallery"
                            className="relative text-neutral-400 hover:text-white transition-colors duration-300 py-2 group/link"
                        >
                            <span className="relative z-10">Showcase</span>
                            <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gradient-to-r from-purple-500 to-pink-500 group-hover/link:w-full transition-all duration-300"></div>
                        </a>
                        <a
                            href="#pricing"
                            className="relative text-neutral-400 hover:text-white transition-colors duration-300 py-2 group/link"
                        >
                            <span className="relative z-10">Pricing</span>
                            <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gradient-to-r from-purple-500 to-pink-500 group-hover/link:w-full transition-all duration-300"></div>
                        </a>
                        <a
                            href="https://t.me/+k5-ekO56RNtiZDEx"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="relative text-neutral-400 hover:text-white transition-colors duration-300 py-2 group/link"
                        >
                            <span className="relative z-10">Help</span>
                            <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gradient-to-r from-purple-500 to-pink-500 group-hover/link:w-full transition-all duration-300"></div>
                        </a>
                    </div>

                    {/* Mobile Menu Button */}
                    <button
                        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                        className="lg:hidden p-2.5 rounded-xl bg-white/5 border border-white/10 text-white/70 hover:text-white hover:bg-white/10 transition-all"
                        aria-label="Toggle menu"
                    >
                        {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                    </button>

                    {/* CTA Buttons */}
                    <div className="flex items-center gap-2 sm:gap-4">
                        {isSignedIn ? (
                            <StarBorder
                                as="div"
                                color="rgba(139, 92, 246, 0.9)"
                                speed="5s"
                                thickness={1}
                            >
                                <Button
                                    onClick={onLaunch}
                                    size="md"
                                    className="px-5 sm:px-8 font-semibold hover:scale-105 transition-all shadow-[0_0_30px_-10px_rgba(139,92,246,0.6)] hover:shadow-[0_0_40px_-10px_rgba(139,92,246,0.8)]"
                                >
                                    <Sparkles className="w-4 h-4 mr-2" />
                                    <span className="hidden sm:inline">Go to Studio</span><span className="sm:hidden">Studio</span>
                                </Button>
                            </StarBorder>
                        ) : (
                            <>
                                <button
                                    className="hidden md:block text-sm font-semibold text-neutral-300 hover:text-white transition-all duration-300 px-6 py-2.5 rounded-lg hover:bg-white/5 border border-transparent hover:border-white/10"
                                    onClick={onSignIn || onLaunch}
                                >
                                    Sign In
                                </button>
                                <StarBorder
                                    as="div"
                                    color="rgba(139, 92, 246, 0.9)"
                                    speed="5s"
                                    thickness={1}
                                >
                                    <Button
                                        onClick={onLaunch}
                                        size="md"
                                        className="px-5 sm:px-8 font-semibold hover:scale-105 transition-all shadow-[0_0_30px_-10px_rgba(139,92,246,0.6)] hover:shadow-[0_0_40px_-10px_rgba(139,92,246,0.8)]"
                                    >
                                        <Sparkles className="w-4 h-4 mr-2" />
                                        <span className="hidden sm:inline">Start Creating</span><span className="sm:hidden">Create</span>
                                    </Button>
                                </StarBorder>
                            </>
                        )}
                    </div>
                </div>

                {/* Mobile Navigation Dropdown */}
                {mobileMenuOpen && (
                    <div className="lg:hidden border-t border-white/10 bg-black/80 backdrop-blur-2xl">
                        <div className="px-4 py-4 flex flex-col gap-1">
                            {['Engine', 'Studio', 'Automation', 'Showcase', 'Pricing', 'Help'].map((label) => (
                                <a
                                    key={label}
                                    href={label === 'Help' ? 'https://t.me/+k5-ekO56RNtiZDEx' : `#${label.toLowerCase() === 'studio' ? 'workflow' : label.toLowerCase() === 'showcase' ? 'gallery' : label.toLowerCase()}`}
                                    {...(label === 'Help' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="px-4 py-3 rounded-xl text-sm font-medium text-neutral-300 hover:text-white hover:bg-white/5 transition-all"
                                >
                                    {label}
                                </a>
                            ))}
                            {!isSignedIn && (
                                <button
                                    onClick={() => { setMobileMenuOpen(false); onSignIn ? onSignIn() : onLaunch(); }}
                                    className="mt-2 px-4 py-3 rounded-xl text-sm font-semibold text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-all text-left"
                                >
                                    Sign In
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </nav>

            {/* --- HERO --- */}
            <section className="relative pt-28 sm:pt-36 lg:pt-52 pb-16 sm:pb-24 lg:pb-32 px-4 sm:px-6 overflow-hidden z-10">
                {/* Ambient Light Background */}
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-white/[0.03] rounded-full blur-[120px] pointer-events-none" />
                <div className="absolute top-[20%] left-[20%] w-[400px] h-[400px] bg-accent-500/[0.05] rounded-full blur-[100px] pointer-events-none animate-pulse-slow" />

                <div className="max-w-6xl mx-auto relative">
                    <div className="text-center max-w-4xl mx-auto">
                        <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-8xl font-bold tracking-tighter leading-[0.95] mb-6 sm:mb-8 animate-fade-in-up" style={{ animationDelay: '0.1s' }}>
                            <span className="text-white">All Of Your AI Needs</span> <br />
                            <span className="text-transparent bg-clip-text bg-gradient-to-br from-purple-400 via-purple-500 to-purple-700 animate-gradient">On The Fly</span>
                        </h1>

                        <p className="text-base sm:text-lg lg:text-xl text-neutral-400 max-w-2xl mx-auto mb-8 sm:mb-12 leading-relaxed font-light animate-fade-in-up px-2" style={{ animationDelay: '0.2s' }}>
                            A professional grade generative workspace. Engineered for filmmakers and designers who require precision, photorealism, and temporal consistency.
                        </p>

                        <div
                            className="flex flex-col sm:flex-row items-center justify-center gap-6 animate-fade-in-up"
                            style={{ animationDelay: '0.3s' }}
                        >
                            <StarBorder
                                as="div"
                                color="rgba(59, 130, 246, 0.9)"
                                speed="5s"
                                thickness={2}
                            >
                                <Button
                                    onClick={onLaunch}
                                    size="lg"
                                    className="h-12 sm:h-14 lg:h-16 px-8 sm:px-10 lg:px-12 text-base sm:text-lg font-semibold border-0 shadow-[0_0_40px_-10px_rgba(59,130,246,0.7)]"
                                >
                                    {isSignedIn ? 'Go to Studio' : 'Launch Studio'}
                                </Button>
                            </StarBorder>
                        </div>
                    </div>

                    {/* Hero Visual - Abstract UI Stack */}
                    <div className="mt-12 sm:mt-16 lg:mt-24 relative animate-fade-in-up" style={{ animationDelay: '0.5s' }}>
                        <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-transparent to-transparent z-20 h-40 bottom-0 top-auto w-full"></div>

                        <div className="relative z-10 flex justify-center perspective-[2000px]">
                            <StarBorder
                                as="div"
                                color="rgba(139, 92, 246, 0.7)"
                                speed="8s"
                                thickness={2}
                                className="relative w-full max-w-5xl rounded-xl"
                            >
                                <div className="relative w-full aspect-[16/9] bg-black/50 backdrop-blur-3xl rounded-xl border border-white/10 shadow-[0_20px_80px_-20px_rgba(139,92,246,0.3)] overflow-hidden transform rotateX(2deg) group transition-all duration-1000 hover:rotateX(0deg) hover:shadow-[0_30px_100px_-20px_rgba(139,92,246,0.5)]">
                                {/* UI Header */}
                                <div className="h-12 bg-black/30 backdrop-blur-xl border-b border-white/10 flex items-center px-6 justify-between">
                                    <div className="flex gap-2">
                                        <div className="w-3 h-3 rounded-full bg-white/20"></div>
                                        <div className="w-3 h-3 rounded-full bg-white/20"></div>
                                    </div>
                                    <div className="font-mono text-xs text-neutral-600">PROJ_001.NANO</div>
                                </div>

                                {/* UI Body */}
                                <div className="flex h-full">
                                    {/* Left Tool Mockup */}
                                    <div className="w-20 border-r border-white/10 bg-black/20 backdrop-blur-xl py-6 flex flex-col items-center gap-6">
                                        <div className="w-10 h-10 rounded bg-accent-500 text-black flex items-center justify-center shadow-lg shadow-accent-500/40"><Aperture className="w-6 h-6" /></div>
                                        <div className="w-10 h-10 rounded bg-white/10 backdrop-blur-sm"></div>
                                        <div className="w-10 h-10 rounded bg-white/10 backdrop-blur-sm"></div>
                                    </div>

                                    {/* Canvas Mockup with Real Image */}
                                    <div className="flex-grow relative overflow-hidden flex items-center justify-center bg-black/30">
                                        <div className="absolute inset-0 opacity-50 group-hover:opacity-70 transition-opacity duration-700">
                                            <img
                                                src={heroImage}
                                                className="w-full h-full object-cover blur-[2px] group-hover:blur-0 transition-all duration-700 scale-105"
                                                alt="Render Preview"
                                            />
                                        </div>

                                        {/* Viewport Overlay UI */}
                                        <div className="absolute inset-8 border border-white/10 rounded-lg pointer-events-none">
                                            <div className="absolute top-4 left-4 text-[10px] font-mono text-accent-500">CAM_01 // 85MM // F1.2</div>
                                            <div className="absolute bottom-4 right-4 text-[10px] font-mono text-neutral-500">RENDER_TIME: 0.4s</div>

                                            {/* Center Focus Reticle */}
                                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 border border-white/30 rounded-full flex items-center justify-center opacity-50">
                                                <div className="w-1 h-1 bg-white rounded-full"></div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right Properties Mockup */}
                                    <div className="w-80 border-l border-white/10 bg-black/20 backdrop-blur-xl p-6 space-y-4 hidden md:block">
                                        <div className="h-4 bg-white/20 backdrop-blur-sm rounded w-1/3"></div>
                                        <div className="h-32 bg-white/5 backdrop-blur-md rounded border border-white/10 p-4 font-mono text-[10px] text-neutral-600 leading-relaxed shadow-inner">
                                            PROMPT_MATRIX_LOADED...<br />
                                            Injecting_Lens_Data...<br />
                                            Calculating_Light_Bounces...<br />
                                            <span className="text-accent-500">Render_Complete</span>
                                        </div>
                                        <div className="space-y-2 pt-4">
                                            <div className="h-2 bg-white/10 rounded-full w-full overflow-hidden">
                                                <div className="h-full w-3/4 bg-accent-500"></div>
                                            </div>
                                            <div className="flex justify-between text-[10px] text-neutral-500 font-mono">
                                                <span>EXPOSURE</span>
                                                <span>+0.4</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                </div>
                            </StarBorder>
                        </div>
                    </div>
                </div>
            </section>

            {/* --- BENTO GRID --- */}
            <section id="workflow" className="py-16 sm:py-24 lg:py-32 px-4 sm:px-6 bg-transparent border-t border-white/5 relative z-10">
                <div className="max-w-7xl mx-auto">
                    <div className="mb-10 sm:mb-14 lg:mb-20 max-w-3xl">
                        <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-white tracking-tighter mb-6">Orchestrate your vision.</h2>
                        <p className="text-lg text-neutral-400 font-light">Most tools are toys. FlyPic is a workflow. Designed to move from concept to storyboard to final render without leaving the interface.</p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 grid-rows-[auto] md:grid-rows-[400px_400px] gap-4 sm:gap-6">

                        {/* Card 1: The Engine (Large, Span 2) */}
                        <StarBorder
                            as="div"
                            color="rgba(139, 92, 246, 0.6)"
                            speed="6s"
                            thickness={1}
                            className="md:col-span-2 rounded-xl"
                        >
                            <div className="bg-black/40 backdrop-blur-3xl rounded-xl border border-white/10 p-5 sm:p-7 lg:p-10 relative overflow-hidden group hover:border-purple-500/50 hover:shadow-[0_20px_60px_-20px_rgba(139,92,246,0.4)] transition-all h-full">
                            <div className="relative z-10 h-full flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center gap-3 mb-4">
                                        <div className="p-2 bg-accent-500/10 rounded text-accent-500"><Zap className="w-5 h-5" /></div>
                                        <span className="font-mono text-xs text-accent-500 tracking-widest uppercase">Nano Banana Engine</span>
                                    </div>
                                    <h3 className="text-3xl font-bold text-white mb-2">Hyper-Realism Standard</h3>
                                    <p className="text-neutral-400 max-w-md">We don't just pass your prompt. We enhance it with 35mm lens data, volumetric lighting physics, and film stock emulation.</p>
                                </div>

                                {/* Interactive Terminal Visualization */}
                                <div className="w-full h-40 bg-black/50 backdrop-blur-xl rounded border border-white/20 p-4 font-mono text-xs relative overflow-hidden shadow-inner">
                                    <div className="absolute top-0 left-0 w-full h-1 bg-accent-500 shadow-[0_0_20px_rgba(245,158,11,0.7)]"></div>
                                    <div className="space-y-1 opacity-70">
                                        <div className="text-neutral-500">$ system.inject(lens_profile='85mm_f1.8')</div>
                                        <div className="text-neutral-500">$ system.inject(film_stock='kodak_portra_400')</div>
                                        <div className="text-white"><span className="text-green-500">✓</span> Context Window Expanded</div>
                                        <div className="text-white"><span className="text-green-500">✓</span> Temporal Consistency Check: PASS</div>
                                        <div className="text-accent-500 animate-pulse">_ Generating Frame...</div>
                                    </div>
                                </div>
                            </div>
                            {/* Background Gradient */}
                            <div className="absolute top-0 right-0 w-2/3 h-full bg-gradient-to-l from-neutral-900/50 to-transparent pointer-events-none"></div>
                            </div>
                        </StarBorder>

                        {/* Card 2: Precision Editing (Span 1) */}
                        <StarBorder
                            as="div"
                            color="rgba(99, 102, 241, 0.6)"
                            speed="6s"
                            thickness={1}
                            className="rounded-xl"
                        >
                            <div className="bg-black/40 backdrop-blur-3xl rounded-xl border border-white/10 p-8 relative overflow-hidden group hover:border-indigo-500/50 hover:shadow-[0_20px_60px_-20px_rgba(99,102,241,0.4)] transition-all flex flex-col justify-between h-full">
                            <div>
                                <div className="w-10 h-10 bg-white/10 backdrop-blur-sm rounded flex items-center justify-center mb-6 text-white"><MousePointer2 className="w-5 h-5" /></div>
                                <h3 className="text-2xl font-bold text-white mb-2">Precision Edit</h3>
                                <p className="text-sm text-neutral-400">Change specific pixels. Keep the rest.</p>
                            </div>
                            <div className="mt-6 relative h-32 bg-black/40 backdrop-blur-md rounded border border-white/10 overflow-hidden shadow-inner">
                                <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-indigo-500/20 via-black to-black"></div>
                                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] font-mono text-white border border-white/20 px-2 py-1 rounded bg-black/50 backdrop-blur">
                                    MASK_DETECTED
                                </div>
                                <div className="absolute bottom-0 left-0 w-full h-1 bg-white/20">
                                    <div className="w-1/2 h-full bg-white"></div>
                                </div>
                            </div>
                            </div>
                        </StarBorder>

                        {/* Card 3: Storyboard (Span 3 - Full Width Bottom) */}
                        <StarBorder
                            as="div"
                            color="rgba(236, 72, 153, 0.6)"
                            speed="6s"
                            thickness={1}
                            className="md:col-span-3 rounded-xl"
                        >
                            <div className="bg-black/40 backdrop-blur-3xl rounded-xl border border-white/10 p-10 relative overflow-hidden group hover:border-pink-500/50 hover:shadow-[0_20px_60px_-20px_rgba(236,72,153,0.4)] transition-all flex flex-col md:flex-row gap-10 items-center h-full">
                            <div className="md:w-1/3">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="p-2 bg-white/10 rounded text-white"><Clapperboard className="w-5 h-5" /></div>
                                    <span className="font-mono text-xs text-neutral-500 tracking-widest uppercase">Director Mode</span>
                                </div>
                                <h3 className="text-3xl font-bold text-white mb-4">Timeline-Based Generation</h3>
                                <p className="text-neutral-400 mb-6">
                                    Build sequences, not just shots. Our timeline maintains character consistency and lighting across multiple generated frames automatically.
                                </p>
                                <Button
                                    variant="outline"
                                    className="text-xs border-white/20 hover:border-accent-500 hover:bg-accent-500/10 hover:text-white"
                                >
                                    Explore Workflow
                                </Button>
                            </div>

                            {/* Timeline Visualization */}
                            <div className="flex-grow w-full h-48 bg-black/40 backdrop-blur-xl rounded border border-white/10 relative overflow-hidden flex items-center px-4 shadow-inner">
                                {/* Track Lines */}
                                <div className="absolute top-4 left-0 w-full h-px bg-white/5"></div>
                                <div className="absolute bottom-4 left-0 w-full h-px bg-white/5"></div>

                                {/* Clips */}
                                <div className="flex gap-2 w-full">
                                    {[1, 2, 3, 4].map((i) => (
                                        <div key={i} className="h-24 rounded bg-black/40 backdrop-blur-md border border-white/20 relative overflow-hidden group/clip cursor-pointer hover:border-accent-500/80 hover:shadow-[0_0_20px_-5px_rgba(245,158,11,0.4)] transition-all" style={{ width: `${25}%` }}>
                                            {timelineImages[i - 1] && (
                                                <img
                                                    src={timelineImages[i - 1]}
                                                    alt={`Scene ${i}`}
                                                    className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover/clip:opacity-80 transition-opacity"
                                                />
                                            )}
                                            <div className="absolute top-2 left-2 text-[8px] font-mono text-neutral-300 bg-black/50 px-1 rounded z-10">SCENE_0{i}</div>
                                            <div className="absolute bottom-0 left-0 w-full h-1 bg-accent-500 opacity-0 group-hover/clip:opacity-100 transition-opacity z-10"></div>
                                            {/* Abstract Waveform */}
                                            <div className="absolute bottom-4 left-0 w-full h-4 flex items-end gap-0.5 px-2 opacity-30 z-10">
                                                {Array.from({ length: 20 }).map((_, j) => (
                                                    <div key={j} className="w-1 bg-white" style={{ height: `${Math.random() * 100}%` }}></div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Playhead */}
                                <div className="absolute top-0 left-1/3 w-px h-full bg-red-500 z-20">
                                    <div className="absolute top-0 -translate-x-1/2 text-red-500"><div className="w-3 h-3 rotate-45 bg-red-500 transform -translate-y-1/2"></div></div>
                                </div>
                            </div>
                            </div>
                        </StarBorder>

                    </div>
                </div>
            </section>

            {/* --- GALLERY (IMAGES) --- */}
            {/* --- GALLERY (IMAGES) --- */}
            <section id="gallery" className="relative h-[70vh] sm:h-[80vh] lg:h-screen max-h-[900px] flex flex-col justify-center px-4 sm:px-6 bg-transparent overflow-hidden border-t border-white/5 z-10">
                {/* Ambient Background */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-[1000px] h-[500px] bg-indigo-500/05 blur-[120px] rounded-full -z-10 pointer-events-none" />

                <div className="max-w-[1800px] mx-auto w-full h-full flex flex-col pt-12 pb-8">
                    <div className="mb-0 relative flex-shrink-0">
                        <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-white tracking-tighter mb-4">
                            Made with <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-purple-400">FlyPic</span>.
                        </h2>
                        <p className="text-lg text-neutral-400 font-light max-w-2xl leading-relaxed mb-6">
                            A live feed of creations generated by our community. Pure generation, no post-processing.
                        </p>
                    </div>

                    <div className="relative flex-grow overflow-hidden mask-linear-fade">
                        {/* We use a mask or gradient to fade out bottom */}
                        <div className="absolute bottom-0 left-0 w-full h-20 bg-gradient-to-t from-[#050505] to-transparent z-10 pointer-events-none" />
                        <CommunityFeed variant="landing" />
                    </div>

                    <div className="mt-8 text-center relative z-20 flex-shrink-0">
                        <Button
                            onClick={onLaunch}
                            variant="outline"
                            className="border-white/10 text-neutral-300 hover:text-white hover:bg-white/5 hover:border-white/20"
                        >
                            View Full Gallery
                        </Button>
                    </div>
                </div>
            </section>

            {/* --- WORKFLOW AUTOMATION SECTION --- */}
            <section id="automation" className="py-16 sm:py-24 lg:py-32 px-4 sm:px-6 bg-transparent border-t border-white/5 relative z-10 overflow-hidden">
                {/* Background Effects */}
                <div className="absolute top-1/2 left-0 w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] lg:w-[600px] lg:h-[600px] bg-purple-500/[0.03] rounded-full blur-[150px] -translate-y-1/2 -translate-x-1/2 pointer-events-none" />
                <div className="absolute top-1/4 right-0 w-[200px] h-[200px] sm:w-[300px] sm:h-[300px] lg:w-[400px] lg:h-[400px] bg-accent-500/[0.03] rounded-full blur-[120px] translate-x-1/2 pointer-events-none" />

                {/* Diagonal Accent Lines */}
                <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none opacity-20">
                    <div className="absolute top-0 left-1/4 w-px h-full bg-gradient-to-b from-transparent via-purple-500/50 to-transparent transform rotate-12" />
                    <div className="absolute top-0 right-1/3 w-px h-full bg-gradient-to-b from-transparent via-accent-500/30 to-transparent transform -rotate-12" />
                </div>

                <div className="max-w-7xl mx-auto relative">
                    {/* Section Header */}
                    <div className="text-center mb-12 sm:mb-16 lg:mb-20">
                        <div className="inline-flex items-center gap-2 sm:gap-3 px-4 sm:px-5 py-2 rounded-full bg-gradient-to-r from-purple-500/10 to-accent-500/10 border border-white/10 mb-6 sm:mb-8 backdrop-blur-xl">
                            <Workflow className="w-4 h-4 text-purple-400" />
                            <span className="text-[10px] sm:text-xs font-bold text-white tracking-widest uppercase">Workflow Automation</span>
                            <span className="flex h-2 w-2 rounded-full bg-green-500 animate-pulse shadow-[0_0_10px_rgba(34,197,94,0.8)]" />
                        </div>
                        <h2 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold text-white tracking-tighter mb-4 sm:mb-6">
                            Automate Your Creative
                            <span className="block text-transparent bg-clip-text bg-gradient-to-r from-purple-400 via-pink-400 to-accent-500">Workflow Entirely</span>
                        </h2>
                        <p className="text-lg text-neutral-400 max-w-2xl mx-auto font-light">
                            Stop doing repetitive tasks manually. Build powerful automation workflows and schedule them to run 24/7 — efficiency you won't find anywhere else.
                        </p>
                    </div>

                    {/* Unique Asymmetric Layout */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-16">

                        {/* Left: Workflow Builder Visual - Large Card */}
                        <StarBorder
                            as="div"
                            color="rgba(139, 92, 246, 0.7)"
                            speed="7s"
                            thickness={2}
                            className="lg:col-span-7 rounded-2xl"
                        >
                            <div className="bg-black/40 backdrop-blur-3xl rounded-2xl border border-white/10 p-8 relative overflow-hidden group hover:border-purple-500/50 hover:shadow-[0_20px_60px_-20px_rgba(139,92,246,0.4)] transition-all duration-500 h-full">
                            {/* Glow Effect on Hover */}
                            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

                            <div className="relative z-10">
                                <div className="flex items-center justify-between mb-6">
                                    <div className="flex items-center gap-3">
                                        <div className="p-3 bg-gradient-to-br from-purple-500/20 to-pink-500/10 rounded-xl text-purple-400 shadow-lg shadow-purple-500/10">
                                            <Bolt className="w-6 h-6" />
                                        </div>
                                        <div>
                                            <h3 className="text-2xl font-bold text-white">Workflow Builder</h3>
                                            <p className="text-sm text-neutral-500">Visual drag-and-drop automation</p>
                                        </div>
                                    </div>
                                    <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-green-500/10 rounded-full border border-green-500/20">
                                        <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                                        <span className="text-xs font-medium text-green-400">Active</span>
                                    </div>
                                </div>

                                {/* Interactive Workflow Visualization */}
                                <div className="bg-black/50 backdrop-blur-xl rounded-xl border border-white/10 p-6 relative overflow-hidden min-h-[280px]">

                                    {/* Workflow Nodes with Connectors */}
                                    <div className="relative z-10 flex items-center justify-center py-8 px-4">
                                        {/* Node Container with flex layout */}
                                        <div className="flex items-center gap-0">

                                            {/* Trigger Node */}
                                            <div className="group/node relative flex flex-col items-center">
                                                <StarBorder
                                                    as="div"
                                                    color="rgba(139, 92, 246, 0.9)"
                                                    speed="3s"
                                                    thickness={1}
                                                    className="rounded-xl"
                                                >
                                                    <div className="w-20 h-20 bg-gradient-to-br from-purple-500/20 to-purple-600/10 rounded-xl flex items-center justify-center cursor-pointer hover:scale-110 transition-all duration-300 shadow-lg shadow-purple-500/10 relative z-10">
                                                        <Target className="w-8 h-8 text-purple-400" />
                                                    </div>
                                                </StarBorder>
                                                <div className="mt-2 text-[10px] font-mono text-neutral-500 whitespace-nowrap">TRIGGER</div>
                                                <div className="absolute -top-2 -right-2 w-4 h-4 bg-green-500 rounded-full border-2 border-black animate-pulse z-20" />
                                            </div>

                                            {/* Connector 1 */}
                                            <div className="flex items-center h-20">
                                                <div className="w-8 md:w-12 lg:w-16 h-[2px] bg-gradient-to-r from-purple-500 to-pink-500 relative">
                                                    <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 animate-pulse opacity-60" />
                                                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0 border-l-[6px] border-l-pink-500 border-y-[4px] border-y-transparent" />
                                                    {/* Animated dot */}
                                                    <div className="absolute top-1/2 -translate-y-1/2 w-2 h-2 bg-white rounded-full shadow-lg shadow-purple-500/50 animate-flow-1" />
                                                </div>
                                            </div>

                                            {/* AI Process Node */}
                                            <div className="group/node relative flex flex-col items-center">
                                                <StarBorder
                                                    as="div"
                                                    color="rgba(236, 72, 153, 0.9)"
                                                    speed="3s"
                                                    thickness={1}
                                                    className="rounded-xl"
                                                >
                                                    <div className="w-20 h-20 bg-gradient-to-br from-pink-500/20 to-pink-600/10 rounded-xl flex items-center justify-center cursor-pointer hover:scale-110 transition-all duration-300 shadow-lg shadow-pink-500/10 relative z-10">
                                                        <Sparkles className="w-8 h-8 text-pink-400" />
                                                    </div>
                                                </StarBorder>
                                                <div className="mt-2 text-[10px] font-mono text-neutral-500 whitespace-nowrap">AI GENERATE</div>
                                            </div>

                                            {/* Connector 2 */}
                                            <div className="flex items-center h-20">
                                                <div className="w-8 md:w-12 lg:w-16 h-[2px] bg-gradient-to-r from-pink-500 to-blue-500 relative">
                                                    <div className="absolute inset-0 bg-gradient-to-r from-pink-500 to-blue-500 animate-pulse opacity-60" />
                                                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0 border-l-[6px] border-l-blue-500 border-y-[4px] border-y-transparent" />
                                                    {/* Animated dot */}
                                                    <div className="absolute top-1/2 -translate-y-1/2 w-2 h-2 bg-white rounded-full shadow-lg shadow-pink-500/50 animate-flow-2" />
                                                </div>
                                            </div>

                                            {/* Transform Node */}
                                            <div className="group/node relative flex flex-col items-center">
                                                <StarBorder
                                                    as="div"
                                                    color="rgba(59, 130, 246, 0.9)"
                                                    speed="3s"
                                                    thickness={1}
                                                    className="rounded-xl"
                                                >
                                                    <div className="w-20 h-20 bg-gradient-to-br from-blue-500/20 to-blue-600/10 rounded-xl flex items-center justify-center cursor-pointer hover:scale-110 transition-all duration-300 shadow-lg shadow-blue-500/10 relative z-10">
                                                        <RefreshCw className="w-8 h-8 text-blue-400" />
                                                    </div>
                                                </StarBorder>
                                                <div className="mt-2 text-[10px] font-mono text-neutral-500 whitespace-nowrap">TRANSFORM</div>
                                            </div>

                                            {/* Connector 3 */}
                                            <div className="flex items-center h-20">
                                                <div className="w-8 md:w-12 lg:w-16 h-[2px] bg-gradient-to-r from-blue-500 to-accent-500 relative">
                                                    <div className="absolute inset-0 bg-gradient-to-r from-blue-500 to-accent-500 animate-pulse opacity-60" />
                                                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0 border-l-[6px] border-l-accent-500 border-y-[4px] border-y-transparent" />
                                                    {/* Animated dot */}
                                                    <div className="absolute top-1/2 -translate-y-1/2 w-2 h-2 bg-white rounded-full shadow-lg shadow-blue-500/50 animate-flow-3" />
                                                </div>
                                            </div>

                                            {/* Output Node */}
                                            <div className="group/node relative flex flex-col items-center">
                                                <StarBorder
                                                    as="div"
                                                    color="rgba(245, 158, 11, 0.9)"
                                                    speed="3s"
                                                    thickness={1}
                                                    className="rounded-xl"
                                                >
                                                    <div className="w-20 h-20 bg-gradient-to-br from-accent-500/20 to-orange-600/10 rounded-xl flex items-center justify-center cursor-pointer hover:scale-110 transition-all duration-300 shadow-lg shadow-accent-500/10 relative z-10">
                                                        <Rocket className="w-8 h-8 text-accent-500" />
                                                    </div>
                                                </StarBorder>
                                                <div className="mt-2 text-[10px] font-mono text-neutral-500 whitespace-nowrap">OUTPUT</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Status Bar */}
                                    <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[10px] font-mono">
                                        <span className="text-purple-400">WORKFLOW_ID: NX7832</span>
                                        <span className="text-neutral-600">NODES: 4 | CONNECTIONS: 3</span>
                                    </div>
                                </div>

                                {/* Feature Pills */}
                                <div className="flex flex-wrap gap-2 mt-6">
                                    {['Drag & Drop', 'AI Nodes', 'API Webhooks', 'Conditional Logic'].map((feat) => (
                                        <span key={feat} className="px-3 py-1.5 text-xs font-medium bg-white/5 text-neutral-400 rounded-full border border-white/5 hover:border-purple-500/30 hover:text-white transition-all cursor-default">
                                            {feat}
                                        </span>
                                    ))}
                                </div>
                            </div>
                            </div>
                        </StarBorder>

                        {/* Right: Stacked Cards */}
                        <div className="lg:col-span-5 flex flex-col gap-6">

                            {/* Scheduled Workflows Card */}
                            <StarBorder
                                as="div"
                                color="rgba(245, 158, 11, 0.7)"
                                speed="7s"
                                thickness={1}
                                className="rounded-2xl flex-1"
                            >
                                <div className="bg-black/40 backdrop-blur-3xl rounded-2xl border border-white/10 p-6 relative overflow-hidden group hover:border-accent-500/50 hover:shadow-[0_20px_60px_-20px_rgba(245,158,11,0.4)] transition-all duration-500 h-full">
                                <div className="absolute inset-0 bg-gradient-to-br from-accent-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

                                <div className="relative z-10">
                                    <div className="flex items-center gap-3 mb-4">
                                        <div className="p-2.5 bg-gradient-to-br from-accent-500/20 to-orange-500/10 rounded-lg text-accent-500">
                                            <Calendar className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <h3 className="text-xl font-bold text-white">Scheduled Workflows</h3>
                                            <p className="text-xs text-neutral-500">Set it and forget it</p>
                                        </div>
                                    </div>

                                    {/* Timeline Visualization */}
                                    <div className="bg-black/40 backdrop-blur-md rounded-lg border border-white/10 p-4 space-y-3">
                                        {[
                                            { time: '08:00', name: 'Morning Batch', status: 'completed' },
                                            { time: '14:30', name: 'Product Renders', status: 'running' },
                                            { time: '22:00', name: 'Overnight Gen', status: 'scheduled' },
                                        ].map((schedule, i) => (
                                            <div key={i} className="flex items-center gap-3 group/item cursor-pointer hover:bg-white/5 p-2 -m-2 rounded-lg transition-all">
                                                <div className={`w-2 h-2 rounded-full ${schedule.status === 'completed' ? 'bg-green-500' :
                                                    schedule.status === 'running' ? 'bg-accent-500 animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.6)]' :
                                                        'bg-neutral-600'
                                                    }`} />
                                                <span className="font-mono text-xs text-neutral-500 w-14">{schedule.time}</span>
                                                <span className="text-sm text-neutral-300 flex-1">{schedule.name}</span>
                                                <span className={`text-[10px] font-medium uppercase tracking-wider ${schedule.status === 'completed' ? 'text-green-500' :
                                                    schedule.status === 'running' ? 'text-accent-500' :
                                                        'text-neutral-600'
                                                    }`}>{schedule.status}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                </div>
                            </StarBorder>

                            {/* Efficiency Stats Cards */}
                            <div className="grid grid-cols-2 gap-4">
                                <StarBorder
                                    as="div"
                                    color="rgba(139, 92, 246, 0.6)"
                                    speed="6s"
                                    thickness={1}
                                    className="rounded-xl"
                                >
                                    <div className="bg-black/40 backdrop-blur-3xl rounded-xl border border-white/10 p-5 group hover:border-purple-500/50 hover:shadow-[0_10px_40px_-15px_rgba(139,92,246,0.4)] transition-all duration-300 h-full">
                                    <div className="flex items-center gap-2 mb-3">
                                        <Timer className="w-4 h-4 text-purple-400" />
                                        <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Time Saved</span>
                                    </div>
                                    <div className="text-3xl font-bold text-white mb-1 group-hover:text-purple-400 transition-colors">85%</div>
                                    <div className="text-xs text-neutral-500">per project cycle</div>
                                    </div>
                                </StarBorder>
                                <StarBorder
                                    as="div"
                                    color="rgba(34, 197, 94, 0.6)"
                                    speed="6s"
                                    thickness={1}
                                    className="rounded-xl"
                                >
                                    <div className="bg-black/40 backdrop-blur-3xl rounded-xl border border-white/10 p-5 group hover:border-green-500/50 hover:shadow-[0_10px_40px_-15px_rgba(34,197,94,0.4)] transition-all duration-300 h-full">
                                    <div className="flex items-center gap-2 mb-3">
                                        <TrendingUp className="w-4 h-4 text-green-500" />
                                        <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">Uptime</span>
                                    </div>
                                    <div className="text-3xl font-bold text-white mb-1 group-hover:text-green-500 transition-colors">24/7</div>
                                    <div className="text-xs text-neutral-500">always working</div>
                                    </div>
                                </StarBorder>
                            </div>
                        </div>
                    </div>

                    {/* Bottom Benefits Row */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {[
                            { icon: Clock, title: 'Zero Manual Work', desc: 'Automate repetitive tasks and focus on what matters', color: 'purple', borderColor: 'rgba(139, 92, 246, 0.5)' },
                            { icon: Zap, title: '10x Faster Output', desc: 'Batch process hundreds of creations overnight', color: 'accent', borderColor: 'rgba(245, 158, 11, 0.5)' },
                            { icon: Sparkles, title: 'AI-Powered Smart', desc: 'Intelligent nodes that adapt to your content', color: 'pink', borderColor: 'rgba(236, 72, 153, 0.5)' },
                        ].map((benefit, i) => (
                            <StarBorder
                                key={i}
                                as="div"
                                color={benefit.borderColor}
                                speed="7s"
                                thickness={1}
                                className="rounded-xl"
                            >
                                <div className="group bg-black/30 backdrop-blur-2xl rounded-xl border border-white/10 p-6 hover:border-white/30 hover:bg-black/40 transition-all duration-300 cursor-default h-full">
                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 transition-all duration-300 ${benefit.color === 'purple' ? 'bg-purple-500/10 text-purple-400 group-hover:bg-purple-500/20 group-hover:shadow-lg group-hover:shadow-purple-500/20' :
                                    benefit.color === 'accent' ? 'bg-accent-500/10 text-accent-500 group-hover:bg-accent-500/20 group-hover:shadow-lg group-hover:shadow-accent-500/20' :
                                        'bg-pink-500/10 text-pink-400 group-hover:bg-pink-500/20 group-hover:shadow-lg group-hover:shadow-pink-500/20'
                                    }`}>
                                    <benefit.icon className="w-6 h-6" />
                                </div>
                                <h4 className="text-lg font-bold text-white mb-2">{benefit.title}</h4>
                                <p className="text-sm text-neutral-500">{benefit.desc}</p>
                                </div>
                            </StarBorder>
                        ))}
                    </div>

                    {/* CTA */}
                    <div className="text-center mt-16">
                        <StarBorder
                            as="div"
                            color="rgba(139, 92, 246, 0.9)"
                            speed="4s"
                            thickness={2}
                        >
                            <Button onClick={onLaunch} size="lg" className="h-14 px-10 text-base font-semibold border-0 shadow-[0_0_40px_-10px_rgba(139,92,246,0.5)]">
                                Start Automating Now
                                <ArrowRight className="w-5 h-5 ml-2" />
                            </Button>
                        </StarBorder>
                    </div>
                </div>

                {/* Custom Animation Styles */}
                <style>{`
                    @keyframes flow {
                        0% {
                            left: 0;
                            opacity: 0;
                        }
                        10% {
                            opacity: 1;
                        }
                        90% {
                            opacity: 1;
                        }
                        100% {
                            left: calc(100% - 8px);
                            opacity: 0;
                        }
                    }
                    .animate-flow-1 {
                        animation: flow 2s ease-in-out infinite;
                    }
                    .animate-flow-2 {
                        animation: flow 2s ease-in-out infinite;
                        animation-delay: 0.3s;
                    }
                    .animate-flow-3 {
                        animation: flow 2s ease-in-out infinite;
                        animation-delay: 0.6s;
                    }
                `}</style>
            </section>

            {/* --- AI INFLUENCER SECTION --- */}
            <section id="influencers" className="py-16 sm:py-24 lg:py-32 px-4 sm:px-6 bg-transparent border-t border-white/5 relative z-10 overflow-hidden">
                {/* Background Effects */}
                <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-gradient-to-bl from-pink-500/[0.04] via-purple-500/[0.02] to-transparent rounded-full blur-[150px] pointer-events-none" />
                <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-gradient-to-tr from-blue-500/[0.03] to-transparent rounded-full blur-[120px] pointer-events-none" />

                <div className="max-w-7xl mx-auto relative">
                    {/* Section Header */}
                    <div className="text-center mb-16">
                        <div className="inline-flex items-center gap-3 px-5 py-2 rounded-full bg-gradient-to-r from-pink-500/10 to-purple-500/10 border border-white/10 mb-8 backdrop-blur-xl">
                            <Video className="w-4 h-4 text-pink-400" />
                            <span className="text-xs font-bold text-white tracking-widest uppercase">AI Influencers</span>
                            <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-[10px] font-bold text-pink-400">TRENDING</span>
                        </div>
                        <h2 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold text-white tracking-tighter mb-4 sm:mb-6">
                            The Future of
                            <span className="block text-transparent bg-clip-text bg-gradient-to-r from-pink-400 via-purple-400 to-blue-400">Content Creation</span>
                        </h2>
                        <p className="text-base sm:text-lg text-neutral-400 max-w-3xl mx-auto font-light px-2">
                            AI-generated influencers are already generating <span className="text-white font-semibold">billions of views</span> across social platforms.
                            Create your own virtual persona and join the revolution.
                        </p>
                    </div>

                    {/* Hero Stats */}
                    <div className="flex flex-wrap justify-center gap-6 sm:gap-8 md:gap-16 mb-12 sm:mb-16 lg:mb-20">
                        {[
                            { value: '2.5B+', label: 'Monthly Views', icon: Eye },
                            { value: '50M+', label: 'Followers Worldwide', icon: Users },
                            { value: '10K+', label: 'AI Creators', icon: Sparkles },
                        ].map((stat, i) => (
                            <div key={i} className="text-center group">
                                <div className="flex items-center justify-center gap-2 mb-2">
                                    <stat.icon className="w-5 h-5 text-pink-400 group-hover:text-pink-300 transition-colors" />
                                    <span className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-white group-hover:text-transparent group-hover:bg-clip-text group-hover:bg-gradient-to-r group-hover:from-pink-400 group-hover:to-purple-400 transition-all">
                                        {stat.value}
                                    </span>
                                </div>
                                <span className="text-sm text-neutral-500">{stat.label}</span>
                            </div>
                        ))}
                    </div>

                    {/* CardSwap Influencer Showcase */}
                    <div className="flex flex-col lg:flex-row gap-12 items-center mb-16">
                        {/* Left: Text Content */}
                        <div className="lg:w-1/2 text-center lg:text-left">
                            <h3 className="text-2xl md:text-3xl font-bold text-white mb-4">
                                Meet the <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-400">AI Stars</span>
                            </h3>
                            <p className="text-neutral-400 mb-6">
                                These AI-generated personas are captivating millions. Fashion, lifestyle, gaming — every niche is being transformed.
                            </p>
                            <div className="flex flex-wrap gap-3 justify-center lg:justify-start">
                                {['Fashion', 'Lifestyle', 'Gaming', 'Fitness', 'Travel'].map((tag) => (
                                    <span key={tag} className="px-3 py-1.5 text-xs font-medium bg-white/5 text-neutral-400 rounded-full border border-white/10 hover:border-pink-500/30 hover:text-white transition-all">
                                        {tag}
                                    </span>
                                ))}
                            </div>
                        </div>

                        {/* Right: CardSwap */}
                        <div className="lg:w-1/2 h-[600px] relative">
                            <CardSwap
                                cardDistance={60}
                                verticalDistance={70}
                                delay={5000}
                                pauseOnHover={false}
                                width={500}
                                height={400}
                                easing="elastic"
                            >
                                {/* Card 1 - Luna Digital */}
                                <Card className="overflow-hidden">
                                    <div className="absolute inset-0 bg-gradient-to-br from-pink-600/40 via-purple-600/30 to-blue-600/40" />
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="w-32 h-32 rounded-full bg-gradient-to-br from-pink-500/50 to-purple-500/50 blur-2xl" />
                                        <div className="absolute w-24 h-24 rounded-full bg-gradient-to-br from-white/15 to-white/5 backdrop-blur-md border border-white/30 flex items-center justify-center">
                                            <Sparkles className="w-10 h-10 text-white/70" />
                                        </div>
                                    </div>
                                    <div className="absolute bottom-0 left-0 right-0 p-5 bg-gradient-to-t from-black/95 via-black/70 to-transparent">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-pink-500 to-purple-500 flex items-center justify-center shadow-lg shadow-pink-500/30">
                                                <span className="text-base font-bold text-white">AI</span>
                                            </div>
                                            <div>
                                                <div className="text-white font-bold text-lg flex items-center gap-2">
                                                    Luna Digital <Check className="w-5 h-5 text-blue-400" />
                                                </div>
                                                <div className="text-sm text-neutral-400">@luna.ai • 2.3M followers</div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4 text-sm text-neutral-400">
                                            <span className="flex items-center gap-1"><Eye className="w-4 h-4" /> 45M</span>
                                            <span className="flex items-center gap-1"><Heart className="w-4 h-4 text-pink-500" /> 1.2M</span>
                                            <span className="flex items-center gap-1 text-green-400"><TrendingUp className="w-4 h-4" /> +234%</span>
                                        </div>
                                    </div>
                                    <div className="absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 bg-red-500 rounded-full">
                                        <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
                                        <span className="text-[10px] font-bold text-white uppercase">Live</span>
                                    </div>
                                </Card>

                                {/* Card 2 - Nova Verse */}
                                <Card className="overflow-hidden">
                                    <div className="absolute inset-0 bg-gradient-to-br from-blue-600/40 via-cyan-600/30 to-teal-600/40" />
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="w-32 h-32 rounded-full bg-gradient-to-br from-blue-500/50 to-cyan-500/50 blur-2xl" />
                                        <div className="absolute w-24 h-24 rounded-full bg-gradient-to-br from-white/15 to-white/5 backdrop-blur-md border border-white/30 flex items-center justify-center">
                                            <Sparkles className="w-10 h-10 text-white/70" />
                                        </div>
                                    </div>
                                    <div className="absolute bottom-0 left-0 right-0 p-5 bg-gradient-to-t from-black/95 via-black/70 to-transparent">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-blue-500/30">
                                                <span className="text-base font-bold text-white">AI</span>
                                            </div>
                                            <div>
                                                <div className="text-white font-bold text-lg flex items-center gap-2">
                                                    Nova Verse <Check className="w-5 h-5 text-blue-400" />
                                                </div>
                                                <div className="text-sm text-neutral-400">@nova.verse • 890K followers</div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4 text-sm text-neutral-400">
                                            <span className="flex items-center gap-1"><Eye className="w-4 h-4" /> 12M</span>
                                            <span className="flex items-center gap-1"><Heart className="w-4 h-4 text-pink-500" /> 450K</span>
                                            <span className="flex items-center gap-1 text-green-400"><TrendingUp className="w-4 h-4" /> +89%</span>
                                        </div>
                                    </div>
                                </Card>

                                {/* Card 3 - Aria Synth */}
                                <Card className="overflow-hidden">
                                    <div className="absolute inset-0 bg-gradient-to-br from-purple-600/40 via-pink-600/30 to-rose-600/40" />
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="w-32 h-32 rounded-full bg-gradient-to-br from-purple-500/50 to-pink-500/50 blur-2xl" />
                                        <div className="absolute w-24 h-24 rounded-full bg-gradient-to-br from-white/15 to-white/5 backdrop-blur-md border border-white/30 flex items-center justify-center">
                                            <Sparkles className="w-10 h-10 text-white/70" />
                                        </div>
                                    </div>
                                    <div className="absolute bottom-0 left-0 right-0 p-5 bg-gradient-to-t from-black/95 via-black/70 to-transparent">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-purple-500/30">
                                                <span className="text-base font-bold text-white">AI</span>
                                            </div>
                                            <div>
                                                <div className="text-white font-bold text-lg flex items-center gap-2">
                                                    Aria Synth <Check className="w-5 h-5 text-blue-400" />
                                                </div>
                                                <div className="text-sm text-neutral-400">@aria.synth • 1.5M followers</div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4 text-sm text-neutral-400">
                                            <span className="flex items-center gap-1"><Eye className="w-4 h-4" /> 28M</span>
                                            <span className="flex items-center gap-1"><Heart className="w-4 h-4 text-pink-500" /> 820K</span>
                                            <span className="flex items-center gap-1 text-green-400"><TrendingUp className="w-4 h-4" /> +156%</span>
                                        </div>
                                    </div>
                                </Card>

                                {/* Card 4 - Kai Virtual */}
                                <Card className="overflow-hidden">
                                    <div className="absolute inset-0 bg-gradient-to-br from-green-600/40 via-teal-600/30 to-emerald-600/40" />
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="w-32 h-32 rounded-full bg-gradient-to-br from-green-500/50 to-teal-500/50 blur-2xl" />
                                        <div className="absolute w-24 h-24 rounded-full bg-gradient-to-br from-white/15 to-white/5 backdrop-blur-md border border-white/30 flex items-center justify-center">
                                            <Sparkles className="w-10 h-10 text-white/70" />
                                        </div>
                                    </div>
                                    <div className="absolute bottom-0 left-0 right-0 p-5 bg-gradient-to-t from-black/95 via-black/70 to-transparent">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-green-500 to-teal-500 flex items-center justify-center shadow-lg shadow-green-500/30">
                                                <span className="text-base font-bold text-white">AI</span>
                                            </div>
                                            <div>
                                                <div className="text-white font-bold text-lg flex items-center gap-2">
                                                    Kai Virtual <Check className="w-5 h-5 text-blue-400" />
                                                </div>
                                                <div className="text-sm text-neutral-400">@kai.virtual • 670K followers</div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4 text-sm text-neutral-400">
                                            <span className="flex items-center gap-1"><Eye className="w-4 h-4" /> 8.5M</span>
                                            <span className="flex items-center gap-1"><Heart className="w-4 h-4 text-pink-500" /> 290K</span>
                                            <span className="flex items-center gap-1 text-green-400"><TrendingUp className="w-4 h-4" /> +67%</span>
                                        </div>
                                    </div>
                                </Card>

                                {/* Card 5 - Zara Digital */}
                                <Card className="overflow-hidden">
                                    <div className="absolute inset-0 bg-gradient-to-br from-orange-600/40 via-red-600/30 to-rose-600/40" />
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="w-32 h-32 rounded-full bg-gradient-to-br from-orange-500/50 to-red-500/50 blur-2xl" />
                                        <div className="absolute w-24 h-24 rounded-full bg-gradient-to-br from-white/15 to-white/5 backdrop-blur-md border border-white/30 flex items-center justify-center">
                                            <Sparkles className="w-10 h-10 text-white/70" />
                                        </div>
                                    </div>
                                    <div className="absolute bottom-0 left-0 right-0 p-5 bg-gradient-to-t from-black/95 via-black/70 to-transparent">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-orange-500 to-red-500 flex items-center justify-center shadow-lg shadow-orange-500/30">
                                                <span className="text-base font-bold text-white">AI</span>
                                            </div>
                                            <div>
                                                <div className="text-white font-bold text-lg flex items-center gap-2">
                                                    Zara Digital <Check className="w-5 h-5 text-blue-400" />
                                                </div>
                                                <div className="text-sm text-neutral-400">@zara.digi • 2.1M followers</div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4 text-sm text-neutral-400">
                                            <span className="flex items-center gap-1"><Eye className="w-4 h-4" /> 52M</span>
                                            <span className="flex items-center gap-1"><Heart className="w-4 h-4 text-pink-500" /> 1.8M</span>
                                            <span className="flex items-center gap-1 text-green-400"><TrendingUp className="w-4 h-4" /> +312%</span>
                                        </div>
                                    </div>
                                </Card>
                            </CardSwap>
                        </div>
                    </div>

                    {/* Value Proposition */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
                        {[
                            { icon: Video, title: '24/7 Content Creation', desc: 'Your AI influencer never sleeps. Generate unlimited content around the clock.' },
                            { icon: Users, title: 'Massive Reach', desc: 'AI-powered content creation tools to build and scale your brand.' },
                            { icon: TrendingUp, title: 'Explosive Growth', desc: 'The AI influencer market is projected to reach $10B+ by 2030.' },
                        ].map((item, i) => (
                            <div key={i} className="group bg-black/20 backdrop-blur-xl rounded-xl border border-white/10 p-6 hover:border-pink-500/30 hover:bg-black/30 transition-all duration-300">
                                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-pink-500/10 to-purple-500/10 flex items-center justify-center mb-4 group-hover:from-pink-500/20 group-hover:to-purple-500/20 transition-all">
                                    <item.icon className="w-6 h-6 text-pink-400" />
                                </div>
                                <h4 className="text-lg font-bold text-white mb-2">{item.title}</h4>
                                <p className="text-sm text-neutral-500">{item.desc}</p>
                            </div>
                        ))}
                    </div>

                    {/* CTA */}
                    <div className="text-center">
                        <p className="text-neutral-400 mb-6 max-w-xl mx-auto">
                            Start creating with FlyPic — your all-in-one AI creative studio.
                        </p>
                        <StarBorder
                            as="div"
                            color="rgba(236, 72, 153, 0.9)"
                            speed="4s"
                            thickness={2}
                        >
                            <Button onClick={onLaunch} size="lg" className="h-14 px-10 text-base font-semibold border-0 shadow-[0_0_40px_-10px_rgba(236,72,153,0.5)]">
                                Create Your AI Influencer
                                <ArrowRight className="w-5 h-5 ml-2" />
                            </Button>
                        </StarBorder>
                    </div>
                </div>
            </section>

            {/* --- PRICING --- */}
            <section id="pricing" className="py-16 sm:py-24 lg:py-32 px-4 sm:px-6 bg-transparent border-t border-white/5 relative z-10">
                <div className="max-w-7xl mx-auto">
                    <div className="text-center mb-10 sm:mb-14 lg:mb-20">
                        <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold text-white tracking-tighter mb-4 sm:mb-6">Production-grade power.</h2>
                        <p className="text-lg text-neutral-400 font-light max-w-2xl mx-auto">
                            Start free with 7 images a day. Add your own AI keys for unlimited generations — upgrade to unlock more features.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-5xl mx-auto">
                        {/* Free Tier */}
                        <StarBorder
                            as="div"
                            color="rgba(255, 255, 255, 0.3)"
                            speed="7s"
                            thickness={1}
                            className="rounded-2xl"
                        >
                            <div className="p-6 rounded-2xl bg-black/40 backdrop-blur-3xl border border-white/10 flex flex-col hover:border-white/40 hover:shadow-[0_20px_60px_-20px_rgba(255,255,255,0.1)] transition-all h-full">
                            <div className="mb-6">
                                <div className="text-sm font-medium text-neutral-400 mb-2 uppercase tracking-widest">Free</div>
                                <div className="text-3xl font-bold text-white mb-2">$0</div>
                                <div className="text-sm text-neutral-500">{PLAN_DESCRIPTIONS.free}</div>
                            </div>
                            <ul className="space-y-3 mb-6 flex-grow">
                                {planBullets('free').map((label) => (
                                    <li key={label} className="flex items-start gap-2 text-xs text-neutral-300">
                                        <Check className="w-4 h-4 text-neutral-600 shrink-0" />
                                        <span>{label}</span>
                                    </li>
                                ))}
                            </ul>
                            <Button
                                onClick={onLaunch}
                                variant="outline"
                                size="sm"
                                className="w-full border-white/10 text-neutral-100 hover:border-accent-500 hover:bg-accent-500/10 hover:text-white"
                            >
                                Start Creating
                            </Button>
                            </div>
                        </StarBorder>

                        {/* Starter Tier */}
                        <StarBorder
                            as="div"
                            color="rgba(59, 130, 246, 0.6)"
                            speed="7s"
                            thickness={1}
                            className="rounded-2xl"
                        >
                            <div className="p-6 rounded-2xl bg-black/40 backdrop-blur-3xl border border-white/10 flex flex-col hover:border-blue-500/40 hover:shadow-[0_20px_60px_-20px_rgba(59,130,246,0.3)] transition-all h-full">
                            <div className="mb-6">
                                <div className="text-sm font-medium text-blue-400 mb-2 uppercase tracking-widest">Starter</div>
                                <div className="text-3xl font-bold text-white mb-2">${PLAN_PRICES.starter}<span className="text-lg text-neutral-500 font-normal">/mo</span></div>
                                <div className="text-sm text-neutral-500">{PLAN_DESCRIPTIONS.starter}</div>
                            </div>
                            <ul className="space-y-3 mb-6 flex-grow">
                                {planBullets('starter').map((label) => (
                                    <li key={label} className="flex items-start gap-2 text-xs text-neutral-300">
                                        <Check className="w-4 h-4 text-blue-500 shrink-0" />
                                        <span>{label}</span>
                                    </li>
                                ))}
                            </ul>
                            <Button
                                onClick={onLaunch}
                                variant="outline"
                                size="sm"
                                className="w-full border-white/10 text-neutral-100 hover:border-blue-500 hover:bg-blue-500/10 hover:text-white"
                            >
                                Get Starter
                            </Button>
                            </div>
                        </StarBorder>

                        {/* Pro Tier (Creator/Studio are archived — not sold) */}
                        <StarBorder
                            as="div"
                            color="rgba(139, 92, 246, 0.8)"
                            speed="5s"
                            thickness={2}
                            className="rounded-2xl transform md:-translate-y-4"
                        >
                            <div className="p-6 rounded-2xl bg-black/50 backdrop-blur-3xl border border-purple-500/40 flex flex-col relative shadow-[0_0_60px_-15px_rgba(139,92,246,0.5)] hover:shadow-[0_0_80px_-15px_rgba(139,92,246,0.7)] transition-all h-full">
                            <StarBorder
                                as="div"
                                className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2"
                                color="rgba(139, 92, 246, 1)"
                                speed="3s"
                            >
                                <span className="bg-purple-500 text-white text-[10px] font-bold px-4 py-1.5 uppercase tracking-widest">Most Popular</span>
                            </StarBorder>
                            <div className="mb-6">
                                <div className="text-sm font-medium text-purple-400 mb-2 uppercase tracking-widest">Pro</div>
                                <div className="text-3xl font-bold text-white mb-2">${PLAN_PRICES.pro}<span className="text-lg text-neutral-500 font-normal">/mo</span></div>
                                <div className="text-sm text-neutral-500">{PLAN_DESCRIPTIONS.pro}</div>
                            </div>
                            <ul className="space-y-3 mb-6 flex-grow">
                                {planBullets('pro').map((label) => (
                                    <li key={label} className="flex items-start gap-2 text-xs text-white">
                                        <Check className="w-4 h-4 text-purple-500 shrink-0" />
                                        <span>{label}</span>
                                    </li>
                                ))}
                            </ul>
                            <StarBorder
                                as="div"
                                color="rgba(139, 92, 246, 0.9)"
                                speed="4s"
                                className="w-full"
                            >
                                <Button onClick={onLaunch} size="sm" className="w-full">
                                    Get Pro
                                </Button>
                            </StarBorder>
                            </div>
                        </StarBorder>

                    </div>
                </div>
            </section>

            {/* --- FOOTER --- */}
            <footer className="bg-black/20 backdrop-blur-2xl border-t border-white/10 py-12 sm:py-16 lg:py-20 px-4 sm:px-6 relative z-10">
                <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start gap-8 sm:gap-12">
                    <div>
                        <div className="flex items-center gap-2 mb-6">
                            <Layers className="w-5 h-5 text-white" />
                            <span className="font-bold text-white tracking-tight text-lg">FlyPic</span>
                        </div>
                        <p className="text-neutral-500 text-sm max-w-xs">
                            The professional generative AI studio for modern creators.
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-8 sm:gap-12 lg:gap-16 text-sm text-neutral-500">
                        <div className="flex flex-col gap-4">
                            <span className="text-white font-medium">Product</span>
                            <a href="#" className="hover:text-white">Features</a>
                            <a href="#" className="hover:text-white">Pricing</a>
                            <a href="#" className="hover:text-white">Showcase</a>
                        </div>
                        <div className="flex flex-col gap-4">
                            <span className="text-white font-medium">Company</span>
                            <a href="#" className="hover:text-white">About</a>
                            <a href="#" className="hover:text-white">Blog</a>
                            <a href="#" className="hover:text-white">Careers</a>
                        </div>
                        <div className="flex flex-col gap-4">
                            <span className="text-white font-medium">Legal</span>
                            <a href="#" className="hover:text-white">Privacy</a>
                            <a href="#" className="hover:text-white">Terms</a>
                        </div>
                    </div>
                </div>
                <div className="max-w-7xl mx-auto mt-12 sm:mt-16 lg:mt-20 pt-6 sm:pt-8 border-t border-white/5 flex flex-col sm:flex-row justify-between gap-2 text-[10px] sm:text-xs text-neutral-600 font-mono">
                    <div>© 2024 NANOCANVAS INC. ALL RIGHTS RESERVED.</div>
                    <div>SYSTEM STATUS: ONLINE</div>
                </div>
            </footer>

            {/* Conversion Popups (scroll, timed, exit-intent) */}
            <ConversionPopups onLaunch={onLaunch} isSignedIn={isSignedIn} />
        </div>
    );
};

