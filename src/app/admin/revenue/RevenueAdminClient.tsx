'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Users,
  CreditCard,
  Activity,
  ArrowLeft,
  RefreshCw,
  Calendar,
  Crown,
  Target,
  Percent,
  ChevronRight,
  BarChart3,
  PieChart,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
} from 'lucide-react';

interface RevenueMetrics {
  mrr: number;
  arr: number;
  totalRevenue: number;
  revenueToday: number;
  revenueThisWeek: number;
  revenueThisMonth: number;
  mrrGrowth: number;
  revenueGrowthMoM: number;
  totalPaidUsers: number;
  newPaidUsersToday: number;
  newPaidUsersThisMonth: number;
  activeSubscribers: number;
  churnRate: number;
  churnsThisMonth: number;
  retentionRate: number;
  arpu: number;
  ltv: number;
  freeToTrialRate: number;
  trialToPaidRate: number;
  overallConversionRate: number;
  planDistribution: Array<{
    plan: string;
    count: number;
    revenue: number;
    percentage: number;
  }>;
  dailyRevenue: Array<{
    date: string;
    revenue: number;
    payments: number;
    newSubscriptions: number;
    churns: number;
  }>;
  topCustomers: Array<{
    name: string;
    email: string;
    totalSpent: number;
    plan: string;
    payments: number;
  }>;
}

