'use client';

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Copy, Gift, Users, DollarSign, TrendingUp,
  CheckCircle, Clock, Award, ChevronRight,
  Loader2, Twitter, MessageCircle, Send,
  Link2, ExternalLink, Sparkles, ArrowUpRight,
} from 'lucide-react';
import { useReferral, ReferralEvent } from '@/hooks/useReferral';
import { PayoutModal } from './PayoutModal';
import type { Theme } from '@/lib/themes';
import { DEFAULT_THEME } from '@/lib/themes';

// ── Theme helper (matches DashboardView pattern) ─────────────

function tc(theme: Theme) {
  const u = theme.uiColors;
  const light = !!theme.isLight;
  return {
    btnGrad: u.buttonGradient,
    btnHover: u.buttonHover,
    txtGrad: u.textGradient,
    accent: u.accent,
    icon: u.icon,
    border: u.border,
    ring: u.ring,
    textPrimary: u.textPrimary,
    textSecondary: u.textSecondary,
    bgSecondary: u.bgSecondary,
    glowColor: theme.colors ? `rgba(${Math.round(theme.colors[0] * 255)}, ${Math.round(theme.colors[1] * 255)}, ${Math.round(theme.colors[2] * 255)}, ` : 'rgba(139, 92, 246, ',
    // Adaptive
    light,
    shine: light ? 'from-transparent via-black/[0.04] to-transparent' : 'from-transparent via-white/10 to-transparent',
    cardBg: light
      ? 'bg-white/70 backdrop-blur-2xl border-black/[0.06]'
      : 'bg-white/[0.03] backdrop-blur-2xl border-white/[0.06]',
    cardBgHover: light
      ? 'hover:bg-white/90 hover:border-black/[0.1]'
      : 'hover:bg-white/[0.06] hover:border-white/[0.1]',
    innerBg: light ? 'bg-black/[0.03]' : 'bg-white/[0.03]',
    innerBorder: light ? 'border-black/[0.04]' : 'border-white/[0.04]',
    text: light ? 'text-slate-900' : 'text-white',
    textSub: light ? 'text-slate-500' : 'text-neutral-400',
    textMuted: light ? 'text-slate-400' : 'text-neutral-500',
    inputBg: light ? 'bg-slate-50 border-slate-200' : 'bg-black/40 border-white/[0.06]',
    divider: light ? 'border-black/[0.06]' : 'border-white/[0.06]',
    progressBg: light ? 'bg-slate-200' : 'bg-white/[0.06]',
  };
}

// ── Stagger animation ────────────────────────────────────────

const stagger = {
  container: { show: { transition: { staggerChildren: 0.06 } } },
  item: {
    hidden: { opacity: 0, y: 16, filter: 'blur(6px)' },
    show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] } },
  },
};

// ── Main Component ───────────────────────────────────────────

interface ReferralDashboardProps {
  theme?: Theme;
}

