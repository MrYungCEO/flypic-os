'use client';

import React, { useEffect, useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Heart, Sparkles } from 'lucide-react';

interface GalleryItem {
    id: string;
    url: string;
    prompt?: string;
    likeCount?: number;
}

export default function LandingGallery() {
    const [items, setItems] = useState<GalleryItem[]>([]);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        fetch('/api/gallery?limit=16&sort=trending')
            .then(r => r.json())
            .then(d => {
                const images = (d.images || d.generations || []).filter((g: any) => g.url || g.imageUrl);
                setItems(images.map((g: any) => ({
                    id: g.id,
                    url: g.url || g.imageUrl,
                    prompt: g.prompt,
                    likeCount: g.likeCount || g._count?.likes || 0,
                })));
            })
            .catch(() => {});
    }, []);

    // Auto-scroll animation
    useEffect(() => {
        const el = scrollRef.current;
        if (!el || items.length === 0) return;
        let animId: number;
        let pos = 0;
        const speed = 0.3;

        const scroll = () => {
            pos += speed;
            if (pos >= el.scrollWidth / 2) pos = 0;
            el.scrollLeft = pos;
            animId = requestAnimationFrame(scroll);
        };

        // Pause on hover
        const pause = () => cancelAnimationFrame(animId);
        const resume = () => { animId = requestAnimationFrame(scroll); };

        el.addEventListener('mouseenter', pause);
        el.addEventListener('mouseleave', resume);
        animId = requestAnimationFrame(scroll);

        return () => {
            cancelAnimationFrame(animId);
            el.removeEventListener('mouseenter', pause);
            el.removeEventListener('mouseleave', resume);
        };
    }, [items]);

    if (items.length < 4) return null;

    // Duplicate for seamless scroll
    const displayItems = [...items, ...items];

    return (
        <section className="relative z-10 py-16 lg:py-24 overflow-hidden" data-section="community-gallery">
            <div className="text-center mb-10 px-6">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-pink-500/20 bg-pink-500/[0.06] mb-5">
                    <Sparkles className="w-3.5 h-3.5 text-pink-400" />
                    <span className="text-[10px] font-bold text-pink-400 uppercase tracking-[0.2em]">Made with FlyPic</span>
                </div>
                <h2 className="text-2xl lg:text-4xl font-light tracking-tight text-neutral-300">
                    See what creators are{' '}
                    <span className="bg-gradient-to-r from-pink-300 to-rose-300 bg-clip-text text-transparent">building right now.</span>
                </h2>
            </div>

            <div
                ref={scrollRef}
                className="flex gap-4 overflow-x-hidden px-4"
                style={{ scrollBehavior: 'auto' }}
            >
                {displayItems.map((item, i) => (
                    <motion.div
                        key={`${item.id}-${i}`}
                        className="group relative flex-shrink-0 w-[200px] sm:w-[240px] lg:w-[280px] rounded-2xl overflow-hidden border border-white/[0.06] hover:border-white/[0.15] transition-all duration-500 hover:shadow-[0_0_30px_-8px_rgba(236,72,153,0.15)]"
                        whileHover={{ y: -4 }}
                    >
                        <img
                            src={item.url}
                            alt=""
                            className="w-full aspect-[3/4] object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-500"
                            loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                        <div className="absolute bottom-0 inset-x-0 p-3 opacity-0 group-hover:opacity-100 transition-opacity duration-500">
                            {item.prompt && (
                                <p className="text-[10px] text-white/70 line-clamp-2 mb-1.5 leading-relaxed">{item.prompt}</p>
                            )}
                            {item.likeCount > 0 && (
                                <div className="flex items-center gap-1 text-pink-400">
                                    <Heart className="w-3 h-3" fill="currentColor" />
                                    <span className="text-[10px] font-semibold">{item.likeCount}</span>
                                </div>
                            )}
                        </div>
                    </motion.div>
                ))}
            </div>

            {/* Fade edges */}
            <div className="absolute left-0 top-0 bottom-0 w-20 bg-gradient-to-r from-[#08080c] to-transparent pointer-events-none z-10" />
            <div className="absolute right-0 top-0 bottom-0 w-20 bg-gradient-to-l from-[#08080c] to-transparent pointer-events-none z-10" />

            <div className="mt-8 mx-auto max-w-md h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
        </section>
    );
}
