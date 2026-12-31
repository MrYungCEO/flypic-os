'use client';

/**
 * StudioMobileDock
 *
 * Production-grade bottom navigation for the FlyPic studio on phones.
 *
 * - 5 primary tabs that cover ~90% of mobile usage (Home, Generate, Video,
 *   Design Agent, More).
 * - "More" opens a full bottom-sheet listing every other AppMode, grouped
 *   by category, with 44px+ touch targets.
 * - Respects iPhone home-bar with `pb-safe-dock` utility.
 * - Admin-only entries are passed in by the caller so we don't leak roles.
 */

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Home, Wand2, Film, Bot, MoreHorizontal, X, Image as ImageIcon, Edit3,
    Users, Crop, ZoomIn, Eraser, Sparkles, Palette, Layers, Workflow, Calendar,
    GitBranch, Shuffle, Camera, MapPin, Package, FolderOpen, BookOpen, PenTool,
    Activity, Gift, User, CreditCard, KeyRound, BarChart3, LayoutDashboard, Shield,
} from 'lucide-react';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { AppMode } from '@/types';

// ── Tab definition ─────────────────────────────────────────────

type TabDef = { id: AppMode; label: string; icon: React.ReactNode };

const PRIMARY_TABS: TabDef[] = [
    { id: AppMode.DASHBOARD, label: 'Home', icon: <Home className="w-5 h-5" /> },
    { id: AppMode.GENERATE, label: 'Generate', icon: <Wand2 className="w-5 h-5" /> },
    { id: AppMode.VIDEO, label: 'Video', icon: <Film className="w-5 h-5" /> },
    { id: AppMode.DESIGN_AGENT, label: 'Agent', icon: <Bot className="w-5 h-5" /> },
];

type SheetGroup = { title: string; items: TabDef[] };

const MORE_GROUPS: SheetGroup[] = [
    {
        title: 'Create',
        items: [
            { id: AppMode.EDIT, label: 'Edit', icon: <Edit3 className="w-4 h-4" /> },
            { id: AppMode.FACE_SWAP, label: 'Face Swap', icon: <Shuffle className="w-4 h-4" /> },
            { id: AppMode.STORYBOARD, label: 'Storyboard', icon: <Layers className="w-4 h-4" /> },
            { id: AppMode.MOTION_TRANSFER, label: 'Motion', icon: <Activity className="w-4 h-4" /> },
            { id: AppMode.CANVAS, label: 'Canvas', icon: <PenTool className="w-4 h-4" /> },
            { id: AppMode.SKIN_ENHANCE, label: 'Skin', icon: <Sparkles className="w-4 h-4" /> },
        ],
    },
    {
        title: 'Tools',
        items: [
            { id: AppMode.CROP, label: 'Crop', icon: <Crop className="w-4 h-4" /> },
            { id: AppMode.UPSCALE, label: 'Upscale', icon: <ZoomIn className="w-4 h-4" /> },
            { id: AppMode.BG_REMOVE, label: 'BG Remove', icon: <Eraser className="w-4 h-4" /> },
            { id: AppMode.PROMPT_LIBRARY, label: 'Prompts', icon: <BookOpen className="w-4 h-4" /> },
        ],
    },
    {
        title: 'Automate',
        items: [
            { id: AppMode.WORKFLOWS, label: 'Workflows', icon: <Workflow className="w-4 h-4" /> },
            { id: AppMode.SCHEDULED, label: 'Scheduled', icon: <Calendar className="w-4 h-4" /> },
            { id: AppMode.BUILDER, label: 'Builder', icon: <GitBranch className="w-4 h-4" /> },
        ],
    },
    {
        title: 'Library',
        items: [
            { id: AppMode.HISTORY, label: 'History', icon: <ImageIcon className="w-4 h-4" /> },
            { id: AppMode.PROJECTS, label: 'Projects', icon: <FolderOpen className="w-4 h-4" /> },
            { id: AppMode.ASSETS, label: 'Assets', icon: <Package className="w-4 h-4" /> },
            { id: AppMode.CHARACTERS, label: 'Characters', icon: <Users className="w-4 h-4" /> },
            { id: AppMode.LOCATIONS, label: 'Locations', icon: <MapPin className="w-4 h-4" /> },
            { id: AppMode.PROPS, label: 'Props', icon: <Camera className="w-4 h-4" /> },
            { id: AppMode.COMMUNITY, label: 'Community', icon: <Users className="w-4 h-4" /> },
            { id: AppMode.COURSES, label: 'Learn', icon: <BookOpen className="w-4 h-4" /> },
        ],
    },
    {
        title: 'Account',
        items: [
            { id: AppMode.REFERRALS, label: 'Referrals', icon: <Gift className="w-4 h-4" /> },
            { id: AppMode.BILLING, label: 'Billing', icon: <CreditCard className="w-4 h-4" /> },
            { id: AppMode.USAGE, label: 'Usage', icon: <BarChart3 className="w-4 h-4" /> },
            { id: AppMode.SETTINGS, label: 'Settings', icon: <User className="w-4 h-4" /> },
        ],
    },
];

