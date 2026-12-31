'use client';

import { useState, useEffect } from 'react';
import {
    DollarSign, TrendingUp, TrendingDown, AlertTriangle, Users, Cpu, Layers,
    BarChart3, ArrowUpRight, ArrowDownRight, Shield, Zap, Activity, GitBranch,
    Bot, Film, Image as ImageIcon, PenTool, UserCheck, Target, Award, Eye,
    Loader2, RefreshCw, ChevronDown, ChevronUp,
} from 'lucide-react';
import { AnimatedBarChart, AnimatedKPICard, AnimatedSection } from '@/components/admin/charts/AdminCharts';

// ── Types ──────────────────────────────────────────────────────

interface KpiData {
    profitability: any;
    churnRisk: any;
    featureAdoption: any;
    onboardingStats: any;
    modelProfitability: any;
    attribution: any;
    periodDays: number;
}

// ── Helpers ────────────────────────────────────────────────────

function MarginBadge({ pct }: { pct: number }) {
    const color = pct >= 80 ? 'text-emerald-400 bg-emerald-500/10' : pct >= 50 ? 'text-amber-400 bg-amber-500/10' : 'text-rose-400 bg-rose-500/10';
    return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${color}`}>{pct}%</span>;
}

function RiskBadge({ level }: { level: string }) {
    const styles: Record<string, string> = {
        critical: 'text-red-400 bg-red-500/10 border-red-500/20',
        high: 'text-orange-400 bg-orange-500/10 border-orange-500/20',
        medium: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
        low: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    };
    return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${styles[level] || styles.low}`}>{level}</span>;
}

function SectionCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.04] flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-violet-500/10 border border-violet-500/15">{icon}</div>
                <h3 className="text-sm font-bold text-white">{title}</h3>
            </div>
            <div className="p-5">{children}</div>
        </div>
    );
}

