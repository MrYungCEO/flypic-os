/**
 * The real LocalRuntime: this machine's ComfyUI, through the existing local
 * model stack (server-only). Status = the registry's node/weight check, inputs
 * = ingestInput (renamed + uploaded into ComfyUI), generation = the local job
 * manager (WebSocket progress, /history polling, stall watchdog, disk storage).
 */

import { promises as fs } from 'node:fs';
import { ensureFeatures } from '../local-models/setup-service';
import { FEATURES } from '../local-models/requirements';
import { getLocalBackendStatus, getLocalModel, listLocalModels, localInputSchema } from '../local-models/registry';
import { ingestInput } from '../local-models/inputs';
import { localJobs, type LocalJobSnapshot } from '../local-models/jobs';
import { localMediaPath } from '../local-models/storage';
import { cloudModelKey, type LocalModelAdvert } from './protocol';
import { RuntimeRunError, type LocalRuntime, type RuntimeModel, type RuntimeOutput, type RuntimeProgress, type RuntimeStatus } from './worker';

const CONTENT_TYPES: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export function comfyRuntime(): LocalRuntime {
    return {
        async status({ fresh } = {}): Promise<RuntimeStatus> {
            const s = await getLocalBackendStatus({ fresh, timeoutMs: 2_500 });
            const models: LocalModelAdvert[] = listLocalModels().map((m) => {
                const st = s.models.find(x => x.modelId === m.modelId);
                return {
                    modelId: m.modelId,
                    key: cloudModelKey(m.modelId),
                    name: m.name,
                    description: m.description,
                    type: m.type,
                    available: s.reachable && !!st?.available,
                    missing: st?.missing ?? [],
                    inputSchema: localInputSchema(m, s),
                };
            });
            return { reachable: s.reachable, error: s.error, gpu: s.gpu, models };
        },

        getModel(modelId: string): RuntimeModel | undefined {
            const m = getLocalModel(modelId);
            return m && !m.hidden ? m : undefined;
        },

        ingest(data, filename, mimeType) {
            return ingestInput(Buffer.from(data), filename, mimeType);
        },

        async run(model, request, opts): Promise<RuntimeOutput> {
            const def = getLocalModel(model.modelId);
            if (!def) throw new RuntimeRunError(`Unknown local model ${model.modelId}`, 'unsupported_model');
            let job: LocalJobSnapshot;
            try {
                // clientRequestId = the cloud job id: a re-delivered job re-attaches instead of rendering twice.
                job = await localJobs.submit({ model: def, request, userId: null, clientRequestId: opts.jobKey.replace(/[^\w-]/g, '').slice(0, 64) || undefined });
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                throw new RuntimeRunError(msg, /unreachable/i.test(msg) ? 'comfy_unavailable' : 'generation_failed');
            }
            const done = await waitForJob(job.id, opts.onProgress, opts.signal);
            if (done.status === 'cancelled') throw new RuntimeRunError(done.error || 'Cancelled', 'cancelled');
            if (done.status !== 'completed' || !done.result) throw new RuntimeRunError(done.error || 'Generation failed', 'generation_failed');

            const { data, ext } = await readResult(done.result.url);
            return {
                data,
                ext,
                contentType: CONTENT_TYPES[ext] ?? 'application/octet-stream',
                width: done.result.width,
                height: done.result.height,
                frames: def.type === 'video' ? done.result.frames : undefined,
                fps: typeof (request as { fps?: unknown }).fps === 'number' ? (request as { fps: number }).fps : undefined,
                seed: done.result.seed,
                renderMs: done.renderMs,
            };
        },

        async ensureSetup(modelId: string) {
            const features = FEATURES.filter(f => f.modelIds.includes(modelId)).map(f => f.id);
            if (features.length) await ensureFeatures(features);
        },
    };
}

/** Follow a local job to a terminal state, forwarding progress; abort cancels it in ComfyUI. */
function waitForJob(jobId: string, onProgress: (p: RuntimeProgress) => void, signal: AbortSignal): Promise<LocalJobSnapshot> {
    return new Promise((resolve) => {
        let settled = false;
        const forward = (s: LocalJobSnapshot) => {
            if (settled) return;
            if (s.status === 'completed' || s.status === 'failed' || s.status === 'cancelled') {
                settled = true;
                cleanup();
                resolve(s);
                return;
            }
            onProgress({ phase: s.status === 'saving' ? 'saving' : s.status === 'queued' ? 'queued' : 'running', progress: s.progress, stage: s.stage, step: s.step, queuePosition: s.queuePosition });
        };
        const unlisten = localJobs.listen(jobId, forward);
        // Listeners only see changes: also poll, so a job that finished before we attached resolves.
        const timer = setInterval(() => { const s = localJobs.snapshot(jobId); if (s) forward(s); }, 1_000);
        const onAbort = () => { void localJobs.cancel(jobId); };
        signal.addEventListener('abort', onAbort, { once: true });
        function cleanup() {
            unlisten();
            clearInterval(timer);
            signal.removeEventListener('abort', onAbort);
        }
        const now = localJobs.snapshot(jobId);
        if (now) forward(now);
        if (signal.aborted) onAbort();
    });
}

async function readResult(url: string): Promise<{ data: Uint8Array; ext: string }> {
    const disk = /^\/api\/local\/media\/([^/?#]+)$/.exec(url);
    if (disk) {
        const name = decodeURIComponent(disk[1]);
        return { data: new Uint8Array(await fs.readFile(localMediaPath(name))), ext: (name.split('.').pop() || 'mp4').toLowerCase() };
    }
    // Blob mode (a desktop with a Blob token): the output is already public; re-upload it to the job's target.
    const res = await fetch(url);
    if (!res.ok) throw new RuntimeRunError(`Couldn’t read the finished file (HTTP ${res.status})`, 'generation_failed');
    const ext = (new URL(url).pathname.split('.').pop() || 'mp4').toLowerCase();
    return { data: new Uint8Array(await res.arrayBuffer()), ext };
}
