/**
 * Remote Autopilot Channel — Upstash Redis backed.
 *
 * Bridges headless MCP clients to the in-browser autonomyBus across Vercel's
 * serverless Lambda boundaries. The previous in-memory implementation only
 * worked in a single Node process; on serverless each request can land in a
 * different Lambda, so SSE subscribers and MCP enqueuers never saw each other.
 *
 * Wire protocol (per user):
 *   presence:autopilot:{userId}  string, TTL 15s, refreshed by SSE every 5s
 *   cmd:autopilot:{userId}       list,   LPUSH by enqueue, BRPOP by SSE
 *   ack:autopilot:{commandId}    list,   LPUSH by ack route, BRPOP by enqueue
 *   narr:autopilot:{userId}      list,   LPUSH by ack route (narration kind),
 *                                        LRANGE+DEL by drainNarration
 *
 * All operations go through @upstash/redis's HTTP REST client so they work
 * from any Lambda instance.
 *
 * Required env: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN.
 * If those are missing we fall back to the legacy in-memory Map so local dev
 * keeps working without an Upstash account.
 */

import { Redis } from '@upstash/redis';
import { EventEmitter } from 'node:events';

export interface RemoteCommandEnvelope {
    id: string;
    command: Record<string, unknown> & { kind: string };
}

export interface RemoteAck {
    commandId: string;
    ok: boolean;
    source?: string;
    message?: string;
    payload?: unknown;
}

export interface RemoteNarration {
    commandId?: string;
    message: string;
    tone?: 'info' | 'success' | 'error';
}

const PRESENCE_TTL_SEC = 15;
const PRESENCE_REFRESH_MS = 5_000;
const POLL_INTERVAL_MS = 250;
const ACK_TTL_SEC = 120;
const NARRATION_CAP = 200;

const presenceKey = (userId: string) => `presence:autopilot:${userId}`;
const cmdKey = (userId: string) => `cmd:autopilot:${userId}`;
const ackKey = (commandId: string) => `ack:autopilot:${commandId}`;
const narrKey = (userId: string) => `narr:autopilot:${userId}`;

function generateId(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ─── Redis client (lazy) ────────────────────────────────────────────────────
let redisClient: Redis | null = null;
function redis(): Redis | null {
    if (redisClient) return redisClient;
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) return null;
    redisClient = new Redis({ url, token });
    return redisClient;
}

// ─── In-memory fallback (dev only — same shape as old code) ─────────────────
interface InMemChannel {
    emitter: EventEmitter;
    subscribers: number;
    waiters: Map<string, { resolve: (a: RemoteAck) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>;
    narration: RemoteNarration[];
}
const GLOBAL_KEY = '__flypic_remote_autopilot_channels_v2__';
const g = globalThis as unknown as { [GLOBAL_KEY]?: Map<string, InMemChannel> };
const memChannels: Map<string, InMemChannel> = g[GLOBAL_KEY] ?? (g[GLOBAL_KEY] = new Map());

function memGet(userId: string): InMemChannel {
    let ch = memChannels.get(userId);
    if (!ch) {
        ch = { emitter: new EventEmitter(), subscribers: 0, waiters: new Map(), narration: [] };
        ch.emitter.setMaxListeners(20);
        memChannels.set(userId, ch);
    }
    return ch;
}

// ─── Public API ─────────────────────────────────────────────────────────────
export const remoteChannel = {
    /** True if at least one browser tab is currently SSE-subscribed for this user. */
    async isConnected(userId: string): Promise<boolean> {
        const r = redis();
        if (!r) return (memChannels.get(userId)?.subscribers ?? 0) > 0;
        const exists = await r.exists(presenceKey(userId));
        return exists === 1;
    },

    /**
     * Send a command to the user's connected browser and resolve when the
     * browser posts an ack (or reject on timeout).
     */
    async enqueue(
        userId: string,
        command: Record<string, unknown> & { kind: string },
        opts: { timeoutMs?: number } = {},
    ): Promise<RemoteAck> {
        const timeoutMs = opts.timeoutMs ?? 30_000;
        const id = generateId();
        const envelope: RemoteCommandEnvelope = { id, command };
        const r = redis();

        if (!r) {
            // In-memory path (dev fallback).
            const ch = memGet(userId);
            if (ch.subscribers === 0) {
                throw new Error('No Flypic browser tab is connected for this user. Open the studio and try again.');
            }
            return new Promise<RemoteAck>((resolve, reject) => {
                const timer = setTimeout(() => {
                    ch.waiters.delete(id);
                    reject(new Error(`Remote autopilot command "${command.kind}" timed out after ${timeoutMs}ms`));
                }, timeoutMs);
                ch.waiters.set(id, { resolve, reject, timer });
                ch.emitter.emit('command', envelope);
            });
        }

        // Redis path.
        const connected = await r.exists(presenceKey(userId));
        if (connected !== 1) {
            throw new Error('No Flypic browser tab is connected for this user. Open the studio and try again.');
        }
        await r.lpush(cmdKey(userId), JSON.stringify(envelope));
        // Upstash REST has no BRPOP; poll RPOP until ack arrives or deadline passes.
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const element = await r.rpop<string>(ackKey(id));
            if (element) {
                const ack = JSON.parse(element) as RemoteAck;
                if (!ack.ok) throw new Error(ack.message || `Remote step failed (${id})`);
                return ack;
            }
            await new Promise((res) => setTimeout(res, POLL_INTERVAL_MS));
        }
        throw new Error(`Remote autopilot command "${command.kind}" timed out after ${timeoutMs}ms`);
    },

