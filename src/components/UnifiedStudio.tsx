'use client';

import { useProviderReadiness, handleProviderSetupError, type ReadinessModel } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge, UnlimitedIndicator } from './byok/ModelReadinessBadge';
import { FreeImagesCounter, freeImagesLabel, useFreeImages } from './plans/FreeImagesCounter';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Image as ImageIcon, Video, Wand2, Film, Sparkles, Settings, Upload,
    Download, Loader2, X, ChevronRight, ChevronDown, ChevronUp, History as HistoryIcon, BookOpen, BookmarkPlus,
    Heart, Maximize2, Info, KeyRound, FileImage, Users, Zap, Play, Flag, CheckCircle, Lock,
    ZoomIn, Eraser, ArrowRight
} from 'lucide-react';
import { generateImagesBatch, editImageWithPrompt, enhancePrompt, adjustPromptForSafety, fileToBase64, generateSkinEnhancement, type BatchResult } from '../services/geminiService';
import { GeneratedImage } from '../types';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import { PhotoViewer, QuickAction } from './ui/PhotoViewer';
import { ImageHistorySelector } from './ImageHistorySelector';
import { HistoryMasonryPreview } from './HistoryMasonryPreview';
import { PromptLibraryModal } from './PromptLibraryModal';
import { SavePromptModal } from './SavePromptModal';
import { CharacterReferenceModal } from './CharacterReferenceModal';
import StarBorder from './StarBorder';
import { Switch } from './ui/Switch';
import { Button } from './ui/Button';
import { Character, getPrimaryImageUrl, getAllCharacterImageUrls } from '@/types/characters';
import { useAuthRequired } from '@/contexts/AuthRequiredContext';
import { useStudioUser as useUser } from '@/hooks/useStudioUser';
import { upload } from '@/lib/storage-client';
import { dispatchOnboardingComplete } from '@/lib/onboarding-events';
import { useAutonomySubscribe, autonomyBus } from '@/lib/agent-autonomy/bus';
import { UpscaleTab } from './UpscaleTab';
import { BgRemoveTab } from './BgRemoveTab';
import CameraAngleSphere, { getCameraAnglePrompt, FloatingCameraAnglePanel } from './CameraAngleSphere';
import { VideoInputButton, readVideoDuration, type VideoInputValue } from './video-input/VideoInputButton';
import { videoInputFor, validateVideoFile, describeVideoLimits, videoAcceptAttr } from '@/lib/video-input';
import { DEFAULT_MOTION_MODEL_KEY, MOTION_MODELS, getMotionModel, motionLength } from '@/lib/motion-models';
import { videoLengthContract } from '@/lib/video-length';
import { durationChoices, resolveVideoDuration } from '@/lib/video-duration';
import { VideoLengthControl, VideoLengthNotice } from './video-length/VideoLengthControl';
import { MotionModelPicker, MotionModelInputs } from './motion/MotionModelPicker';
import { LocalMotionControls } from './motion/LocalMotionControls';
import { MotionDockExtension } from './motion/MotionDockExtension';
import { useLocalMotionModels } from '@/hooks/useLocalMotionModels';
import { isLocalMotionKey, localParamDefaults, type LocalParamValues } from '@/lib/local-provider/motion-local';
import { localMotionForm, resolveMotionSelection } from '@/lib/local-provider/motion-selection';
import { handleFeatureLocked } from './plans/featureUpgradeBus';
import { ProviderJobCards, trackProviderJob } from './provider-jobs/ProviderJobCards';
import { MiniMaxH3Panel } from './local/MiniMaxH3Panel';
import { LocalProgressOverlay, LocalRenderedBadge } from './local/LocalProgressOverlay';
import { useMiniMaxH3 } from './local/useMiniMaxH3';
import { LocalImagePanel } from './local/LocalImagePanel';
import { useLocalImage } from './local/useLocalImage';
import { refreshLocalGpuStatus, useLocalGpuStatus } from './local/useLocalGpuStatus';
import { cancelLocalJob, followLocalJob, runLocalGeneration, uploadLocalUrl, type LocalJobView } from '@/lib/local-models/client-runner';
import { UPSCALE_IMAGE_MODEL_ID, UPSCALE_VIDEO_MODEL_ID } from '@/lib/local-models/upscale/spec';
import { isLocalProvider } from '@/lib/local-models/shared';
import { nearestMiniMaxH3Aspect } from '@/lib/local-models/minimax-h3/spec';

// ═══════════════════════════════════════════════════════════════
// SUB-COMPONENT: Enhanced Prompt Pill with expand/collapse
// ═══════════════════════════════════════════════════════════════

interface EnhancedPromptPillProps {
    prompt: string;
    onClose: () => void;
}

const EnhancedPromptPill: React.FC<EnhancedPromptPillProps> = ({ prompt, onClose }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [showTooltip, setShowTooltip] = useState(false);
    
    // Check if prompt is long enough to need expansion
    const isLongPrompt = prompt.length > 100;
    const displayText = isExpanded ? prompt : prompt.slice(0, 100) + (isLongPrompt ? '...' : '');
    
    return (
        <motion.div 
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className={`backdrop-blur-2xl bg-gradient-to-r from-amber-950/80 to-amber-900/60 border border-amber-500/30 rounded-2xl px-3 py-2 animate-fade-in-up shadow-lg shadow-amber-500/10 ${
                isExpanded ? 'max-w-2xl' : 'max-w-md'
            }`}
        >
            <div className="flex items-start gap-2">
                <Zap className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">Enhanced Prompt</span>
                        {isLongPrompt && !isExpanded && (
                            <span className="text-[9px] text-amber-500/60">Click to expand</span>
                        )}
                    </div>
                    <motion.p 
                        layout
                        className={`text-amber-100/90 text-xs font-medium leading-relaxed cursor-pointer transition-all ${
                            isExpanded ? 'max-h-[200px] overflow-y-auto pr-2 custom-scrollbar' : 'line-clamp-2'
                        }`}
                        onClick={() => isLongPrompt && setIsExpanded(!isExpanded)}
                        title={isLongPrompt ? "Click to expand/collapse" : undefined}
                    >
                        &ldquo;{displayText}&rdquo;
                    </motion.p>
                </div>
                <div className="flex flex-col gap-1 flex-shrink-0">
                    {isLongPrompt && (
                        <button 
                            onClick={() => setIsExpanded(!isExpanded)}
                            className="p-1 rounded-md hover:bg-amber-500/20 text-amber-400 hover:text-white transition-all"
                            title={isExpanded ? "Collapse" : "Expand"}
                        >
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                    )}
                    <button 
                        onClick={onClose} 
                        className="p-1 rounded-md hover:bg-amber-500/20 text-amber-400 hover:text-white transition-all"
                        title="Dismiss"
                    >
                        <X className="w-3 h-3" />
                    </button>
                </div>
            </div>
        </motion.div>
    );
};

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

type StudioMode = 'image' | 'video' | 'edit' | 'motion' | 'upscale' | 'bgremove' | 'skin-enhance';

interface UnifiedStudioProps {
    onImageGenerated: (image: GeneratedImage) => void;
    theme?: Theme;
    initialMode?: StudioMode;
    initialPrompt?: string;
    autoGenerate?: boolean;
    /** Apply a quick action once on mount (e.g. "edit this image" from the library). */
    initialAction?: QuickAction;
}

interface ModelInputSchema {
    duration?: {
        type: 'enum';
        values: number[];
        default: number;
    };
    aspect_ratio?: {
        type: 'enum';
        values: string[];
        default: string;
    };
}

interface Model {
    modelId: string;
    name: string;
    isDefault: boolean;
    description?: string;
    creditCost?: number | null;
    provider?: string;
    inputSchema?: ModelInputSchema | null;
    maxImageSize?: '1K' | '2K' | '4K';
    supportedQualities?: ('standard' | 'hd' | 'ultra')[];
}

// Settings persistence types
interface SavedSettings {
    aspectRatio: string;
    batchSize: number;
    useEnhancement: boolean;
    imageQuality: 'standard' | 'hd' | 'ultra';
    videoDuration: string;
    videoQuality: '720p' | '1080p';
    selectedModelId?: string;
    /** Motion mode model (MOTION_MODELS key). */
    motionModelKey?: string;
    timestamp: number;
}

const SETTINGS_KEY = 'nanocanvas_studio_settings';

// Load settings from localStorage
const loadSavedSettings = (userId: string | undefined): SavedSettings | null => {
    if (!userId || typeof window === 'undefined') return null;
    try {
        const key = `${SETTINGS_KEY}_${userId}`;
        const saved = localStorage.getItem(key);
        if (saved) {
            const parsed = JSON.parse(saved) as SavedSettings;
            // Validate the data is not too old (optional - 30 days)
            const thirtyDays = 30 * 24 * 60 * 60 * 1000;
            if (Date.now() - parsed.timestamp < thirtyDays) {
                return parsed;
            }
        }
    } catch (e) {
        console.error('Failed to load settings:', e);
    }
    return null;
};

