'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
    BarChart3,
    TrendingUp,
    KeyRound,
    Activity,
    ArrowLeft,
    Calendar,
    PieChart as PieIcon,
    Loader2,
    RefreshCw,
    ChevronDown,
} from 'lucide-react';
import Link from 'next/link';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { CreditUsageChart, ModelUsageBarChart } from '@/components/charts/CreditUsageChart';
import { FeaturePieChart, GenerationTypePieChart, TopOperationsTable } from '@/components/charts/UsageBreakdown';

// The API still returns `balance` and per-bucket `credits`; credits are retired
// (BYOK), so this view only reads generation counts.
interface AnalyticsData {
    plan: string;
    planId: string | null;
    summary: {
        totalGenerations: number;
        rangeGenerations?: number;
        successRate: number;
        daysInRange: number;
    };
    dailyUsage: { date: string; generations?: number }[];
    featureBreakdown: { name: string; count: number }[];
    modelBreakdown: { name: string; count: number }[];
    generationTypes: { name: string; count: number }[];
}

const RANGE_OPTIONS = [
    { label: '7 days', value: '7' },
    { label: '30 days', value: '30' },
    { label: '90 days', value: '90' },
    { label: '1 year', value: '365' },
];

function GlassCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
    return (
        <div className={`rounded-2xl border border-white/[0.08] bg-white/[0.03] backdrop-blur-xl p-5 ${className}`}>
            {children}
        </div>
    );
}

function StatCard({ icon: Icon, label, value, sub, accent = 'purple' }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: string | number;
    sub?: string;
    accent?: 'purple' | 'pink' | 'blue' | 'green';
}) {
    const colorMap: Record<string, string> = {
        purple: 'from-purple-500/20 to-purple-500/5 text-purple-400 border-purple-500/20',
        pink: 'from-pink-500/20 to-pink-500/5 text-pink-400 border-pink-500/20',
        blue: 'from-blue-500/20 to-blue-500/5 text-blue-400 border-blue-500/20',
        green: 'from-green-500/20 to-green-500/5 text-green-400 border-green-500/20',
    };

    return (
        <div className={`rounded-2xl border bg-gradient-to-br p-5 ${colorMap[accent || 'purple']}`}>
            <div className="flex items-center gap-2 mb-3">
                <Icon className="w-4 h-4 opacity-70" />
                <span className="text-xs text-white/40 uppercase tracking-wider">{label}</span>
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">{value}</p>
            {sub && <p className="text-xs text-white/30 mt-1">{sub}</p>}
        </div>
    );
}

