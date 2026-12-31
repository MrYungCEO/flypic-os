'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Users, DollarSign, CheckCircle, Clock, Search, ChevronLeft,
  ChevronRight, Loader2, Shield, ShieldOff, Settings, Save,
  AlertCircle, TrendingUp, UserCheck, UserX, X, Pencil,
  Banknote, XCircle, CreditCard, Wallet, PiggyBank, Hourglass, Activity,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────

interface Affiliate {
  id: string;
  userId: string;
  code: string;
  vanitySlug: string | null;
  clicks: number;
  isApproved: boolean;
  customCommissionRate: number | null;
  customRecurringRate: number | null;
  adminNotes: string | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
  };
  // Referral funnel
  totalReferrals: number;
  activeReferrals: number;
  convertedReferrals: number;
  conversionRate: number;
  // Commission activity
  commissionsCount: number;
  lastCommissionAt: string | null;
  // $ buckets
  totalEarnings: number;            // back-compat alias for lifetimeEarned
  lifetimeEarned: number;
  lifetimeRevenue: number;
  paidOut: number;
  processing: number;
  availableMatured: number;         // matured commissions BEFORE subtracting in-flight payouts
  availableAfterInflight: number;   // what they can actually request right now
  pendingUnmatured: number;         // still in 7-day chargeback window
  reversed: number;
  // Payouts currently in flight (pending / approved / processing)
  inflightPayoutsCount: number;
  inflightPayoutsUsd: number;
}

interface AdminStats {
  totalAffiliates: number;
  approvedAffiliates: number;
  pendingAffiliates: number;
  // Funnel
  totalReferrals: number;
  pendingReferralsCount: number;
  activeReferralsCount: number;
  convertedReferrals: number;
  newReferralsInPeriod: number;
  conversionRate: number;
  // Commission $
  totalCommissionsPaid: number;
  processingCommissions: number;
  availableMaturedCommissions: number;
  pendingUnmaturedCommissions: number;
  reversedCommissions: number;
  outstandingLiability: number;
  lifetimeReferralRevenue: number;
  lifetimeCommissionsCreated: number;
  // Period
  periodDays: number;
  commissionsInPeriod: number;
  revenueInPeriod: number;
  commissionsInPeriodCount: number;
  // Payouts $
  pendingPayoutsCount: number;
  pendingPayoutsAmount: number;
  approvedPayoutsCount: number;
  approvedPayoutsAmount: number;
  paidPayoutsLifetime: number;
  paidPayoutsLifetimeCount: number;
  paidPayoutsInPeriod: number;
  paidPayoutsInPeriodCount: number;
  // Chart
  dailyCommissions: Array<{ date: string; commissionUsd: number; revenueUsd: number; count: number }>;
}

interface Config {
  enabled: boolean;
  referrerCreditsOnSignup: number;
  referredCreditsOnSignup: number;
  referrerCreditsOnConvert: number;
  referrerCashOnConvert: number;
  baseCommissionRate: number;
  recurringCommissionRate: number;
  recurringDurationMonths: number;
  minPayoutUsd: number;
  cookieDurationDays: number;
  profitMarginPercent: number;
  lastTouchAttribution: boolean;
}

// ─── Main Component ──────────────────────────────────────────────

