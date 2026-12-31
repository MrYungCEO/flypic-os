/**
 * Autopilot runner — the autopilot-first execution policy shared by the
 * `autopilot_run` MCP tool (and any future UI-driving tool).
 *
 * Order of attempts:
 *   1. AUTOPILOT (engine "live-tab") — if a signed-in studio tab is already
 *      attached to the remote-control channel, drive it. This is the default
 *      and preferred path: the user watches it happen.
 *   2. HEADLESS FALLBACK — when no tab is attached (or driving the live tab
 *      fails mid-run) and FLYPIC_AUTOPILOT_FALLBACK=headless (default):
 *        a. engine "headless-browser" — launch a non-visible Chromium that
 *           authenticates as the same user and attaches to the channel, then
 *           drive it through the identical command loop.
 *        b. engine "service-interpreter" — if a real browser isn't available,
 *           replay the plan straight against the internal generation services
 *           so the request still completes end-to-end.
 *   3. If FLYPIC_AUTOPILOT_FALLBACK=none and no tab is attached, return an
 *      error asking the user to open a studio tab.
 *
 * Every result reports `mode` ("autopilot" | "headless-fallback") and the
 * concrete `engine` that ran, plus a `fallbackReason` when a fallback kicked in.
 */

import { remoteChannel } from '@/lib/agent-autonomy/remote-channel';
import { runAutopilotPlanner, PlannerError, type KnownAlias, type PlannedCommand } from '@/lib/agent-autonomy/planner';
import { getAutopilotFallbackMode, isHeadlessBrowserEnabled } from './config';
import { interpretPlan } from './headless/interpreter';
import { launchHeadlessStudio } from './headless/browser-driver';

export interface AutopilotRunArgs {
    message: string;
    currentMode?: string;
    currentPrompt?: string | null;
    knownAliases?: KnownAlias[];
    attachedImages?: string[];
    generateTimeoutMs?: number;
    stepTimeoutMs?: number;
    model?: string;
}

export interface AutopilotRunContext {
    userId: string;
    userEmail: string;
    baseUrl: string;
}

interface TimelineStep { kind: string; ok: boolean; skipped?: boolean; message?: string; payload?: unknown }

export interface AutopilotRunResult {
    mode: 'autopilot' | 'headless-fallback';
    engine: 'live-tab' | 'headless-browser' | 'service-interpreter';
    narration: string;
    commands: PlannedCommand[];
    timeline: TimelineStep[];
    completed: boolean;
    fallbackReason?: string;
    results?: unknown;
    error?: string;
}

/** Replay a command list through a channel-attached tab (live or headless). */
async function driveViaChannel(
    userId: string,
    commands: PlannedCommand[],
    timeouts: { generate: number; step: number },
): Promise<{ timeline: TimelineStep[]; completed: boolean }> {
    const timeline: TimelineStep[] = [];
    for (const cmd of commands) {
        const timeoutMs = cmd.kind === 'generate' ? timeouts.generate : timeouts.step;
        try {
            const ack = await remoteChannel.enqueue(userId, cmd, { timeoutMs });
            timeline.push({ kind: cmd.kind, ok: !!ack.ok, message: ack.message, payload: ack.payload });
            if (!ack.ok) break;
        } catch (err) {
            timeline.push({ kind: cmd.kind, ok: false, message: err instanceof Error ? err.message : 'step failed' });
            break;
        }
    }
    const completed = timeline.length === commands.length && timeline.every((t) => t.ok);
    return { timeline, completed };
}

export async function runAutopilot(ctx: AutopilotRunContext, args: AutopilotRunArgs): Promise<AutopilotRunResult> {
    // 1. Plan (shared by every engine).
    let plan: { narration: string; commands: PlannedCommand[] };
    try {
        plan = await runAutopilotPlanner({
            userId: ctx.userId,
            message: args.message,
            currentMode: args.currentMode,
            currentPrompt: args.currentPrompt ?? null,
            knownAliases: args.knownAliases ?? [],
            attachedImages: args.attachedImages,
            model: args.model,
        });
    } catch (err) {
        const message = err instanceof PlannerError ? err.message : err instanceof Error ? err.message : 'Planner failed';
        return {
            mode: 'autopilot', engine: 'live-tab', narration: '', commands: [], timeline: [],
            completed: false, error: message,
        };
    }

    const timeouts = {
        generate: args.generateTimeoutMs ?? 180_000,
        step: args.stepTimeoutMs ?? 10_000,
    };

    // 2. Prefer a live tab.
    if (await remoteChannel.isConnected(ctx.userId)) {
        const { timeline, completed } = await driveViaChannel(ctx.userId, plan.commands, timeouts);
        // Only fall back if the live tab disconnected outright; a step that the
        // tab actively rejected is a real result, not a transport failure.
        const disconnected = !completed && !(await remoteChannel.isConnected(ctx.userId));
        if (!disconnected) {
            return { mode: 'autopilot', engine: 'live-tab', narration: plan.narration, commands: plan.commands, timeline, completed };
        }
        return finishWithFallback(ctx, plan, timeouts, 'Live studio tab disconnected mid-run');
    }

    // 3. No tab attached — fall back per config.
    return finishWithFallback(ctx, plan, timeouts, 'No live studio tab attached');
}

async function finishWithFallback(
    ctx: AutopilotRunContext,
    plan: { narration: string; commands: PlannedCommand[] },
    timeouts: { generate: number; step: number },
    fallbackReason: string,
): Promise<AutopilotRunResult> {
    if (getAutopilotFallbackMode() === 'none') {
        return {
            mode: 'autopilot', engine: 'live-tab', narration: plan.narration, commands: plan.commands,
            timeline: [], completed: false, fallbackReason,
            error: 'No Flypic studio tab is connected and the headless fallback is disabled (FLYPIC_AUTOPILOT_FALLBACK=none). Open the studio in a signed-in browser tab, then retry.',
        };
    }

    // 2a. Try a real headless browser that attaches to the same channel.
    if (isHeadlessBrowserEnabled()) {
        const launch = await launchHeadlessStudio({ userId: ctx.userId, baseUrl: ctx.baseUrl });
        if (launch.ok) {
            try {
                const { timeline, completed } = await driveViaChannel(ctx.userId, plan.commands, timeouts);
                return {
                    mode: 'headless-fallback', engine: 'headless-browser', narration: plan.narration,
                    commands: plan.commands, timeline, completed, fallbackReason,
                };
            } finally {
                await launch.close();
            }
        }
        fallbackReason = `${fallbackReason}; headless browser unavailable (${launch.reason})`;
    }

    // 2b. Last resort: replay the plan against internal services.
    const interp = await interpretPlan({ userId: ctx.userId, userEmail: ctx.userEmail, commands: plan.commands });
    return {
        mode: 'headless-fallback', engine: 'service-interpreter', narration: plan.narration,
        commands: plan.commands, timeline: interp.timeline, completed: interp.completed,
        fallbackReason, results: interp.results,
    };
}
