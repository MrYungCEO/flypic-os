/**
 * Provider adapters for durable jobs. Status checks are GET-only; the single
 * POST here is the recorded "retry once after a provider-reported generic
 * failure" for Higgsfield, which the service performs under a lease.
 */

import {
    HIGGSFIELD,
    createHiggsfieldRequest,
    getHiggsfieldRequest,
    extractHiggsfieldOutputUrl,
    HiggsfieldJobError,
} from '@/lib/higgsfield';
import type { ProviderJobProvider } from './config';

export type ProviderPoll =
    | { state: 'pending'; status: string; raw: unknown }
    | { state: 'succeeded'; status: string; outputUrl: string; raw: unknown }
    | {
        state: 'failed';
        status: string;
        /** User-facing reason (incl. request id for Higgsfield). */
        message: string;
        /** Provider's own error text, if any. */
        upstreamError: string | null;
        /** Generic provider failure worth exactly one resubmit. */
        retryable: boolean;
        raw: unknown;
    };

export interface ProviderAdapter {
    /** GET the provider's status for an accepted request. Never POSTs. */
    poll(requestId: string, key: string, opts: { statusUrl?: string | null }): Promise<ProviderPoll>;
    /** Optional recorded resubmit (POST). Only called for a provider-reported generic failure. */
    resubmit?(modelId: string, input: Record<string, unknown>, key: string): Promise<{ requestId: string; statusUrl: string | null }>;
}

/** Trim a provider body before persisting it (no huge logs / base64 echoes). */
export function trimRaw(raw: unknown): unknown {
    try {
        const s = JSON.stringify(raw);
        if (s.length <= 8000) return raw;
        return { truncated: true, head: s.slice(0, 8000) };
    } catch {
        return null;
    }
}

export const higgsfieldAdapter: ProviderAdapter = {
    async poll(requestId, key, { statusUrl }) {
        const req = await getHiggsfieldRequest(requestId, null, key, statusUrl ?? null);
        const status = String(req.status || '').toLowerCase();
        const raw = trimRaw(req);
        if ((HIGGSFIELD.statuses.done as readonly string[]).includes(status)) {
            const url = extractHiggsfieldOutputUrl(req as any);
            if (!url) {
                return {
                    state: 'failed', status, raw, retryable: false, upstreamError: 'completed without an output url',
                    message: `Higgsfield finished request ${requestId} but returned no output.`,
                };
            }
            return { state: 'succeeded', status, outputUrl: url, raw };
        }
        if ((HIGGSFIELD.statuses.failed as readonly string[]).includes(status)) {
            const err = new HiggsfieldJobError(req.request_id || requestId, status, req.error);
            return { state: 'failed', status, raw, message: err.message, upstreamError: err.upstreamError, retryable: err.retryable };
        }
        return { state: 'pending', status: status || 'queued', raw };
    },
    async resubmit(modelId, input, key) {
        const created = await createHiggsfieldRequest(modelId, input, null, key);
        return { requestId: created.request_id, statusUrl: created.status_url ?? null };
    },
};

const REPLICATE_API_BASE = 'https://api.replicate.com/v1';

function replicateOutputUrl(output: unknown): string | null {
    if (typeof output === 'string') return output;
    if (Array.isArray(output) && typeof output[0] === 'string') return output[0];
    if (output && typeof output === 'object' && typeof (output as any).url === 'string') return (output as any).url;
    return null;
}

export const replicateAdapter: ProviderAdapter = {
    async poll(predictionId, key) {
        const res = await fetch(`${REPLICATE_API_BASE}/predictions/${encodeURIComponent(predictionId)}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${key}` },
            cache: 'no-store',
        });
        if (!res.ok) {
            throw new Error(`Replicate API error: ${res.status} - ${(await res.text()).slice(0, 300)}`);
        }
        const p = await res.json();
        const status = String(p.status || '').toLowerCase();
        const raw = trimRaw({ id: p.id, status: p.status, error: p.error, output: p.output, metrics: p.metrics, created_at: p.created_at, completed_at: p.completed_at });
        if (status === 'succeeded') {
            const url = replicateOutputUrl(p.output);
            if (!url) {
                return { state: 'failed', status, raw, retryable: false, upstreamError: 'no output', message: `Replicate finished prediction ${predictionId} but returned no output.` };
            }
            return { state: 'succeeded', status, outputUrl: url, raw };
        }
        if (status === 'failed' || status === 'canceled' || status === 'cancelled') {
            const reason = typeof p.error === 'string' ? p.error : p.error ? JSON.stringify(p.error) : null;
            return {
                state: 'failed', status, raw, retryable: false, upstreamError: reason,
                message: status === 'failed'
                    ? `Replicate couldn't generate this (prediction ${predictionId})${reason ? `: ${reason.slice(0, 300)}` : '.'}`
                    : `Replicate prediction ${predictionId} was canceled.`,
            };
        }
        return { state: 'pending', status: status || 'starting', raw };
    },
};

// `local` (FlyPic Desktop) jobs are pushed by the worker, not polled — no adapter.
export const DEFAULT_ADAPTERS: Record<Exclude<ProviderJobProvider, 'local'>, ProviderAdapter> = {
    higgsfield: higgsfieldAdapter,
    replicate: replicateAdapter,
};
