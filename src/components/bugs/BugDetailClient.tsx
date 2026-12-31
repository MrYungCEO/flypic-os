'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import {
  Bug, Clock, CheckCircle2, Loader2, AlertTriangle, ShieldAlert,
  X, MessageSquare, Send, ShieldCheck, Sparkles,
} from 'lucide-react';

type Author = { id: string; displayName: string; avatarUrl: string | null; isStaff?: boolean };
type Comment = { id: string; body: string; authorRole: string; createdAt: string; author: Author };
type BugDetail = {
  id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: string;
  area: string | null;
  adminNotes: string | null;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  reporter: Author;
  comments: Comment[];
  viewerIsAdmin: boolean;
  viewerId: string | null;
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

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function BugDetailClient({ bugId }: { bugId: string }) {
  const { isSignedIn } = useUser();
  const [bug, setBug] = useState<BugDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/bugs/${bugId}`);
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setBug(data.bug);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [bugId]);

  const postComment = async () => {
    if (!commentBody.trim()) return;
    setPosting(true);
    setPostError(null);
    try {
      const res = await fetch(`/api/bugs/${bugId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPostError(data.error || 'Failed to post');
        return;
      }
      setBug((b) => (b ? { ...b, comments: [...b.comments, data.comment], commentCount: b.commentCount + 1 } : b));
      setCommentBody('');
    } catch (e: any) {
      setPostError(e?.message || 'Failed to post');
    } finally {
      setPosting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
      </div>
    );
  }

  if (notFound || !bug) {
    return (
      <div className="text-center py-20">
        <Bug size={32} className="text-neutral-700 mx-auto mb-4" />
        <p className="text-sm text-white font-semibold">Bug not found</p>
        <p className="text-xs text-neutral-500 mt-1">It may have been removed or never existed.</p>
      </div>
    );
  }

  const st = STATUS_STYLE[bug.status] || STATUS_STYLE.open;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${st.classes}`}>
            {st.icon}
            {st.label}
          </span>
          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${SEVERITY_STYLE[bug.severity]}`}>
            {bug.severity}
          </span>
          {bug.area && (
            <span className="px-2 py-0.5 rounded-md text-[10px] font-medium text-neutral-400 bg-white/[0.04] border border-white/[0.06]">
              {bug.area}
            </span>
          )}
          <span className="text-[11px] text-neutral-600">#{bug.id.slice(0, 8)}</span>
        </div>
        <h1 className="text-2xl font-bold text-white leading-tight mb-2">{bug.title}</h1>
        <p className="text-[12px] text-neutral-500">
          Reported by <span className="text-neutral-300 font-medium">{bug.reporter.displayName}</span> on {formatDate(bug.createdAt)}
          {bug.resolvedAt && (
            <>
              <span className="mx-1.5">·</span>
              Resolved {formatDate(bug.resolvedAt)}
            </>
          )}
        </p>
      </div>

      {bug.viewerIsAdmin && <AdminControls bug={bug} onUpdated={load} />}

      {/* Description */}
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5">
        <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-3">Description</p>
        <p className="text-sm text-neutral-200 leading-relaxed whitespace-pre-wrap">{bug.description}</p>
      </div>

      {/* Comments */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare size={14} className="text-neutral-500" />
          <h2 className="text-sm font-bold text-white">
            {bug.commentCount === 0 ? 'No comments yet' : `${bug.commentCount} ${bug.commentCount === 1 ? 'comment' : 'comments'}`}
          </h2>
        </div>

        {bug.comments.map((c) => (
          <div
            key={c.id}
            className={`p-4 rounded-xl border ${c.author.isStaff ? 'border-violet-500/25 bg-violet-500/[0.04]' : 'border-white/[0.06] bg-white/[0.02]'}`}
          >
            <div className="flex items-center gap-2 mb-2">
              <div className="w-6 h-6 rounded-full overflow-hidden bg-white/[0.06] border border-white/[0.06] flex items-center justify-center">
                {c.author.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.author.avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[10px] font-bold text-neutral-400">{c.author.displayName.charAt(0).toUpperCase()}</span>
                )}
              </div>
              <span className="text-xs font-semibold text-white">{c.author.displayName}</span>
              {c.author.isStaff && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-violet-500/15 text-violet-300 border border-violet-500/20">
                  <ShieldCheck size={10} /> Staff
                </span>
              )}
              <span className="text-[11px] text-neutral-500 ml-auto">{timeAgo(c.createdAt)}</span>
            </div>
            <p className="text-sm text-neutral-200 leading-relaxed whitespace-pre-wrap">{c.body}</p>
          </div>
        ))}
      </div>

      {/* Reply composer */}
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
        {isSignedIn ? (
          <div className="space-y-3">
            <textarea
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value.slice(0, 4000))}
              placeholder="Add context, a related case, or a fix suggestion…"
              rows={4}
              className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30 resize-y min-h-[90px]"
            />
            {postError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                {postError}
              </div>
            )}
            <div className="flex items-center justify-between">
              <p className="text-[10px] text-neutral-600">{commentBody.length}/4000 · public</p>
              <button
                onClick={postComment}
                disabled={!commentBody.trim() || posting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-40"
              >
                {posting ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                Post comment
              </button>
            </div>
          </div>
        ) : (
          <div className="py-4 text-center">
            <ShieldAlert size={22} className="text-amber-400 mx-auto mb-2" />
            <p className="text-sm text-white font-semibold mb-1">Sign in to comment</p>
            <Link
              href={`/sign-in?redirect_url=${encodeURIComponent(`/errors/${bugId}`)}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold hover:opacity-90 transition-opacity"
            >
              Sign in
            </Link>
          </div>
        )}
      </div>

      <div className="pt-4 flex items-center gap-2 text-[11px] text-neutral-600">
        <Sparkles size={11} /> Comments are public to everyone. Don't post secrets.
      </div>
    </div>
  );
}

function AdminControls({ bug, onUpdated }: { bug: BugDetail; onUpdated: () => void }) {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(bug.status);
  const [severity, setSeverity] = useState(bug.severity);
  const [adminNotes, setAdminNotes] = useState(bug.adminNotes || '');

  const save = async (patch: any) => {
    setSaving(true);
    try {
      await fetch(`/api/bugs/${bug.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.03] p-4">
      <div className="flex items-center gap-2 mb-3">
        <ShieldCheck size={14} className="text-violet-300" />
        <h3 className="text-xs font-bold text-violet-300 uppercase tracking-wider">Admin controls</h3>
      </div>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-neutral-500 mb-1 font-bold">Status</label>
          <select
            value={status}
            onChange={(e) => { setStatus(e.target.value); save({ status: e.target.value }); }}
            disabled={saving}
            className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-violet-500/30"
          >
            {['open', 'acknowledged', 'in-progress', 'fixed', 'wontfix', 'hidden'].map((s) => (
              <option key={s} value={s}>{STATUS_STYLE[s].label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-neutral-500 mb-1 font-bold">Severity</label>
          <select
            value={severity}
            onChange={(e) => { setSeverity(e.target.value as any); save({ severity: e.target.value }); }}
            disabled={saving}
            className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-violet-500/30"
          >
            {['low', 'medium', 'high', 'critical'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="block text-[10px] uppercase tracking-wider text-neutral-500 mb-1 font-bold">Admin notes (staff only)</label>
        <textarea
          value={adminNotes}
          onChange={(e) => setAdminNotes(e.target.value.slice(0, 4000))}
          onBlur={() => adminNotes !== (bug.adminNotes || '') && save({ adminNotes: adminNotes || null })}
          placeholder="Diagnosis, related tickets, owner…"
          rows={2}
          className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30 resize-y"
        />
      </div>
      <div className="mt-3 flex items-center justify-between text-[10px] text-neutral-600">
        <span>Changes auto-save on change/blur.</span>
        <Link
          href={`/admin/broadcasts?bugId=${bug.id}`}
          className="text-violet-300 hover:text-violet-200 font-semibold"
        >
          Send bug-update email →
        </Link>
      </div>
    </div>
  );
}
