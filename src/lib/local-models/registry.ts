/**
 * Local model registry (server-only).
 *
 * Local models are defined in code — not AiModel rows — because the DB is
 * shared with production and a row would surface a GPU-bound model to every
 * cloud user. /api/models merges these in only when this server can actually
 * reach a ComfyUI that has the model's nodes and weights installed.
 *
 * To add a model: write its spec (client-safe) + graph builder, then add a
 * LocalModelDefinition here. Routes, jobs, storage and progress are generic.
 */

import { comfy, type ObjectInfo } from './comfyui/client';
import { localModelsEnabled } from './config';
import { LOCAL_PROVIDER } from './shared';
import { LOCAL_IMAGE_MODEL_DEFINITIONS } from './image/definitions';
import { UPSCALE_ONLY_DEFINITIONS } from './upscale/definitions';
import { motionSwap } from './motion-swap/definition';
import { RTX_VSR_NODE, SEEDVR2_NODES, IMAGE_UPSCALE_NODES } from './upscale/graph';
import { SEEDVR2_FILES, UPSCALE_MODELS, upscaleTargetSize } from './upscale/spec';
import {
    buildMiniMaxH3Graph,
    describeNode,
    MINIMAX_H3_MODEL_FILES,
    MINIMAX_H3_REQUIRED_NODES,
    type BuiltGraph,
} from './minimax-h3/graph';
import {
    alignFrameCount,
    MINIMAX_H3_ASPECTS,
    MINIMAX_H3_DURATIONS,
    MINIMAX_H3_MODEL_ID,
    MINIMAX_H3_MODES,
    normalizeMiniMaxH3Request,
    validateMiniMaxH3Request,
    type MiniMaxH3Request,
} from './minimax-h3/spec';

export { LOCAL_PROVIDER };

export interface LocalRequestSummary {
    prompt: string;
    mode: string;
    width: number;
    height: number;
    frames: number;
    aspectRatio: string;
    /** Final size when the output is upscaled (width/height above = the rendered size). */
    upscale?: { width: number; height: number; method: string };
}

export interface LocalModelDefinition<Req = unknown> {
    modelId: string;
    name: string;
    description: string;
    type: 'video' | 'image';
    family: string;
    /** Not listed in /api/models (upscale-only jobs). */
    hidden?: boolean;
    requiredNodes: readonly string[];
    /** Nodes used when present (e.g. low-VRAM patches) — reported per model, never required. */
    optionalNodes?: readonly string[];
    /** Weights that must appear in a loader's combo list. */
    requiredFiles: { node: string; input: string; file: string }[];
    normalize(raw: Record<string, unknown>): Req;
    validate(req: Req): string[];
    /** Optional async checks before queueing (e.g. a LoRA file that's only half downloaded). */
    preflight?(req: Req): Promise<string[]>;
    build(req: Req, ctx: { filenamePrefix: string }): BuiltGraph;
    summarize(req: Req): LocalRequestSummary;
    describeNode(classType: string | undefined): string;
    /** Extra inputSchema surfaced through /api/models. */
    inputSchema: Record<string, unknown>;
    /** inputSchema adjusted to this machine (e.g. per-GPU safe limits); falls back to inputSchema. */
    inputSchemaFor?(env: { vramTotal?: number; optionalNodes: string[] }): Record<string, unknown>;
}

/** The model's inputSchema for this machine's GPU / node set. */
export function localInputSchema(m: LocalModelDefinition<unknown>, status: Pick<LocalBackendStatus, 'gpu' | 'models'>): Record<string, unknown> {
    if (!m.inputSchemaFor) return m.inputSchema;
    const optionalNodes = status.models.find(x => x.modelId === m.modelId)?.optionalNodes ?? [];
    return m.inputSchemaFor({ vramTotal: status.gpu?.vramTotal, optionalNodes });
}

function aspectLabel(width: number, height: number): string {
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const g = gcd(width, height);
    const exact = `${width / g}:${height / g}`;
    const known = MINIMAX_H3_ASPECTS.find((a) => {
        const [w, h] = a.split(':').map(Number);
        return Math.abs(w / h - width / height) < 0.03;
    });
    return known ?? exact;
}