// Save settings to localStorage
const saveSettings = (userId: string | undefined, settings: Omit<SavedSettings, 'timestamp'>) => {
    if (!userId || typeof window === 'undefined') return;
    try {
        const key = `${SETTINGS_KEY}_${userId}`;
        const data: SavedSettings = { ...settings, timestamp: Date.now() };
        localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
        console.error('Failed to save settings:', e);
    }
};

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export const UnifiedStudio: React.FC<UnifiedStudioProps> = ({
    onImageGenerated,
    theme = DEFAULT_THEME,
    initialMode = 'image',
    initialPrompt,
    autoGenerate = false,
    initialAction,
}) => {
    // ─────────────────────────────────────────────────────────────
    // Auth & User
    // ─────────────────────────────────────────────────────────────
    const { requireAuth } = useAuthRequired();
    const { user } = useUser();
    const userId = user?.id;


    // ─────────────────────────────────────────────────────────────
    // Core State
    // ─────────────────────────────────────────────────────────────
    const [mode, setMode] = useState<StudioMode>(initialMode);
    const [prompt, setPrompt] = useState(initialPrompt || '');
    const [isGenerating, setIsGenerating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // When a generation fails with a safety refusal, offer the user an
    // "Auto-adjust with AI" action that rewrites the prompt and retries.
    const [safetyRefusal, setSafetyRefusal] = useState(false);
    const [isAdjustingPrompt, setIsAdjustingPrompt] = useState(false);

    // Generation settings
    const [aspectRatio, setAspectRatio] = useState('1:1');
    const [batchSize, setBatchSize] = useState(1);
    const [useEnhancement, setUseEnhancement] = useState(false);
    const [enhancedPromptDisplay, setEnhancedPromptDisplay] = useState<string | null>(null);
    
    // Quality settings
    const [imageQuality, setImageQuality] = useState<'standard' | 'hd' | 'ultra'>('hd');
    const [videoDuration, setVideoDuration] = useState<string>('5'); // Dynamic based on model
    const [videoQuality, setVideoQuality] = useState<'720p' | '1080p'>('1080p');

    // Camera angle settings
    const [cameraAngleEnabled, setCameraAngleEnabled] = useState(false);
    const [cameraRotation, setCameraRotation] = useState(0);
    const [cameraTilt, setCameraTilt] = useState(0);
    const [cameraZoom, setCameraZoom] = useState(20);

    // Results
    const [currentBatch, setCurrentBatch] = useState<GeneratedImage[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [videoUrl, setVideoUrl] = useState<string | null>(null);

    // Skin enhance before/after comparison
    const [skinBeforeImage, setSkinBeforeImage] = useState<string | null>(null);
    const [skinAfterImage, setSkinAfterImage] = useState<string | null>(null);
    const [skinSliderPos, setSkinSliderPos] = useState(50);
    const [skinDragging, setSkinDragging] = useState(false);
    const skinSliderRef = useRef<HTMLDivElement>(null);
    const [imageAspectRatio, setImageAspectRatio] = useState<number>(1);
    const [isFavorited, setIsFavorited] = useState(false);

    // Reference images (for edit/motion modes)
    const [referenceImages, setReferenceImages] = useState<string[]>([]);
    const [sourceImage, setSourceImage] = useState<string | null>(null);
    const MAX_REFERENCE_IMAGES = 5;

    // Video frame inputs (for video mode)
    const [videoStartFrame, setVideoStartFrame] = useState<string | null>(null);
    const [videoEndFrame, setVideoEndFrame] = useState<string | null>(null);
    const [showFrameSelector, setShowFrameSelector] = useState<'start' | 'end' | null>(null);
    const [showFrameMenu, setShowFrameMenu] = useState<'start' | 'end' | null>(null);
    // Source/reference video — only for models whose API takes one.
    const [sourceVideo, setSourceVideo] = useState<VideoInputValue | null>(null);
    
    // Motion Transfer specific inputs
    const [motionCharacterImage, setMotionCharacterImage] = useState<string | null>(null);
    const [motionVideoPreview, setMotionVideoPreview] = useState<string | null>(null);
    const [motionImageFile, setMotionImageFile] = useState<File | null>(null);
    const [motionVideoFile, setMotionVideoFile] = useState<File | null>(null);
    const [motionResolution, setMotionResolution] = useState('720p');
    const [motionModelKey, setMotionModelKey] = useState<string>(DEFAULT_MOTION_MODEL_KEY);
    // Reference-guided motion models: the chosen output length (null = match the source clip).
    const [motionOutputSec, setMotionOutputSec] = useState<number | null>(null);
    useEffect(() => { setMotionOutputSec(null); }, [motionModelKey]);
    // Same selection model as the Motion Transfer page: cloud MOTION_MODELS +
    // the user's FlyPic Desktop (`local`) models, ready only while a worker is online.
    const localMotionModels = useLocalMotionModels(mode === 'motion');
    const motionSel = resolveMotionSelection(motionModelKey, localMotionModels);
    const motionLocal = motionSel.local;
    const motionModel = motionSel.cloud;
    const [motionLocalParams, setMotionLocalParams] = useState<LocalParamValues>({});
    const motionLocalSig = motionLocal ? `${motionLocal.key}|${motionLocal.fields.map((f) => `${f.key}:${f.default ?? ''}`).join(',')}` : '';
    useEffect(() => {
        // New local model or a changed (worker-advertised) schema → reset to its defaults.
        if (motionLocal) setMotionLocalParams(localParamDefaults(motionLocal.fields));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [motionLocalSig]);
    const [motionVideoDuration, setMotionVideoDuration] = useState<number | null>(null);
    const [motionActiveInput, setMotionActiveInput] = useState<'image' | 'video' | null>(null);
    const [showCompressModal, setShowCompressModal] = useState(false);
    const [isCompressing, setIsCompressing] = useState(false);
    const compressResolveRef = useRef<((proceed: boolean) => void) | null>(null);
    const [motionEstimate, setMotionEstimate] = useState<{
        canProceed: boolean;
        blockReason?: string;
    } | null>(null);
    
    // File input refs
    const motionImageInputRef = useRef<HTMLInputElement>(null);
    const motionVideoInputRef = useRef<HTMLInputElement>(null);
    
    // File input refs for frame uploads
    const startFrameInputRef = useRef<HTMLInputElement>(null);
    const endFrameInputRef = useRef<HTMLInputElement>(null);
    
    // Button refs for fixed menu positioning
    const startButtonRef = useRef<HTMLButtonElement>(null);
    const endButtonRef = useRef<HTMLButtonElement>(null);
    const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

    // UI State
    const [viewerOpen, setViewerOpen] = useState(false);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const { statusFor, requireReady, sortByReadiness } = useProviderReadiness();
    const [showBatchSelector, setShowBatchSelector] = useState(false);
    const [showHistorySelector, setShowHistorySelector] = useState(false);
    const [showPromptLibrary, setShowPromptLibrary] = useState(false);
    const [showSavePrompt, setShowSavePrompt] = useState(false);
    const [savePromptData, setSavePromptData] = useState<{ prompt: string; thumbnail: string }>({ prompt: '', thumbnail: '' });
    const [showCharacterModal, setShowCharacterModal] = useState(false);
    const [refreshGridTrigger, setRefreshGridTrigger] = useState(0);
    
    // Zoom control for history grid
    const [zoomLevel, setZoomLevel] = useState(3);
    const [newImageIds, setNewImageIds] = useState<string[]>([]);

    // Models - MUST be declared before settings persistence useEffect
    const [availableModels, setAvailableModels] = useState<Model[]>([]);
    const [selectedModel, setSelectedModel] = useState<Model | null>(null);
    // Pure BYOK: which provider key the picked model — and the job the button
    // will run — needs. No key → "Setup needed" + hard gate.
    const modelKind = (mode === 'video' || mode === 'motion') ? 'video' : 'image';
    const jobModel: ReadinessModel | null =
        mode === 'upscale' ? { provider: 'replicate', type: 'upscale', name: 'Upscale' }
        : mode === 'bgremove' ? { provider: 'replicate', type: 'upscale', name: 'Background removal' }
        : mode === 'motion' ? motionSel.readiness
        : mode === 'skin-enhance' ? { provider: 'openrouter', type: 'image', name: 'Skin enhance' }
        : selectedModel ? { ...selectedModel, type: modelKind } : null;
    const jobReadiness = jobModel ? statusFor(jobModel) : null;
    const jobReady = !jobReadiness || jobReadiness.status === 'ready';
    // Free tier, no key: runs on the 7/day free image allowance.
    const { freeImages } = useFreeImages();
    const onFreeAllowance = jobReadiness?.freeAllowance === 'available' && !!freeImages;
    const videoCapability = mode === 'video' ? videoInputFor(selectedModel) : null;
    // A video picked for one model never rides along to a model without video input.
    useEffect(() => {
        if (!videoCapability && sourceVideo) setSourceVideo(null);
    }, [videoCapability, sourceVideo]);

    // Local (ComfyUI) video models — MiniMax H3 modular controls + live job state
    const h3 = useMiniMaxH3();
    const [localJob, setLocalJob] = useState<LocalJobView | null>(null);
    const localJobIdRef = useRef<string | null>(null);
    const isLocalVideo = mode === 'video' && isLocalProvider(selectedModel?.provider);
    /** GPU time of the local render currently in the player ("Rendered in 1m 24s"). */
    const [localRender, setLocalRender] = useState<{ url: string; ms: number; width: number; height: number; frames: number; prompt: string } | null>(null);
    /** "Rendered in … · 3840×2160" for the last local image job (images go straight to the grid). */
    const [localImageBadge, setLocalImageBadge] = useState<{ ms: number; width: number; height: number; url: string; prompt: string } | null>(null);

    // Local (ComfyUI) image models — Krea 2 / FLUX.2 Klein / SDXL, Create + Edit tabs
    const isLocalImage = (mode === 'image' || mode === 'edit') && isLocalProvider(selectedModel?.provider);
    const li = useLocalImage(isLocalImage ? selectedModel?.modelId : null);
    const isLocalJob = isLocalVideo || isLocalImage;
    // The Edit tab edits the studio's source image, so the local panel runs in edit mode there.
    const { active: liActive, mode: liMode, setMode: setLiMode } = li;
    useEffect(() => {
        if (mode === 'edit' && liActive && liMode !== 'edit') setLiMode('edit');
    }, [mode, liActive, liMode, setLiMode]);

    // Adding a Start/End frame on the shared quick bar picks the matching H3 mode.
    const { mode: h3Mode, setMode: setH3Mode } = h3;
    useEffect(() => {
        if (!isLocalVideo) return;
        if (videoEndFrame && (h3Mode === 't2v' || h3Mode === 'i2v')) setH3Mode('fl2v');
        else if (videoStartFrame && h3Mode === 't2v') setH3Mode('i2v');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [videoStartFrame, videoEndFrame, isLocalVideo]);

    // H3 stretches the start frame onto the canvas, so follow its shape to avoid distortion.
    useEffect(() => {
        if (!isLocalVideo || !videoStartFrame) return;
        let cancelled = false;
        const img = new Image();
        img.onload = () => {
            if (!cancelled && img.naturalWidth && img.naturalHeight) {
                setAspectRatio(nearestMiniMaxH3Aspect(img.naturalWidth / img.naturalHeight));
            }
        };
        img.src = videoStartFrame;
        return () => { cancelled = true; };
    }, [videoStartFrame, isLocalVideo]);

    // ═══════════════════════════════════════════════════════════════
    // SETTINGS PERSISTENCE
    // ═══════════════════════════════════════════════════════════════
    
    // Load saved settings on mount
    useEffect(() => {
        if (!userId) return;
        const saved = loadSavedSettings(userId);
        if (saved) {
            if (saved.aspectRatio) setAspectRatio(saved.aspectRatio);
            if (saved.batchSize) setBatchSize(saved.batchSize);
            if (typeof saved.useEnhancement === 'boolean') setUseEnhancement(saved.useEnhancement);
            if (saved.imageQuality) setImageQuality(saved.imageQuality);
            if (saved.videoDuration) setVideoDuration(saved.videoDuration);
            if (saved.videoQuality) setVideoQuality(saved.videoQuality);
            if (saved.motionModelKey && (getMotionModel(saved.motionModelKey) || isLocalMotionKey(saved.motionModelKey))) setMotionModelKey(saved.motionModelKey);
            // Model will be loaded once availableModels is populated
            console.log('[UnifiedStudio] Loaded saved settings:', saved);
        }
    }, [userId]);
    
    // Save settings when they change (debounced)
    useEffect(() => {
        if (!userId) return;
        const timeout = setTimeout(() => {
            saveSettings(userId, {
                aspectRatio,
                batchSize,
                useEnhancement,
                imageQuality,
                videoDuration,
                videoQuality,
                selectedModelId: selectedModel?.modelId,
                motionModelKey,
            });
        }, 500); // Debounce 500ms
        return () => clearTimeout(timeout);
    }, [userId, aspectRatio, batchSize, useEnhancement, imageQuality, videoDuration, videoQuality, selectedModel, motionModelKey]);

    // Keep the motion resolution valid for the picked motion model.
    useEffect(() => {
        if (motionModel.resolutions.length && !motionModel.resolutions.includes(motionResolution)) {
            setMotionResolution(motionModel.defaultResolution ?? motionModel.resolutions[0]);
        }
    }, [motionModel, motionResolution]);

    // Character references
    const [selectedCharacters, setSelectedCharacters] = useState<Character[]>([]);

    // Dock hover state for overlay effect
    const [isDockHovered, setIsDockHovered] = useState(false);
    
    // Clip length: the model's REAL contract (video-length.ts) — the same one
    // /api/video enforces — with the source video's combined cap applied.
    const lengthContract = videoLengthContract(selectedModel);
    const lengthCtx = {
        sourceSec: videoCapability && sourceVideo ? sourceVideo.durationSec ?? null : null,
        combinedMaxSec: lengthContract.combinedMaxSec,
        label: lengthContract.label,
    };
    const videoLength = resolveVideoDuration(lengthContract.spec, videoDuration, lengthCtx);
    const getValidDurations = (): number[] => {
        if (lengthContract.spec) return durationChoices(lengthContract.spec, lengthCtx);
        // Unknown contract (no schema): common lengths, sent as picked.
        return [5, 10, 15];
    };

    // Get valid aspect ratio options from selected model's inputSchema
    const getValidAspectRatios = (): string[] => {
        if (selectedModel?.inputSchema?.aspect_ratio?.values) {
            return selectedModel.inputSchema.aspect_ratio.values;
        }
        return ['16:9', '9:16', '1:1'];
    };

    const validDurations = getValidDurations();
    const validAspectRatios = getValidAspectRatios();

    const fileInputRef = useRef<HTMLInputElement>(null);
    const promptTextareaRef = useRef<HTMLTextAreaElement>(null);

    const currentImage = currentBatch[selectedIndex] || null;

    // Auto-correct duration and aspect ratio when model changes
    useEffect(() => {
        if (!selectedModel || mode !== 'video') return;
        // A new model starts on its own default when the old pick isn't one of its lengths.
        const spec = videoLengthContract(selectedModel).spec;
        if (spec && (spec.kind === 'set' || spec.kind === 'range')) {
            const cur = parseInt(videoDuration, 10);
            if (!durationChoices(spec).includes(cur)) setVideoDuration(String(spec.default));
        }
        const ratios = selectedModel.inputSchema?.aspect_ratio?.values;
        if (ratios?.length && !ratios.includes(aspectRatio)) {
            setAspectRatio(selectedModel.inputSchema?.aspect_ratio?.default ?? ratios[0]);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedModel]);

    // Auto-resize textarea
    const resizeTextarea = () => {
        const textarea = promptTextareaRef.current;
        if (textarea) {
            textarea.style.height = 'auto';
            const newHeight = Math.min(Math.max(textarea.scrollHeight, 44), 200); // min 44px, max 200px
            textarea.style.height = `${newHeight}px`;
        }
    };

    useEffect(() => {
        resizeTextarea();
    }, [prompt]);
    
    // Close frame menu when clicking outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (showFrameMenu) {
                const target = e.target as HTMLElement;
                // Check if click is outside the buttons AND outside the fixed menu
                if (!target.closest('.group\\/start') && !target.closest('.group\\/end') && !target.closest('[style*="z-index: 9999"]')) {
                    setShowFrameMenu(null);
                    setMenuPosition(null);
                }
            }
        };
        
        document.addEventListener('click', handleClickOutside);
        return () => document.removeEventListener('click', handleClickOutside);
    }, [showFrameMenu]);

    // ─────────────────────────────────────────────────────────────
    // Update mode when initialMode changes
    // ─────────────────────────────────────────────────────────────
    useEffect(() => {
        setMode(initialMode);
        // Clear skin comparison when switching away
        if (initialMode !== 'skin-enhance') {
            setSkinBeforeImage(null);
            setSkinAfterImage(null);
        }
    }, [initialMode]);

    // ─────────────────────────────────────────────────────────────
    // Load Models
    // ─────────────────────────────────────────────────────────────
    useEffect(() => {
        const loadModels = async () => {
            try {
                const type = (mode === 'video' || mode === 'motion') ? 'video' : 'image';
                const res = await fetch(`/api/models?type=${type}`);
                if (res.ok) {
                    const data = await res.json();
                    setAvailableModels(data.models || []);
                    
                    // Try to restore saved model first
                    const saved = loadSavedSettings(userId || undefined);
                    let targetModel = null;
                    // Only listed when this server can reach ComfyUI, so it's safe to prefer.
                    const localModel = data.models?.find((m: Model) => isLocalProvider(m.provider));

                    if (saved?.selectedModelId) {
                        targetModel = data.models?.find((m: Model) => m.modelId === saved.selectedModelId);
                        // A saved stock default is just the earlier auto-pick, not a real choice — prefer the local GPU model.
                        if (targetModel?.isDefault && localModel) targetModel = localModel;
                    }

                    // Fall back to default if saved model not found
                    if (!targetModel) {
                        targetModel = localModel || data.models?.find((m: Model) => m.isDefault) || data.models?.[0];
                    }
                    
                    if (targetModel) {
                        setSelectedModel(targetModel);
                        // Set default duration from model's inputSchema only if not already set
                        const modelDefaultDuration = targetModel.inputSchema?.duration?.default;
                        if (modelDefaultDuration && !saved?.videoDuration) {
                            setVideoDuration(String(modelDefaultDuration));
                        }
                    }
                }
            } catch (e) {
                console.error('Failed to load models:', e);
            }
        };
        loadModels();
    }, [mode, userId]);

    // ─────────────────────────────────────────────────────────────
    // Update videoDuration when model changes (if current duration is invalid)
    // ─────────────────────────────────────────────────────────────
    // (Model-change length correction lives in the effect above — one rule, from the real contract.)

    // ─────────────────────────────────────────────────────────────
    // Auto-generate on first run (after model loads)
    // ─────────────────────────────────────────────────────────────
    const autoGenTriggered = useRef(false);
    useEffect(() => {
        if (autoGenerate && !autoGenTriggered.current && selectedModel && prompt.trim() && !isGenerating && userId) {
            autoGenTriggered.current = true;
            // Wait for Clerk session + models to be fully ready
            const timer = setTimeout(() => {
                try { handleGenerate(); } catch {}
            }, 3000);
            return () => clearTimeout(timer);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoGenerate, selectedModel, prompt, userId]);

    // ─────────────────────────────────────────────────────────────
    // Auto-clamp image quality when model changes
    // ─────────────────────────────────────────────────────────────
    const modelSupportedQualities = selectedModel?.supportedQualities || ['standard', 'hd', 'ultra'];
    useEffect(() => {
        if (selectedModel?.supportedQualities && !selectedModel.supportedQualities.includes(imageQuality)) {
            // Current quality not supported — pick the highest supported
            const best = selectedModel.supportedQualities[selectedModel.supportedQualities.length - 1];
            setImageQuality(best);
        }
    }, [selectedModel]);

    // ─────────────────────────────────────────────────────────────
    // Onboarding: track real user actions for step completion
    // Refs track "settled" state after initial load so that
    // auto-loading saved preferences doesn't count as user action.
    // ─────────────────────────────────────────────────────────────
    const onboardingReady = useRef(false);
    const prevModelRef = useRef<string | undefined>(undefined);
    const prevQualityRef = useRef<string | undefined>(undefined);
    const prevAspectRef = useRef<string | undefined>(undefined);
    const prevBatchRef = useRef<number | undefined>(undefined);
    const prevEnhanceRef = useRef<boolean | undefined>(undefined);
    const prevPromptLenRef = useRef<number | undefined>(undefined);

    // After initial load settles (~2s), snapshot current state as baseline
    useEffect(() => {
        const timer = setTimeout(() => {
            prevModelRef.current = selectedModel?.modelId;
            prevQualityRef.current = imageQuality;
            prevAspectRef.current = aspectRatio;
            prevBatchRef.current = batchSize;
            prevEnhanceRef.current = useEnhancement;
            prevPromptLenRef.current = prompt.length;
            onboardingReady.current = true;
        }, 2500);
        return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // Run once on mount

    // Model change (user picks a different model)
    useEffect(() => {
        if (!onboardingReady.current) return;
        if (selectedModel?.modelId && selectedModel.modelId !== prevModelRef.current) {
            prevModelRef.current = selectedModel.modelId;
            if (mode === 'video') {
                dispatchOnboardingComplete('video-creation', 'choose-video-model');
            } else {
                dispatchOnboardingComplete('image-generation', 'choose-model');
            }
        }
    }, [selectedModel, mode]);

    // Quality / aspect / batch change
    useEffect(() => {
        if (!onboardingReady.current) return;
        if (imageQuality !== prevQualityRef.current || aspectRatio !== prevAspectRef.current || batchSize !== prevBatchRef.current) {
            prevQualityRef.current = imageQuality;
            prevAspectRef.current = aspectRatio;
            prevBatchRef.current = batchSize;
            dispatchOnboardingComplete('image-generation', 'adjust-settings');
        }
    }, [imageQuality, aspectRatio, batchSize]);

    // Enhancement toggle ON
    useEffect(() => {
        if (!onboardingReady.current) return;
        if (useEnhancement && !prevEnhanceRef.current) {
            dispatchOnboardingComplete('image-generation', 'use-enhance');
        }
        prevEnhanceRef.current = useEnhancement;
    }, [useEnhancement]);

    // Prompt length >= 20
    useEffect(() => {
        if (!onboardingReady.current) return;
        if (prompt.length >= 20 && (prevPromptLenRef.current === undefined || prevPromptLenRef.current < 20)) {
            dispatchOnboardingComplete('image-generation', 'write-prompt');
        }
        prevPromptLenRef.current = prompt.length;
    }, [prompt]);

    // ─────────────────────────────────────────────────────────────
    // Error formatting helpers
    // ─────────────────────────────────────────────────────────────
    const friendlyErrorMessage = (raw: string): string => {
        // Safety refusals from our backend are prefixed so we can show an
        // Auto-adjust action alongside a specific message.
        if (raw.includes('SAFETY_REFUSAL')) {
            return 'This prompt may contain sensitive content — the model declined to generate it. Try rephrasing, or tap "Auto-adjust with AI" to rewrite it automatically.';
        }
        // Higgsfield job/source messages are already user-facing and carry the
        // request id for support — the keyword rules below (e.g. "500"/"429"
        // inside a request id) would wrongly rewrite them.
        if (/^Higgsfield (couldn't|declined)/.test(raw) || /^Your source (image|video) isn't publicly reachable/.test(raw)) {
            return raw;
        }
        // Motion-model input limits from the catalog (video-input.ts / motion route) are already specific.
        if (/^(Video is too (short|long|large)|This model (takes|needs|doesn't)|Resolution must be|.+ takes up to \d+ character image)/.test(raw)) {
            return raw;
        }
        // Try to parse JSON error objects from API responses
        try {
            const jsonMatch = raw.match(/\{[^{}]*"(?:code|message)"[^{}]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                const code = parsed.code;
                const msg = parsed.message || '';

                // Video duration errors
                if (code === 1201 || msg.includes('duration must not exceed')) {
                    const maxSeconds = msg.match(/(\d+)\s*seconds/)?.[1] || '10';
                    return `Video too long for this mode. Please reduce the duration to ${maxSeconds} seconds or less.`;
                }
                // Content moderation
                if (code === 1301 || code === 1302 || msg.includes('content moderation') || msg.includes('violat')) {
                    return 'Your content was flagged by the safety filter. Please adjust your prompt or image and try again.';
                }
                // Invalid input
                if (code === 1101 || msg.includes('invalid') && msg.includes('image')) {
                    return 'The input image is not supported. Try a different image (JPG or PNG, under 10MB).';
                }
                // Resolution/size errors
                if (msg.includes('resolution') || msg.includes('too large') || msg.includes('too small')) {
                    return 'Image size is not supported. Try resizing your image before uploading.';
                }
                // Quota/billing
                if (code === 1401 || msg.includes('quota') || msg.includes('billing')) {
                    return 'The AI service quota has been reached. Please try again later.';
                }
                // Model busy / overloaded
                if (code === 1501 || msg.includes('overloaded') || msg.includes('capacity')) {
                    return 'This AI model is currently overloaded. Please wait a moment or try a different model.';
                }
                // Use the cleaned message if it's short enough
                if (msg && msg.length < 120) {
                    return msg.charAt(0).toUpperCase() + msg.slice(1);
                }
            }
        } catch { /* not JSON, continue to string matching */ }

        const lower = raw.toLowerCase();

        // ── Content moderation / safety (Replicate, Seedance, Flux, etc.) ──
        if (lower.includes('flagged as sensitive') || lower.includes('content moderation') ||
            lower.includes('safety filter') || lower.includes('content policy') ||
            lower.includes('nsfw') || lower.includes('blocked') ||
            lower.includes('safety system') || lower.includes('violat')) {
            return 'Your prompt or image was flagged by the AI safety filter. Try rephrasing your prompt — remove any references to real people, violence, or sensitive content.';
        }

        // ── Replicate prediction failures ──
        if (lower.includes('prediction failed') || lower.includes('modelerror')) {
            if (lower.includes('sensitive') || lower.includes('flagged'))
                return 'Your prompt or image was flagged by the AI safety filter. Try rephrasing your prompt — remove any references to real people, violence, or sensitive content.';
            if (lower.includes('out of memory') || lower.includes('oom'))
                return 'The AI model ran out of memory. Try a lower resolution or simpler prompt.';
            if (lower.includes('timeout') || lower.includes('timed out'))
                return 'Generation took too long. Try a simpler prompt or shorter video duration.';
            return 'The AI model encountered an error. Try a different prompt or switch to another model.';
        }

        // ── Image/input size errors ──
        if (lower.includes('too large') || lower.includes('file size') || lower.includes('exceeds') ||
            lower.includes('image dimensions') || lower.includes('max size') || lower.includes('payload too large')) {
            return 'Your image is too large. Please resize it to under 10MB (recommended: under 4096px on each side).';
        }
        if (lower.includes('too small') || lower.includes('minimum')) {
            return 'Your image is too small. Try a higher resolution image (at least 256x256).';
        }
        if (lower.includes('invalid image') || lower.includes('unsupported format') || lower.includes('corrupt')) {
            return 'The image format is not supported. Please use a JPG or PNG file.';
        }

        // ── Prompt length errors ──
        if (lower.includes('prompt') && (lower.includes('too long') || lower.includes('exceeds') || lower.includes('maximum'))) {
            return 'Your prompt is too long for this model. Try shortening it to under 500 characters.';
        }
        if (lower.includes('prompt') && (lower.includes('empty') || lower.includes('required'))) {
            return 'Please enter a prompt describing what you want to generate.';
        }

        // ── Duration / aspect ratio validation ──
        if (lower.includes('duration must be') || lower.includes('invalid duration')) {
            const match = raw.match(/one of the following:\s*([\d,\s]+)/);
            const valid = match ? match[1].trim() : '';
            return valid
                ? `Invalid video duration. This model supports: ${valid} seconds.`
                : 'Invalid video duration for this model. Try a different length.';
        }
        if (lower.includes('aspect_ratio') || lower.includes('aspect ratio')) {
            return 'This aspect ratio is not supported by the selected model. Try a different ratio.';
        }

        // ── Error code patterns (e.g. "Error code 1201: ...") ──
        if (lower.includes('error code')) {
            if (lower.includes('duration')) return 'Video too long for this mode. Please reduce the duration.';
            if (lower.includes('moderation') || lower.includes('safety')) return 'Content flagged by safety filter. Please adjust and try again.';
            if (lower.includes('resolution') || lower.includes('size')) return 'Image size not supported. Try a different resolution.';
            return 'The AI service returned an error. Please try different settings or another model.';
        }

        // ── Rate limiting ──
        if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many')) {
            return 'The AI service is busy right now. Please wait a moment and try again.';
        }

        // ── Timeouts ──
        if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('aborted')) {
            return 'Generation took too long. Try a simpler prompt or a different model.';
        }

        // ── No output ──
        if (lower.includes('no image generated') || lower.includes('no output')) {
            return 'The model couldn\'t generate an image. Try a different prompt or switch models.';
        }

        // ── Infrastructure errors ──
        if (lower.includes('api key') || lower.includes('configuration')) {
            return 'Service temporarily unavailable. Please try again in a few minutes.';
        }
        if (lower.includes('network') || lower.includes('fetch failed')) {
            return 'Network error. Check your connection and try again.';
        }
        if (lower.includes('500') || lower.includes('internal server')) {
            return 'Something went wrong on our end. Please try again.';
        }
        if (lower.includes('ai service error:')) {
            return 'The AI service returned an error. Please try again or switch models.';
        }

        // ── Strip raw technical noise ──
        if (raw.includes('"request_id"') || raw.includes('"code":') || raw.includes('Prediction failed:')) {
            return 'The AI model encountered an error. Try a different prompt or switch to another model.';
        }
        // Strip "Prediction failed: Async prediction failed: ModelError: " prefix
        const cleaned = raw.replace(/^(Prediction failed:\s*)?(Async prediction failed:\s*)?(ModelError:\s*)?/i, '').trim();
        if (cleaned && cleaned.length < 150 && cleaned !== raw) {
            return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
        }
        return raw;
    };

    const formatBatchError = (batch: BatchResult): string => {
        if (batch.successCount === 0) {
            // Total failure — use the first error
            const raw = batch.errors[0] || 'Generation failed';
            return friendlyErrorMessage(raw);
        }
        // Partial failure
        return `${batch.successCount} of ${batch.successCount + batch.failCount} images generated. ${batch.failCount} failed — try again for the rest.`;
    };

    // ─────────────────────────────────────────────────────────────
    // Handlers
    // ─────────────────────────────────────────────────────────────
    const handleGenerate = async () => {
        // Require auth before generating
        if (!requireAuth('generate images')) return;
        
        if (!prompt.trim() && isPromptRequired) return;

        // HARD GATE (pure BYOK): no key for this job's provider → guided setup, no generation.
        if (!requireReady(jobModel)) return;

        setIsGenerating(true);
        setError(null);
        setSafetyRefusal(false);
        setEnhancedPromptDisplay(null);

        try {
            switch (mode) {
                case 'image':
                    await handleImageGeneration();
                    break;
                case 'edit':
                    await handleEditGeneration();
                    break;
                case 'video':
                    await handleVideoGeneration();
                    break;
                case 'motion':
                    await handleMotionGeneration();
                    break;
                case 'upscale':
                    await handleUpscaleGeneration();
                    break;
                case 'bgremove':
                    await handleBgRemoveGeneration();
                    break;
                case 'skin-enhance':
                    await handleSkinEnhanceGeneration();
                    break;
            }
        } catch (err: any) {
            const rawMsg = err?.message || 'Generation failed';
            if (err?.code === 'safety_refusal' || rawMsg.includes('SAFETY_REFUSAL')) {
                setSafetyRefusal(true);
            }
            // Local (ComfyUI) errors come from the user's own GPU — show them verbatim.
            setError(err?.local ? rawMsg : friendlyErrorMessage(rawMsg));
            return; // Don't fire onboarding events on error
        } finally {
            setIsGenerating(false);
            setLocalJob(null);
            localJobIdRef.current = null;
        }

        // Fire onboarding events on successful generation
        if (mode === 'image' || mode === 'edit') {
            dispatchOnboardingComplete('getting-started', 'first-generation');
        }
        if (mode === 'video') {
            dispatchOnboardingComplete('video-creation', 'generate-video');
        }
    };

    // Rewrite a safety-refused prompt with a text model and retry generation.
    const handleAutoAdjust = async () => {
        if (isAdjustingPrompt || isGenerating) return;
        const original = prompt.trim();
        if (!original) {
            setError('Nothing to adjust — the prompt is empty.');
            return;
        }
        setIsAdjustingPrompt(true);
        try {
            const rewritten = await adjustPromptForSafety(original);
            setPrompt(rewritten);
            setSafetyRefusal(false);
            setError(null);
            // Let React commit the new prompt before retrying
            setTimeout(() => { handleGenerate(); }, 50);
        } catch (err: any) {
            setError(friendlyErrorMessage(err?.message || 'Auto-adjust failed — try rewriting manually.'));
        } finally {
            setIsAdjustingPrompt(false);
        }
    };

    // ─────────────────────────────────────────────────────────────
    // Autopilot — let the side-panel agent fill the prompt and click generate
    // ─────────────────────────────────────────────────────────────
    useAutonomySubscribe(
        ['setPrompt', 'setAspectRatio', 'setQuality', 'setVideoDuration', 'setVideoQuality', 'selectModel', 'generate', 'clearReferences', 'focusPrompt', 'editFromHistory'],
        async ({ command, ack }) => {
            try {
                switch (command.kind) {
                    case 'setPrompt':
                        setPrompt((prev) => (command.append ? (prev ? `${prev}\n${command.prompt}` : command.prompt) : command.prompt));
                        ack(true);
                        autonomyBus.narrate({ message: `Typed prompt.`, tone: 'info' });
                        break;
                    case 'setAspectRatio':
                        setAspectRatio(command.aspectRatio);
                        ack(true);
                        break;
                    case 'setQuality':
                        setImageQuality(command.quality);
                        ack(true);
                        break;
                    case 'setVideoDuration':
                        setVideoDuration(command.seconds);
                        ack(true);
                        break;
                    case 'setVideoQuality':
                        setVideoQuality(command.quality as '720p' | '1080p');
                        ack(true);
                        break;
                    case 'selectModel':
                        // The model list is loaded from the server. If we find a match, select it.
                        const match = availableModels.find((m: any) => m.modelId === command.modelId);
                        if (match) {
                            setSelectedModel(match);
                            ack(true);
                        } else {
                            ack(false, `Model "${command.modelId}" not available on this surface`);
                        }
                        break;
                    case 'clearReferences':
                        setReferenceImages([]);
                        setSourceImage(null);
                        ack(true);
                        break;
                    case 'focusPrompt':
                        // Try to focus the visible textarea.
                        try {
                            const ta = document.querySelector('textarea[data-prompt-input]') as HTMLTextAreaElement | null;
                            ta?.focus();
                        } catch { /* noop */ }
                        ack(true);
                        break;
                    case 'generate':
                        if (!prompt.trim()) {
                            ack(false, 'Prompt is empty');
                            return;
                        }
                        autonomyBus.narrate({ message: 'Clicking Generate…', tone: 'info' });
                        // handleGenerate is the same handler the button calls.
                        await handleGenerate();
                        ack(true);
                        break;
                    case 'editFromHistory': {
                        // Switch to edit mode with the chosen history image as the
                        // source + any additional user-attached references.
                        setMode('edit');
                        setSourceImage(command.imageUrl);
                        const refs = [command.imageUrl, ...(command.additionalImages ?? [])].slice(0, MAX_REFERENCE_IMAGES);
                        setReferenceImages(refs);
                        if (command.prompt) setPrompt(command.prompt);
                        autonomyBus.narrate({
                            message: command.additionalImages?.length
                                ? `Loaded history image + ${command.additionalImages.length} reference${command.additionalImages.length === 1 ? '' : 's'}.`
                                : 'Loaded history image as source.',
                            tone: 'info',
                        });
                        ack(true);
                        break;
                    }
                }
            } catch (err) {
                ack(false, err instanceof Error ? err.message : 'command failed');
            }
        },
        'unified-studio',
    );

    const handleImageGeneration = async () => {
        let finalPrompt = prompt;

        // Inject camera angle description
        if (cameraAngleEnabled) {
            const camDesc = getCameraAnglePrompt(cameraRotation, cameraTilt, cameraZoom);
            finalPrompt = `Shot from a ${camDesc}. ${finalPrompt}`;
        }

        // Add character descriptions to prompt for consistency
        if (selectedCharacters.length > 0) {
            const characterDescriptions = selectedCharacters
                .map(c => `[Character "${c.name}": ${c.appearance || c.description}]`)
                .join(' ');
            finalPrompt = `${finalPrompt}\n\n${characterDescriptions}`;
        }
        
        // Prompt enhancement is a text job — it needs the user's own key, so it
        // is skipped on the free daily image allowance.
        if (useEnhancement && !onFreeAllowance) {
            finalPrompt = await enhancePrompt(finalPrompt);
            setEnhancedPromptDisplay(finalPrompt);
        }

        // Combine reference images with character reference images
        const allReferenceImages = [
            ...referenceImages,
            ...selectedCharacters.flatMap(c => getAllCharacterImageUrls(c))
        ];

        if (isLocalImage) {
            await handleLocalImageGeneration(finalPrompt, 'generate', allReferenceImages);
            return;
        }

        const batch = await generateImagesBatch(
            finalPrompt,
            batchSize,
            selectedModel?.modelId,
            aspectRatio,
            allReferenceImages.length > 0 ? allReferenceImages : undefined,
            undefined,
            imageQuality
        );

        const results: GeneratedImage[] = batch.urls
            .filter((url): url is string => url !== null)
            .map((url, index) => ({
                id: `gen-${Date.now()}-${index}`,
                url,
                prompt: finalPrompt,
                timestamp: Date.now(),
                type: 'generate' as const
            }));

        if (results.length > 0) {
            setSelectedIndex(0);
            setNewImageIds(results.map(r => r.id));
            results.forEach(img => onImageGenerated(img));
            setRefreshGridTrigger(prev => prev + 1);
            setTimeout(() => setNewImageIds([]), 3000);
        }

        // Show user-friendly error/warning for failures
        if (batch.failCount > 0) {
            const friendlyError = formatBatchError(batch);
            const hasSafetyRefusal = batch.errors.some(e => e.includes('SAFETY_REFUSAL'));
            if (batch.successCount === 0) {
                const err = new Error(friendlyError) as Error & { code?: string };
                if (hasSafetyRefusal) err.code = 'safety_refusal';
                throw err;
            } else {
                // Partial success — show warning and auto-dismiss
                setError(friendlyError);
                if (hasSafetyRefusal) setSafetyRefusal(true);
                setTimeout(() => setError(prev => prev === friendlyError ? null : prev), 8000);
            }
        }
    };

    const handleEditGeneration = async () => {
        if (!sourceImage && referenceImages.length === 0) {
            setError('Please select a source image to edit');
            return;
        }

        const imageToEdit = sourceImage || referenceImages[0];
        
        // Add character descriptions to edit prompt
        let editPrompt = prompt;
        if (selectedCharacters.length > 0) {
            const characterDescriptions = selectedCharacters
                .map(c => `[Character "${c.name}": ${c.appearance || c.description}]`)
                .join(' ');
            editPrompt = `${editPrompt}\n\n${characterDescriptions}`;
        }

        if (isLocalImage) {
            await handleLocalImageGeneration(editPrompt, 'edit', [imageToEdit, ...referenceImages]);
            return;
        }

        const url = await editImageWithPrompt(
            imageToEdit,
            'image/png',
            editPrompt,
            undefined,
            selectedModel?.modelId,
            aspectRatio
        );

        if (url) {
            const result: GeneratedImage = {
                id: `edit-${Date.now()}`,
                url,
                prompt,
                timestamp: Date.now(),
                type: 'edit' as const
            };
            // Don't block the grid - add directly with animation
            // setCurrentBatch([result]); // Removed
            setSelectedIndex(0);
            setNewImageIds([result.id]);
            onImageGenerated(result);
            setRefreshGridTrigger(prev => prev + 1);
            setTimeout(() => setNewImageIds([]), 3000);
        }
    };

    const handleVideoGeneration = async () => {
        // Add character descriptions to video prompt
        let videoPrompt = prompt;

        // Inject camera angle description
        if (cameraAngleEnabled) {
            const camDesc = getCameraAnglePrompt(cameraRotation, cameraTilt, cameraZoom);
            videoPrompt = `Shot from a ${camDesc}. ${videoPrompt}`;
        }
        if (selectedCharacters.length > 0) {
            const characterDescriptions = selectedCharacters
                .map(c => `[Character "${c.name}": ${c.appearance || c.description}]`)
                .join(' ');
            videoPrompt = `${videoPrompt}\n\n${characterDescriptions}`;
        }

        if (isLocalVideo && selectedModel) {
            await handleLocalVideoGeneration(videoPrompt, selectedModel.modelId);
            return;
        }

        // Get character reference image if available
        const characterRefImage = selectedCharacters.length > 0 
            ? getPrimaryImageUrl(selectedCharacters[0]) 
            : null;
        
        // Use video frame inputs, fallback to reference images or character ref
        const startImage = videoStartFrame || referenceImages[0] || characterRefImage || null;
        const endImage = videoEndFrame || null;
        
        // Validate: end frame requires start frame for most models
        if (endImage && !startImage) {
            throw new Error('End frame requires a start frame. Please add a start frame first.');
        }
        
        if (videoCapability?.mode === 'required' && !sourceVideo) {
            throw new Error('This model needs a source video — add one with the Video button.');
        }
        if (videoLength.impossible) throw new Error(videoLength.message ?? 'No clip length fits this model.');
        const res = await fetch('/api/video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                prompt: videoPrompt,
                modelId: selectedModel?.modelId,
                aspectRatio,
                duration: videoDuration,
                startImage,
                endImage,
                ...(videoCapability && sourceVideo
                    ? { videoUrl: sourceVideo.url, videoDurationSec: sourceVideo.durationSec, videoMimeType: sourceVideo.mimeType }
                    : {}),
            })
        });

        if (!res.ok) {
            const errorData = await res.json().catch(() => ({}));
            handleProviderSetupError(errorData, selectedModel?.name);
            throw new Error(errorData.detail || errorData.error || 'Video generation failed');
        }
        const data = await res.json();
        if (data.jobId) {
            // Durable job: the generating card tracks it (survives reloads); the
            // result lands in the feed when the provider finishes.
            trackProviderJob(data.jobId, { kind: 'video', label: selectedModel?.name ?? 'Video' });
        } else if (data.videoUrl) {
            setVideoUrl(data.videoUrl);
        }
    };

    /**
     * Local (FlyPic Desktop) motion swap: both inputs go to storage first (the
     * worker downloads public URLs), then POST /api/motion-transfer with the
     * bare model id + H3 params — the route queues a local 'motion-transfer' job.
     * The readiness gate in handleGenerate already sent offline users to the
     * "open FlyPic Desktop" panel.
     */
    const handleLocalMotionGeneration = async (local: NonNullable<typeof motionLocal>) => {
        const pickedImageUrl = !motionImageFile && motionCharacterImage && /^https:\/\//.test(motionCharacterImage) ? motionCharacterImage : null;
        if (!motionImageFile && !pickedImageUrl) {
            setError('Please add a reference image');
            setMotionActiveInput('image');
            return;
        }
        if (!motionVideoFile) {
            setError('Please add a driving video');
            setMotionActiveInput('video');
            return;
        }
        const videoProblem = validateVideoFile(motionSel.video, {
            type: motionVideoFile.type,
            name: motionVideoFile.name,
            size: motionVideoFile.size,
            durationSec: motionVideoDuration,
        });
        if (videoProblem) {
            setError(videoProblem);
            setMotionActiveInput('video');
            return;
        }
        if (motionImageFile && motionImageFile.size > motionSel.images.maxSizeMb * 1024 * 1024) {
            setError(`Reference image must be ${motionSel.images.maxSizeMb} MB or smaller.`);
            return;
        }

        setIsGenerating(true);
        setError(null);
        try {
            setIsCompressing(true);
            const ts = Date.now();
            let videoUrl: string;
            let imageUrl: string;
            try {
                const [vid, img] = await Promise.all([
                    upload(`motion-transfer/video-${ts}-${motionVideoFile.name}`, motionVideoFile, { access: 'public', handleUploadUrl: '/api/upload/token' }),
                    motionImageFile
                        ? upload(`motion-transfer/image-${ts}-${motionImageFile.name}`, motionImageFile, { access: 'public', handleUploadUrl: '/api/upload/token' })
                        : Promise.resolve({ url: pickedImageUrl! }),
                ]);
                videoUrl = vid.url;
                imageUrl = img.url;
            } catch (uploadErr: any) {
                console.error('[motion-transfer] local upload error:', uploadErr);
                throw new Error('Failed to upload files. Please try again.');
            } finally {
                setIsCompressing(false);
            }
            const form = localMotionForm(local, { imageUrls: [imageUrl], videoUrl, prompt, values: motionLocalParams });
            const res = await fetch('/api/motion-transfer', { method: 'POST', body: form });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (handleProviderSetupError(data, local.label)) return;
                throw new Error(data.error || data.message || `Request failed: ${res.status}`);
            }
            if (!data.jobId) throw new Error('No job id returned');
            trackProviderJob(data.jobId, { kind: 'motion-transfer', label: local.label });
        } catch (err: any) {
            console.error('Local motion transfer error:', err);
            setError(friendlyErrorMessage(err.message || 'Motion transfer failed'));
        } finally {
            setIsGenerating(false);
        }
    };

    // Local ComfyUI path: no credits; progress streams in over SSE.
    const handleLocalVideoGeneration = async (videoPrompt: string, modelId: string) => {
        setLocalJob(null);
        const request = await h3.buildRequest({
            prompt: videoPrompt,
            aspectRatio,
            durationSec: videoDuration,
            startFrame: videoStartFrame,
            endFrame: videoEndFrame,
        });
        const job = await runLocalGeneration({
            modelId,
            request,
            onUpdate: (j) => {
                if (localJobIdRef.current !== j.id) refreshLocalGpuStatus(); // GPU pill flips to "Rendering" right away
                localJobIdRef.current = j.id;
                setLocalJob(j);
                h3.rememberSeed(j.seed);
            },
        });
        showLocalResult(job);
    };

    /** Krea 2 / FLUX.2 Klein / SDXL on the local GPU — same gallery flow as the cloud image path. */
    const handleLocalImageGeneration = async (
        finalPrompt: string,
        type: 'generate' | 'edit',
        studioImages: (string | null | undefined)[],
    ) => {
        const modelId = selectedModel?.modelId;
        if (!modelId) return;
        setLocalJob(null);
        setLocalImageBadge(null);
        const request = await li.buildRequest({
            prompt: finalPrompt,
            aspectRatio,
            batchSize: type === 'edit' ? 1 : batchSize,
            studioImages,
        });
        const job = await runLocalGeneration({
            modelId,
            request,
            onUpdate: (j) => {
                if (localJobIdRef.current !== j.id) refreshLocalGpuStatus();
                localJobIdRef.current = j.id;
                setLocalJob(j);
                li.rememberSeed(j.seed);
            },
        });
        const urls = job.result?.images?.map(i => i.url) ?? (job.result ? [job.result.url] : []);
        const imageMs = job.renderMs ?? (job.finishedAt && job.startedAt ? job.finishedAt - job.startedAt : undefined);
        if (job.result && imageMs !== undefined) {
            setLocalImageBadge({ ms: imageMs, width: job.result.width, height: job.result.height, url: job.result.url, prompt: finalPrompt });
        }
        const now = Date.now();
        const results: GeneratedImage[] = urls.map((url, index) => ({
            id: `local-${now}-${index}`,
            url,
            prompt: finalPrompt,
            timestamp: now,
            type,
        }));
        if (results.length > 0) {
            setSelectedIndex(0);
            setNewImageIds(results.map(r => r.id));
            results.forEach(img => onImageGenerated(img));
            setRefreshGridTrigger(prev => prev + 1);
            setTimeout(() => setNewImageIds([]), 3000);
        }
    };

    const showLocalResult = (job: LocalJobView) => {
        if (!job.result) return;
        setImageAspectRatio(job.result.width / job.result.height);
        setVideoUrl(job.result.url);
        const ms = job.renderMs ?? (job.finishedAt && job.startedAt ? job.finishedAt - job.startedAt : undefined);
        setLocalRender(ms !== undefined ? {
            url: job.result.url, ms, width: job.result.width, height: job.result.height,
            frames: job.result.frames, prompt: job.summary.prompt,
        } : null);
        setRefreshGridTrigger(prev => prev + 1);
    };

    /** "Upscale to 4K" on the last local image: an upscale-only local job (Fast sharpen). */
    const handleUpscaleLocalImage = async () => {
        const src = localImageBadge;
        if (!src || isGenerating) return;
        setIsGenerating(true);
        setError(null);
        setLocalJob(null);
        setLocalImageBadge(null);
        try {
            const source = await uploadLocalUrl(src.url);
            const job = await runLocalGeneration({
                modelId: UPSCALE_IMAGE_MODEL_ID,
                request: {
                    source, width: src.width, height: src.height, prompt: src.prompt,
                    image: { target: '4k', method: 'sharpen', model: li.upscale.model },
                },
                onUpdate: (j) => {
                    if (localJobIdRef.current !== j.id) refreshLocalGpuStatus();
                    localJobIdRef.current = j.id;
                    setLocalJob(j);
                },
            });
            if (job.result) {
                const now = Date.now();
                const img: GeneratedImage = { id: `local-${now}-up`, url: job.result.url, prompt: src.prompt, timestamp: now, type: 'generate' };
                setSelectedIndex(0);
                setNewImageIds([img.id]);
                onImageGenerated(img);
                setRefreshGridTrigger(prev => prev + 1);
                setTimeout(() => setNewImageIds([]), 3000);
                const ms = job.renderMs ?? (job.finishedAt && job.startedAt ? job.finishedAt - job.startedAt : 0);
                setLocalImageBadge({ ms, width: job.result.width, height: job.result.height, url: job.result.url, prompt: src.prompt });
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Upscaling failed');
        } finally {
            setIsGenerating(false);
            setLocalJob(null);
            localJobIdRef.current = null;
        }
    };

    /** "Upscale to 4K" on a finished local video: a new upscale-only local job (keeps the soundtrack). */
    const handleUpscaleLocalVideo = async () => {
        const src = localRender;
        if (!src || isGenerating) return;
        setIsGenerating(true);
        setError(null);
        setLocalJob(null);
        setVideoUrl(null);
        try {
            const source = await uploadLocalUrl(src.url);
            const job = await runLocalGeneration({
                modelId: UPSCALE_VIDEO_MODEL_ID,
                request: {
                    source, width: src.width, height: src.height, frames: src.frames, prompt: src.prompt,
                    video: { target: '4k', method: h3.videoUpscale.method },
                },
                onUpdate: (j) => {
                    if (localJobIdRef.current !== j.id) refreshLocalGpuStatus();
                    localJobIdRef.current = j.id;
                    setLocalJob(j);
                },
            });
            showLocalResult(job);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Upscaling failed');
            setVideoUrl(src.url);
        } finally {
            setIsGenerating(false);
            setLocalJob(null);
            localJobIdRef.current = null;
        }
    };

    // A reload mid-render: pick our running local job back up (the GPU status
    // poller reports it) so the progress card, timer and result come back.
    const gpuStatus = useLocalGpuStatus();
    const activeGpuJob = gpuStatus.status?.job;
    const resumedJobRef = useRef<string | null>(null);
    useEffect(() => {
        const jobId = activeGpuJob?.mine ? activeGpuJob.id : undefined;
        if (!jobId || !isLocalVideo || isGenerating || localJobIdRef.current || resumedJobRef.current === jobId) return;
        resumedJobRef.current = jobId;
        localJobIdRef.current = jobId;
        // Deferred: state updates belong to the job stream, not this effect's render pass.
        void Promise.resolve().then(async () => {
            // Seed the card with the live snapshot so it opens on the real stage and timer.
            const snap = await fetch(`/api/generate/local/${jobId}`, { cache: 'no-store' })
                .then(r => (r.ok ? r.json() as Promise<{ job?: LocalJobView }> : null))
                .catch(() => null);
            if (snap?.job) setLocalJob(snap.job);
            setIsGenerating(true);
            setError(null);
            try {
                showLocalResult(await followLocalJob(jobId, (j) => {
                    setLocalJob(j);
                    h3.rememberSeed(j.seed);
                }));
            } catch (err) {
                setError(err instanceof Error ? err.message : 'Local generation failed');
            } finally {
                setIsGenerating(false);
                setLocalJob(null);
                localJobIdRef.current = null;
            }
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- showLocalResult/h3 are stable enough; re-run only on job/gate changes
    }, [activeGpuJob?.id, activeGpuJob?.mine, isLocalVideo, isGenerating]);

    const handleCancelLocal = () => {
        if (localJobIdRef.current) void cancelLocalJob(localJobIdRef.current);
    };

    const insertPromptTag = (tag: string) => {
        setPrompt(p => `${p}${p && !/\s$/.test(p) ? ' ' : ''}${tag} `);
        promptTextareaRef.current?.focus();
    };

    const handleMotionGeneration = async () => {
        if (motionLocal) return handleLocalMotionGeneration(motionLocal);
        const model = motionModel;
        // A character picked from history has a public URL but no File.
        const pickedImageUrl = !motionImageFile && motionCharacterImage && /^https:\/\//.test(motionCharacterImage) ? motionCharacterImage : null;
        // Validation
        if (!motionImageFile && !pickedImageUrl) {
            setError('Please upload a character image');
            setMotionActiveInput('image');
            return;
        }

        if (!motionVideoFile) {
            setError('Please upload a motion video');
            setMotionActiveInput('video');
            return;
        }

        if (motionEstimate && !motionEstimate.canProceed) {
            setError(motionEstimate.blockReason || 'Cannot proceed with generation');
            return;
        }

        // The picked model's documented video limits (format / size / length).
        const videoProblem = validateVideoFile(model.video, {
            type: motionVideoFile.type,
            name: motionVideoFile.name,
            size: motionVideoFile.size,
            durationSec: motionVideoDuration,
        });
        if (videoProblem) {
            setError(videoProblem);
            setMotionActiveInput('video');
            return;
        }

        setIsGenerating(true);
        setError(null);

        try {
            const maxImageSize = model.images.maxSizeMb * 1024 * 1024;
            if (motionImageFile && motionImageFile.size > maxImageSize) {
                throw new Error(`Image file is too large (${(motionImageFile.size / (1024 * 1024)).toFixed(1)}MB). Maximum ${model.images.maxSizeMb}MB allowed.`);
            }

            // For large files: upload directly to Vercel Blob (client-side) to bypass API body limit
            // This preserves original video metadata (duration, codec) that Kling needs.
            // Higgsfield models always take public URLs, so they always upload first.
            const blobThreshold = 4 * 1024 * 1024;
            const isLarge = motionVideoFile.size > blobThreshold;
            const needsBlobUpload = model.provider === 'higgsfield' || isLarge;

            let videoUrl: string | undefined;
            let imageUrl: string | undefined = pickedImageUrl ?? undefined;

            if (needsBlobUpload) {
                if (isLarge) {
                    // Show upload confirmation
                    setIsGenerating(false);
                    const proceed = await new Promise<boolean>(resolve => {
                        compressResolveRef.current = resolve;
                        setShowCompressModal(true);
                    });
                    setShowCompressModal(false);
                    compressResolveRef.current = null;
                    if (!proceed) return;
                    setIsGenerating(true);
                }

                setIsCompressing(true);
                console.log('[motion-transfer] Uploading files directly to blob...');

                try {
                    const ts = Date.now();
                    const [vidBlob, imgBlob] = await Promise.all([
                        upload(`motion-transfer/video-${ts}-${motionVideoFile.name}`, motionVideoFile, {
                            access: 'public',
                            handleUploadUrl: '/api/upload/token',
                        }),
                        motionImageFile
                            ? upload(`motion-transfer/image-${ts}-${motionImageFile.name}`, motionImageFile, {
                                access: 'public',
                                handleUploadUrl: '/api/upload/token',
                            })
                            : Promise.resolve({ url: imageUrl! }),
                    ]);
                    videoUrl = vidBlob.url;
                    imageUrl = imgBlob.url;
                    console.log('[motion-transfer] Uploaded to blob:', { videoUrl, imageUrl });
                } catch (uploadErr: any) {
                    console.error('[motion-transfer] Blob upload error:', uploadErr);
                    throw new Error('Failed to upload files. Please try again.');
                } finally {
                    setIsCompressing(false);
                }
            }

            const outLen = motionLength(model, { sourceSec: motionVideoDuration, requestedSec: motionOutputSec });
            if (outLen.impossible) throw new Error(outLen.message ?? 'The motion video is too long for this model.');
            const formData = new FormData();
            formData.append('model', model.key);
            if (imageUrl) {
                formData.append('imageUrl', imageUrl);
            } else if (motionImageFile) {
                formData.append('image', motionImageFile);
            }
            if (videoUrl) {
                formData.append('videoUrl', videoUrl);
            } else {
                formData.append('video', motionVideoFile);
            }
            if (model.resolutions.length) formData.append('resolution', motionResolution);
            // Source length (the server re-reads it from the file); the output
            // length only for reference-guided models — motion control follows the source.
            if (motionVideoDuration) formData.append('videoDurationSec', String(motionVideoDuration));
            if (motionOutputSec != null && model.length.kind !== 'source') formData.append('outputSec', String(motionOutputSec));

            if (prompt.trim()) {
                formData.append('prompt', prompt.trim());
            }

            console.log('[motion-transfer] Sending request:', {
                model: model.key,
                imageFile: motionImageFile?.name ?? imageUrl,
                videoFile: motionVideoFile.name,
                size: (motionVideoFile.size / (1024 * 1024)).toFixed(1) + 'MB',
                viaBlobStorage: needsBlobUpload,
            });

            const res = await fetch('/api/motion-transfer', {
                method: 'POST',
                body: formData,
            });

            let data: any;
            try { data = await res.json(); } catch {
                throw new Error(res.status === 413 ? 'Files too large.' : `Request failed (${res.status}).`);
            }
            if (!res.ok) {
                if (handleProviderSetupError(data, model.label) || handleFeatureLocked(data)) return;
                throw new Error(data.detail || data.error || `Request failed: ${res.status}`);
            }

            // Durable job (every motion model): the generating card polls it
            // until done (no client give-up; survives reloads) and the result
            // lands in the feed.
            if (data.jobId) {
                trackProviderJob(data.jobId, { kind: 'motion-transfer', label: model.label });
            } else if (data.videoUrl) {
                setVideoUrl(data.videoUrl);
            } else {
                throw new Error('No job id returned');
            }
        } catch (err: any) {
            console.error('Motion transfer error:', err);
            setError(friendlyErrorMessage(err.message || 'Motion transfer failed'));
        } finally {
            setIsGenerating(false);
        }
    };

    // Motion transfer handlers
    const handleMotionImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        
        // Validate file type
        if (!file.type.startsWith('image/')) {
            setError(`Invalid file type: ${file.type}. Please upload an image.`);
            return;
        }

        // Validate file size (max 10MB for images)
        const maxSize = 10 * 1024 * 1024; // 10MB
        if (file.size > maxSize) {
            setError(`Image file too large (${(file.size / (1024 * 1024)).toFixed(1)}MB). Maximum allowed: 10MB.`);
            return;
        }

        setMotionImageFile(file);
        const reader = new FileReader();
        reader.onload = (event) => {
            setMotionCharacterImage(event.target?.result as string);
        };
        reader.readAsDataURL(file);
        setError(null);
        setMotionActiveInput(null);
    };

    const handleMotionVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Validate file type
        if (!file.type.startsWith('video/')) {
            setError(`Invalid file type: ${file.type}. Please upload a video.`);
            return;
        }

        // Validate file size (max 400MB for videos - under the 500MB server limit)
        const maxSize = 400 * 1024 * 1024; // 400MB
        if (file.size > maxSize) {
            setError(`Video file too large (${(file.size / (1024 * 1024)).toFixed(1)}MB). Maximum allowed: 400MB. Try compressing your video or using a shorter clip.`);
            return;
        }

        setMotionVideoFile(file);
        // Read the length now (the preview's onLoadedMetadata only fires while the input modal is open).
        setMotionVideoDuration(null);
        const durationUrl = URL.createObjectURL(file);
        void readVideoDuration(durationUrl).then((d) => {
            URL.revokeObjectURL(durationUrl);
            if (d && d > 0) setMotionVideoDuration(Math.round(d));
        });
        const reader = new FileReader();
        reader.onload = (event) => {
            setMotionVideoPreview(event.target?.result as string);
        };
        reader.readAsDataURL(file);
        setError(null);
        setMotionActiveInput(null);
    };

    const handleMotionVideoLoad = (e: React.SyntheticEvent<HTMLVideoElement>) => {
        const duration = e.currentTarget.duration;
        if (!isNaN(duration) && duration > 0) {
            setMotionVideoDuration(Math.round(duration));
        }
    };

    const clearMotionImage = () => {
        setMotionCharacterImage(null);
        setMotionImageFile(null);
    };

    const clearMotionVideo = () => {
        setMotionVideoPreview(null);
        setMotionVideoFile(null);
        setMotionVideoDuration(null);
        setMotionEstimate(null);
    };

    // Handle upscale generation
    const handleUpscaleGeneration = async () => {
        const imageToUpscale = sourceImage || referenceImages[0];
        if (!imageToUpscale) {
            setError('Please select an image to upscale');
            return;
        }

        setIsGenerating(true);
        setError(null);

        try {
            const res = await fetch('/api/upscale', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    imageUrl: imageToUpscale,
                    scale: '2x',
                }),
            });

            let data: any;
            try { data = await res.json(); } catch {
                throw new Error(res.status === 413 ? 'Image too large. Try a smaller file.' : `Upscale failed (${res.status}). Please try again.`);
            }

            if (!res.ok) {
                handleProviderSetupError(data, 'Upscale');
                throw new Error(data.detail || data.error || 'Upscale failed');
            }

            const result: GeneratedImage = {
                id: `upscale-${Date.now()}`,
                url: data.url,
                prompt: 'Upscaled 2x',
                timestamp: Date.now(),
                type: 'image',
            };

            setCurrentBatch([result]);
            setSelectedIndex(0);
            onImageGenerated(result);
            
            // Track new image IDs for animated entry in grid
            setNewImageIds([result.id]);
            setRefreshGridTrigger(prev => prev + 1);
            setTimeout(() => setNewImageIds([]), 3000);
        } catch (err: any) {
            console.error('Upscale error:', err);
            setError(friendlyErrorMessage(err.message || 'Upscale failed'));
        } finally {
            setIsGenerating(false);
        }
    };

    // Handle bg remove generation
    const handleBgRemoveGeneration = async () => {
        const imageToProcess = sourceImage || referenceImages[0];
        if (!imageToProcess) {
            setError('Please select an image to remove background');
            return;
        }

        setIsGenerating(true);
        setError(null);

        try {
            const res = await fetch('/api/bg-remove', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    imageUrl: imageToProcess,
                }),
            });

            let data: any;
            try { data = await res.json(); } catch {
                throw new Error(`Background removal failed (${res.status}). Please try again.`);
            }

            if (!res.ok) {
                handleProviderSetupError(data, 'Background removal');
                throw new Error(data.detail || data.error || 'Background removal failed');
            }

            const result: GeneratedImage = {
                id: `bgremove-${Date.now()}`,
                url: data.url,
                prompt: 'Background removed',
                timestamp: Date.now(),
                type: 'image',
            };

            setCurrentBatch([result]);
            setSelectedIndex(0);
            onImageGenerated(result);
            
            // Track new image IDs for animated entry in grid
            setNewImageIds([result.id]);
            setRefreshGridTrigger(prev => prev + 1);
            setTimeout(() => setNewImageIds([]), 3000);
        } catch (err: any) {
            console.error('BG Remove error:', err);
            setError(friendlyErrorMessage(err.message || 'Background removal failed'));
        } finally {
            setIsGenerating(false);
        }
    };

    const handleSkinEnhanceGeneration = async () => {
        const imageToProcess = sourceImage || referenceImages[0];
        if (!imageToProcess) {
            setError('Please select an image to enhance');
            return;
        }

        setIsGenerating(true);
        setError(null);
        // Clear previous comparison
        setSkinAfterImage(null);

        try {
            // Fetch system prompt from DB (admin-editable), fallback to default
            let skinPrompt = 'Ultra-realistic skin refinement applied to INPUT_IMAGE, preserve exact identity with no alteration to facial structure, proportions, expression, pose, camera angle, framing, outfit, or environment, enhance only the skin to appear naturally photographic, sharp, clean, realistic, no distortions';
            try {
                const res = await fetch('/api/admin/system-prompts');
                if (res.ok) {
                    const data = await res.json();
                    const dbPrompt = data?.prompts?.find((p: any) => p.name === 'skin-enhancement');
                    if (dbPrompt?.content) skinPrompt = dbPrompt.content;
                }
            } catch { /* use default */ }

            const resultUrl = await generateSkinEnhancement(
                imageToProcess,
                skinPrompt,
                'google/gemini-3-pro-image-preview',
                'hd'
            );

            const result: GeneratedImage = {
                id: `skin-${Date.now()}`,
                url: resultUrl,
                prompt: 'Skin enhanced',
                timestamp: Date.now(),
                type: 'edit',
            };

            // Show before/after comparison
            setSkinBeforeImage(imageToProcess);
            setSkinAfterImage(resultUrl);
            setSkinSliderPos(50);

            // Also add to grid
            onImageGenerated(result);
            setNewImageIds([result.id]);
            setRefreshGridTrigger(prev => prev + 1);
            setTimeout(() => setNewImageIds([]), 3000);
        } catch (err: any) {
            console.error('Skin enhance error:', err);
            const rawMsg = err?.message || 'Skin enhancement failed';
            if (err?.code === 'safety_refusal' || rawMsg.includes('SAFETY_REFUSAL')) {
                setSafetyRefusal(true);
            }
            setError(friendlyErrorMessage(rawMsg));
        } finally {
            setIsGenerating(false);
        }
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const remainingSlots = MAX_REFERENCE_IMAGES - referenceImages.length;
        if (remainingSlots <= 0) {
            setError(`Maximum ${MAX_REFERENCE_IMAGES} reference images allowed`);
            e.target.value = '';
            return;
        }

        const filesToProcess = Array.from(files).slice(0, remainingSlots);

        try {
            const base64Promises = filesToProcess.map(file => fileToBase64(file));
            const base64Images = await Promise.all(base64Promises);
            setReferenceImages(prev => [...prev, ...base64Images]);

            // Also set as source for edit mode
            if (mode === 'edit' && !sourceImage) {
                setSourceImage(base64Images[0]);
            }
        } catch (err) {
            setError("Failed to upload reference images");
        }
        e.target.value = '';
    };

    const removeReferenceImage = (index: number) => {
        setReferenceImages(prev => prev.filter((_, i) => i !== index));
    };

    const handleHistorySelect = (imageUrls: string[]) => {
        // Check if we're in motion mode - then set motion character image instead
        if (mode === 'motion') {
            if (imageUrls.length > 0) {
                fetch(imageUrls[0])
                    .then(res => res.blob())
                    .then(blob => {
                        const file = new File([blob], 'history-image.jpg', { type: blob.type || 'image/jpeg' });
                        setMotionImageFile(file);
                        const reader = new FileReader();
                        reader.onload = (event) => {
                            setMotionCharacterImage(event.target?.result as string);
                        };
                        reader.readAsDataURL(blob);
                    })
                    .catch(err => {
                        console.error('Failed to load image from history:', err);
                        setMotionCharacterImage(imageUrls[0]);
                    });
            }
            setShowHistorySelector(false);
            return;
        }
        
        // Default behavior - add to reference images
        const remainingSlots = MAX_REFERENCE_IMAGES - referenceImages.length;
        const imagesToAdd = imageUrls.slice(0, remainingSlots);
        setReferenceImages(prev => [...prev, ...imagesToAdd]);

        if (mode === 'edit' && !sourceImage && imagesToAdd.length > 0) {
            setSourceImage(imagesToAdd[0]);
        }

        setShowHistorySelector(false);
    };

    // Handle quick actions from PhotoViewer (use as start/end frame, motion, face swap)
    const handleQuickAction = (action: QuickAction) => {
        const { type, imageUrl, prompt: imagePrompt } = action;
        
        switch (type) {
            case 'start_frame':
                // Navigate to video mode with start frame set
                setMode('video');
                setVideoStartFrame(imageUrl);
                if (imagePrompt) setPrompt(imagePrompt);
                break;
                
            case 'end_frame':
                // Navigate to video mode with end frame set
                setMode('video');
                setVideoEndFrame(imageUrl);
                break;
                
            case 'motion_transfer':
                // Navigate to motion mode with source image
                setMode('motion');
                setSourceImage(imageUrl);
                setReferenceImages([imageUrl]);
                break;
                
            case 'face_swap':
                // Navigate to face swap page with image
                window.location.href = `/app?mode=faceswap&sourceImage=${encodeURIComponent(imageUrl)}`;
                break;
                
            case 'upscale':
                // Navigate to upscale mode with source image
                setMode('upscale');
                setSourceImage(imageUrl);
                setReferenceImages([imageUrl]);
                break;
                
            case 'bg_remove':
                // Navigate to bg remove mode with source image
                setMode('bgremove');
                setSourceImage(imageUrl);
                setReferenceImages([imageUrl]);
                break;

            case 'edit':
                // Navigate to edit mode with source image as reference
                setMode('edit');
                setSourceImage(imageUrl);
                setReferenceImages([imageUrl]);
                if (imagePrompt) setPrompt(imagePrompt);
                break;

            case 'skin_enhance':
                // Navigate to skin enhance mode with source image
                setMode('skin-enhance');
                setSourceImage(imageUrl);
                setReferenceImages([imageUrl]);
                break;
        }
        
        setViewerOpen(false);
    };

    // One-shot quick action handed in by the host (embedded library → studio).
    const initialActionApplied = useRef(false);
    useEffect(() => {
        if (!initialAction || initialActionApplied.current) return;
        initialActionApplied.current = true;
        handleQuickAction(initialAction);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialAction]);

    // Determine if current mode requires prompt input
    const isPromptRequired = mode !== 'motion' && mode !== 'upscale' && mode !== 'bgremove' && mode !== 'skin-enhance'
        && !(isLocalVideo && h3.mode === 'lipsync');

    // H3 modes that read the shared Start / End frame slots.
    const showStartFrameSlot = !isLocalVideo || ['t2v', 'i2v', 'fl2v', 'lipsync'].includes(h3.mode);
    const showEndFrameSlot = !isLocalVideo || ['t2v', 'i2v', 'fl2v'].includes(h3.mode);

    // Check if current mode uses reference as input (not as style reference)
    const isReferenceAsInput = mode === 'edit' || mode === 'upscale' || mode === 'bgremove' || mode === 'skin-enhance';

    // Handle frame selection from history
    const handleFrameSelect = (imageUrls: string[]) => {
        if (showFrameSelector === 'start' && imageUrls.length > 0) {
            setVideoStartFrame(imageUrls[0]);
        } else if (showFrameSelector === 'end' && imageUrls.length > 0) {
            setVideoEndFrame(imageUrls[0]);
        }
        setShowFrameSelector(null);
    };
    
    // Handle file upload for frames
    const handleFrameFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, frameType: 'start' | 'end') => {
        const file = e.target.files?.[0];
        if (!file) return;
        
        try {
            const base64 = await fileToBase64(file);
            if (frameType === 'start') {
                setVideoStartFrame(base64);
            } else {
                setVideoEndFrame(base64);
            }
        } catch (err) {
            console.error('Failed to process frame image:', err);
            setError('Failed to process image file');
        }
        
        // Reset input so same file can be selected again
        e.target.value = '';
        setShowFrameMenu(null);
    };

    const handleDownload = async () => {
        if (!currentImage?.url) return;
        try {
            const response = await fetch(currentImage.url);
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `flypic-${Date.now()}.png`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch {
            setError('Download failed');
        }
    };

    const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
        const img = e.currentTarget;
        setImageAspectRatio(img.naturalWidth / img.naturalHeight);
    };

    // Skin enhance slider drag handlers
    const handleSkinSliderMove = useCallback((clientX: number) => {
        if (!skinSliderRef.current) return;
        const rect = skinSliderRef.current.getBoundingClientRect();
        const pos = ((clientX - rect.left) / rect.width) * 100;
        setSkinSliderPos(Math.max(2, Math.min(98, pos)));
    }, []);

    useEffect(() => {
        if (!skinDragging) return;
        const onMove = (e: MouseEvent) => handleSkinSliderMove(e.clientX);
        const onTouchMove = (e: TouchEvent) => { e.preventDefault(); handleSkinSliderMove(e.touches[0].clientX); };
        const onUp = () => setSkinDragging(false);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('mouseup', onUp);
        window.addEventListener('touchend', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('mouseup', onUp);
            window.removeEventListener('touchend', onUp);
        };
    }, [skinDragging, handleSkinSliderMove]);

    const handleSkinDownload = async () => {
        if (!skinAfterImage) return;
        try {
            const response = await fetch(skinAfterImage);
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `skin-enhanced-${Date.now()}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch {
            window.open(skinAfterImage, '_blank');
        }
    };

    const getPlaceholder = () => {
        switch (mode) {
            case 'image': return 'Describe your imagination...';
            case 'video': return 'Describe your video scene...';
            case 'edit': return 'Describe the changes to make...';
            case 'motion': return 'Describe the motion style...';
        }
    };

    const getModeLabel = () => {
        switch (mode) {
            case 'image': return 'Image';
            case 'video': return 'Video';
            case 'edit': return 'Edit';
            case 'motion': return 'Motion';
        }
    };

    // ─────────────────────────────────────────────────────────────
    // Render
    // ─────────────────────────────────────────────────────────────
    return (
        <div className="h-full relative flex flex-col bg-transparent text-white">

            {/* Main Content Area */}
            <div 
                className="flex-1 flex flex-col items-center justify-between px-0 pt-3 sm:pt-6 pb-40 sm:pb-32 overflow-y-auto scrollbar-styled relative z-10"
                onClick={(e) => {
                    // Click on empty space to dismiss video preview
                    if (e.target === e.currentTarget && videoUrl) {
                        setVideoUrl(null);
                    }
                }}
            >
                <div 
                    className="flex-1 flex flex-col items-center justify-center text-center w-full"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && videoUrl) {
                            setVideoUrl(null);
                        }
                    }}
                >

                    {/* Skin Enhance Before/After Comparison */}
                    {skinBeforeImage && skinAfterImage && mode === 'skin-enhance' && (
                        <div className="w-full max-w-4xl mx-auto px-6 mb-6">
                            <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-3">
                                    <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Original</span>
                                    <span className="text-xs text-rose-400 font-semibold uppercase tracking-wider">Enhanced</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={handleSkinDownload}
                                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white transition-all border border-white/10"
                                    >
                                        <Download className="w-3.5 h-3.5" />
                                        Download
                                    </button>
                                    <button
                                        onClick={() => { setSkinBeforeImage(null); setSkinAfterImage(null); }}
                                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/5 text-neutral-400 hover:bg-white/10 hover:text-white transition-all border border-white/10"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                        Close
                                    </button>
                                </div>
                            </div>
                            <div
                                ref={skinSliderRef}
                                className="relative rounded-2xl overflow-hidden border-2 border-white/10 cursor-col-resize select-none shadow-2xl shadow-black/40"
                                onMouseDown={(e) => { e.preventDefault(); setSkinDragging(true); handleSkinSliderMove(e.clientX); }}
                                onTouchStart={(e) => { setSkinDragging(true); handleSkinSliderMove(e.touches[0].clientX); }}
                            >
                                {/* Original (before) — base layer */}
                                <img
                                    src={skinBeforeImage}
                                    alt="Original"
                                    className="w-full h-auto max-h-[65vh] object-contain block"
                                    draggable={false}
                                />
                                {/* Enhanced (after) — overlaid, revealed by slider from the right */}
                                <div
                                    className="absolute inset-0"
                                    style={{ clipPath: `inset(0 0 0 ${skinSliderPos}%)` }}
                                >
                                    <img
                                        src={skinAfterImage}
                                        alt="Enhanced"
                                        className="w-full h-full object-contain"
                                        draggable={false}
                                    />
                                </div>
                                {/* Slider line + handle */}
                                <div
                                    className="absolute top-0 bottom-0 z-10"
                                    style={{ left: `${skinSliderPos}%`, transform: 'translateX(-50%)' }}
                                >
                                    <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_10px_rgba(255,255,255,0.6)]" style={{ left: '50%', transform: 'translateX(-50%)' }} />
                                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 left-1/2 w-10 h-10 rounded-full bg-white shadow-lg shadow-black/40 flex items-center justify-center cursor-col-resize border-2 border-white/80">
                                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-neutral-600">
                                            <path d="M5 3L2 8L5 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                                            <path d="M11 3L14 8L11 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                                        </svg>
                                    </div>
                                </div>
                                {/* Labels */}
                                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-sm text-white text-xs font-bold z-20">
                                    Original
                                </div>
                                <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-rose-500/80 backdrop-blur-sm text-white text-xs font-bold z-20">
                                    Enhanced
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Long video / motion jobs: persistent generating cards bound to the job id */}
                    <ProviderJobCards
                        kinds={['video', 'motion-transfer']}
                        className="sticky top-2 z-50 self-center mb-3"
                        onCompleted={(job, startedHere) => {
                            setRefreshGridTrigger((t) => t + 1);
                            if (startedHere && job.resultUrl) setVideoUrl(job.resultUrl);
                        }}
                    />

                    {/* Video Display Only - Images go directly to grid */}
                    {videoUrl && (
                        <div
                            className="relative w-full max-w-3xl group max-w-5xl mx-auto px-6"
                            // Portrait results: cap the width so the player's height fits the viewport.
                            style={imageAspectRatio < 1 ? { maxWidth: `calc(${imageAspectRatio} * 62vh + 3rem)` } : undefined}
                        >
                            <StarBorder
                                as="div"
                                className="w-full h-full rounded-2xl overflow-hidden shadow-2xl relative backdrop-blur-2xl bg-white/[0.03]"
                                color="cyan"
                                speed="5s"
                                style={{
                                    aspectRatio: imageAspectRatio,
                                    boxShadow: '0 0 60px -20px rgba(168, 85, 247, 0.3)'
                                }}
                            >
                                <video
                                    src={videoUrl}
                                    controls
                                    autoPlay
                                    loop
                                    className="w-full h-full object-contain"
                                />
                                {localRender?.url === videoUrl && (
                                    <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
                                        <LocalRenderedBadge ms={localRender.ms} width={localRender.width} height={localRender.height} />
                                        {Math.max(localRender.width, localRender.height) < 3840 && (
                                            <button
                                                data-local-upscale-existing
                                                onClick={() => void handleUpscaleLocalVideo()}
                                                disabled={isGenerating}
                                                className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-lg backdrop-blur-xl bg-black/60 border border-cyan-400/30 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/20 hover:border-cyan-300/50 transition-all disabled:opacity-40"
                                                title={`Upscale this video to 4K on your GPU (${h3.videoUpscale.method === 'rtx' ? 'Fast · RTX Video Super Resolution' : 'Best · SeedVR2'}; change it in Quality → Upscale). Keeps the soundtrack.`}
                                            >
                                                <Maximize2 className="w-3 h-3" /> Upscale to 4K
                                            </button>
                                        )}
                                    </div>
                                )}
                            </StarBorder>
                        </div>
                    )}

                    {/* History Grid - Always visible, with loading overlay when generating */}
                    {!videoUrl && (
                        <div className="w-full h-full relative">
                            {/* Loading Overlay - floats on top of grid */}
                            {isGenerating && (isLocalJob || !!localJob) && (
                                <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
                                    <LocalProgressOverlay job={localJob} onCancel={localJob ? handleCancelLocal : undefined} />
                                </div>
                            )}
                            {!isGenerating && localImageBadge && isLocalImage && (
                                <div data-local-image-result className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 pointer-events-none max-w-[92vw] flex-wrap justify-center">
                                    <LocalRenderedBadge ms={localImageBadge.ms} width={localImageBadge.width} height={localImageBadge.height} />
                                    {Math.max(localImageBadge.width, localImageBadge.height) < 3840 && (
                                        <button
                                            data-local-upscale-existing-image
                                            onClick={() => void handleUpscaleLocalImage()}
                                            className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-lg backdrop-blur-xl bg-black/60 border border-cyan-400/30 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/20 hover:border-cyan-300/50 transition-all"
                                            title={`Upscale this image to 4K on your GPU (Fast sharpen · ${li.upscale.model === 'realesrgan' ? 'RealESRGAN x4plus' : '4x-UltraSharp'})`}
                                        >
                                            <Maximize2 className="w-3 h-3" /> Upscale to 4K
                                        </button>
                                    )}
                                    <button
                                        onClick={() => setLocalImageBadge(null)}
                                        className="pointer-events-auto p-1 rounded-md bg-black/50 border border-white/10 text-white/50 hover:text-white"
                                        title="Dismiss"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </div>
                            )}
                            {isGenerating && !isLocalJob && (
                                <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
                                    <div className="flex items-center gap-4 px-6 py-4 rounded-2xl backdrop-blur-2xl bg-black/60 border border-white/10 shadow-2xl shadow-purple-500/20">
                                        <Loader2 className="w-6 h-6 text-purple-400 animate-spin" strokeWidth={2} />
                                        <div className="flex flex-col">
                                            <span className="text-white font-medium text-sm tracking-wide">
                                                {isCompressing ? 'Uploading video...' : mode === 'video' ? 'Rendering video...' : 'Generating...'}
                                            </span>
                                            <span className="text-purple-300/60 text-xs">
                                                {useEnhancement && !enhancedPromptDisplay ? 'Enhancing prompt' : 'Creating your image'}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}
                            
                            <HistoryMasonryPreview
                                refreshTrigger={refreshGridTrigger}
                                maxItems={24}
                                onUseAsReference={isGenerating ? undefined : (imageUrl) => {
                                    setReferenceImages(prev => {
                                        if (prev.length < MAX_REFERENCE_IMAGES) return [...prev, imageUrl];
                                        return prev;
                                    });
                                    if (mode === 'edit') setSourceImage(imageUrl);
                                }}
                                onUsePrompt={isGenerating ? undefined : (p) => setPrompt(p)}
                                onQuickAction={isGenerating ? undefined : handleQuickAction}
                                fullPage={true}
                                faded={false}
                                infiniteScroll={true}
                                zoomLevel={zoomLevel}
                                onZoomChange={setZoomLevel}
                                showZoomControl={!isGenerating}
                                showMediaFilter={true}
                                newImageIds={newImageIds}
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* ═══════════════════════════════════════════════════════════════════════════ */}
            {/* PREMIUM FLOATING DOCK - High-End Generation Controls */}
            {/* ═══════════════════════════════════════════════════════════════════════════ */}
            
            {/* Dark blur overlay when hovering dock */}
            <div 
                className={`fixed inset-0 bg-black/40 backdrop-blur-sm z-30 transition-all duration-500 ease-out pointer-events-none ${
                    isDockHovered ? 'opacity-100' : 'opacity-0'
                }`}
            />
            
            <div 
                className="absolute bottom-0 left-2 right-2 lg:left-5 lg:right-5 z-40 pb-1.5 lg:pb-3"
                onMouseEnter={() => setIsDockHovered(true)}
                onMouseLeave={() => setIsDockHovered(false)}
            >
                <div className="w-full max-w-6xl mx-auto space-y-1.5 lg:space-y-3">

                    {/* ─── Local (FlyPic Desktop) motion settings — H3 controls from the worker schema ─── */}
                    {mode === 'motion' && motionLocal && (
                        <div className="flex justify-center px-1 lg:px-0">
                            <LocalMotionControls
                                model={motionLocal}
                                clipSec={motionVideoDuration}
                                values={motionLocalParams}
                                onChange={(key, v) => setMotionLocalParams((p) => ({ ...p, [key]: v }))}
                                disabled={isGenerating}
                                defaultOpen={false}
                                className="w-full max-w-3xl"
                            />
                        </div>
                    )}
                    {/* ─── Local model controls (MiniMax H3) ─── */}
                    {isLocalVideo && (
                        <MiniMaxH3Panel
                            h3={h3}
                            theme={theme}
                            aspectRatio={aspectRatio}
                            durationSec={videoDuration}
                            hasStartFrame={!!videoStartFrame}
                            hasEndFrame={!!videoEndFrame}
                            disabled={isGenerating}
                            onInsertTag={insertPromptTag}
                        />
                    )}
                    {isLocalImage && (
                        <LocalImagePanel
                            li={li}
                            theme={theme}
                            aspectRatio={aspectRatio}
                            batchSize={batchSize}
                            disabled={isGenerating}
                            onAspectRatioChange={setAspectRatio}
                        />
                    )}

                    {/* ─── Mode-Specific Quick Actions ─── */}
                    <div className="flex justify-center px-1 lg:px-0">
                        <div className={`relative inline-flex items-center gap-1 lg:gap-2 p-1 lg:p-1.5 rounded-xl lg:rounded-2xl backdrop-blur-2xl shadow-xl overflow-x-auto scrollbar-none max-w-full ${
                            mode === 'motion'
                                ? 'bg-[linear-gradient(180deg,rgba(28,20,44,0.78),rgba(12,10,20,0.82))] border border-violet-300/[0.14] shadow-[0_12px_40px_-14px_rgba(124,58,237,0.35)]'
                                : 'bg-white/[0.04] border border-white/[0.06]'
                        }`}>
                            {mode === 'motion' && <span aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-violet-300/30 to-transparent" />}
                            {mode === 'image' && (
                                <>
                                    {['1:1', '16:9', '9:16', '4:3'].map((ratio) => (
                                        <button
                                            key={ratio}
                                            onClick={() => setAspectRatio(ratio)}
                                            className={`px-2 lg:px-3 py-1 lg:py-1.5 rounded-lg lg:rounded-xl text-[11px] lg:text-xs font-medium transition-all duration-200 ${
                                                aspectRatio === ratio
                                                    ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg`
                                                    : 'text-white/50 hover:text-white hover:bg-white/[0.08]'
                                            }`}
                                        >
                                            {ratio}
                                        </button>
                                    ))}
                                    <div className="w-px h-4 lg:h-5 bg-white/10 mx-0.5 lg:mx-1" />
                                    <button
                                        onClick={() => setShowHistorySelector(true)}
                                        className="px-2 lg:px-3 py-1 lg:py-1.5 rounded-lg lg:rounded-xl text-[11px] lg:text-xs font-medium text-white/50 hover:text-white hover:bg-white/[0.08] transition-all duration-200 flex items-center gap-1 lg:gap-1.5"
                                    >
                                        <ImageIcon className="w-3 lg:w-3.5 h-3 lg:h-3.5" />
                                        <span className="hidden sm:inline">Reference</span>
                                        <span className="sm:hidden">Ref</span>
                                    </button>
                                </>
                            )}
                            {mode === 'video' && (
                                <>
                                    {/* Hidden file inputs for frame uploads */}
                                    <input
                                        type="file"
                                        ref={startFrameInputRef}
                                        data-frame-input="start"
                                        onChange={(e) => handleFrameFileUpload(e, 'start')}
                                        accept="image/*"
                                        className="hidden"
                                    />
                                    <input
                                        type="file"
                                        ref={endFrameInputRef}
                                        data-frame-input="end"
                                        onChange={(e) => handleFrameFileUpload(e, 'end')}
                                        accept="image/*"
                                        className="hidden"
                                    />
                                    
                                    {/* Start Frame Input */}
                                    {showStartFrameSlot && (
                                    <div className="relative group/start">
                                        <button
                                            ref={startButtonRef}
                                            onClick={() => {
                                                if (showFrameMenu === 'start') {
                                                    setShowFrameMenu(null);
                                                    setMenuPosition(null);
                                                } else {
                                                    const rect = startButtonRef.current?.getBoundingClientRect();
                                                    if (rect) {
                                                        setMenuPosition({ top: rect.top - 8, left: rect.left });
                                                    }
                                                    setShowFrameMenu('start');
                                                }
                                            }}
                                            className={`flex items-center gap-2 px-2 py-1 rounded-xl transition-all duration-300 ${
                                                videoStartFrame 
                                                    ? 'bg-green-500/20 border border-green-500/30 hover:border-green-500/50' 
                                                    : 'bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] border-dashed'
                                            }`}
                                        >
                                            {videoStartFrame ? (
                                                <div className="relative w-8 h-8 rounded-lg overflow-hidden ring-2 ring-green-500/50">
                                                    <img src={videoStartFrame} alt="Start" className="w-full h-full object-cover" />
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                                                    <Play className="absolute bottom-0.5 right-0.5 w-3 h-3 text-green-400" />
                                                </div>
                                            ) : (
                                                <div className="w-8 h-8 rounded-lg bg-green-500/10 flex items-center justify-center">
                                                    <Play className="w-4 h-4 text-green-500/50" />
                                                </div>
                                            )}
                                            <span className={`text-[10px] font-medium uppercase tracking-wider ${videoStartFrame ? 'text-green-400' : 'text-white/40'}`}>
                                                Start
                                            </span>
                                        </button>
                                        {videoStartFrame && (
                                            <button 
                                                onClick={(e) => { e.stopPropagation(); setVideoStartFrame(null); }}
                                                className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 hover:bg-red-400 rounded-full flex items-center justify-center opacity-0 group-hover/start:opacity-100 transition-opacity z-20"
                                            >
                                                <X className="w-2.5 h-2.5 text-white" />
                                            </button>
                                        )}
                                    </div>
                                    )}

                                    {/* Arrow / Flow indicator */}
                                    {showStartFrameSlot && showEndFrameSlot && (
                                    <div className="flex items-center px-1">
                                        <div className={`w-8 h-0.5 rounded-full bg-gradient-to-r ${
                                            videoStartFrame && videoEndFrame 
                                                ? 'from-green-500 to-red-500' 
                                                : 'from-white/20 to-white/10'
                                        }`} />
                                        <div className={`w-0 h-0 border-t-[4px] border-t-transparent border-b-[4px] border-b-transparent border-l-[6px] ${
                                            videoEndFrame ? 'border-l-red-500' : 'border-l-white/20'
                                        }`} />
                                    </div>
                                    )}

                                    {/* End Frame Input */}
                                    {showEndFrameSlot && (
                                    <div className="relative group/end">
                                        <button
                                            ref={endButtonRef}
                                            onClick={() => {
                                                if (showFrameMenu === 'end') {
                                                    setShowFrameMenu(null);
                                                    setMenuPosition(null);
                                                } else {
                                                    const rect = endButtonRef.current?.getBoundingClientRect();
                                                    if (rect) {
                                                        setMenuPosition({ top: rect.top - 8, left: rect.left });
                                                    }
                                                    setShowFrameMenu('end');
                                                }
                                            }}
                                            className={`flex items-center gap-2 px-2 py-1 rounded-xl transition-all duration-300 ${
                                                videoEndFrame 
                                                    ? 'bg-red-500/20 border border-red-500/30 hover:border-red-500/50' 
                                                    : 'bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] border-dashed'
                                            }`}
                                        >
                                            {videoEndFrame ? (
                                                <div className="relative w-8 h-8 rounded-lg overflow-hidden ring-2 ring-red-500/50">
                                                    <img src={videoEndFrame} alt="End" className="w-full h-full object-cover" />
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                                                    <Flag className="absolute bottom-0.5 right-0.5 w-3 h-3 text-red-400" />
                                                </div>
                                            ) : (
                                                <div className="w-8 h-8 rounded-lg bg-red-500/10 flex items-center justify-center">
                                                    <Flag className="w-4 h-4 text-red-500/50" />
                                                </div>
                                            )}
                                            <span className={`text-[10px] font-medium uppercase tracking-wider ${videoEndFrame ? 'text-red-400' : 'text-white/40'}`}>
                                                End
                                            </span>
                                        </button>
                                        {videoEndFrame && (
                                            <button 
                                                onClick={(e) => { e.stopPropagation(); setVideoEndFrame(null); }}
                                                className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 hover:bg-red-400 rounded-full flex items-center justify-center opacity-0 group-hover/end:opacity-100 transition-opacity z-20"
                                            >
                                                <X className="w-2.5 h-2.5 text-white" />
                                            </button>
                                        )}
                                    </div>
                                    )}

                                    {videoCapability && (
                                        <VideoInputButton
                                            key={selectedModel?.modelId}
                                            capability={videoCapability}
                                            value={sourceVideo}
                                            onChange={setSourceVideo}
                                            onError={(m) => m && setError(m)}
                                            outputDurationSec={parseInt(videoDuration, 10) || null}
                                        />
                                    )}

                                    <div className="w-px h-5 bg-white/10 mx-1" />
                                    
                                    {/* Duration buttons - dynamic based on model's inputSchema
                                        (video-driven models take their length from the source video) */}
                                    {lengthContract.spec && (lengthContract.spec.kind === 'source' || lengthContract.spec.kind === 'none') ? (
                                        <VideoLengthControl spec={lengthContract.spec} ctx={lengthCtx} value={null} onChange={() => {}} variant="inline" />
                                    ) : validDurations.map((dur) => (
                                        <button
                                            key={dur}
                                            data-testid={`dock-length-${dur}`}
                                            onClick={() => setVideoDuration(String(dur))}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 ${
                                                (videoLength.seconds ?? parseInt(videoDuration, 10)) === dur
                                                    ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg`
                                                    : 'text-white/50 hover:text-white hover:bg-white/[0.08]'
                                            }`}
                                        >
                                            {dur}s
                                        </button>
                                    ))}
                                    {(videoLength.impossible || videoLength.adjusted) && videoLength.message && (
                                        <span
                                            data-testid="dock-length-notice"
                                            title={videoLength.message}
                                            className={`max-w-[220px] truncate rounded-lg border px-2 py-1 text-[10px] font-medium ${videoLength.impossible ? 'border-red-400/30 bg-red-500/10 text-red-200' : 'border-amber-300/30 bg-amber-400/10 text-amber-100'}`}
                                        >
                                            {videoLength.impossible ? 'Reference too long' : `Using ${videoLength.seconds}s`}
                                        </span>
                                    )}
                                    <div className="w-px h-5 bg-white/10 mx-1" />
                                    {validAspectRatios.map((ratio) => (
                                        <button
                                            key={ratio}
                                            onClick={() => setAspectRatio(ratio)}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 ${
                                                aspectRatio === ratio
                                                    ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg`
                                                    : 'text-white/50 hover:text-white hover:bg-white/[0.08]'
                                            }`}
                                        >
                                            {ratio}
                                        </button>
                                    ))}
                                </>
                            )}
                            {mode === 'edit' && (
                                <>
                                    <button
                                        onClick={() => setShowHistorySelector(true)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 flex items-center gap-1.5 ${
                                            sourceImage ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-white/50 hover:text-white hover:bg-white/[0.08]'
                                        }`}
                                    >
                                        <ImageIcon className="w-3.5 h-3.5" />
                                        {sourceImage ? 'Source ✓' : 'Select Source'}
                                    </button>
                                    <div className="w-px h-5 bg-white/10 mx-1" />
                                    {['Enhance', 'Recolor', 'Expand', 'Remove BG'].map((action) => (
                                        <button
                                            key={action}
                                            onClick={() => setPrompt(action.toLowerCase())}
                                            className="px-3 py-1.5 rounded-xl text-xs font-medium text-white/50 hover:text-white hover:bg-white/[0.08] transition-all duration-200"
                                        >
                                            {action}
                                        </button>
                                    ))}
                                </>
                            )}
                            {mode === 'motion' && (
                                // Motion dock extension — picker lives in the dock's model slot; here: the inputs + output.
                                <MotionDockExtension
                                    selection={motionSel}
                                    localValues={motionLocalParams}
                                    image={{ ready: !!(motionImageFile || motionCharacterImage), preview: motionCharacterImage }}
                                    video={{
                                        ready: !!motionVideoFile,
                                        durationSec: motionVideoDuration,
                                        error: !!motionVideoFile && !!validateVideoFile(motionSel.video, { type: motionVideoFile.type, name: motionVideoFile.name, size: motionVideoFile.size, durationSec: motionVideoDuration }),
                                    }}
                                    active={motionActiveInput}
                                    onToggle={(slot) => setMotionActiveInput(motionActiveInput === slot ? null : slot)}
                                    resolution={motionLocal ? null : {
                                        values: motionModel.resolutions,
                                        value: motionResolution,
                                        onCycle: () => setMotionResolution(motionModel.resolutions[(motionModel.resolutions.indexOf(motionResolution) + 1) % motionModel.resolutions.length]),
                                    }}
                                    length={motionLocal ? null : (
                                        <VideoLengthControl
                                            spec={motionModel.length}
                                            ctx={{ sourceSec: motionVideoDuration, combinedMaxSec: motionModel.combinedMaxSec ?? null, label: motionModel.label }}
                                            value={motionOutputSec}
                                            onChange={setMotionOutputSec}
                                            matchSource={motionModel.length.kind === 'range' || motionModel.length.kind === 'set'}
                                            disabled={isGenerating}
                                            variant="inline"
                                        />
                                    )}
                                    chips={motionLocal ? [] : ['Zoom In', 'Zoom Out', 'Pan']}
                                    onChip={(c) => setPrompt(c.toLowerCase())}
                                />
                            )}
                        </div>
                    </div>

                    {/* ─── Status Cards Row (Error / References / Characters / Enhanced Prompt) ─── */}
                    <div className="flex flex-wrap gap-1.5 lg:gap-2 justify-center px-1 lg:px-0 overflow-x-auto scrollbar-none max-w-full">
                        
                        {/* Error Display */}
                        {error && (() => {
                            const isWarning = error.includes(' of ') && error.includes('generated');
                            return (
                            <div className={`backdrop-blur-2xl bg-gradient-to-r ${
                                isWarning
                                    ? 'from-amber-950/80 to-amber-900/60 border-amber-500/30 shadow-amber-500/10'
                                    : 'from-red-950/80 to-red-900/60 border-red-500/30 shadow-red-500/10'
                            } border rounded-2xl px-4 py-3 flex items-center gap-3 animate-fade-in-up shadow-lg`}>
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${isWarning ? 'bg-amber-500/20' : 'bg-red-500/20'}`}>
                                    <Info className={`w-4 h-4 ${isWarning ? 'text-amber-400' : 'text-red-400'}`} strokeWidth={2} />
                                </div>
                                <span className={`text-sm font-medium ${isWarning ? 'text-amber-200' : 'text-red-200'}`}>{error}</span>
                                {safetyRefusal && (
                                    <button
                                        onClick={handleAutoAdjust}
                                        disabled={isAdjustingPrompt || isGenerating}
                                        className="ml-1 px-3 py-1.5 rounded-lg bg-purple-600/30 hover:bg-purple-600/50 border border-purple-400/40 text-purple-100 text-xs font-semibold flex items-center gap-1.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                                        title="Rewrite your prompt with AI to avoid safety-filter triggers and retry"
                                    >
                                        {isAdjustingPrompt
                                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            : <Wand2 className="w-3.5 h-3.5" />
                                        }
                                        {isAdjustingPrompt ? 'Adjusting…' : 'Auto-adjust with AI'}
                                    </button>
                                )}
                                <button onClick={() => { setError(null); setSafetyRefusal(false); }} className={`ml-2 p-1.5 rounded-lg transition-all ${isWarning ? 'hover:bg-amber-500/20 text-amber-400' : 'hover:bg-red-500/20 text-red-400'} hover:text-white`}>
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                            );
                        })()}

                        {/* Reference Images Pill */}
                        {referenceImages.length > 0 && (
                            <div className="backdrop-blur-2xl bg-gradient-to-r from-purple-950/80 to-purple-900/60 border border-purple-500/30 rounded-2xl px-3 py-2 flex items-center gap-2 animate-fade-in-up shadow-lg shadow-purple-500/10">
                                <div className="flex -space-x-2">
                                    {referenceImages.slice(0, 3).map((img, idx) => (
                                        <div key={idx} className="relative w-8 h-8 rounded-lg overflow-hidden border-2 border-purple-900 shadow-md group">
                                            <img src={img} alt={`Ref ${idx + 1}`} className="w-full h-full object-cover" />
                                            <button 
                                                onClick={() => removeReferenceImage(idx)} 
                                                className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                            >
                                                <X className="w-3 h-3 text-white" />
                                            </button>
                                        </div>
                                    ))}
                                    {referenceImages.length > 3 && (
                                        <div className="w-8 h-8 rounded-lg bg-purple-500/30 border-2 border-purple-900 flex items-center justify-center text-[10px] font-bold text-purple-300">
                                            +{referenceImages.length - 3}
                                        </div>
                                    )}
                                </div>
                                <span className="text-purple-300 text-xs font-semibold px-1">{mode === 'edit' ? 'Source' : mode === 'upscale' || mode === 'bgremove' || mode === 'skin-enhance' ? 'Input' : 'Refs'}</span>
                                <button onClick={() => setReferenceImages([])} className="p-1 rounded-md hover:bg-purple-500/20 text-purple-400 hover:text-white transition-all">
                                    <X className="w-3 h-3" />
                                </button>
                            </div>
                        )}

                        {/* Selected Characters Pill */}
                        {selectedCharacters.length > 0 && (
                            <div className="backdrop-blur-2xl bg-gradient-to-r from-cyan-950/80 to-cyan-900/60 border border-cyan-500/30 rounded-2xl px-3 py-2 flex items-center gap-2 animate-fade-in-up shadow-lg shadow-cyan-500/10">
                                <Users className="w-4 h-4 text-cyan-400" />
                                <div className="flex -space-x-1.5">
                                    {selectedCharacters.slice(0, 3).map((char) => {
                                        const img = getPrimaryImageUrl(char);
                                        return (
                                            <div key={char.id} className="w-7 h-7 rounded-full overflow-hidden border-2 border-cyan-900 shadow-md" style={{ backgroundColor: char.color }}>
                                                {img ? <img src={img} alt={char.name} className="w-full h-full object-cover" /> : <Users className="w-3 h-3 text-white/40 m-auto mt-1.5" />}
                                            </div>
                                        );
                                    })}
                                </div>
                                <span className="text-cyan-300 text-xs font-semibold">{selectedCharacters.length} char{selectedCharacters.length > 1 ? 's' : ''}</span>
                                <button onClick={() => setSelectedCharacters([])} className="p-1 rounded-md hover:bg-cyan-500/20 text-cyan-400 hover:text-white transition-all">
                                    <X className="w-3 h-3" />
                                </button>
                            </div>
                        )}

                        {/* Enhanced Prompt Display - With expand/collapse for long prompts */}
                        {enhancedPromptDisplay && (
                            <EnhancedPromptPill 
                                prompt={enhancedPromptDisplay}
                                onClose={() => setEnhancedPromptDisplay(null)}
                            />
                        )}
                    </div>

                    {/* ─── Main Dock Container ─── */}
                    
                    {/* Hidden Motion Transfer File Inputs */}
                    <input
                        ref={motionImageInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleMotionImageUpload}
                    />
                    <input
                        ref={motionVideoInputRef}
                        type="file"
                        accept={videoAcceptAttr(motionSel.video)}
                        className="hidden"
                        onChange={handleMotionVideoUpload}
                    />
                    
                    <div className="flex items-end gap-3">
                        
                        {/* ═══ Left Mode Selector (Desktop) - Compact Dropdown ═══ */}
                        <div className="hidden lg:flex flex-col gap-1.5 p-2 rounded-[1.25rem] backdrop-blur-2xl bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/[0.08] shadow-2xl shadow-black/50">
                            {/* Mode Dropdown */}
                            <div className="relative group/dropdown">
                                <button
                                    className={`relative p-2.5 rounded-xl transition-all duration-300 w-full flex items-center justify-center bg-gradient-to-br ${theme.uiColors.buttonGradient} text-white shadow-lg ${theme.uiColors.shadow}`}
                                >
                                    {mode === 'image' && <ImageIcon className="w-5 h-5" strokeWidth={1.5} />}
                                    {mode === 'video' && <Video className="w-5 h-5" strokeWidth={1.5} />}
                                    {mode === 'edit' && <Wand2 className="w-5 h-5" strokeWidth={1.5} />}
                                    {mode === 'motion' && <Film className="w-5 h-5" strokeWidth={1.5} />}
                                    {mode === 'upscale' && <ZoomIn className="w-5 h-5" strokeWidth={1.5} />}
                                    {mode === 'bgremove' && <Eraser className="w-5 h-5" strokeWidth={1.5} />}
                                    {mode === 'skin-enhance' && <Sparkles className="w-5 h-5" strokeWidth={1.5} />}
                                    <ChevronRight className="w-3 h-3 ml-1 opacity-60" />
                                </button>
                                
                                {/* Dropdown Menu - Opens to the left */}
                                <div className="absolute right-full bottom-0 mr-2 p-1.5 rounded-xl backdrop-blur-2xl bg-black/95 border border-white/10 shadow-2xl opacity-0 invisible group-hover/dropdown:opacity-100 group-hover/dropdown:visible transition-all duration-200 min-w-[120px]" style={{ zIndex: 9999 }}>
                                    {(['image', 'video', 'edit', 'motion', 'upscale', 'bgremove', 'skin-enhance', 'faceswap'] as (StudioMode | 'faceswap')[]).map((m) => (
                                        <button
                                            key={m}
                                            onClick={() => {
                                                if (m === 'faceswap') {
                                                    window.location.href = '/app?mode=faceswap';
                                                } else {
                                                    setMode(m as StudioMode);
                                                }
                                            }}
                                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all duration-200 ${
                                                mode === m
                                                    ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white`
                                                    : 'text-white/60 hover:text-white hover:bg-white/10'
                                            }`}
                                        >
                                            {m === 'image' && <ImageIcon className="w-4 h-4" strokeWidth={1.5} />}
                                            {m === 'video' && <Video className="w-4 h-4" strokeWidth={1.5} />}
                                            {m === 'edit' && <Wand2 className="w-4 h-4" strokeWidth={1.5} />}
                                            {m === 'motion' && <Film className="w-4 h-4" strokeWidth={1.5} />}
                                            {m === 'upscale' && <ZoomIn className="w-4 h-4" strokeWidth={1.5} />}
                                            {m === 'bgremove' && <Eraser className="w-4 h-4" strokeWidth={1.5} />}
                                            {m === 'skin-enhance' && <Sparkles className="w-4 h-4" strokeWidth={1.5} />}
                                            {m === 'faceswap' && <Sparkles className="w-4 h-4" strokeWidth={1.5} />}
                                            <span className="text-xs font-medium capitalize">{m === 'faceswap' ? 'Face Swap' : m === 'skin-enhance' ? 'Skin Enhance' : m}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                            
                            {/* Assets Dropdown - Characters, References, History */}
                            <div className="relative group/assets">
                                <button
                                    className={`relative p-2.5 rounded-xl transition-all duration-300 w-full flex items-center justify-center ${
                                        selectedCharacters.length > 0 || referenceImages.length > 0
                                            ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                                            : 'text-white/40 hover:text-white hover:bg-white/[0.08]'
                                    }`}
                                >
                                    <Users className="w-5 h-5" strokeWidth={1.5} />
                                    {(selectedCharacters.length > 0 || referenceImages.length > 0) && (
                                        <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-cyan-500 text-[9px] font-bold text-white flex items-center justify-center shadow-lg">
                                            {selectedCharacters.length + referenceImages.length}
                                        </span>
                                    )}
                                </button>
                                
                                {/* Assets Submenu - Opens to the left */}
                                <div className="absolute right-full bottom-0 mr-2 p-1.5 rounded-xl backdrop-blur-2xl bg-black/95 border border-white/10 shadow-2xl opacity-0 invisible group-hover/assets:opacity-100 group-hover/assets:visible transition-all duration-200 min-w-[140px]" style={{ zIndex: 9999 }}>
                                    <button
                                        onClick={() => setShowCharacterModal(true)}
                                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all duration-200 ${
                                            selectedCharacters.length > 0
                                                ? 'bg-cyan-500/20 text-cyan-400'
                                                : 'text-neutral-400 hover:text-white hover:bg-white/10'
                                        }`}
                                    >
                                        <Users className="w-4 h-4" strokeWidth={1.5} />
                                        <span className="text-xs font-medium">Characters</span>
                                        {selectedCharacters.length > 0 && (
                                            <span className="ml-auto text-[10px] bg-cyan-500/30 px-1.5 py-0.5 rounded-full">{selectedCharacters.length}</span>
                                        )}
                                    </button>
                                    <button
                                        onClick={() => setShowHistorySelector(true)}
                                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all duration-200 ${
                                            referenceImages.length > 0
                                                ? 'bg-purple-500/20 text-purple-400'
                                                : 'text-neutral-400 hover:text-white hover:bg-white/10'
                                        }`}
                                    >
                                        <HistoryIcon className="w-4 h-4" strokeWidth={1.5} />
                                        <span className="text-xs font-medium">References</span>
                                        {referenceImages.length > 0 && (
                                            <span className="ml-auto text-[10px] bg-purple-500/30 px-1.5 py-0.5 rounded-full">{referenceImages.length}</span>
                                        )}
                                    </button>
                                    <label
                                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all duration-200 text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
                                    >
                                        <Upload className="w-4 h-4" strokeWidth={1.5} />
                                        <span className="text-xs font-medium">Upload</span>
                                        <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                                    </label>
                                </div>
                            </div>
                        </div>

                        {/* ═══ Main Input Dock ═══ */}
                        <div data-tour="prompt-input" className="flex-1 min-w-0 relative group/dock">
                            {/* Glow effect */}
                            <div className={`absolute -inset-1 rounded-[1.75rem] bg-gradient-to-r ${theme.uiColors.buttonGradient} opacity-0 group-hover/dock:opacity-20 blur-xl transition-opacity duration-500`} />
                            
                            {/* Main container */}
                            <div className="relative backdrop-blur-2xl bg-gradient-to-b from-white/[0.08] to-white/[0.02] border border-white/[0.08] rounded-[1.5rem] shadow-2xl shadow-black/40 overflow-visible">
                                {/* Top shine line */}
                                <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                                
                                <div className="p-2.5 lg:p-4">
                                    <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5 lg:gap-4">

                                        {/* Mobile Mode Toggle + Controls */}
                                        <div className="flex lg:hidden flex-col gap-2 min-w-0">
                                            {/* Row 1: Mode Toggle + Quick Actions */}
                                            <div className="flex items-center justify-between gap-1.5">
                                                <div className="flex items-center gap-0.5 bg-white/[0.04] rounded-lg p-0.5 border border-white/[0.06]">
                                                    {(['image', 'video', 'edit', 'motion', 'upscale', 'bgremove', 'skin-enhance'] as StudioMode[]).map((m) => (
                                                        <button
                                                            key={m}
                                                            onClick={() => setMode(m)}
                                                            className={`p-1.5 rounded-md transition-all ${
                                                                mode === m ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg` : 'text-white/50'
                                                            }`}
                                                        >
                                                            {m === 'image' && <ImageIcon className="w-3.5 h-3.5" />}
                                                            {m === 'video' && <Video className="w-3.5 h-3.5" />}
                                                            {m === 'edit' && <Wand2 className="w-3.5 h-3.5" />}
                                                            {m === 'motion' && <Film className="w-3.5 h-3.5" />}
                                                        </button>
                                                    ))}
                                                </div>
                                                {/* Quick action buttons for mobile */}
                                                <div className="flex items-center gap-0.5 bg-white/[0.04] rounded-lg p-0.5 border border-white/[0.06]">
                                                    <button onClick={() => setShowSettingsModal(true)} className="p-1.5 rounded-md hover:bg-white/[0.08] text-white/50 hover:text-white transition-all" title="Settings">
                                                        <Settings className="w-3.5 h-3.5" strokeWidth={1.5} />
                                                    </button>
                                                    <label className="p-1.5 rounded-md hover:bg-white/[0.08] text-white/50 hover:text-white transition-all cursor-pointer" title="Upload from device">
                                                        <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                                                        <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                                                    </label>
                                                    <button onClick={() => setShowHistorySelector(true)} className="p-1.5 rounded-md hover:bg-white/[0.08] text-white/50 hover:text-white transition-all" title="History">
                                                        <HistoryIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
                                                    </button>
                                                    <button onClick={() => setShowCharacterModal(true)} className={`p-1.5 rounded-md transition-all ${selectedCharacters.length > 0 ? 'bg-cyan-500/20 text-cyan-400' : 'text-white/50 hover:text-white hover:bg-white/[0.08]'}`}>
                                                        <Users className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </div>
                                            
                                            {/* Row 2: Model Selector + Settings Pills */}
                                            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                                                {/* Model Selector - Mobile (hidden in motion/skin-enhance mode) */}
                                                {mode !== 'motion' && mode !== 'skin-enhance' && (
                                                    <button
                                                        data-tour="model-selector"
                                                        onClick={() => setShowModelSelector(true)}
                                                        className="flex-shrink-0 h-7 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 flex items-center gap-1.5"
                                                    >
                                                        <span className="text-[8px] font-bold text-neutral-500 uppercase tracking-wide">Model</span>
                                                        <span className={`text-[10px] font-semibold bg-gradient-to-r ${theme.uiColors.textGradient} bg-clip-text text-transparent truncate max-w-[70px]`}>
                                                            {selectedModel?.name || 'Select'}
                                                        </span>
                                                        {selectedModel?.provider === 'atlas-cloud' && (
                                                            <span className="px-1 py-px rounded text-[7px] font-bold uppercase text-red-400 bg-red-500/15 border border-red-500/20">NC</span>
                                                        )}
                                                        {selectedModel && <ModelReadinessBadge model={{ ...selectedModel, type: modelKind }} compact />}
                                                        {isLocalProvider(selectedModel?.provider) && (
                                                            <span className="px-1 py-px rounded text-[7px] font-bold uppercase text-emerald-300 bg-emerald-500/15 border border-emerald-500/25">Local</span>
                                                        )}
                                                        <ChevronRight className="w-2.5 h-2.5 text-neutral-600" />
                                                    </button>
                                                )}

                                                {/* Motion model picker - Motion Mode (same list as desktop + Motion Transfer page) */}
                                                {mode === 'motion' && (
                                                    <MotionModelPicker value={motionSel.key} onChange={setMotionModelKey} disabled={isGenerating} className="h-7" localModels={localMotionModels} localValues={motionLocalParams} />
                                                )}
                                                {mode === 'motion' && !motionLocal && motionModel.resolutions.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setMotionResolution(motionModel.resolutions[(motionModel.resolutions.indexOf(motionResolution) + 1) % motionModel.resolutions.length])}
                                                        className="flex-shrink-0 h-7 px-2 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[8px] font-bold uppercase text-neutral-400"
                                                    >
                                                        {motionResolution}
                                                    </button>
                                                )}
                                                {/* Locked Model Indicator - Skin Enhance */}
                                                {mode === 'skin-enhance' && (
                                                    <div className="flex-shrink-0 h-7 px-2 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center gap-1.5">
                                                        <span className="text-[8px] font-bold text-neutral-500 uppercase">Model</span>
                                                        <span className="text-[10px] font-semibold text-rose-400 truncate max-w-[70px]">
                                                            Nano Banana Pro
                                                        </span>
                                                        <Lock className="w-2.5 h-2.5 text-rose-400" />
                                                    </div>
                                                )}

                                                {/* Aspect Ratio - Mobile */}
                                                <button 
                                                    onClick={() => setShowSettingsModal(true)} 
                                                    className="flex-shrink-0 h-7 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all flex items-center gap-1"
                                                >
                                                    <span className="text-[8px] font-bold text-neutral-500 uppercase">{aspectRatio}</span>
                                                </button>

                                                {/* Batch Size - Mobile (Image mode only) */}
                                                {mode === 'image' && (
                                                    <button
                                                        onClick={() => setBatchSize(prev => prev >= 4 ? 1 : prev + 1)}
                                                        className={`flex-shrink-0 h-7 px-2 rounded-lg border transition-all flex items-center gap-1 ${
                                                            batchSize > 1 
                                                                ? 'bg-purple-500/10 border-purple-500/30 text-purple-300' 
                                                                : 'bg-white/[0.04] border-white/[0.06] text-neutral-400 hover:bg-white/[0.08]'
                                                        }`}
                                                    >
                                                        <span className="text-[8px] font-bold uppercase">×{batchSize}</span>
                                                    </button>
                                                )}

                                                {/* Quality Mode - Mobile (Image/Edit mode) */}
                                                {(mode === 'image' || mode === 'edit') && (
                                                    <button
                                                        onClick={() => {
                                                            const currentIdx = modelSupportedQualities.indexOf(imageQuality);
                                                            const nextIdx = (currentIdx + 1) % modelSupportedQualities.length;
                                                            setImageQuality(modelSupportedQualities[nextIdx]);
                                                        }}
                                                        className={`flex-shrink-0 h-7 px-2 rounded-lg border transition-all duration-300 flex items-center gap-1 ${
                                                            imageQuality === 'ultra'
                                                                ? 'bg-gradient-to-r from-amber-500/20 to-orange-500/20 border-amber-500/40 text-amber-300 shadow-[0_0_10px_-3px_rgba(245,158,11,0.4)]'
                                                                : imageQuality === 'hd'
                                                                ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300 shadow-[0_0_8px_-3px_rgba(6,182,212,0.3)]'
                                                                : 'bg-white/[0.04] border-white/[0.06] text-neutral-400'
                                                        }`}
                                                    >
                                                        <span className={`text-[8px] font-bold uppercase ${
                                                            imageQuality === 'ultra' ? 'text-amber-300' : imageQuality === 'hd' ? 'text-cyan-300' : 'text-neutral-400'
                                                        }`}>{imageQuality}</span>
                                                    </button>
                                                )}

                                                {/* Duration - Mobile (Video mode only) */}
                                                {/* Cycles the model's REAL lengths (was a hard-coded 4→6→8 for every model). */}
                                                {mode === 'video' && (
                                                    <button
                                                        data-testid="mobile-length-cycle"
                                                        disabled={!validDurations.length || lengthContract.spec?.kind === 'source' || lengthContract.spec?.kind === 'none'}
                                                        title={videoLength.message ?? undefined}
                                                        onClick={() => {
                                                            const cur = videoLength.seconds ?? parseInt(videoDuration, 10);
                                                            const i = validDurations.indexOf(cur);
                                                            setVideoDuration(String(validDurations[(i + 1) % validDurations.length]));
                                                        }}
                                                        className={`flex-shrink-0 h-7 px-2 rounded-lg border transition-all flex items-center gap-1 ${videoLength.impossible ? 'bg-red-500/10 border-red-500/30' : videoLength.adjusted ? 'bg-amber-500/10 border-amber-500/30' : 'bg-green-500/10 border-green-500/30'}`}
                                                    >
                                                        <span className={`text-[8px] font-bold ${videoLength.impossible ? 'text-red-300' : videoLength.adjusted ? 'text-amber-200' : 'text-green-300'}`}>
                                                            {lengthContract.spec?.kind === 'source' ? `SRC${videoLength.seconds ? ` ${Math.round(videoLength.seconds)}s` : ''}` : videoLength.impossible ? 'TOO LONG' : `${videoLength.seconds ?? videoDuration}s`}
                                                        </span>
                                                    </button>
                                                )}

                                                {/* Camera Angle Toggle (Image/Video mode) */}
                                                {(mode === 'image' || mode === 'video') && (
                                                    <button
                                                        onClick={() => setCameraAngleEnabled(prev => !prev)}
                                                        className={`flex-shrink-0 h-7 px-2 rounded-lg border transition-all flex items-center gap-1 ${
                                                            cameraAngleEnabled
                                                                ? 'bg-purple-500/15 border-purple-500/30 text-purple-300'
                                                                : 'bg-white/[0.04] border-white/[0.06] text-neutral-400 hover:bg-white/[0.08]'
                                                        }`}
                                                        title="Camera Angle"
                                                    >
                                                        <span className="text-[10px]">🎥</span>
                                                        <span className="text-[8px] font-bold uppercase">Angle</span>
                                                    </button>
                                                )}

                                                {/* Enhance Toggle - Mobile */}
                                                <div data-tour="enhance-toggle" className="flex-shrink-0 flex items-center gap-1.5 h-7 px-2 rounded-lg bg-white/[0.04] border border-white/[0.06]">
                                                    <Switch checked={useEnhancement} onChange={setUseEnhancement} label="" />
                                                    <Zap className={`w-3 h-3 transition-colors ${useEnhancement ? 'text-emerald-400' : 'text-neutral-600'}`} />
                                                </div>
                                            </div>
                                            {mode === 'motion' && <MotionModelInputs modelKey={motionSel.key} localModels={localMotionModels} className="px-1" />}
                                        </div>

                                        {/* Action Buttons Group - 3x2 Grid */}
                                        <div data-tour="upload-reference" className="hidden lg:grid flex-shrink-0 grid-cols-3 gap-1 p-1.5 rounded-xl bg-white/[0.03] border border-white/[0.05]">
                                            <button onClick={() => setShowSettingsModal(true)} className="p-2 rounded-lg hover:bg-white/[0.08] text-white/50 hover:text-white transition-all active:scale-95" title="Settings">
                                                <Settings className="w-4 h-4" strokeWidth={1.5} />
                                            </button>
                                            <label className="p-2 rounded-lg hover:bg-white/[0.08] text-white/50 hover:text-white transition-all cursor-pointer active:scale-95 flex items-center justify-center" title="Upload">
                                                <Upload className="w-4 h-4" strokeWidth={1.5} />
                                                <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                                            </label>
                                            <button onClick={() => setShowHistorySelector(true)} className="p-2 rounded-lg hover:bg-white/[0.08] text-white/50 hover:text-white transition-all active:scale-95" title="History">
                                                <HistoryIcon className="w-4 h-4" strokeWidth={1.5} />
                                            </button>
                                            <button onClick={() => setShowPromptLibrary(true)} className="p-2 rounded-lg hover:bg-white/[0.08] text-white/50 hover:text-white transition-all active:scale-95" title="Prompt Library">
                                                <BookOpen className="w-4 h-4" strokeWidth={1.5} />
                                            </button>
                                            <button onClick={() => { if (prompt.trim()) { setSavePromptData({ prompt, thumbnail: currentImage?.url || '' }); setShowSavePrompt(true); } }} className={`p-2 rounded-lg transition-all active:scale-95 ${prompt.trim() ? 'hover:bg-violet-500/20 text-white/50 hover:text-violet-300' : 'text-white/20 cursor-not-allowed'}`} title="Save Prompt">
                                                <BookmarkPlus className="w-4 h-4" strokeWidth={1.5} />
                                            </button>
                                        </div>

                                        {/* Divider */}
                                        <div className="hidden lg:block w-px h-10 bg-gradient-to-b from-transparent via-white/10 to-transparent" />

                                        {/* Input Field Container - Hidden for upscale/bgremove */}
                                        <div className="flex-1 flex flex-col justify-center min-w-0">
                                            {(mode === 'upscale' || mode === 'bgremove' || mode === 'skin-enhance') ? (
                                                <div className="flex items-center justify-center h-full py-2 lg:py-3 text-white/60 text-sm">
                                                    <Maximize2 className="w-4 h-4 lg:w-5 lg:h-5 mr-2 opacity-60" />
                                                    <span className="italic">{mode === 'upscale' ? 'Ready to upscale image' : mode === 'bgremove' ? 'Ready to remove background' : 'Ready to enhance skin'}</span>
                                                </div>
                                            ) : (
                                                <>
                                                    {/* Camera angle prefix indicator */}
                                                    {cameraAngleEnabled && (mode === 'image' || mode === 'video') && (
                                                        <div className="flex items-start gap-1.5 mb-1">
                                                            <span className="shrink-0 px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/30 text-[9px] font-bold text-purple-300 uppercase tracking-wider">🎥 Camera</span>
                                                            <p className="text-[10px] text-purple-300/70 leading-relaxed pt-0.5 line-clamp-2">
                                                                {getCameraAnglePrompt(cameraRotation, cameraTilt, cameraZoom)}
                                                            </p>
                                                        </div>
                                                    )}
                                                    <textarea
                                                        ref={promptTextareaRef}
                                                        data-prompt-input
                                                        value={prompt}
                                                        onChange={(e) => setPrompt(e.target.value)}
                                                        placeholder={getPlaceholder()}
                                                        rows={1}
                                                        className="w-full bg-transparent border-0 text-white text-sm lg:text-lg font-light placeholder-white/25 focus:ring-0 focus:outline-none min-h-[36px] lg:min-h-[44px] max-h-[120px] lg:max-h-[200px] tracking-wide resize-none overflow-y-auto leading-relaxed py-1.5 lg:py-2"
                                                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleGenerate(); } }}
                                                        onInput={resizeTextarea}
                                                    />

                                                    {/* Desktop Toolbar */}
                                                    <div data-tour="generation-settings" className="hidden lg:flex items-center gap-1.5 mt-1.5 min-w-0 overflow-x-auto scrollbar-none">
                                                {/* Model Selector - hidden in motion/skin-enhance mode */}
                                                {mode !== 'motion' && (mode as string) !== 'skin-enhance' && (
                                                    <button
                                                        onClick={() => setShowModelSelector(true)}
                                                        className="flex-shrink-0 h-7 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 flex items-center gap-2 group whitespace-nowrap"
                                                    >
                                                        <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-widest">Model</span>
                                                        <span className={`text-[11px] font-semibold bg-gradient-to-r ${theme.uiColors.textGradient} bg-clip-text text-transparent truncate max-w-[120px]`}>
                                                            {selectedModel?.name || 'Select'}
                                                        </span>
                                                        {selectedModel?.provider === 'atlas-cloud' && (
                                                            <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase text-red-400 bg-red-500/15 border border-red-500/20">Uncensored</span>
                                                        )}
                                                        {selectedModel && <ModelReadinessBadge short model={{ ...selectedModel, type: modelKind }} />}
                                                        {isLocalProvider(selectedModel?.provider) && (
                                                            <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase text-emerald-300 bg-emerald-500/15 border border-emerald-500/25">Local · Free</span>
                                                        )}
                                                        <ChevronRight className="w-3 h-3 text-neutral-600" />
                                                    </button>
                                                )}
                                                
                                                {/* Motion model picker - shared MOTION_MODELS list, readiness + plan lock */}
                                                {mode === 'motion' && (
                                                    <MotionModelPicker value={motionSel.key} onChange={setMotionModelKey} disabled={isGenerating} className="h-7 whitespace-nowrap" localModels={localMotionModels} localValues={motionLocalParams} />
                                                )}
                                                {/* Locked Model Indicator - Skin Enhance */}
                                                {(mode as string) === 'skin-enhance' && (
                                                    <div className="flex-shrink-0 h-7 px-3 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 whitespace-nowrap">
                                                        <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-widest">Model</span>
                                                        <span className="text-[11px] font-semibold text-rose-400 truncate max-w-[120px]">
                                                            Nano Banana Pro
                                                        </span>
                                                        <Lock className="w-3 h-3 text-rose-400" />
                                                    </div>
                                                )}

                                                {/* Aspect Ratio */}
                                                <button onClick={() => setShowSettingsModal(true)} className="h-7 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all flex items-center gap-1.5">
                                                    <span className="text-[9px] font-bold text-neutral-500 uppercase">Ratio</span>
                                                    <span className="text-[11px] font-semibold text-white">{aspectRatio}</span>
                                                </button>

                                                {/* Batch Size */}
                                                {mode === 'image' && (
                                                    <div className="relative">
                                                        <button
                                                            onClick={() => setBatchSize(prev => prev >= 4 ? 1 : prev + 1)}
                                                            onMouseEnter={() => setShowBatchSelector(true)}
                                                            className={`h-7 px-2.5 rounded-lg border transition-all flex items-center gap-1.5 ${
                                                                batchSize > 1 
                                                                    ? 'bg-purple-500/10 border-purple-500/30 text-purple-300' 
                                                                    : 'bg-white/[0.04] border-white/[0.06] text-neutral-400 hover:bg-white/[0.08]'
                                                            }`}
                                                        >
                                                            <span className="text-[9px] font-bold uppercase">Batch</span>
                                                            <span className="text-[11px] font-semibold text-white">{batchSize}</span>
                                                        </button>
                                                        {/* Batch slider popover */}
                                                        <div
                                                            className={`absolute bottom-full left-0 mb-2 p-3 bg-[#0a0a0a] border border-white/10 rounded-xl shadow-2xl transition-all duration-200 w-28 ${showBatchSelector ? 'opacity-100 translate-y-0 visible' : 'opacity-0 translate-y-2 invisible pointer-events-none'}`}
                                                            style={{ zIndex: 9999 }}
                                                            onMouseEnter={() => setShowBatchSelector(true)}
                                                            onMouseLeave={() => setShowBatchSelector(false)}
                                                        >
                                                            <div className="flex justify-between text-[10px] text-neutral-500 mb-2">
                                                                <span>1</span>
                                                                <span className="text-white font-bold">{batchSize}</span>
                                                                <span>4</span>
                                                            </div>
                                                            <input
                                                                type="range" min="1" max="4" step="1" value={batchSize}
                                                                onChange={(e) => setBatchSize(parseInt(e.target.value))}
                                                                className="w-full accent-purple-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                                                            />
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Quality Mode - Dynamic per model */}
                                                {(mode === 'image' || mode === 'edit') && (() => {
                                                    const allQualities = [
                                                        { id: 'standard' as const, label: 'Standard', res: '1K', cost: '1x' },
                                                        { id: 'hd' as const, label: 'HD', res: '2K', cost: '1.5x' },
                                                        { id: 'ultra' as const, label: 'Ultra', res: '4K', cost: '2x' },
                                                    ];
                                                    const availableQualities = allQualities.filter(q => modelSupportedQualities.includes(q.id));
                                                    const maxNative = selectedModel?.maxImageSize || '1K';
                                                    const cycleQuality = () => {
                                                        const currentIdx = availableQualities.findIndex(q => q.id === imageQuality);
                                                        const nextIdx = (currentIdx + 1) % availableQualities.length;
                                                        setImageQuality(availableQualities[nextIdx].id);
                                                    };
                                                    return (
                                                    <div className="relative group/quality">
                                                        <button
                                                            onClick={cycleQuality}
                                                            className={`h-7 px-2.5 rounded-lg border transition-all duration-300 flex items-center gap-1.5 ${
                                                                imageQuality === 'ultra'
                                                                    ? 'bg-gradient-to-r from-amber-500/20 to-orange-500/20 border-amber-500/40 text-amber-300 shadow-[0_0_12px_-3px_rgba(245,158,11,0.4)]'
                                                                    : imageQuality === 'hd'
                                                                    ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300 shadow-[0_0_10px_-3px_rgba(6,182,212,0.3)]'
                                                                    : 'bg-white/[0.04] border-white/[0.06] text-neutral-400 hover:bg-white/[0.08]'
                                                            }`}
                                                        >
                                                            <span className="text-[9px] font-bold uppercase tracking-wider">Quality</span>
                                                            <span className={`text-[11px] font-bold uppercase ${
                                                                imageQuality === 'ultra' ? 'text-amber-300' : imageQuality === 'hd' ? 'text-cyan-300' : 'text-white'
                                                            }`}>{imageQuality}</span>
                                                        </button>
                                                        {/* Quality popover */}
                                                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 p-1.5 bg-[#0a0a0a]/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-2xl opacity-0 invisible group-hover/quality:opacity-100 group-hover/quality:visible transition-all duration-200 min-w-[130px]" style={{ zIndex: 9999 }}>
                                                            {availableQualities.map(q => (
                                                                <button
                                                                    key={q.id}
                                                                    onClick={(e) => { e.stopPropagation(); setImageQuality(q.id); }}
                                                                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg transition-all duration-200 ${
                                                                        imageQuality === q.id
                                                                            ? q.id === 'ultra'
                                                                                ? 'bg-gradient-to-r from-amber-500/20 to-orange-500/20 text-amber-300'
                                                                                : q.id === 'hd'
                                                                                ? 'bg-cyan-500/15 text-cyan-300'
                                                                                : 'bg-white/10 text-white'
                                                                            : 'text-white/50 hover:text-white hover:bg-white/[0.06]'
                                                                    }`}
                                                                >
                                                                    <div className="flex items-center gap-2">
                                                                        <div className={`w-1.5 h-1.5 rounded-full ${
                                                                            imageQuality === q.id
                                                                                ? q.id === 'ultra' ? 'bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.6)]' : q.id === 'hd' ? 'bg-cyan-400 shadow-[0_0_6px_rgba(6,182,212,0.6)]' : 'bg-white'
                                                                                : 'bg-white/20'
                                                                        }`} />
                                                                        <span className="text-xs font-semibold">{q.label}</span>
                                                                    </div>
                                                                    <span className="text-[9px] text-white/30">{q.res}</span>
                                                                </button>
                                                            ))}
                                                            {maxNative === '1K' && (
                                                                <div className="px-3 py-1 mt-1 border-t border-white/5">
                                                                    <span className="text-[8px] text-white/25">This model outputs 1K natively</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    );
                                                })()}

                                                {/* Camera Angle Toggle (Image/Video mode) - Desktop */}
                                                {(mode === 'image' || mode === 'video') && (
                                                    <button
                                                        onClick={() => setCameraAngleEnabled(prev => !prev)}
                                                        className={`h-7 px-2.5 rounded-lg border transition-all flex items-center gap-1.5 ${
                                                            cameraAngleEnabled
                                                                ? 'bg-purple-500/15 border-purple-500/30 text-purple-300 shadow-[0_0_10px_-3px_rgba(168,85,247,0.3)]'
                                                                : 'bg-white/[0.04] border-white/[0.06] text-neutral-400 hover:bg-white/[0.08]'
                                                        }`}
                                                        title="Camera Angle Control"
                                                    >
                                                        <span className="text-[10px]">🎥</span>
                                                        <span className="text-[9px] font-bold uppercase">Angle</span>
                                                    </button>
                                                )}

                                                {/* Enhance Toggle */}
                                                <button
                                                    onClick={() => setUseEnhancement(!useEnhancement)}
                                                    className={`flex-shrink-0 h-7 px-2.5 rounded-lg border transition-all flex items-center gap-1.5 ${
                                                        useEnhancement
                                                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                                            : 'bg-white/[0.04] border-white/[0.06] text-neutral-500 hover:bg-white/[0.08]'
                                                    }`}
                                                >
                                                    <Zap className="w-3 h-3" />
                                                    <span className="text-[9px] font-bold uppercase">Enhance</span>
                                                </button>

                                                {/* Free tier: daily platform image allowance */}
                                                <FreeImagesCounter className="flex-shrink-0 h-7" />
                                            </div>
                                        </>
                                        )}
                                        </div>

                                        {/* Divider */}
                                        <div className="hidden lg:block w-px h-10 bg-gradient-to-b from-transparent via-white/10 to-transparent" />

                                        {/* Generate Button */}
                                        <button
                                            data-tour="generate-button"
                                            onClick={handleGenerate}
                                            disabled={isGenerating || (!prompt.trim() && isPromptRequired) || (isLocalVideo && h3.uploading) || (isLocalImage && li.uploading)}
                                            className={`relative flex-shrink-0 h-10 lg:h-14 px-5 lg:px-8 rounded-xl lg:rounded-2xl overflow-hidden text-white font-bold text-xs lg:text-sm uppercase tracking-wider transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center justify-center gap-2 lg:gap-2.5 w-full lg:w-auto group/btn`}
                                        >
                                            {/* Button gradient background */}
                                            <div className={`absolute inset-0 bg-gradient-to-r ${theme.uiColors.buttonGradient}`} />
                                            
                                            {/* Shine effect */}
                                            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent translate-x-[-100%] group-hover/btn:translate-x-[100%] transition-transform duration-700" />
                                            
                                            {/* Button content */}
                                            <span className="relative flex items-center gap-2.5">
                                                {isGenerating ? (
                                                    <Loader2 className="w-5 h-5 animate-spin" />
                                                ) : (
                                                    <>
                                                        <Sparkles className="w-5 h-5" strokeWidth={2} />
                                                        <span>{mode === 'edit' ? 'APPLY' : mode === 'upscale' ? 'UPSCALE' : mode === 'bgremove' ? 'REMOVE BG' : mode === 'skin-enhance' ? 'ENHANCE' : 'CREATE'}</span>
                                                        {isLocalJob ? (
                                                            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[10px] lg:text-xs font-bold tracking-wider">
                                                                FREE
                                                            </span>
                                                        ) : (
                                                        <span
                                                            data-testid="generate-readiness"
                                                            data-status={onFreeAllowance ? 'free-allowance' : jobReady ? 'ready' : 'setup-needed'}
                                                            title={onFreeAllowance ? 'Free images reset daily — add your own API key for unlimited' : undefined}
                                                            className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[10px] lg:text-xs font-bold normal-case tracking-normal"
                                                        >
                                                            {onFreeAllowance && freeImages
                                                                ? <><ImageIcon className="w-3 h-3" /> {freeImagesLabel(freeImages.remaining, freeImages.limit, true)}</>
                                                                : jobReady
                                                                ? <UnlimitedIndicator short className="!text-white" />
                                                                : <><KeyRound className="w-3 h-3" /> Add key</>}
                                                        </span>
                                                        )}
                                                    </>
                                                )}
                                            </span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ═══════════════════════════════════════════════════════════ */}
            {/* MODALS */}
            {/* ═══════════════════════════════════════════════════════════ */}

            {/* Floating Camera Angle Panel */}
            {cameraAngleEnabled && (mode === 'image' || mode === 'video') && (
                <FloatingCameraAnglePanel
                    rotation={cameraRotation}
                    tilt={cameraTilt}
                    zoom={cameraZoom}
                    onChange={({ rotation: r, tilt: t, zoom: z }) => {
                        setCameraRotation(r);
                        setCameraTilt(t);
                        setCameraZoom(z);
                    }}
                    onClose={() => setCameraAngleEnabled(false)}
                />
            )}

            {/* Model Selector Modal — Glassmorphism HUD */}
            {showModelSelector && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setShowModelSelector(false)}>
                    {/* Backdrop */}
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-2xl" />
                    {/* Ambient glow */}
                    <div className="absolute top-1/3 left-1/3 w-[500px] h-[500px] bg-violet-600/15 rounded-full blur-[180px] pointer-events-none" />
                    <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-cyan-500/10 rounded-full blur-[150px] pointer-events-none" />

                    <div
                        className="relative max-w-2xl w-full max-h-[80vh] flex flex-col rounded-3xl overflow-hidden border border-white/[0.08] shadow-[0_0_80px_-20px_rgba(139,92,246,0.25),0_25px_50px_-12px_rgba(0,0,0,0.6)] backdrop-blur-3xl bg-gradient-to-b from-white/[0.06] to-white/[0.02]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Top reflective edge */}
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                        {/* Bottom subtle edge */}
                        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-violet-500/20 to-transparent" />
                        {/* Left accent */}
                        <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/20 to-transparent" />
                        {/* Right accent */}
                        <div className="absolute right-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-cyan-500/15 to-transparent" />

                        {/* Header */}
                        <div className="relative p-7 pb-5 flex items-center justify-between">
                            <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                            <div>
                                <h3 className="text-lg font-semibold tracking-wide text-white/90 uppercase">
                                    Select {mode === 'video' ? 'Video' : 'Image'} Model
                                </h3>
                                <p className="text-[10px] text-neutral-500 font-medium tracking-widest uppercase mt-1">
                                    {availableModels.length} models available
                                </p>
                            </div>
                            <button
                                onClick={() => setShowModelSelector(false)}
                                className="p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 group/close"
                            >
                                <X className="w-4 h-4 text-neutral-500 group-hover/close:text-white transition-colors" strokeWidth={2} />
                            </button>
                        </div>

                        {/* Model List */}
                        <div className="p-5 overflow-y-auto scrollbar-styled space-y-2 flex-1">
                            {[...sortByReadiness(availableModels, modelKind)]
                                // Local (ComfyUI) models first, under their own heading, so they aren't buried below the cloud list.
                                .sort((a, b) => Number(isLocalProvider(b.provider)) - Number(isLocalProvider(a.provider)))
                                .map((model, index, sorted) => {
                                const isSelected = selectedModel?.modelId === model.modelId;
                                const isLocal = isLocalProvider(model.provider);
                                const hasLocal = isLocalProvider(sorted[0]?.provider);
                                const startsSection = hasLocal && (index === 0 || isLocal !== isLocalProvider(sorted[index - 1].provider));
                                return (
                                <React.Fragment key={model.modelId}>
                                {startsSection && (
                                    <div className={`flex items-center gap-2 px-1 pb-1 ${index === 0 ? '' : 'pt-3'}`}>
                                        <span className={`text-[10px] font-bold uppercase tracking-widest ${isLocal ? 'text-emerald-300' : 'text-neutral-500'}`}>
                                            {isLocal ? 'Local · your GPU' : 'Cloud'}
                                        </span>
                                        <div className="h-px flex-1 bg-gradient-to-r from-white/[0.08] to-transparent" />
                                    </div>
                                )}
                                <button
                                    onClick={() => {
                                        // HARD GATE: a model without your key opens the setup modal instead of being selected.
                                        if (!requireReady({ ...model, type: modelKind })) return;
                                        setSelectedModel(model); setShowModelSelector(false);
                                    }}
                                    className={`relative w-full p-4 rounded-2xl border text-left transition-all duration-300 group overflow-hidden ${
                                        isSelected
                                            ? 'bg-gradient-to-b from-purple-500/15 to-purple-600/5 border-purple-500/30 shadow-[0_0_25px_-6px_rgba(168,85,247,0.3)]'
                                            : 'bg-gradient-to-b from-white/[0.04] to-white/[0.01] border-white/[0.06] hover:from-white/[0.07] hover:to-white/[0.03] hover:border-white/[0.12] hover:shadow-[0_0_20px_-6px_rgba(139,92,246,0.15)]'
                                    }`}
                                >
                                    {/* Card top reflection */}
                                    <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent ${isSelected ? 'via-purple-400/30' : 'via-white/10'} to-transparent`} />
                                    {/* Hover glow wash */}
                                    <div className={`absolute inset-0 bg-gradient-to-tr from-violet-500/0 via-purple-400/0 to-cyan-400/0 ${isSelected ? 'from-purple-500/5 via-violet-400/3 to-cyan-400/5' : 'group-hover:from-violet-500/3 group-hover:via-purple-400/2 group-hover:to-cyan-400/3'} transition-all duration-500`} />

                                    <div className="relative flex justify-between items-center">
                                        <div className="min-w-0 flex-1">
                                            <div className={`font-semibold text-[15px] mb-1 transition-all duration-300 flex items-center gap-2 ${
                                                isSelected
                                                    ? 'text-purple-200 drop-shadow-[0_0_8px_rgba(168,85,247,0.3)]'
                                                    : 'text-white/85 group-hover:text-white'
                                            }`}>
                                                {model.name}
                                                {model.provider === 'atlas-cloud' && (
                                                    <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-gradient-to-r from-red-500/20 to-pink-500/20 text-red-400 border border-red-500/25 shadow-[0_0_8px_-2px_rgba(239,68,68,0.3)]">
                                                        Uncensored
                                                    </span>
                                                )}
                                                {isLocalProvider(model.provider) && (
                                                    <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-emerald-300 border border-emerald-500/25 shadow-[0_0_8px_-2px_rgba(52,211,153,0.3)]">
                                                        Local GPU
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-xs text-neutral-500 group-hover:text-neutral-400 font-light tracking-wide transition-colors line-clamp-1">
                                                {model.description}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                                            <ModelReadinessBadge model={{ ...model, type: modelKind }} />
                                            {/* Selected indicator */}
                                            {isSelected && (
                                                <div className="relative w-5 h-5 rounded-full bg-gradient-to-br from-purple-400 to-violet-600 shadow-[0_0_12px_2px_rgba(168,85,247,0.5)] flex items-center justify-center">
                                                    <div className="absolute inset-0 rounded-full bg-gradient-to-b from-white/20 to-transparent" />
                                                    <CheckCircle className="w-3 h-3 text-white relative z-10" strokeWidth={3} />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </button>
                                </React.Fragment>
                                );
                            })}
                        </div>

                        {/* Footer glow bar */}
                        <div className="relative p-4 flex items-center justify-center">
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                            <p className="text-[10px] text-neutral-600 tracking-widest uppercase font-medium">
                                Unlimited with your own AI keys — tap “Setup needed” to add one
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Settings Modal - Glassmorphism */}
            {showSettingsModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setShowSettingsModal(false)}>
                    {/* Backdrop with blur */}
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-2xl" />
                    {/* Ambient glow */}
                    <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-500/20 rounded-full blur-[120px] pointer-events-none" />
                    <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-[120px] pointer-events-none" />
                    
                    <div 
                        className="relative w-full max-w-xl backdrop-blur-3xl bg-gradient-to-br from-white/[0.08] via-white/[0.04] to-transparent border border-white/[0.12] rounded-[2rem] shadow-[0_32px_64px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.05)_inset] overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Top shine */}
                        <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                        
                        {/* Header */}
                        <div className="p-6 border-b border-white/[0.06] flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className={`p-2.5 rounded-xl bg-gradient-to-br ${theme.uiColors.buttonGradient}`}>
                                    <Settings className="w-5 h-5 text-white" strokeWidth={1.5} />
                                </div>
                                <div>
                                    <h3 className="text-lg font-semibold text-white">Generation Settings</h3>
                                    <p className="text-xs text-white/40">{mode === 'video' ? 'Video' : 'Image'} configuration</p>
                                </div>
                            </div>
                            <button 
                                onClick={() => setShowSettingsModal(false)} 
                                className="p-2 hover:bg-white/10 rounded-xl transition-all active:scale-95"
                            >
                                <X className="w-5 h-5 text-white/50" strokeWidth={1.5} />
                            </button>
                        </div>
                        
                        {/* Content */}
                        <div className="p-6 space-y-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
                            
                            {/* Aspect Ratio */}
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Aspect Ratio</label>
                                    <span className="text-xs font-bold text-purple-400">{aspectRatio}</span>
                                </div>
                                <div className="grid grid-cols-5 gap-1.5">
                                    {['1:1', '16:9', '9:16', '4:3', '3:4'].map((r) => (
                                        <button
                                            key={r}
                                            onClick={() => setAspectRatio(r)}
                                            className={`py-2 rounded-xl text-xs font-medium transition-all active:scale-95 ${
                                                aspectRatio === r 
                                                    ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg` 
                                                    : 'bg-white/[0.04] text-white/50 hover:text-white hover:bg-white/[0.08] border border-white/[0.06]'
                                            }`}
                                        >
                                            {r}
                                        </button>
                                    ))}
                                    {['2:3', '3:2', '4:5', '5:4', '21:9'].map((r) => (
                                        <button
                                            key={r}
                                            onClick={() => setAspectRatio(r)}
                                            className={`py-2 rounded-xl text-xs font-medium transition-all active:scale-95 ${
                                                aspectRatio === r 
                                                    ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg` 
                                                    : 'bg-white/[0.04] text-white/50 hover:text-white hover:bg-white/[0.08] border border-white/[0.06]'
                                            }`}
                                        >
                                            {r}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Image Quality - Dynamic per model */}
                            {(mode === 'image' || mode === 'edit') && (() => {
                                const allQualities = [
                                    { id: 'standard' as const, label: 'Standard', desc: '1K' },
                                    { id: 'hd' as const, label: 'HD', desc: '2K' },
                                    { id: 'ultra' as const, label: 'Ultra', desc: '4K' },
                                ];
                                const availableQualities = allQualities.filter(q => modelSupportedQualities.includes(q.id));
                                return (
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Image Quality</label>
                                        <div className="flex items-center gap-2">
                                            {(selectedModel?.maxImageSize || '1K') === '1K' && (
                                                <span className="text-[9px] text-white/25">1K native</span>
                                            )}
                                            <span className="text-xs font-bold text-cyan-400 capitalize">{imageQuality}</span>
                                        </div>
                                    </div>
                                    <div className={`grid gap-2`} style={{ gridTemplateColumns: `repeat(${availableQualities.length}, 1fr)` }}>
                                        {availableQualities.map((q) => (
                                            <button
                                                key={q.id}
                                                onClick={() => setImageQuality(q.id)}
                                                className={`p-3 rounded-xl text-left transition-all active:scale-95 ${
                                                    imageQuality === q.id
                                                        ? q.id === 'ultra'
                                                            ? 'bg-gradient-to-br from-amber-500/20 to-orange-500/20 border-amber-500/40 border shadow-lg shadow-amber-500/10'
                                                            : 'bg-gradient-to-br from-cyan-500/20 to-blue-500/20 border-cyan-500/40 border shadow-lg shadow-cyan-500/10'
                                                        : 'bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06]'
                                                }`}
                                            >
                                                <div className={`text-sm font-semibold ${
                                                    imageQuality === q.id
                                                        ? q.id === 'ultra' ? 'text-amber-300' : 'text-cyan-300'
                                                        : 'text-white/80'
                                                }`}>{q.label}</div>
                                                <div className="flex items-center justify-between mt-1">
                                                    <span className="text-[10px] text-white/40">{q.desc}</span>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                );
                            })()}

                            {/* Batch Size - Only for image mode */}
                            {mode === 'image' && (
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Batch Size</label>
                                        <span className="text-xs font-bold text-purple-400">{batchSize} image{batchSize > 1 ? 's' : ''}</span>
                                    </div>
                                    <div className="relative">
                                        <input
                                            type="range" min="1" max="4" step="1" value={batchSize}
                                            onChange={(e) => setBatchSize(parseInt(e.target.value))}
                                            className="w-full h-2 bg-white/[0.06] rounded-full appearance-none cursor-pointer accent-purple-500 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-gradient-to-r [&::-webkit-slider-thumb]:from-purple-500 [&::-webkit-slider-thumb]:to-pink-500 [&::-webkit-slider-thumb]:shadow-lg [&::-webkit-slider-thumb]:shadow-purple-500/30 [&::-webkit-slider-thumb]:cursor-pointer"
                                        />
                                        <div className="flex justify-between text-[10px] text-white/30 mt-2 px-1">
                                            <span>1</span><span>2</span><span>3</span><span>4</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Video Settings - Only for video mode */}
                            {mode === 'video' && (
                                <>
                                    {/* Video Duration */}
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Duration</label>
                                            <span className="text-xs font-bold text-green-400">{videoLength.seconds ?? videoDuration} seconds</span>
                                        </div>
                                        {(videoLength.impossible || videoLength.adjusted) && videoLength.message && (
                                            <VideoLengthNotice tone={videoLength.impossible ? 'error' : 'warn'} text={videoLength.message} />
                                        )}
                                        {lengthContract.spec?.kind === 'source' && <VideoLengthNotice tone="info" text={videoLength.message ?? 'Length follows the source video.'} />}
                                        <div className={`grid gap-2 ${validDurations.length <= 3 ? 'grid-cols-3' : validDurations.length <= 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
                                            {validDurations.map((dur, idx) => ({ id: String(dur), label: `${dur}s`, desc: idx === 0 ? 'Quick clip' : idx === validDurations.length - 1 ? 'Extended' : 'Standard' })).map((d) => {
                                                return (
                                                <button
                                                    key={d.id}
                                                    onClick={() => setVideoDuration(d.id as any)}
                                                    className={`p-3 rounded-xl text-left transition-all active:scale-95 ${
                                                        String(videoLength.seconds ?? videoDuration) === d.id 
                                                            ? 'bg-gradient-to-br from-green-500/20 to-emerald-500/20 border-green-500/40 border shadow-lg shadow-green-500/10' 
                                                            : 'bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06]'
                                                    }`}
                                                >
                                                    <div className={`text-sm font-semibold ${String(videoLength.seconds ?? videoDuration) === d.id ? 'text-green-300' : 'text-white/80'}`}>{d.label}</div>
                                                    <div className="flex items-center justify-between mt-1">
                                                        <span className="text-[10px] text-white/40">{d.desc}</span>
                                                    </div>
                                                </button>
                                            );})}
                                        </div>
                                    </div>

                                    {/* Video Quality */}
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-white/60 uppercase tracking-wider">Video Quality</label>
                                            <span className="text-xs font-bold text-cyan-400">{videoQuality}</span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            {[
                                                { id: '720p', label: '720p HD', desc: 'Faster generation' },
                                                { id: '1080p', label: '1080p Full HD', desc: 'Best quality' },
                                            ].map((q) => (
                                                <button
                                                    key={q.id}
                                                    onClick={() => setVideoQuality(q.id as any)}
                                                    className={`p-3 rounded-xl text-left transition-all active:scale-95 ${
                                                        videoQuality === q.id 
                                                            ? 'bg-gradient-to-br from-cyan-500/20 to-blue-500/20 border-cyan-500/40 border shadow-lg shadow-cyan-500/10' 
                                                            : 'bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06]'
                                                    }`}
                                                >
                                                    <div className={`text-sm font-semibold ${videoQuality === q.id ? 'text-cyan-300' : 'text-white/80'}`}>{q.label}</div>
                                                    <div className="text-[10px] text-white/40 mt-1">{q.desc}</div>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </>
                            )}

                            {/* Prompt Enhancement Toggle */}
                            <div className="flex items-center justify-between p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                <div>
                                    <div className="text-sm font-medium text-white">Prompt Enhancement</div>
                                    <div className="text-[10px] text-white/40 mt-0.5">AI-powered prompt optimization</div>
                                </div>
                                <Switch checked={useEnhancement} onChange={setUseEnhancement} label="" />
                            </div>
                        </div>
                        
                        {/* Footer */}
                        <div className="p-5 border-t border-white/[0.06] flex items-center justify-between bg-black/20">
                            <button 
                                onClick={() => {
                                    setAspectRatio('1:1');
                                    setImageQuality('hd');
                                    setBatchSize(1);
                                    setVideoDuration('6');
                                    setVideoQuality('1080p');
                                }}
                                className="text-xs text-white/40 hover:text-white/70 transition-colors"
                            >
                                Reset to defaults
                            </button>
                            <button 
                                onClick={() => setShowSettingsModal(false)} 
                                className={`px-6 py-2.5 rounded-xl font-semibold text-sm bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white shadow-lg hover:shadow-xl transition-all active:scale-95`}
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Photo Viewer */}
            <PhotoViewer
                images={currentBatch.map(img => ({
                    url: img.url,
                    prompt: img.prompt,
                    timestamp: img.timestamp,
                    type: img.type,
                }))}
                initialIndex={selectedIndex}
                isOpen={viewerOpen}
                onClose={() => setViewerOpen(false)}
                onQuickAction={handleQuickAction}
                onSavePrompt={(p, thumb) => { setSavePromptData({ prompt: p, thumbnail: thumb }); setShowSavePrompt(true); }}
                showQuickActions={true}
                variant="generate"
                bottomOffset={200}
            />

            {/* History Selector */}
            <ImageHistorySelector
                isOpen={showHistorySelector}
                onClose={() => setShowHistorySelector(false)}
                onSelect={handleHistorySelect}
                multiSelect={true}
                maxSelections={MAX_REFERENCE_IMAGES - referenceImages.length}
            />

            {/* Prompt Library */}
            <PromptLibraryModal
                isOpen={showPromptLibrary}
                onClose={() => setShowPromptLibrary(false)}
                onSelectPrompt={(p) => setPrompt(p)}
            />

            {/* Save Prompt to Library */}
            <SavePromptModal
                isOpen={showSavePrompt}
                onClose={() => setShowSavePrompt(false)}
                initialPrompt={savePromptData.prompt}
                initialThumbnail={savePromptData.thumbnail}
            />

            {/* Character Reference Modal */}
            <CharacterReferenceModal
                isOpen={showCharacterModal}
                onClose={() => setShowCharacterModal(false)}
                onSelect={(characters) => setSelectedCharacters(characters)}
                multiSelect={true}
                maxSelections={5}
                currentSelections={selectedCharacters}
            />

            {/* Frame Selector for Video Mode */}
            <ImageHistorySelector
                isOpen={showFrameSelector !== null}
                onClose={() => setShowFrameSelector(null)}
                onSelect={handleFrameSelect}
                multiSelect={false}
                maxSelections={1}
                title={showFrameSelector === 'start' ? '🎬 Select Start Frame' : '🏁 Select End Frame'}
            />

            {/* Fixed-position Frame Menu - Rendered outside overflow containers */}
            {showFrameMenu && menuPosition && (
                <div 
                    className="fixed bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl overflow-hidden min-w-[160px]"
                    style={{ 
                        top: menuPosition.top, 
                        left: menuPosition.left,
                        transform: 'translateY(-100%)',
                        zIndex: 9999 
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <button
                        onClick={(e) => { 
                            e.stopPropagation(); 
                            if (showFrameMenu === 'start') {
                                startFrameInputRef.current?.click();
                            } else {
                                endFrameInputRef.current?.click();
                            }
                            setShowFrameMenu(null); 
                            setMenuPosition(null);
                        }}
                        className="w-full px-4 py-3 flex items-center gap-3 hover:bg-white/10 transition-colors text-left"
                    >
                        <Upload className={`w-4 h-4 ${showFrameMenu === 'start' ? 'text-green-400' : 'text-red-400'}`} />
                        <span className="text-sm text-white">Upload File</span>
                    </button>
                    <button
                        onClick={(e) => { 
                            e.stopPropagation(); 
                            setShowFrameSelector(showFrameMenu); 
                            setShowFrameMenu(null); 
                            setMenuPosition(null);
                        }}
                        className="w-full px-4 py-3 flex items-center gap-3 hover:bg-white/10 transition-colors text-left border-t border-white/5"
                    >
                        <HistoryIcon className="w-4 h-4 text-purple-400" />
                        <span className="text-sm text-white">From History</span>
                    </button>
                </div>
            )}

            {/* Motion Input Modal - Portal-style, outside all overflow containers */}
            <AnimatePresence>
                {mode === 'motion' && motionActiveInput && (
                    <motion.div
                        key="motion-input-modal"
                        initial={{ opacity: 0, y: 10, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.97 }}
                        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                        className="fixed left-1/2 top-[max(5rem,12vh)] z-[100] w-[min(24rem,calc(100vw-1.5rem))] -translate-x-1/2"
                        role="dialog"
                        aria-label={motionActiveInput === 'image' ? (motionLocal ? 'Reference image' : 'Character image') : (motionLocal ? 'Driving video' : 'Motion video')}
                        data-testid="motion-input-modal"
                    >
                        <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[linear-gradient(180deg,rgba(20,16,32,0.97),rgba(9,8,15,0.98))] p-4 shadow-[0_24px_80px_-12px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
                            <span aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-violet-300/30 to-transparent" />
                            <div className="mb-3 flex items-center justify-between">
                                <span className="flex items-center gap-2 text-sm font-semibold text-white">
                                    {motionActiveInput === 'image' ? (
                                        <><span className="flex h-7 w-7 items-center justify-center rounded-lg border border-violet-300/20 bg-violet-400/10"><ImageIcon className="h-3.5 w-3.5 text-violet-200" /></span> {motionLocal ? 'Reference image' : 'Character image'}</>
                                    ) : (
                                        <><span className="flex h-7 w-7 items-center justify-center rounded-lg border border-pink-300/20 bg-pink-400/10"><Film className="h-3.5 w-3.5 text-pink-200" /></span> {motionLocal ? 'Driving video' : 'Motion video'}</>
                                    )}
                                </span>
                                <button type="button" onClick={() => setMotionActiveInput(null)} aria-label="Close" className="rounded-lg p-1.5 text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60">
                                    <X className="h-4 w-4" />
                                </button>
                            </div>

                            {motionActiveInput === 'image' && motionCharacterImage ? (
                                <div className="relative mb-3 aspect-video overflow-hidden rounded-xl border border-white/10 bg-black">
                                    <img src={motionCharacterImage} alt="Character" className="h-full w-full object-contain" />
                                    <button type="button" onClick={clearMotionImage} aria-label="Remove image" className="absolute right-2 top-2 rounded-full bg-black/70 p-1.5 text-white/80 backdrop-blur transition-colors hover:bg-red-500/90 hover:text-white">
                                        <X size={14} />
                                    </button>
                                </div>
                            ) : motionActiveInput === 'video' && motionVideoFile ? (
                                <div className="relative mb-3 aspect-video overflow-hidden rounded-xl border border-white/10 bg-black">
                                    <video
                                        src={motionVideoPreview || ''}
                                        className="h-full w-full object-cover"
                                        muted
                                        loop
                                        autoPlay
                                        playsInline
                                        onLoadedMetadata={handleMotionVideoLoad}
                                    />
                                    <button type="button" onClick={clearMotionVideo} aria-label="Remove video" className="absolute right-2 top-2 rounded-full bg-black/70 p-1.5 text-white/80 backdrop-blur transition-colors hover:bg-red-500/90 hover:text-white">
                                        <X size={14} />
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => (motionActiveInput === 'image' ? motionImageInputRef : motionVideoInputRef).current?.click()}
                                    className={`mb-3 flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/12 bg-white/[0.02] transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                                        motionActiveInput === 'image' ? 'hover:border-violet-400/40 hover:bg-violet-400/[0.04]' : 'hover:border-pink-400/40 hover:bg-pink-400/[0.04]'
                                    }`}
                                >
                                    {motionActiveInput === 'image' ? <ImageIcon className="h-8 w-8 text-white/30" /> : <Film className="h-8 w-8 text-white/30" />}
                                    <span className="text-[13px] font-medium text-white/75">Click to upload {motionActiveInput === 'image' ? 'an image' : 'a video'}</span>
                                </button>
                            )}
                            {motionActiveInput === 'video' && (
                                <p className="mb-3 text-[11px] leading-snug text-white/40">{describeVideoLimits(motionSel.video)}</p>
                            )}

                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => (motionActiveInput === 'image' ? motionImageInputRef : motionVideoInputRef).current?.click()}
                                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-[12px] font-medium text-white/80 transition-all hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60"
                                >
                                    <Upload className="h-3.5 w-3.5" />
                                    {motionActiveInput === 'image' ? (motionCharacterImage ? 'Replace' : 'Upload') : (motionVideoFile ? 'Replace' : 'Upload')}
                                </button>
                                {motionActiveInput === 'image' && (
                                    <button
                                        type="button"
                                        onClick={() => { setShowHistorySelector(true); setMotionActiveInput(null); }}
                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-[12px] font-medium text-white/80 transition-all hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60"
                                    >
                                        <HistoryIcon className="h-3.5 w-3.5" />
                                        From history
                                    </button>
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
            {/* Video Compression Confirmation Modal */}
            {showCompressModal && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => { compressResolveRef.current?.(false); setShowCompressModal(false); }}>
                    <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-white/10 overflow-hidden" style={{ background: 'linear-gradient(to bottom, rgba(14,14,20,0.98), rgba(8,8,12,0.98))' }} onClick={e => e.stopPropagation()}>
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/30 to-transparent" />
                        <div className="p-6 text-center">
                            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-amber-500/15 border border-amber-500/20 flex items-center justify-center">
                                <Film className="w-7 h-7 text-amber-400" />
                            </div>
                            <h3 className="text-lg font-bold text-white mb-1">Large Video Upload</h3>
                            <p className="text-sm text-neutral-400 mb-4">
                                Your video is <span className="text-white font-medium">{motionVideoFile ? (motionVideoFile.size / (1024 * 1024)).toFixed(1) : '?'}MB</span>. It will be uploaded to cloud storage first to preserve quality.
                            </p>
                            <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-3 mb-5 text-left space-y-2">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-neutral-500">Original quality</span>
                                    <span className="text-emerald-400">Preserved</span>
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-neutral-500">Upload method</span>
                                    <span className="text-white">Cloud storage</span>
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-neutral-500">Extra cost</span>
                                    <span className="text-emerald-400 font-bold">Free</span>
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => { compressResolveRef.current?.(false); setShowCompressModal(false); }}
                                    className="flex-1 px-4 py-2.5 rounded-xl text-sm font-medium text-neutral-400 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={() => { compressResolveRef.current?.(true); }}
                                    className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-90 transition-opacity"
                                >
                                    Upload & Continue
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default UnifiedStudio;
