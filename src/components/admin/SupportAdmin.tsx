'use client';

import { useEffect, useMemo, useState } from 'react';
import { Inbox, Search, Loader2, Send, BookOpen, MessageSquare, Plus, Trash2, Edit, Check, X, AlertCircle, Clock, User as UserIcon, FileText, ChevronLeft, Star, Filter, Sparkles, Wand2 } from 'lucide-react';

type TabKey = 'tickets' | 'kb';
type TicketStatus = 'open' | 'pending' | 'resolved' | 'closed' | 'all';

interface TicketListItem {
    id: string;
    subject: string;
    status: string;
    priority: string;
    category: string;
    createdAt: string;
    lastMessageAt: string;
    tags: string[];
    user: { id: string; email: string; displayName: string | null; avatarUrl: string | null; role: string };
    _count: { messages: number };
}

interface TicketMessage {
    id: string;
    authorId: string;
    authorRole: string;
    authorEmail: string | null;
    body: string;
    isInternal: boolean;
    createdAt: string;
}

interface TicketDetail extends TicketListItem {
    user: TicketListItem['user'] & { credits: number; subscriptionStatus: string; planId: string | null; createdAt: string };
    messages: TicketMessage[];
}

interface KbCategory {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    icon: string | null;
    sortOrder: number;
    isPublished: boolean;
    _count?: { articles: number };
}

interface KbArticle {
    id: string;
    slug: string;
    categoryId: string;
    title: string;
    excerpt: string | null;
    body: string;
    isPublished: boolean;
    isFeatured: boolean;
    viewCount: number;
    helpfulCount: number;
    unhelpfulCount: number;
    tags: string[];
    sortOrder: number;
    updatedAt: string;
    category?: { id: string; name: string; slug: string };
}

