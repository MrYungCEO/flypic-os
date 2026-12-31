/**
 * Higgsfield API client
 * Create a request → poll its status → read the output URL (mirrors
 * src/lib/replicate.ts).
 *
 * Auth: the user's own BYOK key — the "<key_id>:<key_secret>" pair created at
 * https://console.higgsfield.ai — sent as `Authorization: Key <id>:<secret>`.
 *
 * Generation endpoints are MODEL PATHS: `POST /{slug}` where `slug` comes
 * from the authenticated model list `GET /models` (e.g.
 * `/higgsfield-ai/soul/standard`, `/alibaba/qwen-image-3/edit`). Bodies are
 * built by the catalog (src/lib/higgsfield-catalog.ts): precise ones for the
 * six well-known models, a minimal generic one for everything discovered.
 */

import { createHash } from 'crypto';
import { resolveProviderKey, type ResolvedKey } from '@/lib/byok/resolve';
import {
    HIGGSFIELD_STATIC_MODELS,
    getHiggsfieldModel,
    higgsfieldModelFromPath,
    normalizeHiggsfieldPath,
    registerHiggsfieldModels,
    isHiggsfieldModelRegistered,
    HIGGSFIELD_PATH_ID_PREFIX,
    resolveHiggsfieldVariant,
    collectImages,
    HiggsfieldInputError,
    HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC,
    HIGGSFIELD_VIDEO_NOT_SUPPORTED,
    HIGGSFIELD_REFERENCE_NOT_SUPPORTED,
    type HiggsfieldGenParams,
    type HiggsfieldModel,
} from './higgsfield-catalog';

export {
    GENJUTSU_MOTION_TRANSFER_ID,
    HIGGSFIELD_DOC_MODELS,
    HIGGSFIELD_VIDEO_ENDPOINTS,
    HIGGSFIELD_VIDEO_REQUIRED,
    HIGGSFIELD_VIDEO_NOT_PUBLIC,
    HIGGSFIELD_VIDEO_NOT_SUPPORTED,
    genjutsuMotionTransferInput,
    higgsfieldVideoEndpoint,
    HIGGSFIELD_MODELS,
    HIGGSFIELD_STATIC_MODELS,
    HIGGSFIELD_EXTRA_MODEL_PATHS,
    HIGGSFIELD_PATH_ID_PREFIX,
    higgsfieldModelFromPath,
    higgsfieldImageInput,
    higgsfieldImageFields,
    collectImages,
    genericHiggsfieldInput,
    SOUL_ASPECT_RATIOS,
    isHiggsfieldModel,
    getHiggsfieldModel,
    resolveHiggsfieldVariant,
    higgsfieldAiModelData,
    higgsfieldAiModelSeeds,
    higgsfieldDefaultDuration,
    snapDuration,
    snapSoulAspectRatio,
    isPublicImageUrl,
    HiggsfieldInputError,
    HIGGSFIELD_NEEDS_SOURCE_IMAGE,
    HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC,
    HIGGSFIELD_REFERENCE_NOT_SUPPORTED,
    HIGGSFIELD_REFERENCE_SPECS,
    higgsfieldReferenceSpec,
    higgsfieldReferenceFields,
    higgsfieldReferenceCapability,
    type HiggsfieldReferenceSpec,
    type HiggsfieldGenParams,
    type HiggsfieldModel,
} from './higgsfield-catalog';

export const HIGGSFIELD = {
    baseUrl: 'https://api.higgsfield.ai',
    // `Authorization: Key <key_id>:<key_secret>`
    authScheme: 'Key',
    endpoints: {
        status: (requestId: string) => `/requests/${requestId}/status`,
        cancel: (requestId: string) => `/requests/${requestId}/cancel`,
        // Authenticated model list (verified live):
        // `{ total, items: [{ slug, title, description, operation_type[],
        //   output_type, base_credits, is_workflow, input_schema }] }`.
        models: '/models',
    },
    // Status strings: queued, in_progress, nsfw, failed, completed.
    // Anything not listed here (queued / in_progress) is treated as pending.
    statuses: {
        done: ['completed'],
        failed: ['failed', 'nsfw', 'canceled', 'cancelled'],
    },
    models: HIGGSFIELD_STATIC_MODELS,
} as const;

