'use client';

/**
 * State for the MiniMax H3 (Local) controls: mode, quality preset + the full
 * quality settings it fills in, seed, and every input slot. Files upload to the
 * local ComfyUI as soon as they're picked, so Generate only has to send small JSON.
 *
 * Quality model: picking Draft / Balanced / Full copies that preset into
 * `settings`; editing any field makes the settings "Custom" (they no longer
 * match `basePreset`) until `resetToPreset()`. Seed, soundtrack and an exact
 * length are the creator's content choices, so presets never touch them.
 */

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { LocalGenerationError, uploadLocalFile, uploadLocalUrl } from '@/lib/local-models/client-runner';
import {
    alignFrameCount,
    MINIMAX_H3_ASPECTS,
    MINIMAX_H3_DEFAULTS,
    MINIMAX_H3_DURATIONS,
    MINIMAX_H3_LIMITS,
    MINIMAX_H3_MODES,
    MINIMAX_H3_PRESETS,
    MINIMAX_H3_QUALITIES,
    qualitySettingsEqual,
    resolveDimensions,
    sanitizeQualitySettings,
    validateMiniMaxH3Request,
    type LocalAssetRef,
    type MiniMaxH3Aspect,
    type MiniMaxH3Mode,
    type MiniMaxH3Quality,
    type MiniMaxH3QualitySettings,
    type MiniMaxH3Request,
} from '@/lib/local-models/minimax-h3/spec';
import {
    sanitizeVideoUpscaleSettings,
    videoUpscaleRequest,
    type VideoUpscaleSettings,
} from '@/lib/local-models/upscale/spec';

export interface AssetSlot {
    id: string;
    kind: LocalAssetRef['kind'];
    status: 'uploading' | 'ready' | 'error';
    name: string;
    previewUrl?: string;
    asset?: LocalAssetRef;
    error?: string;
}

export interface RefVideoSlot extends AssetSlot {
    useSoundtrack: boolean;
}

export interface KeyframeSlot {
    id: string;
    seconds: number;
    image: AssetSlot | null;
}

export type SlotGroup = 'refImages' | 'refVideos' | 'refAudios' | 'lipsyncAudio' | 'cameraVideo';

const SETTINGS_KEY = 'flypic_minimax_h3_settings';

let slotSeq = 0;
const newId = () => `slot_${Date.now().toString(36)}_${(slotSeq++).toString(36)}`;

export function durationToFrames(durationSec: string | number): number {
    const sec = typeof durationSec === 'number' ? durationSec : parseFloat(durationSec);
    const preset = MINIMAX_H3_DURATIONS.find(d => parseInt(d.label, 10) === Math.round(sec));
    if (preset) return preset.frames;
    return alignFrameCount(Math.min(MINIMAX_H3_LIMITS.maxLength, Math.max(MINIMAX_H3_LIMITS.minLength, (sec || 5) * 24)));
}

export function toH3Aspect(aspect: string): MiniMaxH3Aspect {
    return (MINIMAX_H3_ASPECTS as string[]).includes(aspect) ? (aspect as MiniMaxH3Aspect) : MINIMAX_H3_DEFAULTS.aspect;
}

/** Render size: exact width/height in Custom size, else the aspect scaled to the size tier's pixel budget. */
export function effectiveDimensions(settings: MiniMaxH3QualitySettings, aspectRatio: string): { width: number; height: number } {
    if (settings.size === 'custom') return { width: settings.width, height: settings.height };
    return resolveDimensions(toH3Aspect(aspectRatio), settings.size);
}

interface SavedH3Settings {
    mode?: MiniMaxH3Mode;
    /** The preset last picked (what "Reset to preset" goes back to). */
    quality?: MiniMaxH3Quality;
    settings?: MiniMaxH3QualitySettings;
    generateAudio?: boolean;
    lipsyncAudioMode?: 'anchor' | 'reference';
    seedLocked?: boolean;
    seed?: number;
    lastSeed?: number;
    /** Exact frame count overriding the quick-bar duration; null = follow it. */
    customLength?: number | null;
    /** Upscale the finished video (off by default). */
    upscale?: VideoUpscaleSettings;
}

const validSeed = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

