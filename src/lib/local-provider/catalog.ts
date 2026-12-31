/**
 * The `local` provider: models that run on the user's OWN machine through
 * FlyPic Desktop (local ComfyUI). Client-safe — no server-only imports.
 *
 * A local model is ready only while the user has an online FlyPic Desktop
 * worker advertising it. It costs nothing (their GPU) and needs no provider
 * key, so it never shows the BYOK "add a key" prompt — it shows
 * "open FlyPic Desktop" instead. Protocol: docs/LOCAL_PROVIDER.md.
 */

export const LOCAL_PROVIDER = 'local' as const;

/** Error code a generation route returns when no desktop worker can run the model. */
export const LOCAL_WORKER_REQUIRED_CODE = 'local_worker_required';

export const LOCAL_BADGE = 'Runs on your machine (FlyPic Desktop)';

/** A worker that hasn't been heard from in this long is offline (3 missed 15s heartbeats). */
export const WORKER_ONLINE_WINDOW_MS = 45_000;
/** Advertised heartbeat cadence the desktop app should use. */
export const HEARTBEAT_INTERVAL_MS = 15_000;

export type LocalModelType = 'image' | 'video';

export interface LocalModelDef {
    modelId: string;
    name: string;
    description: string;
    type: LocalModelType;
    /** Input fields the desktop worker needs (cloud-side validation before queueing). */
    requiredInputs?: readonly string[];
    inputSchema?: Record<string, unknown>;
}

/**
 * Local models the cloud knows about even when no desktop is connected, so
 * they can be listed with an "open FlyPic Desktop" hint. A connected worker
 * may advertise more (they are listed while it is online).
 */
export const LOCAL_MODEL_CATALOG: readonly LocalModelDef[] = [
    {
        // MiniMax H3 Character Replacement (SAM3-masked Ref2VA). The schema mirrors
        // what the desktop worker advertises (flypic-motion-swap-h3
        // src/lib/local-models/motion-swap/definition.ts); a connected worker's own
        // advertised schema wins over this copy (see localModelsForUser).
        modelId: 'motion-swap',
        name: 'Motion Swap',
        description:
            'Replace the person in a video with your own character — same motion, camera and scene. MiniMax H3 character replacement, free on your own GPU through FlyPic Desktop.',
        type: 'video',
        requiredInputs: ['video', 'referenceImages'],
        inputSchema: {
            local: true,
            key: 'motion-swap',
            family: 'minimax-h3-character-replacement',
            modes: ['replace'],
            inputs: {
                video: { type: 'video', required: true, description: 'Driving video — its motion, camera and scene are kept' },
                referenceImages: {
                    type: 'image[]', required: true, min: 1, max: 3,
                    description: '1–3 sharp, well-lit images of the character to swap in (face + outfit)',
                },
                prompt: { type: 'string', required: false },
            },
            subject: { type: 'string', default: 'person', description: 'What to replace in the clip (SAM3 text prompt)' },
            resolution: { type: 'enum', values: ['480p', '576p', '720p'], default: '720p' },
            aspect_ratio: { type: 'enum', values: ['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'], default: 'auto' },
            durationSeconds: { type: 'number', min: 2, max: 15, default: 5 },
            steps: { type: 'integer', min: 1, max: 50, default: 20 },
            sampler: { type: 'enum', values: ['res_multistep', 'euler', 'euler_ancestral', 'dpmpp_2m', 'uni_pc'], default: 'res_multistep' },
            scheduler: { type: 'enum', values: ['simple', 'normal', 'beta', 'sgm_uniform', 'karras'], default: 'simple' },
            seed: { type: 'integer', default: -1 },
            keepAudio: { type: 'boolean', default: true },
        },
    },
];

export function isLocalProvider(provider: string | null | undefined): boolean {
    const p = (provider || '').toLowerCase();
    return p === LOCAL_PROVIDER || p === 'comfyui';
}

export function catalogLocalModel(modelId: string | null | undefined): LocalModelDef | null {
    if (!modelId) return null;
    return LOCAL_MODEL_CATALOG.find((m) => m.modelId === modelId) ?? null;
}

/** Model ids a worker may advertise: short, URL/JSON safe. */
export const LOCAL_MODEL_ID_RE = /^[a-z0-9][a-z0-9._/-]{0,79}$/i;

export function localHint(modelName: string | null | undefined, ready: boolean): string {
    const what = modelName || 'this model';
    return ready
        ? `${what} runs on your machine through FlyPic Desktop — free, no provider key needed.`
        : `Open FlyPic Desktop on your computer (signed in to this account, with ComfyUI running) to enable ${what}. It runs on your own GPU — no credits or provider key needed.`;
}

/** Fields every local model carries in /api/models and MCP list_models. */
export interface LocalModelFields {
    provider: typeof LOCAL_PROVIDER;
    ready: boolean;
    readyReason: 'worker_online' | 'no_worker_online';
    runsOn: 'desktop';
    badge: string;
    hint: string;
    keyRequired: false;
    creditCost: 0;
    local: { workersOnline: number };
}

export function localModelFields(name: string | null | undefined, workersOnline: number): LocalModelFields {
    const ready = workersOnline > 0;
    return {
        provider: LOCAL_PROVIDER,
        ready,
        readyReason: ready ? 'worker_online' : 'no_worker_online',
        runsOn: 'desktop',
        badge: LOCAL_BADGE,
        hint: localHint(name, ready),
        keyRequired: false,
        creditCost: 0,
        local: { workersOnline },
    };
}