export interface HiggsfieldRequest {
    request_id: string;
    status: string;
    status_url?: string;
    cancel_url?: string;
    images?: Array<{ url: string }>;
    video?: { url: string } | null;
    error?: string | null;
}

/** BYOK → platform `HIGGSFIELD_API_KEY` (env, then admin Config). */
export async function resolveHiggsfieldKey(userId?: string | null): Promise<ResolvedKey> {
    return resolveProviderKey(userId, 'higgsfield');
}

async function authHeaders(userId?: string | null, key?: string | null): Promise<Record<string, string>> {
    const token = key ?? (await resolveHiggsfieldKey(userId)).key;
    if (!token) {
        throw new Error('Higgsfield API key not configured');
    }
    return {
        'Authorization': `${HIGGSFIELD.authScheme} ${token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    };
}

/**
 * Pick the endpoint to call and build its exact body. A video model switches
 * to its text/image sibling depending on whether a start image was given.
 *
 * Throws HiggsfieldInputError (user-safe message) BEFORE any network call
 * when the body would be rejected — e.g. an image-to-video model without a
 * public https source image, or a start image the API cannot fetch — or when
 * reference images were given to a model that cannot use them (never a
 * silent drop).
 */
export function prepareHiggsfieldRequest(
    modelId: string,
    params: HiggsfieldGenParams
): { model: HiggsfieldModel; input: Record<string, unknown> } {
    const requested = getHiggsfieldModel(modelId);
    if (!requested) throw new Error(`Unknown Higgsfield model: ${modelId}`);
    // A video is never silently dropped: models without video input reject it.
    if (typeof params.videoUrl === 'string' && params.videoUrl.trim() && !requested.videoInput) {
        throw new HiggsfieldInputError(HIGGSFIELD_VIDEO_NOT_SUPPORTED);
    }
    const given = [params.imageUrl, ...(params.referenceImages ?? [])].some(
        (u) => typeof u === 'string' && u.trim() !== ''
    );
    const images = collectImages(params);
    // Source images the API can't fetch (data:, relative, LAN host) are never
    // silently dropped down to "no image" on a model that can take one — the
    // user meant to use them. Unfetchable extras beside a public one are dropped.
    if (given && !images.length && (requested.type === 'video' || requested.imageInput !== 'none')) {
        throw new HiggsfieldInputError(HIGGSFIELD_SOURCE_IMAGE_NOT_PUBLIC);
    }
    const model = resolveHiggsfieldVariant(modelId, images.length > 0)!;
    if (given && !model.reference) {
        throw new HiggsfieldInputError(HIGGSFIELD_REFERENCE_NOT_SUPPORTED);
    }
    return { model, input: model.buildInput(params) };
}

/** True for errors whose message is meant for the user (bad input, not a crash). */
export function isHiggsfieldInputError(err: unknown): err is HiggsfieldInputError {
    return err instanceof HiggsfieldInputError || (err as { name?: string } | null)?.name === 'HiggsfieldInputError';
}

/** Readable message from an error body (`{ detail }` per the spec's ErrorResponse). */
function apiErrorMessage(status: number, text: string): string {
    let detail = text;
    try {
        const body = JSON.parse(text);
        if (typeof body?.detail === 'string') detail = body.detail;
        else if (body?.detail != null) detail = JSON.stringify(body.detail);
    } catch {
        // not JSON — keep the raw text
    }
    return `Higgsfield API error: ${status} - ${detail.slice(0, 500)}`;
}

/** Pull the output URL out of a completed request, whatever the model type. */
export function extractHiggsfieldOutputUrl(req: Partial<HiggsfieldRequest> & Record<string, any>): string | null {
    if (req.video?.url) return req.video.url;
    if (Array.isArray(req.images) && req.images[0]?.url) return req.images[0].url;
    // Tolerate alternate shapes (`output`, `outputs[]`, `result.url`).
    if (typeof req.output === 'string') return req.output;
    if (Array.isArray(req.output) && typeof req.output[0] === 'string') return req.output[0];
    if (Array.isArray(req.outputs) && typeof req.outputs[0] === 'string') return req.outputs[0];
    if (typeof req.result?.url === 'string') return req.result.url;
    return null;
}

/** Create a generation request (returns immediately with a request id). */
export async function createHiggsfieldRequest(
    modelId: string,
    input: Record<string, unknown>,
    userId?: string | null,
    key?: string | null
): Promise<HiggsfieldRequest> {
    const model = getHiggsfieldModel(modelId);
    if (!model) throw new Error(`Unknown Higgsfield model: ${modelId}`);

    const response = await fetch(`${HIGGSFIELD.baseUrl}${model.endpoint}`, {
        method: 'POST',
        headers: await authHeaders(userId, key),
        body: JSON.stringify(input),
    });

    if (!response.ok) {
        throw new Error(apiErrorMessage(response.status, await response.text()));
    }

    // Submit response: `{ request_id, status_url, cancel_url, status }`.
    const data = await response.json();
    const requestId = data.request_id || data.id;
    if (!requestId) throw new Error('Higgsfield API error: no request id in response');
    return { ...data, request_id: requestId, status: data.status || 'queued' };
}

/**
 * Prefer a URL the API handed back (`status_url` / `cancel_url`), but only
 * when it points at the Higgsfield API host — the key is sent with it.
 */
function trustedUrl(returned: string | null | undefined, fallbackPath: string): string {
    const fallback = `${HIGGSFIELD.baseUrl}${fallbackPath}`;
    if (!returned) return fallback;
    try {
        return new URL(returned).origin === new URL(HIGGSFIELD.baseUrl).origin ? returned : fallback;
    } catch {
        return fallback;
    }
}

/** Get the status of a request. */
export async function getHiggsfieldRequest(
    requestId: string,
    userId?: string | null,
    key?: string | null,
    statusUrl?: string | null
): Promise<HiggsfieldRequest> {
    const response = await fetch(trustedUrl(statusUrl, HIGGSFIELD.endpoints.status(requestId)), {
        headers: await authHeaders(userId, key),
    });

    if (!response.ok) {
        throw new Error(apiErrorMessage(response.status, await response.text()));
    }

    const data = await response.json();
    return { ...data, request_id: data.request_id || requestId };
}

/** Shown when an image-input model's source URL can't be fetched publicly. */
export const HIGGSFIELD_SOURCE_IMAGE_UNREACHABLE =
    "Your source image isn't publicly reachable yet — try re-uploading it.";
/** Shown when a video-input model's source video can't be fetched publicly. */
export const HIGGSFIELD_SOURCE_VIDEO_UNREACHABLE =
    "Your source video isn't publicly reachable yet — try re-uploading it.";

/**
 * A job Higgsfield accepted but then failed / filtered / canceled. `message`
 * is user-facing and always carries the request id, because Higgsfield's own
 * status body for a failed job is an opaque `{ error: "Generation failed" }`.
 */
export class HiggsfieldJobError extends Error {
    readonly requestId: string;
    readonly status: string;
    readonly upstreamError: string | null;
    /** Generic `failed` with no real reason — worth one resubmit. */
    readonly retryable: boolean;
    constructor(requestId: string, status: string, upstreamError?: string | null) {
        const reason = (upstreamError ?? '').trim();
        const generic = !reason || /^generation failed\.?$/i.test(reason);
        let message: string;
        if (status === 'nsfw') {
            message = `Higgsfield declined this request (content filter) — request ${requestId}. Try a different prompt or image.`;
        } else if (status === 'canceled' || status === 'cancelled') {
            message = `Higgsfield couldn't generate this (request ${requestId}) — the request was canceled. Try again.`;
        } else if (generic) {
            message = `Higgsfield couldn't generate this (request ${requestId}). It may be the source image or a content restriction — try a different image/prompt.`;
        } else {
            message = `Higgsfield couldn't generate this (request ${requestId}): ${reason.slice(0, 300)}`;
        }
        super(message);
        this.name = 'HiggsfieldJobError';
        this.requestId = requestId;
        this.status = status;
        this.upstreamError = reason || null;
        this.retryable = status === 'failed' && generic;
    }
}