function loadSavedSettings(): SavedH3Settings {
    if (typeof window === 'undefined') return {};
    try {
        const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') as Record<string, unknown>;
        const quality = MINIMAX_H3_QUALITIES.some(q => q.id === raw.quality) ? (raw.quality as MiniMaxH3Quality) : undefined;
        const base = MINIMAX_H3_PRESETS[quality ?? MINIMAX_H3_DEFAULTS.quality];
        return {
            mode: MINIMAX_H3_MODES.some(m => m.id === raw.mode) ? (raw.mode as MiniMaxH3Mode) : undefined,
            quality,
            // Older saves (preset + steps only) start from their preset.
            settings: sanitizeQualitySettings(raw.settings, base),
            generateAudio: typeof raw.generateAudio === 'boolean' ? raw.generateAudio : undefined,
            lipsyncAudioMode: raw.lipsyncAudioMode === 'reference' || raw.lipsyncAudioMode === 'anchor' ? raw.lipsyncAudioMode : undefined,
            seedLocked: raw.seedLocked === true,
            seed: validSeed(raw.seed) ? raw.seed : undefined,
            lastSeed: validSeed(raw.lastSeed) ? raw.lastSeed : undefined,
            upscale: sanitizeVideoUpscaleSettings(raw.upscale),
            customLength: typeof raw.customLength === 'number' && Number.isFinite(raw.customLength)
                ? alignFrameCount(Math.min(MINIMAX_H3_LIMITS.maxLength, raw.customLength))
                : null,
        };
    } catch {
        return {};
    }
}

export function randomUiSeed(): number {
    return Math.floor(Math.random() * 2 ** 32);
}

