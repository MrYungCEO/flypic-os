'use client';

import { useState, useEffect, useCallback } from 'react';

export interface ReferralStats {
  hasCode: boolean;
  code: string | null;
  vanitySlug: string | null;
  isApproved?: boolean;
  clicks: number;
  totalReferrals: number;
  pendingReferrals: number;
  activeReferrals: number;
  convertedReferrals: number;
  totalEarnings: number;
  pendingCommission: number;
  availableBalance: number;
  paidOut: number;
  recentEvents: ReferralEvent[];
  recentReferrals: RecentReferral[];
  tier: TierInfo | null;
  allTiers?: ReferralTier[];
}

export interface ReferralEvent {
  id: string;
  eventType: string;
  referredUserEmail?: string;
  referredUserName?: string;
  planName?: string;
  amountUsd?: number;
  commissionUsd?: number;
  creditsEarned?: number;
  message?: string;
  createdAt: string;
}

export interface RecentReferral {
  id: string;
  status: string;
  userEmail: string;
  userName?: string;
  planId?: string;
  convertedAt?: string;
  commissionEarned: number;
  lastPurchase?: {
    planName: string;
    amountUsd: number;
    commissionUsd: number;
    date: string;
  };
}

export interface TierInfo {
  currentTier: ReferralTier | null;
  nextTier: ReferralTier | null;
  referralCount: number;
  referralsToNextTier: number;
}

export interface ReferralTier {
  id: string;
  name: string;
  minReferrals: number;
  commissionRate: number;
  bonusCredits: number;
  perks: string[];
}

export interface ReferralConfig {
  enabled: boolean;
  referrerCreditsOnSignup: number;
  referredCreditsOnSignup: number;
  referrerCreditsOnConvert: number;
  baseCommissionRate: number;
  recurringCommissionRate: number;
  minPayoutUsd: number;
  cookieDurationDays: number;
}

export interface PayoutInfo {
  pendingBalance: number;
  availableBalance: number;
  totalEarned: number;
  totalPaid: number;
  minPayoutThreshold: number;
  canRequestPayout: boolean;
  payoutHistory: PayoutRecord[];
}

export interface PayoutRecord {
  id: string;
  amount: number;
  method: string;
  status: string;
  createdAt: string;
  processedAt?: string;
  transactionId?: string;
}

export function useReferral() {
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [config, setConfig] = useState<ReferralConfig | null>(null);
  const [payoutInfo, setPayoutInfo] = useState<PayoutInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch stats
  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/referral/stats');
      if (!res.ok) throw new Error('Failed to fetch stats');
      const data = await res.json();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch stats');
    }
  }, []);

  // Fetch config
  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/referral/config');
      if (!res.ok) throw new Error('Failed to fetch config');
      const data = await res.json();
      setConfig(data);
    } catch (err) {
      console.error('Failed to fetch referral config:', err);
    }
  }, []);

  // Fetch payout info
  const fetchPayoutInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/referral/payout');
      if (!res.ok) throw new Error('Failed to fetch payout info');
      const data = await res.json();
      setPayoutInfo(data);
    } catch (err) {
      console.error('Failed to fetch payout info:', err);
    }
  }, []);

  // Get or create referral code
  const getCode = useCallback(async () => {
    try {
      const res = await fetch('/api/referral/code');
      if (!res.ok) throw new Error('Failed to get code');
      const data = await res.json();
      if (stats) {
        setStats({ ...stats, code: data.code, vanitySlug: data.vanitySlug, hasCode: true });
      }
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get code');
      return null;
    }
  }, [stats]);

  // Request payout
  const requestPayout = useCallback(async (
    method: 'paypal' | 'wise' | 'crypto' | 'credits',
    details: {
      paypalEmail?: string;
      wiseEmail?: string;
      cryptoAddress?: string;
      cryptoNetwork?: string;
    }
  ) => {
    try {
      const res = await fetch('/api/referral/payout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method, ...details }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payout request failed');
      await fetchPayoutInfo();
      await fetchStats();
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Payout failed' };
    }
  }, [fetchPayoutInfo, fetchStats]);

  // Copy referral link
  const copyLink = useCallback(async () => {
    if (!stats?.code) return false;
    const link = `${window.location.origin}/r/${stats.vanitySlug || stats.code}`;
    try {
      await navigator.clipboard.writeText(link);
      return true;
    } catch {
      return false;
    }
  }, [stats]);

  // Share to social
  const shareToSocial = useCallback((platform: 'twitter' | 'whatsapp' | 'telegram') => {
    if (!stats?.code) return;
    const link = `${window.location.origin}/r/${stats.vanitySlug || stats.code}`;
    const text = `Create amazing AI-generated images with FlyPic! Get 50 free credits when you sign up:`;
    
    const urls: Record<string, string> = {
      twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`,
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text + ' ' + link)}`,
      telegram: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`,
    };
    
    window.open(urls[platform], '_blank', 'width=600,height=400');
  }, [stats]);

  // Initial fetch + auto-refresh every 30s while mounted
  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      await Promise.all([fetchStats(), fetchConfig(), fetchPayoutInfo()]);
      setIsLoading(false);
    };
    init();

    // Poll for updates (catches new signups, commissions in near real-time)
    const interval = setInterval(() => {
      fetchStats();
    }, 30_000);

    return () => clearInterval(interval);
  }, [fetchStats, fetchConfig, fetchPayoutInfo]);

  return {
    stats,
    config,
    payoutInfo,
    isLoading,
    error,
    getCode,
    requestPayout,
    copyLink,
    shareToSocial,
    refreshStats: fetchStats,
    refreshPayoutInfo: fetchPayoutInfo,
  };
}

export default useReferral;