export function CreditsAnalyticsClient() {
    const [data, setData] = useState<AnalyticsData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [range, setRange] = useState('30');
    const [chartView, setChartView] = useState<'daily' | 'weekly'>('daily');
    const [rangeOpen, setRangeOpen] = useState(false);

    const fetchData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/analytics/credits?range=${range}`);
            if (!res.ok) throw new Error('Failed to fetch analytics');
            const json = await res.json();
            setData(json);
        } catch (err: any) {
            setError(err.message || 'Something went wrong');
        } finally {
            setLoading(false);
        }
    }, [range]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-screen bg-[#050505]">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
                    <p className="text-white/40 text-sm">Loading analytics...</p>
                </div>
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="flex items-center justify-center h-screen bg-[#050505]">
                <div className="flex flex-col items-center gap-4 text-center">
                    <p className="text-red-400 text-sm">{error || 'No data available'}</p>
                    <button
                        onClick={fetchData}
                        className="text-purple-400 text-sm hover:underline flex items-center gap-1"
                    >
                        <RefreshCw className="w-3 h-3" /> Retry
                    </button>
                </div>
            </div>
        );
    }

    const rangeLabel = RANGE_OPTIONS.find(o => o.value === range)?.label || '30 days';
    const rangeGenerations = data.summary.rangeGenerations
        ?? data.dailyUsage.reduce((sum, d) => sum + (d.generations ?? 0), 0);
    const dailyAvg = Math.round((rangeGenerations / Math.max(data.summary.daysInRange || 1, 1)) * 10) / 10;

    return (
        <div className="h-screen overflow-y-auto bg-[#050505] scrollbar-styled">
            {/* Background gradient */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-0 left-1/4 w-[600px] h-[600px] bg-purple-600/[0.07] rounded-full blur-[120px]" />
                <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-pink-600/[0.05] rounded-full blur-[120px]" />
            </div>

            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-8">
                {/* Header */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
                    <div className="flex items-center gap-4">
                        <Link
                            href="/app"
                            className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 transition-colors"
                        >
                            <ArrowLeft className="w-4 h-4 text-white/60" />
                        </Link>
                        <div>
                            <h1 className="text-2xl font-bold text-white">Usage</h1>
                            <p className="text-sm text-white/40 mt-0.5">
                                Your generations by feature and model — unlimited with your own AI keys
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        {/* Range selector */}
                        <div className="relative">
                            <button
                                onClick={() => setRangeOpen(!rangeOpen)}
                                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm text-white/70 transition-colors"
                            >
                                <Calendar className="w-3.5 h-3.5" />
                                {rangeLabel}
                                <ChevronDown className="w-3 h-3 opacity-50" />
                            </button>
                            {rangeOpen && (
                                <div className="absolute right-0 top-full mt-2 w-36 rounded-xl border border-white/10 bg-neutral-900/95 backdrop-blur-xl shadow-2xl overflow-hidden z-50">
                                    {RANGE_OPTIONS.map(opt => (
                                        <button
                                            key={opt.value}
                                            onClick={() => { setRange(opt.value); setRangeOpen(false); }}
                                            className={`w-full text-left px-4 py-2.5 text-sm hover:bg-white/5 transition-colors ${
                                                range === opt.value ? 'text-purple-400' : 'text-white/60'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        <button
                            onClick={fetchData}
                            className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 transition-colors"
                            title="Refresh"
                        >
                            <RefreshCw className="w-4 h-4 text-white/60" />
                        </button>
                    </div>
                </div>

                {/* Stat cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    <StatCard
                        icon={BarChart3}
                        label="Generations"
                        value={rangeGenerations.toLocaleString()}
                        sub={`Last ${rangeLabel}`}
                        accent="pink"
                    />
                    <StatCard
                        icon={Activity}
                        label="All-Time Generations"
                        value={data.summary.totalGenerations.toLocaleString()}
                        sub={`${data.summary.successRate}% success rate`}
                        accent="blue"
                    />
                    <StatCard
                        icon={TrendingUp}
                        label="Daily Avg"
                        value={dailyAvg.toLocaleString()}
                        sub="Generations per day"
                        accent="green"
                    />
                    <button type="button" onClick={() => openProviderSetup()} className="text-left">
                        <StatCard
                            icon={KeyRound}
                            label="Your AI Keys"
                            value="Unlimited"
                            sub={`${data.plan} plan · Manage your AI keys`}
                            accent="purple"
                        />
                    </button>
                </div>

                {/* Usage over time chart */}
                <GlassCard className="mb-8">
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-purple-400" />
                            <h2 className="text-base font-semibold text-white">Generations Over Time</h2>
                        </div>
                        <div className="flex rounded-lg border border-white/10 overflow-hidden">
                            <button
                                onClick={() => setChartView('daily')}
                                className={`px-3 py-1.5 text-xs transition-colors ${
                                    chartView === 'daily'
                                        ? 'bg-purple-500/20 text-purple-300'
                                        : 'text-white/40 hover:text-white/60'
                                }`}
                            >
                                Daily
                            </button>
                            <button
                                onClick={() => setChartView('weekly')}
                                className={`px-3 py-1.5 text-xs transition-colors ${
                                    chartView === 'weekly'
                                        ? 'bg-purple-500/20 text-purple-300'
                                        : 'text-white/40 hover:text-white/60'
                                }`}
                            >
                                Weekly
                            </button>
                        </div>
                    </div>
                    <CreditUsageChart
                        dailyUsage={data.dailyUsage}
                        view={chartView}
                    />
                </GlassCard>

                {/* Two-column: Pie charts */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                    <GlassCard>
                        <div className="flex items-center gap-2 mb-4">
                            <PieIcon className="w-4 h-4 text-pink-400" />
                            <h2 className="text-base font-semibold text-white">Usage by Feature</h2>
                        </div>
                        <FeaturePieChart data={data.featureBreakdown} />
                    </GlassCard>

                    <GlassCard>
                        <div className="flex items-center gap-2 mb-4">
                            <PieIcon className="w-4 h-4 text-purple-400" />
                            <h2 className="text-base font-semibold text-white">Generation Types</h2>
                        </div>
                        <GenerationTypePieChart data={data.generationTypes} />
                    </GlassCard>
                </div>

                {/* Model usage bar chart */}
                {data.modelBreakdown.length > 0 && (
                    <GlassCard className="mb-8">
                        <div className="flex items-center gap-2 mb-4">
                            <BarChart3 className="w-4 h-4 text-purple-400" />
                            <h2 className="text-base font-semibold text-white">Most Used Models</h2>
                        </div>
                        <ModelUsageBarChart data={data.modelBreakdown} />
                    </GlassCard>
                )}

                {/* Top operations table */}
                <GlassCard className="mb-12">
                    <div className="flex items-center gap-2 mb-4">
                        <TrendingUp className="w-4 h-4 text-pink-400" />
                        <h2 className="text-base font-semibold text-white">Most Used Operations</h2>
                    </div>
                    <TopOperationsTable data={data.featureBreakdown} />
                </GlassCard>
            </div>
        </div>
    );
}
