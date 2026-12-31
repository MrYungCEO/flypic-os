'use client';

import React, { useState, useCallback } from 'react';
import { Layers, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { DashboardGallery } from './DashboardGallery';

interface Generation {
    id: string;
    imageUrl: string;
    prompt: string;
    createdAt: Date;
    type?: string;
}

interface RecentGalleryClientProps {
    recentGenerations: Generation[];
    totalCount: number;
}

export const RecentGalleryClient: React.FC<RecentGalleryClientProps> = ({ 
    recentGenerations, 
    totalCount 
}) => {
    const [generations, setGenerations] = useState(recentGenerations);

    const handleDeleted = useCallback((deletedIds: string[]) => {
        setGenerations(prev => prev.filter(g => !deletedIds.includes(g.id)));
    }, []);

    const handleCreated = useCallback((gen: Generation) => {
        setGenerations(prev => [gen, ...prev]);
    }, []);

    return (
        <section className="glass-panel rounded-2xl lg:rounded-3xl p-5 md:p-6 hud-corners">
            <div className="flex items-center justify-between mb-6 relative z-10">
                <div>
                    <div className="flex items-center gap-3 mb-1">
                        <div className="p-2 rounded-lg bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/20">
                            <Layers className="w-4 h-4 text-purple-400" />
                        </div>
                        <h2 className="text-xl font-bold text-white">
                            <span className="hidden sm:inline">Recent Creations</span>
                            <span className="sm:hidden">Gallery</span>
                        </h2>
                        <span className="hud-label glass-card-light px-2.5 py-1 rounded text-purple-400">
                            {totalCount} TOTAL
                        </span>
                    </div>
                    <p className="text-xs text-neutral-500 ml-11 hidden sm:block font-mono">OUTPUT_GALLERY.RECENT</p>
                </div>
                <Link 
                    href="/app?mode=history" 
                    className="text-sm font-medium text-purple-400 hover:text-purple-300 transition-colors flex items-center gap-1 group glass-button px-4 py-2 rounded-xl"
                >
                    <span className="hidden sm:inline">FULL ARCHIVE</span> 
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </Link>
            </div>

            {/* Masonry Grid - Natural Aspect Ratios */}
            <div className="columns-2 md:columns-3 lg:columns-4 gap-3 md:gap-4">
                {/* Create New Card */}
                <div className="break-inside-avoid mb-3 md:mb-4">
                    <Link 
                        href="/" 
                        className="group relative block rounded-2xl overflow-hidden transition-all duration-300 hover:-translate-y-2"
                    >
                        {/* Glow halo */}
                        <div className="absolute -inset-2 bg-gradient-to-br from-purple-500/20 to-pink-500/20 rounded-3xl opacity-0 group-hover:opacity-100 blur-xl transition-opacity duration-500" />
                        
                        <div className="relative glass-card border-dashed border-white/10 hover:border-purple-500/30 flex flex-col items-center justify-center text-center p-8 md:p-10 cursor-pointer rounded-2xl hud-corners aspect-[4/5]">
                            <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl glass-card-light flex items-center justify-center mb-4 group-hover:scale-110 group-hover:glow-purple transition-all duration-300">
                                <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-neutral-500 group-hover:text-purple-400 transition-colors"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
                            </div>
                            <h3 className="text-base md:text-lg font-semibold text-white mb-1">New Creation</h3>
                            <p className="text-xs text-neutral-500 group-hover:text-neutral-400 transition-colors max-w-[150px] hidden sm:block font-mono">
                                INIT_GENERATION
                            </p>
                        </div>
                    </Link>
                </div>

                <DashboardGallery generations={generations} onDeleted={handleDeleted} onCreated={handleCreated} />
            </div>
        </section>
    );
};

export default RecentGalleryClient;