export default function SupportAdmin() {
    const [tab, setTab] = useState<TabKey>('tickets');

    return (
        <div className="p-8 max-w-7xl mx-auto">
            <div className="flex items-center gap-2 mb-6 border-b border-white/10">
                <button
                    onClick={() => setTab('tickets')}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition ${tab === 'tickets' ? 'border-purple-500 text-white' : 'border-transparent text-white/60 hover:text-white'}`}
                >
                    <span className="inline-flex items-center gap-2"><Inbox size={16} /> Tickets</span>
                </button>
                <button
                    onClick={() => setTab('kb')}
                    className={`px-4 py-3 text-sm font-medium border-b-2 transition ${tab === 'kb' ? 'border-purple-500 text-white' : 'border-transparent text-white/60 hover:text-white'}`}
                >
                    <span className="inline-flex items-center gap-2"><BookOpen size={16} /> Knowledge Base</span>
                </button>
            </div>

            {tab === 'tickets' && <TicketsPanel />}
            {tab === 'kb' && <KbPanel />}
        </div>
    );
}

// ─────────────────────────────── TICKETS ───────────────────────────────

function TicketsPanel() {
    const [tickets, setTickets] = useState<TicketListItem[]>([]);
    const [counts, setCounts] = useState<Record<string, number>>({});
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState<TicketStatus>('open');
    const [priority, setPriority] = useState<string>('all');
    const [category, setCategory] = useState<string>('all');
    const [q, setQ] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);

    const load = async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (status !== 'all') params.set('status', status);
            if (priority !== 'all') params.set('priority', priority);
            if (category !== 'all') params.set('category', category);
            if (q.trim()) params.set('q', q.trim());
            const res = await fetch(`/api/admin/support/tickets?${params}`);
            const data = await res.json();
            setTickets(data.tickets || []);
            setCounts(data.counts || {});
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, [status, priority, category]);

    useEffect(() => {
        const t = setTimeout(() => load(), 300);
        return () => clearTimeout(t);
    }, [q]);

    if (selectedId) {
        return (
            <TicketDetailView
                id={selectedId}
                onBack={() => { setSelectedId(null); load(); }}
            />
        );
    }

    return (
        <div>
            <div className="flex items-center justify-between mb-6">
                <div>
                    <h2 className="text-2xl font-semibold text-white">Support Tickets</h2>
                    <p className="text-sm text-white/50 mt-1">
                        {counts.open || 0} open · {counts.pending || 0} pending · {counts.resolved || 0} resolved · {counts.closed || 0} closed
                    </p>
                </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-4">
                {(['open', 'pending', 'resolved', 'closed', 'all'] as TicketStatus[]).map(s => (
                    <button
                        key={s}
                        onClick={() => setStatus(s)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize border ${status === s ? 'bg-purple-500/20 border-purple-500/50 text-purple-200' : 'bg-white/5 border-white/10 text-white/60 hover:text-white'}`}
                    >
                        {s} {s !== 'all' && counts[s] ? `(${counts[s]})` : ''}
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-[1fr_auto_auto] gap-2 mb-4">
                <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                    <input
                        value={q}
                        onChange={e => setQ(e.target.value)}
                        placeholder="Search subject or user email…"
                        className="w-full pl-9 pr-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500"
                    />
                </div>
                <select value={priority} onChange={e => setPriority(e.target.value)} className="px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white focus:outline-none">
                    <option value="all">All priority</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low</option>
                </select>
                <select value={category} onChange={e => setCategory(e.target.value)} className="px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white focus:outline-none">
                    <option value="all">All categories</option>
                    <option value="general">General</option>
                    <option value="billing">Billing</option>
                    <option value="bug">Bug</option>
                    <option value="feature">Feature</option>
                    <option value="account">Account</option>
                    <option value="other">Other</option>
                </select>
            </div>

            <div className="rounded-lg border border-white/10 bg-white/[0.02] overflow-hidden">
                {loading ? (
                    <div className="p-10 text-center text-white/50"><Loader2 className="animate-spin mx-auto" size={20} /></div>
                ) : tickets.length === 0 ? (
                    <div className="p-10 text-center">
                        <Inbox size={28} className="text-white/30 mx-auto mb-2" />
                        <p className="text-white/60">No tickets match these filters.</p>
                    </div>
                ) : (
                    <div className="divide-y divide-white/5">
                        {tickets.map(t => (
                            <button
                                key={t.id}
                                onClick={() => setSelectedId(t.id)}
                                className="w-full text-left p-4 hover:bg-white/5 grid grid-cols-[auto_1fr_auto_auto_auto] gap-4 items-center"
                            >
                                <PriorityDot priority={t.priority} />
                                <div className="min-w-0">
                                    <div className="text-white font-medium truncate">{t.subject}</div>
                                    <div className="text-[11px] text-white/50 mt-0.5 flex items-center gap-2">
                                        <UserIcon size={10} /> {t.user.email}
                                        <span>·</span>
                                        <span className="capitalize">{t.category}</span>
                                        <span>·</span>
                                        <MessageSquare size={10} /> {t._count.messages}
                                    </div>
                                </div>
                                <CategoryBadge category={t.category} />
                                <StatusPill status={t.status} />
                                <div className="text-[11px] text-white/50 whitespace-nowrap">
                                    {relTime(t.lastMessageAt)}
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

function TicketDetailView({ id, onBack }: { id: string; onBack: () => void }) {
    const [ticket, setTicket] = useState<TicketDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [reply, setReply] = useState('');
    const [isInternal, setIsInternal] = useState(false);
    const [sending, setSending] = useState(false);
    const [aiLoading, setAiLoading] = useState<'draft' | 'enhance' | null>(null);

    const buildConversationContext = (t: TicketDetail) => {
        const msgs = t.messages
            .filter(m => !m.isInternal)
            .map(m => `[${m.authorRole === 'user' ? 'Customer' : 'Staff'}]: ${m.body}`)
            .join('\n\n');
        return `Subject: ${t.subject}\nCategory: ${t.category}\nPriority: ${t.priority}\nCustomer: ${t.user.displayName || t.user.email} (${t.user.subscriptionStatus} plan, ${Math.floor(t.user.credits)} credits)\n\nConversation:\n${msgs}`;
    };

    const aiDraftReply = async () => {
        if (!ticket) return;
        setAiLoading('draft');
        try {
            const context = buildConversationContext(ticket);
            const res = await fetch('/api/admin/ai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: `You are a friendly, professional support agent for FlyPic, an AI image and video generation platform. Draft a helpful reply to this support ticket. Be concise, empathetic, and solution-oriented. If you don't know the answer, offer to escalate. Do NOT use placeholder brackets like [name] — write the actual response ready to send.\n\n${context}`,
                }),
            });
            if (res.ok) {
                const data = await res.json();
                const text = data.text || data.content || data.choices?.[0]?.message?.content || '';
                if (text) setReply(text.trim());
            }
        } catch (err) {
            console.error('AI draft failed:', err);
        } finally {
            setAiLoading(null);
        }
    };

    const aiEnhanceReply = async () => {
        if (!reply.trim() || !ticket) return;
        setAiLoading('enhance');
        try {
            const res = await fetch('/api/admin/ai', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: `You are a writing assistant for FlyPic support. Improve this support reply to be more professional, empathetic, and clear. Fix grammar and tone. Keep the same meaning and length. Return ONLY the improved text with no preamble.\n\nOriginal reply:\n${reply}`,
                }),
            });
            if (res.ok) {
                const data = await res.json();
                const text = data.text || data.content || data.choices?.[0]?.message?.content || '';
                if (text) setReply(text.trim());
            }
        } catch (err) {
            console.error('AI enhance failed:', err);
        } finally {
            setAiLoading(null);
        }
    };

    const load = async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/support/tickets/${id}`);
            if (res.ok) {
                const data = await res.json();
                setTicket(data.ticket);
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, [id]);

    const sendReply = async (alsoStatus?: string) => {
        if (!reply.trim()) return;
        setSending(true);
        try {
            const res = await fetch(`/api/admin/support/tickets/${id}/reply`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ body: reply, isInternal, status: alsoStatus }),
            });
            if (res.ok) {
                setReply('');
                setIsInternal(false);
                load();
            }
        } finally {
            setSending(false);
        }
    };

    const updateTicket = async (data: any) => {
        await fetch(`/api/admin/support/tickets/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        load();
    };

    const deleteTicket = async () => {
        if (!confirm('Delete this ticket permanently?')) return;
        const res = await fetch(`/api/admin/support/tickets/${id}`, { method: 'DELETE' });
        if (res.ok) onBack();
    };

    if (loading || !ticket) {
        return <div className="p-10 text-center text-white/50"><Loader2 className="animate-spin mx-auto" size={20} /></div>;
    }

    return (
        <div>
            <button onClick={onBack} className="inline-flex items-center gap-2 text-white/60 hover:text-white text-sm mb-4">
                <ChevronLeft size={16} /> Back to tickets
            </button>

            <div className="grid grid-cols-[1fr_300px] gap-6">
                <div>
                    <div className="flex items-start justify-between gap-4 mb-5">
                        <h2 className="text-xl font-semibold text-white flex-1">{ticket.subject}</h2>
                        <button onClick={deleteTicket} className="text-red-400/70 hover:text-red-400 text-xs inline-flex items-center gap-1">
                            <Trash2 size={12} /> Delete
                        </button>
                    </div>

                    <div className="space-y-3 mb-6">
                        {ticket.messages.map(m => (
                            <div
                                key={m.id}
                                className={`p-4 rounded-lg border ${m.isInternal
                                    ? 'bg-amber-500/5 border-amber-500/30'
                                    : m.authorRole === 'staff'
                                        ? 'bg-purple-500/5 border-purple-500/30'
                                        : 'bg-white/5 border-white/10'
                                    }`}
                            >
                                <div className="flex items-center justify-between mb-2">
                                    <div className="text-xs">
                                        <span className={`font-medium ${m.authorRole === 'staff' ? 'text-purple-300' : 'text-white/80'}`}>
                                            {m.authorRole === 'staff' ? 'FlyPic Support' : 'Customer'}
                                        </span>
                                        {m.authorRole !== 'staff' && <span className="text-white/40 ml-2">{m.authorEmail}</span>}
                                        {m.isInternal && <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] uppercase">Internal note</span>}
                                    </div>
                                    <div className="text-[11px] text-white/40">{new Date(m.createdAt).toLocaleString()}</div>
                                </div>
                                <div className="text-sm text-white/85 whitespace-pre-wrap break-words">{m.body}</div>
                            </div>
                        ))}
                    </div>

                    <div className="p-4 rounded-lg border border-white/10 bg-white/[0.02]">
                        <label className="flex items-center gap-2 mb-2 text-xs text-white/70">
                            <input type="checkbox" checked={isInternal} onChange={e => setIsInternal(e.target.checked)} />
                            Internal note (customer won&apos;t see this)
                        </label>
                        <div className="flex items-center gap-2 mb-2">
                            <button
                                onClick={aiDraftReply}
                                disabled={!!aiLoading}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-violet-500/15 border border-violet-500/25 text-violet-300 text-xs font-medium hover:bg-violet-500/25 transition-all disabled:opacity-50"
                            >
                                {aiLoading === 'draft' ? <Loader2 className="animate-spin" size={12} /> : <Sparkles size={12} />}
                                Draft AI Response
                            </button>
                            <button
                                onClick={aiEnhanceReply}
                                disabled={!!aiLoading || !reply.trim()}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500/15 border border-cyan-500/25 text-cyan-300 text-xs font-medium hover:bg-cyan-500/25 transition-all disabled:opacity-50"
                            >
                                {aiLoading === 'enhance' ? <Loader2 className="animate-spin" size={12} /> : <Wand2 size={12} />}
                                Enhance with AI
                            </button>
                        </div>
                        <textarea
                            value={reply}
                            onChange={e => setReply(e.target.value)}
                            rows={4}
                            placeholder={isInternal ? 'Add a private note for staff…' : 'Reply to the customer…'}
                            className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500 resize-none mb-3"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                            <button
                                onClick={() => sendReply()}
                                disabled={sending || !reply.trim()}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-gradient-to-r from-purple-500 to-blue-600 text-white text-sm font-medium disabled:opacity-50"
                            >
                                {sending ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} />}
                                Send {isInternal ? 'note' : 'reply'}
                            </button>
                            {!isInternal && (
                                <>
                                    <button
                                        onClick={() => sendReply('resolved')}
                                        disabled={sending || !reply.trim()}
                                        className="px-3 py-2 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-sm disabled:opacity-50"
                                    >
                                        Send & resolve
                                    </button>
                                    <button
                                        onClick={() => sendReply('closed')}
                                        disabled={sending || !reply.trim()}
                                        className="px-3 py-2 rounded-md bg-white/5 text-white/70 border border-white/10 text-sm disabled:opacity-50"
                                    >
                                        Send & close
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <aside className="space-y-4">
                    <div className="p-4 rounded-lg border border-white/10 bg-white/[0.02]">
                        <div className="text-[11px] uppercase tracking-wide text-white/40 mb-3">Customer</div>
                        <div className="flex items-center gap-3 mb-3">
                            {ticket.user.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={ticket.user.avatarUrl} alt="" className="h-10 w-10 rounded-full" />
                            ) : (
                                <div className="h-10 w-10 rounded-full bg-white/10 flex items-center justify-center text-white/60">
                                    <UserIcon size={16} />
                                </div>
                            )}
                            <div className="min-w-0">
                                <div className="text-sm font-medium text-white truncate">{ticket.user.displayName || ticket.user.email}</div>
                                <div className="text-xs text-white/50 truncate">{ticket.user.email}</div>
                            </div>
                        </div>
                        <div className="text-xs space-y-1 text-white/70">
                            <div>Role: <span className="text-white">{ticket.user.role}</span></div>
                            <div>Plan: <span className="text-white">{ticket.user.planId || ticket.user.subscriptionStatus}</span></div>
                            <div>Credits: <span className="text-white">{ticket.user.credits.toLocaleString()}</span></div>
                            <div>Joined: <span className="text-white">{new Date(ticket.user.createdAt).toLocaleDateString()}</span></div>
                        </div>
                    </div>

                    <div className="p-4 rounded-lg border border-white/10 bg-white/[0.02] space-y-3">
                        <div className="text-[11px] uppercase tracking-wide text-white/40">Ticket</div>
                        <label className="block text-xs">
                            <span className="text-white/60 block mb-1">Status</span>
                            <select
                                value={ticket.status}
                                onChange={e => updateTicket({ status: e.target.value })}
                                className="w-full px-2 py-1.5 rounded-md bg-white/5 border border-white/10 text-sm text-white"
                            >
                                <option value="open">Open</option>
                                <option value="pending">Pending</option>
                                <option value="resolved">Resolved</option>
                                <option value="closed">Closed</option>
                            </select>
                        </label>
                        <label className="block text-xs">
                            <span className="text-white/60 block mb-1">Priority</span>
                            <select
                                value={ticket.priority}
                                onChange={e => updateTicket({ priority: e.target.value })}
                                className="w-full px-2 py-1.5 rounded-md bg-white/5 border border-white/10 text-sm text-white"
                            >
                                <option value="low">Low</option>
                                <option value="normal">Normal</option>
                                <option value="high">High</option>
                                <option value="urgent">Urgent</option>
                            </select>
                        </label>
                        <label className="block text-xs">
                            <span className="text-white/60 block mb-1">Category</span>
                            <select
                                value={ticket.category}
                                onChange={e => updateTicket({ category: e.target.value })}
                                className="w-full px-2 py-1.5 rounded-md bg-white/5 border border-white/10 text-sm text-white"
                            >
                                <option value="general">General</option>
                                <option value="billing">Billing</option>
                                <option value="bug">Bug</option>
                                <option value="feature">Feature</option>
                                <option value="account">Account</option>
                                <option value="other">Other</option>
                            </select>
                        </label>
                        <div className="text-xs text-white/50 pt-2 border-t border-white/5">
                            Opened {new Date(ticket.createdAt).toLocaleString()}
                        </div>
                    </div>
                </aside>
            </div>
        </div>
    );
}

// ─────────────────────────────── KB ───────────────────────────────

function KbPanel() {
    const [categories, setCategories] = useState<KbCategory[]>([]);
    const [articles, setArticles] = useState<KbArticle[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingArticle, setEditingArticle] = useState<KbArticle | null>(null);
    const [creatingArticle, setCreatingArticle] = useState(false);
    const [editingCategory, setEditingCategory] = useState<KbCategory | null>(null);
    const [creatingCategory, setCreatingCategory] = useState(false);

    const loadAll = async () => {
        setLoading(true);
        try {
            const [catRes, artRes] = await Promise.all([
                fetch('/api/admin/support/kb/categories'),
                fetch('/api/admin/support/kb/articles'),
            ]);
            const catData = await catRes.json();
            const artData = await artRes.json();
            setCategories(catData.categories || []);
            setArticles(artData.articles || []);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { loadAll(); }, []);

    const saveCategory = async (cat: Partial<KbCategory>) => {
        const method = cat.id ? 'PATCH' : 'POST';
        const url = cat.id ? `/api/admin/support/kb/categories/${cat.id}` : '/api/admin/support/kb/categories';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cat),
        });
        if (res.ok) {
            setEditingCategory(null);
            setCreatingCategory(false);
            loadAll();
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.error || 'Save failed');
        }
    };

    const deleteCategory = async (id: string) => {
        if (!confirm('Delete this category? All articles in it will also be deleted.')) return;
        await fetch(`/api/admin/support/kb/categories/${id}`, { method: 'DELETE' });
        loadAll();
    };

    const saveArticle = async (art: Partial<KbArticle>) => {
        const method = art.id ? 'PATCH' : 'POST';
        const url = art.id ? `/api/admin/support/kb/articles/${art.id}` : '/api/admin/support/kb/articles';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(art),
        });
        if (res.ok) {
            setEditingArticle(null);
            setCreatingArticle(false);
            loadAll();
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.error || 'Save failed');
        }
    };

    const deleteArticle = async (id: string) => {
        if (!confirm('Delete this article?')) return;
        await fetch(`/api/admin/support/kb/articles/${id}`, { method: 'DELETE' });
        loadAll();
    };

    if (loading) {
        return <div className="p-10 text-center text-white/50"><Loader2 className="animate-spin mx-auto" size={20} /></div>;
    }

    if (editingArticle || creatingArticle) {
        return (
            <ArticleEditor
                initial={editingArticle || {}}
                categories={categories}
                onCancel={() => { setEditingArticle(null); setCreatingArticle(false); }}
                onSave={saveArticle}
            />
        );
    }

    if (editingCategory || creatingCategory) {
        return (
            <CategoryEditor
                initial={editingCategory || {}}
                onCancel={() => { setEditingCategory(null); setCreatingCategory(false); }}
                onSave={saveCategory}
            />
        );
    }

    return (
        <div>
            <div className="flex items-center justify-between mb-6">
                <div>
                    <h2 className="text-2xl font-semibold text-white">Knowledge Base</h2>
                    <p className="text-sm text-white/50 mt-1">{articles.length} articles across {categories.length} categories</p>
                </div>
                <div className="flex gap-2">
                    <button
                        onClick={() => setCreatingCategory(true)}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white hover:bg-white/10"
                    >
                        <Plus size={14} /> Category
                    </button>
                    <button
                        onClick={() => setCreatingArticle(true)}
                        disabled={categories.length === 0}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-md bg-gradient-to-r from-purple-500 to-blue-600 text-white text-sm font-medium disabled:opacity-50"
                    >
                        <Plus size={14} /> Article
                    </button>
                </div>
            </div>

            {categories.length === 0 && (
                <div className="p-6 rounded-lg border border-amber-500/30 bg-amber-500/5 text-amber-200 text-sm mb-6 flex items-start gap-3">
                    <AlertCircle size={16} className="mt-0.5" />
                    <div>
                        <div className="font-medium">Create a category first</div>
                        <div className="text-amber-200/70 text-xs mt-1">Articles belong to a category. Add one before writing articles.</div>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-[260px_1fr] gap-6">
                <aside>
                    <div className="text-[11px] uppercase tracking-wide text-white/40 font-medium mb-2">Categories</div>
                    <div className="space-y-1">
                        {categories.map(cat => (
                            <div key={cat.id} className="group flex items-center gap-2 p-2 rounded-md hover:bg-white/5">
                                <div className="flex-1 min-w-0">
                                    <div className="text-sm text-white truncate">{cat.name}</div>
                                    <div className="text-[11px] text-white/50">{cat._count?.articles || 0} articles {!cat.isPublished && '· hidden'}</div>
                                </div>
                                <button onClick={() => setEditingCategory(cat)} className="opacity-0 group-hover:opacity-100 text-white/60 hover:text-white">
                                    <Edit size={12} />
                                </button>
                                <button onClick={() => deleteCategory(cat.id)} className="opacity-0 group-hover:opacity-100 text-red-400/70 hover:text-red-400">
                                    <Trash2 size={12} />
                                </button>
                            </div>
                        ))}
                    </div>
                </aside>

                <div>
                    <div className="text-[11px] uppercase tracking-wide text-white/40 font-medium mb-2">Articles</div>
                    <div className="rounded-lg border border-white/10 divide-y divide-white/5">
                        {articles.length === 0 ? (
                            <div className="p-10 text-center text-white/50">
                                <FileText size={24} className="mx-auto mb-2 text-white/30" />
                                No articles yet. Create your first one.
                            </div>
                        ) : articles.map(a => (
                            <div key={a.id} className="p-3 flex items-start gap-3 hover:bg-white/[0.02]">
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="text-sm text-white font-medium truncate">{a.title}</span>
                                        {a.isFeatured && <Star size={10} className="text-amber-400 fill-current" />}
                                        {!a.isPublished && <span className="px-1.5 py-0.5 rounded bg-white/10 text-white/60 text-[10px]">Draft</span>}
                                    </div>
                                    <div className="text-[11px] text-white/50 flex items-center gap-2">
                                        <span>{a.category?.name}</span>
                                        <span>·</span>
                                        <span>{a.viewCount} views</span>
                                        <span>·</span>
                                        <span>👍 {a.helpfulCount}</span>
                                        {a.unhelpfulCount > 0 && <><span>·</span><span>👎 {a.unhelpfulCount}</span></>}
                                    </div>
                                </div>
                                <button onClick={() => setEditingArticle(a)} className="text-white/60 hover:text-white p-1.5">
                                    <Edit size={14} />
                                </button>
                                <button onClick={() => deleteArticle(a.id)} className="text-red-400/70 hover:text-red-400 p-1.5">
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}

function CategoryEditor({ initial, onSave, onCancel }: { initial: Partial<KbCategory>; onSave: (c: Partial<KbCategory>) => void; onCancel: () => void }) {
    const [form, setForm] = useState<Partial<KbCategory>>({
        name: '',
        slug: '',
        description: '',
        sortOrder: 0,
        isPublished: true,
        ...initial,
    });
    return (
        <div className="max-w-2xl">
            <button onClick={onCancel} className="inline-flex items-center gap-2 text-white/60 hover:text-white text-sm mb-4">
                <ChevronLeft size={16} /> Cancel
            </button>
            <h2 className="text-xl font-semibold text-white mb-5">{initial.id ? 'Edit category' : 'New category'}</h2>
            <div className="space-y-3">
                <Field label="Name" value={form.name || ''} onChange={v => setForm({ ...form, name: v })} />
                <Field label="Slug" placeholder="auto from name" value={form.slug || ''} onChange={v => setForm({ ...form, slug: v })} />
                <Field label="Description" value={form.description || ''} onChange={v => setForm({ ...form, description: v })} />
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Sort order" type="number" value={String(form.sortOrder || 0)} onChange={v => setForm({ ...form, sortOrder: parseInt(v) || 0 })} />
                    <label className="flex items-end gap-2 text-sm text-white/80 pb-2">
                        <input type="checkbox" checked={form.isPublished ?? true} onChange={e => setForm({ ...form, isPublished: e.target.checked })} />
                        Published
                    </label>
                </div>
                <div className="flex gap-2 pt-3">
                    <button onClick={() => onSave(form)} className="px-4 py-2 rounded-md bg-gradient-to-r from-purple-500 to-blue-600 text-white text-sm font-medium">Save</button>
                    <button onClick={onCancel} className="px-4 py-2 rounded-md bg-white/5 border border-white/10 text-white/70 text-sm">Cancel</button>
                </div>
            </div>
        </div>
    );
}

function ArticleEditor({ initial, categories, onSave, onCancel }: { initial: Partial<KbArticle>; categories: KbCategory[]; onSave: (a: Partial<KbArticle>) => void; onCancel: () => void }) {
    const [form, setForm] = useState<Partial<KbArticle>>({
        title: '',
        slug: '',
        excerpt: '',
        body: '',
        categoryId: categories[0]?.id || '',
        isPublished: true,
        isFeatured: false,
        sortOrder: 0,
        tags: [],
        ...initial,
    });
    const [tagsInput, setTagsInput] = useState((initial.tags || []).join(', '));

    return (
        <div className="max-w-3xl">
            <button onClick={onCancel} className="inline-flex items-center gap-2 text-white/60 hover:text-white text-sm mb-4">
                <ChevronLeft size={16} /> Cancel
            </button>
            <h2 className="text-xl font-semibold text-white mb-5">{initial.id ? 'Edit article' : 'New article'}</h2>
            <div className="space-y-3">
                <div className="grid grid-cols-[1fr_240px] gap-3">
                    <Field label="Title" value={form.title || ''} onChange={v => setForm({ ...form, title: v })} />
                    <label className="block text-xs">
                        <span className="text-white/60 block mb-1">Category</span>
                        <select
                            value={form.categoryId}
                            onChange={e => setForm({ ...form, categoryId: e.target.value })}
                            className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white"
                        >
                            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </label>
                </div>
                <Field label="Slug" placeholder="auto from title" value={form.slug || ''} onChange={v => setForm({ ...form, slug: v })} />
                <Field label="Excerpt" value={form.excerpt || ''} onChange={v => setForm({ ...form, excerpt: v })} />
                <label className="block text-xs">
                    <span className="text-white/60 block mb-1">Body (markdown)</span>
                    <textarea
                        value={form.body || ''}
                        onChange={e => setForm({ ...form, body: e.target.value })}
                        rows={14}
                        className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500 font-mono resize-y"
                        placeholder="Write the article body here…"
                    />
                </label>
                <Field label="Tags (comma-separated)" value={tagsInput} onChange={v => { setTagsInput(v); setForm({ ...form, tags: v.split(',').map(t => t.trim()).filter(Boolean) }); }} />
                <div className="grid grid-cols-3 gap-3">
                    <Field label="Sort order" type="number" value={String(form.sortOrder || 0)} onChange={v => setForm({ ...form, sortOrder: parseInt(v) || 0 })} />
                    <label className="flex items-end gap-2 text-sm text-white/80 pb-2">
                        <input type="checkbox" checked={form.isPublished ?? true} onChange={e => setForm({ ...form, isPublished: e.target.checked })} />
                        Published
                    </label>
                    <label className="flex items-end gap-2 text-sm text-white/80 pb-2">
                        <input type="checkbox" checked={form.isFeatured ?? false} onChange={e => setForm({ ...form, isFeatured: e.target.checked })} />
                        Featured
                    </label>
                </div>
                <div className="flex gap-2 pt-3">
                    <button onClick={() => onSave(form)} className="px-4 py-2 rounded-md bg-gradient-to-r from-purple-500 to-blue-600 text-white text-sm font-medium">Save article</button>
                    <button onClick={onCancel} className="px-4 py-2 rounded-md bg-white/5 border border-white/10 text-white/70 text-sm">Cancel</button>
                </div>
            </div>
        </div>
    );
}

function Field({ label, value, onChange, type = 'text', placeholder }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string }) {
    return (
        <label className="block text-xs">
            <span className="text-white/60 block mb-1">{label}</span>
            <input
                type={type}
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500"
            />
        </label>
    );
}

// ─────────────────────────────── Helpers ───────────────────────────────

function PriorityDot({ priority }: { priority: string }) {
    const colors: Record<string, string> = {
        urgent: 'bg-red-500',
        high: 'bg-orange-500',
        normal: 'bg-blue-500',
        low: 'bg-white/30',
    };
    return <div className={`h-2 w-2 rounded-full ${colors[priority] || colors.normal}`} title={priority} />;
}

function StatusPill({ status }: { status: string }) {
    const styles: Record<string, string> = {
        open: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
        pending: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
        resolved: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
        closed: 'bg-white/10 text-white/60 border-white/20',
    };
    return (
        <span className={`px-2 py-0.5 text-[10px] uppercase tracking-wide rounded-full border ${styles[status] || styles.open}`}>
            {status}
        </span>
    );
}

function CategoryBadge({ category }: { category: string }) {
    return (
        <span className="px-2 py-0.5 text-[10px] uppercase tracking-wide rounded-md bg-white/5 border border-white/10 text-white/70">
            {category}
        </span>
    );
}

function relTime(iso: string) {
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d ago`;
    return new Date(iso).toLocaleDateString();
}
