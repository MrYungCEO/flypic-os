'use client';

/**
 * Motion Transfer page — swap a character (reference images) into the motion
 * of a driving video. One model list for every motion surface
 * (motionPickerGroups / resolveMotionSelection in
 * src/lib/local-provider/motion-selection.ts): cloud MOTION_MODELS plus the
 * user's FlyPic Desktop (`local`) models, which are selectable only while a
 * desktop worker is online and run as a local 'motion-transfer' job.
 *
 * Layout: model header → (H3 settings | model details) → inputs (references,
 * driving video) → direction + Generate; preview stage on the right on
 * desktop (sticky), below the inputs on phones with a sticky Generate bar.
 */

import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { upload } from '@/lib/storage-client';
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';
import {
    Loader2,
    Download,
    X,
    ImageIcon,
    Film,
    Wand2,
    Monitor,
    History as HistoryIcon,
    CheckCircle2,
    AlertCircle,
    Upload,
    Plus,
    ArrowRight,
    Circle,
    RotateCcw,
    Clock,
    Scissors,
} from 'lucide-react';
import { ProviderJobCards, trackProviderJob } from '@/components/provider-jobs/ProviderJobCards';
import { motion, AnimatePresence } from 'framer-motion';
import { ImageHistorySelector } from '@/components/ImageHistorySelector';
import { VideoFeedPicker } from '@/components/video-input/VideoFeedPicker';
import { readVideoDuration } from '@/components/video-input/VideoInputButton';
import { validateVideoFile, describeVideoLimits, videoAcceptAttr } from '@/lib/video-input';
import { handleFeatureLocked } from '@/components/plans/featureUpgradeBus';
import { DEFAULT_MOTION_MODEL_KEY, getMotionModel, motionLength } from '@/lib/motion-models';
import { VideoLengthControl } from '@/components/video-length/VideoLengthControl';
import { MotionModelPicker, MotionModelInputs, LocalBadge } from '@/components/motion/MotionModelPicker';
import { LocalMotionControls } from '@/components/motion/LocalMotionControls';
import { VideoTrimmerModal, type TrimmedVideo } from '@/components/video-trim/VideoTrimmerModal';
import { useLocalMotionModels } from '@/hooks/useLocalMotionModels';
import { isLocalMotionKey, localParamDefaults, type LocalParamValues } from '@/lib/local-provider/motion-local';
import { localMotionForm, resolveMotionSelection } from '@/lib/local-provider/motion-selection';

interface CharacterImage {
    id: string;
    file?: File;
    /** Already-public URL (from the feed). */
    url?: string;
    preview: string;
}

interface SourceVideo {
    file?: File;
    url?: string;
    preview: string;
    name: string;
    mimeType: string | null;
    size: number | null;
    durationSec: number | null;
}

type Phase = 'idle' | 'uploading' | 'submitting';

let imageSeq = 0;
const newImageId = () => `img-${++imageSeq}`;

const card =
    'relative rounded-2xl border border-white/[0.07] bg-gradient-to-br from-white/[0.045] via-white/[0.02] to-white/[0.035] shadow-[0_12px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl';
const ghostBtn =
    'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-[12px] font-medium text-white/75 transition-all duration-200 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 disabled:opacity-50';

