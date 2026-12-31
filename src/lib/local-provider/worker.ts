/**
 * The FlyPic Desktop local-provider worker: makes this machine's ComfyUI a
 * provider on the user's cloud FlyPic account.
 *
 *   register ─▶ heartbeat every ~15 s (comfyuiUp, GPU, runnable models)
 *            └▶ long-poll GET /jobs?waitMs ─▶ claimed job + leaseId: fetch inputs →
 *               run on local ComfyUI → progress → upload-url + PUT → complete
 *   every call for a job carries workerId + leaseId; 409 lease_lost = drop it
 *   ComfyUI down  → heartbeat "unavailable" (no models advertised), stop polling
 *   app closing   → fail the running job (worker_shutdown), heartbeat "offline"
 *
 * Contract: docs/LOCAL_PROVIDER_PROTOCOL.md (= the cloud's docs/LOCAL_PROVIDER.md).
 *
 * Everything machine-specific sits behind `LocalRuntime` (runtime.ts is the
 * real ComfyUI one) and the cloud behind `CloudClient`, so the protocol is
 * tested end to end with mocks. One job at a time: a GPU runs one render.
 */

import { CloudClient, CloudError } from './cloud-client';
import {
    cloudAdverts,
    cloudModelKey,
    desktopModelId,
    LOCAL_PROVIDER_PROTOCOL_VERSION,
    MEDIA_INPUT_FIELDS,
    type CompleteRequest,
    type FailureCode,
    type GpuInfo,
    type JobPhase,
    type LeaseRef,
    type LocalModelAdvert,
    type LocalProviderJob,
    type MachineState,
    type WorkerStatus,
} from './protocol';

// ── Runtime contract (implemented by runtime.ts for real ComfyUI) ────────────

export interface RuntimeStatus {
    reachable: boolean;
    error?: string;
    gpu?: GpuInfo;
    models: LocalModelAdvert[];
}

export interface RuntimeProgress {
    phase: 'queued' | 'running' | 'saving';
    progress: number;
    stage: string;
    step?: { value: number; max: number };
    queuePosition?: number;
}

export interface RuntimeOutput {
    data: Uint8Array;
    contentType: string;
    ext: string;
    width: number;
    height: number;
    frames?: number;
    fps?: number;
    seed: number;
    renderMs?: number;
}

export interface RuntimeModel {
    modelId: string;
    normalize(raw: Record<string, unknown>): unknown;
    validate(req: unknown): string[];
    preflight?(req: unknown): Promise<string[]>;
}

export interface LocalRuntime {
    status(opts?: { fresh?: boolean }): Promise<RuntimeStatus>;
    getModel(modelId: string): RuntimeModel | undefined;
    /** Put one input file into ComfyUI's input folder; returns the request-shaped asset ref. */
    ingest(data: Uint8Array, filename: string, mimeType: string): Promise<unknown>;
    /** Run a generation to completion. Throws RuntimeRunError on failure / cancel. */
    run(model: RuntimeModel, request: unknown, opts: { jobKey: string; onProgress: (p: RuntimeProgress) => void; signal: AbortSignal }): Promise<RuntimeOutput>;
    /** Model isn't installed: kick off the automatic ComfyUI setup for it (best-effort). */
    ensureSetup?(modelId: string): Promise<void>;
}

export class RuntimeRunError extends Error {
    constructor(message: string, public code: FailureCode | 'cancelled') {
        super(message);
        this.name = 'RuntimeRunError';
    }
}

// ── Worker ──────────────────────────────────────────────────────────────────

export interface WorkerOptions {
    cloud: CloudClient;
    runtime: LocalRuntime;
    machineId: string;
    machineName: string;
    appVersion: string;
    platform?: string;
    arch?: string;
    log?: (level: 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) => void;
    /** Which input URLs may be fetched. Default: https anywhere, or the cloud's own origin. */
    allowMediaUrl?: (url: URL) => boolean;
    /** Retry/backoff tuning (tests shrink these). */
    timing?: Partial<WorkerTiming>;
}

