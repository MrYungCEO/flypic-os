'use client';

import React, { useRef, useState } from 'react';
import { Lock } from 'lucide-react';

interface StudioNavItemProps {
    icon: React.ReactNode;
    label: string;
    isActive: boolean;
    onClick: () => void;
    themeGradient: string;
    themeTextColor: string;
    themeIconColor: string;
    isLightTheme?: boolean;
    collapsed?: boolean;
    /** Feature is not on the user's plan — show a lock badge */
    locked?: boolean;
}

export function StudioNavItem({
    icon,
    label,
    isActive,
    onClick,
    themeGradient,
    themeTextColor,
    themeIconColor,
    isLightTheme = false,
    collapsed = false,
    locked = false,
}: StudioNavItemProps) {
    const gradientParts = themeGradient.split(' ');
    const fromColor = gradientParts[0] || 'from-purple-600';
    const toColor = gradientParts[1] || 'to-indigo-600';
    const isActiveStrict = isActive === true;

    const btnRef = useRef<HTMLButtonElement>(null);
    const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number } | null>(null);

    const showTooltip = () => {
        if (!collapsed || !btnRef.current) return;
        const rect = btnRef.current.getBoundingClientRect();
        setTooltipPos({ top: rect.top + rect.height / 2, left: rect.right + 10 });
    };
    const hideTooltip = () => setTooltipPos(null);

    if (isLightTheme) {
        return (
            <div className={`w-full ${collapsed ? 'px-1' : 'px-2'} py-0.5`}>
                <button
                    ref={btnRef}
                    onClick={onClick}
                    onMouseEnter={showTooltip}
                    onMouseLeave={hideTooltip}
                    className={`
                        w-full flex items-center justify-center rounded-xl
                        transition-all duration-200 relative outline-none
                        focus:outline-none focus-visible:outline-none
                        ${collapsed ? 'px-0 py-2' : 'gap-3 px-3 py-2.5'}
                        ${isActiveStrict
                            ? 'bg-red-50 text-slate-900'
                            : 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }
                    `}
                >
                    {isActiveStrict && !collapsed && (
                        <div className={`absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gradient-to-b ${fromColor} ${toColor}`} />
                    )}
                    <div className={`p-1.5 rounded-lg ${collapsed ? '' : 'flex-shrink-0'} ${isActiveStrict ? `bg-gradient-to-br ${fromColor} ${toColor}` : 'bg-slate-100'}`}>
                        <span className={`block w-5 h-5 ${isActiveStrict ? 'text-white' : 'text-slate-500'}`}>
                            {icon}
                        </span>
                    </div>
                    {!collapsed && <span className="font-medium text-sm flex-1 text-left">{label}</span>}
                    {locked && !collapsed && <Lock className="w-3.5 h-3.5 flex-shrink-0 text-slate-400" aria-label="Upgrade required" />}
                    {locked && collapsed && <Lock className="absolute right-1 top-1 w-2.5 h-2.5 text-slate-400" aria-hidden />}
                </button>
                {collapsed && tooltipPos && (
                    <div className="fixed z-[9999] px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shadow-lg bg-slate-800 text-white pointer-events-none"
                        style={{ top: tooltipPos.top, left: tooltipPos.left, transform: 'translateY(-50%)' }}>
                        {label}
                    </div>
                )}
            </div>
        );
    }

    // Dark theme — glassmorphism HUD
    return (
        <div className={`w-full ${collapsed ? 'px-1' : 'px-2'} py-[2px]`}>
            <button
                ref={btnRef}
                onClick={onClick}
                onMouseEnter={showTooltip}
                onMouseLeave={hideTooltip}
                className={`
                    w-full flex items-center justify-center rounded-xl
                    transition-all duration-300 relative outline-none
                    focus:outline-none focus-visible:outline-none
                    ${collapsed ? 'px-0 py-2.5' : 'gap-3 px-3 py-2.5 overflow-hidden'}
                    ${isActiveStrict
                        ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] shadow-[0_0_20px_-6px_rgba(139,92,246,0.25)]'
                        : 'bg-transparent border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'
                    }
                `}
            >
                {/* Top reflective edge — active */}
                {isActiveStrict && (
                    <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-400/30 to-transparent`} />
                )}
                {/* Hover top edge — inactive */}
                {!isActiveStrict && (
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/0 group-hover/navitem:via-white/10 to-transparent transition-all duration-500" />
                )}

                {/* Active indicator bar */}
                {isActiveStrict && !collapsed && (
                    <div className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-gradient-to-b ${fromColor} ${toColor} shadow-[0_0_8px_1px_rgba(139,92,246,0.4)]`} />
                )}

                {/* Ambient glow wash on active */}
                {isActiveStrict && (
                    <div className={`absolute inset-0 bg-gradient-to-r from-purple-500/[0.06] via-violet-500/[0.03] to-transparent pointer-events-none`} />
                )}

                {/* Icon — glassmorphic depth */}
                {isActiveStrict ? (
                    <div className={`relative p-1.5 rounded-lg ${collapsed ? '' : 'flex-shrink-0'} bg-gradient-to-br ${fromColor} ${toColor} shadow-[0_0_12px_-2px_rgba(139,92,246,0.5)]`}>
                        <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                        <span className="block w-5 h-5 text-white relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
                            {icon}
                        </span>
                    </div>
                ) : (
                    <div className={`relative p-1.5 rounded-lg ${collapsed ? '' : 'flex-shrink-0'} bg-white/[0.03] group-hover/navitem:bg-white/[0.06] transition-all duration-300 border border-white/[0.04] group-hover/navitem:border-white/[0.08]`}>
                        <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-white/[0.05] to-transparent pointer-events-none opacity-0 group-hover/navitem:opacity-100 transition-opacity duration-300" />
                        <span className="block w-5 h-5 text-neutral-500 group-hover/navitem:text-neutral-300 transition-colors duration-300 relative z-10">
                            {icon}
                        </span>
                    </div>
                )}

                {/* Label */}
                {!collapsed && (
                    <span className={`font-medium text-sm flex-1 text-left transition-colors duration-300 ${
                        isActiveStrict ? 'text-white' : 'text-neutral-500 group-hover/navitem:text-neutral-200'
                    }`}>
                        {label}
                    </span>
                )}
                {locked && !collapsed && <Lock className="relative z-10 w-3.5 h-3.5 flex-shrink-0 text-neutral-600" aria-label="Upgrade required" />}
                {locked && collapsed && <Lock className="absolute right-1 top-1 z-10 w-2.5 h-2.5 text-neutral-500" aria-hidden />}
            </button>
            {/* Fixed-position tooltip — escapes all overflow clipping */}
            {collapsed && tooltipPos && (
                <div className="fixed z-[9999] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap bg-black/90 backdrop-blur-xl border border-white/10 text-white shadow-[0_0_20px_-4px_rgba(0,0,0,0.5)] pointer-events-none"
                    style={{ top: tooltipPos.top, left: tooltipPos.left, transform: 'translateY(-50%)' }}>
                    {label}
                    <div className="absolute right-full top-1/2 -translate-y-1/2 w-0 h-0 border-t-[5px] border-t-transparent border-b-[5px] border-b-transparent border-r-[5px] border-r-white/10" />
                </div>
            )}
        </div>
    );
}
