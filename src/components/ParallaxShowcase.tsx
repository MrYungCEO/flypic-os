'use client';

import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { Card } from './Card';

const ART_ITEMS = [
    { id: 1, title: 'Abstract Dreams', color: 'from-pink-500 to-rose-500' },
    { id: 2, title: 'Neon Nights', color: 'from-blue-500 to-cyan-500' },
    { id: 3, title: 'Digital Nature', color: 'from-green-500 to-emerald-500' },
    { id: 4, title: 'Cyber Punk', color: 'from-purple-500 to-violet-500' },
    { id: 5, title: 'Future Tech', color: 'from-orange-500 to-amber-500' },
];

export function ParallaxShowcase() {
    const targetRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: targetRef,
    });

    const x = useTransform(scrollYProgress, [0, 1], ["1%", "-75%"]);

    return (
        <section ref={targetRef} className="relative h-[300vh]">
            <div className="sticky top-0 flex h-screen items-center overflow-hidden">
                <div className="absolute top-10 left-10 z-10">
                    <h2 className="text-4xl font-bold mb-2">Featured Gallery</h2>
                    <p className="text-gray-400">Scroll to explore our collection</p>
                </div>

                <motion.div style={{ x }} className="flex gap-8 px-10 pt-20">
                    {ART_ITEMS.map((item) => (
                        <Card
                            key={item.id}
                            className="h-[500px] w-[350px] md:w-[450px] flex-shrink-0 p-0 overflow-hidden group relative border-0 bg-white/5"
                        >
                            <div className={`absolute inset-0 bg-gradient-to-br ${item.color} opacity-20 group-hover:opacity-30 transition-opacity duration-500`} />
                            <div className="absolute inset-0 flex items-center justify-center">
                                <span className="text-3xl font-bold text-white/20 group-hover:text-white/40 transition-colors">
                                    Placeholder {item.id}
                                </span>
                            </div>
                            <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/80 to-transparent">
                                <h3 className="text-xl font-bold">{item.title}</h3>
                            </div>
                        </Card>
                    ))}
                </motion.div>
            </div>
        </section>
    );
}
