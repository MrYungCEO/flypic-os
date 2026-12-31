'use client';

/**
 * /mcp install page.
 *
 * Steps the user moves through:
 *   1. Mint an API token (shown plaintext exactly once)
 *   2. Pick a token + copy a paste-ready snippet for their AI client
 *   3. Hit "Test connection" to confirm the install works before they
 *      configure anything
 *
 * Everything is rendered with the existing Tailwind tokens used elsewhere in
 * the studio (#050505 background, white/[0.02] cards, purple/pink gradient
 * accents, glassmorphic panels) — no new design system is introduced.
 */

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useFeature } from '@/hooks/useFeature';
import { FeatureUpgradeHost } from '@/components/plans/FeatureUpgradeModal';
import Link from 'next/link';
import {
    Plug, Sparkles, Copy, Check, Eye, EyeOff, Trash2, AlertTriangle,
    KeyRound, Terminal, Wand2, Zap, ShieldCheck, ExternalLink,
    Loader2, ChevronDown, ChevronRight, BookOpen,
} from 'lucide-react';
import { createApiToken, listApiTokens, revokeApiToken, type ApiTokenSummary } from './actions';

interface Props {
    initialTokens: ApiTokenSummary[];
    mcpUrl: string;
}

type ClientId = 'claude-desktop' | 'cursor' | 'cline' | 'windsurf' | 'chatgpt' | 'generic';

const CLIENTS: Array<{
    id: ClientId;
    label: string;
    icon: string;
    blurb: string;
}> = [
    { id: 'claude-desktop', label: 'Claude Desktop', icon: '🤖', blurb: 'Add to claude_desktop_config.json' },
    { id: 'cursor',         label: 'Cursor',         icon: '⌨️', blurb: 'Add to ~/.cursor/mcp.json' },
    { id: 'cline',          label: 'Cline / Roo',    icon: '🧑‍💻', blurb: 'VS Code settings.json' },
    { id: 'windsurf',       label: 'Windsurf',       icon: '🌊', blurb: 'Add to mcp_config.json' },
    { id: 'chatgpt',        label: 'ChatGPT',        icon: '💬', blurb: 'Custom Connectors (Pro+)' },
    { id: 'generic',        label: 'Other / Generic', icon: '🔌', blurb: 'Raw endpoint + headers' },
];

