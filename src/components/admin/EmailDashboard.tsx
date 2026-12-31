'use client';

import { useEffect, useState } from 'react';
import { Mail, Users, Send, RefreshCw, Loader2, ChevronRight, Zap, Filter, CheckCircle, AlertCircle, Search, Plus, Edit, Trash2, Eye, FlaskConical, Rocket, FileText } from 'lucide-react';

interface Segment {
    id: string;
    name: string;
    count: number;
    color: string;
    group: string;
}

interface AudienceUser {
    id: string;
    email: string;
    displayName: string | null;
    subscriptionStatus: string;
    credits: number;
    createdAt: string;
    lastActiveDate: string | null;
}

interface Campaign {
    id: string;
    name: string;
    subject: string;
    previewText: string;
    heading: string;
    bodyHtml: string;
    bodyText: string;
    segment: string;
    status: string;
    sentAt: string | null;
    sentCount: number;
    failedCount: number;
    createdAt: string;
}

type MainTab = 'segments' | 'campaigns';

export default function EmailDashboard() {
    const [segments, setSegments] = useState<Segment[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedSegment, setSelectedSegment] = useState<string | null>(null);
    const [audience, setAudience] = useState<AudienceUser[]>([]);
    const [audienceLoading, setAudienceLoading] = useState(false);
    const [audienceSearch, setAudienceSearch] = useState('');

    // Campaign compose
    const [showCompose, setShowCompose] = useState(false);
    const [eventName, setEventName] = useState('');
    const [sendingCampaign, setSendingCampaign] = useState(false);
    const [campaignResult, setCampaignResult] = useState<{ sent: number; failed: number; total: number } | null>(null);

    // Sync
    const [syncing, setSyncing] = useState(false);
    const [syncResult, setSyncResult] = useState<{ synced: number; failed: number } | null>(null);

    // Tab + Campaigns
    const [mainTab, setMainTab] = useState<MainTab>('segments');
    const [campaigns, setCampaigns] = useState<Campaign[]>([]);
    const [campaignsLoading, setCampaignsLoading] = useState(false);
    const [editingCampaign, setEditingCampaign] = useState<Partial<Campaign> | null>(null);
    const [previewHtml, setPreviewHtml] = useState<string | null>(null);
    const [testSending, setTestSending] = useState(false);
    const [testResult, setTestResult] = useState<string | null>(null);
    const [campaignSending, setCampaignSending] = useState(false);
    const [savingCampaign, setSavingCampaign] = useState(false);

    useEffect(() => {
        loadSegments();
        loadCampaigns();
    }, []);

    const [error, setError] = useState<string | null>(null);

    const loadSegments = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/email?action=segments');
            if (!res.ok) {
                const text = await res.text();
                setError(`API ${res.status}: ${text.substring(0, 100)}`);
                return;
            }
            const data = await res.json();
            setSegments(data.segments || []);
        } catch (err: any) {
            setError(err.message || 'Failed to load segments');
        } finally {
            setLoading(false);
        }
    };

    const loadAudience = async (segmentId: string) => {
        setSelectedSegment(segmentId);
        setAudienceLoading(true);
        setAudience([]);
        try {
            const res = await fetch(`/api/admin/email?action=audience&segment=${segmentId}`);
            const data = await res.json();
            setAudience(data.users || []);
        } finally {
            setAudienceLoading(false);
        }
    };

    const sendEvent = async () => {
        if (!eventName.trim() || !selectedSegment) return;
        setSendingCampaign(true);
        setCampaignResult(null);
        try {
            const res = await fetch('/api/admin/email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'send-event', segment: selectedSegment, eventName: eventName.trim() }),
            });
            const data = await res.json();
            setCampaignResult(data);
        } finally {
            setSendingCampaign(false);
        }
    };

    const syncSegment = async () => {
        if (!selectedSegment) return;
        setSyncing(true);
        setSyncResult(null);
        try {
            const res = await fetch('/api/admin/email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'sync-segment', segment: selectedSegment }),
            });
            const data = await res.json();
            setSyncResult(data);
        } finally {
            setSyncing(false);
        }
    };

    const loadCampaigns = async () => {
        setCampaignsLoading(true);
        try {
            const res = await fetch('/api/admin/email/campaigns');
            if (res.ok) { const data = await res.json(); setCampaigns(data.campaigns || []); }
        } finally { setCampaignsLoading(false); }
    };

    const saveCampaign = async () => {
        if (!editingCampaign) return;
        setSavingCampaign(true);
        try {
            const res = await fetch('/api/admin/email/campaigns', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'save', ...editingCampaign }),
            });
            if (res.ok) { const data = await res.json(); setEditingCampaign(data.campaign); loadCampaigns(); }
        } finally { setSavingCampaign(false); }
    };

    const previewCampaign = async () => {
        if (!editingCampaign) return;
        const res = await fetch('/api/admin/email/campaigns', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'preview', ...editingCampaign }),
        });
        if (res.ok) { const data = await res.json(); setPreviewHtml(data.html); }
    };

    const testSendCampaign = async () => {
        if (!editingCampaign) return;
        setTestSending(true); setTestResult(null);
        try {
            const res = await fetch('/api/admin/email/campaigns', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'test', ...editingCampaign }),
            });
            const data = await res.json();
            setTestResult(data.sent ? `Sent to ${data.to} via ${data.via || 'unknown'}` : `Error: ${data.error || JSON.stringify(data)}`);
        } finally { setTestSending(false); }
    };

    const sendCampaign = async (id: string) => {
        if (!confirm('Send this campaign to the selected audience? This cannot be undone.')) return;
        setCampaignSending(true);
        try {
            const res = await fetch('/api/admin/email/campaigns', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'send', id }),
            });
            const data = await res.json();
            if (data.sent !== undefined) alert(`Sent: ${data.sent}, Failed: ${data.failed}`);
            else alert(data.error || 'Send failed');
            loadCampaigns();
        } finally { setCampaignSending(false); }
    };

    const deleteCampaign = async (id: string) => {
        if (!confirm('Delete this campaign?')) return;
        await fetch('/api/admin/email/campaigns', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete', id }),
        });
        loadCampaigns();
        if (editingCampaign?.id === id) setEditingCampaign(null);
    };

    const grouped = segments.reduce<Record<string, Segment[]>>((acc, s) => {
        (acc[s.group] = acc[s.group] || []).push(s);
        return acc;
    }, {});

    const selectedInfo = segments.find(s => s.id === selectedSegment);
    const filteredAudience = audienceSearch
        ? audience.filter(u => u.email.toLowerCase().includes(audienceSearch.toLowerCase()) || u.displayName?.toLowerCase().includes(audienceSearch.toLowerCase()))
        : audience;

    const colorMap: Record<string, string> = {
        neutral: 'bg-neutral-500/15 text-neutral-300 border-neutral-500/20',
        gray: 'bg-gray-500/15 text-gray-300 border-gray-500/20',
        sky: 'bg-sky-500/15 text-sky-300 border-sky-500/20',
        violet: 'bg-violet-500/15 text-violet-300 border-violet-500/20',
        pink: 'bg-pink-500/15 text-pink-300 border-pink-500/20',
        amber: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
        emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
        red: 'bg-red-500/15 text-red-300 border-red-500/20',
        cyan: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/20',
        orange: 'bg-orange-500/15 text-orange-300 border-orange-500/20',
        teal: 'bg-teal-500/15 text-teal-300 border-teal-500/20',
        rose: 'bg-rose-500/15 text-rose-300 border-rose-500/20',
        fuchsia: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/20',
    };

    if (loading) {
        return <div className="flex items-center justify-center py-20"><Loader2 className="animate-spin text-white/40" size={24} /></div>;
    }

    if (error) {
        return (
            <div className="text-center py-20 space-y-3">
                <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
                <p className="text-red-400 text-sm">{error}</p>
                <button onClick={loadSegments} className="px-4 py-2 rounded-lg bg-white/10 text-white text-sm">Retry</button>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 border border-violet-500/20 flex items-center justify-center">
                        <Mail className="w-5 h-5 text-violet-400" />
                    </div>
                    <div>
                        <h2 className="text-lg font-bold text-white">Email Campaigns</h2>
                        <p className="text-xs text-neutral-500">Audience segments, sync to Loops, trigger campaigns</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <a href="https://app.loops.so" target="_blank" rel="noopener noreferrer" className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs text-neutral-400 hover:text-white hover:border-white/20 transition-all">
                        Open Loops
                    </a>
                    <button onClick={() => { loadSegments(); loadCampaigns(); }} className="p-2 rounded-lg bg-white/5 border border-white/10 text-neutral-400 hover:text-white transition-all">
                        <RefreshCw size={14} />
                    </button>
                </div>
            </div>

            {/* Tab Switcher */}
            <div className="flex gap-1 bg-white/[0.03] rounded-xl p-1 border border-white/[0.06]">
                {([
                    { id: 'segments' as MainTab, label: 'Audience Segments', icon: <Users size={14} /> },
                    { id: 'campaigns' as MainTab, label: 'Campaigns', icon: <FileText size={14} /> },
                ] as const).map(t => (
                    <button
                        key={t.id}
                        onClick={() => setMainTab(t.id)}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                            mainTab === t.id ? 'bg-violet-500/15 text-violet-300 border border-violet-500/20' : 'text-neutral-500 hover:text-white hover:bg-white/[0.04]'
                        }`}
                    >
                        {t.icon} {t.label}
                    </button>
                ))}
            </div>

            {/* ═══ CAMPAIGNS TAB ═══ */}
            {mainTab === 'campaigns' && (
                <div className="space-y-4">
                    {editingCampaign ? (
                        /* ── Campaign Editor ── */
                        <div className="space-y-4">
                            <div className="flex items-center justify-between">
                                <button onClick={() => { setEditingCampaign(null); setPreviewHtml(null); setTestResult(null); }} className="text-xs text-neutral-400 hover:text-white transition-colors">&larr; Back to campaigns</button>
                                <div className="flex items-center gap-2">
                                    <button onClick={previewCampaign} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-neutral-300 hover:bg-white/10 transition-all">
                                        <Eye size={12} /> Preview
                                    </button>
                                    <button onClick={testSendCampaign} disabled={testSending} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/25 text-xs text-amber-300 hover:bg-amber-500/25 transition-all disabled:opacity-50">
                                        {testSending ? <Loader2 className="animate-spin" size={12} /> : <FlaskConical size={12} />} Test Send
                                    </button>
                                    <button onClick={saveCampaign} disabled={savingCampaign} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/15 border border-violet-500/25 text-xs text-violet-300 hover:bg-violet-500/25 transition-all disabled:opacity-50">
                                        {savingCampaign ? <Loader2 className="animate-spin" size={12} /> : <CheckCircle size={12} />} Save
                                    </button>
                                    {editingCampaign.id && editingCampaign.status !== 'sent' && (
                                        <button onClick={() => sendCampaign(editingCampaign.id!)} disabled={campaignSending} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-xs text-emerald-300 hover:bg-emerald-500/25 transition-all disabled:opacity-50">
                                            {campaignSending ? <Loader2 className="animate-spin" size={12} /> : <Rocket size={12} />} Send Campaign
                                        </button>
                                    )}
                                </div>
                            </div>

                            {testResult && (
                                <div className={`px-4 py-2 rounded-lg text-xs ${testResult.startsWith('Sent') ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300' : 'bg-red-500/10 border border-red-500/20 text-red-300'}`}>
                                    {testResult}
                                </div>
                            )}

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {/* Editor */}
                                <div className="space-y-3">
                                    <div>
                                        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">Campaign Name</label>
                                        <input value={editingCampaign.name || ''} onChange={e => setEditingCampaign(p => ({ ...p, name: e.target.value }))} placeholder="Internal name" className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50" />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">Subject Line</label>
                                        <input value={editingCampaign.subject || ''} onChange={e => setEditingCampaign(p => ({ ...p, subject: e.target.value }))} placeholder="Email subject" className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50" />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">Heading</label>
                                            <input value={editingCampaign.heading || ''} onChange={e => setEditingCampaign(p => ({ ...p, heading: e.target.value }))} placeholder="Email heading" className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50" />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">Audience</label>
                                            <select value={editingCampaign.segment || 'all'} onChange={e => setEditingCampaign(p => ({ ...p, segment: e.target.value }))} className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500/50 appearance-none">
                                                {segments.map(s => <option key={s.id} value={s.id}>{s.name} ({s.count})</option>)}
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">Preview Text</label>
                                        <input value={editingCampaign.previewText || ''} onChange={e => setEditingCampaign(p => ({ ...p, previewText: e.target.value }))} placeholder="Text shown in inbox preview" className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50" />
                                    </div>
                                    <div>
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider">Body HTML</label>
                                            <div className="flex gap-1">
                                                {[
                                                    { label: '+ CTA Button', snippet: '<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;" width="100%"><tr><td align="center"><table><tr><td style="border-radius:12px;background:linear-gradient(135deg, #8B5CF6, #D946EF);"><a href="https://www.flypic.ai/app" target="_blank" style="display:inline-block;padding:15px 36px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">Try It Now</a></td></tr></table></td></tr></table>' },
                                                    { label: '+ Showcase Grid', snippet: '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;border-radius:14px;overflow:hidden;background:#1A1A2E;border:1px solid #1E1E32;"><tr><td style="padding:14px 16px 6px;text-align:center;"><span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:#6B7280;">Made with FlyPic</span></td></tr><tr><td style="padding:6px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td width="33%" style="padding:3px;"><img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091048976.png" alt="" width="100%" style="display:block;border-radius:10px;" /></td><td width="33%" style="padding:3px;"><img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091018379.png" alt="" width="100%" style="display:block;border-radius:10px;" /></td><td width="33%" style="padding:3px;"><img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776000406218.png" alt="" width="100%" style="display:block;border-radius:10px;" /></td></tr><tr><td width="33%" style="padding:3px;"><img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776090999578.png" alt="" width="100%" style="display:block;border-radius:10px;" /></td><td width="33%" style="padding:3px;"><img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091037554.png" alt="" width="100%" style="display:block;border-radius:10px;" /></td><td width="33%" style="padding:3px;"><img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776081023953.png" alt="" width="100%" style="display:block;border-radius:10px;" /></td></tr></table></td></tr><tr><td style="padding:6px 16px 14px;text-align:center;"><a href="https://www.flypic.ai/app" style="font-size:12px;color:#A78BFA;text-decoration:none;font-weight:600;">See more in FlyPic →</a></td></tr></table>' },
                                                    { label: '+ Featured Image', snippet: '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;"><tr><td><a href="https://www.flypic.ai/app" style="text-decoration:none;"><img src="https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091048976.png" alt="" width="100%" style="display:block;border-radius:12px;border:1px solid #1E1E32;" /></a></td></tr></table>' },
                                                ].map(b => (
                                                    <button
                                                        key={b.label}
                                                        onClick={() => setEditingCampaign(p => ({ ...p, bodyHtml: (p?.bodyHtml || '') + '\n' + b.snippet }))}
                                                        className="px-2 py-1 rounded-md bg-violet-500/10 border border-violet-500/20 text-[9px] font-semibold text-violet-300 hover:bg-violet-500/20 transition-all"
                                                    >
                                                        {b.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <p className="text-[10px] text-neutral-600 mb-1">Use HTML: &lt;p&gt;, &lt;strong&gt;, &lt;a&gt;, &lt;ul&gt;. Auto-wrapped in FlyPic branded layout.</p>
                                        <textarea value={editingCampaign.bodyHtml || ''} onChange={e => setEditingCampaign(p => ({ ...p, bodyHtml: e.target.value }))} rows={10} placeholder="<p>Hey there!</p><p>We have exciting news...</p>" className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50 resize-y font-mono text-xs" />
                                    </div>
                                </div>

                                {/* Preview */}
                                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
                                    <div className="px-4 py-2.5 border-b border-white/[0.06] text-[10px] font-bold text-neutral-500 uppercase tracking-wider">Email Preview</div>
                                    {previewHtml ? (
                                        <iframe srcDoc={previewHtml} className="w-full h-[500px] bg-white" sandbox="" />
                                    ) : (
                                        <div className="flex items-center justify-center h-[500px] text-neutral-600 text-sm">
                                            Click &ldquo;Preview&rdquo; to render email
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ) : (
                        /* ── Campaign List ── */
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="text-xs font-bold text-neutral-500 uppercase tracking-wider">All Campaigns</div>
                                <button onClick={() => setEditingCampaign({ name: '', subject: '', heading: '', bodyHtml: '', previewText: '', segment: 'all', status: 'draft' })} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-500/15 border border-violet-500/25 text-violet-300 text-xs font-medium hover:bg-violet-500/25 transition-all">
                                    <Plus size={14} /> New Campaign
                                </button>
                            </div>

                            {campaignsLoading ? (
                                <div className="text-center py-12"><Loader2 className="animate-spin inline text-white/30" size={20} /></div>
                            ) : campaigns.length === 0 ? (
                                <div className="text-center py-12 text-neutral-600 text-sm">No campaigns yet. Create your first one above.</div>
                            ) : (
                                <div className="space-y-2">
                                    {campaigns.map(c => (
                                        <div key={c.id} className="flex items-center justify-between p-4 rounded-xl bg-white/[0.02] border border-white/[0.04] hover:border-white/[0.08] transition-all">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className="text-sm font-medium text-white truncate">{c.name || 'Untitled'}</span>
                                                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-bold uppercase ${
                                                        c.status === 'sent' ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/20' :
                                                        c.status === 'sending' ? 'bg-amber-500/15 text-amber-300 border border-amber-500/20' :
                                                        'bg-neutral-500/15 text-neutral-400 border border-neutral-500/20'
                                                    }`}>{c.status}</span>
                                                </div>
                                                <div className="text-xs text-neutral-500 truncate">
                                                    {c.subject || 'No subject'} &middot; {c.segment} segment
                                                    {c.sentAt && ` · Sent ${new Date(c.sentAt).toLocaleDateString()} (${c.sentCount} delivered, ${c.failedCount} failed)`}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5 ml-4">
                                                <button onClick={() => { setEditingCampaign(c); setPreviewHtml(null); setTestResult(null); }} className="p-2 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition-all" title="Edit">
                                                    <Edit size={14} />
                                                </button>
                                                <button onClick={() => deleteCampaign(c.id)} className="p-2 rounded-lg hover:bg-red-500/20 text-neutral-400 hover:text-red-300 transition-all" title="Delete">
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ═══ SEGMENTS TAB ═══ */}
            {mainTab === 'segments' && <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Segments Panel */}
                <div className="lg:col-span-1 space-y-4">
                    <div className="text-xs font-bold text-neutral-500 uppercase tracking-wider flex items-center gap-2">
                        <Filter size={12} /> Audience Segments
                    </div>

                    {Object.entries(grouped).map(([group, segs]) => (
                        <div key={group}>
                            <div className="text-[10px] font-bold text-neutral-600 uppercase tracking-widest mb-2">{group}</div>
                            <div className="space-y-1">
                                {segs.map(s => (
                                    <button
                                        key={s.id}
                                        onClick={() => loadAudience(s.id)}
                                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all ${
                                            selectedSegment === s.id
                                                ? 'bg-violet-500/15 border border-violet-500/25'
                                                : 'bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.05] hover:border-white/[0.08]'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <div className={`w-2 h-2 rounded-full ${s.count > 0 ? `bg-${s.color}-400` : 'bg-neutral-700'}`} />
                                            <span className="text-sm text-white/80">{s.name}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${colorMap[s.color] || colorMap.neutral}`}>
                                                {s.count}
                                            </span>
                                            <ChevronRight size={12} className="text-neutral-600" />
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Audience + Actions Panel */}
                <div className="lg:col-span-2 space-y-4">
                    {selectedSegment ? (
                        <>
                            {/* Segment header */}
                            <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                <div>
                                    <h3 className="text-base font-semibold text-white">{selectedInfo?.name}</h3>
                                    <p className="text-xs text-neutral-500 mt-0.5">{audience.length} users in segment</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={syncSegment}
                                        disabled={syncing}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/25 text-cyan-300 text-xs font-medium hover:bg-cyan-500/25 transition-all disabled:opacity-50"
                                    >
                                        {syncing ? <Loader2 className="animate-spin" size={12} /> : <RefreshCw size={12} />}
                                        Sync to Loops
                                    </button>
                                    <button
                                        onClick={() => { setShowCompose(!showCompose); setCampaignResult(null); }}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-500/15 border border-violet-500/25 text-violet-300 text-xs font-medium hover:bg-violet-500/25 transition-all"
                                    >
                                        <Zap size={12} />
                                        Trigger Event
                                    </button>
                                </div>
                            </div>

                            {/* Sync result */}
                            {syncResult && (
                                <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-sm">
                                    <CheckCircle size={14} className="text-emerald-400" />
                                    <span className="text-emerald-300">Synced {syncResult.synced} contacts to Loops</span>
                                    {syncResult.failed > 0 && <span className="text-red-400 ml-2">({syncResult.failed} failed)</span>}
                                </div>
                            )}

                            {/* Campaign compose */}
                            {showCompose && (
                                <div className="p-4 rounded-xl bg-violet-500/[0.05] border border-violet-500/15 space-y-3">
                                    <div className="text-xs font-bold text-violet-300 uppercase tracking-wider">Trigger Loops Event</div>
                                    <p className="text-xs text-neutral-500">
                                        Send a Loops event to all {audience.length} users in this segment. Create the event flow in the Loops dashboard first.
                                    </p>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={eventName}
                                            onChange={e => setEventName(e.target.value)}
                                            placeholder="Event name (e.g. product_update, promo_offer)"
                                            className="flex-1 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50"
                                        />
                                        <button
                                            onClick={sendEvent}
                                            disabled={sendingCampaign || !eventName.trim()}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-semibold disabled:opacity-50 hover:opacity-90 transition-all"
                                        >
                                            {sendingCampaign ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} />}
                                            Send to {audience.length}
                                        </button>
                                    </div>
                                    {campaignResult && (
                                        <div className="flex items-center gap-2 text-sm">
                                            {campaignResult.failed === 0 ? (
                                                <><CheckCircle size={14} className="text-emerald-400" /><span className="text-emerald-300">Sent to {campaignResult.sent} users</span></>
                                            ) : (
                                                <><AlertCircle size={14} className="text-amber-400" /><span className="text-amber-300">Sent: {campaignResult.sent}, Failed: {campaignResult.failed}</span></>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Audience list */}
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                                <input
                                    type="text"
                                    value={audienceSearch}
                                    onChange={e => setAudienceSearch(e.target.value)}
                                    placeholder="Search users..."
                                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50"
                                />
                            </div>

                            <div className="rounded-xl border border-white/[0.06] overflow-hidden">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="bg-white/[0.03] text-xs text-neutral-500 uppercase tracking-wider">
                                            <th className="text-left px-4 py-2.5 font-semibold">User</th>
                                            <th className="text-left px-4 py-2.5 font-semibold">Plan</th>
                                            <th className="text-right px-4 py-2.5 font-semibold">Credits</th>
                                            <th className="text-right px-4 py-2.5 font-semibold hidden sm:table-cell">Last Active</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/[0.04]">
                                        {audienceLoading ? (
                                            <tr><td colSpan={4} className="text-center py-8"><Loader2 className="animate-spin inline text-white/30" size={18} /></td></tr>
                                        ) : filteredAudience.length === 0 ? (
                                            <tr><td colSpan={4} className="text-center py-8 text-neutral-600">No users in this segment</td></tr>
                                        ) : (
                                            filteredAudience.slice(0, 100).map(u => (
                                                <tr key={u.id} className="hover:bg-white/[0.02] transition-colors">
                                                    <td className="px-4 py-2.5">
                                                        <div className="text-white/80 font-medium">{u.displayName || u.email.split('@')[0]}</div>
                                                        <div className="text-[11px] text-neutral-600">{u.email}</div>
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                                            colorMap[u.subscriptionStatus === 'creator' ? 'violet' : u.subscriptionStatus === 'starter' ? 'sky' : u.subscriptionStatus === 'pro' ? 'pink' : u.subscriptionStatus === 'studio' ? 'amber' : 'gray']
                                                        }`}>
                                                            {u.subscriptionStatus}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right tabular-nums text-neutral-400">{Math.floor(u.credits)}</td>
                                                    <td className="px-4 py-2.5 text-right text-neutral-600 text-xs hidden sm:table-cell">
                                                        {u.lastActiveDate ? new Date(u.lastActiveDate).toLocaleDateString() : 'Never'}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                                {filteredAudience.length > 100 && (
                                    <div className="text-center py-2 text-xs text-neutral-600 border-t border-white/[0.04]">
                                        Showing 100 of {filteredAudience.length}
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-20 text-center">
                            <div className="w-16 h-16 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
                                <Users className="w-8 h-8 text-neutral-600" />
                            </div>
                            <p className="text-neutral-500 text-sm">Select a segment to view audience and manage campaigns</p>
                        </div>
                    )}
                </div>
            </div>}
        </div>
    );
}
