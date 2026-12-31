/**
 * Thin local handoff client for Kingly Suite cross-app workflows:
 *   - FlyPic → RoboVoice  (voiceover script / asset handoff to local gateway http://127.0.0.1:7895/api/handoff/voiceover)
 *   - FlyPic → InfiniBot  (rendered asset / metadata handoff to local gateway http://127.0.0.1:18789)
 *
 * Defaults strictly to loopback hosts (`127.0.0.1`, `localhost`, `[::1]`) with
 * bounded timeouts and structured offline errors so desktop UX stays crisp when
 * sibling suite apps aren't running.
 */

export const DEFAULT_ROBOVOICE_URL = 'http://127.0.0.1:7895';
export const DEFAULT_INFINIBOT_URL = 'http://127.0.0.1:18789';
export const DEFAULT_HANDOFF_TIMEOUT_MS = 5_000;

export type SuiteTarget = 'robovoice' | 'infinibot';

export interface RoboVoiceHandoffPayload {
    /** Script text to voice over in RoboVoice (at least script or assetUrl/assetPath required). */
    script?: string;
    /** Rendered video/image URL or local path to attach alongside the script. */
    assetUrl?: string;
    assetPath?: string;
    /** Optional preferred voice identifier or preset name. */
    voiceId?: string;
    language?: string;
    projectId?: string;
    metadata?: Record<string, unknown>;
}

export interface InfiniBotHandoffPayload {
    assetType: 'image' | 'video' | 'audio';
    assetUrl?: string;
    assetPath?: string;
    prompt?: string;
    model?: string;
    width?: number;
    height?: number;
    durationSeconds?: number;
    projectId?: string;
    metadata?: Record<string, unknown>;
}

export interface HandoffOptions {
    /** Override gateway base URL (defaults to env or loopback default). */
    baseUrl?: string;
    /** Endpoint path on the target gateway (default `/api/handoff/flypic`). */
    endpointPath?: string;
    /** Optional bearer token (e.g. local gateway token or Suite JWT). */
    bearerToken?: string;
    /** Request timeout in ms (default 5000). */
    timeoutMs?: number;
    /** Allow non-loopback target URLs (default false for safety). */
    allowRemote?: boolean;
    /** Injectable fetch implementation (for tests). */
    fetchImpl?: typeof fetch;
}

export type HandoffErrorCode = 'invalid_url' | 'invalid_payload' | 'timeout' | 'offline' | 'http_error';

export type HandoffResult<T = Record<string, unknown>> =
    | { ok: true; target: SuiteTarget; status: number; url: string; data: T | null }
    | { ok: false; target: SuiteTarget; code: HandoffErrorCode; status?: number; url?: string; error: string };

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function targetLabel(target: SuiteTarget): string {
    return target === 'robovoice' ? 'RoboVoice' : 'InfiniBot';
}

export function resolveGatewayUrl(target: SuiteTarget, override?: string): string {
    if (override && override.trim()) return override.trim().replace(/\/+$/, '');
    if (target === 'robovoice') {
        return (process.env.ROBOVOICE_GATEWAY_URL || DEFAULT_ROBOVOICE_URL).trim().replace(/\/+$/, '');
    }
    return (process.env.INFINIBOT_GATEWAY_URL || DEFAULT_INFINIBOT_URL).trim().replace(/\/+$/, '');
}

function validateGatewayUrl(target: SuiteTarget, baseUrl: string, allowRemote: boolean): { ok: true; url: URL } | { ok: false; error: string } {
    let parsed: URL;
    try {
        parsed = new URL(baseUrl);
    } catch {
        return { ok: false, error: `Invalid ${targetLabel(target)} gateway URL: "${baseUrl}".` };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: `${targetLabel(target)} gateway URL must use http or https.` };
    }
    if (!allowRemote && !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
        return {
            ok: false,
            error: `Refusing non-loopback ${targetLabel(target)} gateway "${parsed.hostname}" (pass allowRemote: true to override).`,
        };
    }
    return { ok: true, url: parsed };
}

function isAbortError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const name = (err as { name?: unknown }).name;
    return name === 'AbortError' || name === 'TimeoutError';
}

async function postHandoff<T = Record<string, unknown>>(
    target: SuiteTarget,
    body: Record<string, unknown>,
    opts: HandoffOptions = {},
): Promise<HandoffResult<T>> {
    const baseUrl = resolveGatewayUrl(target, opts.baseUrl);
    const checked = validateGatewayUrl(target, baseUrl, opts.allowRemote === true);
    if (!checked.ok) {
        return { ok: false, target, code: 'invalid_url', error: checked.error };
    }

    const path = opts.endpointPath ?? '/api/handoff/flypic';
    const url = `${checked.url.origin}${path.startsWith('/') ? path : `/${path}`}`;
    const timeoutMs = Math.max(100, opts.timeoutMs ?? DEFAULT_HANDOFF_TIMEOUT_MS);
    const fetchFn = opts.fetchImpl ?? globalThis.fetch;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-FlyPic-Handoff': '1',
        };
        if (opts.bearerToken) {
            headers.Authorization = `Bearer ${opts.bearerToken}`;
        }

        const res = await fetchFn(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            signal: controller.signal,
        });

        const text = await res.text().catch(() => '');
        let parsed: T | null = null;
        if (text) {
            try {
                parsed = JSON.parse(text) as T;
            } catch {
                parsed = null;
            }
        }

        if (!res.ok) {
            const serverMsg =
                parsed && typeof parsed === 'object' && 'error' in (parsed as Record<string, unknown>)
                    ? String((parsed as Record<string, unknown>).error)
                    : text.slice(0, 200);
            return {
                ok: false,
                target,
                code: 'http_error',
                status: res.status,
                url,
                error: `${targetLabel(target)} rejected handoff (HTTP ${res.status})${serverMsg ? `: ${serverMsg}` : ''}.`,
            };
        }

        return { ok: true, target, status: res.status, url, data: parsed };
    } catch (err) {
        if (isAbortError(err)) {
            return {
                ok: false,
                target,
                code: 'timeout',
                url,
                error: `${targetLabel(target)} did not respond within ${timeoutMs}ms at ${checked.url.origin}.`,
            };
        }
        const detail = err instanceof Error ? err.message : String(err);
        return {
            ok: false,
            target,
            code: 'offline',
            url,
            error: `${targetLabel(target)} is offline or unreachable at ${checked.url.origin}. Start ${targetLabel(target)} and try again (${detail}).`,
        };
    } finally {
        clearTimeout(timer);
    }
}

