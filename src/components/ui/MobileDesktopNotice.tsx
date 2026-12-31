'use client';

/**
 * MobileDesktopNotice
 *
 * Rendered in place of heavy desktop-first surfaces (Workflow Builder,
 * Canvas Studio) when the viewport is too small for the tool to be
 * usable. Offers a "Continue anyway" escape hatch for power users who
 * want to try despite the warning.
 */

import { useState } from 'react';
import { Monitor, ArrowRight, AlertTriangle } from 'lucide-react';

interface MobileDesktopNoticeProps {
    title: string;
    description: string;
    children: React.ReactNode;
    /** Min viewport width in px at/below which the notice shows. Default 768. */
    threshold?: number;
}

export function MobileDesktopNotice({
    title,
    description,
    children,
    threshold = 768,
}: MobileDesktopNoticeProps) {
    const [override, setOverride] = useState(false);

    if (override) return <>{children}</>;

    return (
        <>
            {/* On viewports wider than the threshold, just render the feature. */}
            <div className="hidden md:contents">{children}</div>

            {/* On narrow viewports, show the guard card. */}
            <div
                className="md:hidden flex flex-col items-center justify-center text-center px-6 py-12 min-h-full"
                style={{ minHeight: 'calc(100dvh - 10rem)' }}
            >
                <div className="relative mb-6">
                    <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-violet-500/15 to-purple-500/10 border border-violet-500/20 flex items-center justify-center">
                        <Monitor className="w-9 h-9 text-violet-300" />
                    </div>
                    <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                    </div>
                </div>
                <h2 className="text-lg font-bold text-white mb-2">{title}</h2>
                <p className="text-sm text-neutral-400 max-w-xs leading-relaxed mb-6">{description}</p>
                <div className="w-full max-w-xs space-y-2">
                    <button
                        onClick={() => setOverride(true)}
                        className="w-full py-3 rounded-xl bg-white/[0.06] border border-white/[0.08] text-white text-sm font-medium hover:bg-white/[0.1] transition-colors flex items-center justify-center gap-2"
                    >
                        Continue anyway
                        <ArrowRight className="w-4 h-4" />
                    </button>
                    <p className="text-[11px] text-neutral-600 pt-2">
                        Tip: open this page on a laptop or desktop for the full experience.
                    </p>
                </div>
            </div>
        </>
    );
}

export default MobileDesktopNotice;
