"use client";

import { useState, useRef, useEffect } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';
import { autonomyBus, useAutonomyNarration } from '@/lib/agent-autonomy/bus';

import { Bot, Mic, MicOff, Send, X, ImageIcon, Volume2, VolumeX, Sparkles, ChevronDown, ChevronUp, Settings, ChevronRight, ExternalLink, Loader2, Download, KeyRound, Eye, Upload, Wand2, Play, Briefcase, Zap, Crown, Copy, Check, MessageSquare, Plus, Trash2, Clock, MousePointerClick } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { FlyPicLogo } from "@/components/ui/FlyPicLogo";

interface AgentChatProps {
    externalOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    themeGradient?: string;
    isLightTheme?: boolean;
}

export default function AgentChat({ externalOpen, onOpenChange, themeGradient = 'from-purple-600 to-indigo-600', isLightTheme = false }: AgentChatProps = {}) {

    const [isOpen, setIsOpen] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [ttsEnabled, setTtsEnabled] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showHistory, setShowHistory] = useState(false);
    const [sessions, setSessions] = useState<any[]>([]);
    const [sessionsLoading, setSessionsLoading] = useState(false);
    const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
    const currentSessionIdRef = useRef(currentSessionId);
    currentSessionIdRef.current = currentSessionId;
    const [selectedTextModel, setSelectedTextModel] = useState<string>('deepseek');
    const [selectedImageModel, setSelectedImageModel] = useState<string>('');

    // Image attachments
    const [attachedImages, setAttachedImages] = useState<string[]>([]);
    const [isUploading, setIsUploading] = useState(false);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const attachedImagesRef = useRef(attachedImages);
    attachedImagesRef.current = attachedImages;

    // Image focus modal (for history images and generated images)
    const [focusedImage, setFocusedImage] = useState<{
        url: string;
        prompt?: string;
        createdAt?: string;
        projectName?: string;
        isVideo?: boolean;
    } | null>(null);
    const [copiedUrl, setCopiedUrl] = useState(false);
    const [editedPrompts, setEditedPrompts] = useState<Record<string, string>>({});
    const [sessionPrompts, setSessionPrompts] = useState<string[]>([]);
    const sessionPromptsRef = useRef(sessionPrompts);
    sessionPromptsRef.current = sessionPrompts;

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const recognitionRef = useRef<any>(null);

    // Sync with external control
    useEffect(() => {
        if (externalOpen !== undefined) setIsOpen(externalOpen);
    }, [externalOpen]);

    const handleOpenChange = (open: boolean) => {
        setIsOpen(open);
        onOpenChange?.(open);
    };

    // Use Design Agent API — same tools and history
    const { requireReady } = useProviderReadiness();
    const [chatTransport] = useState(() => new DefaultChatTransport({
        api: "/api/design-agent/chat",
        body: () => ({
            textModel: 'deepseek',
            sessionId: currentSessionIdRef.current || undefined,
            imageUrls: attachedImagesRef.current.length > 0 ? attachedImagesRef.current : undefined,
            sessionPrompts: sessionPromptsRef.current.length > 0 ? sessionPromptsRef.current : undefined,
        }),
        headers: () => ({}),
    }));

    const { messages, status, sendMessage, setMessages } = useChat({
        transport: chatTransport,
        onFinish: ({ message, response }: any) => {
            // Capture sessionId from response headers
            try {
                const sid = response?.headers?.get?.('X-Session-Id');
                if (sid && !currentSessionIdRef.current) {
                    setCurrentSessionId(sid);
                }
            } catch {}
            // Track extracted prompts for context
            const parts = message.parts || [];
            for (const part of parts) {
                const result = part.output || part.result;
                if (result?.parsedPrompt) {
                    setSessionPrompts(prev => [...prev, result.parsedPrompt]);
                }
            }
            if (ttsEnabled && message.role === 'assistant') {
                const content = message.content || (parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join(''));
                if (content) playTTS(content);
            }
        },
        onError: (error: Error) => {
            console.error('Sticky Agent error:', error);
            // Server refused because the user's AI key is missing → open guided setup
            try { handleProviderSetupError(JSON.parse(error.message), 'Design Agent'); } catch {}
        },
    });

    const isChatLoading = status === 'streaming' || status === 'submitted';
    const [localInput, setLocalInput] = useState("");

    // Session management
    const fetchSessions = async () => {
        setSessionsLoading(true);
        try {
            const res = await fetch('/api/design-agent/sessions?limit=20');
            if (res.ok) {
                const data = await res.json();
                setSessions(data.sessions || []);
            }
        } catch {} finally { setSessionsLoading(false); }
    };

    const loadSession = async (sessionId: string) => {
        try {
            const res = await fetch(`/api/design-agent/sessions/${sessionId}`);
            if (!res.ok) return;
            const data = await res.json();
            const session = data.session;
            if (!session) return;

            // Convert interactions to chat messages
            const chatMessages: any[] = [];
            const interactions = session.interactions || [];
            for (const interaction of interactions) {
                if (interaction.userMessage) {
                    chatMessages.push({
                        id: `${interaction.id}-user`,
                        role: 'user',
                        content: interaction.userMessage,
                    });
                }
                if (interaction.agentResponse) {
                    chatMessages.push({
                        id: `${interaction.id}-assistant`,
                        role: 'assistant',
                        content: interaction.agentResponse,
                    });
                }
            }

            setMessages(chatMessages);
            setCurrentSessionId(sessionId);
            setSessionPrompts([]);
            setEditedPrompts({});
            setShowHistory(false);
        } catch (e) {
            console.error('Failed to load session:', e);
        }
    };

    const startNewChat = () => {
        setMessages([]);
        setCurrentSessionId(null);
        setSessionPrompts([]);
        setEditedPrompts({});
        setShowHistory(false);
    };

    const deleteSessionById = async (id: string) => {
        try {
            await fetch(`/api/design-agent/sessions/${id}`, { method: 'DELETE' });
            setSessions(prev => prev.filter(s => s.id !== id));
            if (currentSessionId === id) startNewChat();
        } catch {}
    };

    const getMessageContent = (m: any): string => {
        if (m.parts && Array.isArray(m.parts)) {
            return m.parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join('');
        }
        return m.content || '';
    };

    // ── Autopilot state ──────────────────────────────────────────
    // When on, user messages drive the studio UI (navigate tabs, fill prompt,
    // click generate) instead of generating inside this chat. Multiple runs
    // can execute concurrently — each one owns its own assistant-message
    // id, so the user can keep chatting while an autopilot task works in
    // the background.
    const [autopilotMode, setAutopilotMode] = useState(false);
    // Set of in-flight autopilot run ids (for the header spinner + cta state).
    const [activeRuns, setActiveRuns] = useState<Set<string>>(new Set());
    // Set of task ids that are still waiting for their result card (post-generate).
    // "Tasks" = runs that actually called generate; drives the inline toast list.
    type PendingTask = { id: string; label: string; startedAt: number };
    const [pendingTasks, setPendingTasks] = useState<PendingTask[]>([]);
    const pendingTasksRef = useRef(pendingTasks);
    pendingTasksRef.current = pendingTasks;

    // Autopilot result preview — the image that opens when the user clicks
    // a completed result card in chat. Stays mounted so it can be reopened.
    type ResultPreview = { imageUrl: string; prompt?: string; mediaType?: 'image' | 'video'; generationId?: string };
    const [resultPreview, setResultPreview] = useState<ResultPreview | null>(null);

    // History aliases produced by searchHistory commands in this session —
    // e.g. { alias: 'trump 2', id: '<generationId>', imageUrl, prompt }.
    // Sent back to the planner on every turn so it can resolve references
    // like "preview trump 2" without hallucinating ids.
    type HistoryAlias = { alias: string; id: string; imageUrl: string; prompt?: string };
    const [historyAliases, setHistoryAliases] = useState<HistoryAlias[]>([]);
    const historyAliasesRef = useRef(historyAliases);
    historyAliasesRef.current = historyAliases;

    const nextMsgId = () => `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Track the most recent autopilot run's message id so narration events
    // (which arrive unsynchronously from page subscribers) can route to the
    // right assistant bubble even with multiple concurrent runs.
    const lastRunMsgIdRef = useRef<string | null>(null);

    /** Append a line to a specific autopilot assistant message, creating it
     *  on first use. Returns the msg id (stable across appends). */
    const appendAutopilotLine = (msgId: string, line: string) => {
        lastRunMsgIdRef.current = msgId;
        setMessages((prev: any[]) => {
            if (!prev.find((m: any) => m.id === msgId)) {
                return [
                    ...prev,
                    { id: msgId, role: 'assistant', parts: [{ type: 'text', text: line }] },
                ];
            }
            return prev.map((m: any) => {
                if (m.id !== msgId) return m;
                const existing = Array.isArray(m.parts)
                    ? m.parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join('')
                    : (m.content || '');
                return {
                    ...m,
                    parts: [{ type: 'text', text: existing ? `${existing}\n${line}` : line }],
                };
            });
        });
        return msgId;
    };

    // Narration events (from page subscribers during emitAndWait) route to
    // whichever autopilot run is currently executing. Since we run at most
    // one command at a time across all concurrent runs (the bus serializes),
    // lastRunMsgIdRef reliably points at the right bubble.
    useAutonomyNarration((e) => {
        const msgId = lastRunMsgIdRef.current;
        if (!msgId) return;
        const prefix = e.tone === 'error' ? '⚠' : '·';
        appendAutopilotLine(msgId, `${prefix} ${e.message}`);
    });

    /** Read the current studio state the planner needs for context. */
    const readStudioContext = () => {
        let currentMode = 'unknown';
        let currentPrompt: string | null = null;
        try {
            currentMode = new URLSearchParams(window.location.search).get('mode')
                || sessionStorage.getItem('flypic_active_tab')
                || 'unknown';
            const ta = document.querySelector('textarea[data-prompt-input]') as HTMLTextAreaElement | null;
            currentPrompt = ta?.value ?? null;
        } catch { /* noop */ }
        return { currentMode, currentPrompt };
    };

    /** Pretty-print a command as an inline step line. */
    const describeStep = (cmd: { kind: string; [k: string]: unknown }): string => {
        switch (cmd.kind) {
            case 'navigate': return `✓ Opened ${String(cmd.mode).replace(/-/g, ' ')}`;
            case 'setPrompt': return `✓ Typed your prompt`;
            case 'setAspectRatio': return `✓ Set aspect ratio ${cmd.aspectRatio}`;
            case 'setQuality': return `✓ Quality: ${cmd.quality}`;
            case 'setVideoDuration': return `✓ Duration: ${cmd.seconds}s`;
            case 'setVideoQuality': return `✓ Video quality: ${cmd.quality}`;
            case 'selectModel': return `✓ Picked model ${cmd.modelId}`;
            case 'clearReferences': return `✓ Cleared references`;
            case 'focusPrompt': return `✓ Focused the prompt`;
            case 'generate': return `✓ Clicked Generate`;
            case 'previewHistory': return `✓ Opened preview`;
            case 'editFromHistory': return `✓ Loaded into Edit`;
            case 'clearHighlights': return `✓ Cleared highlights`;
            default: return `✓ ${cmd.kind}`;
        }
    };

    /** Slugify a search query into short aliases like "trump 1", "trump 2". */
    const buildAlias = (query: string, index: number) => {
        const base = query.trim().toLowerCase().replace(/\s+/g, ' ').split(/\s+/).slice(0, 2).join(' ');
        return `${base || 'ref'} ${index + 1}`;
    };

    /**
     * Handle a searchHistory command client-side: fetch results, assign
     * friendly aliases, push a compact gallery strip into the chat stream,
     * emit highlightHistory so the visible grid pulses those cards, and
     * remember the aliases for the next turn.
     */
    const executeSearchHistory = async (assistantMsgId: string, query: string, limit: number) => {
        const res = await fetch(`/api/generations/search?q=${encodeURIComponent(query)}&limit=${limit}`);
        if (!res.ok) throw new Error(`search failed ${res.status}`);
        const data = await res.json();
        const results = Array.isArray(data.results) ? data.results as Array<{ id: string; imageUrl: string; prompt: string; createdAt: string; type?: string }> : [];

        if (results.length === 0) {
            appendAutopilotLine(assistantMsgId, `No matching images in your history yet.`);
            return;
        }

        // Assign aliases. Prefer freshest first (the API already ranks by
        // score then recency); alias index is the display order.
        const aliased: HistoryAlias[] = results.map((r, i) => ({
            alias: buildAlias(query, i),
            id: r.id,
            imageUrl: r.imageUrl,
            prompt: r.prompt,
        }));

        // Replace the current alias set with the new one so references like
        // "trump 2" always refer to the LATEST search result, not a stale one.
        setHistoryAliases(aliased);

        // Inline gallery strip in the chat — custom part type so we can
        // render it with <img> thumbnails + alias chips.
        setMessages((prev: any[]) => [
            ...prev,
            {
                id: nextMsgId(),
                role: 'assistant',
                parts: [{ type: 'autopilot-gallery', query, items: aliased }],
            },
        ]);

        appendAutopilotLine(assistantMsgId, `Found ${aliased.length} match${aliased.length === 1 ? '' : 'es'}. Say "preview ${aliased[0].alias}" or "edit ${aliased[0].alias}".`);

        // Ask the visible grid to pulse-highlight the matches.
        try {
            await autonomyBus.emitAndWait(
                { kind: 'highlightHistory', items: aliased.map((a) => ({ id: a.id, alias: a.alias.toUpperCase() })) },
                { timeoutMs: 4000 },
            );
        } catch {
            // Highlight is best-effort — the agent still has the chat strip.
        }
    };

    /** Route a user message through the autopilot planner and dispatch
     *  commands — runs in the background so the user can keep chatting or
     *  kick off further tasks while this one works. */
    const runAutopilot = async (userMessage: string) => {
        const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const assistantMsgId = nextMsgId();
        setActiveRuns((prev) => { const next = new Set(prev); next.add(runId); return next; });

        // 1. Push the user's request as a normal user message.
        setMessages((prev: any[]) => [
            ...prev,
            { id: nextMsgId(), role: 'user', parts: [{ type: 'text', text: userMessage }] },
        ]);

        // Pull last few chat messages as context for the planner (captured
        // at run-start; concurrent runs each see their own snapshot).
        const recentMessages = (messages as any[]).slice(-6).map((m: any) => ({
            role: m.role,
            content: Array.isArray(m.parts)
                ? m.parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join('')
                : (m.content || ''),
        }));

        const done = () => {
            setActiveRuns((prev) => { const next = new Set(prev); next.delete(runId); return next; });
        };

        try {
            const ctx = readStudioContext();
            const res = await fetch('/api/agent/autopilot', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: userMessage,
                    currentMode: ctx.currentMode,
                    currentPrompt: ctx.currentPrompt,
                    recentMessages,
                    knownAliases: historyAliasesRef.current,
                    attachedImages: attachedImagesRef.current,
                }),
            });
            const plan = await res.json();
            if (!res.ok || plan.error) {
                handleProviderSetupError(plan, 'Autopilot');
                appendAutopilotLine(assistantMsgId, `⚠ ${plan.error || 'Autopilot is unavailable right now.'}`);
                return;
            }

            // 2. Lead with the planner's narration.
            if (plan.narration) appendAutopilotLine(assistantMsgId, plan.narration);

            const commands: Array<{ kind: string; [k: string]: unknown }> = Array.isArray(plan.commands) ? plan.commands : [];
            if (commands.length === 0) return; // narration-only reply (e.g. clarifying question)

            // Track whether any command was a generate so we can post a
            // result card after the chain completes.
            let didGenerate = false;
            const taskStartedAt = Date.now();

            // 3. Execute commands one by one, narrating each.
            for (const cmd of commands) {
                const delay = cmd.kind === 'generate' ? 200 : 450;
                await new Promise((r) => setTimeout(r, delay));
                try {
                    if (cmd.kind === 'searchHistory') {
                        await executeSearchHistory(
                            assistantMsgId,
                            String(cmd.query ?? ''),
                            typeof cmd.limit === 'number' ? cmd.limit : 12,
                        );
                        appendAutopilotLine(assistantMsgId, `✓ Searched your history`);
                        continue;
                    }
                    if (cmd.kind === 'editFromHistory') {
                        const attached = attachedImagesRef.current;
                        const existing = Array.isArray((cmd as any).additionalImages) ? (cmd as any).additionalImages : [];
                        const merged = [...existing, ...attached.filter((u) => !existing.includes(u))].slice(0, 6);
                        const patched = { ...cmd, additionalImages: merged };
                        await autonomyBus.emitAndWait(patched as any, { timeoutMs: 8000 });
                        setAttachedImages([]);
                        appendAutopilotLine(assistantMsgId, describeStep(cmd));
                        continue;
                    }
                    await autonomyBus.emitAndWait(cmd as any, { timeoutMs: cmd.kind === 'generate' ? 180000 : 8000 });
                    if (cmd.kind === 'generate') didGenerate = true;
                    appendAutopilotLine(assistantMsgId, describeStep(cmd));
                } catch (err) {
                    appendAutopilotLine(assistantMsgId, `⚠ ${err instanceof Error ? err.message : 'A step didn\'t land.'}`);
                    return; // stop chain on first failed step
                }
            }

            // 4. If the run ended with a generate, wait a moment then fetch
            //    the freshly-created generation and push a preview card.
            if (didGenerate) {
                const label = userMessage.slice(0, 60);
                const taskId = `task-${runId}`;
                setPendingTasks((prev) => [...prev, { id: taskId, label, startedAt: taskStartedAt }]);
                // Fire-and-forget: the poller runs outside this run's lifecycle
                // so the user's input stays unblocked while the image renders.
                void pollForResult({ assistantMsgId, taskId, label, startedAt: taskStartedAt });
            }
        } catch (err) {
            appendAutopilotLine(assistantMsgId, `⚠ ${err instanceof Error ? err.message : 'Autopilot failed.'}`);
        } finally {
            done();
        }
    };

    /** Poll /api/generations/history for a fresh result created after the
     *  task started, then push an inline result card into the chat. */
    const pollForResult = async (
        { assistantMsgId, taskId, label, startedAt }:
        { assistantMsgId: string; taskId: string; label: string; startedAt: number },
    ) => {
        const deadline = Date.now() + 240_000; // 4 minutes
        let delay = 1200;
        while (Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, delay));
            delay = Math.min(delay + 600, 4000);
            try {
                const res = await fetch('/api/generations/history?limit=1');
                if (!res.ok) continue;
                const data = await res.json();
                const newest = Array.isArray(data.generations) ? data.generations[0] : null;
                if (!newest) continue;
                const createdAtMs = new Date(newest.createdAt).getTime();
                if (createdAtMs < startedAt) continue; // still waiting
                // Result arrived — push a card into chat + fire notification.
                setMessages((prev: any[]) => [
                    ...prev,
                    {
                        id: nextMsgId(),
                        role: 'assistant',
                        parts: [{
                            type: 'autopilot-result',
                            taskId,
                            label,
                            generationId: newest.id,
                            imageUrl: newest.imageUrl,
                            prompt: newest.prompt,
                            mediaType: newest.type === 'video' ? 'video' : 'image',
                            createdAt: newest.createdAt,
                        }],
                    },
                ]);
                setPendingTasks((prev) => prev.filter((t) => t.id !== taskId));
                fireCompletionNotification(label, newest.imageUrl);
                return;
            } catch { /* transient — keep polling */ }
        }
        // Timed out — leave a note in the chat.
        appendAutopilotLine(assistantMsgId, `⏱ Result still rendering — I'll stop polling. Open History to see it when it's ready.`);
        setPendingTasks((prev) => prev.filter((t) => t.id !== taskId));
    };

    /** Best-effort browser notification when a background task finishes. */
    const fireCompletionNotification = (label: string, thumbUrl: string) => {
        try {
            if (typeof Notification === 'undefined') return;
            if (document.visibilityState === 'visible') return; // don't nag when they're already looking
            if (Notification.permission !== 'granted') return;
            new Notification('FlyPic — generation ready', {
                body: label,
                icon: thumbUrl || '/favicon.png',
                silent: false,
            });
        } catch { /* noop */ }
    };

    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        // Only regular chat streaming blocks submission — autopilot now runs
        // in the background so the user can keep chatting while it works.
        if (!localInput.trim() || isChatLoading) return;
        if (!requireReady({ provider: 'openrouter', type: 'text', name: 'Design Agent' })) return;
        const content = localInput.trim();
        setLocalInput("");
        if (autopilotMode) {
            // Request notification permission once the user proves they want autopilot.
            if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                try { void Notification.requestPermission(); } catch { /* noop */ }
            }
            // Fire-and-forget so the input is free immediately.
            void runAutopilot(content);
            return;
        }
        try {
            await sendMessage({ text: content });
        } catch (err) {
            console.error("Failed to send:", err);
        }
    };

    // Image upload
    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            const res = await fetch('/api/upload', { method: 'POST', body: formData });
            if (res.ok) {
                const data = await res.json();
                setAttachedImages(prev => [...prev, data.url]);
            }
        } catch (err) {
            console.error('Upload failed:', err);
        } finally {
            setIsUploading(false);
            if (imageInputRef.current) imageInputRef.current.value = '';
        }
    };

    const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    useEffect(() => { scrollToBottom(); }, [messages]);

    // Speech recognition
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (SR) {
                const recognition = new SR();
                recognition.continuous = false;
                recognition.interimResults = false;
                recognition.lang = 'en-US';
                recognition.onresult = (event: any) => setLocalInput(event.results[0][0].transcript);
                recognition.onend = () => setIsRecording(false);
                recognitionRef.current = recognition;
            }
        }
    }, []);

    const toggleRecording = () => {
        if (!recognitionRef.current) return;
        if (isRecording) recognitionRef.current.stop();
        else { setIsRecording(true); recognitionRef.current.start(); }
    };

    const playTTS = async (text: string) => {
        if (!text) return;
        try {
            const res = await fetch("/api/agent/speak", { method: "POST", body: JSON.stringify({ text }), headers: { "Content-Type": "application/json" } });
            if (res.ok) { const blob = await res.blob(); new Audio(URL.createObjectURL(blob)).play(); }
        } catch (e) { console.error("TTS Failed", e); }
    };

    // Download image helper
    const downloadImage = async (url: string, ext = 'png') => {
        try {
            const res = await fetch(url, { mode: 'cors' });
            const blob = await res.blob();
            const blobUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = `flypic-${Date.now()}.${ext}`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(blobUrl);
        } catch {
            window.open(url, '_blank');
        }
    };

    const copyToClipboard = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedUrl(true);
            setTimeout(() => setCopiedUrl(false), 2000);
        } catch { /* ignore */ }
    };

    // Tool result rendering — mirrors Design Agent
    const renderToolInvocation = (toolInvocation: any) => {
        const { toolName, toolCallId, state, result } = toolInvocation;

        if (state !== 'result') {
            const labels: Record<string, string> = {
                generate_image: 'Generating image', edit_image: 'Editing image', enhance_prompt: 'Enhancing prompt',
                analyze_image: 'Analyzing image', reverse_engineer_image: 'Reverse-engineering', check_credits: 'Checking your AI keys',
                query_history: 'Searching history', list_templates: 'Loading templates', use_template: 'Using template',
                save_template: 'Saving template',
            };
            const icons: Record<string, React.ReactNode> = {
                generate_image: <Sparkles className="w-3 h-3" />, edit_image: <Wand2 className="w-3 h-3" />,
                enhance_prompt: <Zap className="w-3 h-3" />, analyze_image: <Eye className="w-3 h-3" />,
                reverse_engineer_image: <Eye className="w-3 h-3" />, check_credits: <KeyRound className="w-3 h-3" />,
                query_history: <Clock className="w-3 h-3" />, list_templates: <Briefcase className="w-3 h-3" />,
                use_template: <Briefcase className="w-3 h-3" />, save_template: <Briefcase className="w-3 h-3" />,
            };
            const label = labels[toolName] || toolName.replace(/_/g, ' ');
            const icon = icons[toolName] || <Loader2 className="w-3 h-3 animate-spin" />;
            return (
                <div key={toolCallId} className="agent-tool-pill mt-2 relative inline-flex items-center gap-2 px-3 py-1.5 rounded-full overflow-hidden">
                    <span className="agent-tool-pill__border" aria-hidden />
                    <span className="agent-tool-pill__sheen" aria-hidden />
                    <span className="relative z-10 text-violet-200 flex items-center">{icon}</span>
                    <span className="relative z-10 text-[11px] font-semibold text-white tracking-tight">{label}</span>
                    <span className="relative z-10 flex items-end gap-0.5 ml-0.5" aria-hidden>
                        <span className="agent-tool-pill__dot" />
                        <span className="agent-tool-pill__dot" style={{ animationDelay: '120ms' }} />
                        <span className="agent-tool-pill__dot" style={{ animationDelay: '240ms' }} />
                    </span>
                </div>
            );
        }

        if (result?.error || result?.success === false) {
            return (
                <div key={toolCallId} className="mt-2 p-2 rounded-lg bg-red-500/10 border border-red-500/15 text-[11px] text-red-400">
                    {result.error || `${toolName} failed`}
                </div>
            );
        }

        // Image generation — with action bar matching DesignAgentPage
        if (toolName === 'generate_image' && (result?.images || result?.imageUrl)) {
            const images: string[] = result.images || [result.imageUrl];
            return (
                <div key={toolCallId} className="mt-3 space-y-2">
                    <div className="flex gap-2 overflow-x-auto pb-1">
                        {images.map((img: string, idx: number) => (
                            <button
                                key={idx}
                                onClick={() => setFocusedImage({ url: img, prompt: result.prompt })}
                                className="flex-shrink-0 block cursor-pointer"
                            >
                                <div className="relative max-w-full rounded-xl overflow-hidden border border-white/[0.08] hover:border-violet-500/30 transition-all duration-300 group">
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />
                                    <img src={img} alt="Generated" className="max-w-full max-h-[280px] h-auto object-contain group-hover:scale-[1.01] transition-transform" loading="lazy" />
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                        <Eye className="w-5 h-5 text-white" />
                                    </div>
                                </div>
                            </button>
                        ))}
                    </div>
                    {/* Action bar */}
                    <div className="flex items-center gap-1.5">
                        <button
                            onClick={() => downloadImage(images[0])}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-medium text-white/70 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all"
                        >
                            <Download className="w-3 h-3" /> Download
                        </button>
                        <button
                            onClick={() => copyToClipboard(images[0])}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-medium text-white/70 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all"
                        >
                            {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            {copiedUrl ? 'Copied' : 'Copy URL'}
                        </button>
                    </div>
                </div>
            );
        }

        // Image edit — with action bar
        if (toolName === 'edit_image' && result?.imageUrl) {
            return (
                <div key={toolCallId} className="mt-3 space-y-2">
                    <div className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-xl overflow-hidden border border-cyan-500/20 bg-gradient-to-r from-cyan-500/10 via-cyan-500/5 to-transparent">
                        <Wand2 className="w-3 h-3 text-cyan-400 relative z-10" />
                        <span className="text-[11px] font-bold text-cyan-400 relative z-10">Edit</span>
                    </div>
                    <button onClick={() => setFocusedImage({ url: result.imageUrl })} className="block w-full cursor-pointer">
                        <div className="relative w-full rounded-xl overflow-hidden border border-white/[0.08] hover:border-cyan-500/30 transition-all duration-300 group">
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />
                            <img src={result.imageUrl} alt="Edited" className="w-full max-h-[280px] h-auto object-contain group-hover:scale-[1.01] transition-transform" loading="lazy" />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Eye className="w-5 h-5 text-white" />
                            </div>
                        </div>
                    </button>
                    <div className="flex items-center gap-1.5">
                        <button onClick={() => downloadImage(result.imageUrl)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-medium text-white/70 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all">
                            <Download className="w-3 h-3" /> Download
                        </button>
                    </div>
                </div>
            );
        }

        // Query history — masonry grid with clickable images
        if (toolName === 'query_history' && result?.images && result.images.length > 0) {
            return (
                <div key={toolCallId} className="mt-3 space-y-2">
                    <div className="columns-2 gap-2 space-y-2">
                        {result.images.map((img: string, idx: number) => {
                            const resultData = result.results?.find((r: any) => r.imageUrl === img);
                            const isVideo = img.endsWith('.mp4') || img.includes('video');
                            return (
                                <button
                                    key={idx}
                                    onClick={() => setFocusedImage({
                                        url: img,
                                        prompt: resultData?.prompt,
                                        createdAt: resultData?.createdAt,
                                        projectName: resultData?.projectName,
                                        isVideo,
                                    })}
                                    className="block w-full rounded-xl overflow-hidden border border-white/[0.06] hover:border-purple-500/40 group bg-neutral-900 break-inside-avoid transition-all duration-300 relative"
                                >
                                    {isVideo ? (
                                        <div className="relative">
                                            <video src={img} className="w-full h-auto object-cover" preload="metadata" />
                                            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                                                <div className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                                                    <Play className="w-3.5 h-3.5 text-white ml-0.5" fill="white" />
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <img src={img} alt="" className="w-full h-auto object-cover group-hover:scale-[1.02] transition-transform duration-500" loading="lazy" />
                                    )}
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                                        <Eye className="w-4 h-4 text-white" />
                                        <span className="text-xs text-white font-medium">{isVideo ? 'Play' : 'View'}</span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                    <div className="text-[11px] text-neutral-500 flex items-center gap-2">
                        {result.message}
                        {result.count && <span className="text-neutral-600">({result.count} total)</span>}
                    </div>
                </div>
            );
        }

        // Image analysis — with header badge
        if (toolName === 'analyze_image' && result?.success && result?.analyses) {
            return (
                <div key={toolCallId} className="mt-3 space-y-2">
                    <div className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-xl overflow-hidden border border-cyan-500/20 bg-gradient-to-r from-cyan-500/10 via-cyan-500/5 to-transparent">
                        <Eye className="w-3 h-3 text-cyan-400 relative z-10" />
                        <span className="text-[10px] text-cyan-400 uppercase relative z-10">
                            Analyzed {result.analyzedCount || result.analyses.length} image{result.analyses.length > 1 ? 's' : ''}
                        </span>
                    </div>
                    {result.analyses.map((a: any, idx: number) => (
                        <div key={idx} className="relative rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] p-3 overflow-hidden">
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/15 to-transparent" />
                            <div className="flex items-start gap-2.5">
                                {a.imageUrl && (
                                    <button onClick={() => setFocusedImage({ url: a.imageUrl })} className="flex-shrink-0 w-12 h-12 rounded-lg overflow-hidden border border-white/[0.08] hover:border-cyan-500/30 transition-all cursor-pointer">
                                        <img src={a.imageUrl} alt="" className="w-full h-full object-cover" />
                                    </button>
                                )}
                                <div className="flex-1 min-w-0">
                                    <p className="text-[10px] text-neutral-500 font-medium mb-1">Image {a.index || idx + 1}</p>
                                    <div className="prose prose-sm prose-invert max-w-none text-[12px] text-neutral-200 leading-relaxed prose-p:my-1 prose-strong:text-white">
                                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{a.analysis}</ReactMarkdown>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            );
        }

        // Reverse engineer — full featured with source ref, analysis, detected characters
        if (toolName === 'reverse_engineer_image' && result?.success && result?.analysis) {
            const focusLabels: Record<string, string> = { full: 'Full Breakdown', style: 'Style Extraction', characters: 'Character ID', prompt: 'Prompt Reverse-Eng.' };
            const focusColors: Record<string, { border: string; bg: string; text: string }> = {
                full: { border: 'border-amber-500/20', bg: 'from-amber-500/10 via-amber-500/5', text: 'text-amber-400' },
                style: { border: 'border-violet-500/20', bg: 'from-violet-500/10 via-violet-500/5', text: 'text-violet-400' },
                characters: { border: 'border-pink-500/20', bg: 'from-pink-500/10 via-pink-500/5', text: 'text-pink-400' },
                prompt: { border: 'border-emerald-500/20', bg: 'from-emerald-500/10 via-emerald-500/5', text: 'text-emerald-400' },
            };
            const fc = focusColors[result.focus] || focusColors.full;

            return (
                <div key={toolCallId} className="mt-3 space-y-2">
                    {/* Header badge */}
                    <div className={`relative inline-flex items-center gap-2 px-3 py-1.5 rounded-xl overflow-hidden border ${fc.border} bg-gradient-to-r ${fc.bg} to-transparent`}>
                        <Sparkles className={`w-3 h-3 ${fc.text} relative z-10`} />
                        <span className={`text-[10px] ${fc.text} uppercase relative z-10`}>
                            {focusLabels[result.focus] || 'Analysis'}
                        </span>
                    </div>
                    {/* Famous characters */}
                    {result.hasFamousCharacters && result.detectedCharacters?.length > 0 && (
                        <div className="relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-pink-500/20 bg-gradient-to-r from-pink-500/10 to-transparent">
                            <Crown className="w-3 h-3 text-pink-400" />
                            <span className="text-[10px] text-pink-300">{result.detectedCharacters.join(', ')}</span>
                        </div>
                    )}
                    {/* Source image + analysis card */}
                    <div className="relative rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] overflow-hidden">
                        {/* Source image bar */}
                        {result.imageUrl && (
                            <div className="flex items-center gap-2.5 p-3 border-b border-white/[0.04]">
                                <button onClick={() => setFocusedImage({ url: result.imageUrl })} className="flex-shrink-0 w-10 h-10 rounded-lg overflow-hidden border border-white/[0.08] hover:border-white/20 cursor-pointer transition-all">
                                    <img src={result.imageUrl} alt="Source" className="w-full h-full object-cover" />
                                </button>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[10px] text-neutral-500">Source Image {result.imageIndex || ''}</p>
                                    <p className={`text-xs font-semibold ${fc.text}`}>{focusLabels[result.focus] || 'Analysis'}</p>
                                </div>
                                {result.parsedModel && (
                                    <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.06] text-[9px] font-bold text-white/60">
                                        <Zap className="w-2.5 h-2.5" />{result.parsedModel}
                                    </div>
                                )}
                            </div>
                        )}
                        {/* Analysis content */}
                        <div className="p-3">
                            <div className="prose prose-sm prose-invert max-w-none text-[12px] text-neutral-200 leading-relaxed prose-p:my-1 prose-headings:my-1.5 prose-headings:text-white prose-strong:text-white prose-code:text-white/80 prose-code:bg-white/10 prose-code:px-1 prose-code:rounded">
                                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.analysis}</ReactMarkdown>
                            </div>
                        </div>
                        {/* Interactive Prompt Card */}
                        {result.parsedPrompt && (
                            <div className="border-t border-white/[0.04]">
                                <div className="relative rounded-b-xl overflow-hidden bg-gradient-to-b from-amber-500/[0.04] to-transparent">
                                    {/* Card toolbar */}
                                    <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/[0.03]">
                                        <div className="flex items-center gap-1.5">
                                            <Wand2 className="w-2.5 h-2.5 text-amber-400" />
                                            <span className="text-[8px] text-amber-400 uppercase tracking-wider font-bold">Prompt</span>
                                            {editedPrompts[toolCallId] && editedPrompts[toolCallId] !== result.parsedPrompt && (
                                                <span className="px-1 py-0.5 rounded text-[7px] font-bold bg-amber-500/20 text-amber-300">EDITED</span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-0.5">
                                            {editedPrompts[toolCallId] && editedPrompts[toolCallId] !== result.parsedPrompt && (
                                                <button onClick={() => setEditedPrompts(prev => { const n = { ...prev }; delete n[toolCallId]; return n; })} className="px-1.5 py-0.5 rounded text-[8px] text-white/40 hover:text-white/70 hover:bg-white/5 transition-all">Reset</button>
                                            )}
                                            <button onClick={() => copyToClipboard(editedPrompts[toolCallId] ?? result.parsedPrompt)} className="px-1.5 py-0.5 rounded text-[8px] text-white/40 hover:text-white/70 hover:bg-white/5 transition-all flex items-center gap-0.5">
                                                {copiedUrl ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                                                {copiedUrl ? 'Copied' : 'Copy'}
                                            </button>
                                            <button
                                                onClick={() => {
                                                    const text = editedPrompts[toolCallId] ?? result.parsedPrompt;
                                                    const blob = new Blob([text], { type: 'text/plain' });
                                                    const url = URL.createObjectURL(blob);
                                                    const a = document.createElement('a');
                                                    a.href = url; a.download = `prompt-${Date.now()}.txt`;
                                                    document.body.appendChild(a); a.click();
                                                    document.body.removeChild(a); URL.revokeObjectURL(url);
                                                }}
                                                className="px-1.5 py-0.5 rounded text-[8px] text-white/40 hover:text-white/70 hover:bg-white/5 transition-all flex items-center gap-0.5"
                                            >
                                                <Download className="w-2.5 h-2.5" /> .txt
                                            </button>
                                        </div>
                                    </div>
                                    {/* Editable prompt */}
                                    <textarea
                                        value={editedPrompts[toolCallId] ?? result.parsedPrompt}
                                        onChange={(e) => setEditedPrompts(prev => ({ ...prev, [toolCallId]: e.target.value }))}
                                        className="w-full text-[11px] text-neutral-300 leading-relaxed bg-transparent px-3 py-2 font-mono resize-y min-h-[50px] max-h-[180px] focus:outline-none transition-colors border-0"
                                        rows={3}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                    {/* Detected characters tags */}
                    {!result.hasFamousCharacters && result.detectedCharacters?.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                            {result.detectedCharacters.map((c: string, i: number) => (
                                <span key={i} className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-pink-500/10 text-pink-400 border border-pink-500/15">{c}</span>
                            ))}
                        </div>
                    )}
                </div>
            );
        }

        // Generic with message
        if (result?.message && typeof result.message === 'string') {
            return (
                <div key={toolCallId} className="mt-2 text-[11px] text-neutral-400 flex items-center gap-2">
                    {result.message}
                    {toolName === 'query_history' && result?.count && (
                        <span className="text-neutral-600">({result.count} total)</span>
                    )}
                </div>
            );
        }

        return null;
    };

    return (
        <>
            {/* Full Height Sidebar */}
            <div
                className={`fixed top-0 right-0 bottom-0 w-full sm:w-[400px] flex flex-col z-[100] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${isOpen ? 'translate-x-0' : 'translate-x-full'} ${
                    isLightTheme
                        ? 'bg-white/95 backdrop-blur-xl border-l border-slate-200/60 shadow-2xl'
                        : 'border-l border-white/[0.04]'
                }`}
                style={isLightTheme ? undefined : { background: 'linear-gradient(to bottom, rgba(8,8,14,0.92), rgba(6,6,10,0.95))' }}
            >
                {/* Left edge reflection */}
                {!isLightTheme && <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-white/10 to-transparent" />}
                {/* Ambient glow */}
                {!isLightTheme && <div className={`absolute top-20 -left-20 w-40 h-60 bg-gradient-to-br ${themeGradient} opacity-10 rounded-full blur-[100px] pointer-events-none`} />}

                {/* Header */}
                <div className="relative p-5 flex items-center justify-between shrink-0">
                    <div className={`absolute inset-x-0 bottom-0 h-px ${isLightTheme ? 'bg-slate-200/60' : 'bg-gradient-to-r from-transparent via-white/[0.06] to-transparent'}`} />
                    <div className="flex items-center gap-3">
                        <div
                            onClick={() => handleOpenChange(false)}
                            className="group/icon relative w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer transition-all duration-300 hover:scale-105"
                            title="Close Chat"
                        >
                            <FlyPicLogo size={44} gradient={themeGradient} className="absolute inset-0 group-hover/icon:hidden drop-shadow-[0_0_8px_rgba(139,92,246,0.25)]" />
                            <div className={`absolute inset-0 rounded-xl bg-gradient-to-br ${themeGradient} hidden group-hover/icon:flex items-center justify-center`}>
                                <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                <X className="w-5 h-5 text-white relative z-10" strokeWidth={2.5} />
                            </div>
                        </div>
                        <div>
                            <h3 className={`font-bold text-base tracking-tight ${isLightTheme ? 'text-slate-900' : 'text-white'}`}>FlyPic Agent</h3>
                            <div className="flex items-center gap-2 mt-0.5">
                                <div className="relative">
                                    <div className={`w-1.5 h-1.5 rounded-full bg-gradient-to-br ${themeGradient} shadow-[0_0_8px_2px_rgba(139,92,246,0.3)]`} />
                                    <div className={`absolute inset-0 w-1.5 h-1.5 rounded-full bg-gradient-to-br ${themeGradient} animate-ping opacity-30`} />
                                </div>
                                <span className={`text-[9px] uppercase tracking-[0.2em] font-semibold ${isLightTheme ? 'text-slate-400' : 'text-neutral-500'}`}>Online</span>
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setAutopilotMode((v) => !v)}
                            className={`relative px-2.5 py-2 rounded-xl transition-all duration-300 overflow-hidden flex items-center gap-1.5 ${
                                autopilotMode
                                    ? 'bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white border border-violet-500/50 shadow-[0_0_20px_-4px_rgba(139,92,246,0.6)]'
                                    : (isLightTheme ? 'text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/60' : 'text-neutral-500 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] hover:border-white/[0.08]')
                            }`}
                            title={autopilotMode ? 'Autopilot on — I\'ll drive the studio UI' : 'Turn on Autopilot — I\'ll navigate + fill prompts for you'}
                        >
                            <MousePointerClick className="w-3.5 h-3.5 relative z-10" strokeWidth={1.8} />
                            <span className="text-[10px] font-bold uppercase tracking-wider relative z-10">Autopilot</span>
                        </button>
                        <button
                            onClick={startNewChat}
                            className={`relative p-2.5 rounded-xl transition-all duration-300 overflow-hidden ${isLightTheme ? 'text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/60' : 'text-neutral-600 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] hover:border-white/[0.08]'}`}
                            title="New Chat"
                        >
                            <Plus className="w-4 h-4 relative z-10" strokeWidth={1.5} />
                        </button>
                        <button
                            onClick={() => { setShowHistory(!showHistory); setShowSettings(false); if (!showHistory) fetchSessions(); }}
                            className={`relative p-2.5 rounded-xl transition-all duration-300 overflow-hidden ${
                                showHistory
                                    ? isLightTheme ? 'bg-slate-100 border border-slate-200 text-slate-900' : `bg-gradient-to-b ${themeGradient} bg-opacity-15 border border-white/15 text-white`
                                    : isLightTheme ? 'text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/60' : 'text-neutral-600 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] hover:border-white/[0.08]'
                            }`}
                            title="Chat History"
                        >
                            <MessageSquare className="w-4 h-4 relative z-10" strokeWidth={1.5} />
                        </button>
                        <button
                            onClick={() => { setShowSettings(!showSettings); setShowHistory(false); }}
                            className={`relative p-2.5 rounded-xl transition-all duration-300 overflow-hidden ${
                                showSettings
                                    ? isLightTheme ? 'bg-slate-100 border border-slate-200 text-slate-900' : `bg-gradient-to-b ${themeGradient} bg-opacity-15 border border-white/15 text-white`
                                    : isLightTheme ? 'text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/60' : 'text-neutral-600 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] hover:border-white/[0.08]'
                            }`}
                            title="Settings"
                        >
                            <Settings className="w-4 h-4 relative z-10" strokeWidth={1.5} />
                        </button>
                        <button
                            onClick={() => handleOpenChange(false)}
                            className={`p-2.5 rounded-xl transition-all duration-300 ml-0.5 ${isLightTheme ? 'text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/60' : 'text-neutral-600 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.04] hover:border-white/[0.08]'}`}
                        >
                            <ChevronRight className="w-4 h-4" strokeWidth={2} />
                        </button>
                    </div>
                </div>

                {/* Settings Panel */}
                {showSettings && (
                    <div className="relative p-4 space-y-3">
                        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                        <div className="p-3 rounded-xl border border-white/[0.04] bg-white/[0.02]">
                            <p className="text-[9px] text-neutral-600 uppercase tracking-widest font-semibold mb-1">Connected to</p>
                            <p className="text-xs text-white font-medium">Design Agent API</p>
                            <p className="text-[10px] text-neutral-600 mt-0.5">Same tools and history as the main Design Agent chat. Unlimited with your own AI keys.</p>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-neutral-500">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Model: DeepSeek V3.2 · Vision: Qwen VL 235B
                        </div>
                    </div>
                )}

                {/* History Panel */}
                {showHistory && (
                    <div className="relative p-4 space-y-2 max-h-[50vh] overflow-y-auto border-b border-white/[0.04]">
                        <div className="flex items-center justify-between mb-2">
                            <span className={`text-[10px] uppercase tracking-widest font-bold ${isLightTheme ? 'text-slate-500' : 'text-neutral-500'}`}>Chat History</span>
                            <button onClick={() => setShowHistory(false)} className="p-1 rounded-lg hover:bg-white/10">
                                <X className="w-3 h-3 text-neutral-500" />
                            </button>
                        </div>
                        {sessionsLoading ? (
                            <div className="flex items-center justify-center py-6">
                                <Loader2 className="w-5 h-5 animate-spin text-neutral-500" />
                            </div>
                        ) : sessions.length === 0 ? (
                            <p className={`text-xs text-center py-6 ${isLightTheme ? 'text-slate-400' : 'text-neutral-600'}`}>No previous chats</p>
                        ) : (
                            sessions.map(s => (
                                <div
                                    key={s.id}
                                    className={`group flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all ${
                                        currentSessionId === s.id
                                            ? isLightTheme ? 'bg-purple-50 border border-purple-200' : 'bg-white/[0.06] border border-white/[0.1]'
                                            : isLightTheme ? 'hover:bg-slate-50 border border-transparent' : 'hover:bg-white/[0.03] border border-transparent'
                                    }`}
                                    onClick={() => loadSession(s.id)}
                                >
                                    <MessageSquare className={`w-4 h-4 flex-shrink-0 ${currentSessionId === s.id ? 'text-purple-400' : isLightTheme ? 'text-slate-400' : 'text-neutral-600'}`} />
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-xs font-medium truncate ${isLightTheme ? 'text-slate-700' : 'text-neutral-300'}`}>
                                            {s.title || 'Untitled Chat'}
                                        </p>
                                        <div className="flex items-center gap-2 mt-0.5">
                                            <span className={`text-[9px] ${isLightTheme ? 'text-slate-400' : 'text-neutral-600'}`}>
                                                {new Date(s.updatedAt || s.createdAt).toLocaleDateString()}
                                            </span>
                                            {s.messageCount > 0 && (
                                                <span className={`text-[9px] ${isLightTheme ? 'text-slate-400' : 'text-neutral-600'}`}>
                                                    {s.messageCount} msgs
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <button
                                        onClick={(e) => { e.stopPropagation(); deleteSessionById(s.id); }}
                                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-500/20 text-neutral-600 hover:text-red-400 transition-all"
                                        title="Delete"
                                    >
                                        <Trash2 className="w-3 h-3" />
                                    </button>
                                </div>
                            ))
                        )}
                    </div>
                )}

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5 scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">
                    {/* Autopilot activity is folded into the regular message stream below so
                        the conversation feels continuous — a slim status chip keeps the user
                        oriented while commands are running. */}
                    {autopilotMode && (activeRuns.size > 0 || pendingTasks.length > 0) && (
                        <div className="flex flex-wrap items-center gap-2">
                            {activeRuns.size > 0 && (
                                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-violet-500/20 bg-violet-500/[0.06]">
                                    <Loader2 className="w-3 h-3 text-violet-300 animate-spin" />
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
                                        {activeRuns.size === 1 ? 'Driving the studio…' : `${activeRuns.size} tasks running`}
                                    </span>
                                </div>
                            )}
                            {pendingTasks.map((t) => (
                                <div key={t.id} className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-amber-500/20 bg-amber-500/[0.06]">
                                    <span className="relative flex w-2 h-2">
                                        <span className="absolute inset-0 bg-amber-400/60 rounded-full animate-ping" />
                                        <span className="relative bg-amber-400 rounded-full w-2 h-2" />
                                    </span>
                                    <span className="text-[10px] font-semibold text-amber-200 truncate max-w-[180px]" title={t.label}>
                                        Rendering: {t.label}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    {messages.length === 0 && (
                        <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
                            <div className="mb-2">
                                <FlyPicLogo size={64} gradient={themeGradient} className="drop-shadow-[0_0_15px_rgba(139,92,246,0.2)]" />
                            </div>
                            <div>
                                <p className={`text-base font-semibold ${isLightTheme ? 'text-slate-900' : 'text-white/80'}`}>How can I help you?</p>
                                <p className={`text-xs mt-1 ${isLightTheme ? 'text-slate-500' : 'text-neutral-600'}`}>I can generate images, check history, and run workflows.</p>
                            </div>
                            <div className="grid grid-cols-1 gap-2 w-full mt-4">
                                <button onClick={() => setLocalInput("Generate a cyberpunk city")} className={`group/sug relative text-xs p-3.5 rounded-xl text-left transition-all duration-300 overflow-hidden ${isLightTheme ? 'text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/60 hover:border-slate-300 hover:shadow-md' : 'text-neutral-500 hover:text-white bg-gradient-to-b from-white/[0.03] to-white/[0.01] border border-white/[0.04] hover:border-white/[0.1] hover:shadow-[0_0_15px_-6px_rgba(139,92,246,0.2)]'}`}>
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/0 group-hover/sug:via-white/10 to-transparent transition-all duration-500" />
                                    <Sparkles className="w-3 h-3 inline mr-2 text-current opacity-40" />"Generate a cyberpunk city"
                                </button>
                                <button onClick={() => setLocalInput("Show my recent images")} className={`group/sug relative text-xs p-3.5 rounded-xl text-left transition-all duration-300 overflow-hidden ${isLightTheme ? 'text-slate-500 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/60 hover:border-slate-300 hover:shadow-md' : 'text-neutral-500 hover:text-white bg-gradient-to-b from-white/[0.03] to-white/[0.01] border border-white/[0.04] hover:border-white/[0.1] hover:shadow-[0_0_15px_-6px_rgba(139,92,246,0.2)]'}`}>
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/0 group-hover/sug:via-white/10 to-transparent transition-all duration-500" />
                                    <ImageIcon className="w-3 h-3 inline mr-2 text-current opacity-40" />"Show my recent images"
                                </button>
                            </div>
                        </div>
                    )}

                    {messages.map((m: any) => {
                        const content = getMessageContent(m);
                        const toolParts = m.parts?.filter((p: any) => {
                            const t = p.type || '';
                            return (t.startsWith('tool-') && t !== 'tool-invocation') || t === 'dynamic-tool' || p.toolName;
                        }) || [];
                        const hasTools = toolParts.length > 0;
                        // Inline autopilot gallery strip (from searchHistory).
                        const galleryPart = m.parts?.find((p: any) => p?.type === 'autopilot-gallery');
                        if (galleryPart) {
                            return (
                                <AutopilotGalleryRow
                                    key={m.id}
                                    query={galleryPart.query}
                                    items={galleryPart.items || []}
                                    onPick={(id: string) => {
                                        autonomyBus.emit({ kind: 'previewHistory', generationId: id });
                                    }}
                                />
                            );
                        }
                        // Inline result card for a completed autopilot generation.
                        const resultPart = m.parts?.find((p: any) => p?.type === 'autopilot-result');
                        if (resultPart) {
                            return (
                                <AutopilotResultCard
                                    key={m.id}
                                    label={resultPart.label}
                                    imageUrl={resultPart.imageUrl}
                                    prompt={resultPart.prompt}
                                    mediaType={resultPart.mediaType}
                                    onOpen={() => setResultPreview({
                                        imageUrl: resultPart.imageUrl,
                                        prompt: resultPart.prompt,
                                        mediaType: resultPart.mediaType,
                                        generationId: resultPart.generationId,
                                    })}
                                />
                            );
                        }
                        if (m.role === 'assistant' && !content && !hasTools) return null;
                        return (
                        <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-[85%] min-w-0 rounded-2xl p-3.5 text-sm leading-relaxed overflow-hidden ${m.role === 'user'
                                ? 'relative overflow-hidden text-white rounded-tr-sm'
                                : isLightTheme
                                    ? 'relative bg-slate-100/80 text-slate-800 rounded-tl-sm border border-slate-200/60'
                                    : 'relative bg-gradient-to-b from-white/[0.05] to-white/[0.02] text-neutral-200 rounded-tl-sm border border-white/[0.06]'
                            }`}>
                                {m.role === 'user' && (
                                    <>
                                        <div className={`absolute inset-0 bg-gradient-to-r ${themeGradient}`} />
                                        <div className="absolute inset-0 bg-gradient-to-b from-white/10 to-transparent" />
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                    </>
                                )}
                                {m.role !== 'user' && (
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/8 to-transparent" />
                                )}
                                {/* Text content */}
                                {content && (
                                    m.role === 'assistant' ? (
                                        <div className="relative z-10 prose prose-sm prose-invert max-w-none prose-p:my-1 prose-strong:text-white prose-code:text-white/80 prose-code:bg-white/10 prose-code:px-1 prose-code:rounded prose-a:text-white/70">
                                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
                                        </div>
                                    ) : (
                                        <span className="relative z-10 whitespace-pre-wrap">{content}</span>
                                    )
                                )}
                                {/* Tool invocations — AI SDK v6 format */}
                                <span className="relative z-10">
                                    {toolParts.map((tp: any) => {
                                        const toolName = tp.toolName || tp.type?.replace(/^tool-/, '');
                                        const state = tp.state === 'result' ? 'result' : (tp.output !== undefined ? 'result' : 'call');
                                        const result = tp.output || tp.result;
                                        return renderToolInvocation({ toolName, toolCallId: tp.toolCallId || tp.type, state, result });
                                    })}
                                    {/* Legacy format fallback */}
                                    {m.toolInvocations?.map((ti: any) => renderToolInvocation(ti))}
                                </span>
                            </div>
                        </div>
                        );
                    })}

                    {isChatLoading && messages[messages.length - 1]?.role !== 'assistant' && (
                        <div className="flex justify-start">
                            <div className={`relative rounded-2xl p-4 rounded-tl-sm flex gap-2 items-center h-10 overflow-hidden ${isLightTheme ? 'bg-slate-100/80 border border-slate-200/60' : 'bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06]'}`}>
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/8 to-transparent" />
                                <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                                <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                                <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce"></span>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                {/* Attached Images Bar */}
                {attachedImages.length > 0 && (
                    <div className="relative px-5 pt-3 shrink-0">
                        <div className="flex items-center gap-2 p-2.5 rounded-xl border border-white/10 bg-white/[0.04]">
                            <ImageIcon className="w-3 h-3 text-white/60 flex-shrink-0" />
                            <div className="flex gap-1.5 flex-1 overflow-x-auto">
                                {attachedImages.map((img, idx) => (
                                    <div key={idx} className="group/img relative w-10 h-10 rounded-lg overflow-hidden border border-white/[0.08] flex-shrink-0">
                                        <img src={img} alt="" className="w-full h-full object-cover" />
                                        <button onClick={() => setAttachedImages(prev => prev.filter((_, i) => i !== idx))} className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover/img:opacity-100 transition-opacity">
                                            <X className="w-3 h-3 text-white" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                            <button onClick={() => setAttachedImages([])} className="text-[9px] text-red-400/60 hover:text-red-400 px-1.5 py-0.5 rounded border border-red-500/10 hover:border-red-500/20 transition-all">Clear</button>
                        </div>
                    </div>
                )}

                {/* Input */}
                <div className="relative p-5 shrink-0">
                    <div className={`absolute inset-x-0 top-0 h-px ${isLightTheme ? 'bg-slate-200/60' : 'bg-gradient-to-r from-transparent via-white/[0.06] to-transparent'}`} />
                    <form onSubmit={handleFormSubmit} className="flex gap-2.5">
                        <button
                            type="button"
                            onClick={toggleRecording}
                            className={`relative p-3 rounded-xl transition-all duration-300 overflow-hidden ${isRecording
                                ? 'bg-red-50 text-red-500 animate-pulse border border-red-200'
                                : isLightTheme
                                    ? 'bg-slate-50 text-slate-500 hover:text-slate-900 border border-slate-200/60 hover:bg-slate-100'
                                    : 'bg-gradient-to-b from-white/[0.05] to-white/[0.02] text-neutral-500 hover:text-white border border-white/[0.06] hover:border-white/[0.1]'
                                }`}
                        >
                            {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        </button>

                        {/* Image upload */}
                        <button
                            type="button"
                            onClick={() => imageInputRef.current?.click()}
                            disabled={isUploading}
                            className={`relative p-3 rounded-xl transition-all duration-300 overflow-hidden disabled:opacity-50 ${
                                attachedImages.length > 0
                                    ? isLightTheme ? 'bg-slate-100 text-slate-900 border border-slate-200' : 'bg-white/10 text-white border border-white/15'
                                    : isLightTheme ? 'bg-slate-50 text-slate-500 hover:text-slate-900 border border-slate-200/60 hover:bg-slate-100' : 'bg-gradient-to-b from-white/[0.05] to-white/[0.02] text-neutral-500 hover:text-white border border-white/[0.06] hover:border-white/[0.1]'
                            }`}
                        >
                            {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                        </button>
                        <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

                        <input
                            className={`flex-1 rounded-xl px-4 py-3 text-sm focus:outline-none transition-all duration-300 font-light ${
                                isLightTheme
                                    ? 'bg-slate-50 border border-slate-200/60 text-slate-900 placeholder:text-slate-400 focus:border-slate-300'
                                    : 'bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] text-white placeholder:text-neutral-700 focus:border-white/20'
                            }`}
                            value={localInput}
                            onChange={(e) => setLocalInput(e.target.value)}
                            placeholder={isRecording ? "Listening..." : "Type a message..."}
                        />

                        <button
                            type="submit"
                            disabled={isChatLoading || !localInput.trim()}
                            className="group/send relative p-3 rounded-xl overflow-hidden text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-300 hover:scale-105 hover:shadow-[0_0_20px_-4px_rgba(139,92,246,0.4)]"
                        >
                            <div className={`absolute inset-0 bg-gradient-to-r ${themeGradient}`} />
                            <div className="absolute inset-0 bg-gradient-to-b from-white/15 to-transparent" />
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                            <Send className="w-4 h-4 relative z-10" strokeWidth={2} />
                        </button>
                    </form>
                </div>

            </div>

            {/* ═══ Autopilot Result Modal ═══ */}
            {resultPreview && (
                <AutopilotResultModal preview={resultPreview} onClose={() => setResultPreview(null)} />
            )}

            {/* ═══ Image Focus Modal ═══ */}
            {focusedImage && (
                <div
                    className="fixed inset-0 z-[200] bg-black/95 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
                    onClick={() => setFocusedImage(null)}
                >
                    {/* Close button */}
                    <button
                        onClick={() => setFocusedImage(null)}
                        className="absolute top-3 right-3 sm:top-4 sm:right-4 p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-400 hover:text-white transition-all z-10"
                    >
                        <X className="w-5 h-5" />
                    </button>

                    <div
                        className="w-full max-w-3xl max-h-[90dvh] bg-[#0a0a0a] rounded-2xl overflow-hidden flex flex-col border border-white/10 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Media section */}
                        <div className="flex-1 min-h-[200px] bg-black flex items-center justify-center p-3 sm:p-4 overflow-hidden">
                            {focusedImage.isVideo ? (
                                <video
                                    src={focusedImage.url}
                                    controls
                                    autoPlay
                                    className="max-w-full max-h-[50dvh] sm:max-h-[60dvh] rounded-lg"
                                />
                            ) : (
                                <img
                                    src={focusedImage.url}
                                    alt="Focused image"
                                    className="max-w-full max-h-[50dvh] sm:max-h-[60dvh] object-contain rounded-lg"
                                />
                            )}
                        </div>

                        {/* Details section */}
                        <div className="border-t border-white/10 p-4 space-y-3 overflow-y-auto max-h-[30dvh]">
                            {/* Prompt */}
                            {focusedImage.prompt && (
                                <div>
                                    <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-1">Prompt</h4>
                                    <p className="text-xs text-neutral-200 leading-relaxed">{focusedImage.prompt}</p>
                                </div>
                            )}

                            {/* Metadata row */}
                            <div className="flex flex-wrap items-center gap-3">
                                {focusedImage.createdAt && (
                                    <div>
                                        <h4 className="text-[10px] uppercase tracking-wider text-neutral-500">Created</h4>
                                        <p className="text-xs text-neutral-300">
                                            {new Date(focusedImage.createdAt).toLocaleDateString('en-US', {
                                                month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
                                            })}
                                        </p>
                                    </div>
                                )}
                                {focusedImage.projectName && (
                                    <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-purple-500/10 border border-purple-500/20 rounded-full text-[10px] text-purple-400">
                                        <Briefcase className="w-3 h-3" />
                                        {focusedImage.projectName}
                                    </span>
                                )}
                            </div>

                            {/* Action buttons */}
                            <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.06]">
                                <button
                                    onClick={() => downloadImage(focusedImage.url, focusedImage.isVideo ? 'mp4' : 'png')}
                                    className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/15 text-white text-xs font-medium rounded-lg transition-all"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    {focusedImage.isVideo ? 'Download Video' : 'Download Image'}
                                </button>
                                <button
                                    onClick={() => {
                                        setLocalInput(`Generate similar: ${focusedImage.prompt || 'similar style'}`);
                                        setFocusedImage(null);
                                    }}
                                    className="flex items-center gap-2 px-4 py-2 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 text-xs font-medium rounded-lg transition-all"
                                >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    Generate Similar
                                </button>
                                <button
                                    onClick={() => copyToClipboard(focusedImage.url)}
                                    className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white text-xs font-medium rounded-lg transition-all"
                                >
                                    {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                    {copiedUrl ? 'Copied!' : 'Copy URL'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

// ── Autopilot inline gallery row ──────────────────────────────────

// ── Completed-generation card (inline in chat) ────────────────────

function AutopilotResultCard({
    label, imageUrl, prompt, mediaType, onOpen,
}: {
    label: string;
    imageUrl: string;
    prompt?: string;
    mediaType?: 'image' | 'video';
    onOpen: () => void;
}) {
    return (
        <div className="flex justify-start">
            <button
                onClick={onOpen}
                className="group relative max-w-[280px] w-full rounded-2xl overflow-hidden border border-emerald-500/20 bg-gradient-to-b from-emerald-500/[0.06] to-white/[0.02] hover:border-emerald-400/40 transition-all shadow-[0_4px_20px_-8px_rgba(16,185,129,0.2)] hover:shadow-[0_8px_32px_-8px_rgba(16,185,129,0.4)]"
            >
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/40 to-transparent" />
                <div className="relative aspect-square bg-black/40">
                    {mediaType === 'video' ? (
                        <video src={imageUrl} className="absolute inset-0 w-full h-full object-cover" muted loop playsInline autoPlay />
                    ) : (
                        <img src={imageUrl} alt={prompt || label} className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-80" />
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-emerald-500/90 text-white text-[9px] font-bold uppercase tracking-wider">
                        ✓ Ready
                    </span>
                </div>
                <div className="p-3 text-left">
                    <p className="text-[11px] text-neutral-300 line-clamp-2">{prompt || label}</p>
                    <p className="text-[10px] text-emerald-400 mt-1.5 font-medium uppercase tracking-wider">Tap to preview</p>
                </div>
            </button>
        </div>
    );
}

// ── Preview modal (reopens a result card) ─────────────────────────

function AutopilotResultModal({ preview, onClose }: { preview: { imageUrl: string; prompt?: string; mediaType?: 'image' | 'video'; generationId?: string }; onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4" onClick={onClose}>
            <div className="absolute inset-0 bg-black/80 backdrop-blur-md" />
            <div className="relative max-w-4xl w-full max-h-[90vh] rounded-2xl overflow-hidden bg-[#0a0a12] border border-white/10 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)]" onClick={(e) => e.stopPropagation()}>
                <button onClick={onClose} className="absolute top-3 right-3 z-10 p-2 rounded-xl bg-black/50 hover:bg-black/80 text-white border border-white/10" title="Close (Esc)">
                    <X className="w-4 h-4" />
                </button>
                <div className="relative bg-black flex items-center justify-center" style={{ maxHeight: '75vh' }}>
                    {preview.mediaType === 'video' ? (
                        <video src={preview.imageUrl} controls className="max-w-full max-h-[75vh] object-contain" autoPlay />
                    ) : (
                        <img src={preview.imageUrl} alt={preview.prompt} className="max-w-full max-h-[75vh] object-contain" />
                    )}
                </div>
                {preview.prompt && (
                    <div className="p-4 border-t border-white/5">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-1">Prompt</p>
                        <p className="text-sm text-neutral-300 leading-relaxed">{preview.prompt}</p>
                    </div>
                )}
            </div>
        </div>
    );
}

function AutopilotGalleryRow({
    query,
    items,
    onPick,
}: {
    query: string;
    items: Array<{ alias: string; id: string; imageUrl: string; prompt?: string }>;
    onPick: (id: string) => void;
}) {
    return (
        <div className="flex justify-start">
            <div className="relative max-w-full min-w-0 rounded-2xl p-3.5 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.08] rounded-tl-sm">
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/20 to-transparent" />
                <p className="text-[10px] uppercase tracking-wider text-violet-300 font-semibold mb-2">
                    Matches for "{query}"
                </p>
                <div className="flex gap-2 overflow-x-auto scrollbar-thin scrollbar-thumb-white/10 pb-1 -mx-1 px-1">
                    {items.map((it) => (
                        <button
                            key={it.id}
                            onClick={() => onPick(it.id)}
                            title={it.prompt || it.alias}
                            className="group relative shrink-0 w-[92px] rounded-xl overflow-hidden border border-white/[0.08] bg-neutral-900 hover:border-violet-500/40 hover:shadow-[0_0_16px_-4px_rgba(139,92,246,0.4)] transition-all"
                        >
                            <div className="aspect-square relative">
                                <img
                                    src={it.imageUrl}
                                    alt={it.prompt || it.alias}
                                    className="absolute inset-0 w-full h-full object-cover"
                                    loading="lazy"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-80" />
                                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-[9px] font-bold uppercase tracking-wider shadow-lg">
                                    {it.alias}
                                </span>
                            </div>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