function MiniTable({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-xs">
                <thead>
                    <tr className="border-b border-white/[0.04]">
                        {headers.map((h, i) => (
                            <th key={i} className="text-left py-2 px-2 text-neutral-500 font-medium">{h}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, ri) => (
                        <tr key={ri} className="border-b border-white/[0.02] hover:bg-white/[0.02]">
                            {row.map((cell, ci) => (
                                <td key={ci} className="py-2 px-2 text-neutral-300">{cell}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function ProgressBar({ value, max, color = 'bg-violet-500' }: { value: number; max: number; color?: string }) {
    const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
    return (
        <div className="w-full h-1.5 rounded-full bg-white/[0.04] overflow-hidden">
            <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
        </div>
    );
}

function FunnelStep({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
    const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
    return (
        <div>
            <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-neutral-300">{label}</span>
                <span className="text-xs font-bold text-white tabular-nums">{value}</span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/[0.04] overflow-hidden">
                <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

// ════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ════════════════════════════════════════════════════════════════

export default function KpiDashboard() {
    const [data, setData] = useState<KpiData | null>(null);
    const [loading, setLoading] = useState(false);
    const [days, setDays] = useState(30);
    const [expandedSection, setExpandedSection] = useState<string | null>(null);

    const loadData = async (d: number) => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/analytics/kpi?days=${d}`);
            if (res.ok) setData(await res.json());
        } catch (e) { console.error('KPI load failed:', e); }
        setLoading(false);
    };

    useEffect(() => { loadData(days); }, [days]);

    if (loading && !data) {
        return (
            <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-violet-400" />
            </div>
        );
    }

    if (!data) return null;

    const { profitability: prof, churnRisk: churn, featureAdoption: feat, onboardingStats: onb, modelProfitability: model, attribution: attr } = data;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-xl font-bold text-white">Advanced KPI Dashboard</h2>
                    <p className="text-xs text-neutral-500 mt-1">Profitability, churn risk, feature adoption, and attribution analytics</p>
                </div>
                <div className="flex items-center gap-2">
                    {[7, 30, 90].map(d => (
                        <button
                            key={d}
                            onClick={() => setDays(d)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                days === d ? 'bg-violet-500/15 text-violet-400 border border-violet-500/20' : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
                            }`}
                        >
                            {d}d
                        </button>
                    ))}
                    <button onClick={() => loadData(days)} className="p-2 rounded-lg hover:bg-white/[0.04] text-neutral-500" disabled={loading}>
                        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>

            {/* ═══ TOP KPI CARDS ═══ */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <AnimatedKPICard
                    icon={<DollarSign className="w-5 h-5 text-emerald-400" />}
                    label="Gross Margin"
                    value={`${prof.summary.avgMarginPct}%`}
                    subtext={`$${prof.summary.totalMargin.toLocaleString()} profit`}
                    trend={prof.summary.avgMarginPct >= 70 ? 'up' : 'down'}
                />
                <AnimatedKPICard
                    icon={<AlertTriangle className="w-5 h-5 text-rose-400" />}
                    label="At-Risk Users"
                    value={churn.summary.critical + churn.summary.high}
                    subtext={`${churn.summary.critical} critical, ${churn.summary.high} high`}
                    trend="down"
                />
                <AnimatedKPICard
                    icon={<Target className="w-5 h-5 text-cyan-400" />}
                    label="Feature Adoption"
                    value={`${feat.features[0]?.adoptionPct || 0}%`}
                    subtext={`${feat.features[0]?.name || 'Top feature'} (highest)`}
                    trend="up"
                />
                <AnimatedKPICard
                    icon={<Award className="w-5 h-5 text-amber-400" />}
                    label="Onboarding → Paid"
                    value={`${onb.conversion.onboardedConversionRate}%`}
                    subtext={`vs ${onb.conversion.notOnboardedConversionRate}% without onboarding`}
                    trend={onb.conversion.onboardedConversionRate > onb.conversion.notOnboardedConversionRate ? 'up' : 'down'}
                />
            </div>

            {/* ═══ 1. PROFITABILITY ═══ */}
            <SectionCard title="Per-User Profitability" icon={<DollarSign className="w-4 h-4 text-emerald-400" />}>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">Total Revenue</p>
                        <p className="text-lg font-bold text-white">${prof.summary.totalRevenue.toLocaleString()}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">API Costs</p>
                        <p className="text-lg font-bold text-rose-400">${prof.summary.totalApiCost.toLocaleString()}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">Net Margin</p>
                        <p className="text-lg font-bold text-emerald-400">${prof.summary.totalMargin.toLocaleString()}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">Unprofitable Users</p>
                        <p className="text-lg font-bold text-amber-400">{prof.summary.unprofitableUsers}</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <h4 className="text-xs font-semibold text-emerald-400 mb-2 flex items-center gap-1"><ArrowUpRight className="w-3 h-3" /> Top Profitable</h4>
                        <MiniTable
                            headers={['User', 'Plan', 'Revenue', 'Cost', 'Margin']}
                            rows={prof.topProfitable.slice(0, 8).map((u: any) => [
                                <span key="n" className="font-medium text-white truncate max-w-[120px] block">{u.name}</span>,
                                <span key="p" className="text-neutral-500">{u.plan}</span>,
                                <span key="r" className="text-emerald-400">${u.revenue}</span>,
                                <span key="c" className="text-rose-400">${u.apiCost}</span>,
                                <MarginBadge key="m" pct={u.marginPct} />,
                            ])}
                        />
                    </div>
                    <div>
                        <h4 className="text-xs font-semibold text-rose-400 mb-2 flex items-center gap-1"><ArrowDownRight className="w-3 h-3" /> Highest Cost</h4>
                        <MiniTable
                            headers={['User', 'Plan', 'Revenue', 'Cost', 'Margin']}
                            rows={prof.topCostly.slice(0, 8).map((u: any) => [
                                <span key="n" className="font-medium text-white truncate max-w-[120px] block">{u.name}</span>,
                                <span key="p" className="text-neutral-500">{u.plan}</span>,
                                <span key="r" className="text-emerald-400">${u.revenue}</span>,
                                <span key="c" className="text-rose-400">${u.apiCost}</span>,
                                <MarginBadge key="m" pct={u.marginPct} />,
                            ])}
                        />
                    </div>
                </div>
            </SectionCard>

            {/* ═══ 2. CHURN RISK ═══ */}
            <SectionCard title="Churn Risk Scoring" icon={<AlertTriangle className="w-4 h-4 text-rose-400" />}>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-5">
                    {[
                        { label: 'Critical', count: churn.summary.critical, color: 'text-red-400 bg-red-500/10 border-red-500/15' },
                        { label: 'High', count: churn.summary.high, color: 'text-orange-400 bg-orange-500/10 border-orange-500/15' },
                        { label: 'Medium', count: churn.summary.medium, color: 'text-amber-400 bg-amber-500/10 border-amber-500/15' },
                        { label: 'Low', count: churn.summary.low, color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/15' },
                        { label: 'Avg Score', count: churn.summary.avgRiskScore, color: 'text-violet-400 bg-violet-500/10 border-violet-500/15' },
                    ].map(s => (
                        <div key={s.label} className={`p-3 rounded-xl border ${s.color}`}>
                            <p className="text-[10px] opacity-60 mb-0.5">{s.label}</p>
                            <p className="text-xl font-bold">{s.count}</p>
                        </div>
                    ))}
                </div>

                <MiniTable
                    headers={['User', 'Plan', 'Risk', 'Score', 'Signals', 'Inactive', 'Recent Gens']}
                    rows={churn.atRiskUsers.slice(0, 12).map((u: any) => [
                        <span key="n" className="font-medium text-white truncate max-w-[100px] block">{u.name}</span>,
                        <span key="p" className="text-neutral-500">{u.plan}</span>,
                        <RiskBadge key="r" level={u.riskLevel} />,
                        <span key="s" className="font-mono text-white">{u.riskScore}</span>,
                        <span key="sg" className="text-[10px] text-neutral-400 max-w-[180px] truncate block">{u.signals.join(', ')}</span>,
                        <span key="i" className={`${u.daysSinceActive >= 7 ? 'text-rose-400' : 'text-neutral-400'}`}>{u.daysSinceActive}d</span>,
                        <span key="g" className="text-neutral-400">{u.recentGenerations}</span>,
                    ])}
                />
            </SectionCard>

            {/* ═══ 3. FEATURE ADOPTION ═══ */}
            <SectionCard title="Feature Adoption Funnel" icon={<Layers className="w-4 h-4 text-cyan-400" />}>
                <div className="space-y-3">
                    {feat.features.map((f: any) => (
                        <div key={f.name} className="flex items-center gap-4">
                            <div className="w-32 flex-shrink-0">
                                <p className="text-xs font-medium text-white">{f.name}</p>
                                <p className="text-[10px] text-neutral-500">{f.users.toLocaleString()} users</p>
                            </div>
                            <div className="flex-1">
                                <ProgressBar value={f.adoptionPct} max={100} color={f.adoptionPct > 50 ? 'bg-emerald-500' : f.adoptionPct > 20 ? 'bg-cyan-500' : 'bg-violet-500'} />
                            </div>
                            <div className="w-14 text-right">
                                <span className="text-xs font-bold text-white">{f.adoptionPct}%</span>
                            </div>
                            <div className="w-20 text-right">
                                <p className="text-[10px] text-neutral-500">Conv. rate</p>
                                <p className={`text-xs font-bold ${f.conversionRate > 30 ? 'text-emerald-400' : f.conversionRate > 10 ? 'text-amber-400' : 'text-neutral-400'}`}>
                                    {f.conversionRate}%
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="mt-4 pt-4 border-t border-white/[0.04] flex items-center gap-6 text-[11px] text-neutral-500">
                    <span>Total users: <strong className="text-white">{feat.totalUsers.toLocaleString()}</strong></span>
                    <span>Paid users: <strong className="text-white">{feat.totalPaid.toLocaleString()}</strong></span>
                    <span>Overall conversion: <strong className="text-white">{feat.totalUsers > 0 ? Math.round((feat.totalPaid / feat.totalUsers) * 100) : 0}%</strong></span>
                </div>
            </SectionCard>

            {/* ═══ 4. ONBOARDING ANALYTICS ═══ */}
            <SectionCard title="Onboarding Completion Analytics" icon={<Award className="w-4 h-4 text-amber-400" />}>
                <div className="grid grid-cols-3 gap-3 mb-5">
                    <div className="p-3 rounded-xl bg-emerald-500/[0.05] border border-emerald-500/10">
                        <p className="text-[10px] text-emerald-400/60 mb-0.5">Onboarded → Paid</p>
                        <p className="text-2xl font-bold text-emerald-400">{onb.conversion.onboardedConversionRate}%</p>
                        <p className="text-[10px] text-neutral-500">{onb.conversion.onboardedUsers} users started onboarding</p>
                    </div>
                    <div className="p-3 rounded-xl bg-rose-500/[0.05] border border-rose-500/10">
                        <p className="text-[10px] text-rose-400/60 mb-0.5">No Onboarding → Paid</p>
                        <p className="text-2xl font-bold text-rose-400">{onb.conversion.notOnboardedConversionRate}%</p>
                        <p className="text-[10px] text-neutral-500">{onb.conversion.notOnboardedUsers} users skipped</p>
                    </div>
                    <div className="p-3 rounded-xl bg-violet-500/[0.05] border border-violet-500/10">
                        <p className="text-[10px] text-violet-400/60 mb-0.5">Fully Onboarded → Paid</p>
                        <p className="text-2xl font-bold text-violet-400">{onb.conversion.fullyOnboardedConversionRate}%</p>
                        <p className="text-[10px] text-neutral-500">{onb.conversion.fullyOnboarded} completed all courses</p>
                    </div>
                </div>

                <div className="space-y-3">
                    {onb.courses.map((c: any) => (
                        <div key={c.courseId} className="flex items-center gap-4">
                            <div className="w-40 flex-shrink-0">
                                <p className="text-xs font-medium text-white capitalize">{c.courseId.replace(/-/g, ' ')}</p>
                                <p className="text-[10px] text-neutral-500">{c.usersStarted} started · {c.usersCompleted} finished</p>
                            </div>
                            <div className="flex-1">
                                <ProgressBar value={c.completionRate} max={100} color={c.completionRate > 70 ? 'bg-emerald-500' : c.completionRate > 40 ? 'bg-amber-500' : 'bg-rose-500'} />
                            </div>
                            <div className="w-20 text-right">
                                <span className={`text-xs font-bold ${c.completionRate > 70 ? 'text-emerald-400' : c.completionRate > 40 ? 'text-amber-400' : 'text-rose-400'}`}>
                                    {c.completionRate}% complete
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            </SectionCard>

            {/* ═══ 5. MODEL PROFITABILITY ═══ */}
            <SectionCard title="Model Profitability" icon={<Cpu className="w-4 h-4 text-violet-400" />}>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">Models Used</p>
                        <p className="text-lg font-bold text-white">{model.summary.totalModelsUsed}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">Credit Revenue</p>
                        <p className="text-lg font-bold text-emerald-400">${model.summary.totalRevenue.toLocaleString()}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">API Cost</p>
                        <p className="text-lg font-bold text-rose-400">${model.summary.totalApiCost.toLocaleString()}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <p className="text-[10px] text-neutral-500 mb-0.5">Avg Margin</p>
                        <p className="text-lg font-bold text-white">{model.summary.avgMarginPct}%</p>
                    </div>
                </div>

                <MiniTable
                    headers={['Model', 'Type', 'Calls', 'Revenue', 'Cost', 'Margin', 'Margin %']}
                    rows={model.models.slice(0, 15).map((m: any) => [
                        <span key="n" className="font-medium text-white truncate max-w-[140px] block">{m.name}</span>,
                        <span key="t" className="text-neutral-500">{m.type}</span>,
                        <span key="c" className="text-neutral-300">{m.totalCalls.toLocaleString()}</span>,
                        <span key="r" className="text-emerald-400">${m.revenue}</span>,
                        <span key="co" className="text-rose-400">${m.apiCost}</span>,
                        <span key="m" className={m.margin >= 0 ? 'text-emerald-400' : 'text-rose-400'}>${m.margin}</span>,
                        <MarginBadge key="mp" pct={m.marginPct} />,
                    ])}
                />
            </SectionCard>

            {/* ═══ 6. ATTRIBUTION & ACQUISITION (expanded) ═══ */}
            <SectionCard title="Attribution & Acquisition" icon={<Eye className="w-4 h-4 text-blue-400" />}>
                {(() => {
                    const summary = attr.summary || {};
                    const sources = attr.sources || [];
                    const utmSources = attr.utmSources || [];
                    const utmMediums = attr.utmMediums || [];
                    const utmCampaigns = attr.utmCampaigns || [];
                    const funnel = attr.referralFunnel || { signups: 0, activated: 0, converted: 0, activationRate: 0, conversionRate: 0 };
                    const topAffiliates = attr.topAffiliates || [];
                    const lastFeature = attr.lastFeatureBeforeUpgrade || [];
                    const ctaPerf = attr.ctaPerformance || [];
                    const dailySignups = attr.dailySignups || [];
                    const maxDaily = Math.max(1, ...dailySignups.map((d: any) => d.referral + d.utm + d.organic));

                    return (
                        <div className="space-y-6">
                            {/* Summary strip */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <p className="text-[10px] text-neutral-500">New signups</p>
                                    <p className="text-xl font-bold text-white">{summary.totalNewUsers ?? 0}</p>
                                </div>
                                <div className="p-3 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/15">
                                    <p className="text-[10px] text-neutral-500">Paid conversions</p>
                                    <p className="text-xl font-bold text-emerald-400">{summary.paidConversions ?? 0}</p>
                                    <p className="text-[10px] text-neutral-500">{summary.conversionRate ?? 0}% rate</p>
                                </div>
                                <div className="p-3 rounded-xl bg-cyan-500/[0.06] border border-cyan-500/15">
                                    <p className="text-[10px] text-neutral-500">Referral / UTM / Organic</p>
                                    <p className="text-xl font-bold text-cyan-400">
                                        {summary.referralSignups ?? 0} <span className="text-neutral-600">/</span>{' '}
                                        <span className="text-violet-400">{summary.utmSignups ?? 0}</span>{' '}
                                        <span className="text-neutral-600">/</span>{' '}
                                        <span className="text-neutral-300">{summary.organicSignups ?? 0}</span>
                                    </p>
                                </div>
                                <div className="p-3 rounded-xl bg-amber-500/[0.06] border border-amber-500/15">
                                    <p className="text-[10px] text-neutral-500">New-user revenue</p>
                                    <p className="text-xl font-bold text-amber-400">${summary.totalRevenueUsd ?? 0}</p>
                                </div>
                            </div>

                            {/* Daily signups stacked bar chart */}
                            {dailySignups.length > 0 && (
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">Daily signups by source</h4>
                                    <div className="flex items-end gap-[3px] h-24">
                                        {dailySignups.map((d: any) => {
                                            const total = d.referral + d.utm + d.organic;
                                            const h = (total / maxDaily) * 100;
                                            return (
                                                <div key={d.date} className="flex-1 flex flex-col justify-end group relative" title={`${d.date} · R ${d.referral} · U ${d.utm} · O ${d.organic}`}>
                                                    <div className="w-full flex flex-col" style={{ height: `${h}%` }}>
                                                        {d.referral > 0 && <div className="bg-cyan-500/80" style={{ flex: d.referral }} />}
                                                        {d.utm > 0 && <div className="bg-violet-500/70" style={{ flex: d.utm }} />}
                                                        {d.organic > 0 && <div className="bg-neutral-600/70" style={{ flex: d.organic }} />}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    <div className="flex items-center gap-4 mt-2 text-[10px] text-neutral-500">
                                        <span className="flex items-center gap-1"><span className="w-2 h-2 bg-cyan-500 rounded" />Referral</span>
                                        <span className="flex items-center gap-1"><span className="w-2 h-2 bg-violet-500 rounded" />UTM</span>
                                        <span className="flex items-center gap-1"><span className="w-2 h-2 bg-neutral-600 rounded" />Organic</span>
                                    </div>
                                </div>
                            )}

                            {/* Channels — signups + conversion rate + revenue */}
                            {sources.length > 0 && (
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">Channels — signups, conversion, revenue</h4>
                                    <p className="text-[10px] text-neutral-500 mb-3">First-touch attribution. Precedence: referral &gt; UTM source &gt; direct/organic.</p>
                                    <MiniTable
                                        headers={['Source', 'Signups', 'Paid', 'Conv %', 'Revenue', '$ / signup']}
                                        rows={sources.slice(0, 12).map((s: any) => [
                                            <span key="s" className="font-medium text-white">{s.source}</span>,
                                            <span key="sg">{s.signups}</span>,
                                            <span key="p" className="text-emerald-400">{s.paid}</span>,
                                            <MarginBadge key="cr" pct={Math.round(s.conversionRate)} />,
                                            <span key="r" className="text-amber-400">${s.revenueUsd}</span>,
                                            <span key="rps" className="text-neutral-400">${s.revenuePerSignup}</span>,
                                        ])}
                                    />
                                </div>
                            )}

                            {/* UTM detail grid */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">UTM sources</h4>
                                    {utmSources.length > 0 ? (
                                        <div className="space-y-1.5">
                                            {utmSources.slice(0, 8).map((s: any) => (
                                                <div key={s.name} className="flex items-center justify-between text-xs">
                                                    <span className="text-neutral-300 truncate">{s.name}</span>
                                                    <span className="flex items-center gap-2 shrink-0">
                                                        <span className="text-white font-semibold">{s.signups}</span>
                                                        <span className="text-emerald-400 tabular-nums">{s.conversionRate}%</span>
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-neutral-500 italic">No UTM-tagged signups</p>
                                    )}
                                </div>
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">UTM mediums</h4>
                                    {utmMediums.length > 0 ? (
                                        <div className="space-y-1.5">
                                            {utmMediums.slice(0, 8).map((s: any) => (
                                                <div key={s.name} className="flex items-center justify-between text-xs">
                                                    <span className="text-neutral-300 truncate">{s.name}</span>
                                                    <span className="flex items-center gap-2 shrink-0">
                                                        <span className="text-white font-semibold">{s.signups}</span>
                                                        <span className="text-emerald-400 tabular-nums">{s.conversionRate}%</span>
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-neutral-500 italic">No medium data</p>
                                    )}
                                </div>
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">UTM campaigns</h4>
                                    {utmCampaigns.length > 0 ? (
                                        <div className="space-y-1.5">
                                            {utmCampaigns.slice(0, 8).map((s: any) => (
                                                <div key={s.name} className="flex items-center justify-between text-xs">
                                                    <span className="text-neutral-300 truncate">{s.name}</span>
                                                    <span className="flex items-center gap-2 shrink-0">
                                                        <span className="text-white font-semibold">{s.signups}</span>
                                                        <span className="text-emerald-400 tabular-nums">{s.conversionRate}%</span>
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-neutral-500 italic">No campaign data</p>
                                    )}
                                </div>
                            </div>

                            {/* Referral funnel + top affiliates */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">Referral funnel</h4>
                                    <p className="text-[10px] text-neutral-500 mb-3">Signups → Activated (first generation) → Converted (first payment)</p>
                                    <div className="space-y-3">
                                        <FunnelStep label="Signups" value={funnel.signups} max={Math.max(1, funnel.signups)} color="bg-cyan-500" />
                                        <FunnelStep label={`Activated (${funnel.activationRate}%)`} value={funnel.activated} max={Math.max(1, funnel.signups)} color="bg-violet-500" />
                                        <FunnelStep label={`Converted (${funnel.conversionRate}%)`} value={funnel.converted} max={Math.max(1, funnel.signups)} color="bg-emerald-500" />
                                    </div>
                                </div>
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">Top affiliates in period</h4>
                                    {topAffiliates.length > 0 ? (
                                        <MiniTable
                                            headers={['Affiliate', 'Signups', 'Conv', 'Earned']}
                                            rows={topAffiliates.slice(0, 8).map((a: any) => [
                                                <div key="a" className="min-w-0">
                                                    <p className="text-white font-medium truncate">{a.ownerName || a.ownerEmail || '—'}</p>
                                                    <p className="text-[10px] text-neutral-500 truncate">{a.vanitySlug || a.code}</p>
                                                </div>,
                                                <span key="s">{a.signups}</span>,
                                                <span key="c" className="text-emerald-400">{a.converted}</span>,
                                                <span key="e" className="text-amber-400">${a.earningsUsd}</span>,
                                            ])}
                                        />
                                    ) : (
                                        <p className="text-xs text-neutral-500 italic">No referral signups in period</p>
                                    )}
                                </div>
                            </div>

                            {/* Last feature before upgrade + CTA performance */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">Last feature before upgrade</h4>
                                    <p className="text-[10px] text-neutral-500 mb-3">The activity a user did right before their first payment.</p>
                                    {lastFeature.length > 0 ? (
                                        <div className="space-y-2">
                                            {lastFeature.map((f: any) => (
                                                <div key={f.feature}>
                                                    <div className="flex items-center justify-between mb-1">
                                                        <span className="text-xs text-neutral-300">{f.feature}</span>
                                                        <span className="text-xs font-bold text-white">{f.count} ({f.percent}%)</span>
                                                    </div>
                                                    <ProgressBar value={f.percent} max={100} color="bg-violet-500" />
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-neutral-500 italic">No upgrade data in this period</p>
                                    )}
                                </div>
                                <div>
                                    <h4 className="text-xs font-semibold text-white mb-2">CTA performance</h4>
                                    <p className="text-[10px] text-neutral-500 mb-3">Unique users that touched each CTA and their paid-conversion rate.</p>
                                    {ctaPerf.length > 0 ? (
                                        <MiniTable
                                            headers={['CTA', 'Users', 'Paid', 'Conv %']}
                                            rows={ctaPerf.slice(0, 10).map((c: any) => [
                                                <span key="c" className="capitalize text-neutral-300">{c.cta.replace(/_/g, ' ')}</span>,
                                                <span key="u">{c.uniqueUsers}</span>,
                                                <span key="p" className="text-emerald-400">{c.paid}</span>,
                                                <span key="r" className="text-white tabular-nums">{c.conversionRate}%</span>,
                                            ])}
                                        />
                                    ) : (
                                        <p className="text-xs text-neutral-500 italic">No CTA data in this period</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })()}
            </SectionCard>
        </div>
    );
}
