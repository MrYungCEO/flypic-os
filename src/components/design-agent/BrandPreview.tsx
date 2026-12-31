'use client';

import { Sparkles, ArrowRight, Star } from 'lucide-react';

interface BrandPreviewProps {
    brandName?: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    backgroundColor: string;
    logoUrl?: string;
}

export function BrandPreview({
    brandName = 'Your Brand',
    primaryColor = '#6366F1',
    secondaryColor = '#EC4899',
    accentColor = '#F59E0B',
    backgroundColor = '#1F2937',
    logoUrl,
}: BrandPreviewProps) {
    return (
        <div className="bg-neutral-800/50 border border-white/10 rounded-2xl p-6 relative overflow-hidden">
            <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-400" />
                Live Preview
            </h3>
            
            {/* Preview Container */}
            <div 
                className="rounded-xl overflow-hidden border border-white/5"
                style={{ backgroundColor }}
            >
                {/* Header */}
                <div 
                    className="p-4 flex items-center justify-between"
                    style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
                >
                    <div className="flex items-center gap-3">
                        {logoUrl ? (
                            <img src={logoUrl} alt="Logo" className="w-8 h-8 rounded-lg object-cover" />
                        ) : (
                            <div 
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-sm font-bold"
                                style={{ backgroundColor: 'rgba(255,255,255,0.2)' }}
                            >
                                {brandName.charAt(0)}
                            </div>
                        )}
                        <span className="text-white font-semibold">{brandName}</span>
                    </div>
                    <button 
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-white"
                        style={{ backgroundColor: accentColor }}
                    >
                        CTA Button
                    </button>
                </div>
                
                {/* Content */}
                <div className="p-4">
                    <div className="mb-4">
                        <h4 className="text-white font-medium mb-1">Sample Heading</h4>
                        <p className="text-white/60 text-sm">
                            This is how your brand colors will look in designs.
                        </p>
                    </div>
                    
                    {/* Sample Cards */}
                    <div className="grid grid-cols-2 gap-2">
                        <div 
                            className="p-3 rounded-lg"
                            style={{ backgroundColor: `${primaryColor}20` }}
                        >
                            <div className="flex items-center gap-2 mb-2">
                                <Star className="w-4 h-4" style={{ color: primaryColor }} />
                                <span className="text-xs font-medium" style={{ color: primaryColor }}>
                                    Primary
                                </span>
                            </div>
                            <div className="text-xs text-white/60">Featured</div>
                        </div>
                        <div 
                            className="p-3 rounded-lg"
                            style={{ backgroundColor: `${secondaryColor}20` }}
                        >
                            <div className="flex items-center gap-2 mb-2">
                                <Sparkles className="w-4 h-4" style={{ color: secondaryColor }} />
                                <span className="text-xs font-medium" style={{ color: secondaryColor }}>
                                    Secondary
                                </span>
                            </div>
                            <div className="text-xs text-white/60">Highlight</div>
                        </div>
                    </div>
                    
                    {/* CTA */}
                    <button 
                        className="w-full mt-4 py-2.5 rounded-lg text-sm font-medium text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                        style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
                    >
                        Sample Action
                        <ArrowRight className="w-4 h-4" />
                    </button>
                </div>
            </div>
            
            {/* Color Legend */}
            <div className="mt-4 flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded" style={{ backgroundColor: primaryColor }} />
                    <span className="text-xs text-neutral-400">Primary</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded" style={{ backgroundColor: secondaryColor }} />
                    <span className="text-xs text-neutral-400">Secondary</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded" style={{ backgroundColor: accentColor }} />
                    <span className="text-xs text-neutral-400">Accent</span>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded border border-white/20" style={{ backgroundColor }} />
                    <span className="text-xs text-neutral-400">Background</span>
                </div>
            </div>
        </div>
    );
}

export default BrandPreview;
