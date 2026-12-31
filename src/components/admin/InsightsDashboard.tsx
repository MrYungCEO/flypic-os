'use client';

import { useEffect, useState } from 'react';
import {
    Loader2, RefreshCw, AlertTriangle, AlertOctagon, Info,
    Users, Zap, DollarSign, Sparkles, Target, CheckCircle2,
    TrendingUp, TrendingDown, Minus, Image as ImageIcon, Film,
    Workflow, Bot,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────

type AlertLevel = 'urgent' | 'warning' | 'info';

interface InsightsData {
    periodDays: number;
    generatedAt: string;
    alerts: Array<{ id: string; level: AlertLevel; title: string; detail?: string; metric?: string }>;
    activation: {
        periodSignups: number;
        prevPeriodSignups: number;
        avgDaysToPaid: number | null;
        conversionRatePct: number;
        prevConversionRatePct: number;
        conversionChangePct: number;
        stages: Array<{ key: string; label: string; count: number; pct: number; dropFromPrev: number }>;
    };
    creditWall: {
        heavyUsers: number;
        stillFree: number;
        converted: number;
        convertedPct: number;
        avgDaysToConvert: number | null;
        planBreakdown: Array<{ plan: string; count: number; pct: number }>;
    };
    featureConversion: {
        baselinePct: number;
        cohortSize: number;
        features: Array<{ key: string; label: string; usersTouched: number; convertedUsers: number; conversionPct: number; liftPct: number }>;
    };
    modelInsights: {
        summary: { totalCalls: number; totalApiCost: number; totalCreditsUsed: number; modelsTracked: number };
        models: Array<{
            modelId: string;
            name: string;
            type: string;
            calls: number;
            successRate: number;
            failures: number;
            avgLatencyMs: number | null;
            avgApiCost: number;
            totalCreditsUsed: number;
            estApiCost: number;
            verdict: 'promote' | 'review' | 'deprecate' | 'neutral';
        }>;
    };
}

// ─── Small building blocks ────────────────────────────────────────────

function SectionCard({ title, icon, children, subtitle }: { title: string; icon: React.ReactNode; children: React.ReactNode; subtitle?: string }) {
    return (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.04] flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-violet-500/10 border border-violet-500/15">{icon}</div>
                <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-bold text-white leading-tight">{title}</h3>
                    {subtitle && <p className="text-[11px] text-neutral-500 mt-0.5">{subtitle}</p>}
                </div>
            </div>
            <div className="p-5">{children}</div>
        </div>
    );
}

function StatTile({ label, value, sub, tone = 'neutral' }: { label: string; value: string | number; sub?: string; tone?: 'neutral' | 'emerald' | 'amber' | 'rose' | 'violet' }) {
    const tones: Record<string, string> = {
        neutral: 'bg-white/[0.02] border-white/[0.04] text-white',
        emerald: 'bg-emerald-500/[0.05] border-emerald-500/15 text-emerald-300',
        amber: 'bg-amber-500/[0.05] border-amber-500/15 text-amber-300',
        rose: 'bg-rose-500/[0.05] border-rose-500/15 text-rose-300',
        violet: 'bg-violet-500/[0.05] border-violet-500/15 text-violet-300',
    };
    return (
        <div className={`p-3 rounded-xl border ${tones[tone]}`}>
            <p className="text-[10px] uppercase tracking-wider text-neutral-500 mb-1 font-semibold">{label}</p>
            <p className="text-lg font-bold tabular-nums">{value}</p>
            {sub && <p className="text-[11px] text-neutral-500 mt-0.5">{sub}</p>}
        </div>
    );
}

function FunnelBar({ label, count, pct, dropFromPrev, accent, width }: { label: string; count: number; pct: number; dropFromPrev: number; accent: string; width: number }) {
    return (
        <div>
            <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-neutral-300">{label}</span>
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white tabular-nums">{count.toLocaleString()}</span>
                    <span className="text-[10px] text-neutral-500 tabular-nums w-12 text-right">{pct}%</span>
                </div>
            </div>
            <div className="w-full h-2 rounded-full bg-white/[0.04] overflow-hidden">
                <div className={`h-full rounded-full ${accent} transition-all duration-500`} style={{ width: `${width}%` }} />
            </div>
            {dropFromPrev > 0 && (
                <p className="text-[10px] text-rose-400/80 mt-1">−{dropFromPrev.toLocaleString()} lost from prior step</p>
            )}
        </div>
    );
}

