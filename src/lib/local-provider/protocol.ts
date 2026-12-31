/**
 * FlyPic local-provider worker ↔ cloud protocol, version 1 (client-safe types).
 *
 * The desktop app is a PULL worker: it only ever makes outbound HTTPS requests
 * to cloud FlyPic (works behind any NAT, nothing listens on the user's
 * machine). The full contract — endpoints, payloads, status codes, timing —
 * is documented in docs/LOCAL_PROVIDER_PROTOCOL.md; keep the two in sync.
 */

export const LOCAL_PROVIDER_PROTOCOL_VERSION = 1;
/** Header sent on every request. */
export const PROTOCOL_HEADER = 'X-FlyPic-Worker-Protocol';
/** `provider` value the cloud uses for models served by a desktop worker. */
export const CLOUD_LOCAL_PROVIDER = 'local';

export const PATHS = {
    register: '/api/providers/local/register',
    /** Also deregisters: `{ workerId, status: 'offline' }` (the cloud has no separate route). */
    heartbeat: '/api/providers/local/heartbeat',
    /** GET ?workerId=…&waitMs=… (long-poll, the cloud caps waitMs at 25 000). */
    jobs: '/api/providers/local/jobs',
    progress: (jobId: string) => `/api/providers/local/jobs/${encodeURIComponent(jobId)}/progress`,
    uploadUrl: (jobId: string) => `/api/providers/local/jobs/${encodeURIComponent(jobId)}/upload-url`,
    complete: (jobId: string) => `/api/providers/local/jobs/${encodeURIComponent(jobId)}/complete`,
} as const;

/** The cloud never holds a long-poll longer than this. */
export const MAX_POLL_WAIT_MS = 25_000;

export type WorkerStatus = 'online' | 'busy' | 'unavailable';

export interface GpuInfo {
    name: string;
    vramTotal: number;
    vramFree: number;
}

export interface ComfyInfo {
    reachable: boolean;
    /** Why it isn't reachable (connection refused, …). */
    error?: string;
}

/** One local model this machine knows about (desktop-side view). */
export interface LocalModelAdvert {
    /** Desktop registry id, e.g. "local/motion-swap". */
    modelId: string;
    /** Short cloud key, e.g. "motion-swap" (modelId without the "local/" prefix). */
    key: string;
    name: string;
    description: string;
    type: 'video' | 'image';
    /** True when ComfyUI is up and has every node + weight file this model needs. */
    available: boolean;
    /** What's missing when not available ("node WanAnimateToVideo", a file name, …). */
    missing: string[];
    /** Same shape /api/models exposes (modes, enums, defaults). */
    inputSchema: Record<string, unknown>;
}

/**
 * A model as sent to the cloud. `modelId` is the BARE cloud key
 * ("motion-swap"): the cloud catalog, job routing and the claim filter all
 * match it exactly. The cloud has no notion of "available", so only models
 * that can run right now are advertised (see `cloudAdverts`).
 */
export interface CloudModelAdvert {
    modelId: string;
    name: string;
    type: 'video' | 'image';
    description?: string;
    inputSchema?: Record<string, unknown>;
}

export interface MachineState {
    /** The cloud stores 'unavailable' as-is; anything else becomes online iff comfyuiUp. */
    status: WorkerStatus;
    /** The cloud's register/heartbeat read ONLY this (missing ⇒ false ⇒ "unavailable"). */
    comfyuiUp: boolean;
    /** Informational (ignored by the cloud). */
    comfy: ComfyInfo;
    gpu: GpuInfo | null;
    models: CloudModelAdvert[];
}

// ── Requests / responses ────────────────────────────────────────────────────

export interface RegisterRequest extends MachineState {
    protocol: typeof LOCAL_PROVIDER_PROTOCOL_VERSION;
    /** Stable per install (persisted): the cloud returns the same workerId for the same machineId. */
    machineId: string;
    /** Friendly machine name (hostname). */
    name: string;
    platform: string;
    appVersion: string;
    /** Informational (ignored by the cloud). */
    app: { name: 'flypic-desktop'; version: string; platform: string; arch: string };
}

export interface RegisterResponse {
    workerId: string;
    status?: string;
    acceptedModels?: string[];
    rejectedModels?: { modelId: string; reason: string }[];
    heartbeatIntervalMs?: number;
    onlineWindowMs?: number;
}

