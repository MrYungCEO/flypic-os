// Shared (client + server) Terms-of-Service constants and the client-side
// "should we prompt?" decision. Kept dependency-free so the API route, the
// modal and the node tests all use the same version string.

export const CURRENT_TOS_VERSION = '2026-04-20';

/** localStorage key holding the ToS version this browser has accepted. */
export const TOS_ACCEPTED_STORAGE_KEY = 'flypic_tos_accepted';

/**
 * Decide from a GET /api/user/tos response whether to show the ToS modal.
 * Only an explicit `accepted: false` from a successful response prompts —
 * 401/5xx, network errors and malformed bodies fail open so a transient
 * auth-attach race can never nag a user who already accepted.
 */
export function tosNeedsAcceptance(ok: boolean, body: unknown): boolean {
    if (!ok || !body || typeof body !== 'object') return false;
    return (body as { accepted?: unknown }).accepted === false;
}

export function readTosMemo(storage: Pick<Storage, 'getItem'> | null | undefined): boolean {
    try {
        return storage?.getItem(TOS_ACCEPTED_STORAGE_KEY) === CURRENT_TOS_VERSION;
    } catch {
        return false;
    }
}

export function writeTosMemo(storage: Pick<Storage, 'setItem'> | null | undefined): void {
    try {
        storage?.setItem(TOS_ACCEPTED_STORAGE_KEY, CURRENT_TOS_VERSION);
    } catch {
        // storage disabled / quota — the server record still holds
    }
}

type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Fetch ToS status, retrying a 401 once (Clerk may still be attaching the
 * session). Resolves true only when the server explicitly says not-accepted.
 */
export async function checkTosNeedsAcceptance(
    fetchImpl: FetchLike,
    retryDelayMs = 800,
): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const res = await fetchImpl('/api/user/tos');
            if (res.status === 401 && attempt === 0) {
                await new Promise(r => setTimeout(r, retryDelayMs));
                continue;
            }
            const body = res.ok ? await res.json().catch(() => null) : null;
            const needs = tosNeedsAcceptance(res.ok, body);
            // Server confirms acceptance → remember it so flaky GETs can't re-loop.
            if (res.ok && (body as { accepted?: unknown } | null)?.accepted === true) {
                writeTosMemo(typeof window !== 'undefined' ? window.localStorage : null);
            }
            return needs;
        } catch {
            return false;
        }
    }
    return false;
}
