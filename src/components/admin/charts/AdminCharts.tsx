'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useInView, useSpring, useMotionValue, useTransform } from 'framer-motion';
import {
    ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
    XAxis, YAxis, CartesianGrid, Tooltip, Legend
} from 'recharts';

// ─── Color Palette ──────────────────────────────────────────
const COLORS = ['#a855f7', '#ec4899', '#06b6d4', '#10b981', '#f59e0b', '#8b5cf6', '#f472b6', '#22d3ee', '#34d399', '#fbbf24'];

// ─── Custom Tooltip ─────────────────────────────────────────
function ChartTooltip({ active, payload, label }: any) {
    if (!active || !payload?.length) return null;
    return (
        <div className="rounded-xl border border-white/10 bg-neutral-900/95 backdrop-blur-xl px-4 py-3 shadow-2xl">
            <p className="text-xs text-neutral-400 mb-1.5 font-medium">{label}</p>
            {payload.map((entry: any, i: number) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                    <div className="w-2 h-2 rounded-full" style={{ background: entry.color }} />
                    <span className="text-neutral-300">{entry.name}:</span>
                    <span className="font-bold text-white">{typeof entry.value === 'number' ? entry.value.toLocaleString() : entry.value}</span>
                </div>
            ))}
        </div>
    );
}

// ─── Animated Area Chart ────────────────────────────────────
export function AnimatedAreaChart({ data, areas, height = 200 }: {
    data: any[];
    areas: { key: string; color: string; name?: string }[];
    height?: number;
}) {
    const ref = useRef(null);
    const isInView = useInView(ref, { once: true });

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, y: 20 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.5 }}
        >
            <ResponsiveContainer width="100%" height={height}>
                <AreaChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                    <defs>
                        {areas.map(({ key, color }) => (
                            <linearGradient key={key} id={`grad-${key}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                                <stop offset="100%" stopColor={color} stopOpacity={0} />
                            </linearGradient>
                        ))}
                    </defs>
                    <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
                    <XAxis
                        dataKey="date"
                        tick={{ fill: 'rgba(255,255,255,0.35)', fontSize: 10 }}
                        axisLine={{ stroke: 'rgba(255,255,255,0.06)' }}
                        tickLine={false}
                        tickFormatter={(v) => v?.slice?.(5) || v}
                    />
                    <YAxis
                        tick={{ fill: 'rgba(255,255,255,0.35)', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <Tooltip content={<ChartTooltip />} />
                    {areas.map(({ key, color, name }) => (
                        <Area
                            key={key}
                            type="monotone"
                            dataKey={key}
                            name={name || key}
                            stroke={color}
                            strokeWidth={2}
                            fill={`url(#grad-${key})`}
                            isAnimationActive={isInView}
                            animationDuration={1200}
                            animationEasing="ease-out"
                        />
                    ))}
                </AreaChart>
            </ResponsiveContainer>
        </motion.div>
    );
}

// ─── Animated Bar Chart ─────────────────────────────────────
export function AnimatedBarChart({ data, bars, height = 200, layout = 'horizontal' }: {
    data: any[];
    bars: { key: string; color: string; name?: string }[];
    height?: number;
    layout?: 'horizontal' | 'vertical';
}) {
    const ref = useRef(null);
    const isInView = useInView(ref, { once: true });

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, y: 20 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.5 }}
        >
            <ResponsiveContainer width="100%" height={height}>
                <BarChart data={data} layout={layout} margin={{ top: 5, right: 5, left: layout === 'vertical' ? 80 : -20, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
                    {layout === 'vertical' ? (
                        <>
                            <XAxis type="number" tick={{ fill: 'rgba(255,255,255,0.35)', fontSize: 10 }} axisLine={false} tickLine={false} />
                            <YAxis type="category" dataKey="name" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }} axisLine={false} tickLine={false} width={75} />
                        </>
                    ) : (
                        <>
                            <XAxis dataKey="date" tick={{ fill: 'rgba(255,255,255,0.35)', fontSize: 10 }} axisLine={{ stroke: 'rgba(255,255,255,0.06)' }} tickLine={false} tickFormatter={(v) => v?.slice?.(5) || v} />
                            <YAxis tick={{ fill: 'rgba(255,255,255,0.35)', fontSize: 10 }} axisLine={false} tickLine={false} />
                        </>
                    )}
                    <Tooltip content={<ChartTooltip />} />
                    {bars.map(({ key, color, name }) => (
                        <Bar
                            key={key}
                            dataKey={key}
                            name={name || key}
                            fill={color}
                            radius={[4, 4, 0, 0]}
                            isAnimationActive={isInView}
                            animationDuration={1000}
                            animationEasing="ease-out"
                        />
                    ))}
                </BarChart>
            </ResponsiveContainer>
        </motion.div>
    );
}