const minimaxH3: LocalModelDefinition<MiniMaxH3Request> = {
    modelId: MINIMAX_H3_MODEL_ID,
    name: 'MiniMax H3 (Local)',
    description: 'Joint video + audio on your GPU via ComfyUI — text, image, first/last frame, references, lip-sync and camera motion.',
    type: 'video',
    family: 'minimax-h3',
    requiredNodes: MINIMAX_H3_REQUIRED_NODES,
    requiredFiles: [
        { node: 'UNETLoader', input: 'unet_name', file: MINIMAX_H3_MODEL_FILES.unet },
        { node: 'LoraLoaderModelOnly', input: 'lora_name', file: MINIMAX_H3_MODEL_FILES.lora },
        { node: 'CLIPLoader', input: 'clip_name', file: MINIMAX_H3_MODEL_FILES.clip },
        { node: 'VAELoader', input: 'vae_name', file: MINIMAX_H3_MODEL_FILES.videoVae },
        { node: 'VAELoader', input: 'vae_name', file: MINIMAX_H3_MODEL_FILES.audioVae },
    ],
    normalize: normalizeMiniMaxH3Request,
    validate: validateMiniMaxH3Request,
    build: buildMiniMaxH3Graph,
    summarize: (req) => ({
        prompt: req.prompt,
        mode: req.mode,
        width: req.width,
        height: req.height,
        frames: alignFrameCount(req.length),
        aspectRatio: aspectLabel(req.width, req.height),
        ...(req.upscale ? {
            upscale: (() => {
                const size = upscaleTargetSize(req.width, req.height, req.upscale!.target, 'video');
                return { width: size.width, height: size.height, method: req.upscale!.method };
            })(),
        } : {}),
    }),
    describeNode,
    inputSchema: {
        local: true,
        family: 'minimax-h3',
        modes: MINIMAX_H3_MODES.map(m => m.id),
        duration: { type: 'enum', values: MINIMAX_H3_DURATIONS.map(d => parseInt(d.label, 10)), default: 5 },
        aspect_ratio: { type: 'enum', values: MINIMAX_H3_ASPECTS, default: '16:9' },
        audio: { type: 'boolean', default: true },
        supports: { startFrame: true, endFrame: true, referenceImages: 9, referenceVideos: 3, referenceAudios: 3 },
    },
};

const LOCAL_MODELS: LocalModelDefinition<unknown>[] = [
    minimaxH3 as LocalModelDefinition<unknown>,
    // Motion Swap (MiniMax H3 character replacement) — see motion-swap/.
    motionSwap as LocalModelDefinition<unknown>,
    // Local image models (Krea 2 Turbo, FLUX.2 Klein 9B, SDXL) — see image/definitions.ts.
    ...(LOCAL_IMAGE_MODEL_DEFINITIONS as LocalModelDefinition<unknown>[]),
    // Upscale-only jobs ("Upscale to 4K" on a finished result) — hidden from the picker.
    ...UPSCALE_ONLY_DEFINITIONS,
];

export function getLocalModel(modelId: string | null | undefined): LocalModelDefinition<unknown> | undefined {
    return LOCAL_MODELS.find(m => m.modelId === modelId);
}

/** Every model a user can pick (upscale-only jobs excluded). */
export function listLocalModels(): LocalModelDefinition<unknown>[] {
    return LOCAL_MODELS.filter(m => !m.hidden);
}

export function isLocalModelId(modelId: string | null | undefined): boolean {
    return !!getLocalModel(modelId);
}

export interface LocalModelStatus {
    modelId: string;
    name: string;
    available: boolean;
    missing: string[];
    /** Which of the model's optionalNodes this ComfyUI has. */
    optionalNodes?: string[];
}

export interface LocalBackendStatus {
    enabled: boolean;
    reachable: boolean;
    error?: string;
    gpu?: { name: string; vramTotal: number; vramFree: number };
    queue?: { running: number; pending: number };
    models: LocalModelStatus[];
    /** Which upscalers this ComfyUI can run (nodes present + allowlisted weights on disk). */
    upscale?: { image: boolean; seedvr2: boolean; rtx: boolean; imageModels: string[] };
}

let cache: { at: number; status: LocalBackendStatus } | null = null;
const CACHE_MS = 20_000;