export interface WorkerTiming {
    /** Used until the cloud says otherwise. */
    heartbeatMs: number;
    pollWaitSec: number;
    /** Pause between polls while ComfyUI is down. */
    comfyDownRetryMs: number;
    /** Backoff after a failed cloud call: min → max, doubling. */
    backoffMinMs: number;
    backoffMaxMs: number;
    /** Throttle for progress posts (stage changes always go out). */
    progressMinIntervalMs: number;
}

const DEFAULT_TIMING: WorkerTiming = {
    heartbeatMs: 15_000,
    pollWaitSec: 25,
    comfyDownRetryMs: 5_000,
    backoffMinMs: 1_000,
    backoffMaxMs: 60_000,
    progressMinIntervalMs: 1_000,
};

/** Max input sizes (same caps as the local upload route). */
const MAX_INPUT_BYTES = { image: 30 * 1024 * 1024, video: 400 * 1024 * 1024, audio: 80 * 1024 * 1024 };

export type WorkerState = 'stopped' | 'connecting' | 'online' | 'busy' | 'unavailable' | 'unauthorized' | 'error';

export interface WorkerSnapshot {
    state: WorkerState;
    workerId: string | null;
    cloudUrl: string;
    lastError?: string;
    lastHeartbeatAt?: number;
    currentJob?: { id: string; modelId: string; phase: JobPhase; progress: number; stage: string };
    completed: number;
    failed: number;
}

interface ActiveJob {
    job: LocalProviderJob;
    lease: LeaseRef;
    phase: JobPhase;
    progress: number;
    stage: string;
    abort: AbortController;
    cancelledByCloud: boolean;
    lastSentAt: number;
    lastSentStage: string;
}

export class LocalProviderWorker {
    private readonly t: WorkerTiming;
    private workerId: string | null = null;
    private state: WorkerState = 'stopped';
    private lastError?: string;
    private lastHeartbeatAt?: number;
    private lastStatus: RuntimeStatus | null = null;
    private active: ActiveJob | null = null;
    private loop: Promise<void> | null = null;
    private stopper: AbortController | null = null;
    private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
    private counts = { completed: 0, failed: 0 };
    private registering: Promise<string> | null = null;

    constructor(private readonly o: WorkerOptions) {
        this.t = { ...DEFAULT_TIMING, ...o.timing };
    }

    snapshot(): WorkerSnapshot {
        return {
            state: this.state,
            workerId: this.workerId,
            cloudUrl: this.o.cloud.baseUrl,
            lastError: this.lastError,
            lastHeartbeatAt: this.lastHeartbeatAt,
            currentJob: this.active ? { id: this.active.job.jobId, modelId: this.active.job.modelId, phase: this.active.phase, progress: this.active.progress, stage: this.active.stage } : undefined,
            ...this.counts,
        };
    }

    get running(): boolean { return this.loop !== null; }

    start(): void {
        if (this.loop) return;
        this.stopper = new AbortController();
        this.state = 'connecting';
        this.loop = this.main(this.stopper.signal).finally(() => { this.loop = null; });
    }

    /** Stop polling, fail a running job as retryable, deregister. Safe to call twice. */
    async stop(reason: 'shutdown' | 'user_disconnect' = 'shutdown'): Promise<void> {
        const stopper = this.stopper;
        if (!stopper) return;
        this.stopper = null;
        stopper.abort();
        if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
        this.heartbeatTimer = null;
        const active = this.active;
        if (active) active.abort.abort();
        await this.loop?.catch(() => {});
        const workerId = this.workerId;
        if (workerId) {
            await this.o.cloud.deregister(workerId).catch((err) => this.log('warn', 'Deregister failed', { error: String(err), reason }));
        }
        this.workerId = null;
        this.state = 'stopped';
    }

    // ── main loop ────────────────────────────────────────────────────────────