function StepHeader({ n, title, done, aside }: { n: number; title: string; done: boolean; aside?: React.ReactNode }) {
    return (
        <div className="mb-3 flex items-center gap-2">
            <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold transition-colors ${
                    done ? 'bg-emerald-400/90 text-black' : 'border border-white/15 bg-white/[0.04] text-white/60'
                }`}
            >
                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : n}
            </span>
            <h3 className="text-[13px] font-semibold tracking-tight text-white">{title}</h3>
            <span className="ml-auto">{aside}</span>
        </div>
    );
}

export default function MotionTransferPage() {
    const [modelKey, setModelKey] = useState<string>(DEFAULT_MOTION_MODEL_KEY);
    const localModels = useLocalMotionModels();
    // Local (FlyPic Desktop) model selected → its schema drives the controls and
    // the request goes to the user's desktop worker, not a cloud provider.
    const sel = resolveMotionSelection(modelKey, localModels);
    const local = sel.local;
    const model = sel.cloud;
    const maxImages = sel.images.max;
    const videoCap = sel.video;
    const modelLabel = sel.label;
    const [localParams, setLocalParams] = useState<LocalParamValues>({});
    const localFieldsSig = local ? `${local.key}|${local.fields.map((f) => `${f.key}:${f.default ?? ''}`).join(',')}` : '';
    useEffect(() => {
        // New local model or a changed (worker-advertised) schema → reset to its defaults.
        if (local) setLocalParams(localParamDefaults(local.fields));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [localFieldsSig]);

    // Inputs
    const [images, setImages] = useState<CharacterImage[]>([]);
    const [video, setVideo] = useState<SourceVideo | null>(null);

    // UI state
    const [resolution, setResolution] = useState(model.defaultResolution ?? '');
    // Output length for reference-guided models (null = match the source clip);
    // motion control follows the source and shows no editable length.
    const [outputSec, setOutputSec] = useState<number | null>(null);
    const [prompt, setPrompt] = useState('');
    const [phase, setPhase] = useState<Phase>('idle');
    const isGenerating = phase !== 'idle';
    const [queued, setQueued] = useState<string | null>(null);
    const [resultVideo, setResultVideo] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [generationTime, setGenerationTime] = useState<number | null>(null);
    const [dragOver, setDragOver] = useState<'image' | 'video' | null>(null);

    const [showImageHistorySelector, setShowImageHistorySelector] = useState(false);
    const [showVideoFeed, setShowVideoFeed] = useState(false);

    const imageInputRef = useRef<HTMLInputElement>(null);
    const videoInputRef = useRef<HTMLInputElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);

    const { requireReady } = useProviderReadiness();

    // Only the images this model takes (Kling uses the first one).
    const usedImages = images.slice(0, maxImages);
    const videoProblem = useMemo(() => {
        if (!video) return null;
        const fileError = validateVideoFile(videoCap, { type: video.mimeType, name: video.name, size: video.size, durationSec: video.durationSec });
        if (fileError || local) return fileError;
        // Reference + output budget (Wan 3.0): no output length fits → say so before upload.
        const length = motionLength(model, { sourceSec: video.durationSec, requestedSec: outputSec });
        return length.impossible ? length.message : null;
    }, [video, videoCap, local, model, outputSec]);

    // Trim: offered for any motion video, highlighted when it is too long for the model.
    const [trimOpen, setTrimOpen] = useState(false);
    const videoMax = videoCap.maxDurationSec ?? null;
    const videoTooLong = !!video && video.durationSec != null && videoMax != null && video.durationSec > videoMax + 0.05;
    const trimSource = useMemo(
        () => (video ? (video.file ? { file: video.file, label: video.name } : { url: video.url ?? video.preview, label: video.name }) : null),
        [video],
    );
    const handleTrimmed = useCallback((item: TrimmedVideo) => {
        setVideo({ url: item.url, preview: item.url, name: 'Trimmed clip.mp4', mimeType: 'video/mp4', size: null, durationSec: item.durationSec });
        setError(null);
    }, []);

    const selectModel = useCallback((key: string) => {
        if (isLocalMotionKey(key)) {
            setModelKey(key);
            setError(null);
            return;
        }
        const next = getMotionModel(key);
        if (!next) return;
        setModelKey(key);
        setResolution((r) => (next.resolutions.includes(r) ? r : next.defaultResolution ?? ''));
        setOutputSec(null);
        setError(null);
    }, []);

    const addImageFiles = useCallback((files: File[]) => {
        if (!files.length) return;
        const bad = files.find((f) => !f.type.startsWith('image/'));
        if (bad) {
            setError(`Invalid file type: ${bad.type || bad.name}. Please upload an image.`);
            return;
        }
        const capMb = sel.images.maxSizeMb;
        const tooBig = files.find((f) => f.size > capMb * 1024 * 1024);
        if (tooBig) {
            setError(`${local ? 'Reference' : 'Character'} images must be ${capMb} MB or smaller.`);
            return;
        }
        setImages((prev) => {
            const room = maxImages === 1 ? 1 : Math.max(0, maxImages - prev.length);
            const added = files.slice(0, room).map((file) => ({ id: newImageId(), file, preview: URL.createObjectURL(file) }));
            return maxImages === 1 ? added : [...prev, ...added];
        });
        setError(null);
    }, [maxImages, sel.images.maxSizeMb, local]);

    const handleImageUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        addImageFiles(files);
    }, [addImageFiles]);

    const addVideoFile = useCallback(async (file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith('video/')) {
            setError(`Invalid file type: ${file.type || file.name}. Please upload a video.`);
            return;
        }
        const preview = URL.createObjectURL(file);
        const durationSec = await readVideoDuration(preview);
        setVideo({ file, preview, name: file.name, mimeType: file.type || null, size: file.size, durationSec });
        setError(null);
    }, []);

    const handleVideoFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        void addVideoFile(file);
    }, [addVideoFile]);

    const handleFeedVideo = useCallback(async ({ url }: { url: string; label: string }) => {
        setShowVideoFeed(false);
        const durationSec = await readVideoDuration(url);
        setVideo({ url, preview: url, name: url, mimeType: null, size: null, durationSec });
        setError(null);
    }, []);

    const handleHistoryImageSelect = useCallback((imageUrls: string[]) => {
        if (imageUrls.length) {
            setImages((prev) => {
                const added = imageUrls.map((url) => ({ id: newImageId(), url, preview: url }));
                return maxImages === 1 ? added.slice(0, 1) : [...prev, ...added].slice(0, maxImages);
            });
            setError(null);
        }
        setShowImageHistorySelector(false);
    }, [maxImages]);

    const removeImage = useCallback((id: string) => setImages((prev) => prev.filter((i) => i.id !== id)), []);
    const clearVideo = useCallback(() => setVideo(null), []);

    const onDrop = (kind: 'image' | 'video') => (e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(null);
        const files = Array.from(e.dataTransfer.files || []);
        if (kind === 'image') addImageFiles(files);
        else void addVideoFile(files[0]);
    };
    const dragProps = (kind: 'image' | 'video') => ({
        onDragOver: (e: React.DragEvent) => { e.preventDefault(); setDragOver(kind); },
        onDragLeave: () => setDragOver(null),
        onDrop: onDrop(kind),
    });

    const handleGenerate = async () => {
        // Desktop offline → the "open FlyPic Desktop" panel first, never a key prompt.
        if (local && !local.ready) {
            requireReady(local.readiness);
            return;
        }
        if (!usedImages.length) {
            setError(maxImages > 1 ? 'Add at least one reference image' : 'Please add a character image');
            return;
        }
        if (!video) {
            setError('Please add a driving (motion) video');
            return;
        }
        if (videoProblem) {
            setError(videoProblem);
            return;
        }
        if (!local && !requireReady(model.readiness)) return;

        setPhase('uploading');
        setError(null);
        setResultVideo(null);
        setGenerationTime(null);
        setQueued(null);
        const startTime = Date.now();
        if (typeof window !== 'undefined' && window.innerWidth < 1024) stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });

        try {
            // Direct-to-storage upload (public URLs), so large videos never pass through the app server.
            const ts = Date.now();
            const [imageUrls, videoUrl] = await Promise.all([
                Promise.all(
                    usedImages.map(async (img, i) =>
                        img.url ??
                        (await upload(`motion-transfer/image-${ts}-${i}-${img.file!.name}`, img.file!, {
                            access: 'public',
                            handleUploadUrl: '/api/upload/token',
                        })).url
                    )
                ),
                video.url
                    ? Promise.resolve(video.url)
                    : upload(`motion-transfer/video-${ts}-${video.file!.name}`, video.file!, {
                        access: 'public',
                        handleUploadUrl: '/api/upload/token',
                    }).then((r) => r.url),
            ]);
            setPhase('submitting');

            if (local) {
                // FlyPic Desktop job: the route queues it for the user's worker
                // (kind 'motion-transfer') with the H3 params under `params`.
                const formData = localMotionForm(local, { imageUrls, videoUrl, prompt, values: localParams });
                const res = await fetch('/api/motion-transfer', { method: 'POST', body: formData });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    if (handleProviderSetupError(data, local.label)) return;
                    throw new Error(data.error || data.message || `Request failed: ${res.status}`);
                }
                if (data.jobId) {
                    trackProviderJob(data.jobId, { kind: 'motion-transfer', label: local.label });
                    setQueued(local.label);
                }
                return;
            }

            const formData = new FormData();
            formData.append('model', model.key);
            formData.append('imageUrl', imageUrls[0]);
            imageUrls.forEach((u) => formData.append('imageUrls', u));
            formData.append('videoUrl', videoUrl);
            if (resolution) formData.append('resolution', resolution);
            if (video.durationSec) {
                formData.append('videoDurationSec', video.durationSec.toFixed(2));
                formData.append('duration', String(Math.round(video.durationSec)));
            }
            if (outputSec != null) formData.append('outputSec', String(outputSec));
            if (prompt.trim()) formData.append('prompt', prompt.trim());

            const res = await fetch('/api/motion-transfer', { method: 'POST', body: formData });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
                if (handleProviderSetupError(data, model.label) || handleFeatureLocked(data)) return;
                throw new Error(data.error || data.message || `Request failed: ${res.status}`);
            }

            if (data.jobId) {
                // Durable job: the generating card polls it until done (no
                // client give-up, survives reloads) and the result lands in the feed.
                trackProviderJob(data.jobId, { kind: 'motion-transfer', label: model.label });
                setQueued(model.label);
            } else if (data.videoUrl) {
                setResultVideo(data.videoUrl);
                setGenerationTime(Math.round((Date.now() - startTime) / 1000));
            }
        } catch (err: any) {
            console.error('Generation error:', err);
            setError(err.message || 'An error occurred during generation');
        } finally {
            setPhase('idle');
        }
    };

    const handleDownload = () => {
        if (!resultVideo) return;
        const a = document.createElement('a');
        a.href = resultVideo;
        a.download = `motion-transfer-${Date.now()}.mp4`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    const imagesDone = usedImages.length > 0;
    const videoDone = !!video && !videoProblem;
    const bothInputsReady = imagesDone && videoDone;
    const characterPreview = usedImages[0]?.preview ?? null;
    const localOffline = !!local && !local.ready;
    const refNoun = local ? 'Reference' : 'Character';
    const videoNoun = local ? 'Driving video' : 'Motion video';

    const generateLabel = localOffline ? 'Open FlyPic Desktop' : phase === 'uploading' ? 'Uploading…' : phase === 'submitting' ? 'Queuing…' : 'Generate';
    const generateButton = (extra = '') => (
        <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || (!bothInputsReady && !localOffline)}
            data-testid="motion-generate"
            aria-label={generateLabel}
            className={`group relative inline-flex shrink-0 items-center justify-center gap-2 overflow-hidden rounded-xl px-5 py-3 text-sm font-semibold transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/70 ${
                localOffline
                    ? 'border border-amber-300/30 bg-amber-400/10 text-amber-100 hover:bg-amber-400/15'
                    : isGenerating || !bothInputsReady
                        ? 'cursor-not-allowed border border-white/[0.06] bg-white/[0.05] text-white/40'
                        : 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 text-white shadow-[0_10px_30px_-10px_rgba(192,38,211,0.7)] hover:brightness-110 active:scale-[0.98]'
            } ${extra}`}
        >
            {!isGenerating && bothInputsReady && !localOffline && (
                <span aria-hidden className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
            )}
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : localOffline ? <Monitor className="h-4 w-4" /> : <Wand2 className="h-4 w-4" />}
            <span>{generateLabel}</span>
        </button>
    );

    return (
        <div className="relative flex h-full flex-col overflow-hidden bg-[#050409] text-white" data-testid="motion-transfer" data-model={sel.key}>
            <input ref={imageInputRef} type="file" accept="image/*" multiple={maxImages > 1} className="hidden" onChange={handleImageUpload} aria-hidden tabIndex={-1} />
            <input ref={videoInputRef} type="file" accept={videoAcceptAttr(videoCap)} className="hidden" onChange={handleVideoFile} aria-hidden tabIndex={-1} />

            {/* Ambient background */}
            <div aria-hidden className="pointer-events-none absolute inset-0">
                <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(139,92,246,0.16),transparent)]" />
                <div className="absolute -right-32 top-1/3 h-[420px] w-[420px] rounded-full bg-[radial-gradient(closest-side,rgba(217,70,239,0.10),transparent)]" />
                {local && <div className="absolute -left-32 bottom-0 h-[420px] w-[420px] rounded-full bg-[radial-gradient(closest-side,rgba(56,189,248,0.10),transparent)]" />}
                <div className="absolute inset-0 opacity-[0.035] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
            </div>

            <div className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div className="mx-auto w-full max-w-6xl px-4 pb-48 pt-5 sm:px-6 sm:pt-8 lg:pb-12">
                    {/* Title */}
                    <header className="mb-5 sm:mb-6">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-300/20 bg-violet-400/[0.08] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-200/90">
                            <Film className="h-3 w-3" /> Motion Transfer
                        </span>
                        <h1 className="mt-3 text-[26px] font-semibold leading-tight tracking-tight text-white sm:text-[32px]">
                            Put your character into{' '}
                            <span className="bg-gradient-to-r from-violet-300 via-fuchsia-300 to-pink-300 bg-clip-text text-transparent">any motion</span>
                        </h1>
                        <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-white/50 sm:text-sm">
                            Add a character and a driving video. The model copies the motion onto your character — in the cloud with your key, or free on your own GPU with FlyPic Desktop.
                        </p>
                    </header>

                    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-6">
                        {/* ── Left: model + inputs ── */}
                        <div className="flex min-w-0 flex-col gap-4">
                            <div className="relative z-20">
                                <MotionModelPicker
                                    value={sel.key}
                                    onChange={selectModel}
                                    disabled={isGenerating}
                                    variant="full"
                                    localModels={localModels}
                                    localValues={localParams}
                                />
                            </div>

                            {local ? (
                                <LocalMotionControls
                                    model={local}
                                    clipSec={video?.durationSec ?? null}
                                    values={localParams}
                                    onChange={(key, v) => setLocalParams((p) => ({ ...p, [key]: v }))}
                                    disabled={isGenerating}
                                />
                            ) : (
                                <div className={`${card} flex flex-col gap-3 p-3.5 sm:p-4`} data-testid="motion-model-detail">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                                    <MotionModelInputs modelKey={model.key} className="min-w-0 flex-1 text-[11px]" />
                                    {model.resolutions.length > 0 && (
                                        <div role="radiogroup" aria-label="Output resolution" data-testid="motion-resolution" className="flex shrink-0 gap-1 rounded-xl border border-white/[0.07] bg-black/30 p-1">
                                            {model.resolutions.map((r) => (
                                                <button
                                                    key={r}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={resolution === r}
                                                    disabled={isGenerating}
                                                    onClick={() => setResolution(r)}
                                                    className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                                                        resolution === r
                                                            ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow'
                                                            : 'text-white/55 hover:bg-white/[0.06] hover:text-white'
                                                    }`}
                                                >
                                                    {r}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <VideoLengthControl
                                    spec={model.length}
                                    ctx={{ sourceSec: video?.durationSec ?? null, combinedMaxSec: model.combinedMaxSec ?? null, label: model.label }}
                                    value={outputSec}
                                    onChange={setOutputSec}
                                    matchSource={model.length.kind === 'range' || model.length.kind === 'set'}
                                    disabled={isGenerating}
                                />
                                </div>
                            )}

                            <div className="grid items-start gap-4 sm:grid-cols-2">
                                {/* Step 1 — references */}
                                <section className={`${card} p-3.5 sm:p-4`} aria-label={`${refNoun} images`}>
                                    <StepHeader
                                        n={1}
                                        title={maxImages > 1 ? `${refNoun} images` : `${refNoun} image`}
                                        done={imagesDone}
                                        aside={
                                            <span className="rounded-md border border-white/[0.07] bg-black/30 px-1.5 py-px text-[10px] tabular-nums text-white/55">
                                                {usedImages.length}/{maxImages}
                                            </span>
                                        }
                                    />
                                    {usedImages.length ? (
                                        <div className={`grid gap-2 ${maxImages > 1 ? 'grid-cols-3' : 'grid-cols-1'}`}>
                                            {usedImages.map((img, i) => (
                                                <div key={img.id} className={`group/img relative overflow-hidden rounded-xl border border-white/10 bg-black/40 ${maxImages > 1 ? 'aspect-square' : 'aspect-[4/3]'}`}>
                                                    <img src={img.preview} alt={`${refNoun} ${i + 1}`} className="h-full w-full object-cover transition-transform duration-500 group-hover/img:scale-[1.03]" />
                                                    <span className="absolute bottom-1 left-1 rounded-md bg-black/60 px-1.5 py-px text-[9px] font-semibold text-white/80 backdrop-blur">{i + 1}</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeImage(img.id)}
                                                        disabled={isGenerating}
                                                        className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white/80 opacity-100 backdrop-blur transition-all hover:bg-red-500/90 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300 sm:opacity-0 sm:group-hover/img:opacity-100 sm:focus-visible:opacity-100"
                                                        aria-label={`Remove ${refNoun.toLowerCase()} ${i + 1}`}
                                                    >
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                </div>
                                            ))}
                                            {usedImages.length < maxImages && (
                                                <button
                                                    type="button"
                                                    onClick={() => imageInputRef.current?.click()}
                                                    {...dragProps('image')}
                                                    className={`flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-white/45 transition-all hover:border-violet-400/40 hover:text-white/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${dragOver === 'image' ? 'border-violet-400/60 bg-violet-400/10' : 'border-white/12 bg-white/[0.02]'}`}
                                                    aria-label="Add image"
                                                >
                                                    <Plus className="h-4 w-4" />
                                                    <span className="text-[10px]">Add</span>
                                                </button>
                                            )}
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            data-testid="motion-input-image"
                                            onClick={() => imageInputRef.current?.click()}
                                            {...dragProps('image')}
                                            className={`flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-3 text-center transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                                                dragOver === 'image' ? 'border-violet-400/60 bg-violet-400/10' : 'border-white/12 bg-white/[0.02] hover:border-violet-400/35 hover:bg-violet-400/[0.04]'
                                            }`}
                                        >
                                            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-300/20 bg-violet-400/10 text-violet-200">
                                                <ImageIcon className="h-5 w-5" />
                                            </span>
                                            <span className="text-[13px] font-medium text-white/80">Drop or click to upload</span>
                                            <span className="text-[11px] text-white/40">
                                                {maxImages > 1 ? `${sel.images.min}–${maxImages} images` : '1 image'} · JPG, PNG, WebP · ≤{sel.images.maxSizeMb} MB
                                            </span>
                                        </button>
                                    )}
                                    <div className="mt-3 flex gap-2">
                                        <button type="button" className={`${ghostBtn} flex-1`} onClick={() => imageInputRef.current?.click()} disabled={isGenerating}>
                                            <Upload className="h-3.5 w-3.5" />
                                            {usedImages.length && maxImages === 1 ? 'Replace' : 'Upload'}
                                        </button>
                                        <button type="button" className={`${ghostBtn} flex-1`} onClick={() => setShowImageHistorySelector(true)} disabled={isGenerating}>
                                            <HistoryIcon className="h-3.5 w-3.5" />
                                            From feed
                                        </button>
                                    </div>
                                </section>

                                {/* Step 2 — driving video */}
                                <section className={`${card} p-3.5 sm:p-4`} aria-label={videoNoun}>
                                    <StepHeader
                                        n={2}
                                        title={videoNoun}
                                        done={videoDone}
                                        aside={
                                            video?.durationSec ? (
                                                <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.07] bg-black/30 px-1.5 py-px text-[10px] tabular-nums text-white/55">
                                                    <Clock className="h-2.5 w-2.5" /> {video.durationSec.toFixed(1)}s
                                                </span>
                                            ) : null
                                        }
                                    />
                                    {video ? (
                                        <div className={`relative aspect-[4/3] overflow-hidden rounded-xl border bg-black ${videoProblem ? 'border-red-400/50' : 'border-white/10'}`}>
                                            <video src={video.preview} className="h-full w-full object-cover" muted loop autoPlay playsInline />
                                            <button
                                                type="button"
                                                onClick={clearVideo}
                                                disabled={isGenerating}
                                                className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1.5 text-white/80 backdrop-blur transition-colors hover:bg-red-500/90 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                                                aria-label="Remove video"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            data-testid="motion-input-video"
                                            onClick={() => videoInputRef.current?.click()}
                                            {...dragProps('video')}
                                            className={`flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-3 text-center transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/60 ${
                                                dragOver === 'video' ? 'border-pink-400/60 bg-pink-400/10' : 'border-white/12 bg-white/[0.02] hover:border-pink-400/35 hover:bg-pink-400/[0.04]'
                                            }`}
                                        >
                                            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-pink-300/20 bg-pink-400/10 text-pink-200">
                                                <Film className="h-5 w-5" />
                                            </span>
                                            <span className="text-[13px] font-medium text-white/80">Drop or click to upload</span>
                                            <span className="text-[11px] text-white/40">The motion to copy</span>
                                        </button>
                                    )}
                                    <p className={`mt-2 text-[11px] leading-snug ${videoProblem ? 'text-red-300' : 'text-white/40'}`} role={videoProblem ? 'alert' : undefined}>
                                        {videoProblem ?? describeVideoLimits(videoCap)}
                                        {!videoProblem && videoCap.note && <span className="block text-white/30">{videoCap.note}</span>}
                                    </p>
                                    {video && (
                                        <button
                                            type="button"
                                            onClick={() => setTrimOpen(true)}
                                            disabled={isGenerating}
                                            className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
                                                videoTooLong ? 'bg-amber-500/15 text-amber-200 hover:bg-amber-500/25' : 'bg-white/5 text-neutral-300 hover:bg-white/10'
                                            }`}
                                            data-testid="motion-trim"
                                        >
                                            <Scissors className="h-3.5 w-3.5" /> {videoTooLong ? `Trim this clip to ${videoMax}s` : 'Trim video'}
                                        </button>
                                    )}
                                    <div className="mt-2 flex gap-2">
                                        <button type="button" className={`${ghostBtn} flex-1`} onClick={() => videoInputRef.current?.click()} disabled={isGenerating}>
                                            <Upload className="h-3.5 w-3.5" />
                                            {video ? 'Replace' : 'Upload'}
                                        </button>
                                        <button type="button" className={`${ghostBtn} flex-1`} onClick={() => setShowVideoFeed(true)} disabled={isGenerating}>
                                            <HistoryIcon className="h-3.5 w-3.5" />
                                            From feed
                                        </button>
                                    </div>
                                </section>
                            </div>

                            {/* Step 3 — direction + generate */}
                            <section className={`${card} p-3.5 sm:p-4`} aria-label="Direction and generate">
                                <StepHeader
                                    n={3}
                                    title="Direction"
                                    done={false}
                                    aside={
                                        <span className="text-[10px] uppercase tracking-[0.14em] text-white/35">
                                            {sel.prompt === 'required' ? 'Prompt required · default if empty' : 'Optional'}
                                        </span>
                                    }
                                />
                                <label htmlFor="motion-prompt" className="sr-only">Prompt</label>
                                <textarea
                                    id="motion-prompt"
                                    value={prompt}
                                    onChange={(e) => setPrompt(e.target.value)}
                                    data-testid="motion-prompt"
                                    rows={2}
                                    disabled={isGenerating}
                                    placeholder={
                                        local
                                            ? 'Optional extra direction — the swap instruction is added for you…'
                                            : model.prompt === 'required' ? 'Describe the scene (empty = model default)…' : 'Optional prompt…'
                                    }
                                    className="w-full resize-none rounded-xl border border-white/[0.08] bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 transition-colors hover:border-white/[0.14] focus:border-violet-400/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/25 disabled:opacity-60"
                                />
                                <AnimatePresence>
                                    {error && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -4 }}
                                            role="alert"
                                            data-testid="motion-error"
                                            className="mt-3 flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-500/[0.09] px-3 py-2.5 text-[12px] text-red-200"
                                        >
                                            <AlertCircle className="mt-px h-4 w-4 shrink-0 text-red-300" />
                                            <span className="flex-1 break-words">{error}</span>
                                            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error" className="rounded p-0.5 text-red-200/70 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                                <div className="mt-3 hidden items-center gap-3 lg:flex">
                                    <Checklist imagesDone={imagesDone} videoDone={videoDone} refNoun={refNoun} />
                                    <span className="flex-1" />
                                    {generateButton()}
                                </div>
                            </section>
                        </div>

                        {/* ── Right: preview stage ── */}
                        <div className="min-w-0 lg:sticky lg:top-6 lg:self-start" ref={stageRef}>
                            <div className="mb-3">
                                <ProviderJobCards
                                    kinds={['motion-transfer']}
                                    onCompleted={(job, startedHere) => {
                                        if (!startedHere && resultVideo) return;
                                        setResultVideo(job.resultUrl);
                                        setGenerationTime(job.elapsedSec);
                                        setQueued(null);
                                    }}
                                />
                            </div>
                            <div className="relative aspect-video w-full overflow-hidden rounded-2xl sm:rounded-3xl" data-testid="motion-stage" data-state={isGenerating ? 'working' : resultVideo ? 'result' : queued ? 'queued' : localOffline ? 'offline' : bothInputsReady ? 'ready' : 'empty'}>
                                {resultVideo ? (
                                    <div className="relative h-full w-full rounded-2xl bg-gradient-to-br from-violet-500/60 via-fuchsia-500/40 to-pink-500/60 p-px sm:rounded-3xl">
                                        <div className="relative h-full w-full overflow-hidden rounded-[15px] bg-black sm:rounded-[23px]">
                                            <video src={resultVideo} className="h-full w-full object-contain" controls autoPlay loop playsInline />
                                            <div className="absolute right-3 top-3 flex gap-2">
                                                <button type="button" onClick={handleDownload} aria-label="Download video" className="rounded-full border border-white/10 bg-black/60 p-2.5 text-white backdrop-blur-md transition-all hover:scale-105 hover:bg-gradient-to-r hover:from-violet-600 hover:to-fuchsia-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
                                                    <Download className="h-4 w-4" />
                                                </button>
                                                <button type="button" onClick={() => setResultVideo(null)} aria-label="New transfer" className="rounded-full border border-white/10 bg-black/60 p-2.5 text-white backdrop-blur-md transition-colors hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
                                                    <RotateCcw className="h-4 w-4" />
                                                </button>
                                            </div>
                                            {generationTime != null && (
                                                <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3 py-1.5 text-[11px] text-white/75 backdrop-blur-md">
                                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                                    Generated in {generationTime}s
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-br from-white/[0.05] via-white/[0.015] to-white/[0.04] p-4 sm:rounded-3xl">
                                        {isGenerating && <div aria-hidden className="absolute inset-0 animate-[feedShimmer_1.6s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/[0.05] to-transparent" />}
                                        {/* character → motion pairing */}
                                        <div className="relative flex items-center gap-3 sm:gap-5">
                                            <StageThumb kind="image" src={characterPreview} done={imagesDone} label={refNoun} />
                                            <span className={`flex h-9 w-9 items-center justify-center rounded-full border ${isGenerating ? 'border-violet-300/40 bg-violet-500/20' : 'border-white/10 bg-white/[0.04]'}`}>
                                                {isGenerating ? <Loader2 className="h-4 w-4 animate-spin text-violet-200" /> : <ArrowRight className={`h-4 w-4 ${bothInputsReady ? 'text-violet-200' : 'text-white/30'}`} />}
                                            </span>
                                            <StageThumb kind="video" src={video?.preview ?? null} done={videoDone} label="Motion" error={!!videoProblem} />
                                        </div>
                                        <p className="relative mt-4 text-center text-sm font-semibold text-white/85 sm:text-base" aria-live="polite">
                                            {phase === 'uploading'
                                                ? 'Uploading your inputs…'
                                                : phase === 'submitting'
                                                    ? local ? 'Sending to your machine…' : `Starting ${modelLabel}…`
                                                    : queued
                                                        ? `${queued} is working — follow it above`
                                                        : localOffline
                                                            ? 'FlyPic Desktop is offline'
                                                            : bothInputsReady
                                                                ? 'Ready to generate'
                                                            : 'Your result appears here'}
                                        </p>
                                        <p className="relative mt-1 max-w-sm text-center text-[11px] leading-relaxed text-white/40 sm:text-xs">
                                            {queued
                                                ? 'Long jobs keep running if you leave — the video lands in your feed.'
                                                : local
                                                    ? local.ready ? 'Runs free on your GPU with FlyPic Desktop.' : local.hint
                                                    : `${modelLabel} · ${model.providerLabel} · usually a few minutes`}
                                        </p>
                                        {local && (
                                            <span className="relative mt-3"><LocalBadge ready={local.ready} /></span>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Phone: sticky Generate bar */}
            <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:hidden">
                <div className="pointer-events-auto mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-white/[0.09] bg-[linear-gradient(180deg,rgba(20,16,32,0.94),rgba(9,8,15,0.97))] p-2 pl-3 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl">
                    <Checklist imagesDone={imagesDone} videoDone={videoDone} refNoun={refNoun} compact />
                    <span className="flex-1" />
                    {generateButton('py-2.5')}
                </div>
            </div>

            <ImageHistorySelector
                isOpen={showImageHistorySelector}
                onClose={() => setShowImageHistorySelector(false)}
                onSelect={handleHistoryImageSelect}
                multiSelect={maxImages > 1}
                maxSelections={Math.max(1, maxImages - (maxImages > 1 ? usedImages.length : 0))}
            />
            <VideoFeedPicker isOpen={showVideoFeed} onClose={() => setShowVideoFeed(false)} onSelect={handleFeedVideo} />
            <VideoTrimmerModal
                isOpen={trimOpen}
                source={trimSource}
                onClose={() => setTrimOpen(false)}
                onTrimmed={handleTrimmed}
                fitSec={videoMax}
                fitLabel={videoMax != null ? `This model takes motion clips up to ${videoMax}s.` : undefined}
            />
        </div>
    );
}

function Checklist({ imagesDone, videoDone, refNoun, compact }: { imagesDone: boolean; videoDone: boolean; refNoun: string; compact?: boolean }) {
    const item = (done: boolean, label: string) => (
        <span className={`inline-flex items-center gap-1 ${done ? 'text-emerald-300' : 'text-white/40'}`}>
            {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
            {label}
        </span>
    );
    return (
        <span className={`flex items-center gap-3 ${compact ? 'text-[11px]' : 'text-[12px]'}`} data-testid="motion-checklist">
            {item(imagesDone, compact ? (refNoun === 'Reference' ? 'Refs' : 'Character') : refNoun)}
            {item(videoDone, compact ? 'Video' : 'Motion video')}
        </span>
    );
}

function StageThumb({ kind, src, done, label, error }: { kind: 'image' | 'video'; src: string | null; done: boolean; label: string; error?: boolean }) {
    return (
        <span className="flex flex-col items-center gap-1.5">
            <span
                className={`relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border bg-black/40 transition-all duration-500 sm:h-24 sm:w-24 ${
                    error ? 'border-red-400/50' : done ? 'border-emerald-300/40 shadow-[0_0_24px_-6px_rgba(52,211,153,0.45)]' : 'border-dashed border-white/12'
                }`}
            >
                {src ? (
                    kind === 'image' ? (
                        <img src={src} alt="" className="h-full w-full object-cover" />
                    ) : (
                        <video src={src} className="h-full w-full object-cover" muted loop autoPlay playsInline />
                    )
                ) : kind === 'image' ? (
                    <ImageIcon className="h-6 w-6 text-white/25" />
                ) : (
                    <Film className="h-6 w-6 text-white/25" />
                )}
            </span>
            <span className={`text-[10px] font-medium uppercase tracking-[0.14em] ${done ? 'text-emerald-300/90' : 'text-white/35'}`}>{label}</span>
        </span>
    );
}
