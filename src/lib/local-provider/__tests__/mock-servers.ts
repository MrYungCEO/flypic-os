/**
 * In-process mock servers for the local-provider tests: a mock FlyPic cloud
 * (the protocol endpoints), a mock storage host (media + presigned PUT) and a
 * mock ComfyUI (HTTP + /ws). Everything listens on 127.0.0.1, random ports.
 */

import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

export interface Recorded {
    method: string;
    path: string;
    auth?: string;
    protocol?: string;
    body: unknown;
    raw: Buffer;
    at: number;
}

export interface MockServer {
    url: string;
    requests: Recorded[];
    close(): Promise<void>;
}

type Handler = (req: Recorded, res: http.ServerResponse) => void | Promise<void>;

export async function startServer(handler: Handler, onServer?: (s: http.Server) => void): Promise<MockServer> {
    const requests: Recorded[] = [];
    const server = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', c => chunks.push(c));
        req.on('end', async () => {
            const raw = Buffer.concat(chunks);
            let body: unknown = undefined;
            if (/json/.test(req.headers['content-type'] ?? '')) {
                try { body = JSON.parse(raw.toString('utf8')); } catch { /* keep raw */ }
            }
            const rec: Recorded = {
                method: req.method ?? 'GET',
                path: req.url ?? '/',
                auth: req.headers.authorization,
                protocol: req.headers['x-flypic-worker-protocol'] as string | undefined,
                body,
                raw,
                at: Date.now(),
            };
            requests.push(rec);
            try {
                await handler(rec, res);
            } catch (err) {
                res.writeHead(500).end(String(err));
            }
        });
    });
    onServer?.(server);
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as AddressInfo;
    return {
        url: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
    };
}

export const json = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
};

// ── Mock cloud ──────────────────────────────────────────────────────────────
//
// A faithful port of the DEPLOYED cloud contract (feat/local-provider-cloud,
// docs/LOCAL_PROVIDER.md): src/lib/local-provider/workers.ts (register /
// heartbeat / statusFrom / sanitizeModels) and src/lib/provider-jobs/local.ts
// (claimLocalJob / leasedJob / localJobProgress / localJobUploadUrl /
// completeLocalJob). Field names, status codes and validation mirror that code;
// keep them in sync when the cloud changes. There is no /deregister route —
// the cloud deregisters on a heartbeat with `status: 'offline'`.

export const TOKEN = ['fp_live', 'test', '0123456789abcdefghij'].join('_');
/** The user the token belongs to (the cloud keys output objects by it). */
export const MOCK_USER_ID = 'u1';

const LOCAL_MODEL_ID_RE = /^[a-z0-9][a-z0-9._/-]{0,79}$/i;
const OUTPUT_EXT: Record<string, string> = {
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
};
const LOCAL_MAX_OUTPUT_BYTES = 1024 * 1024 * 1024;

export interface MockWorkerRow {
    status: string;
    comfyuiUp: boolean;
    platform: string | null;
    appVersion: string | null;
    /** Advertised models as the cloud stores them (`{ modelId, name, type }`). */
    models: { modelId: string; name: string; type: string }[];
}

/** A cloud Job row (provider 'local'), reduced to what the protocol touches. */
export interface MockJob {
    id: string;
    modelId: string;
    kind: string;
    input: Record<string, unknown>;
    output: { contentType: string; ext: string };
    /** provider_pending → provider_polling (claimed) → succeeded | failed */
    status: 'provider_pending' | 'provider_polling' | 'succeeded' | 'failed';
    leaseId: string | null;
    workerId: string | null;
    progress: number | null;
    stage: string | null;
    resultUrl: string | null;
    generationId: string | null;
    error: string | null;
    errorCode: string | null;
}