interface StudioMobileDockProps {
    activeTab: AppMode;
    onTabChange: (tab: AppMode) => void;
    isAdmin?: boolean;
    onAdminClick?: () => void;
    /** @deprecated credits are retired (pure BYOK) — ignored, never rendered */
    credits?: number;
}

export function StudioMobileDock({ activeTab, onTabChange, isAdmin, onAdminClick }: StudioMobileDockProps) {
    const [sheetOpen, setSheetOpen] = React.useState(false);

    // Whether the active tab lives in the More sheet (not the primary 4)
    const isMoreActive = !PRIMARY_TABS.some((t) => t.id === activeTab);

    // Lock body scroll when sheet open
    useEffect(() => {
        if (!sheetOpen) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, [sheetOpen]);

    const handleSelect = (id: AppMode) => {
        onTabChange(id);
        setSheetOpen(false);
    };

    return (
        <>
            {/* ── Bottom dock (fixed) ────────────────────────────── */}
            <nav
                role="navigation"
                aria-label="Main navigation"
                className="lg:hidden fixed bottom-0 inset-x-0 z-40 pb-[calc(env(safe-area-inset-bottom)+0.25rem)] pointer-events-none"
            >
                <div className="pointer-events-auto mx-auto max-w-[520px] px-3">
                    <div
                        className="relative rounded-2xl border border-white/[0.08] backdrop-blur-xl shadow-[0_8px_32px_-4px_rgba(0,0,0,0.4)]"
                        style={{ background: 'linear-gradient(180deg, rgba(18,14,28,0.92), rgba(10,8,18,0.95))' }}
                    >
                        <div className="grid grid-cols-5">
                            {PRIMARY_TABS.map((tab) => (
                                <DockTab
                                    key={tab.id}
                                    label={tab.label}
                                    icon={tab.icon}
                                    active={activeTab === tab.id}
                                    onClick={() => onTabChange(tab.id)}
                                />
                            ))}
                            <DockTab
                                label="More"
                                icon={<MoreHorizontal className="w-5 h-5" />}
                                active={isMoreActive || sheetOpen}
                                onClick={() => setSheetOpen((v) => !v)}
                            />
                        </div>
                    </div>
                </div>
            </nav>

            {/* ── More sheet ─────────────────────────────────────── */}
            <AnimatePresence>
                {sheetOpen && (
                    <motion.div
                        className="lg:hidden fixed inset-0 z-50"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                    >
                        <div
                            className="absolute inset-0 bg-black/70 backdrop-blur-md"
                            onClick={() => setSheetOpen(false)}
                        />
                        <motion.div
                            role="dialog"
                            aria-label="All sections"
                            initial={{ y: '100%' }}
                            animate={{ y: 0 }}
                            exit={{ y: '100%' }}
                            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
                            className="absolute bottom-0 inset-x-0 max-h-[85vh] overflow-y-auto rounded-t-3xl border-t border-white/[0.08] bg-[#0a0812] shadow-[0_-16px_48px_-8px_rgba(0,0,0,0.6)]"
                        >
                            {/* Grab handle */}
                            <div className="sticky top-0 z-10 px-5 pt-3 pb-1 bg-[#0a0812]/95 backdrop-blur-xl border-b border-white/[0.04]">
                                <div className="mx-auto w-10 h-1 rounded-full bg-white/20 mb-3" />
                                <div className="flex items-center justify-between pb-3">
                                    <div>
                                        <h3 className="text-sm font-bold text-white">All sections</h3>
                                        <button
                                            type="button"
                                            onClick={() => { setSheetOpen(false); openProviderSetup(); }}
                                            className="text-[11px] text-neutral-400 hover:text-white flex items-center gap-1 mt-0.5 transition-colors"
                                        >
                                            <KeyRound className="w-3 h-3 text-emerald-400" />
                                            AI keys — unlimited with your own keys
                                        </button>
                                    </div>
                                    <button
                                        onClick={() => setSheetOpen(false)}
                                        aria-label="Close"
                                        className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-neutral-400 hover:text-white transition-colors"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            <div className="px-5 pt-2 pb-8 space-y-6">
                                {MORE_GROUPS.map((group) => (
                                    <section key={group.title}>
                                        <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-2 px-1">
                                            {group.title}
                                        </h4>
                                        <div className="grid grid-cols-4 gap-2">
                                            {group.items.map((item) => {
                                                const isActive = activeTab === item.id;
                                                return (
                                                    <button
                                                        key={item.id}
                                                        onClick={() => handleSelect(item.id)}
                                                        className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-all min-h-[72px] ${
                                                            isActive
                                                                ? 'bg-violet-500/15 border-violet-500/30 text-white'
                                                                : 'bg-white/[0.03] border-white/[0.05] text-neutral-300 active:bg-white/[0.06]'
                                                        }`}
                                                    >
                                                        <span className={isActive ? 'text-violet-300' : 'text-neutral-400'}>
                                                            {item.icon}
                                                        </span>
                                                        <span className="text-[11px] font-medium leading-tight text-center">{item.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </section>
                                ))}

                                {isAdmin && (
                                    <section>
                                        <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-2 px-1">Admin</h4>
                                        <button
                                            onClick={() => { onAdminClick?.(); setSheetOpen(false); }}
                                            className="w-full flex items-center gap-3 p-3 rounded-xl bg-amber-500/[0.08] border border-amber-500/20 text-amber-300 hover:bg-amber-500/[0.12] transition-colors"
                                        >
                                            <Shield className="w-4 h-4" />
                                            <span className="text-sm font-medium">Admin Console</span>
                                        </button>
                                    </section>
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}

// ── Individual dock tab ─────────────────────────────────────────

function DockTab({
    label, icon, active, onClick,
}: { label: string; icon: React.ReactNode; active: boolean; onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 px-1 min-h-[56px] transition-colors ${
                active ? 'text-white' : 'text-neutral-500 active:text-neutral-300'
            }`}
            data-density="compact"
        >
            {active && (
                <motion.span
                    layoutId="studio-dock-active"
                    className="absolute inset-x-3 top-1 h-1 rounded-full bg-gradient-to-r from-violet-400 to-purple-500"
                    transition={{ type: 'spring', damping: 24, stiffness: 400 }}
                />
            )}
            <span className={`transition-transform ${active ? 'scale-105' : ''}`}>{icon}</span>
            <span className="text-[10px] font-medium leading-none mt-0.5">{label}</span>
        </button>
    );
}

export default StudioMobileDock;