/** True for a Higgsfield job failure (user-facing message incl. request id). */
export function isHiggsfieldJobError(err: unknown): err is HiggsfieldJobError {
    return err instanceof HiggsfieldJobError || (err as { name?: string } | null)?.name === 'HiggsfieldJobError';
}

/**
 * OUR wait ran out — the request is still accepted/running at Higgsfield (and
 * billed). Never resubmit on this; hand it to a durable provider job instead
 * (src/lib/provider-jobs) so the result is still collected.
 */
export class HiggsfieldWaitTimeoutError extends Error {
    readonly requestId: string;
    readonly statusUrl: string | null;
    /** Filled in by runHiggsfield: what was submitted, so the request can be adopted. */
    modelId?: string;
    input?: Record<string, unknown>;
    attempt?: number;
    submittedAt?: number;
    constructor(requestId: string, statusUrl?: string | null) {
        super(`Higgsfield request ${requestId} timed out`);
        this.name = 'HiggsfieldWaitTimeoutError';
        this.requestId = requestId;
        this.statusUrl = statusUrl ?? null;
    }
}

export function isHiggsfieldWaitTimeout(err: unknown): err is HiggsfieldWaitTimeoutError {
    return err instanceof HiggsfieldWaitTimeoutError || (err as { name?: string } | null)?.name === 'HiggsfieldWaitTimeoutError';
}

