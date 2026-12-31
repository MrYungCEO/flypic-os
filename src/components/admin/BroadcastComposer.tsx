'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Loader2, Sparkles, Wand2, Send, Megaphone, Bug, Search,
  ChevronLeft, CheckCircle2, AlertTriangle, Clock, Info, RefreshCw,
} from 'lucide-react';

type BroadcastType = 'bug-update' | 'announcement';
type Segment = { id: string; name: string; count: number; group?: string };
type BugLite = {
  id: string;
  title: string;
  severity: string;
  status: 'open' | 'acknowledged' | 'in-progress' | 'fixed' | 'wontfix' | 'hidden';
  commentCount: number;
  createdAt: string;
};

const STATUS_TONES: Array<{ value: 'open' | 'acknowledged' | 'in-progress' | 'fixed' | 'wontfix'; label: string }> = [
  { value: 'open', label: 'Open' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'fixed', label: 'Fixed' },
  { value: 'wontfix', label: 'Won\'t fix' },
];

export function BroadcastComposer({ prefillBugId }: { prefillBugId: string | null }) {
  const [type, setType] = useState<BroadcastType>(prefillBugId ? 'bug-update' : 'announcement');
  const [segment, setSegment] = useState('all');
  const [segments, setSegments] = useState<Segment[]>([]);
  const [subject, setSubject] = useState('');
  const [heading, setHeading] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [selectedBug, setSelectedBug] = useState<BugLite | null>(null);
  const [statusTone, setStatusTone] = useState<typeof STATUS_TONES[number]['value']>('fixed');
  const [bugSearchOpen, setBugSearchOpen] = useState(false);

  const [aiLoading, setAiLoading] = useState<'draft' | 'enhance' | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ sent: number; total: number; segment: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load segments
  useEffect(() => {
    fetch('/api/admin/email?action=segments')
      .then((r) => r.json())
      .then((d) => setSegments(d.segments || []))
      .catch(() => {});
  }, []);

  // Auto-fill subject when picking a bug for bug-update (respects manual edits)
  useEffect(() => {
    if (type !== 'bug-update' || !selectedBug) return;
    if (subject.trim()) return;
    const label = STATUS_TONES.find((t) => t.value === statusTone)?.label || 'Update';
    setSubject(`[${label}] ${selectedBug.title}`.slice(0, 180));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, selectedBug?.id, statusTone]);

  // Prefill bug if query param ?bugId=X is present
  useEffect(() => {
    if (prefillBugId) {
      fetch(`/api/bugs/${prefillBugId}`)
        .then((r) => r.ok ? r.json() : null)
        .then((d) => {
          if (d?.bug) {
            setSelectedBug({
              id: d.bug.id,
              title: d.bug.title,
              severity: d.bug.severity,
              status: d.bug.status,
              commentCount: d.bug.commentCount,
              createdAt: d.bug.createdAt,
            });
            const tone = STATUS_TONES.find((t) => t.value === d.bug.status);
            if (tone) setStatusTone(tone.value);
          }
        })
        .catch(() => {});
    }
  }, [prefillBugId]);

  const selectedSegment = segments.find((s) => s.id === segment);

  const aiDraft = async () => {
    setAiLoading('draft');
    setError(null);
    try {
      let prompt = '';
      if (type === 'bug-update' && selectedBug) {
        prompt = `Write a short, friendly email body (no subject, no greeting, no signoff — those are added separately) informing users of an update on this bug. Plain text only, 2–4 short paragraphs.

Bug title: ${selectedBug.title}
Current status change: ${STATUS_TONES.find((t) => t.value === statusTone)?.label}

Tone: direct, honest, human. Acknowledge the inconvenience if applicable. If the status is "Fixed", thank users for reporting and confirm what was fixed. If "In progress" or "Acknowledged", set a reasonable expectation without committing to a specific date. Avoid corporate jargon.`;
      } else if (type === 'announcement') {
        prompt = `Write a short, friendly product announcement email body (no subject, no greeting, no signoff — those are added separately) for FlyPic, an AI image/video creative studio. Plain text only, 2–4 short paragraphs.

Announcement subject: ${subject || '(draft a subject as the first line you return, then the body)'}

Tone: excited but grounded, no buzzwords. Focus on what users can do with the feature and why it matters to their workflow.`;
      } else {
        prompt = 'Write a short, friendly email body for FlyPic users.';
      }
      const res = await fetch('/api/admin/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI draft failed');
      const text = (data.text || '').trim();
      if (text) setBodyText(text);
    } catch (e: any) {
      setError(e?.message || 'AI draft failed');
    } finally {
      setAiLoading(null);
    }
  };

  const aiEnhance = async () => {
    if (!bodyText.trim()) return;
    setAiLoading('enhance');
    setError(null);
    try {
      const prompt = `Rewrite the following email body to be clearer, warmer, and more concise without changing the meaning. Plain text only, 2–4 short paragraphs, no subject, no greeting, no signoff.

Original:
"""
${bodyText}
"""`;
      const res = await fetch('/api/admin/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI enhance failed');
      const text = (data.text || '').trim();
      if (text) setBodyText(text);
    } catch (e: any) {
      setError(e?.message || 'AI enhance failed');
    } finally {
      setAiLoading(null);
    }
  };

  const canSend = () => {
    if (!subject.trim() || !bodyText.trim()) return false;
    if (type === 'bug-update' && !selectedBug) return false;
    return true;
  };

  const send = async () => {
    setError(null);
    if (!canSend()) {
      setError('Fill in all required fields first.');
      return;
    }
    if (!window.confirm(`Send to ${selectedSegment?.count || 0} users in "${selectedSegment?.name || segment}"?`)) return;

    setSending(true);
    try {
      const payload: any = {
        type,
        segment,
        subject: subject.trim(),
        heading: heading.trim() || subject.trim(),
        body: bodyText.trim(),
      };
      if (type === 'bug-update' && selectedBug) {
        payload.bugId = selectedBug.id;
        payload.statusTone = statusTone;
      }
      if (type === 'announcement' && ctaLabel.trim()) {
        payload.ctaLabel = ctaLabel.trim();
        payload.ctaUrl = ctaUrl.trim();
      }
      const res = await fetch('/api/admin/broadcasts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send');
      setResult({ sent: data.sent, total: data.total, segment: selectedSegment?.name || segment });
    } catch (e: any) {
      setError(e?.message || 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  if (result) {
    return (
      <div className="space-y-4">
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white">
          <ChevronLeft size={14} /> Back to admin
        </Link>
        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] p-6 text-center">
          <CheckCircle2 size={32} className="text-emerald-400 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-white mb-1">Broadcast queued</h2>
          <p className="text-sm text-neutral-400">
            Enqueued <span className="text-white font-semibold">{result.sent}</span> of{' '}
            <span className="text-white font-semibold">{result.total}</span> recipients in{' '}
            <span className="text-white font-semibold">{result.segment}</span>.
          </p>
          <p className="text-[11px] text-neutral-500 mt-2">
            Delivery happens via the email queue with up to 5 retries on failure.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <button
              onClick={() => { setResult(null); setSubject(''); setBodyText(''); setHeading(''); }}
              className="px-4 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs font-semibold text-white hover:bg-white/[0.08] transition-colors"
            >
              <RefreshCw size={12} className="inline mr-1.5" />
              Send another
            </button>
            <Link
              href="/admin"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-xs font-bold text-white hover:opacity-90 transition-opacity"
            >
              Done
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white">
          <ChevronLeft size={14} /> Admin
        </Link>
        <span className="text-neutral-600">·</span>
        <h1 className="text-xl font-bold text-white">Broadcasts</h1>
      </div>

      {/* Type toggle */}
      <div className="flex items-center gap-2 p-1 rounded-xl bg-white/[0.03] border border-white/[0.06] w-fit">
        <button
          onClick={() => setType('bug-update')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            type === 'bug-update'
              ? 'bg-rose-500/15 text-rose-300 border border-rose-500/20'
              : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
          }`}
        >
          <Bug size={14} /> Bug update
        </button>
        <button
          onClick={() => setType('announcement')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            type === 'announcement'
              ? 'bg-violet-500/15 text-violet-300 border border-violet-500/20'
              : 'text-neutral-500 hover:text-neutral-300 border border-transparent'
          }`}
        >
          <Megaphone size={14} /> Announcement
        </button>
      </div>

      {/* Bug picker for bug-update type */}
      {type === 'bug-update' && (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-0.5">Linked bug</p>
              <p className="text-xs text-neutral-500">Picks status tone and builds the link in the email.</p>
            </div>
            <button
              onClick={() => setBugSearchOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs text-neutral-300 hover:bg-white/[0.08]"
            >
              <Search size={12} /> {selectedBug ? 'Change bug' : 'Find a bug'}
            </button>
          </div>

          {selectedBug ? (
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              <Link href={`/errors/${selectedBug.id}`} target="_blank" className="text-sm font-semibold text-white hover:text-violet-300 block mb-1 line-clamp-1">
                {selectedBug.title}
              </Link>
              <div className="flex items-center gap-2 text-[11px] text-neutral-500 mb-3">
                <span className="uppercase tracking-wider">#{selectedBug.id.slice(0, 8)}</span>
                <span>·</span>
                <span>{selectedBug.severity}</span>
                <span>·</span>
                <span>Current status: {selectedBug.status}</span>
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1">Status to announce</label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {STATUS_TONES.map((t) => (
                    <button
                      key={t.value}
                      onClick={() => setStatusTone(t.value)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                        statusTone === t.value
                          ? 'bg-violet-500/15 text-violet-200 border-violet-500/30'
                          : 'text-neutral-400 bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-xl border border-dashed border-white/[0.08] text-center">
              <Bug size={20} className="text-neutral-600 mx-auto mb-2" />
              <p className="text-xs text-neutral-500">Pick a bug to build the update email around.</p>
            </div>
          )}

          {bugSearchOpen && (
            <BugPicker onPick={(b) => { setSelectedBug(b); setStatusTone(STATUS_TONES.find((t) => t.value === b.status)?.value || 'fixed'); setBugSearchOpen(false); }} />
          )}
        </div>
      )}

      {/* Audience + metadata */}
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-4">
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1.5">Audience</label>
          <select
            value={segment}
            onChange={(e) => setSegment(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white focus:outline-none focus:border-violet-500/30"
          >
            {segments.length === 0 ? (
              <option value="all">All users</option>
            ) : (
              segments.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.count})</option>
              ))
            )}
          </select>
          {selectedSegment && (
            <p className="text-[11px] text-neutral-500 mt-1.5">
              Will enqueue {selectedSegment.count.toLocaleString()} {selectedSegment.count === 1 ? 'email' : 'emails'}.
            </p>
          )}
        </div>

        <div>
          <label className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1.5">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value.slice(0, 180))}
            placeholder={type === 'bug-update' ? 'Auto-built from bug title if left blank' : 'What\'s new'}
            className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30"
          />
          <p className="text-[10px] text-neutral-600 mt-1">{subject.length}/180</p>
        </div>

        {type === 'announcement' && (
          <>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1.5">Heading (above body)</label>
              <input
                type="text"
                value={heading}
                onChange={(e) => setHeading(e.target.value.slice(0, 120))}
                placeholder="Defaults to subject"
                className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1.5">CTA label (optional)</label>
                <input
                  type="text"
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value.slice(0, 40))}
                  placeholder="Try it now"
                  className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1.5">CTA URL</label>
                <input
                  type="url"
                  value={ctaUrl}
                  onChange={(e) => setCtaUrl(e.target.value.slice(0, 400))}
                  placeholder="https://flypic.ai/app"
                  className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Body + AI */}
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5">
        <div className="flex items-center justify-between mb-3">
          <label className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Body</label>
          <div className="flex items-center gap-2">
            <button
              onClick={aiDraft}
              disabled={!!aiLoading || (type === 'bug-update' && !selectedBug)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-violet-500/15 border border-violet-500/25 text-violet-300 text-xs font-medium hover:bg-violet-500/25 transition-all disabled:opacity-40"
            >
              {aiLoading === 'draft' ? <Loader2 className="animate-spin" size={12} /> : <Sparkles size={12} />}
              Draft with AI
            </button>
            <button
              onClick={aiEnhance}
              disabled={!!aiLoading || !bodyText.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500/15 border border-cyan-500/25 text-cyan-300 text-xs font-medium hover:bg-cyan-500/25 transition-all disabled:opacity-40"
            >
              {aiLoading === 'enhance' ? <Loader2 className="animate-spin" size={12} /> : <Wand2 size={12} />}
              Enhance with AI
            </button>
          </div>
        </div>
        <textarea
          value={bodyText}
          onChange={(e) => setBodyText(e.target.value.slice(0, 20000))}
          placeholder={'Write the email body. Plain text — blank lines become paragraphs. No greeting or signoff — those are added automatically.'}
          rows={12}
          className="w-full px-3 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-violet-500/30 resize-y min-h-[220px] font-mono leading-relaxed"
        />
        <p className="text-[10px] text-neutral-600 mt-1">{bodyText.length}/20000</p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.04] p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-amber-500/15 bg-amber-500/[0.04] p-3 flex items-start gap-2">
        <Info size={13} className="text-amber-400 mt-0.5 shrink-0" />
        <div className="text-[11px] text-amber-300/80 leading-relaxed">
          Broadcast emails are transactional and go through the regular email queue with exponential-backoff retries. Opted-out users on non-essential templates still receive them — keep the tone short and relevant.
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/admin" className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition-colors">
          Cancel
        </Link>
        <button
          onClick={send}
          disabled={!canSend() || sending}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-40"
        >
          {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          Send broadcast
        </button>
      </div>
    </div>
  );
}

function BugPicker({ onPick }: { onPick: (b: BugLite) => void }) {
  const [q, setQ] = useState('');
  const [bugs, setBugs] = useState<BugLite[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(async () => {
      setLoading(true);
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      params.set('sort', 'recent');
      const res = await fetch(`/api/bugs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setBugs(data.bugs);
      }
      setLoading(false);
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  const statusIconFor = (s: string) => {
    if (s === 'fixed') return <CheckCircle2 size={11} className="text-emerald-400" />;
    if (s === 'in-progress') return <Clock size={11} className="text-cyan-400" />;
    if (s === 'wontfix') return <AlertTriangle size={11} className="text-neutral-500" />;
    return <AlertTriangle size={11} className="text-amber-400" />;
  };

  return (
    <div className="mt-3 p-3 rounded-xl bg-black/30 border border-white/[0.06]">
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.06] mb-2">
        <Search size={13} className="text-neutral-500" />
        <input
          type="text"
          placeholder="Search bugs…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          className="flex-1 bg-transparent text-xs text-white placeholder:text-neutral-600 focus:outline-none"
        />
      </div>
      <div className="max-h-80 overflow-y-auto space-y-1">
        {loading && bugs.length === 0 ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
          </div>
        ) : bugs.length === 0 ? (
          <p className="text-xs text-neutral-500 text-center py-4">No bugs match.</p>
        ) : bugs.slice(0, 30).map((b) => (
          <button
            key={b.id}
            onClick={() => onPick(b)}
            className="w-full text-left p-2.5 rounded-lg bg-white/[0.02] hover:bg-white/[0.06] border border-white/[0.04] hover:border-violet-500/20 transition-colors"
          >
            <div className="flex items-center gap-2 mb-0.5">
              {statusIconFor(b.status)}
              <span className="text-xs font-semibold text-white line-clamp-1 flex-1">{b.title}</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-500">
              <span>{b.severity}</span>
              <span>·</span>
              <span>{b.status}</span>
              <span>·</span>
              <span>{b.commentCount} comments</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