/** Send a voiceover script and/or rendered asset handoff from FlyPic to local RoboVoice (`http://127.0.0.1:7895/api/handoff/voiceover`). */
export async function handoffToRoboVoice<T = Record<string, unknown>>(
    payload: RoboVoiceHandoffPayload,
    opts?: HandoffOptions,
): Promise<HandoffResult<T>> {
    const script = payload.script?.trim();
    const assetUrl = payload.assetUrl?.trim();
    const assetPath = payload.assetPath?.trim();
    if (!script && !assetUrl && !assetPath) {
        return {
            ok: false,
            target: 'robovoice',
            code: 'invalid_payload',
            error: 'RoboVoice handoff requires at least one of script, assetUrl, or assetPath.',
        };
    }
    const metadata: Record<string, unknown> = {
        ...(payload.metadata ?? {}),
        ...(assetUrl ? { assetUrl } : {}),
        ...(assetPath ? { assetPath } : {}),
        ...(payload.projectId ? { projectId: payload.projectId } : {}),
    };
    return postHandoff<T>(
        'robovoice',
        {
            source: 'flypic',
            kind: 'voiceover',
            ...(script ? { text: script, script } : {}),
            ...(assetUrl ? { assetUrl } : {}),
            ...(assetPath ? { assetPath } : {}),
            ...(payload.voiceId ? { voice: payload.voiceId, voiceId: payload.voiceId } : {}),
            ...(payload.language ? { language: payload.language } : {}),
            ...(payload.projectId ? { job_id: payload.projectId, projectId: payload.projectId } : {}),
            ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
            createdAt: new Date().toISOString(),
        },
        { endpointPath: '/api/handoff/voiceover', ...opts },
    );
}

/** Send a rendered image/video/audio asset and generation metadata from FlyPic to local InfiniBot gateway. */
export async function handoffToInfiniBot<T = Record<string, unknown>>(
    payload: InfiniBotHandoffPayload,
    opts?: HandoffOptions,
): Promise<HandoffResult<T>> {
    const assetUrl = payload.assetUrl?.trim();
    const assetPath = payload.assetPath?.trim();
    if (!assetUrl && !assetPath) {
        return {
            ok: false,
            target: 'infinibot',
            code: 'invalid_payload',
            error: 'InfiniBot handoff requires assetUrl or assetPath.',
        };
    }
    return postHandoff<T>(
        'infinibot',
        {
            source: 'flypic',
            kind: 'asset',
            assetType: payload.assetType,
            ...(assetUrl ? { assetUrl } : {}),
            ...(assetPath ? { assetPath } : {}),
            ...(payload.prompt ? { prompt: payload.prompt } : {}),
            ...(payload.model ? { model: payload.model } : {}),
            ...(typeof payload.width === 'number' ? { width: payload.width } : {}),
            ...(typeof payload.height === 'number' ? { height: payload.height } : {}),
            ...(typeof payload.durationSeconds === 'number' ? { durationSeconds: payload.durationSeconds } : {}),
            ...(payload.projectId ? { projectId: payload.projectId } : {}),
            ...(payload.metadata ? { metadata: payload.metadata } : {}),
            createdAt: new Date().toISOString(),
        },
        opts,
    );
}

/** Lightweight health probe for a local suite sibling gateway. */
export async function checkSuiteGatewayHealth(
    target: SuiteTarget,
    opts: Pick<HandoffOptions, 'baseUrl' | 'timeoutMs' | 'allowRemote' | 'fetchImpl'> & { healthPath?: string } = {},
): Promise<{ ok: boolean; target: SuiteTarget; url?: string; status?: number; code?: HandoffErrorCode; error?: string }> {
    const baseUrl = resolveGatewayUrl(target, opts.baseUrl);
    const checked = validateGatewayUrl(target, baseUrl, opts.allowRemote === true);
    if (!checked.ok) {
        return { ok: false, target, code: 'invalid_url', error: checked.error };
    }
    const path = opts.healthPath ?? (target === 'robovoice' ? '/.well-known/robovoice-local' : '/health');
    const url = `${checked.url.origin}${path.startsWith('/') ? path : `/${path}`}`;
    const timeoutMs = Math.max(100, opts.timeoutMs ?? 2_000);
    const fetchFn = opts.fetchImpl ?? globalThis.fetch;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetchFn(url, { method: 'GET', signal: controller.signal });
        return res.ok
            ? { ok: true, target, url, status: res.status }
            : { ok: false, target, url, status: res.status, code: 'http_error', error: `${targetLabel(target)} health returned HTTP ${res.status}.` };
    } catch (err) {
        if (isAbortError(err)) {
            return { ok: false, target, url, code: 'timeout', error: `${targetLabel(target)} health check timed out after ${timeoutMs}ms.` };
        }
        return { ok: false, target, url, code: 'offline', error: `${targetLabel(target)} is not running at ${checked.url.origin}.` };
    } finally {
        clearTimeout(timer);
    }
}