/** Poll a request until it completes. Throws HiggsfieldJobError on failed/nsfw/canceled. */
export async function waitForHiggsfieldRequest(
    requestId: string,
    maxWaitMs: number = 600000,
    pollIntervalMs: number = 3000,
    userId?: string | null,
    key?: string | null,
    statusUrl?: string | null
): Promise<HiggsfieldRequest> {
    const startTime = Date.now();
    const done = HIGGSFIELD.statuses.done as readonly string[];
    const failed = HIGGSFIELD.statuses.failed as readonly string[];

    while (Date.now() - startTime < maxWaitMs) {
        const request = await getHiggsfieldRequest(requestId, userId, key, statusUrl);
        const status = String(request.status || '').toLowerCase();

        if (done.includes(status)) return request;
        if (failed.includes(status)) {
            throw new HiggsfieldJobError(request.request_id || requestId, status, request.error);
        }

        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }

    throw new HiggsfieldWaitTimeoutError(requestId, statusUrl);
}

/** Cancel a queued request. */
export async function cancelHiggsfieldRequest(
    requestId: string,
    userId?: string | null,
    cancelUrl?: string | null
): Promise<void> {
    const response = await fetch(trustedUrl(cancelUrl, HIGGSFIELD.endpoints.cancel(requestId)), {
        method: 'POST',
        headers: await authHeaders(userId),
    });
    if (!response.ok) {
        throw new Error(apiErrorMessage(response.status, await response.text()));
    }
}

const SOURCE_CHECK_TIMEOUT_MS = 5000;

/** Log-safe form of a URL (drops query/fragment, which may carry signatures). */
function logUrl(u: string): string {
    try {
        const x = new URL(u);
        return `${x.origin}${x.pathname}`;
    } catch {
        return u.slice(0, 120);
    }
}