export function RevenueAdminClient() {
  const [metrics, setMetrics] = useState<RevenueMetrics | null>(null);
  const [meta, setMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState(30);

  useEffect(() => {
    fetchMetrics();
  }, [period]);

  const fetchMetrics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/revenue?days=${period}`);
      const data = await res.json();
      if (data.success) {
        setMetrics(data.metrics);
        setMeta(data.meta);
      } else {
        setError(data.error || 'Failed to fetch metrics');
      }
    } catch (err) {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const formatPercent = (value: number) => {
    return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
  };

  if (loading && !metrics) {
    return (
      <div className="min-h-screen bg-[#030305] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-10 h-10 text-emerald-500 animate-spin" />
          <span className="text-neutral-400 text-sm">Loading revenue data...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#030305] text-white">
      {/* Ambient Background */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-0 right-1/4 w-[600px] h-[600px] bg-emerald-600/5 rounded-full blur-[150px]" />
        <div className="absolute bottom-1/4 left-1/4 w-[500px] h-[500px] bg-cyan-600/5 rounded-full blur-[150px]" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <header className="mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link 
                href="/admin"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors"
              >
                <ArrowLeft className="w-5 h-5 text-neutral-400" />
              </Link>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-emerald-400/70 font-medium mb-1">
                  ADMIN CONSOLE
                </div>
                <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                  Revenue & <span className="bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">KPIs</span>
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Period Selector */}
              <div className="flex items-center gap-1 bg-white/5 rounded-xl p-1 border border-white/5">
                {[7, 30, 90].map((d) => (
                  <button
                    key={d}
                    onClick={() => setPeriod(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      period === d
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'text-neutral-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {d}D
                  </button>
                ))}
              </div>

              <button
                onClick={fetchMetrics}
                disabled={loading}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-5 h-5 text-neutral-400 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </header>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-400" />
            <span className="text-red-300">{error}</span>
          </div>
        )}

        {metrics && (
          <>
            {/* Primary KPIs Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <KPICard
                label="MRR"
                value={formatCurrency(metrics.mrr)}
                change={metrics.mrrGrowth}
                icon={<DollarSign className="w-5 h-5" />}
                color="emerald"
              />
              <KPICard
                label="ARR"
                value={formatCurrency(metrics.arr)}
                subtext="Projected"
                icon={<TrendingUp className="w-5 h-5" />}
                color="cyan"
              />
              <KPICard
                label="Active Subscribers"
                value={metrics.activeSubscribers.toLocaleString()}
                change={metrics.newPaidUsersThisMonth}
                changeLabel="new this month"
                icon={<Users className="w-5 h-5" />}
                color="violet"
              />
              <KPICard
                label="Churn Rate"
                value={`${metrics.churnRate}%`}
                subtext={`${metrics.churnsThisMonth} this month`}
                icon={<Activity className="w-5 h-5" />}
                color={metrics.churnRate > 5 ? 'red' : 'emerald'}
                invertColor
              />
            </div>

            {/* Secondary KPIs Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <MetricCard
                label="Revenue Today"
                value={formatCurrency(metrics.revenueToday)}
                icon={<Calendar className="w-4 h-4" />}
              />
              <MetricCard
                label="Revenue This Week"
                value={formatCurrency(metrics.revenueThisWeek)}
                icon={<BarChart3 className="w-4 h-4" />}
              />
              <MetricCard
                label="ARPU"
                value={formatCurrency(metrics.arpu)}
                subtext="Per user/mo"
                icon={<Target className="w-4 h-4" />}
              />
              <MetricCard
                label="LTV"
                value={formatCurrency(metrics.ltv)}
                subtext="Lifetime value"
                icon={<Crown className="w-4 h-4" />}
              />
            </div>

            {/* Charts & Details Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
              {/* Revenue Chart */}
              <div className="lg:col-span-2 bg-[rgba(8,8,12,0.8)] rounded-2xl border border-white/5 p-6">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-emerald-400" />
                    Revenue Trend
                  </h3>
                  <span className="text-xs text-neutral-500">Last {period} days</span>
                </div>
                
                {/* Simple Bar Chart */}
                <div className="h-48 flex items-end gap-1">
                  {metrics.dailyRevenue.slice(-28).map((day, i) => {
                    const maxRevenue = Math.max(...metrics.dailyRevenue.map(d => d.revenue));
                    const height = maxRevenue > 0 ? (day.revenue / maxRevenue) * 100 : 0;
                    
                    return (
                      <div
                        key={day.date}
                        className="flex-1 group relative"
                      >
                        <div
                          className="w-full bg-gradient-to-t from-emerald-600/60 to-emerald-400/60 rounded-t transition-all group-hover:from-emerald-500 group-hover:to-emerald-300"
                          style={{ height: `${Math.max(height, 2)}%` }}
                        />
                        
                        {/* Tooltip */}
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-black/90 rounded text-[10px] text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                          <div className="font-medium">{formatCurrency(day.revenue)}</div>
                          <div className="text-neutral-400">{new Date(day.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                
                {/* X Axis Labels */}
                <div className="flex justify-between mt-2 text-[10px] text-neutral-500">
                  <span>{new Date(metrics.dailyRevenue[0]?.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                  <span>Today</span>
                </div>
              </div>

              {/* Plan Distribution */}
              <div className="bg-[rgba(8,8,12,0.8)] rounded-2xl border border-white/5 p-6">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                    <PieChart className="w-5 h-5 text-violet-400" />
                    Plan Mix
                  </h3>
                </div>

                <div className="space-y-4">
                  {metrics.planDistribution.length > 0 ? (
                    metrics.planDistribution.map((plan, i) => {
                      const colors = ['emerald', 'violet', 'cyan', 'amber'];
                      const color = colors[i % colors.length];
                      
                      return (
                        <div key={plan.plan} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className={`w-2 h-2 rounded-full bg-${color}-500`} />
                              <span className="text-sm font-medium text-white capitalize">{plan.plan}</span>
                            </div>
                            <span className="text-sm text-neutral-400">{plan.count} users</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-white/5 rounded-full overflow-hidden">
                              <div
                                className={`h-full bg-gradient-to-r from-${color}-600 to-${color}-400 rounded-full transition-all`}
                                style={{ width: `${plan.percentage}%` }}
                              />
                            </div>
                            <span className="text-xs text-neutral-500 w-16 text-right">
                              {formatCurrency(plan.revenue)}/mo
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center py-8 text-neutral-500">
                      <PieChart className="w-10 h-10 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">No paid plans yet</p>
                    </div>
                  )}
                </div>

                {/* Total MRR */}
                <div className="mt-6 pt-4 border-t border-white/5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-neutral-400">Total MRR</span>
                    <span className="text-lg font-bold text-emerald-400">
                      {formatCurrency(metrics.mrr)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Row - Conversion & Top Customers */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Conversion Funnel */}
              <div className="bg-[rgba(8,8,12,0.8)] rounded-2xl border border-white/5 p-6">
                <h3 className="text-lg font-semibold text-white flex items-center gap-2 mb-6">
                  <Target className="w-5 h-5 text-cyan-400" />
                  Conversion Metrics
                </h3>

                <div className="space-y-4">
                  <ConversionMetric
                    label="Free → Paid"
                    value={metrics.overallConversionRate}
                    benchmark={5}
                  />
                  <ConversionMetric
                    label="Retention Rate"
                    value={metrics.retentionRate}
                    benchmark={90}
                  />
                  <ConversionMetric
                    label="Churn Rate"
                    value={metrics.churnRate}
                    benchmark={5}
                    invert
                  />
                </div>

                {/* Quick Stats */}
                <div className="grid grid-cols-2 gap-3 mt-6 pt-4 border-t border-white/5">
                  <div className="bg-white/5 rounded-xl p-3">
                    <div className="text-[10px] uppercase tracking-widest text-neutral-500 mb-1">Total Users</div>
                    <div className="text-xl font-bold text-white">{meta?.totalUsers ?? Math.round(metrics.totalPaidUsers / (metrics.overallConversionRate / 100 || 1))}</div>
                  </div>
                  <div className="bg-white/5 rounded-xl p-3">
                    <div className="text-[10px] uppercase tracking-widest text-neutral-500 mb-1">Paid Users</div>
                    <div className="text-xl font-bold text-emerald-400">{metrics.totalPaidUsers}</div>
                  </div>
                </div>
              </div>

              {/* Top Customers */}
              <div className="bg-[rgba(8,8,12,0.8)] rounded-2xl border border-white/5 p-6">
                <h3 className="text-lg font-semibold text-white flex items-center gap-2 mb-6">
                  <Crown className="w-5 h-5 text-amber-400" />
                  Top Customers
                </h3>

                <div className="space-y-3">
                  {metrics.topCustomers.length > 0 ? (
                    metrics.topCustomers.slice(0, 5).map((customer, i) => (
                      <div
                        key={customer.email || i}
                        className="flex items-center justify-between p-3 rounded-xl bg-white/5 hover:bg-white/10 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold ${
                            i === 0 ? 'bg-amber-500/20 text-amber-400' :
                            i === 1 ? 'bg-neutral-500/20 text-neutral-300' :
                            i === 2 ? 'bg-orange-700/20 text-orange-400' :
                            'bg-white/5 text-neutral-400'
                          }`}>
                            {i + 1}
                          </div>
                          <div>
                            <div className="text-sm font-medium text-white truncate max-w-[180px]">
                              {customer.name}
                            </div>
                            <div className="text-xs text-neutral-500 capitalize">{customer.plan}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-emerald-400">
                            {formatCurrency(customer.totalSpent)}
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            {customer.payments} payment{customer.payments !== 1 ? 's' : ''}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-8 text-neutral-500">
                      <Users className="w-10 h-10 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">No customer data yet</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Component: KPI Card (Large)
function KPICard({
  label,
  value,
  change,
  changeLabel,
  subtext,
  icon,
  color,
  invertColor,
}: {
  label: string;
  value: string;
  change?: number;
  changeLabel?: string;
  subtext?: string;
  icon: React.ReactNode;
  color: 'emerald' | 'cyan' | 'violet' | 'red' | 'amber';
  invertColor?: boolean;
}) {
  const colorClasses = {
    emerald: 'from-emerald-600/20 to-emerald-400/10 border-emerald-500/20 text-emerald-400',
    cyan: 'from-cyan-600/20 to-cyan-400/10 border-cyan-500/20 text-cyan-400',
    violet: 'from-violet-600/20 to-violet-400/10 border-violet-500/20 text-violet-400',
    red: 'from-red-600/20 to-red-400/10 border-red-500/20 text-red-400',
    amber: 'from-amber-600/20 to-amber-400/10 border-amber-500/20 text-amber-400',
  };

  const isPositive = invertColor ? (change !== undefined && change < 0) : (change !== undefined && change > 0);

  return (
    <div className={`relative rounded-2xl bg-gradient-to-br ${colorClasses[color]} border p-5 overflow-hidden`}>
      {/* Grid pattern */}
      <div className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)`,
          backgroundSize: '20px 20px'
        }}
      />
      
      <div className="relative">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[10px] uppercase tracking-widest text-neutral-400 font-medium">{label}</span>
          <div className={`p-2 rounded-lg bg-white/5`}>
            {icon}
          </div>
        </div>
        
        <div className="text-3xl font-bold text-white mb-2">{value}</div>
        
        {change !== undefined && (
          <div className={`flex items-center gap-1 text-sm ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
            {isPositive ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
            <span>{change > 0 ? '+' : ''}{change}{typeof change === 'number' && !changeLabel ? '%' : ''}</span>
            {changeLabel && <span className="text-neutral-500 text-xs">{changeLabel}</span>}
          </div>
        )}
        
        {subtext && !change && (
          <div className="text-xs text-neutral-500">{subtext}</div>
        )}
      </div>
    </div>
  );
}

