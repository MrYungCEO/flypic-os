'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { HelpCircle, X, Search, MessageSquarePlus, BookOpen, ArrowLeft, Send, Bug, Lightbulb, MessageCircle, CheckCircle2, Loader2, Clock, Inbox } from 'lucide-react';

type View = 'home' | 'kb' | 'article' | 'new' | 'tickets' | 'ticket' | 'feedback';
type Category = 'general' | 'billing' | 'bug' | 'feature' | 'account' | 'other';
type Priority = 'low' | 'normal' | 'high' | 'urgent';

interface KbCategory { id: string; slug: string; name: string; description?: string | null; icon?: string | null; _count?: { articles: number } }
interface KbArticleSummary { id: string; slug: string; title: string; excerpt?: string | null; categoryId: string; isFeatured: boolean; tags: string[] }
interface KbArticle extends KbArticleSummary { body: string; category: KbCategory; helpfulCount: number; unhelpfulCount: number }
interface Ticket { id: string; subject: string; status: string; priority: string; category: string; createdAt: string; lastMessageAt: string; _count?: { messages: number } }
interface TicketMessage { id: string; authorRole: string; authorEmail?: string | null; body: string; createdAt: string; isInternal?: boolean }
interface TicketFull extends Ticket { messages: TicketMessage[] }

interface SupportWidgetProps {
    /** When set, parent controls open state. The floating toggle button is hidden
     *  in that case — use `onOpenChange(false)` to close from inside the panel. */
    externalOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** Hide the default floating toggle even when uncontrolled (e.g. another UI
     *  element owns the launcher). */
    hideLauncher?: boolean;
}