/**
 * Lightweight public-reachability probe: HEAD, falling back to a 1-byte
 * ranged GET when the host doesn't allow HEAD. Any 2xx counts; anything else
 * (403 path-style bucket, 404, timeout, DNS) means Higgsfield can't fetch it
 * either — and it fails such jobs fast with an opaque "Generation failed".
 */
export async function isSourceUrlReachable(url: string, timeoutMs: number = SOURCE_CHECK_TIMEOUT_MS): Promise<boolean> {
    const attempt = async (init: RequestInit): Promise<Response> => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
            return await fetch(url, { ...init, signal: ctrl.signal, redirect: 'follow', cache: 'no-store' });
        } finally {
            clearTimeout(t);
        }
    };
    try {
        let res = await attempt({ method: 'HEAD' });
        if (res.status === 405 || res.status === 501) {
            res = await attempt({ method: 'GET', headers: { Range: 'bytes=0-0' } });
            try { await res.body?.cancel(); } catch { /* ignore */ }
        }
        return res.status >= 200 && res.status < 300;
    } catch {
        return false;
    }
}

/**
 * Check every source image (and the source video) the prepared body actually sends. Throws
 * HiggsfieldInputError (user-facing) BEFORE the paid submit if any is
 * unreachable.
 */
export async function assertHiggsfieldSourcesReachable(
    modelId: string,
    params: HiggsfieldGenParams,
    input: Record<string, unknown>
): Promise<void> {
    const body = JSON.stringify(input);
    const video = typeof params.videoUrl === 'string' ? params.videoUrl.trim() : '';
    const sentVideo = video && body.includes(JSON.stringify(video)) ? video : null;
    const sent = collectImages(params).filter((u) => u !== sentVideo && body.includes(JSON.stringify(u)));
    if (!sent.length && !sentVideo) return;
    const all = sentVideo ? [sentVideo, ...sent] : sent;
    console.log(`[Generate] Higgsfield source check model=${modelId} urls=${JSON.stringify(all.map(logUrl))}`);
    const results = await Promise.all(all.map((u) => isSourceUrlReachable(u)));
    const bad = all.filter((_, i) => !results[i]);
    if (bad.length) {
        console.warn(`[Generate] Higgsfield source unreachable model=${modelId} urls=${JSON.stringify(bad.map(logUrl))} — not submitting`);
        throw new HiggsfieldInputError(
            sentVideo && bad.includes(sentVideo) ? HIGGSFIELD_SOURCE_VIDEO_UNREACHABLE : HIGGSFIELD_SOURCE_IMAGE_UNREACHABLE
        );
    }
}

/** Don't resubmit unless at least this much of the wait budget is left. */
const MIN_RETRY_BUDGET_MS = 30_000;

/**
 * Build the model's body from flypic params, pre-check source images,
 * create, wait, extract the URL. A generic `failed` (no reason, not nsfw) is
 * resubmitted ONCE — Higgsfield failures are sometimes transient.
 */