function comboValues(info: ObjectInfo, node: string, input: string): string[] {
    const spec = info[node]?.input?.required?.[input] ?? info[node]?.input?.optional?.[input];
    if (!Array.isArray(spec)) return [];
    const first = spec[0];
    if (Array.isArray(first)) return first.map(String);
    // V3 schema combos: ["COMBO", { options: [...] }]
    const opts = (spec[1] as { options?: unknown[] } | undefined)?.options;
    return Array.isArray(opts) ? opts.map(String) : [];
}

export async function getLocalBackendStatus(opts: { fresh?: boolean; timeoutMs?: number } = {}): Promise<LocalBackendStatus> {
    if (!localModelsEnabled()) return { enabled: false, reachable: false, models: [] };
    if (!opts.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.status;

    const timeoutMs = opts.timeoutMs ?? 2_500;
    let status: LocalBackendStatus;
    try {
        const stats = await comfy.systemStats(timeoutMs);
        const nodeNames = [...new Set([
            ...LOCAL_MODELS.flatMap(m => [...m.requiredNodes, ...(m.optionalNodes ?? [])]),
            ...IMAGE_UPSCALE_NODES, ...SEEDVR2_NODES, RTX_VSR_NODE,
        ])];
        const infos = await Promise.all(nodeNames.map(n => comfy.objectInfo(n, timeoutMs * 2).catch(() => ({} as ObjectInfo))));
        const info: ObjectInfo = Object.assign({}, ...infos);
        const models = LOCAL_MODELS.map((m) => {
            const missing = [
                ...m.requiredNodes.filter(n => !info[n]).map(n => `node ${n}`),
                ...m.requiredFiles.filter(f => !comboValues(info, f.node, f.input).includes(f.file)).map(f => f.file),
            ];
            const optionalNodes = (m.optionalNodes ?? []).filter(n => !!info[n]);
            return { modelId: m.modelId, name: m.name, available: missing.length === 0, missing, ...(m.optionalNodes ? { optionalNodes } : {}) };
        });
        const device = stats.devices?.[0];
        const queue = await comfy.queue().catch(() => null);
        const upscalers = comboValues(info, 'UpscaleModelLoader', 'model_name');
        const imageModels = UPSCALE_MODELS.filter(m => upscalers.includes(m.file)).map(m => m.id);
        const upscale = {
            image: IMAGE_UPSCALE_NODES.every(n => info[n]) && imageModels.length > 0,
            seedvr2: SEEDVR2_NODES.every(n => info[n])
                && comboValues(info, 'UNETLoader', 'unet_name').includes(SEEDVR2_FILES.unet.file)
                && comboValues(info, 'VAELoader', 'vae_name').includes(SEEDVR2_FILES.vae.file),
            rtx: !!info[RTX_VSR_NODE],
            imageModels,
        };
        status = {
            enabled: true,
            reachable: true,
            gpu: device ? { name: device.name, vramTotal: device.vram_total, vramFree: device.vram_free } : undefined,
            queue: queue ? { running: queue.queue_running.length, pending: queue.queue_pending.length } : undefined,
            models,
            upscale,
        };
    } catch (err) {
        status = {
            enabled: true,
            reachable: false,
            error: err instanceof Error ? err.message : String(err),
            models: LOCAL_MODELS.map(m => ({ modelId: m.modelId, name: m.name, available: false, missing: [] })),
        };
    }
    cache = { at: Date.now(), status };
    return status;
}

/** Rows shaped like /api/models entries, for models this machine can run right now. */
export async function listAvailableLocalModels(type: string | null): Promise<Record<string, unknown>[]> {
    if (!localModelsEnabled()) return [];
    const wanted = LOCAL_MODELS.filter(m => !m.hidden && (!type || m.type === type));
    if (!wanted.length) return [];
    const status = await getLocalBackendStatus({ timeoutMs: 1_500 });
    if (!status.reachable) return [];
    return wanted
        .filter(m => status.models.find(s => s.modelId === m.modelId)?.available)
        .map(m => ({
            id: m.modelId,
            modelId: m.modelId,
            name: m.name,
            description: m.description,
            type: m.type,
            provider: LOCAL_PROVIDER,
            isDefault: false,
            creditCost: 0,
            inputSchema: localInputSchema(m, status),
        }));
}