export default function SupportWidget(props: SupportWidgetProps = {}) {
    const { isSignedIn, user } = useUser();
    const [internalOpen, setInternalOpen] = useState(false);
    const isControlled = typeof props.externalOpen === 'boolean';
    const open = isControlled ? (props.externalOpen as boolean) : internalOpen;
    const setOpen: React.Dispatch<React.SetStateAction<boolean>> = (next) => {
        const resolved = typeof next === 'function' ? (next as (v: boolean) => boolean)(open) : next;
        if (!isControlled) setInternalOpen(resolved);
        props.onOpenChange?.(resolved);
    };
    const hideLauncher = props.hideLauncher || isControlled;
    const [view, setView] = useState<View>('home');
    const [search, setSearch] = useState('');
    const [kbLoading, setKbLoading] = useState(false);
    const [categories, setCategories] = useState<KbCategory[]>([]);
    const [articles, setArticles] = useState<KbArticleSummary[]>([]);
    const [currentArticle, setCurrentArticle] = useState<KbArticle | null>(null);
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [currentTicket, setCurrentTicket] = useState<TicketFull | null>(null);
    const [ticketsLoading, setTicketsLoading] = useState(false);
    const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

    // New ticket form
    const [formSubject, setFormSubject] = useState('');
    const [formMessage, setFormMessage] = useState('');
    const [formCategory, setFormCategory] = useState<Category>('general');
    const [formPriority, setFormPriority] = useState<Priority>('normal');
    const [submitting, setSubmitting] = useState(false);

    // Quick feedback
    const [fbKind, setFbKind] = useState<'bug' | 'feedback' | 'feature'>('feedback');
    const [fbMessage, setFbMessage] = useState('');
    const [fbSent, setFbSent] = useState(false);

    // Reply form on ticket view
    const [reply, setReply] = useState('');

    const loadKb = async (q?: string) => {
        setKbLoading(true);
        try {
            const url = q ? `/api/support/kb?q=${encodeURIComponent(q)}` : '/api/support/kb';
            const res = await fetch(url);
            const data = await res.json();
            setCategories(data.categories || []);
            setArticles(data.articles || []);
        } finally {
            setKbLoading(false);
        }
    };

    const loadArticle = async (slug: string) => {
        setKbLoading(true);
        try {
            const res = await fetch(`/api/support/kb/${slug}`);
            if (!res.ok) throw new Error('Not found');
            const data = await res.json();
            setCurrentArticle(data.article);
            setView('article');
        } catch {
            setCurrentArticle(null);
        } finally {
            setKbLoading(false);
        }
    };

    const loadTickets = async () => {
        setTicketsLoading(true);
        try {
            const res = await fetch('/api/support/tickets');
            if (res.ok) {
                const data = await res.json();
                setTickets(data.tickets || []);
            }
        } finally {
            setTicketsLoading(false);
        }
    };

    const loadTicket = async (id: string) => {
        const res = await fetch(`/api/support/tickets/${id}`);
        if (res.ok) {
            const data = await res.json();
            setCurrentTicket(data.ticket);
            setView('ticket');
        }
    };

    // Open widget -> load KB
    useEffect(() => {
        if (open && categories.length === 0 && !kbLoading) {
            loadKb();
        }
    }, [open]);

    // Search debounce
    useEffect(() => {
        if (view !== 'kb' && view !== 'home') return;
        if (searchDebounce.current) clearTimeout(searchDebounce.current);
        searchDebounce.current = setTimeout(() => {
            loadKb(search || undefined);
        }, 250);
    }, [search]);

    const submitTicket = async () => {
        if (!formSubject.trim() || !formMessage.trim()) return;
        setSubmitting(true);
        try {
            const res = await fetch('/api/support/tickets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subject: formSubject, message: formMessage, category: formCategory, priority: formPriority }),
            });
            if (res.ok) {
                const data = await res.json();
                setFormSubject('');
                setFormMessage('');
                setFormCategory('general');
                setFormPriority('normal');
                setCurrentTicket({ ...data.ticket, messages: data.ticket.messages || [] });
                setView('ticket');
                loadTickets();
            } else {
                const err = await res.json().catch(() => ({}));
                alert(err.error || 'Failed to create ticket');
            }
        } finally {
            setSubmitting(false);
        }
    };

    const submitFeedback = async () => {
        if (!fbMessage.trim()) return;
        setSubmitting(true);
        try {
            const res = await fetch('/api/support/feedback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    kind: fbKind,
                    message: fbMessage,
                    page: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '',
                    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
                }),
            });
            if (res.ok) {
                setFbSent(true);
                setFbMessage('');
                setTimeout(() => setFbSent(false), 3000);
                loadTickets();
            }
        } finally {
            setSubmitting(false);
        }
    };

    const sendReply = async () => {
        if (!reply.trim() || !currentTicket) return;
        setSubmitting(true);
        try {
            const res = await fetch(`/api/support/tickets/${currentTicket.id}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ body: reply }),
            });
            if (res.ok) {
                setReply('');
                loadTicket(currentTicket.id);
            }
        } finally {
            setSubmitting(false);
        }
    };

    const voteArticle = async (helpful: boolean) => {
        if (!currentArticle) return;
        await fetch(`/api/support/kb/${currentArticle.slug}/helpful`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ helpful }),
        });
        setCurrentArticle({
            ...currentArticle,
            helpfulCount: helpful ? currentArticle.helpfulCount + 1 : currentArticle.helpfulCount,
            unhelpfulCount: !helpful ? currentArticle.unhelpfulCount + 1 : currentArticle.unhelpfulCount,
        });
    };

    const featuredArticles = useMemo(() => articles.filter(a => a.isFeatured).slice(0, 5), [articles]);

    const openTicketCount = tickets.filter(t => t.status === 'open' || t.status === 'pending').length;

    if (!isSignedIn) return null;

    return (
        <>
            {/* Floating toggle button (only when uncontrolled) */}
            {!hideLauncher && (
                <button
                    onClick={() => setOpen((o) => !o)}
                    className="fixed bottom-5 right-5 z-[60] h-14 w-14 rounded-full bg-gradient-to-br from-purple-500 to-blue-600 shadow-xl shadow-purple-900/40 flex items-center justify-center text-white hover:scale-105 transition-transform"
                    aria-label="Open help"
                >
                    {open ? <X size={22} /> : <HelpCircle size={24} />}
                    {!open && openTicketCount > 0 && (
                        <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full h-5 min-w-5 px-1 flex items-center justify-center">
                            {openTicketCount}
                        </span>
                    )}
                </button>
            )}

            {/* Panel */}
            {open && (
                <div className="fixed bottom-24 right-5 z-[60] w-[380px] max-w-[calc(100vw-2rem)] h-[600px] max-h-[calc(100vh-6rem)] rounded-2xl bg-[#0e0e12] border border-white/10 shadow-2xl shadow-black/60 flex flex-col overflow-hidden">
                    {/* Header */}
                    <div className="relative bg-gradient-to-br from-purple-600/30 via-blue-600/20 to-transparent p-4 border-b border-white/10">
                        <div className="flex items-center gap-2">
                            {view !== 'home' && (
                                <button
                                    onClick={() => {
                                        if (view === 'article') setView('kb');
                                        else if (view === 'ticket') setView('tickets');
                                        else setView('home');
                                    }}
                                    className="text-white/70 hover:text-white"
                                    aria-label="Back"
                                >
                                    <ArrowLeft size={18} />
                                </button>
                            )}
                            <div className="flex-1">
                                <h3 className="font-semibold text-white">
                                    {view === 'home' && `Hi ${user?.firstName || 'there'}, how can we help?`}
                                    {view === 'kb' && 'Knowledge Base'}
                                    {view === 'article' && (currentArticle?.title || 'Article')}
                                    {view === 'new' && 'Contact Support'}
                                    {view === 'tickets' && 'My Tickets'}
                                    {view === 'ticket' && (currentTicket?.subject || 'Ticket')}
                                    {view === 'feedback' && 'Send Feedback'}
                                </h3>
                                {view === 'home' && <p className="text-xs text-white/60 mt-1">We reply in under 24h on weekdays</p>}
                            </div>
                        </div>
                    </div>

                    {/* Body */}
                    <div className="flex-1 overflow-y-auto">
                        {view === 'home' && (
                            <div className="p-4 space-y-4">
                                <div className="relative">
                                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                                    <input
                                        value={search}
                                        onChange={e => setSearch(e.target.value)}
                                        placeholder="Search for answers…"
                                        className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500"
                                        onFocus={() => setView('kb')}
                                    />
                                </div>

                                {featuredArticles.length > 0 && (
                                    <div>
                                        <p className="text-[11px] uppercase tracking-wide text-white/40 font-medium mb-2">Featured</p>
                                        <div className="space-y-1.5">
                                            {featuredArticles.map(a => (
                                                <button
                                                    key={a.id}
                                                    onClick={() => loadArticle(a.slug)}
                                                    className="w-full text-left p-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-sm text-white"
                                                >
                                                    {a.title}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        onClick={() => setView('kb')}
                                        className="p-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-left"
                                    >
                                        <BookOpen size={18} className="text-purple-400 mb-1.5" />
                                        <div className="text-sm text-white font-medium">Browse help</div>
                                        <div className="text-[11px] text-white/50">Articles & guides</div>
                                    </button>
                                    <button
                                        onClick={() => { setView('new'); }}
                                        className="p-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-left"
                                    >
                                        <MessageSquarePlus size={18} className="text-blue-400 mb-1.5" />
                                        <div className="text-sm text-white font-medium">Contact us</div>
                                        <div className="text-[11px] text-white/50">Open a ticket</div>
                                    </button>
                                    <button
                                        onClick={() => { setView('feedback'); setFbSent(false); }}
                                        className="p-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-left"
                                    >
                                        <Bug size={18} className="text-orange-400 mb-1.5" />
                                        <div className="text-sm text-white font-medium">Report a bug</div>
                                        <div className="text-[11px] text-white/50">Quick feedback</div>
                                    </button>
                                    <button
                                        onClick={() => { setView('tickets'); loadTickets(); }}
                                        className="p-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-left relative"
                                    >
                                        <Inbox size={18} className="text-emerald-400 mb-1.5" />
                                        <div className="text-sm text-white font-medium">My tickets</div>
                                        <div className="text-[11px] text-white/50">View conversations</div>
                                        {openTicketCount > 0 && (
                                            <span className="absolute top-2 right-2 bg-red-500 text-white text-[10px] font-bold rounded-full h-4 min-w-4 px-1">
                                                {openTicketCount}
                                            </span>
                                        )}
                                    </button>
                                </div>
                            </div>
                        )}

                        {view === 'kb' && (
                            <div className="p-4 space-y-4">
                                <div className="relative">
                                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                                    <input
                                        value={search}
                                        onChange={e => setSearch(e.target.value)}
                                        placeholder="Search articles…"
                                        className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500"
                                        autoFocus
                                    />
                                </div>

                                {kbLoading && <div className="text-center py-4 text-white/50 text-sm"><Loader2 className="animate-spin mx-auto" size={18} /></div>}

                                {!kbLoading && articles.length === 0 && (
                                    <div className="text-center py-10">
                                        <p className="text-white/50 text-sm mb-2">No articles found</p>
                                        <button onClick={() => setView('new')} className="text-purple-400 text-sm hover:text-purple-300">Can&apos;t find an answer? Open a ticket →</button>
                                    </div>
                                )}

                                {!search && categories.length > 0 && (
                                    <div className="space-y-3">
                                        {categories.map(cat => {
                                            const catArticles = articles.filter(a => a.categoryId === cat.id);
                                            if (catArticles.length === 0) return null;
                                            return (
                                                <div key={cat.id}>
                                                    <p className="text-[11px] uppercase tracking-wide text-white/40 font-medium mb-1.5">{cat.name}</p>
                                                    <div className="space-y-1">
                                                        {catArticles.map(a => (
                                                            <button
                                                                key={a.id}
                                                                onClick={() => loadArticle(a.slug)}
                                                                className="w-full text-left p-2.5 rounded-md hover:bg-white/5 text-sm text-white/90"
                                                            >
                                                                {a.title}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                {search && articles.length > 0 && (
                                    <div className="space-y-1">
                                        {articles.map(a => (
                                            <button
                                                key={a.id}
                                                onClick={() => loadArticle(a.slug)}
                                                className="w-full text-left p-2.5 rounded-md hover:bg-white/5 text-sm text-white/90"
                                            >
                                                <div className="font-medium text-white">{a.title}</div>
                                                {a.excerpt && <div className="text-xs text-white/50 mt-0.5 line-clamp-2">{a.excerpt}</div>}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {view === 'article' && currentArticle && (
                            <div className="p-4 space-y-4">
                                <div className="text-[11px] uppercase text-purple-400 tracking-wide font-medium">
                                    {currentArticle.category?.name}
                                </div>
                                <h2 className="text-lg font-semibold text-white">{currentArticle.title}</h2>
                                <div className="prose prose-sm prose-invert max-w-none text-sm text-white/80 whitespace-pre-wrap leading-relaxed">
                                    {currentArticle.body}
                                </div>
                                <div className="pt-3 border-t border-white/10">
                                    <p className="text-xs text-white/50 mb-2">Was this helpful?</p>
                                    <div className="flex gap-2">
                                        <button onClick={() => voteArticle(true)} className="flex-1 px-3 py-2 rounded-md bg-white/5 hover:bg-emerald-500/20 hover:text-emerald-400 border border-white/10 text-sm">👍 Yes</button>
                                        <button onClick={() => voteArticle(false)} className="flex-1 px-3 py-2 rounded-md bg-white/5 hover:bg-red-500/20 hover:text-red-400 border border-white/10 text-sm">👎 No</button>
                                    </div>
                                    <button onClick={() => setView('new')} className="w-full mt-3 text-purple-400 text-sm hover:text-purple-300">Still need help? Contact us →</button>
                                </div>
                            </div>
                        )}

                        {view === 'new' && (
                            <div className="p-4 space-y-3">
                                <div className="grid grid-cols-2 gap-2">
                                    <label className="text-xs">
                                        <span className="text-white/50 mb-1 block">Category</span>
                                        <select value={formCategory} onChange={e => setFormCategory(e.target.value as Category)} className="w-full px-2 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500">
                                            <option value="general">General</option>
                                            <option value="billing">Billing</option>
                                            <option value="bug">Bug report</option>
                                            <option value="feature">Feature request</option>
                                            <option value="account">Account</option>
                                            <option value="other">Other</option>
                                        </select>
                                    </label>
                                    <label className="text-xs">
                                        <span className="text-white/50 mb-1 block">Priority</span>
                                        <select value={formPriority} onChange={e => setFormPriority(e.target.value as Priority)} className="w-full px-2 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500">
                                            <option value="low">Low</option>
                                            <option value="normal">Normal</option>
                                            <option value="high">High</option>
                                            <option value="urgent">Urgent</option>
                                        </select>
                                    </label>
                                </div>
                                <label className="text-xs block">
                                    <span className="text-white/50 mb-1 block">Subject</span>
                                    <input
                                        value={formSubject}
                                        onChange={e => setFormSubject(e.target.value)}
                                        placeholder="Short summary"
                                        className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500"
                                    />
                                </label>
                                <label className="text-xs block">
                                    <span className="text-white/50 mb-1 block">Message</span>
                                    <textarea
                                        value={formMessage}
                                        onChange={e => setFormMessage(e.target.value)}
                                        rows={6}
                                        placeholder="Tell us what's happening — include steps, URLs, or screenshots if helpful."
                                        className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500 resize-none"
                                    />
                                </label>
                                <button
                                    onClick={submitTicket}
                                    disabled={submitting || !formSubject.trim() || !formMessage.trim()}
                                    className="w-full px-4 py-2.5 rounded-md bg-gradient-to-r from-purple-500 to-blue-600 text-white text-sm font-medium disabled:opacity-50"
                                >
                                    {submitting ? <Loader2 className="animate-spin mx-auto" size={16} /> : 'Send ticket'}
                                </button>
                            </div>
                        )}

                        {view === 'feedback' && (
                            <div className="p-4 space-y-3">
                                {fbSent ? (
                                    <div className="text-center py-8">
                                        <CheckCircle2 size={40} className="text-emerald-400 mx-auto mb-3" />
                                        <p className="text-white font-medium">Thanks for the feedback!</p>
                                        <p className="text-white/50 text-sm mt-1">We&apos;ll review it shortly.</p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="grid grid-cols-3 gap-2">
                                            <button onClick={() => setFbKind('bug')} className={`p-3 rounded-lg border text-center ${fbKind === 'bug' ? 'bg-orange-500/20 border-orange-500/50 text-orange-300' : 'bg-white/5 border-white/10 text-white/70'}`}>
                                                <Bug size={18} className="mx-auto mb-1" />
                                                <div className="text-xs font-medium">Bug</div>
                                            </button>
                                            <button onClick={() => setFbKind('feedback')} className={`p-3 rounded-lg border text-center ${fbKind === 'feedback' ? 'bg-blue-500/20 border-blue-500/50 text-blue-300' : 'bg-white/5 border-white/10 text-white/70'}`}>
                                                <MessageCircle size={18} className="mx-auto mb-1" />
                                                <div className="text-xs font-medium">Feedback</div>
                                            </button>
                                            <button onClick={() => setFbKind('feature')} className={`p-3 rounded-lg border text-center ${fbKind === 'feature' ? 'bg-purple-500/20 border-purple-500/50 text-purple-300' : 'bg-white/5 border-white/10 text-white/70'}`}>
                                                <Lightbulb size={18} className="mx-auto mb-1" />
                                                <div className="text-xs font-medium">Idea</div>
                                            </button>
                                        </div>
                                        <textarea
                                            value={fbMessage}
                                            onChange={e => setFbMessage(e.target.value)}
                                            rows={6}
                                            placeholder={fbKind === 'bug' ? 'What went wrong? What did you expect?' : fbKind === 'feature' ? 'What would you love to see?' : 'Tell us what you think…'}
                                            className="w-full px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500 resize-none"
                                        />
                                        <div className="text-[11px] text-white/40">
                                            We include your current page and browser automatically.
                                        </div>
                                        <button
                                            onClick={submitFeedback}
                                            disabled={submitting || !fbMessage.trim()}
                                            className="w-full px-4 py-2.5 rounded-md bg-gradient-to-r from-purple-500 to-blue-600 text-white text-sm font-medium disabled:opacity-50"
                                        >
                                            {submitting ? <Loader2 className="animate-spin mx-auto" size={16} /> : 'Send'}
                                        </button>
                                    </>
                                )}
                            </div>
                        )}

                        {view === 'tickets' && (
                            <div className="p-2">
                                {ticketsLoading && <div className="text-center py-6 text-white/50"><Loader2 className="animate-spin mx-auto" size={18} /></div>}
                                {!ticketsLoading && tickets.length === 0 && (
                                    <div className="text-center py-10 px-4">
                                        <Inbox size={32} className="text-white/30 mx-auto mb-2" />
                                        <p className="text-white/60 text-sm mb-3">No tickets yet</p>
                                        <button onClick={() => setView('new')} className="text-purple-400 text-sm hover:text-purple-300">Contact us →</button>
                                    </div>
                                )}
                                {!ticketsLoading && tickets.map(t => (
                                    <button
                                        key={t.id}
                                        onClick={() => loadTicket(t.id)}
                                        className="w-full text-left p-3 rounded-lg hover:bg-white/5 border-b border-white/5"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm text-white font-medium truncate">{t.subject}</div>
                                                <div className="flex items-center gap-2 mt-1 text-[11px] text-white/50">
                                                    <Clock size={10} />
                                                    <span>{new Date(t.lastMessageAt).toLocaleDateString()}</span>
                                                    <span>•</span>
                                                    <span>{t._count?.messages || 0} msg</span>
                                                </div>
                                            </div>
                                            <StatusPill status={t.status} />
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}

                        {view === 'ticket' && currentTicket && (
                            <div className="flex flex-col h-full">
                                <div className="flex items-center justify-between px-4 py-2 border-b border-white/5 bg-white/[0.02]">
                                    <div className="text-[11px] text-white/50 uppercase tracking-wide">
                                        {currentTicket.category} · {currentTicket.priority}
                                    </div>
                                    <StatusPill status={currentTicket.status} />
                                </div>
                                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                                    {currentTicket.messages.filter(m => !m.isInternal).map(m => (
                                        <div key={m.id} className={`flex ${m.authorRole === 'user' ? 'justify-end' : 'justify-start'}`}>
                                            <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${m.authorRole === 'user' ? 'bg-gradient-to-br from-purple-600 to-blue-600 text-white' : 'bg-white/10 text-white/90'}`}>
                                                <div className="whitespace-pre-wrap break-words">{m.body}</div>
                                                <div className="text-[10px] opacity-60 mt-1">
                                                    {m.authorRole === 'staff' && <span className="font-medium">FlyPic Support · </span>}
                                                    {new Date(m.createdAt).toLocaleString()}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {currentTicket.status !== 'closed' && (
                                    <div className="border-t border-white/10 p-3 bg-[#0a0a0e]">
                                        <div className="flex items-end gap-2">
                                            <textarea
                                                value={reply}
                                                onChange={e => setReply(e.target.value)}
                                                rows={2}
                                                placeholder="Reply…"
                                                className="flex-1 px-3 py-2 rounded-md bg-white/5 border border-white/10 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500 resize-none"
                                            />
                                            <button
                                                onClick={sendReply}
                                                disabled={submitting || !reply.trim()}
                                                className="h-10 w-10 rounded-md bg-gradient-to-br from-purple-500 to-blue-600 flex items-center justify-center text-white disabled:opacity-50"
                                            >
                                                {submitting ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    {view !== 'ticket' && (
                        <div className="px-4 py-2 border-t border-white/10 bg-white/[0.02]">
                            <div className="flex items-center justify-around text-[11px] text-white/50">
                                <button onClick={() => setView('home')} className={`px-2 py-1 ${view === 'home' ? 'text-white' : ''}`}>Home</button>
                                <button onClick={() => { setView('kb'); }} className={`px-2 py-1 ${view === 'kb' ? 'text-white' : ''}`}>Help</button>
                                <button onClick={() => { setView('tickets'); loadTickets(); }} className={`px-2 py-1 ${view === 'tickets' ? 'text-white' : ''}`}>Tickets</button>
                                <button onClick={() => setView('new')} className={`px-2 py-1 ${view === 'new' ? 'text-white' : ''}`}>Contact</button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </>
    );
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