export async function runHiggsfield(
    modelId: string,
    params: HiggsfieldGenParams,
    opts: { userId?: string | null; key?: string | null; maxWaitMs?: number; pollIntervalMs?: number } = {}
): Promise<{ url: string; request: HiggsfieldRequest; model: HiggsfieldModel }> {
    await ensureHiggsfieldModelKnown(modelId, opts.key);
    const { model, input } = prepareHiggsfieldRequest(modelId, params);
    await assertHiggsfieldSourcesReachable(model.id, params, input);

    const maxWaitMs = opts.maxWaitMs ?? 600000;
    const startedAt = Date.now();
    const MAX_ATTEMPTS = 2;
    for (let attempt = 1; ; attempt++) {
        const created = await createHiggsfieldRequest(model.id, input, opts.userId, opts.key);
        const submittedAt = Date.now();
        console.log(`[Higgsfield] submitted model=${model.id} request_id=${created.request_id} attempt=${attempt}`);
        try {
            const completed = await waitForHiggsfieldRequest(
                created.request_id,
                Math.max(1, maxWaitMs - (Date.now() - startedAt)),
                opts.pollIntervalMs,
                opts.userId,
                opts.key,
                created.status_url
            );
            const url = extractHiggsfieldOutputUrl(completed);
            console.log(
                `[Higgsfield] request_id=${completed.request_id} status=${completed.status} model=${model.id} attempt=${attempt} ms=${Date.now() - startedAt} output=${url ? 'yes' : 'none'}`
            );
            if (!url) throw new Error(`No output returned by Higgsfield model ${model.id} (request ${completed.request_id})`);
            return { url, request: completed, model };
        } catch (err) {
            if (isHiggsfieldJobError(err)) {
                console.warn(
                    `[Higgsfield] request_id=${err.requestId} status=${err.status} model=${model.id} attempt=${attempt} error=${JSON.stringify(err.upstreamError)}`
                );
                const budgetLeft = maxWaitMs - (Date.now() - startedAt);
                if (err.retryable && attempt < MAX_ATTEMPTS && budgetLeft >= MIN_RETRY_BUDGET_MS) {
                    console.warn(`[Higgsfield] generic failure on request_id=${err.requestId} — resubmitting once`);
                    continue;
                }
            } else if (isHiggsfieldWaitTimeout(err)) {
                // Still running (and billed) at Higgsfield: never resubmit. Callers
                // adopt it as a durable provider job so the output is collected.
                Object.assign(err, { modelId: model.id, input, attempt, submittedAt });
                console.warn(`[Higgsfield] request_id=${err.requestId} model=${model.id} attempt=${attempt} — our wait ended, request still running (not resubmitted)`);
            } else {
                console.warn(`[Higgsfield] request_id=${created.request_id} model=${model.id} attempt=${attempt} error=${(err as Error)?.message}`);
            }
            throw err;
        }
    }
}

/**
 * Durable-job submit: the same preparation + source checks as runHiggsfield,
 * then ONE create call that returns as soon as Higgsfield accepts the job. No
 * waiting — the provider-jobs drain collects the result (and owns the single
 * recorded retry on a provider-reported generic failure).
 */
export async function prepareAndCheckHiggsfield(
    modelId: string,
    params: HiggsfieldGenParams,
    key: string
): Promise<{ model: HiggsfieldModel; input: Record<string, unknown> }> {
    await ensureHiggsfieldModelKnown(modelId, key);
    const prepared = prepareHiggsfieldRequest(modelId, params);
    await assertHiggsfieldSourcesReachable(prepared.model.id, params, prepared.input);
    return prepared;
}

// ── Key-driven model discovery ──────────────────────────────────────────────

const DISCOVERY_TTL_MS = 10 * 60 * 1000;
/** A failed list is retried sooner, so one blip doesn't hide models for 10 min. */
const DISCOVERY_FAILURE_TTL_MS = 60 * 1000;
const DISCOVERY_TIMEOUT_MS = 6000;
const discoveryCache = new Map<string, { at: number; ttl: number; models: HiggsfieldModel[] }>();

