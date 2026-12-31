'use client';

import React, { useEffect, useState, useRef } from 'react';
import { motion, useScroll, useTransform, useSpring } from 'framer-motion';
import { cn } from '@/lib/utils';

const FALLBACK_IMAGES = [
    "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1614850523459-c2f4c699c52e?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1634152962476-4b8a00e1915c?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1618172193763-c511deb635ca?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1618005198919-d3d4b5a92ead?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1614851099511-773084f6911d?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1614850523459-c2f4c699c52e?q=80&w=800&auto=format&fit=crop",
    "https://images.unsplash.com/photo-1634152962476-4b8a00e1915c?q=80&w=800&auto=format&fit=crop",
];

export const AnimatedGallery = () => {
    const [images, setImages] = useState<string[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const containerRef = useRef<HTMLDivElement>(null);

    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ["start end", "end start"]
    });

    // Smooth out the scroll progress
    const smoothProgress = useSpring(scrollYProgress, {
        stiffness: 100,
        damping: 30,
        restDelta: 0.001
    });

    const y1 = useTransform(smoothProgress, [0, 1], [0, -150]);
    const y2 = useTransform(smoothProgress, [0, 1], [0, 150]);
    const y3 = useTransform(smoothProgress, [0, 1], [0, -150]);

    useEffect(() => {
        const fetchImages = async () => {
            try {
                const res = await fetch('/api/gallery');
                const data = await res.json();
                if (data.images && data.images.length > 0) {
                    // Fisher-Yates shuffle
                    const shuffled = [...data.images];
                    for (let i = shuffled.length - 1; i > 0; i--) {
                        const j = Math.floor(Math.random() * (i + 1));
                        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
                    }
                    setImages(shuffled);
                } else {
                    setImages(FALLBACK_IMAGES);
                }
            } catch (e) {
                setImages(FALLBACK_IMAGES);
            } finally {
                setIsLoading(false);
            }
        };
        fetchImages();
    }, []);

    // Split images into 3 columns
    const col1 = images.filter((_, i) => i % 3 === 0);
    const col2 = images.filter((_, i) => i % 3 === 1);
    const col3 = images.filter((_, i) => i % 3 === 2);

    return (
        <section ref={containerRef} className="py-16 sm:py-24 lg:py-32 px-4 sm:px-6 bg-black overflow-hidden relative min-h-[500px] sm:min-h-[600px] lg:min-h-[800px]">
            {/* Header */}
            <div className="max-w-7xl mx-auto mb-20 relative z-10 flex justify-between items-end border-b border-white/10 pb-8">
                <div>
                    <h2 className="text-4xl font-bold text-white tracking-tighter mb-2">Made with FlyPic</h2>
                    <p className="text-neutral-500">Purely generated. No post-processing.</p>
                </div>
                <div className="hidden md:block font-mono text-xs text-neutral-600 text-right">
                    LIVE_FEED<br />
                    VERCEL_BLOB_STORE
                </div>
            </div>

            {/* Parallax Grid */}
            <div className="h-[500px] sm:h-[600px] lg:h-[800px] flex gap-3 sm:gap-4 lg:gap-6 justify-center items-start overflow-hidden relative">
                {/* Gradient Overlays for smooth fade */}
                <div className="absolute top-0 left-0 w-full h-32 bg-gradient-to-b from-black to-transparent z-10 pointer-events-none"></div>
                <div className="absolute bottom-0 left-0 w-full h-32 bg-gradient-to-t from-black to-transparent z-10 pointer-events-none"></div>

                {isLoading ? (
                    <div className="w-full flex justify-center items-center text-neutral-500 animate-pulse">
                        Loading Gallery...
                    </div>
                ) : (
                    <>
                        <Column images={col1} y={y1} />
                        <Column images={col2} y={y2} className="mt-[-100px]" />
                        <Column images={col3} y={y3} />
                    </>
                )}
            </div>
        </section>
    );
};

const Column = ({ images, y, className }: { images: string[], y: any, className?: string }) => (
    <motion.div
        style={{ y }}
        className={cn("flex flex-col gap-3 sm:gap-4 lg:gap-6 w-1/2 sm:w-1/3 min-w-0", className)}
    >
        {images.map((src, i) => (
            <div key={i} className="relative aspect-square rounded-lg overflow-hidden group cursor-pointer border border-white/5 hover:border-white/20 transition-colors bg-neutral-900 shrink-0">
                <img
                    src={src}
                    alt="Generated Art"
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110 opacity-0 animate-fade-in"
                    onLoad={(e) => (e.target as HTMLImageElement).classList.remove('opacity-0')}
                    loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
            </div>
        ))}
        {/* Duplicate for infinite feel */}
        {images.map((src, i) => (
            <div key={`dup-${i}`} className="relative aspect-square rounded-lg overflow-hidden group cursor-pointer border border-white/5 hover:border-white/20 transition-colors bg-neutral-900 shrink-0">
                <img
                    src={src}
                    alt="Generated Art"
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110 opacity-0 animate-fade-in"
                    onLoad={(e) => (e.target as HTMLImageElement).classList.remove('opacity-0')}
                    loading="lazy"
                />
            </div>
        ))}
    </motion.div>
);