export function AffiliatesAdminClient({ embedded = false }: { embedded?: boolean } = {}) {
  const [affiliates, setAffiliates] = useState<Affiliate[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Stats period
  const [statsDays, setStatsDays] = useState<7 | 30 | 90>(30);

  // Expanded affiliate row (click to reveal $ breakdown)
  const [expandedAffiliateId, setExpandedAffiliateId] = useState<string | null>(null);

  // Modal
  const [editingAffiliate, setEditingAffiliate] = useState<Affiliate | null>(null);
  const [editForm, setEditForm] = useState({
    isApproved: false,
    customCommissionRate: '',
    customRecurringRate: '',
    adminNotes: '',
  });

  // Tab
  const [activeTab, setActiveTab] = useState<'affiliates' | 'payouts' | 'config'>('affiliates');

  // Payouts state
  const [payouts, setPayouts] = useState<any[]>([]);
  const [payoutsLoading, setPayoutsLoading] = useState(false);
  const [payoutFilter, setPayoutFilter] = useState('all');
  const [processingPayout, setProcessingPayout] = useState<string | null>(null);
  const [payoutTxId, setPayoutTxId] = useState('');

  // Config edit state
  const [configForm, setConfigForm] = useState<Config | null>(null);

  // Add affiliate state
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userResults, setUserResults] = useState<{ id: string; email: string; displayName: string | null }[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [addingAffiliate, setAddingAffiliate] = useState<string | null>(null);

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  // User search for adding affiliates (debounced)
  useEffect(() => {
    if (!userSearch || userSearch.length < 2) {
      setUserResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await fetch(`/api/admin/referral/search-users?q=${encodeURIComponent(userSearch)}`);
        if (res.ok) {
          const data = await res.json();
          setUserResults(data.users);
        }
      } catch { /* ignore */ }
      setSearchingUsers(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [userSearch]);

  const handleAddAffiliate = async (userId: string) => {
    setAddingAffiliate(userId);
    try {
      const res = await fetch('/api/admin/referral/create-affiliate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, autoApprove: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      showSuccess(data.message);
      setUserSearch('');
      setUserResults([]);
      setShowAddPanel(false);
      fetchAffiliates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add affiliate');
    } finally {
      setAddingAffiliate(null);
    }
  };

  const fetchAffiliates = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        status: statusFilter,
        page: String(page),
        limit: '50',
        days: String(statsDays),
      });
      if (search) params.set('search', search);

      const res = await fetch(`/api/admin/referral/affiliates?${params}`);
      if (!res.ok) throw new Error('Failed to fetch affiliates');

      const data = await res.json();
      setAffiliates(data.affiliates);
      setStats(data.stats);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, page, statsDays]);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/referral/config');
      if (!res.ok) throw new Error('Failed to fetch config');
      const data = await res.json();
      setConfig(data.config);
      setConfigForm(data.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load config');
    }
  }, []);

  const fetchPayouts = useCallback(async () => {
    try {
      setPayoutsLoading(true);
      const params = new URLSearchParams({ status: payoutFilter });
      const res = await fetch(`/api/admin/referral/payouts?${params}`);
      if (!res.ok) throw new Error('Failed to fetch payouts');
      const data = await res.json();
      setPayouts(data.payouts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payouts');
    } finally {
      setPayoutsLoading(false);
    }
  }, [payoutFilter]);

  const handlePayoutAction = async (payoutId: string, action: 'approve' | 'reject' | 'paid') => {
    try {
      setProcessingPayout(payoutId);
      const body: Record<string, string> = { payoutId, action };
      if (action === 'paid' && payoutTxId) body.transactionId = payoutTxId;
      const res = await fetch('/api/admin/referral/payouts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed');
      }
      showSuccess(`Payout ${action === 'paid' ? 'marked as paid' : action + 'd'}`);
      setPayoutTxId('');
      fetchPayouts();
      fetchAffiliates(); // Refresh stats
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payout action failed');
    } finally {
      setProcessingPayout(null);
    }
  };

  useEffect(() => {
    fetchAffiliates();
    fetchConfig();
  }, [fetchAffiliates, fetchConfig]);

  useEffect(() => {
    if (activeTab === 'payouts') fetchPayouts();
  }, [activeTab, fetchPayouts]);

  // Debounced search
  const [searchInput, setSearchInput] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleQuickApprove = async (affiliate: Affiliate, approve: boolean) => {
    try {
      const res = await fetch('/api/admin/referral/affiliates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ affiliateId: affiliate.id, isApproved: approve }),
      });
      if (!res.ok) throw new Error('Failed to update');
      showSuccess(`${affiliate.user.displayName || affiliate.user.email} ${approve ? 'approved' : 'revoked'}`);
      fetchAffiliates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const openEditModal = (affiliate: Affiliate) => {
    setEditingAffiliate(affiliate);
    setEditForm({
      isApproved: affiliate.isApproved,
      customCommissionRate: affiliate.customCommissionRate !== null ? String(affiliate.customCommissionRate * 100) : '',
      customRecurringRate: affiliate.customRecurringRate !== null ? String(affiliate.customRecurringRate * 100) : '',
      adminNotes: affiliate.adminNotes || '',
    });
  };

  const handleSaveAffiliate = async () => {
    if (!editingAffiliate) return;
    try {
      setSaving(true);
      const body: Record<string, unknown> = {
        affiliateId: editingAffiliate.id,
        isApproved: editForm.isApproved,
        adminNotes: editForm.adminNotes || null,
      };

      if (editForm.customCommissionRate.trim()) {
        body.customCommissionRate = parseFloat(editForm.customCommissionRate) / 100;
      } else {
        body.customCommissionRate = null;
      }

      if (editForm.customRecurringRate.trim()) {
        body.customRecurringRate = parseFloat(editForm.customRecurringRate) / 100;
      } else {
        body.customRecurringRate = null;
      }

      const res = await fetch('/api/admin/referral/affiliates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to update');
      }

      showSuccess('Affiliate updated');
      setEditingAffiliate(null);
      fetchAffiliates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!configForm) return;
    try {
      setSaving(true);
      const res = await fetch('/api/admin/referral/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(configForm),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to update config');
      }

      const data = await res.json();
      setConfig(data.config);
      showSuccess('Config saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Config update failed');
    } finally {
      setSaving(false);
    }
  };

  // When embedded inside AdminClient, skip the dedicated page shell — the
  // parent provides the sidebar, header, and background glow.
  return (
    <div className={embedded ? 'text-neutral-200 font-sans' : 'min-h-screen bg-[#030303] text-neutral-200 font-sans relative overflow-hidden'}>
      {!embedded && (
        <div className="fixed inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/20 rounded-full blur-[120px]" />
          <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-pink-600/15 rounded-full blur-[120px]" />
        </div>
      )}

      <div className={embedded ? 'p-8 max-w-7xl mx-auto' : 'relative z-10 max-w-7xl mx-auto px-6 py-8'}>
        {/* Header */}
        <div className="flex items-center justify-between mb-8 gap-4 flex-wrap">
          {!embedded ? (
            <div className="flex items-center gap-4">
              <a
                href="/admin"
                className="p-2 bg-white/5 hover:bg-white/10 rounded-lg transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </a>
              <div>
                <h1 className="text-3xl font-bold bg-gradient-to-r from-white via-purple-200 to-pink-200 bg-clip-text text-transparent">
                  Affiliate Management
                </h1>
                <p className="text-sm text-neutral-400 mt-1">
                  Manage affiliates, commissions, and global config
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-neutral-500">Manage affiliates, commissions, and global config</p>
          )}

          {/* Tab Toggle */}
          <div className="flex bg-neutral-900/50 border border-white/10 rounded-xl p-1">
            <button
              onClick={() => setActiveTab('affiliates')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'affiliates'
                  ? 'bg-purple-600/30 text-white border border-purple-500/30'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4 inline mr-2" />
              Affiliates
            </button>
            <button
              onClick={() => setActiveTab('payouts')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'payouts'
                  ? 'bg-purple-600/30 text-white border border-purple-500/30'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Banknote className="w-4 h-4 inline mr-2" />
              Payouts
              {stats && stats.pendingPayoutsCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 bg-amber-500/20 text-amber-400 rounded-full text-[10px] font-bold">
                  {stats.pendingPayoutsCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('config')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'config'
                  ? 'bg-purple-600/30 text-white border border-purple-500/30'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4 inline mr-2" />
              Config
            </button>
          </div>
        </div>

        {/* Toasts */}
        {error && (
          <div className="mb-4 p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3 text-red-300">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span className="text-sm">{error}</span>
            <button onClick={() => setError(null)} className="ml-auto"><X className="w-4 h-4" /></button>
          </div>
        )}
        {successMsg && (
          <div className="mb-4 p-4 bg-green-500/10 border border-green-500/20 rounded-xl flex items-center gap-3 text-green-300">
            <CheckCircle className="w-5 h-5 shrink-0" />
            <span className="text-sm">{successMsg}</span>
          </div>
        )}

        {activeTab === 'affiliates' ? (
          <>
            {/* ── Hero overview (stats + range picker) ─────────── */}
            {stats && (
              <div className="mb-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-white">Affiliate overview</h2>
                    <p className="text-xs text-neutral-500">Lifetime totals + commission activity over the last {stats.periodDays}d</p>
                  </div>
                  <div className="flex bg-neutral-900/50 border border-white/10 rounded-xl p-1">
                    {([7, 30, 90] as const).map((d) => (
                      <button
                        key={d}
                        onClick={() => setStatsDays(d)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                          statsDays === d
                            ? 'bg-purple-600/30 text-white border border-purple-500/30'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 1: roster & funnel */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <StatsCard
                    icon={<Users className="w-5 h-5 text-purple-400" />}
                    label="Affiliates"
                    value={stats.totalAffiliates}
                    sub={`${stats.approvedAffiliates} approved · ${stats.pendingAffiliates} pending`}
                    highlight={stats.pendingAffiliates > 0}
                  />
                  <StatsCard
                    icon={<TrendingUp className="w-5 h-5 text-blue-400" />}
                    label="Total referrals"
                    value={stats.totalReferrals}
                    sub={`${stats.convertedReferrals} converted (${stats.conversionRate}%)`}
                  />
                  <StatsCard
                    icon={<UserCheck className="w-5 h-5 text-cyan-400" />}
                    label={`New in ${stats.periodDays}d`}
                    value={stats.newReferralsInPeriod}
                    sub={`${stats.pendingReferralsCount} pending · ${stats.activeReferralsCount} active`}
                  />
                  <StatsCard
                    icon={<DollarSign className="w-5 h-5 text-amber-400" />}
                    label={`Commissions in ${stats.periodDays}d`}
                    value={`$${stats.commissionsInPeriod.toFixed(2)}`}
                    sub={`from $${stats.revenueInPeriod.toFixed(2)} revenue · ${stats.commissionsInPeriodCount} events`}
                  />
                </div>

                {/* Row 2: liability buckets — the key "$ before payout" numbers */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <MoneyCard
                    label="Paid out (lifetime)"
                    value={stats.totalCommissionsPaid}
                    tone="emerald"
                    sub={`${stats.paidPayoutsLifetimeCount} payouts · $${stats.paidPayoutsInPeriod.toFixed(2)} in ${stats.periodDays}d`}
                  />
                  <MoneyCard
                    label="Available to request"
                    value={stats.availableMaturedCommissions}
                    tone="violet"
                    sub="matured, payable now"
                  />
                  <MoneyCard
                    label="Pending maturation"
                    value={stats.pendingUnmaturedCommissions}
                    tone="amber"
                    sub="inside chargeback window"
                  />
                  <MoneyCard
                    label="Requested (in-flight)"
                    value={stats.pendingPayoutsAmount + stats.approvedPayoutsAmount}
                    tone="cyan"
                    sub={`${stats.pendingPayoutsCount} pending · ${stats.approvedPayoutsCount} approved`}
                    highlight={stats.pendingPayoutsCount > 0}
                  />
                  <MoneyCard
                    label="Outstanding liability"
                    value={stats.outstandingLiability}
                    tone="rose"
                    sub="not yet disbursed — what we owe"
                  />
                </div>

                {/* Commissions trend — compact SVG chart */}
                {stats.dailyCommissions.length > 0 && (
                  <CommissionsTrendChart data={stats.dailyCommissions} />
                )}
              </div>
            )}

            {/* Add Affiliate Panel */}
            <div className="mb-6">
              <button
                onClick={() => setShowAddPanel(!showAddPanel)}
                className="px-4 py-2.5 bg-purple-600 hover:bg-purple-500 rounded-xl text-sm font-medium text-white transition-colors flex items-center gap-2 mb-3"
              >
                <Users className="w-4 h-4" />
                Add User as Affiliate
              </button>

              {showAddPanel && (
                <div className="bg-neutral-900/50 border border-purple-500/20 rounded-xl p-4 mb-4">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                    <input
                      type="text"
                      placeholder="Search users by email or name..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500/50"
                      autoFocus
                    />
                    {searchingUsers && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-purple-400 animate-spin" />
                    )}
                  </div>

                  {userResults.length > 0 && (
                    <div className="mt-3 space-y-2 max-h-60 overflow-y-auto">
                      {userResults.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between p-3 bg-black/30 rounded-xl"
                        >
                          <div>
                            <p className="text-sm font-medium text-white">{u.displayName || 'No name'}</p>
                            <p className="text-xs text-neutral-500">{u.email}</p>
                          </div>
                          <button
                            onClick={() => handleAddAffiliate(u.id)}
                            disabled={addingAffiliate === u.id}
                            className="px-3 py-1.5 bg-green-600 hover:bg-green-500 disabled:opacity-50 rounded-lg text-xs font-medium text-white transition-colors flex items-center gap-1.5"
                          >
                            {addingAffiliate === u.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle className="w-3 h-3" />
                            )}
                            Add & Approve
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {userSearch.length >= 2 && !searchingUsers && userResults.length === 0 && (
                    <p className="text-xs text-neutral-500 mt-3 text-center">
                      No users found without an existing affiliate code
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Filters */}
            <div className="flex items-center gap-4 mb-6">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                <input
                  type="text"
                  placeholder="Search by code, email, or name..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-900/50 border border-white/10 rounded-xl text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500/50"
                />
              </div>

              <div className="flex bg-neutral-900/50 border border-white/10 rounded-xl p-1">
                {(['all', 'pending', 'approved'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => { setStatusFilter(s); setPage(1); }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all capitalize ${
                      statusFilter === s
                        ? 'bg-purple-600/30 text-white border border-purple-500/30'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Affiliates Table */}
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
              </div>
            ) : affiliates.length === 0 ? (
              <div className="text-center py-20 text-neutral-500">
                <Users className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p>No affiliates found</p>
              </div>
            ) : (
              <div className="bg-neutral-900/50 border border-white/5 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full min-w-[960px]">
                  <thead>
                    <tr className="border-b border-white/5 bg-black/20">
                      <th className="px-5 py-3 text-left text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Affiliate</th>
                      <th className="px-3 py-3 text-left text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Code</th>
                      <th className="px-3 py-3 text-center text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Status</th>
                      <th className="px-3 py-3 text-right text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Referrals</th>
                      <th className="px-3 py-3 text-right text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Lifetime</th>
                      <th className="px-3 py-3 text-right text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Available</th>
                      <th className="px-3 py-3 text-right text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Pending</th>
                      <th className="px-3 py-3 text-right text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">In-flight</th>
                      <th className="px-3 py-3 text-right text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Paid</th>
                      <th className="px-3 py-3 text-center text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {affiliates.map((a) => {
                      const isExpanded = expandedAffiliateId === a.id;
                      return (
                      <React.Fragment key={a.id}>
                      <tr
                        className="hover:bg-white/[0.02] transition-colors cursor-pointer"
                        onClick={() => setExpandedAffiliateId(isExpanded ? null : a.id)}
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <ChevronRight className={`w-3.5 h-3.5 text-neutral-500 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                            {a.user.avatarUrl ? (
                              <img src={a.user.avatarUrl} alt="" className="w-8 h-8 rounded-full" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-purple-600/20 flex items-center justify-center text-xs text-purple-300">
                                {(a.user.displayName || a.user.email)[0].toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white truncate">{a.user.displayName || 'No name'}</p>
                              <p className="text-[11px] text-neutral-500 truncate">{a.user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <code className="text-[11px] bg-white/5 px-2 py-1 rounded font-mono text-neutral-300">
                            {a.vanitySlug || a.code}
                          </code>
                        </td>
                        <td className="px-3 py-3 text-center">
                          {a.isApproved ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-500/10 text-green-400 rounded-md text-[10px] font-medium">
                              <Shield className="w-3 h-3" /> Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-500/10 text-amber-400 rounded-md text-[10px] font-medium">
                              <Clock className="w-3 h-3" /> Pending
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="text-sm text-white tabular-nums">{a.totalReferrals}</div>
                          <div className="text-[10px] text-neutral-500">
                            {a.convertedReferrals} conv · {a.conversionRate}%
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="text-sm font-medium text-white tabular-nums">${a.lifetimeEarned.toFixed(2)}</div>
                          <div className="text-[10px] text-neutral-500">on ${a.lifetimeRevenue.toFixed(0)} rev</div>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="text-sm font-medium text-violet-300 tabular-nums">${a.availableAfterInflight.toFixed(2)}</div>
                          {a.inflightPayoutsUsd > 0 && a.availableMatured !== a.availableAfterInflight && (
                            <div className="text-[10px] text-neutral-500" title="matured before subtracting in-flight requests">
                              ${a.availableMatured.toFixed(2)} gross
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right text-sm text-amber-300 tabular-nums">
                          ${a.pendingUnmatured.toFixed(2)}
                        </td>
                        <td className="px-3 py-3 text-right">
                          {a.inflightPayoutsUsd > 0 ? (
                            <>
                              <div className="text-sm font-medium text-cyan-300 tabular-nums">${a.inflightPayoutsUsd.toFixed(2)}</div>
                              <div className="text-[10px] text-neutral-500">{a.inflightPayoutsCount} request{a.inflightPayoutsCount === 1 ? '' : 's'}</div>
                            </>
                          ) : (
                            <span className="text-xs text-neutral-600">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right text-sm text-emerald-400 tabular-nums">
                          ${a.paidOut.toFixed(2)}
                        </td>
                        <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1.5">
                            {!a.isApproved ? (
                              <button
                                onClick={() => handleQuickApprove(a, true)}
                                className="p-1.5 bg-green-500/10 hover:bg-green-500/20 text-green-400 rounded-lg transition-colors"
                                title="Approve"
                              >
                                <UserCheck className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                onClick={() => handleQuickApprove(a, false)}
                                className="p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors"
                                title="Revoke"
                              >
                                <UserX className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              onClick={() => openEditModal(a)}
                              className="p-1.5 bg-white/5 hover:bg-white/10 text-neutral-300 rounded-lg transition-colors"
                              title="Edit"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-black/40">
                          <td colSpan={10} className="px-5 py-4">
                            <AffiliateDetailPanel a={a} defaultCommissionRate={config?.baseCommissionRate ?? 0.2} />
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    )})}
                  </tbody>
                </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between px-6 py-4 border-t border-white/5">
                    <p className="text-xs text-neutral-500">Page {page} of {totalPages}</p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page <= 1}
                        className="px-3 py-1.5 bg-white/5 hover:bg-white/10 disabled:opacity-30 rounded-lg text-sm transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        disabled={page >= totalPages}
                        className="px-3 py-1.5 bg-white/5 hover:bg-white/10 disabled:opacity-30 rounded-lg text-sm transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : activeTab === 'payouts' ? (
          /* Payouts Tab */
          <div className="space-y-6">
            {/* Payout Filters */}
            <div className="flex items-center gap-4">
              <div className="flex bg-neutral-900/50 border border-white/10 rounded-xl p-1">
                {(['all', 'pending', 'approved', 'paid', 'rejected'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setPayoutFilter(s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all capitalize ${
                      payoutFilter === s
                        ? 'bg-purple-600/30 text-white border border-purple-500/30'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {payoutsLoading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
              </div>
            ) : payouts.length === 0 ? (
              <div className="text-center py-20 text-neutral-500">
                <Banknote className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p>No payouts found</p>
              </div>
            ) : (
              <div className="bg-neutral-900/50 border border-white/5 rounded-2xl overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/5">
                      <th className="px-6 py-4 text-left text-xs font-medium text-neutral-400 uppercase">Affiliate</th>
                      <th className="px-4 py-4 text-right text-xs font-medium text-neutral-400 uppercase">Amount</th>
                      <th className="px-4 py-4 text-center text-xs font-medium text-neutral-400 uppercase">Method</th>
                      <th className="px-4 py-4 text-left text-xs font-medium text-neutral-400 uppercase">Details</th>
                      <th className="px-4 py-4 text-center text-xs font-medium text-neutral-400 uppercase">Status</th>
                      <th className="px-4 py-4 text-left text-xs font-medium text-neutral-400 uppercase">Date</th>
                      <th className="px-4 py-4 text-center text-xs font-medium text-neutral-400 uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {payouts.map((p: any) => (
                      <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="px-6 py-4">
                          <p className="text-sm font-medium text-white">{p.user?.displayName || 'No name'}</p>
                          <p className="text-xs text-neutral-500">{p.user?.email}</p>
                        </td>
                        <td className="px-4 py-4 text-right text-sm font-medium text-green-400">
                          ${p.amountUsd.toFixed(2)}
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className="inline-flex items-center gap-1 px-2 py-1 bg-white/5 rounded-lg text-xs text-neutral-300 capitalize">
                            {p.method === 'crypto' ? `${p.cryptoNetwork}` : p.method}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-xs text-neutral-400 max-w-[200px] truncate">
                          {p.paypalEmail || p.wiseEmail || p.cryptoAddress || '—'}
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium ${
                            p.status === 'paid' ? 'bg-green-500/10 text-green-400' :
                            p.status === 'approved' ? 'bg-blue-500/10 text-blue-400' :
                            p.status === 'rejected' ? 'bg-red-500/10 text-red-400' :
                            'bg-amber-500/10 text-amber-400'
                          }`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-xs text-neutral-400">
                          {new Date(p.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-4">
                          {p.status === 'pending' && (
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => handlePayoutAction(p.id, 'approve')}
                                disabled={processingPayout === p.id}
                                className="p-1.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 rounded-lg transition-colors"
                                title="Approve"
                              >
                                {processingPayout === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                              </button>
                              <button
                                onClick={() => handlePayoutAction(p.id, 'reject')}
                                disabled={processingPayout === p.id}
                                className="p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors"
                                title="Reject"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                          {p.status === 'approved' && (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="TX ID"
                                value={processingPayout === p.id ? payoutTxId : ''}
                                onChange={(e) => { setProcessingPayout(p.id); setPayoutTxId(e.target.value); }}
                                className="w-24 px-2 py-1 bg-black/40 border border-white/10 rounded-lg text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-green-500/50"
                              />
                              <button
                                onClick={() => handlePayoutAction(p.id, 'paid')}
                                disabled={processingPayout === p.id && !payoutTxId}
                                className="p-1.5 bg-green-500/10 hover:bg-green-500/20 text-green-400 rounded-lg transition-colors"
                                title="Mark as Paid"
                              >
                                <CreditCard className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                          {(p.status === 'paid' || p.status === 'rejected') && (
                            <span className="text-xs text-neutral-500">
                              {p.transactionId || p.notes || '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* Config Tab */
          <ConfigPanel
            config={configForm}
            setConfig={setConfigForm}
            saving={saving}
            onSave={handleSaveConfig}
          />
        )}
      </div>

      {/* Edit Affiliate Modal */}
      {editingAffiliate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-neutral-900 border border-white/10 rounded-2xl p-6 w-full max-w-lg mx-4">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-white">
                Edit Affiliate: {editingAffiliate.user.displayName || editingAffiliate.user.email}
              </h2>
              <button onClick={() => setEditingAffiliate(null)} className="p-1 hover:bg-white/10 rounded-lg">
                <X className="w-5 h-5 text-neutral-400" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Approval Toggle */}
              <div className="flex items-center justify-between p-4 bg-black/30 rounded-xl">
                <div>
                  <p className="text-sm font-medium text-white">Approved</p>
                  <p className="text-xs text-neutral-400">Only approved affiliates earn commissions</p>
                </div>
                <button
                  onClick={() => setEditForm((f) => ({ ...f, isApproved: !f.isApproved }))}
                  className={`w-12 h-6 rounded-full transition-colors relative ${
                    editForm.isApproved ? 'bg-green-600' : 'bg-neutral-700'
                  }`}
                >
                  <div
                    className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
                      editForm.isApproved ? 'translate-x-6' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Custom Commission Rate */}
              <div>
                <label className="block text-sm font-medium text-neutral-300 mb-1">
                  Custom Commission Rate (%)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  placeholder={`Default: ${config ? (config.baseCommissionRate * 100).toFixed(0) : 20}%`}
                  value={editForm.customCommissionRate}
                  onChange={(e) => setEditForm((f) => ({ ...f, customCommissionRate: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500/50"
                />
                <p className="text-xs text-neutral-500 mt-1">Leave blank to use the global default rate</p>
              </div>

              {/* Custom Recurring Rate */}
              <div>
                <label className="block text-sm font-medium text-neutral-300 mb-1">
                  Custom Recurring Rate (%)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  placeholder={`Default: ${config ? (config.recurringCommissionRate * 100).toFixed(0) : 10}%`}
                  value={editForm.customRecurringRate}
                  onChange={(e) => setEditForm((f) => ({ ...f, customRecurringRate: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500/50"
                />
              </div>

              {/* Admin Notes */}
              <div>
                <label className="block text-sm font-medium text-neutral-300 mb-1">Admin Notes</label>
                <textarea
                  rows={3}
                  value={editForm.adminNotes}
                  onChange={(e) => setEditForm((f) => ({ ...f, adminNotes: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500/50 resize-none"
                  placeholder="Internal notes about this affiliate..."
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setEditingAffiliate(null)}
                className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveAffiliate}
                disabled={saving}
                className="px-6 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 rounded-xl text-sm font-medium text-white transition-colors flex items-center gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-Components ──────────────────────────────────────────────

function StatsCard({
  icon,
  label,
  value,
  sub,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  highlight?: boolean;
}) {
  return (
    <div className={`bg-neutral-900/50 border rounded-xl p-5 ${highlight ? 'border-amber-500/30' : 'border-white/5'}`}>
      <div className="flex items-center gap-2 mb-2">{icon}<span className="text-xs text-neutral-400">{label}</span></div>
      <p className="text-2xl font-bold text-white">{value}</p>
      {sub && <p className="text-xs text-neutral-500 mt-1">{sub}</p>}
    </div>
  );
}

function ConfigPanel({
  config,
  setConfig,
  saving,
  onSave,
}: {
  config: Config | null;
  setConfig: React.Dispatch<React.SetStateAction<Config | null>>;
  saving: boolean;
  onSave: () => void;
}) {
  if (!config) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
      </div>
    );
  }

  const updateField = (field: keyof Config, value: string | boolean) => {
    setConfig((prev) => {
      if (!prev) return prev;
      if (typeof value === 'boolean') return { ...prev, [field]: value };
      const num = parseFloat(value);
      return { ...prev, [field]: isNaN(num) ? 0 : num };
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-neutral-900/50 border border-white/5 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-white">Global Commission Settings</h2>
          <button
            onClick={onSave}
            disabled={saving}
            className="px-5 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 rounded-xl text-sm font-medium text-white transition-colors flex items-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Changes
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* System Enabled */}
          <div className="flex items-center justify-between p-4 bg-black/30 rounded-xl col-span-full">
            <div>
              <p className="text-sm font-medium text-white">Referral System Enabled</p>
              <p className="text-xs text-neutral-400">When disabled, no new referrals will be tracked</p>
            </div>
            <button
              onClick={() => updateField('enabled', !config.enabled)}
              className={`w-12 h-6 rounded-full transition-colors relative ${
                config.enabled ? 'bg-green-600' : 'bg-neutral-700'
              }`}
            >
              <div
                className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
                  config.enabled ? 'translate-x-6' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <ConfigField
            label="Base Commission Rate (%)"
            value={String(config.baseCommissionRate * 100)}
            onChange={(v) => updateField('baseCommissionRate', String(parseFloat(v) / 100))}
            help="Percentage of profit paid to the affiliate (applied to profit, not revenue)"
          />
          <ConfigField
            label="Recurring Commission Rate (%)"
            value={String(config.recurringCommissionRate * 100)}
            onChange={(v) => updateField('recurringCommissionRate', String(parseFloat(v) / 100))}
            help="Percentage of renewal profit paid to the affiliate"
          />
          <ConfigField
            label="Profit Margin (%)"
            value={String(config.profitMarginPercent)}
            onChange={(v) => updateField('profitMarginPercent', v)}
            help="% of revenue that is profit (200% ROI = 66.67%). Commission is calculated on this slice."
          />
          <ConfigField
            label="Recurring Duration (months)"
            value={String(config.recurringDurationMonths)}
            onChange={(v) => updateField('recurringDurationMonths', v)}
            help="How long recurring commissions are paid after conversion"
          />
          <ConfigField
            label="Min Payout ($)"
            value={String(config.minPayoutUsd)}
            onChange={(v) => updateField('minPayoutUsd', v)}
            help="Minimum balance before affiliate can request payout"
          />
          <ConfigField
            label="Cookie Duration (days)"
            value={String(config.cookieDurationDays)}
            onChange={(v) => updateField('cookieDurationDays', v)}
            help="How long the referral tracking cookie lasts"
          />
          <ConfigField
            label="Referrer Credits on Signup"
            value={String(config.referrerCreditsOnSignup)}
            onChange={(v) => updateField('referrerCreditsOnSignup', v)}
            help="Credits awarded to affiliates when someone signs up"
          />
          <ConfigField
            label="Referred Credits on Signup"
            value={String(config.referredCreditsOnSignup)}
            onChange={(v) => updateField('referredCreditsOnSignup', v)}
            help="Credits given to the new user who signed up via referral"
          />
          <ConfigField
            label="Referrer Credits on Convert"
            value={String(config.referrerCreditsOnConvert)}
            onChange={(v) => updateField('referrerCreditsOnConvert', v)}
            help="Bonus credits to affiliate when referred user makes first purchase"
          />
          <ConfigField
            label="Referrer Cash on Convert ($)"
            value={String(config.referrerCashOnConvert)}
            onChange={(v) => updateField('referrerCashOnConvert', v)}
            help="Cash bonus to affiliate on conversion"
          />

          {/* Last Touch Attribution */}
          <div className="flex items-center justify-between p-4 bg-black/30 rounded-xl col-span-full">
            <div>
              <p className="text-sm font-medium text-white">Last Touch Attribution</p>
              <p className="text-xs text-neutral-400">If enabled, the most recent referral link clicked gets credit</p>
            </div>
            <button
              onClick={() => updateField('lastTouchAttribution', !config.lastTouchAttribution)}
              className={`w-12 h-6 rounded-full transition-colors relative ${
                config.lastTouchAttribution ? 'bg-green-600' : 'bg-neutral-700'
              }`}
            >
              <div
                className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
                  config.lastTouchAttribution ? 'translate-x-6' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ConfigField({
  label,
  value,
  onChange,
  help,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  help?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-neutral-300 mb-1">{label}</label>
      <input
        type="number"
        step="any"
        min="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-4 py-2.5 bg-black/40 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-purple-500/50"
      />
      {help && <p className="text-xs text-neutral-500 mt-1">{help}</p>}
    </div>
  );
}

// ─── Liability-bucket card ────────────────────────────────────────

const MONEY_TONES: Record<string, { bg: string; border: string; text: string; accent: string }> = {
  emerald: { bg: 'bg-emerald-500/[0.06]', border: 'border-emerald-500/20', text: 'text-emerald-300', accent: 'text-emerald-400' },
  violet:  { bg: 'bg-violet-500/[0.06]',  border: 'border-violet-500/20',  text: 'text-violet-300',  accent: 'text-violet-400' },
  amber:   { bg: 'bg-amber-500/[0.06]',   border: 'border-amber-500/20',   text: 'text-amber-300',   accent: 'text-amber-400' },
  cyan:    { bg: 'bg-cyan-500/[0.06]',    border: 'border-cyan-500/20',    text: 'text-cyan-300',    accent: 'text-cyan-400' },
  rose:    { bg: 'bg-rose-500/[0.06]',    border: 'border-rose-500/20',    text: 'text-rose-300',    accent: 'text-rose-400' },
};

function MoneyCard({
  label, value, tone, sub, highlight,
}: {
  label: string;
  value: number;
  tone: keyof typeof MONEY_TONES;
  sub?: string;
  highlight?: boolean;
}) {
  const t = MONEY_TONES[tone] ?? MONEY_TONES.violet;
  return (
    <div className={`p-3 rounded-xl border ${t.bg} ${t.border} ${highlight ? 'ring-1 ring-offset-0 ring-amber-400/30' : ''}`}>
      <p className="text-[10px] text-neutral-500 font-medium uppercase tracking-wider">{label}</p>
      <p className={`text-xl font-bold mt-1 tabular-nums ${t.accent}`}>${value.toFixed(2)}</p>
      {sub && <p className="text-[10px] text-neutral-500 mt-0.5">{sub}</p>}
    </div>
  );
}

// ─── Trend chart — pure SVG, no extra deps ────────────────────────

function CommissionsTrendChart({
  data,
}: {
  data: Array<{ date: string; commissionUsd: number; revenueUsd: number; count: number }>;
}) {
  if (!data.length) return null;
  const maxCommission = Math.max(1, ...data.map((d) => d.commissionUsd));
  const maxRevenue = Math.max(1, ...data.map((d) => d.revenueUsd));
  const totalCommission = data.reduce((s, d) => s + d.commissionUsd, 0);
  const totalRevenue = data.reduce((s, d) => s + d.revenueUsd, 0);

  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-[10px] text-neutral-500 uppercase tracking-wider">Commissions & referred revenue</p>
          <p className="text-sm font-bold text-white mt-0.5">
            ${totalCommission.toFixed(2)} earned <span className="text-neutral-500 font-normal">on</span>{' '}
            <span className="text-amber-300">${totalRevenue.toFixed(2)}</span> revenue
          </p>
        </div>
        <div className="flex items-center gap-3 text-[10px]">
          <span className="flex items-center gap-1 text-neutral-400"><span className="w-2 h-2 rounded-sm bg-violet-500" />Commission</span>
          <span className="flex items-center gap-1 text-neutral-400"><span className="w-2 h-2 rounded-sm bg-amber-400/60" />Revenue</span>
        </div>
      </div>
      <div className="flex items-end gap-[3px] h-28">
        {data.map((d) => {
          const commissionH = (d.commissionUsd / maxCommission) * 100;
          const revenueH = (d.revenueUsd / maxRevenue) * 100;
          return (
            <div
              key={d.date}
              className="flex-1 flex items-end gap-0.5 group relative"
              title={`${d.date} · $${d.commissionUsd.toFixed(2)} commission · $${d.revenueUsd.toFixed(2)} revenue · ${d.count} events`}
            >
              <div className="flex-1 bg-amber-400/40 rounded-t-sm" style={{ height: `${revenueH}%` }} />
              <div className="flex-1 bg-violet-500/80 rounded-t-sm" style={{ height: `${commissionH}%` }} />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between mt-2 text-[10px] text-neutral-600">
        <span>{data[0]?.date}</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </div>
  );
}

// ─── Expandable per-affiliate detail panel ────────────────────────

function AffiliateDetailPanel({ a, defaultCommissionRate }: { a: Affiliate; defaultCommissionRate: number }) {
  const effectiveRate = a.customCommissionRate ?? defaultCommissionRate;
  const lastCommission = a.lastCommissionAt ? new Date(a.lastCommissionAt) : null;
  const joined = new Date(a.createdAt);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
      {/* Left: commission ledger */}
      <div className="md:col-span-7">
        <h4 className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-2">Commission ledger</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <LedgerTile icon={<PiggyBank className="w-3.5 h-3.5" />} label="Lifetime earned" value={a.lifetimeEarned} tone="white" />
          <LedgerTile icon={<DollarSign className="w-3.5 h-3.5" />} label="Lifetime revenue" value={a.lifetimeRevenue} tone="neutral" sub="what referrals paid" />
          <LedgerTile icon={<CheckCircle className="w-3.5 h-3.5" />} label="Paid out" value={a.paidOut} tone="emerald" />
          <LedgerTile icon={<Wallet className="w-3.5 h-3.5" />} label="Available" value={a.availableAfterInflight} tone="violet" sub={a.inflightPayoutsUsd > 0 ? `$${a.availableMatured.toFixed(2)} gross` : 'ready to request'} />
          <LedgerTile icon={<Hourglass className="w-3.5 h-3.5" />} label="Pending mature" value={a.pendingUnmatured} tone="amber" sub="7d chargeback" />
          <LedgerTile icon={<Activity className="w-3.5 h-3.5" />} label="In-flight request" value={a.inflightPayoutsUsd} tone="cyan" sub={a.inflightPayoutsCount > 0 ? `${a.inflightPayoutsCount} payout(s)` : 'none'} />
          {a.processing > 0 && (
            <LedgerTile icon={<Activity className="w-3.5 h-3.5" />} label="Processing" value={a.processing} tone="cyan" sub="admin approved" />
          )}
          {a.reversed > 0 && (
            <LedgerTile icon={<XCircle className="w-3.5 h-3.5" />} label="Reversed" value={a.reversed} tone="rose" sub="refunds / clawback" />
          )}
        </div>
      </div>

      {/* Right: meta */}
      <div className="md:col-span-5 space-y-2 text-xs">
        <h4 className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-2">Meta</h4>
        <MetaRow label="Joined" value={joined.toLocaleDateString()} />
        <MetaRow
          label="Commission rate"
          value={
            a.customCommissionRate != null
              ? `${(a.customCommissionRate * 100).toFixed(1)}% custom`
              : `${(defaultCommissionRate * 100).toFixed(0)}% default`
          }
        />
        {a.customRecurringRate != null && (
          <MetaRow label="Recurring rate" value={`${(a.customRecurringRate * 100).toFixed(1)}%`} />
        )}
        <MetaRow label="Clicks" value={a.clicks.toLocaleString()} />
        <MetaRow
          label="Referrals"
          value={`${a.totalReferrals} total · ${a.activeReferrals} active · ${a.convertedReferrals} converted`}
        />
        <MetaRow label="Conversion rate" value={`${a.conversionRate}%`} />
        <MetaRow label="Commission events" value={String(a.commissionsCount)} />
        <MetaRow
          label="Last commission"
          value={lastCommission ? lastCommission.toLocaleDateString() : '—'}
        />
        {a.adminNotes && (
          <div className="pt-2 border-t border-white/5">
            <p className="text-[10px] text-neutral-500 uppercase tracking-wider mb-1">Admin notes</p>
            <p className="text-xs text-neutral-300 whitespace-pre-wrap">{a.adminNotes}</p>
          </div>
        )}
      </div>
    </div>
  );
}

const LEDGER_TONES: Record<string, string> = {
  white: 'text-white',
  neutral: 'text-neutral-300',
  emerald: 'text-emerald-400',
  violet: 'text-violet-300',
  amber: 'text-amber-300',
  cyan: 'text-cyan-300',
  rose: 'text-rose-300',
};

function LedgerTile({
  icon, label, value, tone, sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  tone: keyof typeof LEDGER_TONES;
  sub?: string;
}) {
  return (
    <div className="p-3 rounded-xl bg-black/30 border border-white/5">
      <div className="flex items-center gap-1.5 text-neutral-500 text-[10px] font-medium uppercase tracking-wider">
        {icon}
        {label}
      </div>
      <p className={`text-sm font-bold mt-1 tabular-nums ${LEDGER_TONES[tone]}`}>${value.toFixed(2)}</p>
      {sub && <p className="text-[10px] text-neutral-600 mt-0.5">{sub}</p>}
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-neutral-500 shrink-0">{label}</span>
      <span className="text-neutral-300 text-right">{value}</span>
    </div>
  );
}
