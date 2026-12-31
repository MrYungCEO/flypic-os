'use client';

import React, { useState, useRef, useCallback } from 'react';
import {
    Upload, Download, X, Loader2, ZoomIn, Image as ImageIcon,
    History as HistoryIcon, Check, AlertCircle, Sparkles, ArrowLeftRight
} from 'lucide-react';
import { fileToBase64 } from '../services/geminiService';
import { GeneratedImage } from '../types';
import { Button } from './ui/Button';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import StarBorder from './StarBorder';
import { ImageHistorySelector } from './ImageHistorySelector';
import { PhotoViewer } from './ui/PhotoViewer';
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from './byok/ModelReadinessBadge';

type ScaleFactor = '2x' | '4x' | '8x';

interface UpscaleTabProps {
    onImageGenerated: (image: GeneratedImage) => void;
    theme?: Theme;
}

/** Upscaling always runs on Replicate. */
const UPSCALE_MODEL = { modelId: 'clarity-upscaler', provider: 'replicate', type: 'upscale', name: 'Upscaler' } as const;

export const UpscaleTab: React.FC<UpscaleTabProps> = ({ onImageGenerated, theme = DEFAULT_THEME }) => {
    const [sourceImage, setSourceImage] = useState<string | null>(null);
    const [sourceFile, setSourceFile] = useState<File | null>(null);
    const [resultImage, setResultImage] = useState<GeneratedImage | null>(null);
    const [scale, setScale] = useState<ScaleFactor>('4x');
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { requireReady } = useProviderReadiness();
    const [showHistorySelector, setShowHistorySelector] = useState(false);
    const [viewerOpen, setViewerOpen] = useState(false);
    const [viewerMode, setViewerMode] = useState<'source' | 'result' | 'compare'>('result');
    const [dragActive, setDragActive] = useState(false);
    
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            await loadFile(file);
        }
        e.target.value = '';
    };

    const loadFile = async (file: File) => {
        if (!file.type.startsWith('image/')) {
            setError('Please upload a valid image file');
            return;
        }

        try {
            const base64 = await fileToBase64(file);
            setSourceImage(base64);
            setSourceFile(file);
            setResultImage(null);
            setError(null);
        } catch (err) {
            setError('Failed to load image');
        }
    };

    // Drag and drop handlers
    const handleDrag = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'dragenter' || e.type === 'dragover') {
            setDragActive(true);
        } else if (e.type === 'dragleave') {
            setDragActive(false);
        }
    }, []);

    const handleDrop = useCallback(async (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);

        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
            await loadFile(file);
        } else {
            setError('Please drop a valid image file');
        }
    }, []);

    const handleHistorySelect = async (imageUrls: string[]) => {
        if (imageUrls.length === 0) return;
        
        try {
            const response = await fetch(imageUrls[0]);
            const blob = await response.blob();
            const file = new File([blob], 'history-image.png', { type: blob.type });
            await loadFile(file);
        } catch (err) {
            setError('Failed to load image from history');
        }
        setShowHistorySelector(false);
    };

    const handleUpscale = async () => {
        if (!sourceImage) {
            setError('Please select an image to upscale');
            return;
        }

        // Hard gate: upscaling runs on your own Replicate key.
        if (!requireReady(UPSCALE_MODEL)) return;

        setIsProcessing(true);
        setError(null);

        try {
            const response = await fetch('/api/upscale', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    imageUrl: sourceImage,
                    scale,
                }),
            });

            const data = await response.json();

            if (!response.ok) {
                handleProviderSetupError(data, UPSCALE_MODEL.name);
                throw new Error(data.error || 'Upscaling failed');
            }

            const result: GeneratedImage = {
                id: `upscale-${Date.now()}`,
                url: data.imageUrl,
                prompt: `Upscaled ${scale}`,
                timestamp: Date.now(),
                type: 'generate',
            };

            setResultImage(result);
            onImageGenerated(result);

        } catch (err: any) {
            setError(err.message || 'Failed to upscale image');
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
            a.download = `upscaled-${scale}-${Date.now()}.png`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch {
            setError('Download failed');
        }
    };

    const clearImage = () => {
        setSourceImage(null);
        setSourceFile(null);
        setResultImage(null);
        setError(null);
    };

    const getScaleMultiplier = (s: ScaleFactor) => {
        switch (s) {
            case '2x': return 2;
            case '4x': return 4;
            case '8x': return 8;
            default: return 4;
        }
    };

    const getUpscaleMultiplier = (s: ScaleFactor) => {
        switch (s) {
            case '2x': return 1;
            case '4x': return 1.5;
            case '8x': return 2.5;
            default: return 1.5;
        }
    };

    return (
        <div className="h-full relative flex flex-col bg-transparent text-white overflow-hidden">
            {/* Main Content Area */}
            <div className="flex-1 flex flex-col items-center justify-center px-4 lg:px-6 py-6 overflow-y-auto scrollbar-styled relative z-10">
                
                {!sourceImage ? (
                    // Upload Zone
                    <div
                        className={`w-full max-w-2xl h-[40vh] sm:h-[50vh] rounded-2xl sm:rounded-3xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center cursor-pointer
                            ${dragActive
                                ? 'border-purple-500 bg-purple-500/10'
                                : 'border-white/20 bg-white/5 hover:border-white/40 hover:bg-white/10'
                            }`}
                        onClick={() => fileInputRef.current?.click()}
                        onDragEnter={handleDrag}
                        onDragLeave={handleDrag}
                        onDragOver={handleDrag}
                        onDrop={handleDrop}
                    >
                        <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-purple-500/20 to-blue-500/20 flex items-center justify-center mb-4 sm:mb-6 border border-white/10">
                            <Upload className="w-7 h-7 sm:w-10 sm:h-10 text-purple-400" strokeWidth={1.5} />
                        </div>
                        <h2 className="text-lg sm:text-2xl font-light tracking-wide text-white mb-2">Upload Image to Upscale</h2>
                        <p className="text-neutral-400 text-xs sm:text-sm mb-4 sm:mb-6">Drag and drop or click to browse</p>
                        <div className="flex gap-4">
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowHistorySelector(true);
                                }}
                                className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-colors flex items-center gap-2 text-sm"
                            >
                                <HistoryIcon className="w-4 h-4" />
                                From History
                            </button>
                        </div>
                    </div>
                ) : (
                    // Image Display Area
                    <div className="w-full max-w-5xl animate-fade-in">
                        {/* Compare View */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {/* Source Image */}
                            <div className="relative">
                                <div className="flex items-center justify-between mb-3">
                                    <span className="text-sm font-medium text-neutral-400">Original</span>
                                    <span className="text-xs text-neutral-500">{sourceFile?.name || 'Source image'}</span>
                                </div>
                                <StarBorder
                                    as="div"
                                    className="rounded-2xl overflow-hidden bg-black/40"
                                    color={theme.uiColors.border.includes('purple') ? 'rgba(168, 85, 247, 0.5)' : 'cyan'}
                                    speed="5s"
                                >
                                    <div className="relative aspect-square">
                                        <img
                                            src={sourceImage}
                                            alt="Source"
                                            className="w-full h-full object-contain"
                                        />
                                        <button
                                            onClick={clearImage}
                                            className="absolute top-3 right-3 p-2 rounded-full bg-red-500/20 hover:bg-red-500 border border-red-500/30 text-red-200 hover:text-white transition-all"
                                        >
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                </StarBorder>
                            </div>

                            {/* Result Image */}
                            <div className="relative">
                                <div className="flex items-center justify-between mb-3">
                                    <span className="text-sm font-medium text-neutral-400">Upscaled</span>
                                    <span className="text-xs text-purple-400">{scale}</span>
                                </div>
                                <StarBorder
                                    as="div"
                                    className="rounded-2xl overflow-hidden bg-black/40"
                                    color={theme.uiColors.border.includes('purple') ? 'rgba(168, 85, 247, 0.5)' : 'cyan'}
                                    speed="5s"
                                >
                                    <div className="relative aspect-square bg-black/20">
                                        {resultImage ? (
                                            <>
                                                <img
                                                    src={resultImage.url}
                                                    alt="Upscaled"
                                                    className="w-full h-full object-contain cursor-pointer"
                                                    onClick={() => { setViewerMode('result'); setViewerOpen(true); }}
                                                />
                                                <div className="absolute bottom-3 right-3 flex gap-2">
                                                    <button
                                                        onClick={handleDownload}
                                                        className="p-2 rounded-full bg-purple-500 hover:bg-purple-400 text-white transition-all"
                                                        title="Download"
                                                    >
                                                        <Download className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="w-full h-full flex flex-col items-center justify-center">
                                                {isProcessing ? (
                                                    <>
                                                        <Loader2 className="w-10 h-10 text-purple-400 animate-spin mb-4" />
                                                        <span className="text-sm text-neutral-400">Upscaling {scale}...</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <ZoomIn className="w-12 h-12 text-neutral-600 mb-4" strokeWidth={1} />
                                                        <span className="text-sm text-neutral-500">Preview will appear here</span>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </StarBorder>
                            </div>
                        </div>

                        {/* Scale Selection */}
                        <div className="mt-6 sm:mt-8 flex flex-col items-center">
                            <span className="text-[10px] sm:text-xs text-neutral-500 uppercase tracking-widest mb-3 sm:mb-4">Select Upscale Factor</span>
                            <div className="flex gap-2 sm:gap-3">
                                {(['2x', '4x', '8x'] as ScaleFactor[]).map((s) => (
                                    <button
                                        key={s}
                                        onClick={() => setScale(s)}
                                        disabled={isProcessing}
                                        className={`px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl border text-sm font-medium transition-all
                                            ${scale === s
                                                ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} border-transparent text-white shadow-lg`
                                                : 'bg-white/5 border-white/10 text-neutral-400 hover:text-white hover:bg-white/10'
                                            }
                                            ${isProcessing ? 'opacity-50 cursor-not-allowed' : ''}
                                        `}
                                    >
                                        <div className="flex items-center gap-2">
                                            {s}
                                            {scale === s && <Check className="w-4 h-4" />}
                                        </div>
                                    </button>
                                ))}
                            </div>
                            <span className="mt-3 text-xs text-neutral-500 flex items-center gap-1">
                                <ModelReadinessBadge model={UPSCALE_MODEL} />
                            </span>
                        </div>
                    </div>
                )}
            </div>

            {/* Bottom Controls */}
            {sourceImage && (
                <div className="absolute bottom-0 left-0 right-0 z-40 p-6">
                    <StarBorder
                        as="div"
                        className="w-full max-w-2xl mx-auto backdrop-blur-3xl bg-black/80 border border-white/10 rounded-2xl p-4"
                        color={theme.uiColors.border.includes('purple') ? 'rgba(168, 85, 247, 0.7)' : 'cyan'}
                        speed="5s"
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-4">
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    className="p-2 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-colors"
                                    title="Change Image"
                                >
                                    <ImageIcon className="w-5 h-5" />
                                </button>
                                <button
                                    onClick={() => setShowHistorySelector(true)}
                                    className="p-2 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-colors"
                                    title="Select from History"
                                >
                                    <HistoryIcon className="w-5 h-5" />
                                </button>
                                {resultImage && (
                                    <button
                                        onClick={() => {
                                            setSourceImage(resultImage.url);
                                            setResultImage(null);
                                        }}
                                        className="p-2 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white transition-colors"
                                        title="Upscale More"
                                    >
                                        <ArrowLeftRight className="w-5 h-5" />
                                    </button>
                                )}
                            </div>

                            <button
                                onClick={handleUpscale}
                                disabled={isProcessing || !sourceImage}
                                className={`px-8 py-3 rounded-xl bg-gradient-to-r ${theme.uiColors.buttonGradient} ${theme.uiColors.buttonHover} 
                                    text-white font-bold text-sm uppercase tracking-widest transition-all duration-300 
                                    hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100
                                    shadow-lg flex items-center gap-3
                                `}
                            >
                                {isProcessing ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                    <div className="flex flex-col items-center gap-0 -my-1">
                                        <div className="flex items-center gap-2">
                                            <Sparkles className="w-4 h-4" />
                                            UPSCALE
                                        </div>
                                        <ModelReadinessBadge model={UPSCALE_MODEL} />
                                    </div>
                                )}
                            </button>
                        </div>
                    </StarBorder>
                </div>
            )}

            {/* Error Toast */}
            {error && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 animate-fade-in-up">
                    <div className="flex items-center gap-3 px-4 py-3 rounded-xl backdrop-blur-xl bg-red-900/50 border border-red-500/30 text-red-200">
                        <AlertCircle className="w-5 h-5 flex-shrink-0" />
                        <span className="text-sm">{error}</span>
                        <button onClick={() => setError(null)} className="ml-2">
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}

            <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/*"
                className="hidden"
            />

            <ImageHistorySelector
                isOpen={showHistorySelector}
                onClose={() => setShowHistorySelector(false)}
                onSelect={handleHistorySelect}
                multiSelect={false}
                maxSelections={1}
            />

            {resultImage && (
                <PhotoViewer
                    images={[{
                        url: resultImage.url,
                        prompt: `Upscaled ${scale}`,
                        timestamp: resultImage.timestamp,
                    }]}
                    initialIndex={0}
                    isOpen={viewerOpen}
                    onClose={() => setViewerOpen(false)}
                />
            )}
        </div>
    );
};

export default UpscaleTab;
