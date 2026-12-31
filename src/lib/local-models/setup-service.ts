/**
 * Desktop setup service (server-only) — the glue between the setup API routes
 * and the engine: detect ComfyUI, build the checklist, run the installer as a
 * single background job that the wizard follows over SSE.
 *
 * Like the generation job manager, the job lives on globalThis so it survives
 * HMR and is shared by every route handler.
 */

import { appLog } from '@/lib/desktop/logger';
import { detectComfyUI, type ComfyDetection } from './comfy-detect';
import {
    buildPlan,
    fetchLoadedNodeClasses,
    nodeIO,
    runInstall,
    type FeatureVerification,
    type InstallEvent,
    type InstallResult,
    type ItemRunStatus,
    type InstallStep,
    type SetupPlan,
} from './installer';
import { getLocalBackendStatus, getLocalModel } from './registry';
import {
    FEATURES,
    getFeature,
    isFeatureId,
    recommendedFeatures,
    type FeatureId,
} from './requirements';
import { publicSetupState, readSetupState, writeSetupState } from './setup-state';
import { UPSCALE_IMAGE_MODEL_ID, UPSCALE_VIDEO_MODEL_ID } from './upscale/spec';

/**
 * The setup routes write to disk and download many GB, so they only exist on a
 * machine the user owns: the desktop app, a dev server, or an explicit opt-in.
 */
export function localSetupEnabled(): boolean {
    const flag = (process.env.FLYPIC_LOCAL_SETUP || '').toLowerCase();
    if (flag === 'off' || flag === '0' || flag === 'false') return false;
    if (flag === 'on' || flag === '1' || flag === 'true') return true;
    return process.env.FLYPIC_DESKTOP === '1' || process.env.NODE_ENV !== 'production';
}

export async function detect(): Promise<ComfyDetection> {
    const state = readSetupState();
    const detection = await detectComfyUI({ savedPath: state.comfyPath, savedApiBase: state.apiBase });
    // Remember what we found so comfyUrl() follows a non-default port (ComfyUI Desktop uses 8000).
    const patch: Parameters<typeof writeSetupState>[0] = {};
    if (detection.path && detection.path !== state.comfyPath) patch.comfyPath = detection.path;
    if (detection.apiBase && detection.apiBase !== state.apiBase) patch.apiBase = detection.apiBase;
    if (detection.gpu?.tier && detection.gpu.tier !== state.tier) patch.tier = detection.gpu.tier;
    if (Object.keys(patch).length) writeSetupState(patch);
    return detection;
}

/** A ready-to-open workflow for a model: its own graph builder run on a sample prompt. */
export function buildStarterWorkflow(modelId: string): unknown {
    const model = getLocalModel(modelId);
    if (!model) throw new Error(`Unknown local model ${modelId}`);
    const request = model.normalize({ prompt: 'A cozy cabin in a snowy forest at dusk, warm light in the windows', seed: 1 });
    return model.build(request, { filenamePrefix: 'FlyPic' }).graph;
}

/** Ask the running ComfyUI (through the existing registry check) whether each feature can really run. */
export async function verifyFeatures(features: readonly FeatureId[]): Promise<FeatureVerification[]> {
    const status = await getLocalBackendStatus({ fresh: true, timeoutMs: 10_000 });
    return features.map((id) => {
        const feature = getFeature(id)!;
        if (!status.reachable) return { id, ready: false, problems: ['ComfyUI is not running.'] };
        const problems: string[] = [];
        for (const modelId of feature.modelIds) {
            if (modelId === UPSCALE_IMAGE_MODEL_ID) {
                if (!status.upscale?.image) problems.push('The image upscaler files are not visible to ComfyUI yet.');
                continue;
            }
            if (modelId === UPSCALE_VIDEO_MODEL_ID) {
                if (!status.upscale?.seedvr2 && !status.upscale?.rtx) problems.push('The video upscaler is not visible to ComfyUI yet.');
                continue;
            }
            const m = status.models.find(s => s.modelId === modelId);
            if (!m || m.available) continue;
            const nodes = m.missing.filter(x => x.startsWith('node '));
            const files = m.missing.filter(x => !x.startsWith('node '));
            if (nodes.length) problems.push(`Your ComfyUI is missing some building blocks for ${m.name} — update ComfyUI to the latest version.`);
            if (files.length) problems.push(`ComfyUI can't see ${files.length === 1 ? 'one file' : `${files.length} files`} for ${m.name} yet.`);
        }
        return { id, ready: problems.length === 0, problems };
    });
}