export function McpInstallClient({ initialTokens, mcpUrl }: Props) {
    const [tokens, setTokens] = useState<ApiTokenSummary[]>(initialTokens);
    const [tokenName, setTokenName] = useState('');
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);
    const [freshToken, setFreshToken] = useState<{ id: string; plaintext: string } | null>(null);
    const [showFresh, setShowFresh] = useState(true);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [selectedTokenId, setSelectedTokenId] = useState<string | null>(initialTokens[0]?.id ?? null);
    const [activeClient, setActiveClient] = useState<ClientId>('claude-desktop');
    const [, startTransition] = useTransition();
    // MCP / API tokens are a plan feature — prompt to upgrade when locked.
    const mcpFeature = useFeature('mcp');

    // ── Token actions ────────────────────────────────────────────
    const onCreate = useCallback(async () => {
        setCreateError(null);
        if (!mcpFeature.requireFeature()) return;
        setCreating(true);
        try {
            const r = await createApiToken(tokenName);
            setFreshToken({ id: r.summary.id, plaintext: r.token });
            setShowFresh(true);
            setTokenName('');
            const refreshed = await listApiTokens();
            setTokens(refreshed);
            setSelectedTokenId(r.summary.id);
        } catch (e: unknown) {
            // Server actions hide error text in production, so check the plan directly.
            if (!mcpFeature.requireFeature()) {
                setCreateError('MCP & API access needs the Pro plan.');
                return;
            }
            setCreateError(e instanceof Error ? e.message : 'Failed to create token');
        } finally {
            setCreating(false);
        }
    }, [tokenName, mcpFeature]);

    const onRevoke = useCallback(async (id: string) => {
        if (!confirm('Revoke this token? Any AI client using it will stop working immediately.')) return;
        startTransition(async () => {
            await revokeApiToken(id);
            const refreshed = await listApiTokens();
            setTokens(refreshed);
            if (selectedTokenId === id) setSelectedTokenId(refreshed[0]?.id ?? null);
            if (freshToken?.id === id) setFreshToken(null);
        });
    }, [freshToken?.id, selectedTokenId]);

    const copy = useCallback((text: string, key: string) => {
        navigator.clipboard.writeText(text).then(() => {
            setCopiedKey(key);
            setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1500);
        });
    }, []);

    // ── Snippet building ─────────────────────────────────────────
    /**
     * Which token to embed in install snippets. Defaults to the freshly-minted
     * one (since the user almost certainly just created it), then falls back
     * to whatever they've selected from the dropdown, then to a placeholder.
     */
    const snippetToken = useMemo(() => {
        if (freshToken && selectedTokenId === freshToken.id) return freshToken.plaintext;
        return ['fp_live', 'paste_your_token_here'].join('_');
    }, [freshToken, selectedTokenId]);

    const snippet = useMemo(
        () => buildSnippet(activeClient, mcpUrl, snippetToken),
        [activeClient, mcpUrl, snippetToken],
    );

    return (
        <>
        <FeatureUpgradeHost />
        <div className="min-h-screen bg-[#050505] text-white">
            {/* Ambient background — matches the rest of the studio */}
            <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] rounded-full bg-purple-900/10 blur-[150px]" />
                <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] rounded-full bg-pink-900/10 blur-[150px]" />
            </div>

            <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-14 space-y-12">
                {/* Top bar */}
                <div className="flex items-center justify-between gap-4">
                    <Link
                        href="/app"
                        className="text-sm text-neutral-500 hover:text-neutral-300 transition-colors"
                    >
                        ← Back to studio
                    </Link>
                    <Link
                        href="/mcp/docs"
                        className="inline-flex items-center gap-1.5 text-sm text-neutral-400 hover:text-white transition-colors"
                    >
                        <BookOpen className="w-4 h-4" />
                        Tool reference
                    </Link>
                </div>

                {/* ─── Hero ─────────────────────────────────────────── */}
                <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-purple-500/20 via-pink-500/10 to-transparent p-8 sm:p-10">
                    <div className="absolute top-0 right-0 w-80 h-80 bg-purple-500/30 rounded-full blur-[120px] pointer-events-none" />
                    <div className="absolute bottom-0 left-0 w-64 h-64 bg-pink-500/20 rounded-full blur-[100px] pointer-events-none" />
                    <div className="relative">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 mb-5">
                            <Plug className="w-3.5 h-3.5 text-purple-400" />
                            <span className="text-xs font-semibold tracking-wider uppercase text-purple-300">Model Context Protocol</span>
                        </div>
                        <h1 className="text-3xl sm:text-5xl font-bold mb-4 leading-tight">
                            Connect Flypic to{' '}
                            <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-amber-400 bg-clip-text text-transparent">
                                your AI
                            </span>
                        </h1>
                        <p className="text-neutral-300 text-base sm:text-lg max-w-2xl">
                            Generate images, run workflows, and browse your history from Claude, Cursor, ChatGPT, or any
                            MCP-compatible AI — using your Flypic account, credits, and saved assets.
                        </p>
                        <div className="mt-6 flex flex-wrap items-center gap-2">
                            {CLIENTS.map((c) => (
                                <span
                                    key={c.id}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.06] text-xs text-neutral-400"
                                >
                                    <span aria-hidden>{c.icon}</span>
                                    {c.label}
                                </span>
                            ))}
                        </div>
                    </div>
                </section>

                {/* ─── Step 1: create token ──────────────────────────── */}
                <Step number={1} title="Create your API token" icon={<KeyRound className="w-5 h-5" />}>
                    <div className="space-y-4">
                        <div className="flex flex-col sm:flex-row gap-3">
                            <input
                                value={tokenName}
                                onChange={(e) => setTokenName(e.target.value)}
                                placeholder="Token name (e.g. Claude Desktop, my laptop)"
                                maxLength={80}
                                disabled={creating}
                                className="flex-1 px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm placeholder:text-neutral-600 focus:outline-none focus:border-purple-500/50 transition-colors"
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && tokenName.trim() && !creating) onCreate();
                                }}
                            />
                            <button
                                onClick={onCreate}
                                disabled={creating || !tokenName.trim()}
                                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 disabled:from-neutral-800 disabled:to-neutral-800 disabled:text-neutral-600 disabled:cursor-not-allowed text-sm font-semibold shadow-lg shadow-purple-900/30 transition-all"
                            >
                                {creating ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        Creating…
                                    </>
                                ) : (
                                    <>
                                        <Sparkles className="w-4 h-4" />
                                        Create token
                                    </>
                                )}
                            </button>
                        </div>
                        {createError && (
                            <div className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-300">
                                {createError}
                            </div>
                        )}

                        {freshToken && (
                            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.04] p-5">
                                <div className="flex items-start gap-3 mb-3">
                                    <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-400 flex-shrink-0">
                                        <AlertTriangle className="w-4 h-4" />
                                    </div>
                                    <div className="flex-1">
                                        <div className="text-sm font-semibold text-amber-200">
                                            Copy this token now — you won&apos;t see it again
                                        </div>
                                        <p className="text-xs text-amber-300/70 mt-1">
                                            We store only a hash. If you lose it, revoke this token and create a new one.
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-stretch gap-2 rounded-xl bg-black/40 border border-white/10 p-2">
                                    <code className="flex-1 font-mono text-sm text-amber-200 px-3 py-2 break-all">
                                        {showFresh ? freshToken.plaintext : '•'.repeat(freshToken.plaintext.length)}
                                    </code>
                                    <button
                                        onClick={() => setShowFresh((v) => !v)}
                                        className="p-2 rounded-lg hover:bg-white/5 text-neutral-400 hover:text-white transition-colors"
                                        title={showFresh ? 'Hide' : 'Show'}
                                    >
                                        {showFresh ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                    <button
                                        onClick={() => copy(freshToken.plaintext, 'fresh-token')}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-semibold transition-colors"
                                    >
                                        {copiedKey === 'fresh-token' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                        {copiedKey === 'fresh-token' ? 'Copied' : 'Copy'}
                                    </button>
                                </div>
                            </div>
                        )}

                        {tokens.length > 0 && (
                            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
                                <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
                                    <div className="text-xs font-semibold tracking-wider uppercase text-neutral-400">Active tokens</div>
                                    <div className="text-xs text-neutral-600">{tokens.length} / 20</div>
                                </div>
                                <div className="divide-y divide-white/[0.04]">
                                    {tokens.map((t) => (
                                        <div key={t.id} className="px-4 py-3 flex flex-wrap items-center gap-3 hover:bg-white/[0.01]">
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-medium text-white truncate">{t.name}</div>
                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 mt-0.5">
                                                    <code className="font-mono text-neutral-400">{t.prefix}•••</code>
                                                    <span>Created {formatDate(t.createdAt)}</span>
                                                    <span>
                                                        {t.lastUsedAt ? `Last used ${formatDate(t.lastUsedAt)}` : 'Never used'}
                                                    </span>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => onRevoke(t.id)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-red-500/10 border border-white/[0.06] hover:border-red-500/30 text-xs text-neutral-400 hover:text-red-300 transition-colors"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                Revoke
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </Step>

                {/* ─── Step 2: install snippet ───────────────────────── */}
                <Step number={2} title="Install into your AI client" icon={<Terminal className="w-5 h-5" />}>
                    {/* token picker — only relevant when more than one exists */}
                    {tokens.length > 0 && (
                        <div className="mb-4 flex items-center gap-3 flex-wrap">
                            <span className="text-xs uppercase tracking-wider text-neutral-500 font-semibold">Token to embed:</span>
                            <select
                                value={selectedTokenId ?? ''}
                                onChange={(e) => setSelectedTokenId(e.target.value || null)}
                                className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-sm text-neutral-200 focus:outline-none focus:border-purple-500/50"
                            >
                                {tokens.map((t) => (
                                    <option key={t.id} value={t.id} className="bg-[#0a0a0a]">
                                        {t.name} ({t.prefix}…)
                                    </option>
                                ))}
                            </select>
                            {selectedTokenId && (!freshToken || selectedTokenId !== freshToken.id) && (
                                <span className="text-xs text-neutral-500">
                                    Snippet uses <code className="text-neutral-400">{'fp_live'}_paste_your_token_here</code> —
                                    we only have the plaintext for tokens you just created in this session.
                                </span>
                            )}
                        </div>
                    )}

                    {/* tabs */}
                    <div className="flex flex-wrap gap-2 mb-4 border-b border-white/[0.06] pb-3">
                        {CLIENTS.map((c) => (
                            <button
                                key={c.id}
                                onClick={() => setActiveClient(c.id)}
                                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all ${
                                    activeClient === c.id
                                        ? 'bg-gradient-to-r from-purple-600/80 to-pink-600/80 text-white shadow-lg shadow-purple-900/30 border border-white/10'
                                        : 'bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] text-neutral-400 hover:text-white'
                                }`}
                            >
                                <span aria-hidden>{c.icon}</span>
                                {c.label}
                            </button>
                        ))}
                    </div>

                    <div className="text-xs text-neutral-500 mb-3">{CLIENTS.find((c) => c.id === activeClient)?.blurb}</div>

                    <CodeBlock
                        code={snippet.code}
                        language={snippet.language}
                        onCopy={() => copy(snippet.code, `snippet-${activeClient}`)}
                        copied={copiedKey === `snippet-${activeClient}`}
                    />

                    <FileLocations clientId={activeClient} />
                </Step>

                {/* ─── Step 3: test connection ───────────────────────── */}
                <Step number={3} title="Test the connection" icon={<ShieldCheck className="w-5 h-5" />}>
                    <TestConnectionWidget
                        mcpUrl={mcpUrl}
                        token={freshToken && selectedTokenId === freshToken.id ? freshToken.plaintext : null}
                    />
                </Step>

                {/* ─── Footer / docs ─────────────────────────────────── */}
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 justify-between">
                        <div className="flex items-start gap-3">
                            <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400">
                                <BookOpen className="w-5 h-5" />
                            </div>
                            <div>
                                <div className="font-semibold text-white">Tool reference & rate limits</div>
                                <p className="text-sm text-neutral-400 mt-0.5">
                                    Every tool, every input, and how to revoke access in one place.
                                </p>
                            </div>
                        </div>
                        <Link
                            href="/mcp/docs"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-sm font-medium transition-colors"
                        >
                            Open docs
                            <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                    </div>
                </div>
            </div>
        </div>
        </>
    );
}

// ────────────────────────────────────────────────────────────────────
// Sub-components
// ────────────────────────────────────────────────────────────────────

function Step({ number, title, icon, children }: { number: number; title: string; icon: React.ReactNode; children: React.ReactNode }) {
    return (
        <section className="space-y-4">
            <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500/30 to-pink-500/30 border border-white/10 flex items-center justify-center text-purple-300 font-bold text-sm">
                    {number}
                </div>
                <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                    <span className="text-purple-400">{icon}</span>
                    {title}
                </h2>
            </div>
            <div className="ml-0 sm:ml-11">{children}</div>
        </section>
    );
}

function CodeBlock({ code, language, onCopy, copied }: { code: string; language: string; onCopy: () => void; copied: boolean }) {
    return (
        <div className="relative rounded-xl border border-white/[0.08] bg-black/60 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-white/[0.06] bg-white/[0.02]">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-500">{language}</span>
                <button
                    onClick={onCopy}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-neutral-300 hover:text-white transition-colors"
                >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <pre className="overflow-x-auto p-4 text-sm text-neutral-200 font-mono leading-relaxed whitespace-pre">
                {code}
            </pre>
        </div>
    );
}

function FileLocations({ clientId }: { clientId: ClientId }) {
    const [open, setOpen] = useState(false);
    const help = HELP_FOR_CLIENT[clientId];
    if (!help) return null;
    return (
        <div className="mt-3">
            <button
                onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white transition-colors"
            >
                {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                {help.summary}
            </button>
            {open && (
                <div className="mt-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 space-y-2 text-xs text-neutral-400">
                    {help.body.map((line, i) => (
                        <p key={i} className="leading-relaxed">
                            {line}
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
}

function TestConnectionWidget({ mcpUrl, token }: { mcpUrl: string; token: string | null }) {
    const [pasteToken, setPasteToken] = useState('');
    const [running, setRunning] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string; tools?: Array<{ name: string; description?: string }> } | null>(null);

    useEffect(() => {
        if (token) setPasteToken(token);
    }, [token]);

    const run = useCallback(async () => {
        setRunning(true);
        setResult(null);
        try {
            const tk = pasteToken.trim();
            if (!tk) throw new Error('Paste a token first.');

            const res = await fetch(mcpUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json, text/event-stream',
                    'Authorization': `Bearer ${tk}`,
                },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'tools/list',
                    params: {},
                }),
            });

            if (res.status === 401) throw new Error('Unauthorized — token rejected.');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            // Streamable HTTP can return either JSON or SSE — handle both.
            const ctype = res.headers.get('content-type') || '';
            let payload: { result?: { tools?: Array<{ name: string; description?: string }> } } | null;
            if (ctype.includes('application/json')) {
                payload = await res.json();
            } else {
                const text = await res.text();
                const m = text.match(/data:\s*(\{[\s\S]*?\})\s*$/m);
                payload = m ? JSON.parse(m[1]) : null;
            }

            const tools = payload?.result?.tools;
            if (!tools) throw new Error('Server responded but no tools were returned.');

            setResult({ ok: true, message: `Connected — ${tools.length} tools available.`, tools });
        } catch (e: unknown) {
            setResult({ ok: false, message: e instanceof Error ? e.message : 'Connection failed.' });
        } finally {
            setRunning(false);
        }
    }, [mcpUrl, pasteToken]);

    return (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 space-y-4">
            <p className="text-sm text-neutral-400">
                Hits <code className="text-neutral-300 bg-white/5 px-1.5 py-0.5 rounded">{mcpUrl}</code> with your bearer token and lists
                the tools the server returns. If this works, your install will work too.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
                <input
                    value={pasteToken}
                    onChange={(e) => setPasteToken(e.target.value)}
                    placeholder="fp_live_…"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm font-mono placeholder:text-neutral-600 focus:outline-none focus:border-purple-500/50 transition-colors"
                />
                <button
                    onClick={run}
                    disabled={running || !pasteToken.trim()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                    {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4 text-amber-400" />}
                    Test connection
                </button>
            </div>

            {result && (
                <div
                    className={`rounded-xl border p-4 ${
                        result.ok
                            ? 'border-emerald-500/30 bg-emerald-500/[0.04]'
                            : 'border-red-500/30 bg-red-500/[0.04]'
                    }`}
                >
                    <div className={`flex items-center gap-2 text-sm font-semibold ${result.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                        {result.ok ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                        {result.message}
                    </div>
                    {result.tools && (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {result.tools.map((t) => (
                                <div
                                    key={t.name}
                                    className="rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2"
                                >
                                    <div className="flex items-center gap-2">
                                        <Wand2 className="w-3.5 h-3.5 text-purple-400" />
                                        <code className="text-sm font-mono text-white">{t.name}</code>
                                    </div>
                                    {t.description && (
                                        <div className="mt-1 text-xs text-neutral-500 leading-snug">{t.description}</div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ────────────────────────────────────────────────────────────────────
// Snippet builders
// ────────────────────────────────────────────────────────────────────

const HELP_FOR_CLIENT: Record<ClientId, { summary: string; body: string[] }> = {
    'claude-desktop': {
        summary: 'Where do I find claude_desktop_config.json?',
        body: [
            'macOS: ~/Library/Application Support/Claude/claude_desktop_config.json',
            'Windows: %APPDATA%\\Claude\\claude_desktop_config.json',
            'After saving, fully quit Claude Desktop (⌘Q on Mac) and re-open it. The Flypic tools will appear in the 🔌 menu.',
            'Claude Desktop only speaks the stdio transport, so we use the `mcp-remote` shim (npx-launched) to bridge to this HTTPS endpoint.',
        ],
    },
    cursor: {
        summary: 'Where does Cursor read MCP config?',
        body: [
            'Cursor reads ~/.cursor/mcp.json (global) or .cursor/mcp.json inside a project.',
            'Settings → MCP → Add a new server, or paste the snippet directly.',
            'Restart Cursor after editing — the agent picks up new MCP servers on launch.',
        ],
    },
    cline: {
        summary: 'Where do Cline / Roo Code MCP servers live?',
        body: [
            'Cline / Roo Code reads MCP servers from VS Code settings under `cline.mcpServers`.',
            'Open the Command Palette → "Preferences: Open User Settings (JSON)" and paste the snippet.',
            'Reload the window after editing (⌘⇧P → "Developer: Reload Window").',
        ],
    },
    windsurf: {
        summary: 'Where does Windsurf read MCP config?',
        body: [
            'Windsurf reads ~/.codeium/windsurf/mcp_config.json.',
            'After editing the file, open the MCP panel in Windsurf and click "Refresh".',
        ],
    },
    chatgpt: {
        summary: 'Setting up ChatGPT custom connectors',
        body: [
            'ChatGPT Pro/Business/Enterprise supports HTTP-based MCP connectors directly.',
            'Settings → Connectors → Add custom connector → paste the URL and the Authorization header value.',
            'No JSON config file — ChatGPT stores the connector on your account.',
        ],
    },
    generic: {
        summary: 'About this endpoint',
        body: [
            'This is a stateless MCP Streamable-HTTP endpoint with JSON responses (no SSE required).',
            'Pass the bearer token in the `Authorization` header on every request. Each request is independent — no session id is required.',
            'See the docs for the exact JSON-RPC method/params for each tool.',
        ],
    },
};

function buildSnippet(client: ClientId, mcpUrl: string, token: string): { language: string; code: string } {
    switch (client) {
        case 'claude-desktop': {
            // Claude Desktop speaks stdio only; use mcp-remote as the bridge.
            const json = {
                mcpServers: {
                    flypic: {
                        command: 'npx',
                        args: ['-y', 'mcp-remote', mcpUrl, '--header', `Authorization:Bearer ${token}`],
                    },
                },
            };
            return { language: 'claude_desktop_config.json', code: JSON.stringify(json, null, 2) };
        }
        case 'cursor': {
            const json = {
                mcpServers: {
                    flypic: {
                        url: mcpUrl,
                        headers: { Authorization: `Bearer ${token}` },
                    },
                },
            };
            return { language: '~/.cursor/mcp.json', code: JSON.stringify(json, null, 2) };
        }
        case 'cline': {
            // Cline / Roo Code reads from VS Code settings under `cline.mcpServers`
            const json = {
                'cline.mcpServers': {
                    flypic: {
                        url: mcpUrl,
                        headers: { Authorization: `Bearer ${token}` },
                    },
                },
            };
            return { language: 'VS Code settings.json', code: JSON.stringify(json, null, 2) };
        }
        case 'windsurf': {
            const json = {
                mcpServers: {
                    flypic: {
                        serverUrl: mcpUrl,
                        headers: { Authorization: `Bearer ${token}` },
                    },
                },
            };
            return { language: '~/.codeium/windsurf/mcp_config.json', code: JSON.stringify(json, null, 2) };
        }
        case 'chatgpt': {
            return {
                language: 'ChatGPT Connector settings',
                code: [
                    `URL:    ${mcpUrl}`,
                    `Header: Authorization: Bearer ${token}`,
                    '',
                    'Steps:',
                    '  1. ChatGPT → Settings → Connectors → Add custom connector',
                    `  2. Server URL: ${mcpUrl}`,
                    '  3. Authentication: Custom header → Authorization → ' + `Bearer ${token}`,
                    '  4. Save. The 11 Flypic tools will appear in the connector menu.',
                ].join('\n'),
            };
        }
        case 'generic':
        default: {
            return {
                language: 'shell',
                code: [
                    `# MCP endpoint (Streamable HTTP, stateless, JSON responses)`,
                    `ENDPOINT='${mcpUrl}'`,
                    `TOKEN='${token}'`,
                    '',
                    `# List the tools the server exposes`,
                    `curl -s "$ENDPOINT" \\`,
                    `  -H "Authorization: Bearer $TOKEN" \\`,
                    `  -H "Content-Type: application/json" \\`,
                    `  -H "Accept: application/json, text/event-stream" \\`,
                    `  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`,
                    '',
                    `# Call a tool`,
                    `curl -s "$ENDPOINT" \\`,
                    `  -H "Authorization: Bearer $TOKEN" \\`,
                    `  -H "Content-Type: application/json" \\`,
                    `  -H "Accept: application/json, text/event-stream" \\`,
                    `  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_credits","arguments":{}}}'`,
                ].join('\n'),
            };
        }
    }
}

function formatDate(iso: string): string {
    try {
        return new Date(iso).toLocaleString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
    } catch {
        return iso;
    }
}