export function ReferralDashboard({ theme = DEFAULT_THEME }: ReferralDashboardProps) {
  const {
    stats, config, payoutInfo, isLoading,
    copyLink, shareToSocial, refreshStats,
  } = useReferral();

  const [copied, setCopied] = useState(false);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const c = useMemo(() => tc(theme), [theme]);

  const handleCopy = async () => {
    const success = await copyLink();
    if (success) { setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="relative">
          <div className="absolute inset-0 rounded-full blur-xl opacity-30" style={{ background: `${c.glowColor}0.4)` }} />
          <Loader2 className={`w-10 h-10 ${c.textPrimary} animate-spin relative`} />
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className={`flex flex-col items-center justify-center h-full ${c.textSub}`}>
        <Gift className="w-14 h-14 mb-4 opacity-30" />
        <p className="text-sm">Unable to load referral data</p>
      </div>
    );
  }

  const referralLink = stats.code
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/r/${stats.vanitySlug || stats.code}`
    : null;

  return (
    <div className="h-full overflow-y-auto">
      <motion.div
        className="max-w-5xl mx-auto px-6 py-8 space-y-6"
        variants={stagger.container}
        initial="hidden"
        animate="show"
      >
        {/* ═══ Pending Banner ═══ */}
        {stats.hasCode && stats.isApproved === false && (
          <motion.div variants={stagger.item} className="relative overflow-hidden rounded-2xl border border-amber-500/20 p-4">
            <div className="absolute inset-0 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent" />
            <div className="relative flex items-center gap-3">
              <div className="p-2 rounded-xl bg-amber-500/10">
                <Clock className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-amber-300">Pending Approval</p>
                <p className={`text-xs ${c.textMuted}`}>
                  Your affiliate account is under review. Commissions will begin tracking once approved.
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* ═══ Header ═══ */}
        <motion.div variants={stagger.item} className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="absolute inset-0 rounded-2xl blur-lg opacity-40" style={{ background: `${c.glowColor}0.3)` }} />
              <div className={`relative p-3.5 rounded-2xl ${c.innerBg} border ${c.innerBorder} backdrop-blur-xl`}>
                <Gift className={`w-6 h-6 ${c.icon}`} />
              </div>
            </div>
            <div>
              <h1 className={`text-2xl font-bold ${c.text}`}>
                Referral Program
              </h1>
              <p className={`text-sm ${c.textSub}`}>
                Earn cash commission by inviting friends
              </p>
            </div>
          </div>
          <div className={`hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full ${c.innerBg} border ${c.innerBorder}`}>
            <Sparkles className={`w-3.5 h-3.5 ${c.icon}`} />
            <span className={`text-xs font-medium ${c.textSub}`}>{Math.round((stats.tier?.currentTier?.commissionRate || 0.2) * 100)}% rate</span>
          </div>
        </motion.div>

        {/* ═══ Referral Link — Hero Glass Card ═══ */}
        <motion.div variants={stagger.item} className="relative group">
          {/* Ambient glow behind card */}
          <div className="absolute -inset-1 rounded-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-700 blur-xl" style={{ background: `linear-gradient(135deg, ${c.glowColor}0.15), transparent)` }} />

          <div className={`relative rounded-2xl border ${c.cardBg} overflow-hidden transition-all duration-300 ${c.cardBgHover}`}>
            {/* Top reflective edge */}
            <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${c.shine}`} />

            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <Link2 className={`w-4 h-4 ${c.icon}`} />
                <h2 className={`text-xs font-semibold uppercase tracking-[0.15em] ${c.textSub}`}>Your Referral Link</h2>
              </div>

              <div className="flex items-center gap-3 mb-5">
                <div className={`flex-1 ${c.inputBg} border rounded-xl px-4 py-3 font-mono text-sm ${c.text} truncate`}>
                  {referralLink || 'Generating...'}
                </div>
                <button
                  onClick={handleCopy}
                  className={`relative px-5 py-3 rounded-xl text-sm font-semibold text-white transition-all duration-300 overflow-hidden group/btn`}
                >
                  <div className={`absolute inset-0 bg-gradient-to-r ${c.btnGrad} ${c.btnHover} transition-all duration-300`} />
                  <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                  <span className="relative flex items-center gap-2">
                    {copied ? <><CheckCircle className="w-4 h-4" /> Copied!</> : <><Copy className="w-4 h-4" /> Copy Link</>}
                  </span>
                </button>
              </div>

              {/* Share + Rewards row */}
              <div className={`flex items-center justify-between pt-4 border-t ${c.divider}`}>
                <div className="flex items-center gap-2">
                  <span className={`text-xs ${c.textMuted}`}>Share:</span>
                  {[
                    { fn: 'twitter' as const, Icon: Twitter },
                    { fn: 'whatsapp' as const, Icon: MessageCircle },
                    { fn: 'telegram' as const, Icon: Send },
                  ].map(({ fn, Icon }) => (
                    <button
                      key={fn}
                      onClick={() => shareToSocial(fn)}
                      className={`p-2 rounded-lg ${c.innerBg} border ${c.innerBorder} ${c.cardBgHover} transition-all duration-200`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${c.textSub}`} />
                    </button>
                  ))}
                </div>
                <div className={`flex items-center gap-4 text-xs ${c.textSub}`}>
                  <span className="flex items-center gap-1.5">
                    <DollarSign className={`w-3.5 h-3.5 ${c.icon}`} />
                    You earn <strong className={c.text}>{Math.round((stats.tier?.currentTier?.commissionRate || 0.2) * 100)}%</strong> cash commission
                  </span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* ═══ Stats Grid ═══ */}
        <motion.div variants={stagger.item} className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <GlassStatCard c={c} icon={<Users className="w-5 h-5" />} label="Total Referrals" value={stats.totalReferrals} />
          <GlassStatCard c={c} icon={<TrendingUp className="w-5 h-5" />} label="Link Clicks" value={stats.clicks} />
          <GlassStatCard c={c} icon={<DollarSign className="w-5 h-5" />} label="Total Earned" value={`$${stats.totalEarnings.toFixed(2)}`} highlight />
          <GlassStatCard c={c} icon={<Award className="w-5 h-5" />} label="Converted" value={stats.convertedReferrals} />
        </motion.div>

        {/* ═══ Earnings + Tier — Two-Column ═══ */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Earnings (3 cols) */}
          <motion.div variants={stagger.item} className={`lg:col-span-3 rounded-2xl border ${c.cardBg} overflow-hidden`}>
            <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${c.shine}`} />
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2">
                  <DollarSign className={`w-4 h-4 ${c.icon}`} />
                  <h2 className={`text-xs font-semibold uppercase tracking-[0.15em] ${c.textSub}`}>Earnings</h2>
                </div>
                <button
                  onClick={() => setShowPayoutModal(true)}
                  disabled={!payoutInfo?.canRequestPayout}
                  className={`relative px-4 py-2 rounded-xl text-xs font-semibold text-white transition-all duration-300 overflow-hidden disabled:opacity-30 disabled:cursor-not-allowed`}
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 transition-all" />
                  <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                  <span className="relative flex items-center gap-1.5">
                    <ArrowUpRight className="w-3.5 h-3.5" /> Withdraw
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <EarningsCell c={c} label="Pending" value={stats.pendingCommission} color="text-amber-400" sub="7-day hold" icon={<Clock className="w-3.5 h-3.5" />} />
                <EarningsCell c={c} label="Available" value={stats.availableBalance} color="text-emerald-400" sub="Withdraw now" icon={<CheckCircle className="w-3.5 h-3.5" />} />
                <EarningsCell c={c} label="Paid Out" value={stats.paidOut} color={c.text} sub="Total sent" icon={<DollarSign className="w-3.5 h-3.5" />} />
              </div>
            </div>
          </motion.div>

          {/* Tier Progress (2 cols) */}
          <motion.div variants={stagger.item} className={`lg:col-span-2 rounded-2xl border ${c.cardBg} overflow-hidden`}>
            <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${c.shine}`} />
            <div className="p-6 flex flex-col h-full">
              <div className="flex items-center gap-2 mb-5">
                <Award className={`w-4 h-4 ${c.icon}`} />
                <h2 className={`text-xs font-semibold uppercase tracking-[0.15em] ${c.textSub}`}>Your Tier</h2>
              </div>

              <div className="flex items-center gap-3 mb-4">
                <div className="relative">
                  <div className="absolute inset-0 rounded-xl blur-lg opacity-30" style={{ background: `${c.glowColor}0.4)` }} />
                  <div className={`relative p-2.5 rounded-xl bg-gradient-to-br ${c.btnGrad}`}>
                    <Award className="w-5 h-5 text-white" />
                  </div>
                </div>
                <div>
                  <p className={`text-lg font-bold ${c.text}`}>{stats.tier?.currentTier?.name || 'Starter'}</p>
                  <p className={`text-xs ${c.textSub}`}>{Math.round((stats.tier?.currentTier?.commissionRate || 0.2) * 100)}% commission</p>
                </div>
              </div>

              {stats.tier?.nextTier ? (
                <div className="mt-auto">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className={c.textSub}>Next: {stats.tier.nextTier.name}</span>
                    <span className={c.text}>{stats.tier.referralCount}/{stats.tier.nextTier.minReferrals}</span>
                  </div>
                  <div className={`h-2 ${c.progressBg} rounded-full overflow-hidden`}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min((stats.tier.referralCount / stats.tier.nextTier.minReferrals) * 100, 100)}%` }}
                      transition={{ duration: 1, ease: 'easeOut' }}
                      className={`h-full rounded-full bg-gradient-to-r ${c.btnGrad}`}
                      style={{ boxShadow: `0 0 12px ${c.glowColor}0.4)` }}
                    />
                  </div>
                  <p className={`text-[10px] ${c.textMuted} mt-1.5`}>
                    {stats.tier.referralsToNextTier} more for {Math.round(stats.tier.nextTier.commissionRate * 100)}%
                  </p>
                </div>
              ) : (
                <div className={`mt-auto text-xs ${c.textSub} flex items-center gap-1.5`}>
                  <Sparkles className="w-3.5 h-3.5" /> Max tier reached
                </div>
              )}
            </div>
          </motion.div>
        </div>

        {/* ═══ Activity Feed ═══ */}
        <motion.div variants={stagger.item} className={`rounded-2xl border ${c.cardBg} overflow-hidden`}>
          <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${c.shine}`} />
          <div className="p-6">
            <div className="flex items-center gap-2 mb-5">
              <Activity className={`w-4 h-4 ${c.icon}`} />
              <h2 className={`text-xs font-semibold uppercase tracking-[0.15em] ${c.textSub}`}>Recent Activity</h2>
            </div>

            {stats.recentEvents.length === 0 ? (
              <div className={`text-center py-12 ${c.textMuted}`}>
                <div className={`mx-auto w-16 h-16 rounded-2xl ${c.innerBg} border ${c.innerBorder} flex items-center justify-center mb-4`}>
                  <Users className="w-7 h-7 opacity-40" />
                </div>
                <p className="text-sm font-medium mb-1">No activity yet</p>
                <p className="text-xs">Share your link to start earning</p>
              </div>
            ) : (
              <div className="space-y-2">
                {stats.recentEvents.map((event, i) => (
                  <GlassActivityItem key={event.id} event={event} c={c} index={i} />
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>

      {/* Payout Modal */}
      <AnimatePresence>
        {showPayoutModal && payoutInfo && (
          <PayoutModal
            isOpen={showPayoutModal}
            onClose={() => setShowPayoutModal(false)}
            availableBalance={stats.availableBalance}
            minPayout={payoutInfo.minPayoutThreshold}
            onSuccess={() => { setShowPayoutModal(false); refreshStats(); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────

// Activity icon import needed at top level
import { Activity } from 'lucide-react';

function GlassStatCard({ c, icon, label, value, highlight }: {
  c: ReturnType<typeof tc>;
  icon: React.ReactNode;
  label: string;
  value: string | number;
  highlight?: boolean;
}) {
  return (
    <div className={`relative group rounded-xl border ${c.cardBg} p-4 transition-all duration-300 ${c.cardBgHover}`}>
      {/* Shine edge */}
      <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${c.shine} opacity-0 group-hover:opacity-100 transition-opacity`} />
      {highlight && (
        <div className="absolute -inset-px rounded-xl opacity-20 blur-sm" style={{ background: `${c.glowColor}0.3)` }} />
      )}
      <div className="relative">
        <div className="flex items-center gap-2 mb-2">
          <span className={c.icon}>{icon}</span>
          <span className={`text-[10px] font-semibold uppercase tracking-[0.1em] ${c.textMuted}`}>{label}</span>
        </div>
        <p className={`text-2xl font-bold tracking-tight ${c.text}`}>{value}</p>
      </div>
    </div>
  );
}