export type HeartbeatRequest =
    | ({ workerId: string } & MachineState)
    /** Deregister (app closing / user disconnects). */
    | { workerId: string; status: 'offline'; comfyuiUp: false };

export interface HeartbeatResponse {
    ok: boolean;
    status?: string;
    heartbeatIntervalMs?: number;
    rejectedModels?: { modelId: string; reason: string }[];
}

/** A claimed job, exactly as GET /jobs returns it (cloud `workerJobPayload`). */
export interface LocalProviderJob {
    jobId: string;
    /** Every later call for this job must send it back; a void lease answers 409 lease_lost. */
    leaseId: string;
    /** Bare cloud key ("motion-swap"); a "local/" prefix is tolerated. */
    modelId: string;
    kind?: string;
    label?: string | null;
    /**
     * Model inputs. Media fields (video, referenceImage, referenceImages[],
     * startImage, endImage, image) are plain https URL strings.
     */
    input: Record<string, unknown>;
    /** What the cloud expects back (informational; upload-url decides). */
    output?: { contentType: string; ext: string };
    createdAt?: string;
    maxAgeSec?: number;
}

export interface JobsResponse {
    job: LocalProviderJob | null;
    /** Poll again after this long (15 000 while the cloud has the worker as unavailable). */
    retryAfterMs?: number;
    reason?: string;
}

/** Desktop-side job phase (internal + snapshot); the cloud only sees `stage` + `progress`. */
export type JobPhase = 'accepted' | 'downloading' | 'queued' | 'running' | 'saving' | 'uploading';

export interface LeaseRef {
    workerId: string;
    leaseId: string;
}

export interface ProgressRequest extends LeaseRef {
    /** 0..1 (the cloud also accepts 0..100). */
    progress: number;
    /** Short stage label (the cloud keeps 60 chars). */
    stage: string;
    message?: string;
}

/** 200 → `{ ok, cancel: false }`; a cancelled/re-queued job answers 409 `{ code: 'lease_lost', cancel: true }`. */
export interface ProgressResponse {
    ok: boolean;
    cancel?: boolean;
}

/** Media fields the cloud's localJobInput() hands out as URL strings. */
export const MEDIA_INPUT_FIELDS = ['video', 'referenceImage', 'referenceImages', 'startImage', 'endImage', 'image'] as const;

export interface UploadUrlRequest extends LeaseRef {
    /** One of video/mp4, video/webm, video/quicktime, image/png, image/jpeg, image/webp, image/gif. */
    contentType: string;
    /** Exact byte length (the URL is presigned for it); max 1 GB. */
    size: number;
}

export interface UploadUrlResponse {
    uploadUrl: string;
    method: 'PUT';
    /** Send exactly these headers with the PUT. */
    headers?: Record<string, string>;
    /** Pass back in complete. */
    outputUrl: string;
    expiresInSec?: number;
}

export type FailureCode =
    | 'unsupported_model'
    | 'invalid_input'
    | 'input_download_failed'
    | 'model_not_installed'
    | 'comfy_unavailable'
    | 'generation_failed'
    | 'upload_failed'
    | 'worker_shutdown'
    | 'cancelled';

/** The cloud stores a failure as errorCode `local_<errorCode>`. */
export type CompleteRequest =
    | (LeaseRef & { status: 'succeeded'; outputUrl: string })
    | (LeaseRef & { status: 'failed'; error: string; errorCode: FailureCode });

export interface CompleteResponse {
    ok: boolean;
    status?: 'succeeded' | 'failed';
    generationId?: string | null;
    resultUrl?: string;
    alreadyCompleted?: boolean;
}

/** "local/motion-swap" ⇄ "motion-swap". */
export function cloudModelKey(modelId: string): string {
    return modelId.replace(/^local\//, '');
}

export function desktopModelId(modelId: string): string {
    return modelId.startsWith('local/') ? modelId : `local/${modelId}`;
}

/** Advertise only what can run now, under the bare cloud key. */
export function cloudAdverts(models: LocalModelAdvert[]): CloudModelAdvert[] {
    return models.filter(m => m.available).map(m => ({
        modelId: cloudModelKey(m.modelId),
        name: m.name,
        type: m.type,
        ...(m.description ? { description: m.description } : {}),
        ...(m.inputSchema ? { inputSchema: m.inputSchema } : {}),
    }));
}