// ─── Animated Donut/Pie Chart ───────────────────────────────
export function AnimatedPieChart({ data, height = 220 }: {
    data: { name: string; value: number }[];
    height?: number;
}) {
    const ref = useRef(null);
    const isInView = useInView(ref, { once: true });

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={isInView ? { opacity: 1, scale: 1 } : {}}
            transition={{ duration: 0.6, ease: 'easeOut' }}
        >
            <ResponsiveContainer width="100%" height={height}>
                <PieChart>
                    <Pie
                        data={data}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={3}
                        dataKey="value"
                        isAnimationActive={isInView}
                        animationDuration={1200}
                        animationEasing="ease-out"
                    >
                        {data.map((_, i) => (
                            <Cell key={i} fill={COLORS[i % COLORS.length]} stroke="transparent" />
                        ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend
                        iconType="circle"
                        iconSize={8}
                        formatter={(value: string) => <span className="text-xs text-neutral-400 ml-1">{value}</span>}
                    />
                </PieChart>
            </ResponsiveContainer>
        </motion.div>
    );
}

// ─── Animated KPI Card ──────────────────────────────────────
export function AnimatedKPICard({ icon, label, value, subtext, trend }: {
    icon: React.ReactNode;
    label: string;
    value: string | number;
    subtext?: string;
    trend?: 'up' | 'down' | 'neutral';
}) {
    const ref = useRef(null);
    const isInView = useInView(ref, { once: true });
    const [displayValue, setDisplayValue] = useState<string | number>(typeof value === 'number' ? 0 : value);

    useEffect(() => {
        if (!isInView) return;
        if (typeof value !== 'number') {
            setDisplayValue(value);
            return;
        }
        // Animate number counting up
        const duration = 800;
        const start = performance.now();
        const from = 0;
        const to = value;
        const tick = (now: number) => {
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
            setDisplayValue(Math.round(from + (to - from) * eased));
            if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }, [isInView, value]);

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, y: 15 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.4 }}
            className="relative bg-black/30 backdrop-blur-xl p-4 rounded-2xl border border-white/[0.06] overflow-hidden group hover:border-white/[0.12] transition-all duration-300"
        >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
            <div className="flex items-center gap-2 mb-2">
                {icon}
                <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">{label}</span>
            </div>
            <div className="text-2xl font-bold text-white tabular-nums">
                {typeof displayValue === 'number' ? displayValue.toLocaleString() : displayValue}
            </div>
            {subtext && (
                <div className="flex items-center gap-1.5 mt-1">
                    {trend === 'up' && <span className="text-emerald-400 text-xs">↑</span>}
                    {trend === 'down' && <span className="text-red-400 text-xs">↓</span>}
                    <span className="text-xs text-neutral-500">{subtext}</span>
                </div>
            )}
        </motion.div>
    );
}

// ─── Animated Section Wrapper ───────────────────────────────
export function AnimatedSection({ children, delay = 0, className = '' }: {
    children: React.ReactNode;
    delay?: number;
    className?: string;
}) {
    const ref = useRef(null);
    const isInView = useInView(ref, { once: true, margin: '-50px' });

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, y: 20 }}
            animate={isInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.5, delay }}
            className={className}
        >
            {children}
        </motion.div>
    );
}

// ─── Hourly Heatmap Bar ─────────────────────────────────────
export function HourlyBarChart({ data, height = 120 }: {
    data: { hour: number; count: number }[];
    height?: number;
}) {
    const ref = useRef(null);
    const isInView = useInView(ref, { once: true });
    const formatted = data.map(d => ({
        name: `${d.hour.toString().padStart(2, '0')}:00`,
        count: d.count,
    }));

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0 }}
            animate={isInView ? { opacity: 1 } : {}}
            transition={{ duration: 0.5 }}
        >
            <ResponsiveContainer width="100%" height={height}>
                <BarChart data={formatted} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 9 }} axisLine={false} tickLine={false} interval={2} />
                    <YAxis tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="count" name="Generations" fill="#8b5cf6" radius={[3, 3, 0, 0]} isAnimationActive={isInView} animationDuration={1000} />
                </BarChart>
            </ResponsiveContainer>
        </motion.div>
    );
}
