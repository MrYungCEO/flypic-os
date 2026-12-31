'use client';

import React, { useState, useRef, useCallback } from 'react';
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from '@/components/byok/ModelReadinessBadge';
import {
    Upload, Download, X, Loader2, Image as ImageIcon, History as HistoryIcon,
    Eraser, Palette, Replace, Check, AlertCircle, Sparkles, Crop, CheckeredPattern
} from 'lucide-react';
import { fileToBase64 } from '../services/geminiService';
import { GeneratedImage } from '../types';
import { Button } from './ui/Button';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import StarBorder from './StarBorder';
import { ImageHistorySelector } from './ImageHistorySelector';
import { PhotoViewer } from './ui/PhotoViewer';

type BgMode = 'remove' | 'color' | 'image';
type BgColor = string;

const BG_REMOVE_MODEL = { provider: 'replicate', type: 'upscale', name: 'Background Removal' } as const;

const PRESET_COLORS: BgColor[] = [
    '#ffffff', // White
    '#000000', // Black
    '#1f2937', // Dark gray
    '#ef4444', // Red
    '#f97316', // Orange
    '#f59e0b', // Amber
    '#84cc16', // Lime
    '#22c55e', // Green
    '#14b8a6', // Teal
    '#06b6d4', // Cyan
    '#3b82f6', // Blue
    '#8b5cf6', // Purple
    '#ec4899', // Pink
    '#f43f5e', // Rose
    'transparent',
];

interface BgRemoveTabProps {
    onImageGenerated: (image: GeneratedImage) => void;
    theme?: Theme;
}

