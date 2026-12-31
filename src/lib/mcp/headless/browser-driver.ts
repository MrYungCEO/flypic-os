/**
 * Headless studio browser driver.
 *
 * Launches a NON-VISIBLE Chromium (Playwright, `headless: true`), authenticates
 * it as the requesting user via a Clerk sign-in ticket, and loads the studio
 * SPA. The studio's <RemoteAutopilotBridge> then subscribes to the autopilot
 * SSE channel exactly as a real user tab would — so once this returns ok, the
 * caller can drive the headless tab through the SAME `remoteChannel.enqueue`
 * loop that drives a live tab. No new control path is introduced.
 *
 * Resource model:
 *   - One Chromium process is kept warm on globalThis (a tiny pool of size 1)
 *     and reused across requests to avoid cold-start cost.
 *   - Each request gets its own browser CONTEXT (isolated cookies/session),
 *     which is closed when the request finishes — so per-request state never
 *     leaks and idle requests hold nothing open but the warm browser.
 *   - The warm browser is closed automatically after an idle period.
 *
 * Playwright is imported via a NON-LITERAL specifier so the project still
 * type-checks and builds when the package/binary isn't installed; in that case
 * `launchHeadlessStudio` returns `{ ok: false }` and the caller degrades to the
 * service interpreter.
 */

import 'server-only';
import { remoteChannel } from '@/lib/agent-autonomy/remote-channel';
import { createSignInTicket } from './clerk-session';

// Minimal structural types so we don't depend on Playwright's types at build.
interface PwBrowser {
    newContext(opts?: unknown): Promise<PwContext>;
    close(): Promise<void>;
    isConnected(): boolean;
}
interface PwContext {
    newPage(): Promise<PwPage>;
    close(): Promise<void>;
}
interface PwPage {
    goto(url: string, opts?: unknown): Promise<unknown>;
    close(): Promise<void>;
}

const IDLE_CLOSE_MS = 120_000;

interface Pool {
    browser: PwBrowser | null;
    launching: Promise<PwBrowser | null> | null;
    idleTimer: NodeJS.Timeout | null;
}

const GLOBAL_KEY = '__flypic_headless_browser_pool__';
const g = globalThis as unknown as { [GLOBAL_KEY]?: Pool };
const pool: Pool = g[GLOBAL_KEY] ?? (g[GLOBAL_KEY] = { browser: null, launching: null, idleTimer: null });

async function loadChromium(): Promise<{ launch: (opts: unknown) => Promise<PwBrowser> } | null> {
    try {
        // Non-literal specifier: keeps tsc/next from hard-requiring the module.
        const spec = 'playwright';
        const mod: any = await import(/* webpackIgnore: true */ spec);
        return (mod.chromium ?? mod.default?.chromium) ?? null;
    } catch {
        return null;
    }
}

function scheduleIdleClose() {
    if (pool.idleTimer) clearTimeout(pool.idleTimer);
    pool.idleTimer = setTimeout(() => {
        const b = pool.browser;
        pool.browser = null;
        b?.close().catch(() => {});
    }, IDLE_CLOSE_MS);
    // Don't keep the event loop alive just for the idle timer.
    pool.idleTimer.unref?.();
}

async function getWarmBrowser(): Promise<PwBrowser | null> {
    if (pool.browser && pool.browser.isConnected()) return pool.browser;
    if (pool.launching) return pool.launching;
    pool.launching = (async () => {
        const chromium = await loadChromium();
        if (!chromium) return null;
        try {
            const browser = await chromium.launch({
                headless: true,
                args: ['--no-sandbox', '--disable-dev-shm-usage'],
            });
            pool.browser = browser;
            return browser;
        } catch {
            return null;
        } finally {
            pool.launching = null;
        }
    })();
    return pool.launching;
}

export interface HeadlessHandle {
    ok: true;
    /** Tear down this request's context (keeps the warm browser alive). */
    close: () => Promise<void>;
}
export type LaunchResult = HeadlessHandle | { ok: false; reason: string };

/**
 * Bring up a headless, authenticated studio tab for `userId` and wait until it
 * has attached to the remote-control channel. Returns a handle whose `close()`
 * disposes only this request's browser context.
 */
export async function launchHeadlessStudio(opts: {
    userId: string;
    baseUrl: string;
    attachTimeoutMs?: number;
}): Promise<LaunchResult> {
    const browser = await getWarmBrowser();
    if (!browser) return { ok: false, reason: 'Playwright/Chromium is not available in this environment' };

    let context: PwContext | null = null;
    try {
        const ticket = await createSignInTicket(opts.userId).catch((e) => {
            throw new Error(`Clerk sign-in ticket failed: ${e instanceof Error ? e.message : 'unknown'}`);
        });

        context = await browser.newContext();
        const page = await context.newPage();

        const base = opts.baseUrl.replace(/\/$/, '');
        // Clerk's <SignIn> consumes the ticket and establishes the session, then
        // redirects to the studio where RemoteAutopilotBridge mounts.
        const url = `${base}/sign-in?__clerk_ticket=${encodeURIComponent(ticket)}&redirect_url=${encodeURIComponent('/app')}`;
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });

        // Wait for the in-page bridge to SSE-subscribe (observed server-side via
        // the remote channel) rather than scraping the DOM.
        const deadline = Date.now() + (opts.attachTimeoutMs ?? 30_000);
        while (Date.now() < deadline) {
            if (await remoteChannel.isConnected(opts.userId)) {
                const ctx = context;
                scheduleIdleClose();
                return {
                    ok: true,
                    close: async () => { await ctx.close().catch(() => {}); },
                };
            }
            await new Promise((r) => setTimeout(r, 500));
        }
        await context.close().catch(() => {});
        return { ok: false, reason: 'Headless studio tab did not attach to the remote channel in time' };
    } catch (err) {
        if (context) await context.close().catch(() => {});
        return { ok: false, reason: err instanceof Error ? err.message : 'headless launch failed' };
    }
}
