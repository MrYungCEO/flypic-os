'use client';

/**
 * Remote Autopilot Bridge
 *
 * Lives inside the studio tab. Opens an SSE connection to
 * /api/autopilot/stream and, for each command it receives, replays the
 * command through the local autonomyBus (the same bus the in-chat
 * autopilot uses) and posts the ack back to /api/autopilot/ack.
 *
 * Net effect: a headless MCP client can drive the same UI the in-chat
 * designer agent drives in autopilot mode, as long as the user has a
 * studio tab open and signed in.
 *
 * Wire-protocol with the navbar Live pill (StudioClient):
 *   - Bridge dispatches `flypic:autopilot-status` window events with
 *     detail = 'connecting' | 'connected' | 'disconnected'.
 *   - Listens for `flypic:autopilot-toggle` to start/stop manually.
 *   - Honors localStorage flag `flypic.autopilot.enabled` (default: on)
 *     so the user's choice survives reloads.
 */

import { useEffect, useRef } from 'react';
import { autonomyBus, type AutonomyCommand } from '@/lib/agent-autonomy/bus';

interface RemoteEnvelope {
    id: string;
    command: AutonomyCommand;
}

const RECONNECT_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000] as const;
const GENERATE_TIMEOUT_MS = 180_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const ENABLED_KEY = 'flypic.autopilot.enabled';

type Status = 'connecting' | 'connected' | 'disconnected';

function emitStatus(status: Status) {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('flypic:autopilot-status', { detail: status }));
}

export default function RemoteAutopilotBridge() {
    const sourceRef = useRef<EventSource | null>(null);
    const attemptRef = useRef(0);
    const stoppedRef = useRef(false);

    useEffect(() => {
        const readEnabled = (): boolean => {
            try {
                const v = window.localStorage.getItem(ENABLED_KEY);
                return v === null ? true : v === '1';
            } catch {
                return true;
            }
        };
        const writeEnabled = (on: boolean) => {
            try { window.localStorage.setItem(ENABLED_KEY, on ? '1' : '0'); } catch { /* noop */ }
        };

        const postAck = (commandId: string, ok: boolean, message?: string) => {
            void fetch('/api/autopilot/ack', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ commandId, ok, source: 'remote-bridge', message }),
            }).catch(() => { /* noop */ });
        };

        const handleCommand = async (envelope: RemoteEnvelope) => {
            const { id, command } = envelope;
            if (!command || typeof command !== 'object' || !command.kind) {
                postAck(id, false, 'invalid command envelope');
                return;
            }
            const timeoutMs = command.kind === 'generate' ? GENERATE_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
            try {
                const ack = await autonomyBus.emitAndWait(command, { timeoutMs });
                postAck(id, !!ack.ok, ack.message);
            } catch (err) {
                postAck(id, false, err instanceof Error ? err.message : 'bridge handler error');
            }
        };

        const closeSource = () => {
            sourceRef.current?.close();
            sourceRef.current = null;
        };

        const connect = () => {
            if (stoppedRef.current) return;
            emitStatus('connecting');
            const es = new EventSource('/api/autopilot/stream');
            sourceRef.current = es;

            es.addEventListener('hello', () => {
                attemptRef.current = 0;
                emitStatus('connected');
            });

            es.addEventListener('command', (evt) => {
                try {
                    const data = JSON.parse((evt as MessageEvent).data) as RemoteEnvelope;
                    void handleCommand(data);
                } catch {
                    // Ignore malformed payload — server-side validation should keep this clean.
                }
            });

            es.addEventListener('ping', () => { /* heartbeat */ });

            es.onerror = () => {
                closeSource();
                emitStatus('disconnected');
                if (stoppedRef.current) return;
                const delay = RECONNECT_BACKOFF_MS[Math.min(attemptRef.current, RECONNECT_BACKOFF_MS.length - 1)];
                attemptRef.current += 1;
                window.setTimeout(() => {
                    if (!stoppedRef.current) connect();
                }, delay);
            };
        };

        const start = () => {
            stoppedRef.current = false;
            if (!sourceRef.current) connect();
        };
        const stop = () => {
            stoppedRef.current = true;
            attemptRef.current = 0;
            closeSource();
            emitStatus('disconnected');
        };

        const onToggle = (evt: Event) => {
            const detail = (evt as CustomEvent).detail as { enabled?: boolean } | undefined;
            const next = detail?.enabled ?? !readEnabled();
            writeEnabled(next);
            if (next) start(); else stop();
        };

        window.addEventListener('flypic:autopilot-toggle', onToggle);

        if (readEnabled()) start();
        else emitStatus('disconnected');

        return () => {
            window.removeEventListener('flypic:autopilot-toggle', onToggle);
            stoppedRef.current = true;
            closeSource();
        };
    }, []);

    return null;
}
