'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
    Wand2, Upload, Download, Eraser, Undo2, MousePointer2, Hand,
    ZoomIn, ZoomOut, Move, Image as ImageIcon, Layers, Settings,
    RotateCcw, Sparkles, AlertCircle, Check, X, Maximize2, Loader2, Info, ChevronDown, ChevronRight, FileImage
} from 'lucide-react';
import { editImageWithPrompt, fileToBase64 } from '../services/geminiService';
import { getActiveGenerationModels } from '@/app/app/actions';
import { GeneratedImage, AiModel } from '@/types';
import { Button } from './ui/Button';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import StarBorder from './StarBorder';
import { ImageHistorySelector } from './ImageHistorySelector';
import { PromptLibraryModal } from './PromptLibraryModal';
import { History as HistoryIcon, BookOpen } from 'lucide-react';

import { PhotoViewer } from './ui/PhotoViewer';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from './byok/ModelReadinessBadge';

interface EditTabProps {
    onImageGenerated: (image: GeneratedImage) => void;
    initialImage?: string | null;
    theme?: Theme;
}

export const EditTab: React.FC<EditTabProps> = ({ onImageGenerated, initialImage, theme = DEFAULT_THEME }) => {
    const [sourceImage, setSourceImage] = useState<string | null>(null);
    const [sourceMimeType, setSourceMimeType] = useState<string>('image/png');

    // Handle initial image from other tabs
    useEffect(() => {
        if (initialImage) {
            setSourceImage(initialImage);
        }
    }, [initialImage]);

    const [editPrompt, setEditPrompt] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);
    const [resultImage, setResultImage] = useState<GeneratedImage | null>(null);
    const [activeTool, setActiveTool] = useState<'select' | 'hand' | 'brush'>('select');
    const [zoom, setZoom] = useState(100);
    const [viewerOpen, setViewerOpen] = useState(false);
    const [showProperties, setShowProperties] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Model & AR State
    const [availableModels, setAvailableModels] = useState<AiModel[]>([]);
    const [selectedModel, setSelectedModel] = useState<AiModel | null>(null);
    const [showModelSelector, setShowModelSelector] = useState(false);
    const { requireReady, sortByReadiness } = useProviderReadiness();
    const [aspectRatio, setAspectRatio] = useState('1:1');
    const [refreshGridTrigger, setRefreshGridTrigger] = useState(0);
    const [referenceImages, setReferenceImages] = useState<string[]>([]);
    const MAX_REFERENCE_IMAGES = 5;
    const [showHistorySelector, setShowHistorySelector] = useState(false);
    const [showPromptLibrary, setShowPromptLibrary] = useState(false);

    useEffect(() => {
        getActiveGenerationModels().then((models: AiModel[]) => {
            setAvailableModels(models);
            const defaultModel = models.find((m: AiModel) => m.isDefault) || models[0];
            setSelectedModel(defaultModel);
        });
    }, []);

    // Panning State
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [lastMousePos, setLastMousePos] = useState({ x: 0, y: 0 });

    // Mouse event handlers for panning
    const handleMouseDown = (e: React.MouseEvent) => {
        if (activeTool === 'hand') {
            setIsDragging(true);
            setLastMousePos({ x: e.clientX, y: e.clientY });
        }
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (isDragging && activeTool === 'hand') {
            const dx = e.clientX - lastMousePos.x;
            const dy = e.clientY - lastMousePos.y;
            setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
            setLastMousePos({ x: e.clientX, y: e.clientY });
        }
    };

    const handleMouseUp = () => {
        setIsDragging(false);
    };

    // Mask Drawing State
    const maskCanvasRef = useRef<HTMLCanvasElement>(null);
    const [isDrawing, setIsDrawing] = useState(false);

    // Canvas drawing handlers
    const handleCanvasMouseDown = (e: React.MouseEvent) => {
        if (activeTool === 'brush' && maskCanvasRef.current) {
            setIsDrawing(true);
            const canvas = maskCanvasRef.current;
            const ctx = canvas.getContext('2d');
            if (ctx) {
                const rect = canvas.getBoundingClientRect();
                const x = (e.clientX - rect.left) * (canvas.width / rect.width);
                const y = (e.clientY - rect.top) * (canvas.height / rect.height);
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.strokeStyle = 'rgba(255, 0, 0, 0.5)';
                ctx.lineWidth = 20;
                ctx.lineCap = 'round';
            }
        }
    };

    const handleCanvasMouseMove = (e: React.MouseEvent) => {
        if (isDrawing && activeTool === 'brush' && maskCanvasRef.current) {
            const canvas = maskCanvasRef.current;
            const ctx = canvas.getContext('2d');
            if (ctx) {
                const rect = canvas.getBoundingClientRect();
                const x = (e.clientX - rect.left) * (canvas.width / rect.width);
                const y = (e.clientY - rect.top) * (canvas.height / rect.height);
                ctx.lineTo(x, y);
                ctx.stroke();
            }
        }
    };

    const handleCanvasMouseUp = () => {
        if (isDrawing) {
            setIsDrawing(false);
            if (maskCanvasRef.current) {
                const ctx = maskCanvasRef.current.getContext('2d');
                ctx?.closePath();
            }
        }
    };

    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            if (!file.type.startsWith('image/')) return;

            try {
                const base64 = await fileToBase64(file);
                setSourceImage(base64);
                setSourceMimeType(file.type);
                setResultImage(null);
                setError(null);
            } catch (error) {
                console.error("File reading error", error);
                setError("Failed to read image file.");
            }
        }
    };

    const handleReferenceImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
            console.error("Failed to upload reference images", err);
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

    const handleEdit = async () => {
        if (!sourceImage || !editPrompt.trim()) {
            setError("Please provide both a source image and instructions.");
            return;
        }

        setIsProcessing(true);
        setError(null);
        try {
            // Get mask if available and convert to API format
            let maskDataUrl = undefined;
            if (maskCanvasRef.current) {
                const originalCanvas = maskCanvasRef.current;
                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = originalCanvas.width;
                tempCanvas.height = originalCanvas.height;
                const ctx = tempCanvas.getContext('2d');

                if (ctx) {
                    ctx.drawImage(originalCanvas, 0, 0);
                    const imageData = ctx.getImageData(0, 0, tempCanvas.width, tempCanvas.height);
                    const data = imageData.data;
                    for (let i = 0; i < data.length; i += 4) {
                        const alpha = data[i + 3];
                        if (alpha > 0) {
                            data[i] = 255;
                            data[i + 1] = 255;
                            data[i + 2] = 255;
                            data[i + 3] = 255;
                        }
                    }
                    ctx.putImageData(imageData, 0, 0);
                    maskDataUrl = tempCanvas.toDataURL('image/png');
                }
            }

            const editedImageUrl = await editImageWithPrompt(
                sourceImage,
                sourceMimeType,
                editPrompt,
                maskDataUrl,
                selectedModel?.modelId,
                aspectRatio,
                referenceImages.length > 0 ? referenceImages : undefined
            );
            const newImage: GeneratedImage = {
                id: Date.now().toString(),
                url: editedImageUrl,
                prompt: `Edit: ${editPrompt}`,
                timestamp: Date.now(),
                type: 'edited'
            };
            setResultImage(newImage);
            onImageGenerated(newImage);
            setRefreshGridTrigger(prev => prev + 1);
        } catch (error) {
            setError("Failed to edit image.");
        } finally {
            setIsProcessing(false);
        }
    };

    const handleDownload = async () => {
        if (!resultImage) return;
        try {
            const response = await fetch(resultImage.url);
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `edited-${Date.now()}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        } catch (err) {
            setError('Failed to download image');
        }
    };

    const handleDownloadAsGif = async () => {
        if (!resultImage) return;
        try {
            const response = await fetch(resultImage.url);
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
                a.download = `edited-${Date.now()}.gif`;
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

    const ToolButton = ({ icon, active, onClick, title, disabled }: { icon: React.ReactNode, active?: boolean, onClick?: () => void, title?: string, disabled?: boolean }) => (
        <button
            onClick={onClick}
            disabled={disabled}
            title={title}
            className={`
            p-3 rounded-xl transition-all duration-300 group relative
            ${active
                    ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/30'
                    : 'text-neutral-500 hover:text-white hover:bg-white/10'
                }
            ${disabled ? 'opacity-30 cursor-not-allowed' : ''}
        `}
        >
            {React.cloneElement(icon as React.ReactElement<any>, { size: 20, strokeWidth: 1.5 })}

            {/* Tooltip */}
            <span className="absolute left-14 top-1/2 -translate-y-1/2 bg-black border border-white/10 text-white text-[10px] font-medium tracking-wide px-3 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">
                {title}
            </span>
        </button>
    );

    return (
        <div className="h-full relative flex flex-col bg-transparent text-white overflow-hidden">

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col items-center justify-between px-6 pt-12 pb-32 overflow-hidden relative z-10 pointer-events-none">
                {/* Canvas Background - Removed or made compatible */}
                {/* <div className="absolute inset-0 opacity-20 pointer-events-none" style={{ backgroundImage: 'radial-gradient(#4b4b4b 1px, transparent 1px)', backgroundSize: '30px 30px' }}></div> */}

                <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6 max-w-6xl mx-auto w-full z-10 pointer-events-auto">

                    {!sourceImage && (
                        <div className="flex flex-col items-center justify-center py-20 animate-fade-in">
                            <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                                <div className="absolute inset-0 bg-purple-500/20 rounded-full blur-3xl animate-pulse-slow"></div>
                                <div className="relative w-24 h-24 rounded-3xl bg-white/5 border border-white/10 backdrop-blur-xl flex items-center justify-center shadow-[0_0_30px_rgba(255,255,255,0.05)] transition-all duration-500 group-hover:scale-105 group-hover:border-purple-500/30 group-hover:shadow-[0_0_50px_rgba(168,85,247,0.2)]">
                                    <Upload className="w-10 h-10 text-white/80 animate-bounce-slow" strokeWidth={1} />
                                </div>

                                {/* Orbiting particles */}
                                <div className="absolute inset-0 rounded-3xl border border-white/5 animate-spin-slow pointer-events-none" style={{ animationDuration: '10s' }}></div>
                                <div className="absolute -inset-2 rounded-[2rem] border border-white/5 animate-spin-reverse-slow pointer-events-none opacity-50" style={{ animationDuration: '15s' }}></div>
                            </div>
                            <h2 className="mt-8 text-2xl font-light tracking-[0.2em] text-white/90 uppercase">Ready to Edit</h2>
                            <p className="mt-2 text-neutral-500 font-light tracking-wide text-sm">Upload an image to begin magic editing</p>
                        </div>
                    )}

                    {/* Image Display / Canvas */}
                    {(sourceImage || isProcessing) && (
                        <div
                            className={`relative w-full h-[45vh] sm:h-[60vh] min-h-[280px] max-w-4xl rounded-2xl overflow-hidden border border-purple-500/20 shadow-2xl group transition-all duration-500 flex items-center justify-center bg-black/40 backdrop-blur-sm ${activeTool === 'hand' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
                            style={{
                                boxShadow: '0 0 60px -20px rgba(168, 85, 247, 0.1)'
                            }}
                            onMouseDown={handleMouseDown}
                            onMouseMove={handleMouseMove}
                            onMouseUp={handleMouseUp}
                            onMouseLeave={handleMouseUp}
                        >
                            <div
                                className="relative transition-transform duration-75 ease-out will-change-transform"
                                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})` }}
                            >
                                <img
                                    src={resultImage ? resultImage.url : sourceImage!}
                                    alt="Workspace"
                                    className="max-h-full max-w-full object-contain pointer-events-none"
                                    onLoad={(e) => {
                                        if (maskCanvasRef.current) {
                                            maskCanvasRef.current.width = e.currentTarget.width;
                                            maskCanvasRef.current.height = e.currentTarget.height;
                                        }
                                    }}
                                />
                                <canvas
                                    ref={maskCanvasRef}
                                    className={`absolute inset-0 w-full h-full pointer-events-auto ${activeTool === 'brush' ? 'cursor-crosshair' : 'pointer-events-none'}`}
                                    onMouseDown={handleCanvasMouseDown}
                                    onMouseMove={handleCanvasMouseMove}
                                    onMouseUp={handleCanvasMouseUp}
                                    onMouseLeave={handleCanvasMouseUp}
                                />
                            </div>

                            {/* Floating Tool Bar (Left) */}
                            <div className="absolute left-4 top-1/2 -translate-y-1/2 flex flex-col gap-2 z-20">
                                <div className="flex flex-col gap-2 p-2 rounded-2xl bg-black/60 backdrop-blur-xl border border-white/10 shadow-xl">
                                    <ToolButton
                                        icon={<MousePointer2 />}
                                        active={activeTool === 'select'}
                                        onClick={() => setActiveTool('select')}
                                        title="Select"
                                    />
                                    <ToolButton
                                        icon={<Hand />}
                                        active={activeTool === 'hand'}
                                        onClick={() => setActiveTool('hand')}
                                        title="Pan"
                                    />
                                    <ToolButton
                                        icon={<Eraser />}
                                        active={activeTool === 'brush'}
                                        onClick={() => setActiveTool('brush')}
                                        title="Mask Brush"
                                    />
                                    <div className="h-px w-full bg-white/10 my-1"></div>
                                    <ToolButton
                                        icon={<ZoomIn />}
                                        onClick={() => setZoom(prev => Math.min(prev + 10, 200))}
                                        title="Zoom In"
                                    />
                                    <div className="text-[10px] text-center font-mono text-neutral-500">{zoom}%</div>
                                    <ToolButton
                                        icon={<ZoomOut />}
                                        onClick={() => setZoom(prev => Math.max(prev - 10, 10))}
                                        title="Zoom Out"
                                    />
                                </div>
                            </div>


                            {/* Actions Overlay (Top Right) */}
                            <div className="absolute top-4 right-4 flex flex-col gap-2 z-10 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-x-4 group-hover:translate-x-0">
                                {resultImage ? (
                                    <>
                                        <button
                                            onClick={() => setResultImage(null)}
                                            className="p-3 rounded-full backdrop-blur-xl bg-black/40 hover:bg-white/10 border border-white/10 text-white transition-all duration-300 hover:scale-110 shadow-lg"
                                            title="Undo"
                                        >
                                            <Undo2 className="w-4 h-4" strokeWidth={1.5} />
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
                                            onClick={() => setViewerOpen(true)}
                                            className="p-3 rounded-full backdrop-blur-xl bg-black/40 hover:bg-purple-500 border border-white/10 text-white transition-all duration-300 hover:scale-110 shadow-lg"
                                            title="Expand"
                                        >
                                            <Maximize2 className="w-4 h-4" strokeWidth={1.5} />
                                        </button>
                                    </>
                                ) : (
                                    <button
                                        onClick={() => setSourceImage(null)}
                                        className="p-3 rounded-full backdrop-blur-xl bg-red-500/20 hover:bg-red-500 border border-red-500/30 text-red-200 hover:text-white transition-all duration-300 hover:scale-110 shadow-lg"
                                        title="Clear Image"
                                    >
                                        <X className="w-4 h-4" strokeWidth={1.5} />
                                    </button>
                                )}
                            </div>

                            {/* Processing Overlay */}
                            {isProcessing && (
                                <div className="absolute inset-0 z-20 bg-black/60 backdrop-blur-md flex flex-col items-center justify-center">
                                    <Loader2 className="w-12 h-12 text-purple-400 animate-spin mb-6" strokeWidth={1} />
                                    <div className="flex flex-col items-center space-y-2">
                                        <span className="text-white font-light text-2xl tracking-[0.3em] animate-pulse">EDITING</span>
                                        <span className="text-purple-300/60 text-xs font-mono tracking-wider uppercase">
                                            Applying magic instructions...
                                        </span>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Bottom Controls Bar */}
            <div className="absolute bottom-8 left-6 right-6 z-40">
                <div className="w-full max-w-7xl mx-auto space-y-4">
                    {error && (
                        <div className="backdrop-blur-xl bg-red-900/40 border border-red-500/20 rounded-2xl p-4 flex items-center gap-3 animate-fade-in-up">
                            <Info className="w-5 h-5 text-red-400 flex-shrink-0" strokeWidth={1.5} />
                            <span className="text-red-200 text-sm font-light tracking-wide">{error}</span>
                            <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-white"><X className="w-4 h-4" /></button>
                        </div>
                    )}

                    {referenceImages.length > 0 && (
                        <div className="backdrop-blur-xl bg-purple-500/10 border border-purple-500/20 rounded-2xl p-3 animate-fade-in-up">
                            <div className="flex items-center gap-2 mb-2">
                                <span className="text-purple-300 text-[10px] font-bold uppercase tracking-widest">Reference Images</span>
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
                            <div className="flex gap-2 overflow-x-auto scrollbar-styled pb-1">
                                {referenceImages.map((img, idx) => (
                                    <div key={idx} className="relative flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border border-white/10 group">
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

                    <StarBorder
                        as="div"
                        color={theme?.uiColors?.buttonGradient?.includes('purple') ? "rgba(168, 85, 247, 0.7)" :
                            theme?.uiColors?.buttonGradient?.includes('cyan') ? "rgba(6, 182, 212, 0.7)" :
                                theme?.uiColors?.buttonGradient?.includes('green') ? "rgba(34, 197, 94, 0.7)" :
                                    "rgba(168, 85, 247, 0.7)"}
                        speed="5s"
                        thickness={1}
                        className="backdrop-blur-3xl bg-black/80 lg:bg-black/60 border border-white/5 rounded-2xl lg:rounded-[2.5rem] p-4 lg:p-3 lg:pr-3 lg:pl-6 shadow-2xl shadow-black/50 ring-1 ring-white/5 w-full"
                    >
                        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-4">

                            <div className="flex lg:hidden items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={() => setShowProperties(true)}
                                        className="p-3 rounded-xl bg-white/5 text-white/70 hover:text-white"
                                        title="Properties"
                                    >
                                        <Settings className="w-5 h-5" />
                                    </button>

                                    <label className="p-3 rounded-xl bg-white/5 text-white/70 hover:text-white cursor-pointer" title="Upload Reference Images">
                                        <ImageIcon className="w-5 h-5" />
                                        <input type="file" accept="image/*" multiple className="hidden" onChange={handleReferenceImageUpload} />
                                    </label>
                                    <button
                                        onClick={() => setShowHistorySelector(true)}
                                        className="p-3 rounded-xl bg-white/5 text-white/70 hover:text-white"
                                        title="Select from History"
                                    >
                                        <HistoryIcon className="w-5 h-5" />
                                    </button>
                                </div>

                                <button
                                    onClick={() => setShowModelSelector(true)}
                                    className="px-4 py-2 rounded-xl bg-white/5 text-xs font-bold text-white/70 hover:text-white uppercase tracking-wider"
                                >
                                    {selectedModel?.name || 'Model'}
                                </button>
                            </div>

                            <button
                                onClick={() => setShowProperties(true)}
                                className="hidden lg:block flex-shrink-0 p-2 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all duration-300"
                                title="Properties"
                            >
                                <Settings className="w-6 h-6" strokeWidth={1.5} />
                            </button>

                            <label className="hidden lg:block flex-shrink-0 p-2 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all duration-300 cursor-pointer" title="Upload Reference Images">
                                <ImageIcon className="w-6 h-6" strokeWidth={1.5} />
                                <input type="file" accept="image/*" multiple className="hidden" onChange={handleReferenceImageUpload} />
                            </label>

                            <button
                                onClick={() => setShowHistorySelector(true)}
                                className="hidden lg:block flex-shrink-0 p-2 rounded-full hover:bg-white/5 text-white/50 hover:text-white transition-all duration-300"
                                title="Select from History"
                            >
                                <HistoryIcon className="w-6 h-6" strokeWidth={1.5} />
                            </button>

                            <div className="flex-1 lg:py-1 flex flex-col justify-center">
                                <input
                                    type="text"
                                    value={editPrompt}
                                    onChange={(e) => setEditPrompt(e.target.value)}
                                    placeholder={sourceImage ? "Make it snowy, add sunglasses..." : "Upload an image first..."}
                                    disabled={!sourceImage}
                                    className="w-full bg-transparent border-0 text-white text-lg lg:text-xl font-light placeholder-white/30 focus:ring-0 focus:outline-none h-12 lg:h-14 tracking-wide disabled:opacity-50 disabled:cursor-not-allowed"
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            handleEdit();
                                        }
                                    }}
                                />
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

                                    <button
                                        onClick={() => setShowProperties(true)}
                                        className={`text-xs font-medium text-neutral-400 hover:${theme.uiColors.textPrimary} transition-colors uppercase tracking-wider flex items-center gap-2`}
                                    >
                                        RATIO: <span className="text-white">{aspectRatio}</span>
                                    </button>

                                    <button
                                        onClick={() => setShowPromptLibrary(true)}
                                        className="text-xs font-medium text-neutral-400 hover:text-white transition-colors uppercase tracking-wider flex items-center gap-2"
                                        title="Prompt Library"
                                    >
                                        <BookOpen className="w-4 h-4" />
                                        LIBRARY
                                    </button>
                                </div>
                            </div>

                            <button
                                onClick={handleEdit}
                                disabled={isProcessing || !editPrompt.trim() || !sourceImage}
                                className={`flex-shrink-0 h-12 lg:h-16 px-6 lg:px-8 rounded-xl lg:rounded-[2rem] bg-gradient-to-r ${theme.uiColors.buttonGradient} ${theme.uiColors.buttonHover} text-white font-bold text-sm uppercase tracking-widest transition-all duration-300 hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 shadow-lg ${theme.uiColors.shadow} flex items-center justify-center gap-3 w-full lg:w-auto`}
                            >
                                {isProcessing ? (
                                    <Loader2 className="w-6 h-6 animate-spin" />
                                ) : (
                                    <div className="flex lg:flex-col items-center gap-2 lg:gap-0 lg:-my-1">
                                        <div className="flex items-center gap-2">
                                            <span>Magic Edit</span>
                                            <Wand2 className={`w-5 h-5 ${theme.uiColors.textHighlight}`} strokeWidth={2} />
                                        </div>
                                        <span className="hidden lg:block">
                                            {selectedModel && <ModelReadinessBadge short model={{ ...selectedModel, provider: (selectedModel as any).provider, type: 'image' }} />}
                                        </span>
                                    </div>
                                )}
                            </button>
                        </div>
                    </StarBorder>
                </div>
            </div >

            <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />

            {/* Properties Modal */}
            {
                showProperties && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-xl z-50 flex items-center justify-center p-4 animate-fade-in-up">
                        <div className="bg-[#0a0a0a] border border-white/10 rounded-3xl max-w-lg w-full shadow-2xl">
                            <div className="p-8 border-b border-white/5 flex items-center justify-between">
                                <h3 className="text-xl font-light tracking-wide text-white uppercase">Editor Properties</h3>
                                <button onClick={() => setShowProperties(false)} className="p-2 hover:bg-white/10 rounded-full transition-colors"><X className="w-5 h-5 text-neutral-400" strokeWidth={1.5} /></button>
                            </div>
                            <div className="p-8 space-y-8">
                                {/* Model Selector Trigger */}
                                <div>
                                    <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-widest mb-3">AI Model</label>
                                    <button
                                        onClick={() => { setShowProperties(false); setShowModelSelector(true); }}
                                        className="w-full flex items-center justify-between p-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all group"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500/20 to-blue-500/20 flex items-center justify-center border border-white/10">
                                                <Sparkles className="w-4 h-4 text-purple-400" strokeWidth={1.5} />
                                            </div>
                                            <div className="text-left">
                                                <div className="text-sm font-medium text-white group-hover:text-purple-300 transition-colors">
                                                    {selectedModel?.name || 'Select Model'}
                                                </div>
                                                <div className="text-[10px] text-neutral-500 uppercase tracking-wider">{selectedModel?.modelId.split('/')[0] || 'Provider'}</div>
                                            </div>
                                        </div>
                                        <ChevronDown className="w-4 h-4 text-neutral-500 group-hover:text-white transition-colors" />
                                    </button>
                                </div>

                                {/* Aspect Ratio */}
                                <div>
                                    <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-widest mb-3">Output Aspect Ratio</label>
                                    <div className="grid grid-cols-4 gap-2">
                                        {['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'].map((r) => (
                                            <button
                                                key={r}
                                                onClick={() => setAspectRatio(r)}
                                                className={`py-2 px-1 rounded-lg border text-xs font-medium transition-all ${aspectRatio === r ? 'bg-purple-600 text-white border-purple-500' : 'bg-white/5 border-white/10 text-neutral-400 hover:text-white hover:bg-white/10'}`}
                                            >
                                                {r}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Source Preview */}
                                <div>
                                    <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-widest mb-3">Source Layer</label>
                                    <div className="aspect-video bg-[#151515] rounded-2xl border border-white/10 overflow-hidden relative group">
                                        {sourceImage ? (
                                            <>
                                                <img src={sourceImage} className="w-full h-full object-cover" alt="Source" />
                                                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                    <button
                                                        onClick={() => fileInputRef.current?.click()}
                                                        className="px-4 py-2 bg-white text-black text-xs font-bold uppercase tracking-wider rounded-full hover:scale-105 transition-transform"
                                                    >
                                                        Replace
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="w-full h-full flex flex-col items-center justify-center text-neutral-600">
                                                <ImageIcon className="w-8 h-8 mb-2 opacity-30" strokeWidth={1} />
                                                <span className="text-xs font-light">No Image Selected</span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="text-xs text-neutral-400 font-light leading-relaxed">
                                    <Info className="w-3 h-3 inline mr-1 text-purple-400" />
                                    Use the select tool to manage layers or the brush tool to create masks.
                                </div>
                            </div>
                            <div className="p-6 border-t border-white/5 flex justify-end">
                                <Button onClick={() => setShowProperties(false)} className="bg-white text-black hover:bg-neutral-200 rounded-xl px-6 py-2.5 font-medium text-sm">Done</Button>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* Model Selector Modal */}
            {
                showModelSelector && (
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
                                                <div className="text-xs text-neutral-500 font-light tracking-wide">High fidelity generative model</div>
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
                )
            }

            {/* PhotoViewer Modal */}
            {
                resultImage && (
                    <PhotoViewer
                        images={[{
                            url: resultImage.url,
                            prompt: resultImage.prompt,
                            timestamp: resultImage.timestamp,
                        }]}
                        initialIndex={0}
                        isOpen={viewerOpen}
                        onClose={() => setViewerOpen(false)}
                    />
                )
            }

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
                onSelectPrompt={(p) => setEditPrompt(p)}
            />
        </div>
    );
};
