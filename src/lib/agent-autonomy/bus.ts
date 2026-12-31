'use client';

/**
 * Agent Autonomy Bus
 *
 * A tiny client-side command bus that lets the side-panel agent drive the
 * app UI — navigate between tabs, fill prompts, click generate — instead of
 * generating images in-chat. Everything flows through `window.dispatchEvent`
 * so any component on the page can subscribe without prop-drilling.
 *
 * Design goals:
 *   - Typed commands (no stringly-typed events)
 *   - Work across lazy-loaded pages (sub via effect, auto-cleanup)
 *   - Narration channel so the agent can show "Typing prompt…" in chat
 *   - Acks so the agent knows when a step actually landed in the UI
 */

import { useEffect, useRef } from 'react';
import type { AppMode } from '@/types';

// ── Command schema ────────────────────────────────────────────────

export type AutonomyCommand =
    | { kind: 'navigate'; mode: AppMode }
    | { kind: 'setPrompt'; prompt: string; append?: boolean }
    | { kind: 'setAspectRatio'; aspectRatio: string }
    | { kind: 'setQuality'; quality: 'standard' | 'hd' | 'ultra' }
    | { kind: 'setVideoDuration'; seconds: string }
    | { kind: 'setVideoQuality'; quality: string }
    | { kind: 'selectModel'; modelId: string }
    | { kind: 'generate' }
    | { kind: 'clearReferences' }
    | { kind: 'focusPrompt' }
    // ── History-aware commands (used by Autopilot) ─────────────────
    /** Client-side: fetch history matching a query, then the AgentChat
     *  assigns aliases + pushes reference cards into the chat stream and
     *  emits `highlightHistory`. Handled by the chat layer, not a page. */
    | { kind: 'searchHistory'; query: string; limit?: number }
    /** Highlight generation cards on whichever history grid is visible —
     *  gradient outline pulse + slight scale-up. Aliases are shown as
     *  overlay labels so the user can say "preview trump 2" etc. */
    | { kind: 'highlightHistory'; items: Array<{ id: string; alias: string }> }
    /** Open the preview modal for a specific generation id. */
    | { kind: 'previewHistory'; generationId: string }
    /** Clear all highlights (e.g. when leaving history view). */
    | { kind: 'clearHighlights' }
    /** Navigate to edit mode with a chosen history image as the source
     *  plus any additional user-attached reference images. */
    | { kind: 'editFromHistory'; generationId: string; imageUrl: string; additionalImages?: string[]; prompt?: string };

export type NarrationEvent = {
    kind: 'narration';
    message: string;
    tone?: 'info' | 'success' | 'error';
    /** Which command this narration corresponds to, if any. */
    commandId?: string;
};

export type AckEvent = {
    kind: 'ack';
    commandId: string;
    ok: boolean;
    /** Optional surface that acked (e.g. "studio-client", "unified-studio"). */
    source?: string;
    /** Optional error message when ok=false. */
    message?: string;
};

type EventKind = AutonomyCommand['kind'] | 'narration' | 'ack';

interface EnvelopedCommand {
    id: string;
    command: AutonomyCommand;
}

const COMMAND_CHANNEL = 'flypic:autonomy:command';
const NARRATION_CHANNEL = 'flypic:autonomy:narration';
const ACK_CHANNEL = 'flypic:autonomy:ack';

// ── Public API ────────────────────────────────────────────────────