export interface MockCloud extends MockServer {
    jobs: Map<string, MockJob>;
    /** Queue a job exactly like submitLocalJob (status provider_pending). */
    enqueue(job: { id?: string; modelId: string; input: Record<string, unknown>; kind?: string; contentType?: string; ext?: string }): MockJob;
    /** The user cancels in the cloud UI: the lease becomes void (→ 409 lease_lost on the next call). */
    cancel(jobId: string): void;
    completions: { jobId: string; body: Record<string, unknown>; status: number }[];
    progress: { jobId: string; body: Record<string, unknown>; status: number }[];
    uploadUrls: { jobId: string; body: Record<string, unknown>; status: number }[];
    polls: { query: Record<string, string>; job: unknown }[];
    heartbeats: Record<string, unknown>[];
    registers: Record<string, unknown>[];
    /** Bytes PUT to presigned URLs, keyed by storage key (`local/<user>-<job>.<ext>`). */
    uploads: Map<string, Buffer>;
    rows: Map<string, MockWorkerRow>;
    /** Where presigned uploads point (default: this server). */
    uploadBase: string;
    /** The real cloud returns 15000; tests shrink it so heartbeats come fast. */
    heartbeatIntervalMs: number;
    /** Real cloud caps waitMs at 25 s; tests shrink the cap so a bad poll can't stall a run. */
    longPollMaxMs: number;
    /** Override responses (per endpoint) — for failure-injection tests. */
    overrides: {
        register?: (n: number) => [number, unknown] | undefined;
        heartbeat?: (n: number) => [number, unknown] | undefined;
        uploadUrl?: (jobId: string) => [number, unknown] | undefined;
    };
    waitFor(pred: () => boolean, timeoutMs?: number): Promise<void>;
}

/** Verbatim rule from the cloud's workers.ts `statusFrom`. */
function cloudStatusFrom(body: Record<string, unknown>, comfyuiUp: boolean): string {
    const s = body.status;
    if (s === 'offline' || s === 'unavailable') return s;
    return comfyuiUp ? 'online' : 'unavailable';
}

/** workers.ts sanitizeModels (minus the AiModel clash lookup): keeps only modelId/name/type. */
function sanitizeModels(raw: unknown) {
    const accepted: MockWorkerRow['models'] = [];
    const rejected: { modelId: string; reason: string }[] = [];
    for (const item of Array.isArray(raw) ? raw.slice(0, 50) : []) {
        const m = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const modelId = typeof m.modelId === 'string' ? m.modelId.trim() : '';
        if (!modelId || !LOCAL_MODEL_ID_RE.test(modelId)) { rejected.push({ modelId, reason: 'invalid modelId' }); continue; }
        const type = m.type === 'image' || m.type === 'video' ? m.type : modelId === 'motion-swap' ? 'video' : null;
        if (!type) { rejected.push({ modelId, reason: 'type must be image or video' }); continue; }
        if (accepted.some(a => a.modelId === modelId)) continue;
        accepted.push({ modelId, name: typeof m.name === 'string' ? m.name : modelId, type });
    }
    return { accepted, rejected };
}

