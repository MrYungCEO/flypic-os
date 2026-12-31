'use client';

import React from 'react';
import {
    AreaChart,
    Area,
    BarChart,
    Bar,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from 'recharts';

interface CreditUsageChartProps {
    /** Per-day buckets. Only the generation count is charted; `credits` is ignored (credits are retired). */
    dailyUsage: { date: string; generations?: number; count?: number; credits?: number }[];
    /** @deprecated credit-only weekly buckets — ignored. Weekly totals are summed from `dailyUsage`. */
    weeklyUsage?: { week: string; credits?: number }[];
    view: 'daily' | 'weekly';
}

const BAR_COLORS = ['#a855f7', '#ec4899', '#8b5cf6', '#d946ef', '#c084fc', '#f472b6', '#7c3aed', '#e879f9', '#9333ea', '#f9a8d4'];

function CustomTooltip({ active, payload, label }: any) {
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-xl border border-white/10 bg-neutral-900/90 backdrop-blur-xl px-4 py-3 shadow-2xl">
            <p className="text-xs text-white/50 mb-1">{label}</p>
            <p className="text-sm font-semibold text-white">
                {payload[0].value.toLocaleString()} generations
            </p>
        </div>
    );
}

function formatDate(value: string) {
    const d = new Date(value + 'T00:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Sum daily generation counts into weeks (week starts Sunday). */
function toWeekly(daily: { label: string; generations: number }[]) {
    const weeks = new Map<string, number>();
    for (const d of daily) {
        const date = new Date(d.label + 'T00:00:00Z');
        date.setUTCDate(date.getUTCDate() - date.getUTCDay());
        const key = date.toISOString().split('T')[0];
        weeks.set(key, (weeks.get(key) || 0) + d.generations);
    }
    return Array.from(weeks.entries())
        .map(([label, generations]) => ({ label, generations }))
        .sort((a, b) => a.label.localeCompare(b.label));
}

/** Generations over time. (Name kept for existing imports; it no longer charts credits.) */
export function CreditUsageChart({ dailyUsage, view }: CreditUsageChartProps) {
    const daily = dailyUsage.map(d => ({ label: d.date, generations: d.generations ?? d.count ?? 0 }));
    const data = view === 'daily' ? daily : toWeekly(daily);

    if (data.length === 0) {
        return (
            <div className="flex items-center justify-center h-64 text-white/30 text-sm">
                No usage data for this period
            </div>
        );
    }

    return (
        <ResponsiveContainer width="100%" height={320}>
            <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                    <linearGradient id="generationsGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#a855f7" stopOpacity={0.4} />
                        <stop offset="100%" stopColor="#a855f7" stopOpacity={0} />
                    </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis
                    dataKey="label"
                    tickFormatter={formatDate}
                    tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }}
                    axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                />
                <YAxis
                    tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                    width={45}
                />
                <Tooltip content={<CustomTooltip />} />
                <Area
                    type="monotone"
                    dataKey="generations"
                    stroke="#a855f7"
                    strokeWidth={2}
                    fill="url(#generationsGradient)"
                    dot={false}
                    activeDot={{ r: 5, fill: '#a855f7', stroke: '#fff', strokeWidth: 2 }}
                />
            </AreaChart>
        </ResponsiveContainer>
    );
}

interface BarChartProps {
    data: { name: string; count: number; credits?: number }[];
}

export function ModelUsageBarChart({ data: rawData }: BarChartProps) {
    const data = [...rawData].sort((a, b) => b.count - a.count);
    if (data.length === 0) {
        return (
            <div className="flex items-center justify-center h-64 text-white/30 text-sm">
                No model data available
            </div>
        );
    }

    return (
        <ResponsiveContainer width="100%" height={320}>
            <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 40 }} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }}
                    axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                    tickLine={false}
                />
                <YAxis
                    type="category"
                    dataKey="name"
                    tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={120}
                />
                <Tooltip
                    content={({ active, payload }: any) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload;
                        return (
                            <div className="rounded-xl border border-white/10 bg-neutral-900/90 backdrop-blur-xl px-4 py-3 shadow-2xl">
                                <p className="text-xs text-white/50 mb-1">{d.name}</p>
                                <p className="text-sm text-white">{d.count} uses</p>
                            </div>
                        );
                    }}
                />
                <Bar dataKey="count" radius={[0, 6, 6, 0] as any} maxBarSize={28}>
                    {data.map((_, i) => (
                        <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                    ))}
                </Bar>
            </BarChart>
        </ResponsiveContainer>
    );
}
