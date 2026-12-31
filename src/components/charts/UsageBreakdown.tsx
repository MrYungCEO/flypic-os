'use client';

import React from 'react';
import {
    PieChart,
    Pie,
    Cell,
    ResponsiveContainer,
    Tooltip,
} from 'recharts';

const COLORS = [
    '#a855f7', '#ec4899', '#8b5cf6', '#d946ef', '#c084fc',
    '#f472b6', '#7c3aed', '#e879f9', '#9333ea', '#f9a8d4',
];

interface FeatureData {
    name: string;
    count: number;
    /** @deprecated credits are retired — ignored. */
    credits?: number;
    /** @deprecated credits are retired — ignored. */
    avgCost?: number;
}

interface GenerationType {
    name: string;
    count: number;
}

interface UsageBreakdownProps {
    featureBreakdown: FeatureData[];
    generationTypes: GenerationType[];
}

function PieTooltip({ active, payload }: any) {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
        <div className="rounded-xl border border-white/10 bg-neutral-900/90 backdrop-blur-xl px-4 py-3 shadow-2xl">
            <p className="text-xs text-white/50 mb-1">{d.name}</p>
            <p className="text-sm font-semibold text-white">
                {d.count.toLocaleString()} {d.count === 1 ? 'use' : 'uses'}
            </p>
        </div>
    );
}

export function FeaturePieChart({ data: rawData }: { data: FeatureData[] }) {
    const data = [...rawData].sort((a, b) => b.count - a.count);
    if (data.length === 0) {
        return (
            <div className="flex items-center justify-center h-64 text-white/30 text-sm">
                No feature data available
            </div>
        );
    }

    return (
        <div className="flex flex-col lg:flex-row items-center gap-4">
            <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                    <Pie
                        data={data}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={100}
                        paddingAngle={3}
                        dataKey="count"
                        stroke="none"
                    >
                        {data.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                </PieChart>
            </ResponsiveContainer>
            <div className="flex flex-col gap-2 min-w-[180px]">
                {data.slice(0, 6).map((item, i) => (
                    <div key={item.name} className="flex items-center gap-2 text-sm">
                        <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: COLORS[i % COLORS.length] }}
                        />
                        <span className="text-white/60 truncate flex-1">{item.name}</span>
                        <span className="text-white/80 font-medium tabular-nums">{item.count}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function GenerationTypePieChart({ data }: { data: GenerationType[] }) {
    if (data.length === 0) {
        return (
            <div className="flex items-center justify-center h-64 text-white/30 text-sm">
                No generation data available
            </div>
        );
    }

    return (
        <div className="flex flex-col lg:flex-row items-center gap-4">
            <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                    <Pie
                        data={data}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={100}
                        paddingAngle={3}
                        dataKey="count"
                        stroke="none"
                    >
                        {data.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                </PieChart>
            </ResponsiveContainer>
            <div className="flex flex-col gap-2 min-w-[180px]">
                {data.map((item, i) => (
                    <div key={item.name} className="flex items-center gap-2 text-sm">
                        <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: COLORS[i % COLORS.length] }}
                        />
                        <span className="text-white/60 truncate flex-1 capitalize">{item.name}</span>
                        <span className="text-white/80 font-medium tabular-nums">{item.count}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function TopOperationsTable({ data: rawData }: { data: FeatureData[] }) {
    const data = [...rawData].sort((a, b) => b.count - a.count);
    if (data.length === 0) return null;

    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm">
                <thead>
                    <tr className="text-white/40 text-xs uppercase tracking-wider">
                        <th className="text-left py-3 px-2">Operation</th>
                        <th className="text-right py-3 px-2">Uses</th>
                    </tr>
                </thead>
                <tbody>
                    {data.map((item, i) => (
                        <tr
                            key={item.name}
                            className="border-t border-white/5 hover:bg-white/[0.02] transition-colors"
                        >
                            <td className="py-3 px-2">
                                <div className="flex items-center gap-2">
                                    <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: COLORS[i % COLORS.length] }}
                                    />
                                    <span className="text-white/80">{item.name}</span>
                                </div>
                            </td>
                            <td className="text-right py-3 px-2 text-white/70 tabular-nums font-medium">
                                {item.count}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