export async function startMockCloud(): Promise<MockCloud> {
    let leaseN = 0;
    let jobN = 0;
    const state = {
        jobs: new Map<string, MockJob>(),
        completions: [] as MockCloud['completions'],
        progress: [] as MockCloud['progress'],
        uploadUrls: [] as MockCloud['uploadUrls'],
        polls: [] as MockCloud['polls'],
        heartbeats: [] as Record<string, unknown>[],
        registers: [] as Record<string, unknown>[],
        uploads: new Map<string, Buffer>(),
        rows: new Map<string, MockWorkerRow>(),
        uploadBase: '',
        heartbeatIntervalMs: 40,
        longPollMaxMs: 25_000,
        overrides: {} as MockCloud['overrides'],
    };
    // The handler reads `self`, which becomes the returned object — tests mutate it live.
    const self = state as unknown as MockCloud;
    let base = '';
    const storageBase = () => self.uploadBase || base;

    const leaseLost = (why: string): [number, unknown] => [409, { error: `This job is no longer yours to run (${why}). Stop working on it.`, code: 'lease_lost', cancel: true }];
    const unknownWorker: [number, unknown] = [404, { error: 'Unknown worker — register again.', code: 'worker_unknown' }];

    /** provider-jobs/local.ts leasedJob(). */
    function leased(jobId: string, body: Record<string, unknown>): MockJob | [number, unknown] {
        const job = self.jobs.get(jobId);
        if (!job) return [404, { error: 'Not found' }];
        if (job.status !== 'provider_polling') return leaseLost(job.status === 'failed' ? `it ${job.errorCode === 'cancelled' ? 'was cancelled' : 'failed'}` : `status ${job.status}`);
        if (job.workerId !== body.workerId || job.leaseId !== body.leaseId) return leaseLost('it was handed to another run');
        return job;
    }

    function tryClaim(workerId: string) {
        const row = self.rows.get(workerId)!;
        for (const job of self.jobs.values()) {
            if (job.status !== 'provider_pending' || !row.models.some(m => m.modelId === job.modelId)) continue;
            job.status = 'provider_polling';
            job.workerId = workerId;
            job.leaseId = `lease_${++leaseN}`;
            job.progress = 0;
            job.stage = 'claimed';
            // workerJobPayload()
            return { jobId: job.id, leaseId: job.leaseId, modelId: job.modelId, kind: job.kind, label: null, input: job.input, output: job.output, createdAt: new Date().toISOString(), maxAgeSec: 5400 };
        }
        return null;
    }

    const server = await startServer(async (req, res) => {
        const url = new URL(req.path, 'http://x');
        // Media + presigned uploads are public (no token).
        if (req.method === 'GET' && url.pathname.startsWith('/media/')) {
            const name = url.pathname.slice('/media/'.length);
            const type = name.endsWith('.png') ? 'image/png' : 'video/mp4';
            res.writeHead(200, { 'Content-Type': type }).end(Buffer.from(`MEDIA:${name}`));
            return;
        }
        if (req.method === 'PUT' && url.pathname.startsWith('/blob-put/')) {
            self.uploads.set(decodeURIComponent(url.pathname.slice('/blob-put/'.length)), req.raw);
            res.writeHead(200).end();
            return;
        }
        if (req.auth !== `Bearer ${TOKEN}`) return json(res, 401, { error: 'Unauthorized' });
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
        const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

        if (url.pathname === '/api/providers/local/register' && req.method === 'POST') {
            self.registers.push(body);
            const o = self.overrides.register?.(self.registers.length);
            if (o) return json(res, o[0], o[1]);
            if (!str(body.machineId)) return json(res, 400, { error: 'machineId is required (a stable id for this desktop install).', code: 'invalid_request' });
            const existing = [...self.rows.entries()].find(([, r]) => (r as MockWorkerRow & { machineId?: string }).machineId === body.machineId);
            const workerId = existing?.[0] ?? `w${self.rows.size + 1}`;
            const comfyuiUp = body.comfyuiUp === true;
            const { accepted, rejected } = sanitizeModels(body.models);
            const row = { machineId: body.machineId as string, status: cloudStatusFrom(body, comfyuiUp), comfyuiUp, platform: str(body.platform), appVersion: str(body.appVersion), models: accepted };
            self.rows.set(workerId, row);
            return json(res, 200, { workerId, status: row.status, acceptedModels: accepted.map(m => m.modelId), rejectedModels: rejected, heartbeatIntervalMs: self.heartbeatIntervalMs, onlineWindowMs: 45_000 });
        }
        if (url.pathname === '/api/providers/local/heartbeat' && req.method === 'POST') {
            self.heartbeats.push(body);
            const o = self.overrides.heartbeat?.(self.heartbeats.length);
            if (o) return json(res, o[0], o[1]);
            const row = self.rows.get(String(body.workerId));
            if (!row) return json(res, ...unknownWorker);
            const comfyuiUp = typeof body.comfyuiUp === 'boolean' ? body.comfyuiUp : row.comfyuiUp;
            Object.assign(row, { comfyuiUp, status: cloudStatusFrom(body, comfyuiUp) });
            if (Array.isArray(body.models)) row.models = sanitizeModels(body.models).accepted;
            return json(res, 200, { ok: true, workerId: body.workerId, status: row.status, heartbeatIntervalMs: self.heartbeatIntervalMs });
        }
        if (url.pathname === '/api/providers/local/jobs' && req.method === 'GET') {
            const query = Object.fromEntries(url.searchParams);
            const workerId = url.searchParams.get('workerId') ?? '';
            const row = self.rows.get(workerId);
            if (!row) return json(res, ...unknownWorker);
            if (row.status !== 'online') {
                self.polls.push({ query, job: null });
                return json(res, 200, { job: null, reason: `worker is ${row.status}`, retryAfterMs: 15_000 });
            }
            const waitRaw = url.searchParams.get('waitMs');
            const waitMs = Math.max(0, Math.min(self.longPollMaxMs, waitRaw == null ? self.longPollMaxMs : Number(waitRaw) || 0));
            const deadline = Date.now() + waitMs;
            for (;;) {
                const job = tryClaim(workerId);
                if (job) { self.polls.push({ query, job }); return json(res, 200, { job }); }
                if (Date.now() >= deadline) break;
                await new Promise(r => setTimeout(r, Math.min(25, deadline - Date.now())));
            }
            self.polls.push({ query, job: null });
            return json(res, 200, { job: null, retryAfterMs: 0 });
        }
        const m = /^\/api\/providers\/local\/jobs\/([^/]+)\/(progress|upload-url|complete)$/.exec(url.pathname);
        if (m && req.method === 'POST') {
            const jobId = decodeURIComponent(m[1]);
            const reply = (log: { jobId: string; body: Record<string, unknown>; status: number }[], r: [number, unknown]) => {
                log.push({ jobId, body, status: r[0] });
                return json(res, r[0], r[1]);
            };
            if (!self.rows.has(String(body.workerId))) return json(res, ...unknownWorker);

            if (m[2] === 'progress') {
                const job = leased(jobId, body);
                if (Array.isArray(job)) return reply(self.progress, job);
                let p = Number(body.progress);
                if (!Number.isFinite(p)) p = job.progress ?? 0;
                if (p > 1) p = p / 100;
                job.progress = Math.max(0, Math.min(1, p));
                job.stage = typeof body.stage === 'string' ? body.stage.slice(0, 60) : job.stage;
                return reply(self.progress, [200, { ok: true, cancel: false }]);
            }
            if (m[2] === 'upload-url') {
                const job = leased(jobId, body);
                if (Array.isArray(job)) return reply(self.uploadUrls, job);
                const o = self.overrides.uploadUrl?.(jobId);
                if (o) return reply(self.uploadUrls, o);
                const contentType = typeof body.contentType === 'string' ? body.contentType.toLowerCase() : '';
                const ext = OUTPUT_EXT[contentType];
                if (!ext) return reply(self.uploadUrls, [400, { error: `Unsupported contentType. Use one of: ${Object.keys(OUTPUT_EXT).join(', ')}.`, code: 'invalid_request' }]);
                const size = Number(body.size);
                if (!Number.isFinite(size) || size <= 0 || size > LOCAL_MAX_OUTPUT_BYTES) return reply(self.uploadUrls, [400, { error: `size must be 1..${LOCAL_MAX_OUTPUT_BYTES} bytes.`, code: 'invalid_request' }]);
                const key = `local/${MOCK_USER_ID}-${jobId}.${ext}`;
                return reply(self.uploadUrls, [200, { uploadUrl: `${storageBase()}/blob-put/${encodeURIComponent(key)}`, method: 'PUT', headers: { 'Content-Type': contentType }, outputUrl: `${storageBase()}/public/${key}`, expiresInSec: 1800 }]);
            }
            // complete
            const done = self.jobs.get(jobId);
            if (done?.status === 'succeeded' && done.leaseId === body.leaseId && done.workerId === body.workerId) {
                return reply(self.completions, [200, { ok: true, alreadyCompleted: true, generationId: done.generationId, resultUrl: done.resultUrl }]);
            }
            const job = leased(jobId, body);
            if (Array.isArray(job)) return reply(self.completions, job);
            if (body.status === 'failed') {
                const reason = typeof body.error === 'string' && body.error.trim() ? body.error.trim().slice(0, 800) : 'unknown error';
                job.status = 'failed';
                job.error = `FlyPic Desktop could not finish this job: ${reason}`;
                job.errorCode = typeof body.errorCode === 'string' && /^[a-z0-9_]{1,40}$/.test(body.errorCode) ? `local_${body.errorCode}`.slice(0, 48) : 'local_failed';
                job.stage = 'failed';
                return reply(self.completions, [200, { ok: true, status: 'failed' }]);
            }
            if (body.status !== 'succeeded') return reply(self.completions, [400, { error: "status must be 'succeeded' or 'failed'.", code: 'invalid_request' }]);
            const outputUrl = typeof body.outputUrl === 'string' ? body.outputUrl.trim() : '';
            if (!/^https?:\/\//i.test(outputUrl)) return reply(self.completions, [400, { error: 'outputUrl (from upload-url) is required.', code: 'invalid_request' }]);
            const keyPrefix = `${storageBase()}/public/local/${MOCK_USER_ID}-${jobId}.`;
            if (!outputUrl.startsWith(keyPrefix)) return reply(self.completions, [400, { error: 'outputUrl must be the URL returned by upload-url for this job.', code: 'invalid_output_url' }]);
            job.status = 'succeeded';
            job.resultUrl = outputUrl;
            job.generationId = `gen_${jobId}`;
            job.progress = 1;
            job.stage = 'done';
            return reply(self.completions, [200, { ok: true, status: 'succeeded', generationId: job.generationId, resultUrl: outputUrl }]);
        }
        return json(res, 404, { error: `no route ${req.method} ${url.pathname}` });
    });
    base = server.url;
    return Object.assign(self, {
        url: server.url,
        requests: server.requests,
        close: server.close,
        enqueue(j: { id?: string; modelId: string; input: Record<string, unknown>; kind?: string; contentType?: string; ext?: string }) {
            const job: MockJob = {
                id: j.id ?? `job${++jobN}`, modelId: j.modelId, kind: j.kind ?? 'motion-transfer', input: j.input,
                output: { contentType: j.contentType ?? 'video/mp4', ext: j.ext ?? 'mp4' },
                status: 'provider_pending', leaseId: null, workerId: null, progress: null, stage: null,
                resultUrl: null, generationId: null, error: null, errorCode: null,
            };
            self.jobs.set(job.id, job);
            return job;
        },
        cancel(jobId: string) {
            const job = self.jobs.get(jobId);
            if (job && job.status !== 'succeeded') Object.assign(job, { status: 'failed', errorCode: 'cancelled', error: 'Cancelled' });
        },
        async waitFor(pred: () => boolean, timeoutMs = 10_000) {
            const start = Date.now();
            while (!pred()) {
                if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
                await new Promise(r => setTimeout(r, 20));
            }
        },
    });
}

// ── Mock ComfyUI ────────────────────────────────────────────────────────────

export interface MockComfy extends MockServer {
    prompts: { graph: Record<string, { class_type: string; inputs: Record<string, unknown> }>; clientId: string }[];
    uploads: { name: string; size: number }[];
    /** Node classes /object_info knows; loaders answer with `files` as their combos. */
    nodes: Set<string>;
    files: string[];
}

export async function startMockComfy(opts: { nodes: string[]; files: string[]; samplerNode: string; outputNode?: string }): Promise<MockComfy> {
    const prompts: MockComfy['prompts'] = [];
    const uploads: MockComfy['uploads'] = [];
    const nodes = new Set(opts.nodes);
    const history = new Map<string, unknown>();
    const sockets = new Set<WebSocket>();
    let promptN = 0;
    const send = (msg: unknown) => { for (const s of sockets) s.send(JSON.stringify(msg)); };
    const comboInputs: Record<string, string> = {
        UNETLoader: 'unet_name', LoraLoaderModelOnly: 'lora_name', CLIPLoader: 'clip_name', VAELoader: 'vae_name', CLIPVisionLoader: 'clip_name',
        CheckpointLoaderSimple: 'ckpt_name',
    };

    let wss: WebSocketServer | null = null;
    const server = await startServer(async (req, res) => {
        const url = new URL(req.path, 'http://x');
        if (url.pathname === '/system_stats') {
            return json(res, 200, { system: {}, devices: [{ name: 'Mock RTX 4090', vram_total: 24 * 1024 ** 3, vram_free: 22 * 1024 ** 3 }] });
        }
        if (url.pathname.startsWith('/object_info')) {
            const name = decodeURIComponent(url.pathname.slice('/object_info/'.length));
            if (!name) return json(res, 200, Object.fromEntries([...nodes].map(n => [n, { input: { required: {} } }])));
            if (!nodes.has(name)) return json(res, 200, {});
            const input = comboInputs[name];
            return json(res, 200, { [name]: { input: { required: input ? { [input]: [opts.files] } : {} } } });
        }
        if (url.pathname === '/queue') return json(res, 200, { queue_running: [], queue_pending: [] });
        if (url.pathname === '/upload/image') {
            const m = /filename="([^"]+)"/.exec(req.raw.toString('latin1'));
            const name = m?.[1] ?? 'unknown';
            uploads.push({ name, size: req.raw.length });
            return json(res, 200, { name, subfolder: '', type: 'input' });
        }
        if (url.pathname === '/prompt' && req.method === 'POST') {
            const body = req.body as { prompt: MockComfy['prompts'][number]['graph']; client_id: string };
            prompts.push({ graph: body.prompt, clientId: body.client_id });
            const promptId = `p${++promptN}`;
            // Simulate a render: start → sampler steps over the WebSocket → history entry.
            setTimeout(() => {
                send({ type: 'execution_start', data: { prompt_id: promptId } });
                send({ type: 'executing', data: { node: opts.samplerNode, prompt_id: promptId } });
                for (let i = 1; i <= 3; i++) send({ type: 'progress', data: { value: i, max: 3, node: opts.samplerNode, prompt_id: promptId } });
                history.set(promptId, {
                    status: { status_str: 'success', completed: true, messages: [] },
                    // Core SaveVideo reports its file under `images` (+ animated), like PreviewVideo.
                    outputs: { [opts.outputNode ?? '19']: { images: [{ filename: 'motion_swap_00001_.mp4', subfolder: 'flypic', type: 'output' }], animated: [true] } },
                });
                send({ type: 'executing', data: { node: null, prompt_id: promptId } });
                send({ type: 'execution_success', data: { prompt_id: promptId } });
            }, 150);
            return json(res, 200, { prompt_id: promptId, number: promptN, node_errors: {} });
        }
        if (url.pathname.startsWith('/history/')) {
            const id = url.pathname.slice('/history/'.length);
            const entry = history.get(id);
            return json(res, 200, entry ? { [id]: entry } : {});
        }
        if (url.pathname === '/view') {
            res.writeHead(200, { 'Content-Type': 'video/mp4' }).end(Buffer.from('FAKE-MP4-OUTPUT'));
            return;
        }
        return json(res, 404, { error: 'no route' });
    }, (s) => {
        wss = new WebSocketServer({ server: s, path: '/ws' });
        wss.on('connection', (ws) => {
            sockets.add(ws);
            ws.on('close', () => sockets.delete(ws));
        });
    });
    const close = server.close;
    return Object.assign(server, {
        prompts,
        uploads,
        nodes,
        files: opts.files,
        close: async () => {
            for (const s of sockets) s.terminate();
            wss?.close();
            await close();
        },
    });
}