export function useMiniMaxH3() {
    // Saved settings seed the initial state; the panel only renders client-side
    // (after /api/models resolves), so there is no SSR markup to mismatch.
    const [saved] = useState(loadSavedSettings);
    const [mode, setMode] = useState<MiniMaxH3Mode>(saved.mode ?? MINIMAX_H3_DEFAULTS.mode);
    const [basePreset, setBasePreset] = useState<MiniMaxH3Quality>(saved.quality ?? MINIMAX_H3_DEFAULTS.quality);
    const [settings, setSettings] = useState<MiniMaxH3QualitySettings>(
        () => saved.settings ?? { ...MINIMAX_H3_PRESETS[saved.quality ?? MINIMAX_H3_DEFAULTS.quality] },
    );
    const [seedLocked, setSeedLocked] = useState(saved.seedLocked ?? false);
    const [seed, setSeedValue] = useState<number>(saved.seed ?? saved.lastSeed ?? randomUiSeed);
    const [lastSeed, setLastSeed] = useState<number | null>(saved.lastSeed ?? null);
    const [customLength, setCustomLength] = useState<number | null>(saved.customLength ?? null);
    const [videoUpscale, setVideoUpscale] = useState<VideoUpscaleSettings>(() => sanitizeVideoUpscaleSettings(saved.upscale));
    const updateVideoUpscale = useCallback((next: Partial<VideoUpscaleSettings>) => {
        setVideoUpscale(prev => sanitizeVideoUpscaleSettings({ ...prev, ...next }));
    }, []);
    const [generateAudio, setGenerateAudio] = useState(saved.generateAudio ?? MINIMAX_H3_DEFAULTS.generateAudio);
    const [lipsyncAudioMode, setLipsyncAudioMode] = useState<'anchor' | 'reference'>(saved.lipsyncAudioMode ?? MINIMAX_H3_DEFAULTS.lipsyncAudioMode);

    const isCustom = !qualitySettingsEqual(settings, MINIMAX_H3_PRESETS[basePreset]);

    /** Pick a preset: it fills in every quality setting. */
    const applyPreset = useCallback((q: MiniMaxH3Quality) => {
        setBasePreset(q);
        setSettings({ ...MINIMAX_H3_PRESETS[q] });
    }, []);
    const resetToPreset = useCallback(() => setSettings({ ...MINIMAX_H3_PRESETS[basePreset] }), [basePreset]);
    /** Edit one quality setting (values are clamped/validated by the spec). */
    const updateSetting = useCallback(<K extends keyof MiniMaxH3QualitySettings>(key: K, value: MiniMaxH3QualitySettings[K]) => {
        setSettings(prev => sanitizeQualitySettings({ ...prev, [key]: value }, prev));
    }, []);

    const setSeed = useCallback((v: number) => {
        if (Number.isSafeInteger(v) && v >= 0) setSeedValue(v);
    }, []);
    /** Called with each job's seed, so "Reuse last" can bring a result back. */
    const rememberSeed = useCallback((v: number) => {
        if (Number.isSafeInteger(v) && v >= 0) setLastSeed(v);
    }, []);
    const reuseLastSeed = useCallback(() => {
        if (lastSeed === null) return;
        setSeedValue(lastSeed);
        setSeedLocked(true);
    }, [lastSeed]);

    const [refImages, setRefImages] = useState<AssetSlot[]>([]);
    const [refVideos, setRefVideos] = useState<RefVideoSlot[]>([]);
    const [refAudios, setRefAudios] = useState<AssetSlot[]>([]);
    const [lipsyncAudio, setLipsyncAudio] = useState<AssetSlot | null>(null);
    const [cameraVideo, setCameraVideo] = useState<AssetSlot | null>(null);
    const [keyframes, setKeyframes] = useState<KeyframeSlot[]>([]);

    // Start/end frames come from the shared studio slots as URLs; remember their uploads.
    const urlUploads = useRef(new Map<string, Promise<LocalAssetRef>>());
    const objectUrls = useRef<string[]>([]);

    // Persist the non-file settings across sessions (same pattern as the studio's own settings).
    useEffect(() => {
        try {
            const data: SavedH3Settings = {
                mode, quality: basePreset, settings, generateAudio, lipsyncAudioMode,
                seedLocked, seed, lastSeed: lastSeed ?? undefined, customLength, upscale: videoUpscale,
            };
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(data));
        } catch { /* ignore */ }
    }, [mode, basePreset, settings, generateAudio, lipsyncAudioMode, seedLocked, seed, lastSeed, customLength, videoUpscale]);

    useEffect(() => () => objectUrls.current.forEach(u => URL.revokeObjectURL(u)), []);

    const makeSlot = (file: File, kind: LocalAssetRef['kind']): AssetSlot => {
        const previewUrl = kind === 'audio' ? undefined : URL.createObjectURL(file);
        if (previewUrl) objectUrls.current.push(previewUrl);
        return { id: newId(), kind, status: 'uploading', name: file.name, previewUrl };
    };

    /** Upload a file into a slot, then patch the slot wherever it lives. */
    const runUpload = useCallback((slot: AssetSlot, source: File | string, patch: (id: string, next: Partial<AssetSlot>) => void) => {
        const p = typeof source === 'string' ? uploadLocalUrl(source) : uploadLocalFile(source);
        p.then((asset) => {
            if (asset.kind !== slot.kind) {
                patch(slot.id, { status: 'error', error: `Expected ${slot.kind === 'image' ? 'an' : 'a'} ${slot.kind}` });
            } else {
                patch(slot.id, { status: 'ready', asset });
            }
        }).catch((err: unknown) => {
            patch(slot.id, { status: 'error', error: err instanceof Error ? err.message : 'Upload failed' });
        });
    }, []);

    const patchIn = <T extends AssetSlot>(set: Dispatch<SetStateAction<T[]>>) =>
        (id: string, next: Partial<AssetSlot>) => set(prev => prev.map(s => (s.id === id ? { ...s, ...next } : s)));
    const patchSingle = (set: Dispatch<SetStateAction<AssetSlot | null>>) =>
        (id: string, next: Partial<AssetSlot>) => set(prev => (prev && prev.id === id ? { ...prev, ...next } : prev));

    const addFiles = useCallback((group: SlotGroup, files: File[] | FileList) => {
        const list = Array.from(files);
        const L = MINIMAX_H3_LIMITS;
        switch (group) {
            case 'refImages': {
                const room = L.maxRefImages - refImages.length;
                const slots = list.filter(f => f.type.startsWith('image/')).slice(0, Math.max(0, room)).map(f => [makeSlot(f, 'image'), f] as const);
                setRefImages(prev => [...prev, ...slots.map(([s]) => s)]);
                slots.forEach(([s, f]) => runUpload(s, f, patchIn(setRefImages)));
                break;
            }
            case 'refVideos': {
                const room = L.maxRefVideos - refVideos.length;
                const slots = list.filter(f => f.type.startsWith('video/')).slice(0, Math.max(0, room))
                    .map(f => [{ ...makeSlot(f, 'video'), useSoundtrack: true } as RefVideoSlot, f] as const);
                setRefVideos(prev => [...prev, ...slots.map(([s]) => s)]);
                slots.forEach(([s, f]) => runUpload(s, f, (id, next) => setRefVideos(prev => prev.map(v => {
                    if (v.id !== id) return v;
                    const merged = { ...v, ...next };
                    // Silent clips can't feed a soundtrack reference.
                    if (merged.asset?.hasAudio === false) merged.useSoundtrack = false;
                    return merged;
                }))));
                break;
            }
            case 'refAudios': {
                const room = L.maxRefAudios - refAudios.length;
                const slots = list.filter(f => f.type.startsWith('audio/')).slice(0, Math.max(0, room)).map(f => [makeSlot(f, 'audio'), f] as const);
                setRefAudios(prev => [...prev, ...slots.map(([s]) => s)]);
                slots.forEach(([s, f]) => runUpload(s, f, patchIn(setRefAudios)));
                break;
            }
            case 'lipsyncAudio': {
                const f = list.find(x => x.type.startsWith('audio/'));
                if (!f) break;
                const slot = makeSlot(f, 'audio');
                setLipsyncAudio(slot);
                runUpload(slot, f, patchSingle(setLipsyncAudio));
                break;
            }
            case 'cameraVideo': {
                const f = list.find(x => x.type.startsWith('video/'));
                if (!f) break;
                const slot = makeSlot(f, 'video');
                setCameraVideo(slot);
                runUpload(slot, f, patchSingle(setCameraVideo));
                break;
            }
        }
    }, [refImages.length, refVideos.length, refAudios.length, runUpload]);

    /** Library picks (Flypic generations) as reference images. */
    const addRefImageUrls = useCallback((urls: string[]) => {
        const room = MINIMAX_H3_LIMITS.maxRefImages - refImages.length;
        const slots = urls.slice(0, Math.max(0, room)).map(url => [{
            id: newId(), kind: 'image' as const, status: 'uploading' as const, name: 'Library image', previewUrl: url,
        }, url] as const);
        setRefImages(prev => [...prev, ...slots.map(([s]) => s)]);
        slots.forEach(([s, url]) => runUpload(s, url, patchIn(setRefImages)));
    }, [refImages.length, runUpload]);

    const removeSlot = useCallback((group: SlotGroup, id: string) => {
        if (group === 'refImages') setRefImages(prev => prev.filter(s => s.id !== id));
        if (group === 'refVideos') setRefVideos(prev => prev.filter(s => s.id !== id));
        if (group === 'refAudios') setRefAudios(prev => prev.filter(s => s.id !== id));
        if (group === 'lipsyncAudio') setLipsyncAudio(null);
        if (group === 'cameraVideo') setCameraVideo(null);
    }, []);

    const toggleSoundtrack = useCallback((id: string) => {
        setRefVideos(prev => prev.map(v => (v.id === id && v.asset?.hasAudio !== false ? { ...v, useSoundtrack: !v.useSoundtrack } : v)));
    }, []);

    const addKeyframe = useCallback((seconds: number) => {
        setKeyframes(prev => (prev.length >= MINIMAX_H3_LIMITS.maxKeyframes ? prev : [...prev, { id: newId(), seconds, image: null }]));
    }, []);
    const removeKeyframe = useCallback((id: string) => setKeyframes(prev => prev.filter(k => k.id !== id)), []);
    const setKeyframeTime = useCallback((id: string, seconds: number) => {
        setKeyframes(prev => prev.map(k => (k.id === id ? { ...k, seconds } : k)));
    }, []);
    const setKeyframeImage = useCallback((id: string, file: File) => {
        const slot = makeSlot(file, 'image');
        setKeyframes(prev => prev.map(k => (k.id === id ? { ...k, image: slot } : k)));
        runUpload(slot, file, (slotId, next) => setKeyframes(prev => prev.map(k => (
            k.image?.id === slotId ? { ...k, image: { ...k.image, ...next } } : k
        ))));
    }, [runUpload]);

    const allSlots: AssetSlot[] = [
        ...refImages, ...refVideos, ...refAudios,
        ...(lipsyncAudio ? [lipsyncAudio] : []), ...(cameraVideo ? [cameraVideo] : []),
        ...keyframes.flatMap(k => (k.image ? [k.image] : [])),
    ];
    const uploading = allSlots.some(s => s.status === 'uploading');

    const uploadFrameUrl = useCallback((url: string) => {
        let p = urlUploads.current.get(url);
        if (!p) {
            p = uploadLocalUrl(url);
            urlUploads.current.set(url, p);
            p.catch(() => urlUploads.current.delete(url));
        }
        return p;
    }, []);

    const readyAsset = (slot: AssetSlot | null | undefined, label: string): LocalAssetRef | undefined => {
        if (!slot) return undefined;
        if (slot.status === 'uploading') throw new LocalGenerationError(`${label} is still uploading`);
        if (slot.status === 'error' || !slot.asset) throw new LocalGenerationError(`${label}: ${slot.error || 'upload failed'} — remove it and try again`);
        return slot.asset;
    };

    /** Assemble + validate the request from the panel state and the shared studio controls. */
    const buildRequest = useCallback(async (shared: {
        prompt: string;
        aspectRatio: string;
        durationSec: string;
        startFrame: string | null;
        endFrame: string | null;
    }): Promise<MiniMaxH3Request> => {
        const { width, height } = effectiveDimensions(settings, shared.aspectRatio);
        const length = customLength ?? durationToFrames(shared.durationSec);
        const usesStart = mode === 'i2v' || mode === 'fl2v' || mode === 'lipsync';
        const usesEnd = mode === 'fl2v';
        const [firstFrame, lastFrame] = await Promise.all([
            usesStart && shared.startFrame ? uploadFrameUrl(shared.startFrame) : Promise.resolve(undefined),
            usesEnd && shared.endFrame ? uploadFrameUrl(shared.endFrame) : Promise.resolve(undefined),
        ]);

        const req: MiniMaxH3Request = {
            mode,
            prompt: shared.prompt,
            width,
            height,
            length,
            steps: settings.steps,
            seed: seedLocked ? seed : -1,
            generateAudio,
            refImageSize: settings.refImageSize,
            loraStrength: settings.loraStrength,
            shiftVideo: settings.shiftVideo,
            shiftAudio: settings.shiftAudio,
            sampler: settings.sampler,
            scheduler: settings.scheduler,
            tiledDecode: settings.tiledDecode,
            videoCrf: settings.videoCrf,
        };
        const up = videoUpscaleRequest(videoUpscale);
        if (up) req.upscale = up;
        if (mode === 'i2v' || mode === 'fl2v') req.firstFrame = firstFrame;
        if (mode === 'fl2v') {
            req.lastFrame = lastFrame;
            req.keyframes = keyframes
                .filter(k => k.image)
                .map((k, i) => ({
                    image: readyAsset(k.image, `Keyframe ${i + 1}`),
                    frameIdx: Math.min(length - 1, Math.max(0, Math.round(k.seconds * MINIMAX_H3_LIMITS.fps))),
                }));
        }
        if (mode === 'ref2v' || mode === 'lipsync' || mode === 'camera') {
            req.refImages = refImages.map((s, i) => readyAsset(s, `Reference image ${i + 1}`)!);
        }
        if (mode === 'ref2v') {
            req.refVideos = refVideos.map((s, i) => ({ video: readyAsset(s, `Reference video ${i + 1}`)!, useSoundtrack: s.useSoundtrack }));
            req.refAudios = refAudios.map((s, i) => readyAsset(s, `Reference audio ${i + 1}`)!);
        }
        if (mode === 'lipsync') {
            req.lipsyncAudio = readyAsset(lipsyncAudio, 'Lip-sync audio');
            req.lipsyncAudioMode = lipsyncAudioMode;
            req.portrait = firstFrame;
        }
        if (mode === 'camera') req.cameraVideo = readyAsset(cameraVideo, 'Camera video');

        const problems = validateMiniMaxH3Request(req);
        if (problems.length) throw new LocalGenerationError(problems[0]);
        return req;
    }, [mode, settings, seed, seedLocked, customLength, generateAudio, videoUpscale,
        keyframes, refImages, refVideos, refAudios, lipsyncAudio, lipsyncAudioMode, cameraVideo, uploadFrameUrl]);

    return {
        mode, setMode,
        /** Last-picked preset; `isCustom` says whether the settings still match it. */
        quality: basePreset, applyPreset, resetToPreset, isCustom,
        settings, updateSetting,
        seed, setSeed, seedLocked, setSeedLocked, lastSeed, rememberSeed, reuseLastSeed,
        customLength, setCustomLength,
        videoUpscale, updateVideoUpscale,
        generateAudio, setGenerateAudio,
        lipsyncAudioMode, setLipsyncAudioMode,
        refImages, refVideos, refAudios, lipsyncAudio, cameraVideo, keyframes,
        addFiles, addRefImageUrls, removeSlot, toggleSoundtrack,
        addKeyframe, removeKeyframe, setKeyframeTime, setKeyframeImage,
        uploading,
        buildRequest,
    };
}

export type MiniMaxH3Controls = ReturnType<typeof useMiniMaxH3>;
