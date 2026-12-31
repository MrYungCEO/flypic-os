'use client';

import { useFeature } from '@/hooks/useFeature';
import React, { useState, useRef, useEffect } from 'react';
import {
    ArrowLeft, Upload, Download, Sparkles, Settings, X, Loader2, Info,
    Image as ImageIcon, History as HistoryIcon, RotateCcw, Edit3, Wand2,
    Eraser, PaintBucket, ZoomIn, Layers, ChevronLeft, ChevronRight, Heart,
    BookOpen, Palette, Maximize2, Share2, Coins, FileImage
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { generateImagesBatch, enhancePrompt, fileToBase64 } from '../services/geminiService';
import { GeneratedImage } from '../types';
import { Button } from './ui/Button';
import { Switch } from './ui/Switch';
import { PhotoViewer } from './ui/PhotoViewer';
import { getActiveGenerationModels } from '@/app/app/actions';
import { InteractiveBackground } from './InteractiveBackground';
import StarBorder from './StarBorder';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import { ImageHistorySelector } from './ImageHistorySelector';
import { PromptLibraryModal } from './PromptLibraryModal';
import { HistoryMasonryPreview } from './HistoryMasonryPreview';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from './byok/ModelReadinessBadge';

interface GenerateTabProps {
    onImageGenerated: (image: GeneratedImage) => void;
    onEditImage: (imageUrl: string) => void;
    theme?: Theme;
}

interface Model {
    modelId: string;
    name: string;
    isDefault: boolean;
    description?: string;
}

export const GenerateTab: React.FC<GenerateTabProps> = ({ onImageGenerated, onEditImage, theme = DEFAULT_THEME }) => {
    // State from GenerateTab
    const [prompt, setPrompt] = useState('');
    // Counter of in-flight submissions. Each click of Generate increments this
    // and decrements when its batch resolves — so multiple generations can be
    // queued server-side without the button locking up.
    const [activeCount, setActiveCount] = useState(0);
    const activeSubmissionRef = useRef(0);
    const isGenerating = activeCount > 0;
    const [useEnhancement, setUseEnhancement] = useState(false);
    const [enhancedPromptDisplay, setEnhancedPromptDisplay] = useState<string | null>(null);
    const [batchSize, setBatchSize] = useState(1);
    const batchFeature = useFeature('batch');
    const [currentBatch, setCurrentBatch] = useState<GeneratedImage[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [availableModels, setAvailableModels] = useState<Model[]>([]);
    const [selectedModel, setSelectedModel] = useState<Model | null>(null);
    const [aspectRatio, setAspectRatio] = useState('1:1');
    const [viewerOpen, setViewerOpen] = useState(false);
    const [refreshGridTrigger, setRefreshGridTrigger] = useState(0);

    // UI State
    const [error, setError] = useState<string | null>(null);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const { requireReady, sortByReadiness } = useProviderReadiness();
    const [showBatchSelector, setShowBatchSelector] = useState(false);
    const [imageAspectRatio, setImageAspectRatio] = useState<number>(1);
    const [isFavorited, setIsFavorited] = useState(false);
    const [referenceImages, setReferenceImages] = useState<string[]>([]);
    const MAX_REFERENCE_IMAGES = 5;
    const [showHistorySelector, setShowHistorySelector] = useState(false);
    const [showPromptLibrary, setShowPromptLibrary] = useState(false);

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        // Check if adding these files would exceed maximum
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

            if (files.length > remainingSlots) {
                setError(`Added ${remainingSlots} images. Maximum ${MAX_REFERENCE_IMAGES} total reached.`);
            }
        } catch (err) {
            console.error("Failed to upload images", err);
            setError("Failed to upload reference images");
        }
        // Reset input
        e.target.value = '';
    };

    const handleHistorySelect = (imageUrls: string[]) => {
        const remainingSlots = MAX_REFERENCE_IMAGES - referenceImages.length;
        const imagesToAdd = imageUrls.slice(0, remainingSlots);
        setReferenceImages(prev => [...prev, ...imagesToAdd]);

        if (imageUrls.length > remainingSlots) {
            setError(`Added ${remainingSlots} images. Maximum ${MAX_REFERENCE_IMAGES} total reached.`);
        }
    };

    const removeReferenceImage = (index: number) => {
        setReferenceImages(prev => prev.filter((_, i) => i !== index));
    };

    // Load models
    const searchParams = useSearchParams();
    const modelParam = searchParams?.get('model');

    useEffect(() => {
        getActiveGenerationModels().then((models: { modelId: string, name: string, isDefault: boolean }[]) => {
            const mappedModels = models.map(m => ({ ...m, description: 'High fidelity generative model' }));
            setAvailableModels(mappedModels);

            let targetModel = null;
            if (modelParam) {
                targetModel = mappedModels.find(m => m.modelId === modelParam);
            }

            if (!targetModel) {
                targetModel = mappedModels.find(m => m.isDefault);
            }

            if (targetModel) setSelectedModel(targetModel);
            else if (mappedModels.length > 0) setSelectedModel(mappedModels[0]);
        }).catch(err => console.error("Failed to fetch models", err));
    }, [modelParam]);

    const handleGenerate = async () => {
        if (!prompt.trim()) {
            setError('Please enter a prompt');
            return;
        }
        // Batch (more than one image at a time) is a plan feature.
        if (batchSize > 1 && !batchFeature.requireFeature()) return;

        setError(null);
        setEnhancedPromptDisplay(null);

        // Snapshot inputs so concurrent submissions don't race on state changes
        const submissionId = ++activeSubmissionRef.current;
        const capturedPrompt = prompt;
        const capturedBatchSize = batchSize;
        const capturedModel = selectedModel?.modelId || '';
        const capturedAspectRatio = aspectRatio;
        const capturedRefs = referenceImages.length > 0 ? [...referenceImages] : undefined;
        const capturedEnhance = useEnhancement;
        const isLatest = () => activeSubmissionRef.current === submissionId;

        setActiveCount(c => c + 1);

        // Show placeholders for this submission in the main viewer
        const placeholders: GeneratedImage[] = Array.from({ length: capturedBatchSize }).map((_, i) => ({
            id: `loading-${Date.now()}-${i}`,
            url: '',
            prompt: capturedPrompt,
            timestamp: Date.now(),
            type: 'generated',
            status: 'loading'
        }));
        setCurrentBatch(placeholders);
        setSelectedIndex(0);

        try {
            let finalPrompt = capturedPrompt;
            if (capturedEnhance) {
                finalPrompt = await enhancePrompt(capturedPrompt);
                if (finalPrompt !== capturedPrompt && isLatest()) {
                    setEnhancedPromptDisplay(finalPrompt);
                    setCurrentBatch(prev => prev.map(p => ({ ...p, prompt: finalPrompt })));
                }
            }

            await generateImagesBatch(
                finalPrompt,
                capturedBatchSize,
                capturedModel,
                capturedAspectRatio,
                capturedRefs,
                (index, url, error) => {
                    const generatedImage: GeneratedImage = {
                        id: `${Date.now()}-${index}`,
                        url: url || '',
                        prompt: finalPrompt,
                        timestamp: Date.now(),
                        type: 'generated',
                        status: url ? 'success' : 'failed',
                        error: error
                    };

                    // Always save to history regardless of whether this submission
                    // is still the visible one — older batches keep completing in
                    // the background and land in the grid.
                    onImageGenerated(generatedImage);

                    if (isLatest()) {
                        setCurrentBatch(prev => prev.map((img, i) =>
                            i === index ? generatedImage : img
                        ));
                    }
                }
            );

        } catch (error: any) {
            console.error(error);
            if (isLatest()) {
                setError("Failed to generate images. Please try again.");
            }
        } finally {
            setActiveCount(c => Math.max(0, c - 1));
            setRefreshGridTrigger(prev => prev + 1);
        }
    };

    const currentImage = currentBatch[selectedIndex];

    const handleDownload = async () => {
        if (!currentImage) return;
        try {
            const response = await fetch(currentImage.url);
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `generated-${Date.now()}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        } catch (err) {
            setError('Failed to download image');
        }
    };

    const handleDownloadAsGif = async () => {
        if (!currentImage) return;
        try {
            const response = await fetch(currentImage.url);
            const blob = await response.blob();
            const img = new Image();
            const imageUrl = URL.createObjectURL(blob);

            await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
                img.src = imageUrl;
            });

            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            ctx?.drawImage(img, 0, 0);

            canvas.toBlob((gifBlob) => {
                if (!gifBlob) return;
                const url = URL.createObjectURL(gifBlob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `generated-${Date.now()}.gif`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                URL.revokeObjectURL(imageUrl);
            }, 'image/gif');
        } catch (err) {
            setError('Failed to download as GIF');
        }
    };

    const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
        const img = e.currentTarget;
        const ratio = img.naturalWidth / img.naturalHeight;
        setImageAspectRatio(ratio);
    };

    return (
        <div className="h-full relative flex flex-col bg-transparent text-white overflow-hidden">

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col items-center justify-between px-0 pt-6 pb-32 overflow-y-auto scrollbar-styled relative z-10">
                <div className={`flex-1 flex flex-col items-center justify-center text-center w-full ${(currentImage || isGenerating) ? 'max-w-5xl mx-auto px-6 space-y-6' : ''}`}>

                    {/* Image Display */}
                    {(currentImage || isGenerating) && (
                        <div className="relative w-full max-w-3xl group">
                            <StarBorder
                                as="div"
                                className="w-full h-full rounded-2xl overflow-hidden shadow-2xl relative"
                                color="cyan"
                                speed="5s"
                                style={{
                                    aspectRatio: isGenerating ? '1/1' : imageAspectRatio,
                                    boxShadow: currentImage ? '0 0 60px -20px rgba(168, 85, 247, 0.3)' : 'none'
                                }}
                            >
                                {currentImage && currentImage.status === 'failed' ? (
                                    <div className="w-full h-full bg-red-900/10 flex flex-col items-center justify-center border border-red-500/20 p-6 text-center animate-fade-in-up">
                                            <>
                                                <div className="bg-red-500/10 p-3 rounded-full mb-4">
                                                    <Info className="w-8 h-8 text-red-500" strokeWidth={1.5} />
                                                </div>
                                                <span className="text-red-400 font-light tracking-widest text-sm uppercase mb-2">Generation Failed</span>
                                                <p className="text-red-200/60 text-[10px] font-mono mt-1 px-4 line-clamp-2 max-w-xs">{currentImage.error || 'Check console details'}</p>
                                            </>
                                    </div>
                                ) : currentImage && currentImage.url ? (
                                    <img
                                        src={currentImage.url}
                                        alt="Generated"
                                        className="w-full h-full object-contain animate-fade-in-up"
                                        onLoad={handleImageLoad}
                                        onClick={() => setViewerOpen(true)}
                                    />
                                ) : (
                                    <div className="w-full h-full bg-white/5 animate-pulse" />
                                )}

                                {/* Hover Overlay */}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

                                {/* Actions Overlay */}
                                <div className="absolute top-4 right-4 flex flex-col gap-2 z-10 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-x-4 group-hover:translate-x-0">
                                    <button
                                        onClick={() => onEditImage(currentImage.url)}
                                        className="p-3 rounded-full backdrop-blur-xl bg-black/40 hover:bg-purple-500 border border-white/10 text-white transition-all duration-300 hover:scale-110 shadow-lg"
                                        title="Edit"
                                        disabled={!currentImage.url}
                                    >
                                        <Wand2 className="w-4 h-4" strokeWidth={1.5} />
                                    </button>
                                    <button
                                        onClick={handleDownload}
                                        className="p-3 rounded-full backdrop-blur-xl bg-black/40 hover:bg-purple-500 border border-white/10 text-white transition-all duration-300 hover:scale-110 shadow-lg"
                                        title="Download"
                                    >
                                        <Download className="w-4 h-4" strokeWidth={1.5} />
                                    </button>
                                    <button
                                        onClick={handleDownloadAsGif}
                                        className="p-3 rounded-full backdrop-blur-xl bg-black/40 hover:bg-purple-500 border border-white/10 text-white transition-all duration-300 hover:scale-110 shadow-lg"
                                        title="Download as GIF"
                                    >
                                        <FileImage className="w-4 h-4" strokeWidth={1.5} />
                                    </button>
                                    <button
                                        onClick={() => setIsFavorited(!isFavorited)}
                                        className={`p-3 rounded-full backdrop-blur-xl ${isFavorited ? 'bg-purple-500' : 'bg-black/40'} hover:bg-purple-500 border border-white/10 text-white transition-all duration-300 hover:scale-110 shadow-lg`}
                                        title="Favorite"
                                    >
                                        <Heart className={`w-4 h-4 ${isFavorited ? 'fill-white' : ''}`} strokeWidth={1.5} />
                                    </button>
                                    <button
                                        onClick={() => setViewerOpen(true)}
                                        className="p-3 rounded-full backdrop-blur-xl bg-black/40 hover:bg-purple-500 border border-white/10 text-white transition-all duration-300 hover:scale-110 shadow-lg"
                                        title="Expand"
                                    >
                                        <Maximize2 className="w-4 h-4" strokeWidth={1.5} />
                                    </button>
                                </div>

                                {/* Batch Navigation Overlay */}
                                {currentBatch.length > 1 && (
                                    <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2 z-30 p-2 opacity-100 transition-opacity duration-300">
                                        {currentBatch.map((_, idx) => (
                                            <button
                                                key={idx}
                                                onClick={(e) => { e.stopPropagation(); setSelectedIndex(idx); }}
                                                className={`h-1.5 rounded-full transition-all duration-300 ${idx === selectedIndex ? 'bg-purple-500 w-8' : 'bg-white/30 hover:bg-white/60 w-2'}`}
                                            />
                                        ))}
                                    </div>
                                )}

                                {/* Loading State */}
                                {isGenerating && (
                                    <div className="absolute inset-0 z-20 bg-transparent flex flex-col items-center justify-center">
                                        <Loader2 className="w-12 h-12 text-purple-400 animate-spin mb-6" strokeWidth={1} />
                                        <div className="flex flex-col items-center space-y-2">
                                            <span className="text-white font-light text-2xl tracking-[0.3em] animate-pulse">RENDERING</span>
                                            <span className="text-purple-300/60 text-xs font-mono tracking-wider uppercase">
                                                {useEnhancement && !enhancedPromptDisplay ? 'Enhancing Prompt matrix...' : 'Constructing pixels...'}
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </StarBorder>
                        </div>
                    )}

                    {/* History Grid - Full Page when idle, Faded BG when generating */}
                    {!currentImage && (
                        <div className={`${isGenerating ? 'absolute inset-0 z-0' : 'w-full h-full'}`}>
                            <HistoryMasonryPreview
                                refreshTrigger={refreshGridTrigger}
                                maxItems={24}
                                onUseAsReference={isGenerating ? undefined : (imageUrl) => {
                                    setReferenceImages(prev => {
                                        if (prev.length < MAX_REFERENCE_IMAGES) {
                                            return [...prev, imageUrl];
                                        }
                                        return prev;
                                    });
                                }}
                                onUsePrompt={isGenerating ? undefined : (p) => setPrompt(p)}
                                fullPage={true}
                                faded={isGenerating}
                                infiniteScroll={true}
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* Bottom Controls Bar */}
            <div className="absolute bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] lg:bottom-8 left-3 right-3 lg:left-6 lg:right-6 z-40">
                <div className="w-full max-w-7xl mx-auto space-y-4">
                    {error && (
                        <div className="backdrop-blur-xl bg-red-900/40 border border-red-500/20 rounded-2xl p-4 flex items-center gap-3 animate-fade-in-up">
                            <Info className="w-5 h-5 text-red-400 flex-shrink-0" strokeWidth={1.5} />
                            <span className="text-red-200 text-sm font-light tracking-wide">{error}</span>
                            <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-white"><X className="w-4 h-4" /></button>
                        </div>
                    )}


                    {referenceImages.length > 0 && (
                        <div className="backdrop-blur-xl bg-purple-500/10 border border-purple-500/20 rounded-2xl p-2 lg:p-3 animate-fade-in-up">
                            <div className="flex items-center gap-2 mb-1.5 lg:mb-2">
                                <span className="text-purple-300 text-[10px] font-bold uppercase tracking-widest">Reference</span>
                                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 text-[9px] font-bold">{referenceImages.length}/{MAX_REFERENCE_IMAGES}</span>
                                {referenceImages.length > 1 && (
                                    <button
                                        onClick={() => setReferenceImages([])}
                                        className="ml-auto text-[9px] text-purple-400 hover:text-white transition-colors uppercase tracking-wider font-bold"
                                    >
                                        Clear All
                                    </button>
                                )}
                            </div>
                            <div className="flex gap-1.5 lg:gap-2 overflow-x-auto scrollbar-styled pb-1">
                                {referenceImages.map((img, idx) => (
                                    <div key={idx} className="relative flex-shrink-0 w-12 h-12 lg:w-16 lg:h-16 rounded-lg overflow-hidden border border-white/10 group">
                                        <img src={img} alt={`Reference ${idx + 1}`} className="w-full h-full object-cover" />
                                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                            <button
                                                onClick={() => removeReferenceImage(idx)}
                                                className="p-1 bg-red-500/80 hover:bg-red-500 rounded-full text-white transition-colors"
                                                title="Remove"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}


                    {enhancedPromptDisplay && (
                        <div className="backdrop-blur-xl bg-purple-500/10 border border-purple-500/20 rounded-2xl p-3 flex items-start gap-3 animate-fade-in-up">
                            <Wand2 className="w-4 h-4 text-purple-400 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
                            <div className="flex-1">
                                <span className="text-purple-300 text-[10px] font-bold uppercase tracking-widest block mb-1">Prompt Enhanced</span>
                                <p className="text-purple-100/80 text-xs font-light italic line-clamp-2">"{enhancedPromptDisplay}"</p>
                            </div>
                            <button onClick={() => setEnhancedPromptDisplay(null)} className="text-purple-400 hover:text-white"><X className="w-3 h-3" /></button>
                        </div>
                    )}

                    <StarBorder
                        as="div"
                        color={theme?.uiColors?.buttonGradient?.includes('purple') ? "rgba(168, 85, 247, 0.7)" :
                            theme?.uiColors?.buttonGradient?.includes('cyan') ? "rgba(6, 182, 212, 0.7)" :
                                theme?.uiColors?.buttonGradient?.includes('green') ? "rgba(34, 197, 94, 0.7)" :
                                    "rgba(168, 85, 247, 0.7)"}
                        speed="5s"
                        thickness={1}
                        className="backdrop-blur-3xl bg-black/80 lg:bg-black/60 border border-white/5 rounded-2xl lg:rounded-[2.5rem] p-2.5 lg:p-3 lg:pr-3 lg:pl-6 shadow-2xl shadow-black/50 ring-1 ring-white/5 w-full"
                    >
                        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2 lg:gap-4">

                            {/* Mobile Top Actions */}
                            <div className="flex lg:hidden items-center justify-between gap-2">
                                <div className="flex items-center gap-1">
                                    <button
                                        onClick={() => setShowSettingsModal(true)}
                                        className="p-2 rounded-lg bg-white/5 text-white/70 hover:text-white"
                                        title="Settings"
                                    >
                                        <Settings className="w-4 h-4" />
                                    </button>
                                    <label className="p-2 rounded-lg bg-white/5 text-white/70 hover:text-white cursor-pointer" title="Upload">
                                        <Upload className="w-4 h-4" />
                                        <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                                    </label>
                                    <button
                                        onClick={() => setShowHistorySelector(true)}
                                        className="p-2 rounded-lg bg-white/5 text-white/70 hover:text-white"
                                        title="Select from History"
                                    >
                                        <HistoryIcon className="w-4 h-4" />
                                    </button>
                                    <button
                                        onClick={() => setShowPromptLibrary(true)}
                                        className="p-2 rounded-lg bg-white/5 text-white/70 hover:text-white"
                                        title="Prompt Library"
                                    >
                                        <BookOpen className="w-4 h-4" />
                                    </button>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <Switch
                                        checked={useEnhancement}
                                        onChange={setUseEnhancement}
                                        label=""
                                    />
                                    <span className="text-[9px] uppercase font-bold text-white/50 tracking-widest">Enhance</span>
                                </div>
                            </div>

                            {/* Mobile Parameter Pills (Model / Ratio / Batch) */}
                            <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto scrollbar-styled -mx-0.5 px-0.5">
                                <button
                                    onClick={() => setShowModelSelector(true)}
                                    className="flex-shrink-0 h-7 px-2.5 rounded-full bg-white/5 border border-white/10 flex items-center gap-1.5"
                                >
                                    <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">Model</span>
                                    <span className={`text-[11px] font-bold text-transparent bg-clip-text bg-gradient-to-r ${theme.uiColors.textGradient} truncate max-w-[110px]`}>
                                        {selectedModel?.name || 'SELECT'}
                                    </span>
                                    <ChevronRight className="w-3 h-3 text-neutral-600" />
                                </button>
                                <button
                                    onClick={() => setShowSettingsModal(true)}
                                    className="flex-shrink-0 h-7 px-2.5 rounded-full bg-white/5 border border-white/10 flex items-center gap-1.5"
                                >
                                    <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">Ratio</span>
                                    <span className="text-[11px] font-bold text-white">{aspectRatio}</span>
                                </button>
                                <button
                                    onClick={() => setBatchSize(prev => prev === 1 ? 2 : prev === 2 ? 4 : 1)}
                                    className={`flex-shrink-0 h-7 px-2.5 rounded-full border flex items-center gap-1.5 ${
                                        batchSize > 1
                                            ? `${theme.uiColors.bgSecondary} ${theme.uiColors.border}`
                                            : 'bg-white/5 border-white/10'
                                    }`}
                                    title="Tap to cycle batch size"
                                >
                                    <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">Batch</span>
                                    <span className={`text-[11px] font-bold ${batchSize > 1 ? theme.uiColors.textPrimary : 'text-white'}`}>×{batchSize}</span>
                                </button>
                            </div>


                            <div className="hidden lg:flex flex-shrink-0 items-center gap-2">
                                <button
                                    onClick={() => setShowSettingsModal(true)}
                                    className="p-2 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all duration-300"
                                    title="Settings"
                                >
                                    <Settings className="w-6 h-6" strokeWidth={1.5} />
                                </button>

                                <label className="p-2 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all duration-300 cursor-pointer" title="Upload Reference Image">
                                    <Upload className="w-6 h-6" strokeWidth={1.5} />
                                    <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                                </label>

                                <button
                                    onClick={() => setShowHistorySelector(true)}
                                    className="p-2 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all duration-300"
                                    title="Select from History"
                                >
                                    <HistoryIcon className="w-6 h-6" strokeWidth={1.5} />
                                </button>

                                <button
                                    onClick={() => setShowPromptLibrary(true)}
                                    className="p-2 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all duration-300"
                                    title="Prompt Library"
                                >
                                    <BookOpen className="w-6 h-6" strokeWidth={1.5} />
                                </button>
                            </div>

                            <div className="flex-1 lg:py-1 flex flex-col justify-center">
                                <input
                                    type="text"
                                    value={prompt}
                                    onChange={(e) => setPrompt(e.target.value)}
                                    placeholder="Describe your imagination..."
                                    className="w-full bg-transparent border-0 text-white text-sm lg:text-xl font-light placeholder-white/30 focus:ring-0 focus:outline-none h-10 lg:h-14 tracking-wide"
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            handleGenerate();
                                        }
                                    }}
                                />

                                {/* Desktop Toolbar */}
                                <div className="hidden lg:flex items-center gap-4 mt-1">
                                    {/* Model Selector */}
                                    <button
                                        onClick={() => setShowModelSelector(true)}
                                        className={`flex-shrink-0 h-8 px-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/5 hover:${theme.uiColors.border} transition-all duration-300 flex items-center gap-2 group whitespace-nowrap overflow-hidden`}
                                    >
                                        <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest group-hover:text-white transition-colors">Model</span>
                                        <div className="w-px h-3 bg-white/10 mx-0.5"></div>
                                        <span className={`text-xs font-bold text-transparent bg-clip-text bg-gradient-to-r ${theme.uiColors.textGradient} group-hover:from-white group-hover:to-white transition-all truncate max-w-[150px]`}>
                                            {selectedModel?.name || 'SELECT'}
                                        </span>
                                        <ChevronRight className={`w-3 h-3 text-neutral-600 group-hover:${theme.uiColors.textPrimary} transition-colors ml-0.5`} />
                                    </button>

                                    {/* Aspect Ratio */}
                                    <button
                                        onClick={() => setShowSettingsModal(true)}
                                        className={`text-xs font-medium text-neutral-400 hover:${theme.uiColors.textPrimary} transition-colors uppercase tracking-wider flex items-center gap-2`}
                                    >
                                        RATIO: <span className="text-white">{aspectRatio}</span>
                                    </button>

                                    {/* Batch Size Slider */}
                                    <div className="relative z-50">
                                        <button
                                            onClick={() => setBatchSize(prev => prev === 1 ? 4 : prev === 4 ? 1 : prev + 1)} // Quick cycle or open menu
                                            className={`text-[10px] font-medium transition-all duration-300 border px-2 py-1 rounded uppercase tracking-wider flex items-center gap-1.5 ${batchSize > 1 ? `${theme.uiColors.textPrimary} ${theme.uiColors.border} ${theme.uiColors.bgSecondary}` : 'text-neutral-500 border-white/10 hover:border-white/20'}`}
                                            title="Click to cycle batch size or hover for slider"
                                            onMouseEnter={() => setShowBatchSelector(true)}
                                        >
                                            BATCH: <span className={batchSize > 1 ? 'text-white' : ''}>{batchSize}</span>
                                        </button>

                                        {/* Hover Slider Dropdown */}
                                        <div
                                            className={`absolute bottom-full left-0 mb-2 p-3 bg-[#0a0a0a] border border-white/10 rounded-xl shadow-xl transition-all duration-300 w-32 ${showBatchSelector ? 'opacity-100 translate-y-0 visible' : 'opacity-0 translate-y-2 invisible pointer-events-none'}`}
                                            onMouseEnter={() => setShowBatchSelector(true)}
                                            onMouseLeave={() => setShowBatchSelector(false)}
                                        >
                                            <div className="flex justify-between text-[10px] text-neutral-400 mb-1">
                                                <span>1</span>
                                                <span className="text-white font-bold">{batchSize}</span>
                                                <span>4</span>
                                            </div>
                                            <input
                                                type="range"
                                                min="1"
                                                max="4"
                                                step="1"
                                                value={batchSize}
                                                onChange={(e) => setBatchSize(parseInt(e.target.value))}
                                                className={`w-full ${theme.uiColors.accent} h-1 bg-white/10 rounded-lg appearance-none cursor-pointer`}
                                            />
                                        </div>
                                    </div>

                                    <div className="ml-auto flex items-center gap-4">
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                checked={useEnhancement}
                                                onChange={setUseEnhancement}
                                                label=""
                                            />
                                            <span className={`text-[10px] font-medium tracking-wider uppercase ${useEnhancement ? theme.uiColors.textPrimary : 'text-neutral-500'}`}>
                                                Enhance
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <button
                                onClick={handleGenerate}
                                disabled={!prompt.trim()}
                                title={isGenerating ? `${activeCount} generating — click to queue another` : 'Generate'}
                                className={`relative flex-shrink-0 h-11 lg:h-16 px-4 lg:px-8 rounded-xl lg:rounded-[2rem] bg-gradient-to-r ${theme.uiColors.buttonGradient} ${theme.uiColors.buttonHover} text-white font-bold text-xs lg:text-sm uppercase tracking-widest transition-all duration-300 hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 shadow-lg ${theme.uiColors.shadow} flex items-center justify-center gap-2 lg:gap-3 w-full lg:w-auto`}
                            >
                                <div className="flex lg:flex-col items-center gap-2 lg:gap-0 lg:-my-1">
                                    <div className="flex items-center gap-1.5 lg:gap-2">
                                        {isGenerating ? (
                                            <>
                                                <Loader2 className="w-4 h-4 lg:w-5 lg:h-5 animate-spin" />
                                                <span>QUEUE +1</span>
                                            </>
                                        ) : (
                                            <>
                                                <span>GENERATE</span>
                                                <Sparkles className={`w-3.5 h-3.5 lg:w-4 lg:h-4 ${theme.uiColors.textHighlight}`} strokeWidth={2} />
                                            </>
                                        )}
                                    </div>
                                    <span className="hidden sm:inline text-[10px] opacity-80 lg:opacity-100 lg:text-xs">
                                        {selectedModel && <ModelReadinessBadge short model={{ ...selectedModel, provider: (selectedModel as any).provider, type: 'image' }} />}
                                    </span>
                                </div>
                                {activeCount > 0 && (
                                    <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-white text-black text-[10px] font-bold flex items-center justify-center shadow-lg">
                                        {activeCount}
                                    </span>
                                )}
                            </button>
                        </div>
                    </StarBorder>
                </div>
            </div>

            {/* Model Selector Modal */}
            {showModelSelector && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-xl z-50 flex items-center justify-center p-4 animate-fade-in-up">
                    <div className="bg-[#0a0a0a] border border-white/10 rounded-3xl max-w-2xl w-full max-h-[80vh] flex flex-col shadow-2xl">
                        <div className="p-8 border-b border-white/5 flex items-center justify-between">
                            <h3 className="text-xl font-light tracking-wide text-white uppercase">Select Model</h3>
                            <button onClick={() => setShowModelSelector(false)} className="p-2 hover:bg-white/10 rounded-full transition-colors"><X className="w-5 h-5 text-neutral-400" strokeWidth={1.5} /></button>
                        </div>
                        <div className="p-6 overflow-y-auto scrollbar-styled space-y-2">
                            {sortByReadiness(availableModels, 'image').map((model) => (
                                <button
                                    key={model.modelId}
                                    onClick={() => {
                                        // Hard gate: a model without your key opens the setup modal instead of being selected.
                                        if (!requireReady({ ...model, provider: (model as any).provider, type: 'image' })) return;
                                        setSelectedModel(model); setShowModelSelector(false);
                                    }}
                                    className={`w-full p-4 rounded-2xl border text-left transition-all duration-300 group ${selectedModel?.modelId === model.modelId ? 'bg-purple-900/20 border-purple-500/50' : 'bg-white/5 border-white/5 hover:bg-white/10'}`}
                                >
                                    <div className="flex justify-between items-center">
                                        <div>
                                            <div className={`font-medium text-base mb-1 transition-colors ${selectedModel?.modelId === model.modelId ? 'text-purple-300' : 'text-white group-hover:text-purple-200'}`}>{model.name}</div>
                                            <div className="text-xs text-neutral-500 font-light tracking-wide">{model.description}</div>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <ModelReadinessBadge model={{ ...model, provider: (model as any).provider, type: 'image' }} />
                                            {selectedModel?.modelId === model.modelId && <div className="w-4 h-4 rounded-full bg-purple-500 shadow-lg shadow-purple-500/50" />}
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Settings Modal */}
            {showSettingsModal && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-xl z-50 flex items-center justify-center p-4 animate-fade-in-up">
                    <div className="bg-[#0a0a0a] border border-white/10 rounded-3xl max-w-lg w-full shadow-2xl">
                        <div className="p-8 border-b border-white/5 flex items-center justify-between">
                            <h3 className="text-xl font-light tracking-wide text-white uppercase">Settings</h3>
                            <button onClick={() => setShowSettingsModal(false)} className="p-2 hover:bg-white/10 rounded-full transition-colors"><X className="w-5 h-5 text-neutral-400" strokeWidth={1.5} /></button>
                        </div>
                        <div className="p-8 space-y-8">
                            <div>
                                <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-widest mb-4">Aspect Ratio</label>
                                <div className="grid grid-cols-3 gap-3">
                                    {['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'].map((r) => (
                                        <button
                                            key={r}
                                            onClick={() => setAspectRatio(r)}
                                            className={`py-3 rounded-xl border text-sm font-medium transition-all ${aspectRatio === r ? 'bg-purple-600 text-white border-purple-500 shadow-lg shadow-purple-900/20' : 'bg-white/5 border-white/5 text-neutral-400 hover:text-white hover:bg-white/10'}`}
                                        >
                                            {r}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-widest mb-4">Batch Size: <span className="text-white">{batchSize}</span></label>
                                <input
                                    type="range"
                                    min="1"
                                    max="4"
                                    step="1"
                                    value={batchSize}
                                    onChange={(e) => setBatchSize(parseInt(e.target.value))}
                                    className="w-full accent-purple-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                                />
                                <div className="flex justify-between text-[10px] text-neutral-600 mt-2 font-mono">
                                    <span>1</span><span>4</span>
                                </div>
                            </div>
                        </div>
                        <div className="p-6 border-t border-white/5 flex justify-end">
                            <Button onClick={() => setShowSettingsModal(false)} className="bg-white text-black hover:bg-neutral-200 rounded-xl px-6 py-2.5 font-medium text-sm">Done</Button>
                        </div>
                    </div>
                </div>
            )}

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
                variant="generate"
                bottomOffset={180}
            />

            <ImageHistorySelector
                isOpen={showHistorySelector}
                onClose={() => setShowHistorySelector(false)}
                onSelect={handleHistorySelect}
                multiSelect={true}
                maxSelections={MAX_REFERENCE_IMAGES - referenceImages.length}
            />

            <PromptLibraryModal
                isOpen={showPromptLibrary}
                onClose={() => setShowPromptLibrary(false)}
                onSelectPrompt={(p) => setPrompt(p)}
            />
        </div>
    );
};