function selectedFeatures(requested: unknown, detection: ComfyDetection): FeatureId[] {
    if (Array.isArray(requested)) {
        const valid = requested.filter(isFeatureId);
        if (valid.length) return valid;
    }
    const saved = readSetupState().features?.filter(isFeatureId);
    if (saved?.length) return saved;
    return recommendedFeatures({ tier: detection.gpu?.tier ?? readSetupState().tier ?? null, vramBytes: detection.gpu?.vramBytes });
}

export interface SetupOverview {
    detection: ComfyDetection;
    /** null until ComfyUI's folder is known. */
    plan: SetupPlan | null;
    recommended: FeatureId[];
    state: ReturnType<typeof publicSetupState>;
    job: SetupJobSnapshot;
}

export async function overview(requestedFeatures?: unknown): Promise<SetupOverview> {
    const detection = await detect();
    const recommended = recommendedFeatures({ tier: detection.gpu?.tier ?? null, vramBytes: detection.gpu?.vramBytes });
    let plan: SetupPlan | null = null;
    if (detection.path) {
        const loaded = detection.apiBase ? await fetchLoadedNodeClasses(nodeIO(), detection.apiBase) : null;
        plan = await buildPlan({
            comfyPath: detection.path,
            features: selectedFeatures(requestedFeatures, detection),
            loadedNodeClasses: loaded ?? undefined,
            buildWorkflow: buildStarterWorkflow,
        }).catch((err) => {
            appLog('setup', 'error', 'Could not build the setup plan', { error: String(err) });
            return null;
        });
    }
    return { detection, plan, recommended, state: publicSetupState(), job: setupJob.snapshot() };
}

// ── The background job ──────────────────────────────────────────────────────

export type SetupJobStatus = 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface SetupJobItem {
    id: string;
    status: ItemRunStatus;
    receivedBytes?: number;
    totalBytes?: number;
    bytesPerSec?: number;
    message?: string;
    code?: string;
}

export interface SetupJobSnapshot {
    id: string | null;
    status: SetupJobStatus;
    startedAt?: number;
    finishedAt?: number;
    features: FeatureId[];
    step?: { id: InstallStep; label: string };
    items: Record<string, SetupJobItem>;
    overall: { receivedBytes: number; totalBytes: number; percent: number; bytesPerSec: number; etaSec: number | null };
    log: { at: number; level: string; message: string }[];
    result?: InstallResult;
    error?: string;
}

type Listener = (snap: SetupJobSnapshot) => void;

class SetupJobManager {
    private snap: SetupJobSnapshot = this.blank();
    private controller: AbortController | null = null;
    private listeners = new Set<Listener>();
    private notifyTimer: ReturnType<typeof setTimeout> | null = null;

    private blank(): SetupJobSnapshot {
        return { id: null, status: 'idle', features: [], items: {}, overall: { receivedBytes: 0, totalBytes: 0, percent: 0, bytesPerSec: 0, etaSec: null }, log: [] };
    }

    snapshot(): SetupJobSnapshot {
        return { ...this.snap, items: { ...this.snap.items }, log: [...this.snap.log] };
    }

    listen(fn: Listener): () => void {
        this.listeners.add(fn);
        return () => { this.listeners.delete(fn); };
    }

    /** Coalesce bursts of progress events into ~5 pushes a second. */
    private notify(now = false) {
        const flush = () => {
            this.notifyTimer = null;
            const snap = this.snapshot();
            for (const fn of this.listeners) { try { fn(snap); } catch { /* listener went away */ } }
        };
        if (now) {
            if (this.notifyTimer) clearTimeout(this.notifyTimer);
            flush();
        } else if (!this.notifyTimer) {
            this.notifyTimer = setTimeout(flush, 200);
        }
    }

    private onEvent(ev: InstallEvent) {
        if (ev.type === 'step') this.snap.step = { id: ev.step, label: ev.label };
        else if (ev.type === 'item') {
            const item: SetupJobItem = { ...ev };
            delete (item as { type?: string }).type;
            this.snap.items[ev.id] = { ...this.snap.items[ev.id], ...item };
        } else if (ev.type === 'overall') {
            this.snap.overall = { receivedBytes: ev.receivedBytes, totalBytes: ev.totalBytes, percent: ev.percent, bytesPerSec: ev.bytesPerSec, etaSec: ev.etaSec };
        } else {
            this.snap.log = [...this.snap.log.slice(-199), { at: Date.now(), level: ev.level, message: ev.message }];
            appLog('setup', ev.level, ev.message);
        }
        this.notify(ev.type !== 'item' && ev.type !== 'overall');
    }