    private async main(signal: AbortSignal): Promise<void> {
        let backoff = this.t.backoffMinMs;
        while (!signal.aborted) {
            try {
                // Fresh on the first pass; afterwards the registry's 20 s cache keeps ComfyUI from being hammered.
                const status = await this.refreshStatus(!this.lastStatus || !this.lastStatus.reachable);
                const workerId = await this.ensureRegistered(status);
                this.scheduleHeartbeat(0);
                if (!status.reachable) {
                    await sleep(this.t.comfyDownRetryMs, signal);
                    continue;
                }
                const { job, retryAfterMs } = await this.o.cloud.pollJob(workerId, this.t.pollWaitSec * 1000, signal);
                backoff = this.t.backoffMinMs;
                if (job) await this.runJob(workerId, job, signal);
                // The cloud still has us as unavailable: wait (at most until the next heartbeat updates it).
                else if (retryAfterMs && retryAfterMs > 0) await sleep(Math.min(retryAfterMs, this.t.heartbeatMs), signal);
            } catch (err) {
                if (signal.aborted) break;
                if (err instanceof CloudError && err.unauthorized) {
                    this.state = 'unauthorized';
                    this.lastError = 'FlyPic rejected the desktop’s token — reconnect FlyPic Desktop to your account.';
                    this.log('error', 'Cloud rejected the token; worker stopped', { status: err.status });
                    return;
                }
                if (err instanceof CloudError && err.proRequired) {
                    this.state = 'unauthorized';
                    this.lastError = 'Running flypic.ai jobs on this computer needs FlyPic Pro — upgrade at https://flypic.ai/app?mode=billing, then reconnect.';
                    this.log('error', 'Cloud requires Pro for local jobs; worker stopped', { status: err.status });
                    return;
                }
                if (err instanceof CloudError && err.unknownWorker) {
                    this.log('info', 'Cloud forgot this worker; registering again');
                    this.workerId = null;
                    continue;
                }
                this.state = 'error';
                this.lastError = err instanceof Error ? err.message : String(err);
                this.log('warn', 'Worker loop error; backing off', { error: this.lastError, backoffMs: backoff });
                await sleep(backoff, signal);
                backoff = Math.min(this.t.backoffMaxMs, backoff * 2);
            }
        }
    }

    private async refreshStatus(fresh: boolean): Promise<RuntimeStatus> {
        let status: RuntimeStatus;
        try {
            status = await this.o.runtime.status({ fresh });
        } catch (err) {
            status = { reachable: false, error: err instanceof Error ? err.message : String(err), models: this.lastStatus?.models ?? [] };
        }
        // ComfyUI down = nothing can run here: advertise every model as unavailable.
        if (!status.reachable) status = { ...status, models: status.models.map(m => ({ ...m, available: false })) };
        this.lastStatus = status;
        if (this.state !== 'unauthorized') this.state = !status.reachable ? 'unavailable' : this.active ? 'busy' : 'online';
        return status;
    }

    private machineState(status: RuntimeStatus): MachineState {
        const workerStatus: WorkerStatus = !status.reachable ? 'unavailable' : this.active ? 'busy' : 'online';
        return {
            status: workerStatus,
            comfyuiUp: status.reachable,
            comfy: { reachable: status.reachable, ...(status.error ? { error: status.error } : {}) },
            gpu: status.gpu ?? null,
            // Bare cloud keys, runnable models only: the cloud routes to whatever is advertised.
            models: cloudAdverts(status.models),
        };
    }

    private async ensureRegistered(status: RuntimeStatus): Promise<string> {
        if (this.workerId) return this.workerId;
        this.registering ??= (async () => {
            const platform = this.o.platform ?? process.platform;
            const res = await this.o.cloud.register({
                protocol: LOCAL_PROVIDER_PROTOCOL_VERSION,
                machineId: this.o.machineId,
                name: this.o.machineName,
                app: { name: 'flypic-desktop', version: this.o.appVersion, platform, arch: this.o.arch ?? process.arch },
                platform,
                appVersion: this.o.appVersion,
                ...this.machineState(status),
            });
            if (res.heartbeatIntervalMs && res.heartbeatIntervalMs > 0) this.t.heartbeatMs = res.heartbeatIntervalMs;
            this.workerId = res.workerId;
            this.lastError = undefined;
            if (res.rejectedModels?.length) this.log('warn', 'Cloud rejected some models', { rejected: res.rejectedModels });
            this.log('info', 'Registered with FlyPic cloud', { workerId: res.workerId, models: res.acceptedModels ?? cloudAdverts(status.models).map(m => m.modelId) });
            return res.workerId;
        })().finally(() => { this.registering = null; });
        return this.registering;
    }