export const BgRemoveTab: React.FC<BgRemoveTabProps> = ({ onImageGenerated, theme = DEFAULT_THEME }) => {
    const [sourceImage, setSourceImage] = useState<string | null>(null);
    const [sourceFile, setSourceFile] = useState<File | null>(null);
    const [resultImage, setResultImage] = useState<GeneratedImage | null>(null);
    const [mode, setMode] = useState<BgMode>('remove');
    const [selectedColor, setSelectedColor] = useState<BgColor>('#ffffff');
    const [customColor, setCustomColor] = useState<BgColor>('#ffffff');
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showHistorySelector, setShowHistorySelector] = useState(false);
    const [viewerOpen, setViewerOpen] = useState(false);
    const [showColorPicker, setShowColorPicker] = useState(false);
    const [dragActive, setDragActive] = useState(false);
    
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { requireReady } = useProviderReadiness();
    const colorInputRef = useRef<HTMLInputElement>(null);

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

    const handleProcess = async () => {
        if (!sourceImage) {
            setError('Please select an image');
            return;
        }

        if (!requireReady(BG_REMOVE_MODEL)) return;

        setIsProcessing(true);
        setError(null);

        try {
            const response = await fetch('/api/remove-background', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    imageUrl: sourceImage,
                    mode: mode === 'remove' ? 'remove' : 'replace',
                    backgroundColor: mode === 'color' ? selectedColor : undefined,
                }),
            });

            const data = await response.json();

            if (!response.ok) {
                if (handleProviderSetupError(data, BG_REMOVE_MODEL.name)) return;
                throw new Error(data.error || 'Background removal failed');
            }

            const result: GeneratedImage = {
                id: `bg-remove-${Date.now()}`,
                url: data.imageUrl,
                prompt: mode === 'remove' ? 'Background removed' : `Background replaced with ${selectedColor}`,
                timestamp: Date.now(),
                type: 'generate',
            };

            setResultImage(result);
            onImageGenerated(result);

        } catch (err: any) {
            setError(err.message || 'Failed to process image');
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
            a.download = `bg-removed-${Date.now()}.png`;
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

    const getBackgroundStyle = () => {
        if (selectedColor === 'transparent') {
            return {
                backgroundImage: `
                    linear-gradient(45deg, #1a1a1a 25%, transparent 25%),
                    linear-gradient(-45deg, #1a1a1a 25%, transparent 25%),
                    linear-gradient(45deg, transparent 75%, #1a1a1a 75%),
                    linear-gradient(-45deg, transparent 75%, #1a1a1a 75%)
                `,
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
            };
        }
        return { backgroundColor: selectedColor };
    };

    return (
        <div className="h-full relative flex flex-col bg-transparent text-white overflow-hidden">
            {/* Main Content Area */}
            <div className="flex-1 flex flex-col items-center justify-center px-4 lg:px-6 py-6 overflow-y-auto scrollbar-styled relative z-10">
                
                {!sourceImage ? (
                    // Upload Zone
                    <div
                        className={`w-full max-w-2xl h-[35vh] sm:h-[50vh] rounded-3xl border-2 border-dashed transition-all duration-300 flex flex-col items-center justify-center cursor-pointer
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
                        <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 flex items-center justify-center mb-6 border border-white/10">
                            <Upload className="w-10 h-10 text-purple-400" strokeWidth={1.5} />
                        </div>
                        <h2 className="text-2xl font-light tracking-wide text-white mb-2">Remove or Replace Background</h2>
                        <p className="text-neutral-400 text-sm mb-6">Drag and drop or click to browse</p>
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
                                    <span className="text-sm font-medium text-neutral-400">Result</span>
                                    <span className="text-xs text-purple-400">{mode === 'remove' ? 'Transparent' : `Color: ${selectedColor}`}</span>
                                </div>
                                <StarBorder
                                    as="div"
                                    className="rounded-2xl overflow-hidden"
                                    color={theme.uiColors.border.includes('purple') ? 'rgba(168, 85, 247, 0.5)' : 'cyan'}
                                    speed="5s"
                                >
                                    <div 
                                        className="relative aspect-square"
                                        style={mode === 'remove' || mode === 'color' ? getBackgroundStyle() : undefined}
                                    >
                                        {resultImage ? (
                                            <>
                                                <img
                                                    src={resultImage.url}
                                                    alt="Result"
                                                    className="w-full h-full object-contain cursor-pointer"
                                                    onClick={() => setViewerOpen(true)}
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
                                                        <span className="text-sm text-neutral-400">Removing background...</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Eraser className="w-12 h-12 text-neutral-600 mb-4" strokeWidth={1} />
                                                        <span className="text-sm text-neutral-500">Preview will appear here</span>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </StarBorder>
                            </div>
                        </div>

                        {/* Mode Selection */}
                        <div className="mt-8 space-y-6">
                            <div className="flex justify-center">
                                <div className="flex gap-2 p-1 rounded-xl bg-white/5 border border-white/10">
                                    {[
                                        { id: 'remove' as BgMode, label: 'Remove', icon: Eraser },
                                        { id: 'color' as BgMode, label: 'Replace Color', icon: Palette },
                                    ].map((m) => (
                                        <button
                                            key={m.id}
                                            onClick={() => setMode(m.id)}
                                            disabled={isProcessing}
                                            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2
                                                ${mode === m.id
                                                    ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white`
                                                    : 'text-neutral-400 hover:text-white hover:bg-white/10'
                                                }
                                            `}
                                        >
                                            <m.icon className="w-4 h-4" />
                                            {m.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Color Selection */}
                            {mode === 'color' && (
                                <div className="flex flex-col items-center animate-fade-in">
                                    <span className="text-xs text-neutral-500 uppercase tracking-widest mb-4">Select Background Color</span>
                                    <div className="flex flex-wrap justify-center gap-2 max-w-xl">
                                        {PRESET_COLORS.map((color) => (
                                            <button
                                                key={color}
                                                onClick={() => {
                                                    setSelectedColor(color);
                                                    setCustomColor(color === 'transparent' ? '#ffffff' : color);
                                                }}
                                                className={`w-10 h-10 rounded-lg border-2 transition-all
                                                    ${selectedColor === color 
                                                        ? 'border-white scale-110 shadow-lg' 
                                                        : 'border-transparent hover:border-white/50'
                                                    }
                                                `}
                                                style={
                                                    color === 'transparent' 
                                                        ? {
                                                            backgroundImage: `
                                                                linear-gradient(45deg, #333 25%, transparent 25%),
                                                                linear-gradient(-45deg, #333 25%, transparent 25%),
                                                                linear-gradient(45deg, transparent 75%, #333 75%),
                                                                linear-gradient(-45deg, transparent 75%, #333 75%)
                                                            `,
                                                            backgroundSize: '10px 10px',
                                                        }
                                                        : { backgroundColor: color }
                                                }
                                                title={color === 'transparent' ? 'Transparent' : color}
                                            />
                                        ))}
                                        <button
                                            onClick={() => colorInputRef.current?.click()}
                                            className={`w-10 h-10 rounded-lg border-2 border-dashed flex items-center justify-center transition-all
                                                ${selectedColor && !PRESET_COLORS.includes(selectedColor)
                                                    ? 'border-white scale-110' 
                                                    : 'border-white/30 hover:border-white/60'
                                                }
                                            `}
                                            style={{ backgroundColor: customColor }}
                                            title="Custom color"
                                        >
                                            <Palette className="w-4 h-4 text-white/70" />
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div className="text-center">
                                <ModelReadinessBadge model={BG_REMOVE_MODEL} />
                            </div>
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
                            </div>

                            <button
                                onClick={handleProcess}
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
                                    <>
                                        <Sparkles className="w-4 h-4" />
                                        {mode === 'remove' ? 'REMOVE BG' : 'REPLACE BG'}
                                    </>
                                )}
                            </button>
                        </div>
                    </StarBorder>
                </div>
            )}

            {/* Hidden File Inputs */}
            <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/*"
                className="hidden"
            />
            <input
                type="color"
                ref={colorInputRef}
                value={customColor}
                onChange={(e) => {
                    setCustomColor(e.target.value);
                    setSelectedColor(e.target.value);
                }}
                className="hidden"
            />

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
                        prompt: mode === 'remove' ? 'Background removed' : `Background replaced`,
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

export default BgRemoveTab;
