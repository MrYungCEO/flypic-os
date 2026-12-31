/**
 * ComfyUI WebSocket event stream (server-only).
 *
 * ComfyUI only sends step `progress` to the client_id that queued the prompt,
 * so the process keeps one connection under a fixed client id and fans
 * messages out by prompt_id. Reconnects with backoff while anyone listens.
 */

import NextBundledWebSocket from 'next/dist/compiled/ws';
import { comfyWsUrl } from '../config';

export interface ComfyWsMessage {
    type: string;
    data: Record<string, unknown> & { prompt_id?: string };
}

type Listener = (msg: ComfyWsMessage) => void;

interface MinimalSocket {
    onopen: (() => void) | null;
    onmessage: ((ev: { data: unknown }) => void) | null;
    onclose: (() => void) | null;
    onerror: ((ev: unknown) => void) | null;
    close(): void;
    readyState: number;
}

type SocketCtor = new (url: string) => MinimalSocket;

function socketCtor(): SocketCtor {
    const native = (globalThis as { WebSocket?: SocketCtor }).WebSocket;
    if (typeof native === 'function') return native;
    // Node < 22 has no global WebSocket; Next ships a compiled `ws` with the
    // same browser-style onopen/onmessage API, so no extra dependency is needed.
    return NextBundledWebSocket as unknown as SocketCtor;
}

export class ComfyEventStream {
    readonly clientId = `flypic-${Math.random().toString(36).slice(2, 10)}`;
    private socket: MinimalSocket | null = null;
    private listeners = new Set<Listener>();
    private connecting = false;
    private retryMs = 1_000;
    private retryTimer: ReturnType<typeof setTimeout> | null = null;
    connected = false;

    subscribe(fn: Listener): () => void {
        this.listeners.add(fn);
        void this.ensureConnected();
        return () => {
            this.listeners.delete(fn);
            if (!this.listeners.size) this.close();
        };
    }

    /** Resolves once the socket is open (or after a short grace period if ComfyUI is down). */
    async ensureConnected(timeoutMs = 3_000): Promise<boolean> {
        if (this.connected) return true;
        if (!this.connecting) void this.connect();
        const started = Date.now();
        while (!this.connected && Date.now() - started < timeoutMs) {
            await new Promise(r => setTimeout(r, 50));
        }
        return this.connected;
    }

    private async connect() {
        if (this.connecting || this.connected) return;
        this.connecting = true;
        try {
            const Ctor = socketCtor();
            const socket = new Ctor(comfyWsUrl(this.clientId));
            this.socket = socket;
            socket.onopen = () => {
                this.connected = true;
                this.connecting = false;
                this.retryMs = 1_000;
            };
            socket.onmessage = (ev) => {
                // Binary frames are latent previews; only JSON events matter here.
                if (typeof ev.data !== 'string') return;
                let msg: ComfyWsMessage;
                try { msg = JSON.parse(ev.data); } catch { return; }
                for (const fn of this.listeners) {
                    try { fn(msg); } catch (err) { console.error('[comfyui:ws] listener failed', err); }
                }
            };
            socket.onerror = () => { /* onclose follows */ };
            socket.onclose = () => {
                this.connected = false;
                this.connecting = false;
                this.socket = null;
                this.scheduleReconnect();
            };
        } catch (err) {
            console.error('[comfyui:ws] connect failed', err);
            this.connecting = false;
            this.scheduleReconnect();
        }
    }

    private scheduleReconnect() {
        if (!this.listeners.size || this.retryTimer) return;
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            void this.connect();
        }, this.retryMs);
        this.retryMs = Math.min(this.retryMs * 2, 15_000);
    }

    private close() {
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = null;
        this.socket?.close();
        this.socket = null;
        this.connected = false;
    }
}
