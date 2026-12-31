/**
 * MCP server runtime configuration, sourced from environment variables.
 *
 * FLYPIC_AUTOPILOT_FALLBACK controls what happens when a UI-driving tool
 * (currently `autopilot_run`) is invoked but no live, signed-in studio tab is
 * attached to the remote-control channel — or when driving that live tab fails
 * mid-run:
 *
 *   - "headless" (default) — spin up a non-visible headless driver so the
 *     request still completes end-to-end. The driver first tries a real
 *     headless Chromium (Playwright) that authenticates as the same user and
 *     drives the studio SPA; if Playwright/Chromium is unavailable it degrades
 *     to a server-side "service interpreter" that replays the plan's commands
 *     straight against the same internal generation services. Either way the
 *     tool response reports `mode: "headless-fallback"`.
 *   - "none" — disable the fallback. `autopilot_run` returns an error telling
 *     the user to open a studio tab. Use this if you only ever want autopilot
 *     to drive a real, user-visible browser tab.
 */

export type AutopilotFallbackMode = 'headless' | 'none';

export function getAutopilotFallbackMode(): AutopilotFallbackMode {
    const raw = (process.env.FLYPIC_AUTOPILOT_FALLBACK || 'headless').trim().toLowerCase();
    return raw === 'none' ? 'none' : 'headless';
}

/**
 * Whether the headless fallback is allowed to launch a real headless Chromium
 * via Playwright. Defaults on; set FLYPIC_HEADLESS_BROWSER=0 to force the
 * lighter service-interpreter path (e.g. in environments without a browser
 * binary). This only matters when the fallback mode is "headless".
 */
export function isHeadlessBrowserEnabled(): boolean {
    const raw = (process.env.FLYPIC_HEADLESS_BROWSER ?? '1').trim().toLowerCase();
    return raw !== '0' && raw !== 'false' && raw !== 'none';
}