    async start(requestedFeatures?: unknown): Promise<SetupJobSnapshot> {
        if (this.snap.status === 'running') return this.snapshot();
        const detection = await detect();
        if (!detection.path) throw new Error('ComfyUI was not found on this computer yet.');
        const features = selectedFeatures(requestedFeatures, detection);
        writeSetupState({ features });

        this.controller = new AbortController();
        this.snap = { ...this.blank(), id: `setup-${Date.now().toString(36)}`, status: 'running', startedAt: Date.now(), features };
        this.notify(true);
        appLog('setup', 'info', 'Setup started', { comfyPath: detection.path, apiBase: detection.apiBase, features });

        const state = readSetupState();
        const verified = { ...state.verified };
        void runInstall({
            comfyPath: detection.path,
            apiBase: detection.apiBase,
            features,
            signal: this.controller.signal,
            onEvent: (ev) => this.onEvent(ev),
            tokens: {
                huggingface: state.tokens?.huggingface || process.env.HF_TOKEN || process.env.HUGGING_FACE_HUB_TOKEN,
                civitai: state.tokens?.civitai || process.env.CIVITAI_API_KEY,
            },
            verified,
            onVerified: (rel, file) => {
                verified[rel] = file;
                writeSetupState({ verified: { ...readSetupState().verified, [rel]: file } });
            },
            buildWorkflow: buildStarterWorkflow,
            pythonPath: detection.pythonPath,
            managerAvailable: detection.managerAvailable,
            verifyFeatures,
        }).then((result) => {
            this.snap.result = result;
            this.snap.status = result.cancelled ? 'cancelled' : result.ok ? 'completed' : 'failed';
            writeSetupState({
                lastRun: { at: Date.now(), ok: result.ok, installed: result.installed.length, failed: result.failed.length },
                ...(result.ok ? { completedAt: Date.now() } : {}),
            });
            appLog('setup', result.ok ? 'info' : 'warn', 'Setup finished', {
                ok: result.ok, cancelled: result.cancelled, installed: result.installed, failed: result.failed.map(f => `${f.id}:${f.code}`), restartRequired: result.restartRequired,
            });
        }, (err) => {
            this.snap.status = 'failed';
            this.snap.error = err instanceof Error ? err.message : String(err);
            appLog('setup', 'error', 'Setup crashed', { error: this.snap.error });
        }).finally(() => {
            this.snap.finishedAt = Date.now();
            this.controller = null;
            this.notify(true);
        });
        return this.snapshot();
    }

    cancel(): SetupJobSnapshot {
        this.controller?.abort();
        return this.snapshot();
    }
}

/**
 * Automatic setup for features the app needs right now (e.g. Motion Swap when
 * the cloud routes a job here): once ComfyUI is detected, start the installer
 * for whatever of `features` is still missing — downloads, add-ons + their pip
 * dependencies, then the /object_info re-check. A no-op when everything is
 * already there, when no ComfyUI was found, or while another setup run is going.
 * The selection is merged into the saved one so the wizard shows the same list.
 */
export async function ensureFeatures(features: readonly FeatureId[]): Promise<{ started: boolean; reason: string; missing: string[] }> {
    if (!localSetupEnabled()) return { started: false, reason: 'setup-disabled', missing: [] };
    if (setupJob.snapshot().status === 'running') return { started: false, reason: 'already-running', missing: [] };
    const detection = await detect();
    if (!detection.path) return { started: false, reason: 'comfyui-not-found', missing: [] };
    const loaded = detection.apiBase ? await fetchLoadedNodeClasses(nodeIO(), detection.apiBase) : null;
    const plan = await buildPlan({ comfyPath: detection.path, features: [...features], loadedNodeClasses: loaded ?? undefined, buildWorkflow: buildStarterWorkflow });
    const missing = plan.items.filter(i => !i.optional && i.status !== 'present' && i.status !== 'unavailable').map(i => i.id);
    if (!missing.length) return { started: false, reason: 'already-installed', missing };
    const saved = readSetupState().features?.filter(isFeatureId) ?? [];
    await setupJob.start([...new Set([...saved, ...features])]);
    appLog('setup', 'info', 'Automatic setup started', { features, missing });
    return { started: true, reason: 'started', missing };
}

const g = globalThis as unknown as { __flypicSetupJob?: SetupJobManager };
export const setupJob: SetupJobManager = g.__flypicSetupJob ?? (g.__flypicSetupJob = new SetupJobManager());

export const ALL_FEATURE_IDS: FeatureId[] = FEATURES.map(f => f.id);