    // ── heartbeat ────────────────────────────────────────────────────────────

    private scheduleHeartbeat(delayMs: number) {
        if (this.heartbeatTimer || !this.stopper) return;
        this.heartbeatTimer = setTimeout(() => {
            this.heartbeatTimer = null;
            void this.heartbeat().finally(() => {
                if (this.stopper) this.scheduleHeartbeat(this.t.heartbeatMs);
            });
        }, delayMs);
    }

    /** One heartbeat (exposed for tests). */
    async heartbeat(): Promise<void> {
        const workerId = this.workerId;
        if (!workerId) return;
        const status = await this.refreshStatus(false);
        try {
            await this.o.cloud.heartbeat({ workerId, ...this.machineState(status) });
            this.lastHeartbeatAt = Date.now();
        } catch (err) {
            if (err instanceof CloudError && err.unknownWorker && this.workerId === workerId) {
                this.log('info', 'Heartbeat: worker unknown to the cloud; re-registering');
                this.workerId = null;
                await this.ensureRegistered(status).catch(() => {});
            } else {
                this.log('warn', 'Heartbeat failed', { error: err instanceof Error ? err.message : String(err) });
            }
        }
    }

    private cancelActive(source: string) {
        if (!this.active || this.active.cancelledByCloud) return;
        this.log('info', 'Job cancelled from the cloud', { jobId: this.active.job.jobId, source });
        this.active.cancelledByCloud = true;
        this.active.abort.abort();
    }

    // ── jobs ─────────────────────────────────────────────────────────────────

