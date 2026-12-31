'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
    ChevronLeft, Loader2, Check, X, Users, UserCheck, UserX,
    Search, Shield, Clock, Zap, AlertTriangle, ToggleLeft, ToggleRight, Gift,
} from 'lucide-react';

interface WaitlistUser {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
    createdAt: string;
    waitlistedAt: string | null;
    isApproved: boolean;
}

export default function WaitlistAdmin() {
    const router = useRouter();
    const [enabled, setEnabled] = useState(false);
    const [users, setUsers] = useState<WaitlistUser[]>([]);
    const [totalWaiting, setTotalWaiting] = useState(0);
    const [totalApproved, setTotalApproved] = useState(0);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [approving, setApproving] = useState<string | null>(null);
    const [bulkCount, setBulkCount] = useState(10);
    const [bulkApproving, setBulkApproving] = useState(false);
    const [toggling, setToggling] = useState(false);
    const [affiliateLoading, setAffiliateLoading] = useState<string | null>(null);
    const [affiliateMsg, setAffiliateMsg] = useState<{ id: string; msg: string; ok: boolean } | null>(null);

    const handleMakeAffiliate = async (userId: string) => {
        setAffiliateLoading(userId);
        try {
            const res = await fetch('/api/admin/referral/create-affiliate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, autoApprove: true }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed');
            setAffiliateMsg({ id: userId, msg: data.message, ok: true });
            setTimeout(() => setAffiliateMsg(null), 4000);
        } catch (err: any) {
            setAffiliateMsg({ id: userId, msg: err.message, ok: false });
            setTimeout(() => setAffiliateMsg(null), 4000);
        } finally {
            setAffiliateLoading(null);
        }
    };

    useEffect(() => { loadData(); }, [search]);

    const loadData = async () => {
        setLoading(true);
        try {
            const [statusRes, usersRes] = await Promise.all([
                fetch('/api/admin/waitlist?action=status'),
                fetch(`/api/admin/waitlist${search ? `?search=${encodeURIComponent(search)}` : ''}`),
            ]);
            const statusData = await statusRes.json();
            const usersData = await usersRes.json();
            setEnabled(statusData.enabled);
            setUsers(usersData.waitlisted || []);
            setTotalWaiting(usersData.totalWaiting || 0);
            setTotalApproved(usersData.totalApproved || 0);
        } catch (e) {
            console.error('Failed to load waitlist data:', e);
        } finally {
            setLoading(false);
        }
    };

    const toggleWaitlist = async () => {
        setToggling(true);
        try {
            const res = await fetch('/api/admin/waitlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'toggle' }),
            });
            const data = await res.json();
            if (data.success) setEnabled(data.enabled);
        } finally { setToggling(false); }
    };

    const approveUser = async (userId: string) => {
        setApproving(userId);
        try {
            await fetch('/api/admin/waitlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'approve', userId }),
            });
            setUsers(prev => prev.filter(u => u.id !== userId));
            setTotalWaiting(prev => prev - 1);
            setTotalApproved(prev => prev + 1);
        } finally { setApproving(null); }
    };

    const rejectUser = async (userId: string) => {
        if (!confirm('Remove this user from the waitlist? This will delete their account.')) return;
        try {
            await fetch('/api/admin/waitlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'reject', userId }),
            });
            setUsers(prev => prev.filter(u => u.id !== userId));
            setTotalWaiting(prev => prev - 1);
        } catch (e) { console.error('Reject failed:', e); }
    };

    const bulkApprove = async () => {
        setBulkApproving(true);
        try {
            const res = await fetch('/api/admin/waitlist', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'approve-bulk', count: bulkCount }),
            });
            const data = await res.json();
            if (data.success) loadData();
        } finally { setBulkApproving(false); }
    };

    return (
        <div className="min-h-screen bg-black text-white">
            <div className="fixed inset-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[10%] left-[15%] w-[500px] h-[500px] bg-violet-600/[0.03] rounded-full blur-[180px]" />
                <div className="absolute bottom-[20%] right-[10%] w-[400px] h-[400px] bg-cyan-500/[0.025] rounded-full blur-[150px]" />
            </div>

            <div className="relative max-w-4xl mx-auto px-6 py-8 space-y-8">
                {/* Header */}
                <div className="flex items-center gap-4">
                    <button onClick={() => router.push('/admin')} className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all">
                        <ChevronLeft className="w-5 h-5 text-neutral-400" />
                    </button>
                    <div className="flex-1">
                        <h1 className="text-2xl font-bold text-white tracking-tight">Waitlist Management</h1>
                        <p className="text-neutral-500 text-sm mt-0.5">Control access to your platform</p>
                    </div>
                </div>

                {/* Toggle + Stats */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Waitlist Toggle */}
                    <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] p-5" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.04), rgba(255,255,255,0.01))' }}>
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                        <div className="flex items-center justify-between mb-3">
                            <div>
                                <p className="text-sm font-semibold text-white">Waitlist Mode</p>
                                <p className="text-[10px] text-neutral-500 mt-0.5">New signups require approval</p>
                            </div>
                            <button onClick={toggleWaitlist} disabled={toggling} className="relative">
                                {toggling ? (
                                    <Loader2 className="w-8 h-5 animate-spin text-violet-400" />
                                ) : enabled ? (
                                    <div className="w-12 h-7 rounded-full bg-gradient-to-r from-violet-500 to-purple-600 flex items-center px-1 shadow-[0_0_12px_-2px_rgba(139,92,246,0.4)]">
                                        <div className="w-5 h-5 rounded-full bg-white ml-auto shadow-md" />
                                    </div>
                                ) : (
                                    <div className="w-12 h-7 rounded-full bg-white/10 flex items-center px-1 border border-white/[0.06]">
                                        <div className="w-5 h-5 rounded-full bg-neutral-500" />
                                    </div>
                                )}
                            </button>
                        </div>
                        <div className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest text-center ${enabled ? 'bg-violet-500/15 text-violet-400 border border-violet-500/20' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'}`}>
                            {enabled ? 'Waitlist Active — New users must be approved' : 'Open Access — All users auto-approved'}
                        </div>
                    </div>

                    {/* Stats */}
                    <div className="relative rounded-2xl overflow-hidden border border-amber-500/20 p-5" style={{ background: 'linear-gradient(to bottom, rgba(245,158,11,0.06), rgba(245,158,11,0.01))' }}>
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/20 to-transparent" />
                        <div className="flex items-center gap-3">
                            <div className="relative p-2 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-[0_0_15px_-3px_rgba(245,158,11,0.4)]">
                                <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                <Clock className="w-5 h-5 text-white relative z-10" />
                            </div>
                            <div>
                                <p className="text-3xl font-bold text-white tabular-nums">{totalWaiting}</p>
                                <p className="text-[10px] text-neutral-500 uppercase tracking-widest">Waiting</p>
                            </div>
                        </div>
                    </div>

                    <div className="relative rounded-2xl overflow-hidden border border-emerald-500/20 p-5" style={{ background: 'linear-gradient(to bottom, rgba(52,211,153,0.06), rgba(52,211,153,0.01))' }}>
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/20 to-transparent" />
                        <div className="flex items-center gap-3">
                            <div className="relative p-2 rounded-xl bg-gradient-to-br from-emerald-400 to-green-500 shadow-[0_0_15px_-3px_rgba(52,211,153,0.4)]">
                                <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                <UserCheck className="w-5 h-5 text-white relative z-10" />
                            </div>
                            <div>
                                <p className="text-3xl font-bold text-white tabular-nums">{totalApproved}</p>
                                <p className="text-[10px] text-neutral-500 uppercase tracking-widest">Approved</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Bulk Approve */}
                {totalWaiting > 0 && (
                    <div className="relative rounded-2xl overflow-hidden border border-white/[0.06] p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03), rgba(255,255,255,0.008))' }}>
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                        <div className="flex-1">
                            <p className="text-sm font-semibold text-white">Bulk Approve</p>
                            <p className="text-[11px] text-neutral-500">Let the next batch of users in (oldest first)</p>
                        </div>
                        <div className="flex items-center gap-3">
                            <input type="number" min={1} max={500} value={bulkCount} onChange={e => setBulkCount(parseInt(e.target.value) || 10)} className="w-20 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-3 py-2 text-sm text-white text-center focus:outline-none focus:border-violet-500/30 transition-all" />
                            <span className="text-xs text-neutral-500">users</span>
                            <button onClick={bulkApprove} disabled={bulkApproving} className="group/btn relative px-5 py-2.5 rounded-xl overflow-hidden text-white text-sm font-bold transition-all hover:scale-[1.02] disabled:opacity-50">
                                <div className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-green-600 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                <span className="relative z-10 flex items-center gap-2">
                                    {bulkApproving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                                    Approve {bulkCount}
                                </span>
                            </button>
                        </div>
                    </div>
                )}

                {/* Search + User List */}
                <div className="space-y-4">
                    <div className="flex items-center gap-3">
                        <h2 className="text-lg font-semibold text-white">Waitlisted Users</h2>
                        <div className="flex-1 h-px bg-gradient-to-r from-white/[0.06] to-transparent" />
                        <div className="relative w-56">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-600" />
                            <input type="text" placeholder="Search by email or name..." value={search} onChange={e => setSearch(e.target.value)} className="w-full bg-gradient-to-b from-white/[0.04] to-white/[0.01] border border-white/[0.06] rounded-xl py-2 pl-10 pr-4 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-violet-500/30 transition-all" />
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-violet-400 animate-spin" /></div>
                    ) : users.length === 0 ? (
                        <div className="text-center py-12">
                            <div className="relative w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.06] flex items-center justify-center">
                                <Users className="w-7 h-7 text-neutral-600" />
                            </div>
                            <p className="text-neutral-500 text-sm">{search ? 'No matching users found.' : 'No one on the waitlist.'}</p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {users.map(u => (
                                <div key={u.id} className="relative rounded-xl overflow-hidden border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 group" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03), rgba(255,255,255,0.008))' }}>
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/8 to-transparent" />
                                    <div className="flex items-center gap-4 p-4">
                                        {/* Avatar */}
                                        {u.avatarUrl ? (
                                            <img src={u.avatarUrl} alt="" className="w-10 h-10 rounded-full border border-white/[0.1]" />
                                        ) : (
                                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white font-bold text-sm">
                                                {(u.displayName || u.email)[0].toUpperCase()}
                                            </div>
                                        )}
                                        {/* Info */}
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-white truncate">{u.displayName || 'No name'}</p>
                                            <p className="text-[11px] text-neutral-500 truncate">{u.email}</p>
                                        </div>
                                        {/* Wait time */}
                                        <div className="text-right flex-shrink-0">
                                            <p className="text-[10px] text-neutral-600">Joined</p>
                                            <p className="text-xs text-neutral-400">{new Date(u.waitlistedAt || u.createdAt).toLocaleDateString()}</p>
                                        </div>
                                        {/* Actions */}
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            <button
                                                onClick={() => approveUser(u.id)}
                                                disabled={approving === u.id}
                                                className="group/btn relative px-4 py-2 rounded-xl overflow-hidden text-white text-xs font-bold transition-all hover:scale-[1.02] disabled:opacity-50"
                                            >
                                                <div className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-green-600 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                                <span className="relative z-10 flex items-center gap-1.5">
                                                    {approving === u.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                                    Approve
                                                </span>
                                            </button>
                                            <button
                                                onClick={() => handleMakeAffiliate(u.id)}
                                                disabled={affiliateLoading === u.id}
                                                className="group/btn relative px-3 py-2 rounded-xl overflow-hidden text-white text-xs font-bold transition-all hover:scale-[1.02] disabled:opacity-50"
                                                title="Add as approved affiliate"
                                            >
                                                <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-600 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                                <span className="relative z-10 flex items-center gap-1.5">
                                                    {affiliateLoading === u.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Gift className="w-3 h-3" />}
                                                    Affiliate
                                                </span>
                                            </button>
                                            <button
                                                onClick={() => rejectUser(u.id)}
                                                className="p-2 rounded-xl text-red-400/60 hover:text-red-400 bg-red-500/5 border border-red-500/10 hover:border-red-500/20 transition-all"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                        {affiliateMsg?.id === u.id && (
                                            <p className={`text-[10px] mt-1 ${affiliateMsg.ok ? 'text-green-400' : 'text-red-400'}`}>
                                                {affiliateMsg.msg}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
