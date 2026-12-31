'use client';

import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import Link from 'next/link';

interface CarouselItem {
    id: string;
    title: string;
    description: string | null;
    imageUrl: string;
    toolId: string;
    badgeText: string | null;
    badgeColor: string | null;
}

interface ToolsCarouselProps {
    items: CarouselItem[];
}

export default function ToolsCarousel({ items }: ToolsCarouselProps) {
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    const scrollLeft = () => {
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollBy({ left: -400, behavior: 'smooth' });
        }
    };

    const scrollRight = () => {
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollBy({ left: 400, behavior: 'smooth' });
        }
    };

    const getToolRoute = (toolId: string) => {
        switch (toolId) {
            case 'generate':
                return '/app?tab=generate';
            case 'edit':
                return '/app?tab=edit';
            case 'storyboard':
                return '/app?tab=storyboard';
            case 'angles':
                return '/app?tab=angles';
            default:
                return '/app';
        }
    };

    if (items.length === 0) {
        return null;
    }

    return (
        <div className="mb-12">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-purple-900/30 to-purple-950/40 backdrop-blur-sm border border-purple-500/20 shadow-2xl shadow-purple-900/20 py-12 px-8">
                <div className="flex items-center gap-8">
                    <div className="flex-shrink-0 space-y-6" style={{ width: '320px' }}>
                        <div>
                            <h2 className="text-4xl font-bold text-white mb-1">HOW WILL YOU</h2>
                            <h2 className="text-4xl font-bold bg-gradient-to-r from-purple-400 to-purple-600 bg-clip-text text-transparent">MAKE YOUR MARK?</h2>
                        </div>
                        <p className="text-neutral-400 text-sm">
                            Create authentic images and videos with natural texture and easy style
                        </p>
                        <Link
                            href="/app"
                            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg font-semibold text-sm transition-all hover:scale-105 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white shadow-lg"
                        >
                            <span>Explore all tools</span>
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                            </svg>
                        </Link>
                    </div>

                    <div className="relative flex items-center gap-4 flex-1 min-w-0">
                        <button
                            onClick={scrollLeft}
                            className="flex-shrink-0 p-3 rounded-full bg-purple-900/40 backdrop-blur-md border border-purple-500/30 hover:bg-purple-800/50 transition-all hover:scale-110 shadow-lg z-10"
                        >
                            <ChevronLeft className="w-5 h-5 text-white" />
                        </button>

                        <div ref={scrollContainerRef} className="flex-1 min-w-0 overflow-x-auto scrollbar-styled">
                            <div className="flex gap-4 pb-2">
                                {items.map((item) => (
                                    <Link
                                        key={item.id}
                                        href={getToolRoute(item.toolId)}
                                        className="group relative flex-shrink-0 w-48 rounded-xl overflow-hidden border border-purple-500/20 hover:border-purple-400/40 transition-all duration-300"
                                    >
                                        {item.badgeText && (
                                            <div className="absolute top-2 right-2 z-10">
                                                <div
                                                    className="px-2 py-1 rounded text-xs font-bold text-white"
                                                    style={{ backgroundColor: item.badgeColor || '#a855f7' }}
                                                >
                                                    {item.badgeText}
                                                </div>
                                            </div>
                                        )}

                                        {item.imageUrl ? (
                                            <div className="aspect-[4/3] overflow-hidden">
                                                <img
                                                    src={item.imageUrl}
                                                    alt={item.title}
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                />
                                            </div>
                                        ) : (
                                            <div className="aspect-[4/3] bg-neutral-800 flex items-center justify-center">
                                                <Layers className="w-12 h-12 text-neutral-600" />
                                            </div>
                                        )}

                                        <div className="p-3 bg-purple-900/60 backdrop-blur-sm flex items-center justify-between border-t border-purple-500/20">
                                            <span className="text-white text-sm font-medium">{item.title}</span>
                                            <svg className="w-4 h-4 text-white/60 group-hover:text-white group-hover:translate-x-0.5 transition-all" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                            </svg>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </div>

                        <button
                            onClick={scrollRight}
                            className="flex-shrink-0 p-3 rounded-full bg-purple-900/40 backdrop-blur-md border border-purple-500/30 hover:bg-purple-800/50 transition-all hover:scale-110 shadow-lg z-10"
                        >
                            <ChevronRight className="w-5 h-5 text-white" />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