    private async runJob(workerId: string, job: LocalProviderJob, stopSignal: AbortSignal): Promise<void> {
        const startedAt = Date.now();
        const abort = new AbortController();
        const onStop = () => abort.abort();
        stopSignal.addEventListener('abort', onStop);
        const lease: LeaseRef = { workerId, leaseId: job.leaseId };
        const active: ActiveJob = { job, lease, phase: 'accepted', progress: 0, stage: 'Received by your computer', abort, cancelledByCloud: false, lastSentAt: 0, lastSentStage: '' };
        this.active = active;
        this.state = 'busy';
        this.log('info', 'Job received', { jobId: job.jobId, modelId: job.modelId });

        const finish = async (req: CompleteRequest) => {
            try {
                await this.o.cloud.complete(job.jobId, req);
            } catch (err) {
                // 409 lease_lost: the cloud already re-queued / cancelled / failed it — nothing to report.
                if (err instanceof CloudError && err.status === 409) this.log('info', 'Result dropped: the job is no longer ours', { jobId: job.jobId });
                else this.log('error', 'Could not report the job result', { jobId: job.jobId, error: String(err) });
            }
        };
        const fail = async (code: FailureCode, message: string) => {
            this.counts.failed++;
            this.log('warn', 'Job failed', { jobId: job.jobId, code, message });
            await finish({ ...lease, status: 'failed', error: message, errorCode: code });
        };

        try {
            await this.sendProgress(active, { status: 'accepted', progress: 0, stage: active.stage }, true);
            if (active.cancelledByCloud) return;

            const model = this.o.runtime.getModel(desktopModelId(job.modelId));
            if (!model) return await fail('unsupported_model', `This computer doesn’t have the model “${cloudModelKey(job.modelId)}”. Update FlyPic Desktop.`);

            const advert = this.lastStatus?.models.find(m => m.modelId === model.modelId);
            if (!this.lastStatus?.reachable) return await fail('comfy_unavailable', 'ComfyUI isn’t running on your computer.');
            if (advert && !advert.available) {
                await this.o.runtime.ensureSetup?.(model.modelId).catch(() => {});
                return await fail('model_not_installed', `${advert.name} isn’t fully installed on your computer yet${advert.missing.length ? ` (missing: ${advert.missing.slice(0, 3).join(', ')})` : ''}. FlyPic Desktop is setting it up — try again when it finishes.`);
            }

            // Inputs: every media URL is downloaded and put into ComfyUI's input folder.
            await this.sendProgress(active, { status: 'downloading', progress: 0.01, stage: 'Getting your files' }, true);
            let input: Record<string, unknown>;
            try {
                input = await this.materializeInputs(job.input ?? {}, abort.signal);
            } catch (err) {
                if (abort.signal.aborted) throw err;
                return await fail(err instanceof InputFetchError ? 'input_download_failed' : 'invalid_input', err instanceof Error ? err.message : String(err));
            }

            const request = model.normalize(input);
            const problems = model.validate(request);
            if (!problems.length && model.preflight) problems.push(...await model.preflight(request));
            if (problems.length) return await fail('invalid_input', problems.join('; '));

            const output = await this.o.runtime.run(model, request, {
                jobKey: job.jobId,
                signal: abort.signal,
                onProgress: (p) => {
                    void this.sendProgress(active, { status: p.phase, progress: 0.03 + 0.9 * p.progress, stage: p.stage, step: p.step, queuePosition: p.queuePosition });
                },
            });

            await this.sendProgress(active, { status: 'uploading', progress: 0.95, stage: 'Sending the result to FlyPic' }, true);
            if (active.cancelledByCloud) throw new RuntimeRunError('Cancelled', 'cancelled');
            let outputUrl: string;
            try {
                outputUrl = await this.upload(lease, job.jobId, output, abort.signal);
            } catch (err) {
                if (abort.signal.aborted || active.cancelledByCloud) throw err;
                return await fail('upload_failed', `Couldn’t upload the result: ${err instanceof Error ? err.message : String(err)}`);
            }
            this.counts.completed++;
            this.log('info', 'Job completed', { jobId: job.jobId, bytes: output.data.byteLength, totalMs: Date.now() - startedAt, renderMs: output.renderMs });
            await finish({ ...lease, status: 'succeeded', outputUrl });
        } catch (err) {
            if (active.cancelledByCloud) {
                // The lease is void (cancelled / re-queued in the cloud): drop the job, report nothing.
                this.log('info', 'Job dropped after a cloud cancel', { jobId: job.jobId });
            } else if (stopSignal.aborted) {
                await fail('worker_shutdown', 'FlyPic Desktop was closed while this was running.');
            } else if (err instanceof RuntimeRunError) {
                await fail(err.code === 'cancelled' ? 'cancelled' : err.code, err.code === 'cancelled' ? 'Cancelled on the computer running FlyPic Desktop.' : err.message);
            } else {
                await fail('generation_failed', err instanceof Error ? err.message : String(err));
            }
        } finally {
            stopSignal.removeEventListener('abort', onStop);
            this.active = null;
            if (this.state === 'busy') this.state = 'online';
        }
    }

    private async sendProgress(active: ActiveJob, p: { status: JobPhase; progress: number; stage: string; step?: { value: number; max: number }; queuePosition?: number }, force = false): Promise<void> {
        if (active.cancelledByCloud) return;
        const progress = Math.max(active.progress, Math.min(1, p.progress));
        active.phase = p.status;
        active.progress = progress;
        active.stage = p.stage;
        const now = Date.now();
        const stageChanged = p.stage !== active.lastSentStage;
        if (!force && !stageChanged && now - active.lastSentAt < this.t.progressMinIntervalMs) return;
        active.lastSentAt = now;
        active.lastSentStage = p.stage;
        const message = p.step ? `step ${p.step.value}/${p.step.max}` : p.queuePosition !== undefined ? `queue position ${p.queuePosition}` : undefined;
        try {
            const res = await this.o.cloud.progress(active.job.jobId, { ...active.lease, progress, stage: p.stage.slice(0, 60), ...(message ? { message } : {}) });
            if (res.cancel) this.cancelActive('progress');
        } catch (err) {
            // 409 lease_lost (cancelled / re-queued / timed out) or 404: stop working on it.
            if (err instanceof CloudError && (err.status === 409 || err.status === 404 || err.status === 410)) this.cancelActive(`progress ${err.status}`);
            else this.log('warn', 'Progress post failed', { jobId: active.job.jobId, error: String(err) });
        }
    }

