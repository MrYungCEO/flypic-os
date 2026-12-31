'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import {
  Bug, Clock, CheckCircle2, Loader2, AlertTriangle, ShieldAlert,
  Sparkles, Plus, Search, MessageSquare, X, Filter, ChevronRight,
} from 'lucide-react';

type Bug = {
  id: string;
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'acknowledged' | 'in-progress' | 'fixed' | 'wontfix' | 'hidden';
  area: string | null;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  reporter: { id: string; displayName: string; avatarUrl: string | null };
};

const SEVERITY_STYLE: Record<string, string> = {
  low: 'text-neutral-400 bg-white/[0.04] border-white/[0.06]',
  medium: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
  high: 'text-orange-300 bg-orange-500/10 border-orange-500/20',
  critical: 'text-rose-300 bg-rose-500/10 border-rose-500/20',
};

const STATUS_STYLE: Record<string, { label: string; classes: string; icon: React.ReactNode }> = {
  open: { label: 'Open', classes: 'text-amber-300 bg-amber-500/10 border-amber-500/20', icon: <AlertTriangle size={11} /> },
  acknowledged: { label: 'Acknowledged', classes: 'text-violet-300 bg-violet-500/10 border-violet-500/20', icon: <Clock size={11} /> },
  'in-progress': { label: 'In progress', classes: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/20', icon: <Loader2 size={11} /> },
  fixed: { label: 'Fixed', classes: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20', icon: <CheckCircle2 size={11} /> },
  wontfix: { label: 'Won\'t fix', classes: 'text-neutral-400 bg-white/[0.04] border-white/[0.06]', icon: <X size={11} /> },
  hidden: { label: 'Hidden', classes: 'text-rose-400 bg-rose-500/10 border-rose-500/20', icon: <ShieldAlert size={11} /> },
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export function BugsIndexClient() {
  const { isSignedIn } = useUser();
  const [bugs, setBugs] = useState<Bug[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<string>('all');
  const [severity, setSeverity] = useState<string>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'recent' | 'commented' | 'oldest'>('recent');
  const [page, setPage] = useState(1);
  const [showSubmit, setShowSubmit] = useState(false);

  const queryKey = useMemo(() => `${status}|${severity}|${q}|${sort}|${page}`, [status, severity, q, sort, page]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (status !== 'all') params.set('status', status);
        if (severity !== 'all') params.set('severity', severity);
        if (q) params.set('q', q);
        params.set('sort', sort);
        params.set('page', String(page));
        const res = await fetch(`/api/bugs?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            setBugs(data.bugs);
            setTotal(data.total);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [queryKey, status, severity, q, sort, page]);

  const pageCount = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="min-h-screen bg-[#08080C] text-neutral-200">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[20%] w-[500px] h-[500px] bg-violet-600/[0.04] rounded-full blur-[200px]" />
        <div className="absolute bottom-[10%] right-[5%] w-[400px] h-[400px] bg-rose-500/[0.03] rounded-full blur-[180px]" />
      </div>

      <nav className="relative border-b border-white/[0.06] bg-black/40 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500/20 to-violet-500/20 border border-rose-500/20 flex items-center justify-center">
              <Bug size={16} className="text-rose-300" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white leading-tight">Reported issues</h1>
              <p className="text-[11px] text-neutral-500 leading-tight">Public changelog of user-reported bugs</p>
            </div>
          </div>
          <Link href="/app" className="text-xs font-semibold text-violet-300 hover:text-violet-200 transition-colors">
            FlyPic studio →
          </Link>
        </div>
      </nav>

      <main className="relative max-w-5xl mx-auto px-5 py-8 space-y-6">
        {/* Filter bar */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-1 min-w-[240px] px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06]">
            <Search size={14} className="text-neutral-500 shrink-0" />
            <input
              type="text"
              placeholder="Search title or description…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
              className="flex-1 bg-transparent text-sm text-white placeholder:text-neutral-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.04]">
            {(['all', 'open', 'in-progress', 'fixed'] as const).map((s) => (
              <button
                key={s}
                onClick={() => { setStatus(s); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  status === s
                    ? 'bg-violet-500/15 text-violet-300 border border-violet-500/20'
                    : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
                }`}
              >
                {s === 'all' ? 'All' : STATUS_STYLE[s].label}
              </button>
            ))}
          </div>
          <select
            value={severity}
            onChange={(e) => { setSeverity(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs text-neutral-300 focus:outline-none focus:border-violet-500/30"
          >
            <option value="all">Any severity</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            value={sort}
            onChange={(e) => { setSort(e.target.value as any); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs text-neutral-300 focus:outline-none focus:border-violet-500/30"
          >
            <option value="recent">Recent</option>
            <option value="commented">Most discussed</option>
            <option value="oldest">Oldest</option>
          </select>
          <button
            onClick={() => setShowSubmit(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold hover:opacity-90 transition-opacity"
          >
            <Plus size={14} /> Report a bug
          </button>
        </div>

        {/* List */}
        {loading && bugs.length === 0 ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
          </div>
        ) : bugs.length === 0 ? (
          <div className="text-center py-20">
            <Bug size={32} className="text-neutral-700 mx-auto mb-4" />
            <p className="text-sm text-neutral-500">No reports match your filters.</p>
            <p className="text-xs text-neutral-600 mt-2">
              Be the first to report something? Click <span className="text-violet-400 font-semibold">Report a bug</span> above.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {bugs.map((b) => {
              const st = STATUS_STYLE[b.status] || STATUS_STYLE.open;
              return (
                <Link
                  key={b.id}
                  href={`/errors/${b.id}`}
                  className="group block p-4 rounded-xl border border-white/[0.06] bg-white/[0.02] hover:border-violet-500/20 hover:bg-white/[0.03] transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${st.classes}`}>
                          {st.icon}
                          {st.label}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${SEVERITY_STYLE[b.severity]}`}>
                          {b.severity}
                        </span>
                        {b.area && (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium text-neutral-400 bg-white/[0.04] border border-white/[0.06]">
                            {b.area}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-white group-hover:text-violet-200 transition-colors line-clamp-2 mb-1">
                        {b.title}
                      </h3>
                      <div className="flex items-center gap-3 text-[11px] text-neutral-500">
                        <span>by {b.reporter.displayName}</span>
                        <span>·</span>
                        <span>{timeAgo(b.createdAt)}</span>
                        {b.commentCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <MessageSquare size={11} /> {b.commentCount}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-neutral-600 group-hover:text-violet-400 mt-0.5 shrink-0 transition-colors" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {pageCount > 1 && (
          <div className="flex items-center justify-center gap-2 pt-4">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs text-neutral-300 disabled:opacity-30 hover:bg-white/[0.06] transition-colors"
            >
              Previous
            </button>
            <span className="text-xs text-neutral-500">
              Page {page} of {pageCount}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              disabled={page === pageCount}
              className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs text-neutral-300 disabled:opacity-30 hover:bg-white/[0.06] transition-colors"
            >
              Next
            </button>
          </div>
        )}
      </main>

      {showSubmit && (
        <ReportBugModal
          isSignedIn={!!isSignedIn}
          onClose={() => setShowSubmit(false)}
          onSubmitted={(id) => { setShowSubmit(false); window.location.href = `/errors/${id}`; }}
        />
      )}
    </div>
  );
}

function ReportBugModal({
  isSignedIn, onClose, onSubmitted,
}: {
  isSignedIn: boolean;
  onClose: () => void;
  onSubmitted: (id: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [area, setArea] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = title.trim().length >= 5 && description.trim().length >= 15 && !submitting;

  const submit = async () => {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/bugs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description, severity, area: area || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to submit');
        return;
      }
      onSubmitted(data.id);
    } catch (e: any) {
      setError(e?.message || 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-md" />
      <div
        className="relative w-full max-w-xl rounded-2xl border border-white/[0.08] bg-[rgba(12,12,18,0.97)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/30 to-transparent" />
        <div className="p-5 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500/20 to-violet-500/20 border border-rose-500/20 flex items-center justify-center">
              <Bug size={14} className="text-rose-300" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Report a bug</h2>
              <p className="text-[11px] text-neutral-500">Visible publicly to all visitors</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-white/5 rounded-lg text-neutral-500 hover:text-white transition-colors">
            <X size={16} />
          </button>
        </div>

        {!isSignedIn ? (
          <div className="p-8 text-center">
            <ShieldAlert size={28} className="text-amber-400 mx-auto mb-3" />
            <p className="text-sm text-white font-semibold mb-1">Sign in to report a bug</p>
            <p className="text-xs text-neutral-500 mb-5">Reports are tied to your account so we can follow up.</p>
            <Link
              href={`/sign-in?redirect_url=${encodeURIComponent('/errors')}`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold hover:opacity-90 transition-opacity"
            >
              Sign in
            </Link>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-neutral-500 mb-1.5 font-bold">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 180))}
                placeholder="One-line summary of the bug"
                className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30"
              />
              <p className="text-[10px] text-neutral-600 mt-1">{title.length}/180</p>
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-neutral-500 mb-1.5 font-bold">What happened</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 8000))}
                placeholder={'Steps to reproduce, what you expected, what actually happened.\n\nInclude URLs, model names, error messages where relevant.'}
                rows={8}
                className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30 font-mono leading-relaxed resize-y min-h-[180px]"
              />
              <p className="text-[10px] text-neutral-600 mt-1">{description.length}/8000</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-neutral-500 mb-1.5 font-bold">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white focus:outline-none focus:border-violet-500/30"
                >
                  <option value="low">Low — cosmetic</option>
                  <option value="medium">Medium — noticeable</option>
                  <option value="high">High — blocks a feature</option>
                  <option value="critical">Critical — data loss / outage</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-neutral-500 mb-1.5 font-bold">Area (optional)</label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value.slice(0, 40))}
                  placeholder="video-gen, billing…"
                  className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="p-3 rounded-xl bg-amber-500/[0.06] border border-amber-500/15 text-[11px] text-amber-300/80 flex items-start gap-2">
              <Sparkles size={12} className="mt-0.5 shrink-0" />
              <span>Everyone can read bug reports. Don't paste passwords, API keys, or private content.</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
              <button
                onClick={onClose}
                className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={!canSubmit}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-40"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Bug size={14} />}
                Submit report
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