    /**
     * SSE subscribe. Returns an async iterator that yields command envelopes.
     * The caller must call release() on disconnect.
     */
    subscribe(userId: string): {
        iterator: AsyncIterable<RemoteCommandEnvelope>;
        release: () => void;
    } {
        const r = redis();

        if (!r) {
            const ch = memGet(userId);
            ch.subscribers += 1;
            const queue: RemoteCommandEnvelope[] = [];
            const waiters: Array<(v: IteratorResult<RemoteCommandEnvelope>) => void> = [];
            let closed = false;
            const onCommand = (env: RemoteCommandEnvelope) => {
                if (closed) return;
                const next = waiters.shift();
                if (next) next({ value: env, done: false });
                else queue.push(env);
            };
            ch.emitter.on('command', onCommand);
            const iterator: AsyncIterable<RemoteCommandEnvelope> = {
                [Symbol.asyncIterator]() {
                    return {
                        next() {
                            if (closed) return Promise.resolve({ value: undefined as never, done: true });
                            const queued = queue.shift();
                            if (queued) return Promise.resolve({ value: queued, done: false });
                            return new Promise<IteratorResult<RemoteCommandEnvelope>>((resolve) => waiters.push(resolve));
                        },
                        return() {
                            closed = true;
                            return Promise.resolve({ value: undefined as never, done: true });
                        },
                    };
                },
            };
            const release = () => {
                if (closed) return;
                closed = true;
                ch.emitter.off('command', onCommand);
                ch.subscribers = Math.max(0, ch.subscribers - 1);
                while (waiters.length > 0) waiters.shift()?.({ value: undefined as never, done: true });
            };
            return { iterator, release };
        }

        // Redis path: presence heartbeat + BRPOP loop on the command list.
        let closed = false;
        // Initial presence + periodic refresh.
        void r.set(presenceKey(userId), '1', { ex: PRESENCE_TTL_SEC });
        const refresh = setInterval(() => {
            if (closed) return;
            void r.set(presenceKey(userId), '1', { ex: PRESENCE_TTL_SEC }).catch(() => {});
        }, PRESENCE_REFRESH_MS);

        const iterator: AsyncIterable<RemoteCommandEnvelope> = {
            [Symbol.asyncIterator]() {
                return {
                    async next(): Promise<IteratorResult<RemoteCommandEnvelope>> {
                        while (!closed) {
                            try {
                                const element = await r.rpop<string>(cmdKey(userId));
                                if (element) {
                                    const env = JSON.parse(element) as RemoteCommandEnvelope;
                                    return { value: env, done: false };
                                }
                            } catch {
                                // Transient — fall through to sleep then retry.
                            }
                            await new Promise((res) => setTimeout(res, POLL_INTERVAL_MS));
                        }
                        return { value: undefined as never, done: true };
                    },
                    return() {
                        closed = true;
                        return Promise.resolve({ value: undefined as never, done: true });
                    },
                };
            },
        };

        const release = () => {
            if (closed) return;
            closed = true;
            clearInterval(refresh);
            void r.del(presenceKey(userId)).catch(() => {});
        };

        return { iterator, release };
    },

    /** Browser posts an ack — push to per-command ack list so enqueue's BRPOP wakes up. */
    async postAck(userId: string, ack: RemoteAck): Promise<boolean> {
        const r = redis();
        if (!r) {
            const ch = memChannels.get(userId);
            if (!ch) return false;
            const w = ch.waiters.get(ack.commandId);
            if (!w) return false;
            clearTimeout(w.timer);
            ch.waiters.delete(ack.commandId);
            if (ack.ok) w.resolve(ack);
            else w.reject(new Error(ack.message || `Remote step failed (${ack.commandId})`));
            return true;
        }
        const key = ackKey(ack.commandId);
        await r.lpush(key, JSON.stringify(ack));
        await r.expire(key, ACK_TTL_SEC);
        return true;
    },

    /** Browser posts a narration line — buffered for the next drain. */
    async postNarration(userId: string, n: RemoteNarration): Promise<void> {
        const trimmed: RemoteNarration = { ...n, message: n.message.slice(0, 500) };
        const r = redis();
        if (!r) {
            const ch = memGet(userId);
            ch.narration.push(trimmed);
            if (ch.narration.length > NARRATION_CAP) ch.narration.splice(0, ch.narration.length - NARRATION_CAP);
            return;
        }
        const key = narrKey(userId);
        await r.lpush(key, JSON.stringify(trimmed));
        await r.ltrim(key, 0, NARRATION_CAP - 1);
        await r.expire(key, 3600);
    },

    /** Drain narration buffered since the last call. */
    async drainNarration(userId: string): Promise<RemoteNarration[]> {
        const r = redis();
        if (!r) {
            const ch = memChannels.get(userId);
            if (!ch) return [];
            const out = ch.narration.slice();
            ch.narration.length = 0;
            return out;
        }
        const key = narrKey(userId);
        const items = await r.lrange<string>(key, 0, -1);
        if (items.length > 0) await r.del(key);
        // LPUSH means newest is at index 0; reverse so callers get chronological order.
        return items
            .slice()
            .reverse()
            .map((s) => {
                try { return JSON.parse(s) as RemoteNarration; } catch { return null; }
            })
            .filter((x): x is RemoteNarration => x !== null);
    },
};