    /**
     * Download every media input and ingest it into ComfyUI. The cloud sends
     * media as plain URL strings in MEDIA_INPUT_FIELDS (referenceImages as a
     * string array); `{ url }` objects are accepted too. The same URL is only
     * fetched once (the cloud often sends it as both referenceImage and
     * referenceImages[0]).
     */
    private async materializeInputs(raw: Record<string, unknown>, signal: AbortSignal): Promise<Record<string, unknown>> {
        const media = new Set<string>(MEDIA_INPUT_FIELDS);
        const cache = new Map<string, Promise<unknown>>();
        const get = (field: string, url: string) => {
            let p = cache.get(url);
            if (!p) { p = this.fetchInput(field, url, signal); cache.set(url, p); }
            return p;
        };
        const urlOf = (field: string, v: unknown): string | null => {
            if (typeof v === 'string' && media.has(field)) return v;
            if (v && typeof v === 'object' && !Array.isArray(v) && typeof (v as { url?: unknown }).url === 'string') return (v as { url: string }).url;
            return null;
        };
        const out: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(raw)) {
            if (Array.isArray(value) && value.length && value.every(v => urlOf(key, v) !== null)) {
                const refs: unknown[] = [];
                for (const v of value) refs.push(await get(key, urlOf(key, v)!));
                out[key] = refs;
                continue;
            }
            const url = urlOf(key, value);
            out[key] = url !== null ? await get(key, url) : value;
        }
        return out;
    }

    private async fetchInput(field: string, href: string, signal: AbortSignal): Promise<unknown> {
        let url: URL;
        try { url = new URL(href); } catch { throw new InputFetchError(`Input “${field}” has an invalid URL`); }
        const allowed = this.o.allowMediaUrl
            ? this.o.allowMediaUrl(url)
            // http only on the cloud's own origin (a dev cloud on localhost).
            : url.protocol === 'https:' || this.o.cloud.isCloudUrl(href);
        if (!allowed) throw new InputFetchError(`Input “${field}” must be an https URL`);
        let res: Response;
        try {
            res = await this.o.cloud.fetchMedia(href, signal);
        } catch (err) {
            if (signal.aborted) throw err;
            throw new InputFetchError(`Couldn’t download “${field}” (${err instanceof Error ? err.message : String(err)})`);
        }
        if (!res.ok) throw new InputFetchError(`Couldn’t download “${field}” (HTTP ${res.status})`);
        const mime = (res.headers.get('content-type') || '').split(';')[0].trim() || guessMime(url.pathname, field);
        const kind = mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'image';
        const declared = Number(res.headers.get('content-length'));
        if (Number.isFinite(declared) && declared > MAX_INPUT_BYTES[kind]) throw new InputFetchError(`“${field}” is too large`);
        const data = new Uint8Array(await res.arrayBuffer());
        if (data.byteLength > MAX_INPUT_BYTES[kind]) throw new InputFetchError(`“${field}” is too large`);
        const filename = decodeURIComponent(url.pathname.split('/').pop() || field);
        return this.o.runtime.ingest(data, filename, mime);
    }

    /** upload-url → PUT the bytes with exactly the returned headers → the outputUrl to complete with. */
    private async upload(lease: LeaseRef, jobId: string, output: RuntimeOutput, signal: AbortSignal): Promise<string> {
        const target = await this.o.cloud.uploadUrl(jobId, { ...lease, contentType: output.contentType, size: output.data.byteLength });
        await this.o.cloud.putBytes(target.uploadUrl, output.data, output.contentType, target.headers ?? {}, signal);
        return target.outputUrl;
    }

    private log(level: 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) {
        try { this.o.log?.(level, msg, data); } catch { /* logging never breaks the worker */ }
    }
}

class InputFetchError extends Error {}

/** Fallback when storage sends no Content-Type. */
function guessMime(pathname: string, field: string): string {
    const ext = (pathname.split('.').pop() || '').toLowerCase();
    const byExt: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
    return byExt[ext] ?? (field === 'video' ? 'video/mp4' : 'image/png');
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        if (signal?.aborted) return resolve();
        const timer = setTimeout(done, ms);
        function done() {
            clearTimeout(timer);
            signal?.removeEventListener('abort', done);
            resolve();
        }
        signal?.addEventListener('abort', done, { once: true });
    });
}