/** Test hook: forget cached model lists. */
export function clearHiggsfieldDiscoveryCache(): void {
    discoveryCache.clear();
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

/** Pull a model path out of whatever one list entry looks like (`slug` first). */
function entryPath(entry: unknown): string | null {
    if (typeof entry === 'string') return entry.includes('/') ? normalizeHiggsfieldPath(entry) : null;
    if (!entry || typeof entry !== 'object') return null;
    const e = entry as Record<string, unknown>;
    for (const k of ['slug', 'endpoint', 'path', 'model_path', 'route', 'id', 'model', 'name']) {
        const v = e[k];
        if (typeof v === 'string' && v.includes('/')) return normalizeHiggsfieldPath(v);
    }
    return null;
}

/**
 * Parse a `GET /models` response into catalog entries. The live shape is
 * `{ total, items: [{ slug, title, description, operation_type[], output_type }] }`;
 * bare arrays and `{models|data|results}` are tolerated too. A slug matching
 * one of the six static models keeps the static (precise-body) entry.
 * Exported for tests.
 */
export function parseHiggsfieldModelList(body: unknown): HiggsfieldModel[] {
    const b = body as Record<string, unknown> | unknown[] | null;
    const list: unknown[] = Array.isArray(b)
        ? b
        : b && typeof b === 'object'
            ? ((['items', 'models', 'data', 'results'] as const)
                .map((k) => (b as Record<string, unknown>)[k])
                .find(Array.isArray) as unknown[] | undefined) ?? []
            : [];
    const out = new Map<string, HiggsfieldModel>();
    for (const entry of list) {
        const path = entryPath(entry);
        if (!path) continue;
        const e = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const ops = Array.isArray(e.operation_type)
            ? e.operation_type.filter((o): o is string => typeof o === 'string')
            : typeof e.operation_type === 'string' ? [e.operation_type] : [];
        const model = HIGGSFIELD_STATIC_MODELS.find((m) => m.endpoint === path)
            ?? higgsfieldModelFromPath(path, {
                name: str(e.title) ?? str(e.display_name) ?? (str(e.name)?.includes('/') ? null : str(e.name)),
                description: str(e.description),
                type: str(e.output_type) ?? str(e.type) ?? str(e.category),
                operationTypes: ops,
            });
        if (model) out.set(model.endpoint, model);
    }
    return [...out.values()];
}

/**
 * Every Higgsfield model a key can call: the static six plus everything
 * `GET /models` lists for it (84 at the time of writing). Results are cached
 * per key (hashed) for 10 minutes and registered in the catalog so the
 * runtime knows each discovered model's output type and image input.
 *
 * Any failure — 401, timeout, unexpected JSON — falls back to the static
 * catalog, so this can never shrink or break the pickers.
 */
export async function listHiggsfieldModels(key: string | null | undefined): Promise<HiggsfieldModel[]> {
    const fallback = [...HIGGSFIELD_STATIC_MODELS];
    if (!key) return fallback;

    const cacheKey = createHash('sha256').update(key).digest('hex');
    const cached = discoveryCache.get(cacheKey);
    if (cached && Date.now() - cached.at < cached.ttl) return cached.models;

    let discovered: HiggsfieldModel[] = [];
    let ok = false;
    try {
        const response = await fetch(`${HIGGSFIELD.baseUrl}${HIGGSFIELD.endpoints.models}`, {
            headers: await authHeaders(null, key),
            signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
        });
        if (response.ok) {
            discovered = parseHiggsfieldModelList(await response.json());
            ok = discovered.length > 0;
        }
    } catch {
        // Network / parse failure: static catalog only.
    }

    registerHiggsfieldModels(discovered);
    const known = new Set(fallback.map((m) => m.endpoint));
    const models = [...fallback, ...discovered.filter((m) => !known.has(m.endpoint))];
    discoveryCache.set(cacheKey, { at: Date.now(), ttl: ok ? DISCOVERY_TTL_MS : DISCOVERY_FAILURE_TTL_MS, models });
    return models;
}

/**
 * Make sure a discovered (`higgsfield/path:`) model's listed metadata is
 * registered before it is run — a cold server instance has not listed models
 * yet, and the path alone can't say e.g. that `/higgsfield-ai/dop/standard`
 * is a video model. Uses the cached list; no-op for static models.
 */
export async function ensureHiggsfieldModelKnown(modelId: string, key: string | null | undefined): Promise<void> {
    if (!key || !modelId.startsWith(HIGGSFIELD_PATH_ID_PREFIX) || isHiggsfieldModelRegistered(modelId)) return;
    await listHiggsfieldModels(key);
}
