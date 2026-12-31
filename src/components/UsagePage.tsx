'use client';

import React, { useState, useEffect } from 'react';
import {
    Activity, Zap, TrendingUp, Clock, Image as LucideImage,
    Loader2, BarChart3, Sparkles, CreditCard, KeyRound
} from 'lucide-react';
import { PricingModal } from './PricingModal';
import { openProviderSetup } from '@/components/byok/providerSetupBus';

// /api/usage still returns credit estimates per bucket; credits are retired
// (BYOK), so only the generation counts are read here.
interface UsageData {
    subscriptionStatus: string;
    totalGenerations: number;
    recentActivity: {
        id: string;
        type: string;
        description: string;
        createdAt: string;
    }[];
    dailyUsage: { date: string; count: number }[];
}

export function UsagePage() {
    const [data, setData] = useState<UsageData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [showPricing, setShowPricing] = useState(false);

    useEffect(() => {
        fetchUsage();
    }, []);

    const fetchUsage = async () => {
        try {
            const [userRes, usageRes] = await Promise.all([
                fetch('/api/user'),
                fetch('/api/usage'),
            ]);

            const userData = userRes.ok ? await userRes.json() : {};
            const usageData = usageRes.ok ? await usageRes.json() : {};

            setData({
                subscriptionStatus: userData.subscriptionStatus || 'free',
                totalGenerations: usageData.totalGenerations || 0,
                recentActivity: (usageData.recentTransactions || []).map((tx: any) => ({
                    id: tx.id,
                    type: tx.type,
                    description: tx.description,
                    createdAt: tx.createdAt,
                })),
                dailyUsage: (usageData.dailyUsage || []).map((d: any) => ({ date: d.date, count: d.count || 0 })),
            });
        } catch (error) {
            console.error('Failed to fetch usage:', error);
        } finally {
            setIsLoading(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 className="w-8 h-8 animate-spin text-purple-400" />
            </div>
        );
    }

    if (!data) return null;

    const last14 = data.dailyUsage.slice(-14);
    const sumCount = (days: { count: number }[]) => days.reduce((sum, d) => sum + d.count, 0);
    const generationsToday = last14.length > 0 ? last14[last14.length - 1].count : 0;
    const generationsLast7 = sumCount(last14.slice(-7));
    const generationsLast14 = sumCount(last14);
    const maxDaily = Math.max(...last14.map(d => d.count), 1);

    return (
        <div className="relative min-h-full pb-20">
            <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-purple-600/5 rounded-full blur-[150px] pointer-events-none" />

            <div className="relative z-10 space-y-6 max-w-6xl mx-auto px-4 py-6">
                {/* Header */}
                <div className="flex items-center justify-between">
                    <div>
                        <div className="text-[10px] uppercase tracking-widest text-purple-400/70 font-medium mb-1">ANALYTICS</div>
                        <h1 className="text-2xl font-bold text-current">
                            Your <span className="bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">Usage</span>
                        </h1>
                        <p className="text-xs text-neutral-500 mt-1">Generations are unlimited with your own AI keys.</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => openProviderSetup()}
                            className="flex items-center gap-2 px-4 py-2 border border-white/10 bg-white/[0.04] text-white rounded-xl text-sm font-medium hover:bg-white/[0.08] transition-colors"
                        >
                            <KeyRound className="w-4 h-4" /> Manage your AI keys
                        </button>
                        <button
                            onClick={() => setShowPricing(true)}
                            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white rounded-xl text-sm font-medium hover:opacity-90 transition-opacity"
                        >
                            <Sparkles className="w-4 h-4" /> View Plans
                        </button>
                    </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <StatCard
                        icon={<LucideImage className="w-5 h-5" />}
                        label="Total Generations"
                        value={data.totalGenerations.toLocaleString()}
                        sub="all time"
                        color="text-blue-400"
                        bgColor="bg-blue-500/10"
                    />
                    <StatCard
                        icon={<Activity className="w-5 h-5" />}
                        label="Today"
                        value={generationsToday.toLocaleString()}
                        sub="generations"
                        color="text-green-400"
                        bgColor="bg-green-500/10"
                    />
                    <StatCard
                        icon={<Zap className="w-5 h-5" />}
                        label="Last 7 Days"
                        value={generationsLast7.toLocaleString()}
                        sub="generations"
                        color="text-amber-400"
                        bgColor="bg-amber-500/10"
                    />
                    <StatCard
                        icon={<TrendingUp className="w-5 h-5" />}
                        label="Last 14 Days"
                        value={generationsLast14.toLocaleString()}
                        sub="generations"
                        color="text-purple-400"
                        bgColor="bg-purple-500/10"
                    />
                </div>

                {/* Daily Usage Chart */}
                {data.dailyUsage.length > 0 && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
                        <div className="flex items-center gap-2 mb-4">
                            <BarChart3 className="w-4 h-4 text-purple-400" />
                            <h3 className="text-sm font-medium text-white">Daily Generations (Last 14 Days)</h3>
                        </div>
                        <div className="flex items-end gap-1.5 h-32">
                            {last14.map((day, i) => {
                                const height = Math.max((day.count / maxDaily) * 100, 4);
                                const date = new Date(day.date);
                                const isToday = new Date().toDateString() === date.toDateString();
                                return (
                                    <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
                                        <div
                                            className={`w-full rounded-t transition-all ${
                                                isToday ? 'bg-purple-500' : 'bg-white/10 group-hover:bg-white/20'
                                            }`}
                                            style={{ height: `${height}%` }}
                                        />
                                        <span className="text-[9px] text-neutral-600">
                                            {date.getDate()}
                                        </span>
                                        {/* Tooltip */}
                                        <div className="absolute bottom-full mb-2 px-2 py-1 bg-white text-black text-[10px] font-medium rounded opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-10">
                                            {day.count} {day.count === 1 ? 'generation' : 'generations'}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Recent Transactions */}
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
                    <div className="flex items-center gap-2 mb-4">
                        <Clock className="w-4 h-4 text-purple-400" />
                        <h3 className="text-sm font-medium text-white">Recent Activity</h3>
                    </div>
                    {data.recentActivity.length === 0 ? (
                        <p className="text-sm text-neutral-600 text-center py-8">No activity yet. Start generating to see your usage.</p>
                    ) : (
                        <div className="space-y-1">
                            {data.recentActivity.map(tx => {
                                const isPayment = tx.type === 'payment';
                                return (
                                    <div key={tx.id} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-white/5 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                                                isPayment ? 'bg-green-500/10' : 'bg-purple-500/10'
                                            }`}>
                                                {isPayment ? (
                                                    <CreditCard className="w-4 h-4 text-green-400" />
                                                ) : (
                                                    <LucideImage className="w-4 h-4 text-purple-400" />
                                                )}
                                            </div>
                                            <div>
                                                <p className="text-xs text-neutral-200">{tx.description}</p>
                                                <p className="text-[10px] text-neutral-600">
                                                    {new Date(tx.createdAt).toLocaleDateString(undefined, {
                                                        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                                                    })}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="text-[10px] uppercase tracking-wider text-neutral-500">
                                            {isPayment ? 'Payment' : 'Generation'}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            <PricingModal
                isOpen={showPricing}
                onClose={() => setShowPricing(false)}
                currentPlan={data.subscriptionStatus}
            />
        </div>
    );
}

function StatCard({ icon, label, value, sub, color, bgColor }: {
    icon: React.ReactNode;
    label: string;
    value: string;
    sub: string;
    color: string;
    bgColor: string;
}) {
    return (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className={`w-9 h-9 rounded-lg ${bgColor} flex items-center justify-center mb-3 ${color}`}>
                {icon}
            </div>
            <p className="text-[10px] uppercase tracking-wider text-neutral-500 mb-1">{label}</p>
            <p className="text-2xl font-bold text-current">{value}</p>
            <p className="text-[10px] text-neutral-600">{sub}</p>
        </div>
    );
}
