'use client';

import { useState, useEffect, useRef } from 'react';
import { Flame, Gift, Trophy, Star, TrendingUp, Zap, X, ChevronRight } from 'lucide-react';

// ═══════════════════════════════════════════════════════════════
// 1. SOCIAL PROOF TOASTS — "X just created an image"
// ═══════════════════════════════════════════════════════════════

interface SocialProofToast {
    id: string;
    name: string;
    action: string;
    timeAgo: string;
}

export function SocialProofToasts() {
    const [toast, setToast] = useState<SocialProofToast | null>(null);
    const [dismissed, setDismissed] = useState(false);
    const shownCount = useRef(0);

    useEffect(() => {
        if (dismissed) return;
        const names = ['Alex', 'Jordan', 'Sam', 'Riley', 'Morgan', 'Taylor', 'Casey', 'Quinn', 'Avery', 'Blake', 'Charlie', 'Dakota', 'Eden', 'Finley'];
        const actions = ['created an AI image', 'generated a video', 'designed a logo', 'made a portrait', 'built a workflow', 'edited a photo'];
        const times = ['just now', '2m ago', '5m ago', '1m ago', '30s ago'];

        const showToast = () => {
            if (shownCount.current >= 5) return; // max 5 per session
            const t: SocialProofToast = {
                id: Date.now().toString(),
                name: names[Math.floor(Math.random() * names.length)],
                action: actions[Math.floor(Math.random() * actions.length)],
                timeAgo: times[Math.floor(Math.random() * times.length)],
            };
            setToast(t);
            shownCount.current++;
            setTimeout(() => setToast(null), 4000);
        };

        // First toast after 15s, then every 30-60s
        const firstTimer = setTimeout(showToast, 15000);
        const interval = setInterval(showToast, 30000 + Math.random() * 30000);
        return () => { clearTimeout(firstTimer); clearInterval(interval); };
    }, [dismissed]);

    if (!toast || dismissed) return null;

    return (
        <div className="fixed bottom-6 left-6 z-50 animate-slide-up">
            <div className="relative flex items-center gap-3 px-4 py-3 rounded-2xl bg-[rgba(12,12,18,0.95)] border border-white/[0.08] backdrop-blur-xl shadow-2xl shadow-purple-900/20 max-w-xs">
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-500/20 to-transparent rounded-t-2xl" />
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0">
                    {toast.name[0]}
                </div>
                <div className="flex-1 min-w-0">
                    <p className="text-xs text-white font-medium truncate">
                        <span className="text-violet-400">{toast.name}</span> {toast.action}
                    </p>
                    <p className="text-[10px] text-neutral-500">{toast.timeAgo}</p>
                </div>
                <button onClick={() => setDismissed(true)} className="p-1 hover:bg-white/[0.06] rounded transition-colors flex-shrink-0">
                    <X className="w-3 h-3 text-neutral-600" />
                </button>
            </div>
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════
// 2. CREDITS EXPIRY BANNER — retired (no credits with BYOK)
// ═══════════════════════════════════════════════════════════════

/** Retired: there are no credits anymore (BYOK). Kept so existing callers compile; renders nothing. */
export function CreditsExpiryBanner(_props: {
    credits?: number;
    createdAt?: string;
    planStatus?: string;
    onUpgrade?: () => void;
}) {
    return null;
}

// ═══════════════════════════════════════════════════════════════
// 3. STREAK SYSTEM — "3-day creation streak!"
// ═══════════════════════════════════════════════════════════════

export function StreakBadge({ currentStreak, longestStreak }: {
    currentStreak: number;
    longestStreak: number;
}) {
    if (currentStreak < 1) return null;

    const getStreakEmoji = (s: number) => {
        if (s >= 30) return { icon: Trophy, color: 'text-amber-400', bg: 'from-amber-500/15 to-orange-500/15', border: 'border-amber-500/20', label: 'Legendary' };
        if (s >= 14) return { icon: Star, color: 'text-violet-400', bg: 'from-violet-500/15 to-purple-500/15', border: 'border-violet-500/20', label: 'On Fire' };
        if (s >= 7) return { icon: Flame, color: 'text-orange-400', bg: 'from-orange-500/15 to-red-500/15', border: 'border-orange-500/20', label: 'Hot Streak' };
        if (s >= 3) return { icon: TrendingUp, color: 'text-emerald-400', bg: 'from-emerald-500/15 to-teal-500/15', border: 'border-emerald-500/20', label: 'Building' };
        return { icon: Zap, color: 'text-cyan-400', bg: 'from-cyan-500/15 to-blue-500/15', border: 'border-cyan-500/20', label: 'Started' };
    };

    const streak = getStreakEmoji(currentStreak);
    const Icon = streak.icon;

    return (
        <div className={`relative rounded-xl overflow-hidden border ${streak.border} bg-gradient-to-r ${streak.bg} p-3`}>
            <div className="flex items-center gap-3">
                <div className={`p-2 rounded-xl bg-gradient-to-br ${streak.bg} border ${streak.border}`}>
                    <Icon className={`w-5 h-5 ${streak.color}`} />
                </div>
                <div className="flex-1">
                    <div className="flex items-baseline gap-2">
                        <span className={`text-2xl font-bold ${streak.color} tabular-nums`}>{currentStreak}</span>
                        <span className="text-xs text-neutral-400">day streak</span>
                    </div>
                    <p className="text-[10px] text-neutral-500">
                        {streak.label} · Best: {longestStreak} days
                    </p>
                </div>
                <div className="flex gap-0.5">
                    {Array.from({ length: Math.min(currentStreak, 7) }).map((_, i) => (
                        <div key={i} className={`w-1.5 h-6 rounded-full ${streak.color.replace('text-', 'bg-')} opacity-${30 + i * 10}`} />
                    ))}
                </div>
            </div>
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════
// 4. PROGRESS/COMPLETION — "Profile 40% complete"
// ═══════════════════════════════════════════════════════════════

export function ProfileCompletion({ profile, onNavigate }: {
    profile: {
        hasAvatar?: boolean;
        hasDisplayName?: boolean;
        hasGeneration?: boolean;
        hasPlan?: boolean;
        hasReferral?: boolean;
    };
    onNavigate: (section: string) => void;
}) {
    const steps = [
        { key: 'hasAvatar', label: 'Add profile picture', done: profile.hasAvatar },
        { key: 'hasDisplayName', label: 'Set display name', done: profile.hasDisplayName },
        { key: 'hasGeneration', label: 'Create first image', done: profile.hasGeneration },
        { key: 'hasPlan', label: 'Choose a plan', done: profile.hasPlan },
        { key: 'hasReferral', label: 'Invite a friend', done: profile.hasReferral },
    ];

    const completed = steps.filter(s => s.done).length;
    const pct = Math.round((completed / steps.length) * 100);

    if (pct === 100) return null; // Hide when complete

    return (
        <div className="relative rounded-xl overflow-hidden border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                    <Gift className="w-4 h-4 text-violet-400" />
                    <span className="text-xs font-semibold text-white">Complete Your Profile</span>
                </div>
                <span className="text-xs font-bold text-violet-400 tabular-nums">{pct}%</span>
            </div>
            {/* Progress bar with endowed progress (starts at visual offset) */}
            <div className="h-2 rounded-full bg-white/[0.04] mb-3 overflow-hidden">
                <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-700"
                    style={{ width: `${Math.max(pct, 15)}%` }} // Endowed progress: min 15%
                />
            </div>
            <div className="space-y-1.5">
                {steps.filter(s => !s.done).slice(0, 2).map(step => (
                    <button
                        key={step.key}
                        onClick={() => onNavigate(step.key)}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.04] text-left transition-colors group"
                    >
                        <div className="w-4 h-4 rounded-full border border-white/[0.1] flex-shrink-0" />
                        <span className="text-xs text-neutral-400 group-hover:text-neutral-200 transition-colors">{step.label}</span>
                        <ChevronRight className="w-3 h-3 text-neutral-600 ml-auto" />
                    </button>
                ))}
            </div>
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════
// 5. BONUS CREDIT POPUP — retired (no credit rewards with BYOK)
// ═══════════════════════════════════════════════════════════════

/** Retired: there are no credit rewards anymore (BYOK). Kept so existing callers compile; renders nothing. */
export function BonusCreditPopup(_props: {
    show?: boolean;
    amount?: number;
    onClose?: () => void;
}) {
    return null;
}

// ═══════════════════════════════════════════════════════════════
// 6. MILESTONE PROGRESS — "X more to unlock..."
// ═══════════════════════════════════════════════════════════════

export function MilestoneProgress({ totalGenerations }: { totalGenerations: number }) {
    const milestones = [
        { target: 10, label: 'First 10 Creations', reward: 'Creator Badge' },
        { target: 50, label: '50 Creations', reward: 'Pro Badge' },
        { target: 100, label: 'Century Club', reward: 'Elite Badge' },
        { target: 500, label: 'Master Creator', reward: 'Legend Badge' },
    ];

    const current = milestones.find(m => totalGenerations < m.target);
    if (!current) return null; // All milestones reached

    const prevTarget = milestones[milestones.indexOf(current) - 1]?.target || 0;
    const progress = ((totalGenerations - prevTarget) / (current.target - prevTarget)) * 100;
    const remaining = current.target - totalGenerations;

    return (
        <div className="relative rounded-xl overflow-hidden border border-white/[0.06] bg-white/[0.02] p-3">
            <div className="flex items-center gap-3">
                <div className="p-1.5 rounded-lg bg-gradient-to-br from-violet-500/15 to-purple-500/15 border border-violet-500/20">
                    <Trophy className="w-4 h-4 text-violet-400" />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-white">{current.label}</span>
                        <span className="text-[10px] text-violet-400 font-mono">{remaining} to go</span>
                    </div>
                    {/* Endowed progress — starts at visual offset */}
                    <div className="h-1.5 rounded-full bg-white/[0.04] overflow-hidden">
                        <div
                            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-500"
                            style={{ width: `${Math.max(progress, 8)}%` }}
                        />
                    </div>
                    <p className="text-[9px] text-neutral-600 mt-1">Unlock: {current.reward}</p>
                </div>
            </div>
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════
// 7. CSS ANIMATION (used by social proof toast)
// ═══════════════════════════════════════════════════════════════

// Add this to your global CSS or tailwind:
// @keyframes slide-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
// .animate-slide-up { animation: slide-up 0.3s ease-out; }