export const autonomyBus = {
    /** Send a command to whichever page has subscribed. Returns the command id. */
    emit(command: AutonomyCommand, id?: string): string {
        if (typeof window === 'undefined') return '';
        const commandId = id ?? generateId();
        const envelope: EnvelopedCommand = { id: commandId, command };
        window.dispatchEvent(new CustomEvent(COMMAND_CHANNEL, { detail: envelope }));
        return commandId;
    },

    /** Push a narration line to whichever UI is showing the autopilot timeline. */
    narrate(event: Omit<NarrationEvent, 'kind'>) {
        if (typeof window === 'undefined') return;
        window.dispatchEvent(new CustomEvent(NARRATION_CHANNEL, { detail: { kind: 'narration', ...event } }));
    },

    /** Ack a command — called from page subscribers when they finish. */
    ack(event: Omit<AckEvent, 'kind'>) {
        if (typeof window === 'undefined') return;
        window.dispatchEvent(new CustomEvent(ACK_CHANNEL, { detail: { kind: 'ack', ...event } }));
    },

    /**
     * Emit + wait for ack. Used by the planner when it needs to know the
     * previous step actually landed before sending the next one.
     */
    emitAndWait(command: AutonomyCommand, opts: { timeoutMs?: number } = {}): Promise<AckEvent> {
        if (typeof window === 'undefined') return Promise.reject(new Error('SSR'));
        const timeoutMs = opts.timeoutMs ?? 8000;
        const commandId = generateId();

        return new Promise((resolve, reject) => {
            const timer = window.setTimeout(() => {
                window.removeEventListener(ACK_CHANNEL, handler as EventListener);
                reject(new Error(`Autonomy command "${command.kind}" timed out after ${timeoutMs}ms`));
            }, timeoutMs);

            const handler = (evt: Event) => {
                const ack = (evt as CustomEvent<AckEvent>).detail;
                if (ack?.commandId !== commandId) return;
                window.clearTimeout(timer);
                window.removeEventListener(ACK_CHANNEL, handler as EventListener);
                resolve(ack);
            };
            window.addEventListener(ACK_CHANNEL, handler as EventListener);

            this.emit(command, commandId);
        });
    },
};

// ── React hooks ───────────────────────────────────────────────────

/**
 * Subscribe to autonomy commands filtered by kind.
 *
 *   useAutonomySubscribe(['setPrompt', 'generate'], ({ command, ack }) => {
 *     if (command.kind === 'setPrompt') setPrompt(command.prompt);
 *     if (command.kind === 'generate') triggerGenerate();
 *     ack(true);
 *   });
 *
 * The handler is given an `ack(ok, message?)` callback already pre-bound
 * with the command id. Call it so the planner knows the step landed.
 */
export function useAutonomySubscribe(
    kinds: EventKind[],
    handler: (ctx: {
        command: AutonomyCommand;
        id: string;
        ack: (ok: boolean, message?: string) => void;
    }) => void | Promise<void>,
    source = 'unknown',
) {
    // Keep the latest handler in a ref so we don't have to re-subscribe on every render.
    const handlerRef = useRef(handler);
    handlerRef.current = handler;

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const kindSet = new Set(kinds);
        const listener = (evt: Event) => {
            const envelope = (evt as CustomEvent<EnvelopedCommand>).detail;
            if (!envelope?.command) return;
            if (!kindSet.has(envelope.command.kind)) return;
            const ack = (ok: boolean, message?: string) =>
                autonomyBus.ack({ commandId: envelope.id, ok, source, message });
            try {
                const r = handlerRef.current({ command: envelope.command, id: envelope.id, ack });
                if (r && typeof (r as Promise<unknown>).catch === 'function') {
                    (r as Promise<unknown>).catch((err) =>
                        ack(false, err instanceof Error ? err.message : 'handler error'),
                    );
                }
            } catch (err) {
                ack(false, err instanceof Error ? err.message : 'handler error');
            }
        };
        window.addEventListener(COMMAND_CHANNEL, listener as EventListener);
        return () => window.removeEventListener(COMMAND_CHANNEL, listener as EventListener);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [source, ...kinds]);
}

/** Subscribe to narration — used by the AgentChat to show the autopilot timeline. */
export function useAutonomyNarration(handler: (e: NarrationEvent) => void) {
    const handlerRef = useRef(handler);
    handlerRef.current = handler;

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const listener = (evt: Event) => {
            const n = (evt as CustomEvent<NarrationEvent>).detail;
            if (n?.kind === 'narration') handlerRef.current(n);
        };
        window.addEventListener(NARRATION_CHANNEL, listener as EventListener);
        return () => window.removeEventListener(NARRATION_CHANNEL, listener as EventListener);
    }, []);
}

// ── utils ─────────────────────────────────────────────────────────

function generateId(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
