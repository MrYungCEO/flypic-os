/**
 * Workflow execution for MCP.
 *
 * Flypic has two flavours of workflow:
 *   - `Workflow` (template-based, webhook-driven) — public/admin-managed.
 *     Executable from MCP by POSTing the formData to the webhookUrl.
 *   - `VisualWorkflow` (per-user node graphs) — executed by
 *     `executeVisualWorkflow` which relies on Clerk's `currentUser()`.
 *     Until that helper is factored to accept an explicit userId we can't run
 *     it from MCP; this module returns a deep link back into the studio
 *     instead. The autopilot has the same limitation (it returns a
 *     `navigate` command rather than running the workflow itself).
 */

import { prisma } from '@/lib/db';

export type RunWorkflowResult =
    | { kind: 'template_ran'; workflowId: string; status: number; response: unknown }
    | { kind: 'template_failed'; workflowId: string; error: string }
    | { kind: 'visual_redirect'; workflowId: string; studioUrl: string; note: string }
    | { kind: 'not_found' };

/**
 * Run a workflow by id. Looks the id up in both tables; templates are
 * webhook-fired, visual workflows return a studio deep link.
 *
 * @param baseUrl  e.g. `https://flypic.app` — used to build the visual-workflow
 *                 deep link. Pass the request origin from the MCP route.
 */
export async function runWorkflow(opts: {
    userId: string;
    workflowId: string;
    formData?: Record<string, unknown>;
    baseUrl: string;
}): Promise<RunWorkflowResult> {
    const tpl = await prisma.workflow.findUnique({
        where: { id: opts.workflowId },
        select: { id: true, webhookUrl: true, enabled: true, name: true },
    });
    if (tpl) {
        if (!tpl.enabled) {
            return { kind: 'template_failed', workflowId: tpl.id, error: 'Workflow is disabled' };
        }
        if (!tpl.webhookUrl) {
            return { kind: 'template_failed', workflowId: tpl.id, error: 'Workflow has no webhook configured' };
        }
        try {
            const res = await fetch(tpl.webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: opts.userId,
                    workflowId: tpl.id,
                    workflowName: tpl.name,
                    formData: opts.formData ?? {},
                }),
                signal: AbortSignal.timeout(60_000),
            });
            const text = await res.text();
            let parsed: unknown = text;
            try { parsed = JSON.parse(text); } catch { /* keep as text */ }
            return { kind: 'template_ran', workflowId: tpl.id, status: res.status, response: parsed };
        } catch (e: any) {
            return { kind: 'template_failed', workflowId: tpl.id, error: e?.message || 'Webhook call failed' };
        }
    }

    const visual = await prisma.visualWorkflow.findFirst({
        where: { id: opts.workflowId, userId: opts.userId },
        select: { id: true, name: true },
    });
    if (visual) {
        const studioUrl = `${opts.baseUrl.replace(/\/$/, '')}/app?workflow=${encodeURIComponent(visual.id)}`;
        return {
            kind: 'visual_redirect',
            workflowId: visual.id,
            studioUrl,
            note: 'Visual workflows require an in-browser session. Open the studio URL to run this workflow.',
        };
    }

    return { kind: 'not_found' };
}