// Component: Metric Card (Small)
function MetricCard({
  label,
  value,
  subtext,
  icon,
}: {
  label: string;
  value: string;
  subtext?: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-[rgba(8,8,12,0.8)] rounded-xl border border-white/5 p-4 hover:border-white/10 transition-colors">
      <div className="flex items-center gap-2 mb-2">
        <div className="text-neutral-500">{icon}</div>
        <span className="text-[10px] uppercase tracking-widest text-neutral-500 font-medium">{label}</span>
      </div>
      <div className="text-xl font-bold text-white">{value}</div>
      {subtext && <div className="text-[10px] text-neutral-500 mt-1">{subtext}</div>}
    </div>
  );
}

// Component: Conversion Metric
function ConversionMetric({
  label,
  value,
  benchmark,
  invert,
}: {
  label: string;
  value: number;
  benchmark: number;
  invert?: boolean;
}) {
  const isGood = invert ? value <= benchmark : value >= benchmark;
  
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm text-neutral-400">{label}</span>
        <span className={`text-sm font-bold ${isGood ? 'text-emerald-400' : 'text-amber-400'}`}>
          {value.toFixed(1)}%
        </span>
      </div>
      <div className="h-2 bg-white/5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${
            isGood ? 'bg-gradient-to-r from-emerald-600 to-emerald-400' : 'bg-gradient-to-r from-amber-600 to-amber-400'
          }`}
          style={{ width: `${Math.min(value, 100)}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] text-neutral-500">
        <span>0%</span>
        <span className="flex items-center gap-1">
          <span>Benchmark: {benchmark}%</span>
          {isGood ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : <AlertCircle className="w-3 h-3 text-amber-400" />}
        </span>
        <span>100%</span>
      </div>
    </div>
  );
}