function EarningsCell({ c, label, value, color, sub, icon }: {
  c: ReturnType<typeof tc>;
  label: string;
  value: number;
  color: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <div className={`${c.innerBg} border ${c.innerBorder} rounded-xl p-4`}>
      <div className={`flex items-center gap-1.5 ${c.textSub} text-xs mb-2`}>
        {icon} {label}
      </div>
      <p className={`text-xl font-bold tracking-tight ${color}`}>
        ${value.toFixed(2)}
      </p>
      <p className={`text-[10px] ${c.textMuted} mt-1`}>{sub}</p>
    </div>
  );
}

function GlassActivityItem({ event, c, index }: { event: ReferralEvent; c: ReturnType<typeof tc>; index: number }) {
  const iconMap: Record<string, React.ReactNode> = {
    signup: <Users className="w-4 h-4 text-blue-400" />,
    activated: <CheckCircle className="w-4 h-4 text-emerald-400" />,
    converted: <DollarSign className="w-4 h-4 text-amber-400" />,
    commission: <TrendingUp className={`w-4 h-4 ${c.icon}`} />,
  };

  const formatTime = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const h = Math.floor(diff / 3600000);
    const d = Math.floor(h / 24);
    if (d > 0) return `${d}d ago`;
    if (h > 0) return `${h}h ago`;
    return 'Just now';
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.04, duration: 0.3 }}
      className={`flex items-center gap-3 p-3 rounded-xl ${c.innerBg} border ${c.innerBorder} transition-all duration-200 ${c.cardBgHover}`}
    >
      <div className={`p-2 rounded-lg ${c.light ? 'bg-white' : 'bg-white/[0.04]'} border ${c.innerBorder}`}>
        {iconMap[event.eventType] || <ChevronRight className={`w-4 h-4 ${c.textMuted}`} />}
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-sm ${c.text} truncate`}>{event.message}</p>
        <div className="flex items-center gap-2 mt-0.5">
          {event.commissionUsd ? <span className="text-[11px] font-medium text-emerald-400">+${event.commissionUsd.toFixed(2)}</span> : null}
        </div>
      </div>
      <span className={`text-[10px] ${c.textMuted} whitespace-nowrap`}>{formatTime(event.createdAt)}</span>
    </motion.div>
  );
}

export default ReferralDashboard;