function VerdictBadge({ verdict }: { verdict: 'promote' | 'review' | 'deprecate' | 'neutral' }) {
    const map = {
        promote: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
        review: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
        deprecate: 'text-neutral-400 bg-white/[0.04] border-white/[0.06]',
        neutral: 'text-neutral-400 bg-white/[0.02] border-white/[0.04]',
    };
    return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${map[verdict]}`}>{verdict}</span>;
}

function LiftBadge({ pct }: { pct: number }) {
    if (pct > 2) {
        return (
            <span className="inline-flex items-center gap-0.5 text-emerald-400 text-xs font-bold tabular-nums">
                <TrendingUp className="w-3 h-3" />+{pct}
            </span>
        );
    }
    if (pct < -2) {
        return (
            <span className="inline-flex items-center gap-0.5 text-rose-400 text-xs font-bold tabular-nums">
                <TrendingDown className="w-3 h-3" />{pct}
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-0.5 text-neutral-500 text-xs font-bold tabular-nums">
            <Minus className="w-3 h-3" />{pct > 0 ? '+' : ''}{pct}
        </span>
    );
}

const FEATURE_ICONS: Record<string, React.ReactNode> = {
    'image-gen': <ImageIcon className="w-3.5 h-3.5 text-purple-400" />,
    'video-gen': <Film className="w-3.5 h-3.5 text-cyan-400" />,
    workflows: <Workflow className="w-3.5 h-3.5 text-blue-400" />,
    'design-agent': <Bot className="w-3.5 h-3.5 text-emerald-400" />,
};

// ─── Main component ───────────────────────────────────────────────────

export default function InsightsDashboard() {
    const [data, setData] = useState<InsightsData | null>(null);
    const [loading, setLoading] = useState(false);
    const [days, setDays] = useState(30);

    const load = async (d: number) => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/analytics/insights?days=${d}`);
            if (res.ok) setData(await res.json());
        } catch (e) {
            console.error('Insights load failed:', e);
        }
        setLoading(false);
    };

    useEffect(() => { load(days); }, [days]);

    if (loading && !data) {
        return (
            <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-violet-400" />
            </div>
        );
    }
    if (!data) return null;

    const { alerts, activation, creditWall, featureConversion, modelInsights } = data;
    const maxStage = Math.max(1, ...activation.stages.map((s) => s.count));

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                    <h2 className="text-xl font-bold text-white">AI Insights</h2>
                    <p className="text-xs text-neutral-500 mt-1">
                        Actionable signals — what's converting, what's leaking, which models to promote or retire.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.04]">
                        {[7, 30, 90].map((d) => (
                            <button
                                key={d}
                                onClick={() => setDays(d)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                    days === d
                                        ? 'bg-violet-500/15 text-violet-400 border border-violet-500/20'
                                        : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
                                }`}
                            >
                                {d}d
                            </button>
                        ))}
                    </div>
                    <button
                        onClick={() => load(days)}
                        disabled={loading}
                        className="p-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] text-neutral-400 hover:text-white transition-colors disabled:opacity-50"
                        title="Refresh"
                    >
                        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>

            {/* Alerts strip */}
            {alerts.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {alerts.map((a) => {
                        const style =
                            a.level === 'urgent'
                                ? 'border-rose-500/20 bg-rose-500/[0.04]'
                                : a.level === 'warning'
                                    ? 'border-amber-500/20 bg-amber-500/[0.04]'
                                    : 'border-violet-500/20 bg-violet-500/[0.04]';
                        const iconColor =
                            a.level === 'urgent'
                                ? 'text-rose-400'
                                : a.level === 'warning'
                                    ? 'text-amber-400'
                                    : 'text-violet-400';
                        const Icon =
                            a.level === 'urgent' ? AlertOctagon : a.level === 'warning' ? AlertTriangle : Info;
                        return (
                            <div key={a.id} className={`p-4 rounded-xl border ${style}`}>
                                <div className="flex items-start gap-3">
                                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-start justify-between gap-3">
                                            <p className="text-sm font-semibold text-white leading-snug">{a.title}</p>
                                            {a.metric && (
                                                <span className={`text-xs font-bold tabular-nums shrink-0 ${iconColor}`}>{a.metric}</span>
                                            )}
                                        </div>
                                        {a.detail && (
                                            <p className="text-[11px] text-neutral-400 mt-1.5 leading-relaxed">{a.detail}</p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {alerts.length === 0 && (
                <div className="p-4 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.03] flex items-center gap-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <p className="text-sm text-emerald-300">
                        No pressing issues detected in the last {days} days. Funnel, conversion, and models look healthy.
                    </p>
                </div>
            )}

            {/* Activation funnel */}
            <SectionCard
                title="Activation funnel"
                subtitle={`Cohort: ${activation.periodSignups.toLocaleString()} signups in the last ${days} days`}
                icon={<Target className="w-4 h-4 text-violet-300" />}
            >
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                    <StatTile
                        label="Period signups"
                        value={activation.periodSignups.toLocaleString()}
                        sub={activation.prevPeriodSignups > 0 ? `vs ${activation.prevPeriodSignups.toLocaleString()} prior` : undefined}
                    />
                    <StatTile
                        label="Paid conversion"
                        value={`${activation.conversionRatePct}%`}
                        sub={`${activation.conversionChangePct >= 0 ? '+' : ''}${activation.conversionChangePct} pts vs prior`}
                        tone={activation.conversionChangePct >= 0 ? 'emerald' : 'rose'}
                    />
                    <StatTile
                        label="Avg days to paid"
                        value={activation.avgDaysToPaid != null ? activation.avgDaysToPaid.toFixed(1) : '—'}
                        sub="signup → first payment"
                    />
                    <StatTile
                        label="Prior period rate"
                        value={`${activation.prevConversionRatePct}%`}
                        sub="same length, previous window"
                    />
                </div>
                <div className="space-y-3.5">
                    {activation.stages.map((s, i) => {
                        const accent =
                            i === activation.stages.length - 1
                                ? 'bg-emerald-500'
                                : i >= 2
                                    ? 'bg-violet-500'
                                    : 'bg-blue-500';
                        const width = (s.count / maxStage) * 100;
                        return (
                            <FunnelBar
                                key={s.key}
                                label={s.label}
                                count={s.count}
                                pct={s.pct}
                                dropFromPrev={i === 0 ? 0 : s.dropFromPrev}
                                accent={accent}
                                width={Math.max(width, 2)}
                            />
                        );
                    })}
                </div>
            </SectionCard>

            {/* Credit wall */}
            <SectionCard
                title="Credit wall & upgrade behaviour"
                subtitle="Free users who burned ≥ 50 credits — what they did next"
                icon={<Zap className="w-4 h-4 text-violet-300" />}
            >
                {creditWall.heavyUsers === 0 ? (
                    <p className="text-sm text-neutral-500">
                        No free users hit the 50-credit threshold in this window. Nothing to report.
                    </p>
                ) : (
                    <>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                            <StatTile label="Hit the wall" value={creditWall.heavyUsers.toLocaleString()} sub="≥ 50 credits used" />
                            <StatTile
                                label="Upgraded"
                                value={creditWall.converted.toLocaleString()}
                                sub={`${creditWall.convertedPct}% of wall cohort`}
                                tone="emerald"
                            />
                            <StatTile
                                label="Still free"
                                value={creditWall.stillFree.toLocaleString()}
                                sub="didn't convert"
                                tone={creditWall.heavyUsers > 0 && creditWall.stillFree / creditWall.heavyUsers > 0.6 ? 'rose' : 'neutral'}
                            />
                            <StatTile
                                label="Avg days to upgrade"
                                value={creditWall.avgDaysToConvert != null ? creditWall.avgDaysToConvert.toFixed(1) : '—'}
                                sub="from signup"
                            />
                        </div>
                        {creditWall.planBreakdown.length > 0 && (
                            <>
                                <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">
                                    Which plans the wall converts to
                                </p>
                                <div className="space-y-2">
                                    {creditWall.planBreakdown.map((p) => (
                                        <div key={p.plan}>
                                            <div className="flex items-center justify-between mb-1">
                                                <span className="text-xs text-neutral-300 capitalize">{p.plan}</span>
                                                <span className="text-xs text-white font-bold tabular-nums">
                                                    {p.count} <span className="text-neutral-500 font-normal">({p.pct}%)</span>
                                                </span>
                                            </div>
                                            <div className="w-full h-1.5 rounded-full bg-white/[0.04] overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-violet-500 transition-all duration-500"
                                                    style={{ width: `${p.pct}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}
            </SectionCard>

            {/* Feature → conversion */}
            <SectionCard
                title="Feature → conversion lift"
                subtitle={`Baseline in cohort: ${featureConversion.baselinePct}% signup → paid`}
                icon={<Sparkles className="w-4 h-4 text-violet-300" />}
            >
                {featureConversion.cohortSize === 0 ? (
                    <p className="text-sm text-neutral-500">
                        No cohort data for this window. Try a longer period.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b border-white/[0.04]">
                                    <th className="text-left py-2 px-2 text-neutral-500 font-medium">Feature</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">Touched</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">Converted</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">Rate</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">Lift (pts)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {featureConversion.features.map((f) => (
                                    <tr key={f.key} className="border-b border-white/[0.02] hover:bg-white/[0.02]">
                                        <td className="py-2 px-2 text-neutral-300">
                                            <span className="inline-flex items-center gap-2">
                                                {FEATURE_ICONS[f.key]}
                                                {f.label}
                                            </span>
                                        </td>
                                        <td className="py-2 px-2 text-right text-neutral-300 tabular-nums">{f.usersTouched.toLocaleString()}</td>
                                        <td className="py-2 px-2 text-right text-neutral-300 tabular-nums">{f.convertedUsers.toLocaleString()}</td>
                                        <td className="py-2 px-2 text-right text-white font-semibold tabular-nums">{f.conversionPct}%</td>
                                        <td className="py-2 px-2 text-right"><LiftBadge pct={f.liftPct} /></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </SectionCard>

            {/* Model insights */}
            <SectionCard
                title="Model performance & verdicts"
                subtitle={`${modelInsights.summary.modelsTracked} models, ${modelInsights.summary.totalCalls.toLocaleString()} calls, ~$${modelInsights.summary.totalApiCost.toLocaleString()} API spend`}
                icon={<DollarSign className="w-4 h-4 text-violet-300" />}
            >
                {modelInsights.models.length === 0 ? (
                    <p className="text-sm text-neutral-500">No model activity recorded in this window.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b border-white/[0.04]">
                                    <th className="text-left py-2 px-2 text-neutral-500 font-medium">Model</th>
                                    <th className="text-left py-2 px-2 text-neutral-500 font-medium">Type</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">Calls</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">Success</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">Avg latency</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">$/call</th>
                                    <th className="text-right py-2 px-2 text-neutral-500 font-medium">API spend</th>
                                    <th className="text-center py-2 px-2 text-neutral-500 font-medium">Verdict</th>
                                </tr>
                            </thead>
                            <tbody>
                                {modelInsights.models.map((m) => (
                                    <tr key={m.modelId} className="border-b border-white/[0.02] hover:bg-white/[0.02]">
                                        <td className="py-2 px-2 text-neutral-300 max-w-[220px] truncate" title={m.modelId}>
                                            {m.name}
                                        </td>
                                        <td className="py-2 px-2 text-neutral-400 capitalize">{m.type}</td>
                                        <td className="py-2 px-2 text-right text-neutral-300 tabular-nums">{m.calls.toLocaleString()}</td>
                                        <td className={`py-2 px-2 text-right tabular-nums font-semibold ${m.successRate >= 95 ? 'text-emerald-400' : m.successRate >= 90 ? 'text-amber-400' : 'text-rose-400'}`}>
                                            {m.successRate}%
                                        </td>
                                        <td className="py-2 px-2 text-right text-neutral-300 tabular-nums">
                                            {m.avgLatencyMs != null ? `${(m.avgLatencyMs / 1000).toFixed(1)}s` : '—'}
                                        </td>
                                        <td className="py-2 px-2 text-right text-neutral-300 tabular-nums">
                                            ${m.avgApiCost.toFixed(4)}
                                        </td>
                                        <td className="py-2 px-2 text-right text-neutral-300 tabular-nums">
                                            ${m.estApiCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-2 px-2 text-center"><VerdictBadge verdict={m.verdict} /></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </SectionCard>

            {/* Footer */}
            <div className="flex items-center justify-between pt-2 text-[10px] text-neutral-600">
                <span>Period: last {data.periodDays} days</span>
                <span>Generated {new Date(data.generatedAt).toLocaleString()}</span>
            </div>
        </div>
    );
}
