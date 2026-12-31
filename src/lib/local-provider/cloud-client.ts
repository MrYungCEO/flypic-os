/**
 * HTTP client for the cloud side of the local-provider protocol.
 *
 * Auth is the FlyPic API token the user already uses to connect agents
 * ("Connect FlyPic" on /mcp — `fp_live_…`), sent as a bearer token. `fetch` is
 * injectable so the worker tests run against a mock cloud.
 */

import {
    LOCAL_PROVIDER_PROTOCOL_VERSION,
    PATHS,
    PROTOCOL_HEADER,
    MAX_POLL_WAIT_MS,
    type CompleteRequest,
    type CompleteResponse,
    type HeartbeatRequest,
    type HeartbeatResponse,
    type JobsResponse,
    type ProgressRequest,
    type ProgressResponse,
    type RegisterRequest,
    type RegisterResponse,
    type UploadUrlRequest,
    type UploadUrlResponse,
} from './protocol';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class CloudError extends Error {
    constructor(message: string, public status: number, public body?: unknown) {
        super(message);
        this.name = 'CloudError';
    }

    /** The token was rejected — retrying won't help until the user reconnects. */
    get unauthorized(): boolean { return this.status === 401 || this.status === 403; }
    /** The account isn't on Pro (402 local_pro_required) — retrying won't help until it upgrades. */
    get proRequired(): boolean { return this.status === 402; }
    /** The cloud no longer knows this worker (expired / deleted) — register again. */
    get unknownWorker(): boolean { return this.status === 404 || this.status === 410; }
    /** Network failure or a 5xx/429 — retry with backoff. */
    get transient(): boolean { return this.status === 0 || this.status === 429 || this.status >= 500; }
}

export interface CloudClientOptions {
    baseUrl: string;
    token: string;
    fetch?: FetchLike;
    /** Per-request timeout (long-polls add their wait on top). */
    timeoutMs?: number;
}

export class CloudClient {
    readonly baseUrl: string;
    private readonly token: string;
    private readonly fetchImpl: FetchLike;
    private readonly timeoutMs: number;

    constructor(opts: CloudClientOptions) {
        this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
        this.token = opts.token;
        this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
        this.timeoutMs = opts.timeoutMs ?? 20_000;
    }

    private async call<T>(method: 'GET' | 'POST', pathname: string, body?: unknown, opts: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<T | null> {
        const timeout = AbortSignal.timeout(opts.timeoutMs ?? this.timeoutMs);
        const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
        let res: Response;
        try {
            res = await this.fetchImpl(`${this.baseUrl}${pathname}`, {
                method,
                headers: {
                    Authorization: `Bearer ${this.token}`,
                    [PROTOCOL_HEADER]: String(LOCAL_PROVIDER_PROTOCOL_VERSION),
                    Accept: 'application/json',
                    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                },
                body: body !== undefined ? JSON.stringify(body) : undefined,
                cache: 'no-store',
                signal,
            });
        } catch (err) {
            if (opts.signal?.aborted) throw err;
            throw new CloudError(`FlyPic cloud is unreachable (${err instanceof Error ? err.message : String(err)})`, 0);
        }
        if (res.status === 204) return null;
        const text = await res.text();
        let parsed: unknown;
        try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text.slice(0, 300); }
        if (!res.ok) {
            const msg = (parsed && typeof parsed === 'object' && 'error' in parsed ? String((parsed as { error: unknown }).error) : '') || `HTTP ${res.status}`;
            throw new CloudError(`${method} ${pathname} failed: ${msg}`, res.status, parsed);
        }
        return parsed as T;
    }

    async register(req: RegisterRequest): Promise<RegisterResponse> {
        const res = await this.call<RegisterResponse>('POST', PATHS.register, req);
        if (!res?.workerId || typeof res.workerId !== 'string') throw new CloudError('Register returned no workerId', 502, res);
        return res;
    }

    async heartbeat(req: HeartbeatRequest): Promise<HeartbeatResponse> {
        return (await this.call<HeartbeatResponse>('POST', PATHS.heartbeat, req)) ?? { ok: true };
    }

    /**
     * Long-poll for the next job claimed for this worker. `job: null` = nothing
     * to do (poll again after `retryAfterMs`).
     */
    async pollJob(workerId: string, waitMs: number, signal?: AbortSignal): Promise<JobsResponse> {
        const wait = Math.max(0, Math.min(MAX_POLL_WAIT_MS, Math.round(waitMs)));
        const qs = new URLSearchParams({ workerId, waitMs: String(wait) });
        const res = await this.call<JobsResponse>('GET', `${PATHS.jobs}?${qs}`, undefined, { timeoutMs: this.timeoutMs + wait, signal });
        const job = res?.job;
        if (!job) return { job: null, retryAfterMs: res?.retryAfterMs, reason: res?.reason };
        if (typeof job.jobId !== 'string' || typeof job.leaseId !== 'string' || typeof job.modelId !== 'string') {
            throw new CloudError('Claimed job is missing jobId/leaseId/modelId', 502, res);
        }
        return { job: { ...job, input: job.input && typeof job.input === 'object' ? job.input : {} } };
    }

    async progress(jobId: string, req: ProgressRequest): Promise<ProgressResponse> {
        return (await this.call<ProgressResponse>('POST', PATHS.progress(jobId), req)) ?? { ok: true };
    }

    /** Presigned PUT for the job output. */
    async uploadUrl(jobId: string, req: UploadUrlRequest): Promise<UploadUrlResponse> {
        const res = await this.call<UploadUrlResponse>('POST', PATHS.uploadUrl(jobId), req);
        if (!res || typeof res.uploadUrl !== 'string' || typeof res.outputUrl !== 'string') throw new CloudError('upload-url returned no uploadUrl/outputUrl', 502, res);
        return res;
    }

    async complete(jobId: string, req: CompleteRequest): Promise<CompleteResponse> {
        return (await this.call<CompleteResponse>('POST', PATHS.complete(jobId), req)) ?? { ok: true };
    }

    /** Deregister = a heartbeat with status "offline" (the cloud has no separate route). */
    async deregister(workerId: string, timeoutMs = 3_000): Promise<void> {
        await this.call('POST', PATHS.heartbeat, { workerId, status: 'offline', comfyuiUp: false } satisfies HeartbeatRequest, { timeoutMs });
    }

    /** Is `url` on the cloud's own origin (so it may receive the bearer token)? */
    isCloudUrl(url: string): boolean {
        try { return new URL(url).origin === new URL(this.baseUrl).origin; } catch { return false; }
    }

    /** Fetch a job input. The token is only sent to the cloud's own origin, never to a storage host. */
    async fetchMedia(url: string, signal?: AbortSignal): Promise<Response> {
        return this.fetchImpl(url, {
            headers: this.isCloudUrl(url) ? { Authorization: `Bearer ${this.token}` } : {},
            redirect: 'follow',
            signal,
        });
    }

    /** PUT the output to a presigned URL. */
    async putBytes(url: string, data: Uint8Array, contentType: string, headers: Record<string, string> = {}, signal?: AbortSignal): Promise<void> {
        const res = await this.fetchImpl(url, {
            method: 'PUT',
            headers: { 'Content-Type': contentType, ...headers },
            body: new Blob([new Uint8Array(data)], { type: contentType }),
            signal,
        });
        if (!res.ok) throw new CloudError(`Upload failed (HTTP ${res.status})`, res.status);
    }
}
