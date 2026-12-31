'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, Loader2, Download, RotateCcw, Sparkles, X, GripVertical } from 'lucide-react';
import { generateSkinEnhancement, fileToBase64 } from '@/services/geminiService';
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from '@/components/byok/ModelReadinessBadge';

const SKIN_MODEL = { modelId: 'google/gemini-3-pro-image-preview', provider: 'openrouter', type: 'image', name: 'Skin Enhancement' } as const;

// Default prompt — can be overridden from admin system prompts
const DEFAULT_SKIN_PROMPT = `Ultra-realistic skin refinement applied to INPUT_IMAGE, preserve exact identity with no alteration to facial structure, proportions, expression, pose, camera angle, framing, outfit, or environment, subject remains wearing the exact same outfit as INPUT_IMAGE in the identical studio setup, enhance only the skin to appear naturally photographic by introducing fine pore detail, subtle micro-texture, realistic skin grain, and organic variation in tone, add barely visible imperfections such as faint blemishes, tiny freckles, soft redness variations, and natural unevenness while maintaining clean healthy skin, simulate real-world subsurface scattering and soft light diffusion across skin, include delicate micro-shadows within pores and around natural contours, refine highlights to remove artificial plastic shine and replace with soft specular reflections consistent with existing lighting, maintain accurate skin undertones and smooth but realistic color transitions across face and body, avoid any smoothing that removes natural detail, ensure consistent yet slightly varied texture across forehead, cheeks, nose, chin, and neck, integrate subtle film-like grain for realism blending, lighting interaction with skin must remain physically accurate and unchanged from original scene, no changes to clothing, pose, background, or composition, sharp, clean, realistic, no distortions, no deformed anatomy, no extra limbs, no warped face, no inaccurate skin tone, no cartoon style`;

interface SkinEnhancementTabProps {
    theme?: any;
}

export function SkinEnhancementTab({ theme }: SkinEnhancementTabProps) {
    const [sourceImage, setSourceImage] = useState<string | null>(null);
    const [sourceFile, setSourceFile] = useState<File | null>(null);
    const [resultImage, setResultImage] = useState<string | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [systemPrompt, setSystemPrompt] = useState<string>(DEFAULT_SKIN_PROMPT);
    const [sliderPos, setSliderPos] = useState(50);
    const [isDragging, setIsDragging] = useState(false);
    const sliderRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { requireReady } = useProviderReadiness();

    // Fetch system prompt from DB (admin-editable)
    useEffect(() => {
        fetch('/api/admin/system-prompts')
            .then(r => r.ok ? r.json() : null)
            .then(data => {
                const prompt = data?.prompts?.find((p: any) => p.name === 'skin-enhancement');
                if (prompt?.content) setSystemPrompt(prompt.content);
            })
            .catch(() => {});
    }, []);

    const handleFileSelect = useCallback(async (file: File) => {
        if (!file.type.startsWith('image/')) {
            setError('Please select an image file');
            return;
        }
        if (file.size > 20 * 1024 * 1024) {
            setError('Image must be under 20MB');
            return;
        }
        setError(null);
        setResultImage(null);
        setSliderPos(50);
        setSourceFile(file);
        const base64 = await fileToBase64(file);
        setSourceImage(base64);
    }, []);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) handleFileSelect(file);
    }, [handleFileSelect]);

    const handleEnhance = async () => {
        if (!sourceImage) return;
        if (!requireReady(SKIN_MODEL)) return;
        setIsProcessing(true);
        setError(null);
        try {
            // Use Nano Banana Pro model specifically
            const result = await generateSkinEnhancement(
                sourceImage,
                systemPrompt,
                'google/gemini-3-pro-image-preview',
                'hd'
            );
            setResultImage(result);
        } catch (err: any) {
            if (handleProviderSetupError({ code: err?.code, provider: err?.provider ?? 'openrouter' }, SKIN_MODEL.name)) return;
            setError(err.message || 'Enhancement failed. Please try again.');
        } finally {
            setIsProcessing(false);
        }
    };

    const handleReset = () => {
        setSourceImage(null);
        setSourceFile(null);
        setResultImage(null);
        setError(null);
        setSliderPos(50);
    };

    const handleDownload = async () => {
        if (!resultImage) return;
        try {
            const response = await fetch(resultImage);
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
            window.open(resultImage, '_blank');
        }
    };

    // Slider drag logic
    const handleSliderMove = useCallback((clientX: number) => {
        if (!sliderRef.current) return;
        const rect = sliderRef.current.getBoundingClientRect();
        const pos = ((clientX - rect.left) / rect.width) * 100;
        setSliderPos(Math.max(2, Math.min(98, pos)));
    }, []);

    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        e.preventDefault();
        setIsDragging(true);
        handleSliderMove(e.clientX);
    }, [handleSliderMove]);

    useEffect(() => {
        if (!isDragging) return;
        const onMove = (e: MouseEvent) => handleSliderMove(e.clientX);
        const onUp = () => setIsDragging(false);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [isDragging, handleSliderMove]);

    // Touch support
    const handleTouchStart = useCallback((e: React.TouchEvent) => {
        setIsDragging(true);
        handleSliderMove(e.touches[0].clientX);
    }, [handleSliderMove]);

    useEffect(() => {
        if (!isDragging) return;
        const onTouchMove = (e: TouchEvent) => { e.preventDefault(); handleSliderMove(e.touches[0].clientX); };
        const onTouchEnd = () => setIsDragging(false);
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd);
        return () => {
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('touchend', onTouchEnd);
        };
    }, [isDragging, handleSliderMove]);

    const isLight = theme?.isLight;

    return (
        <div className="h-full flex flex-col">
            {/* Header */}
            <div className={`px-6 py-4 border-b ${isLight ? 'border-slate-200 bg-white' : 'border-white/5 bg-black/20'}`}>
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-gradient-to-br from-rose-500 to-pink-600">
                            <Sparkles className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h2 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                Skin Enhancement
                            </h2>
                            <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                AI-powered ultra-realistic skin refinement
                            </p>
                        </div>
                    </div>
                    {(sourceImage || resultImage) && (
                        <button
                            onClick={handleReset}
                            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                                isLight
                                    ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    : 'bg-white/5 text-neutral-400 hover:bg-white/10 hover:text-white'
                            }`}
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            New Image
                        </button>
                    )}
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
                {/* Error */}
                {error && (
                    <div className="mb-4 p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3 text-red-300 text-sm">
                        <span>{error}</span>
                        <button onClick={() => setError(null)} className="ml-auto"><X className="w-4 h-4" /></button>
                    </div>
                )}

                {!sourceImage ? (
                    /* Upload Area */
                    <div className="flex items-center justify-center h-full min-h-[400px]">
                        <div
                            onDrop={handleDrop}
                            onDragOver={(e) => e.preventDefault()}
                            onClick={() => fileInputRef.current?.click()}
                            className={`w-full max-w-lg p-12 rounded-3xl border-2 border-dashed cursor-pointer transition-all hover:scale-[1.01] ${
                                isLight
                                    ? 'border-slate-300 hover:border-rose-400 bg-slate-50 hover:bg-rose-50'
                                    : 'border-white/10 hover:border-rose-500/40 bg-white/[0.02] hover:bg-rose-500/5'
                            }`}
                        >
                            <div className="text-center">
                                <div className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-4 ${
                                    isLight ? 'bg-rose-100' : 'bg-rose-500/10'
                                }`}>
                                    <Upload className={`w-8 h-8 ${isLight ? 'text-rose-500' : 'text-rose-400'}`} />
                                </div>
                                <p className={`text-lg font-semibold mb-2 ${isLight ? 'text-slate-800' : 'text-white'}`}>
                                    Drop your photo here
                                </p>
                                <p className={`text-sm ${isLight ? 'text-slate-500' : 'text-neutral-500'}`}>
                                    or click to browse. PNG, JPG up to 20MB
                                </p>
                                <p className={`text-xs mt-3 ${isLight ? 'text-slate-400' : 'text-neutral-600'}`}>
                                    Best results with clear face/portrait photos
                                </p>
                            </div>
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleFileSelect(file);
                            }}
                        />
                    </div>
                ) : !resultImage ? (
                    /* Preview + Enhance Button */
                    <div className="flex flex-col items-center gap-6">
                        <div className={`relative rounded-2xl overflow-hidden border ${isLight ? 'border-slate-200' : 'border-white/10'} max-w-2xl w-full`}>
                            <img
                                src={sourceImage}
                                alt="Source"
                                className="w-full h-auto max-h-[60vh] object-contain"
                            />
                            {isProcessing && (
                                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center gap-4">
                                    <div className="relative">
                                        <div className="w-16 h-16 rounded-full border-2 border-rose-500/30 border-t-rose-500 animate-spin" />
                                        <Sparkles className="w-6 h-6 text-rose-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                                    </div>
                                    <p className="text-white text-sm font-medium">Enhancing skin...</p>
                                    <p className="text-neutral-400 text-xs">This may take 15-30 seconds</p>
                                </div>
                            )}
                        </div>

                        <button
                            onClick={handleEnhance}
                            disabled={isProcessing}
                            className="group relative px-8 py-4 rounded-2xl text-white font-bold text-base overflow-hidden transition-all hover:scale-[1.02] disabled:opacity-50 disabled:hover:scale-100"
                        >
                            <div className="absolute inset-0 bg-gradient-to-r from-rose-500 via-pink-500 to-rose-600 opacity-90 group-hover:opacity-100 transition-opacity" />
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                            <span className="relative z-10 flex items-center gap-3">
                                {isProcessing ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                    <Sparkles className="w-5 h-5" />
                                )}
                                {isProcessing ? 'Processing...' : 'Enhance Skin'}
                            </span>
                        </button>
                        <ModelReadinessBadge model={SKIN_MODEL} />
                    </div>
                ) : (
                    /* Before/After Slider */
                    <div className="flex flex-col items-center gap-6">
                        <div className="flex items-center gap-6 mb-2">
                            <span className={`text-xs font-semibold uppercase tracking-wider ${isLight ? 'text-slate-400' : 'text-neutral-500'}`}>
                                Before
                            </span>
                            <span className="text-xs text-rose-400 font-semibold uppercase tracking-wider">
                                After
                            </span>
                        </div>

                        {/* Comparison Slider — before (original) below, after overlays with clip */}
                        <div
                            ref={sliderRef}
                            className={`relative rounded-2xl overflow-hidden border-2 max-w-3xl w-full cursor-col-resize select-none ${
                                isLight ? 'border-slate-200' : 'border-white/10'
                            }`}
                            onMouseDown={handleMouseDown}
                            onTouchStart={handleTouchStart}
                        >
                            {/* Before (original) — base layer, always fully visible */}
                            <img
                                src={sourceImage}
                                alt="Before"
                                className="w-full h-auto max-h-[65vh] object-contain block"
                                draggable={false}
                            />

                            {/* After (enhanced) — overlaid on top, revealed by slider from the right */}
                            <div
                                className="absolute inset-0"
                                style={{ clipPath: `inset(0 0 0 ${sliderPos}%)` }}
                            >
                                <img
                                    src={resultImage}
                                    alt="After"
                                    className="w-full h-full object-contain"
                                    draggable={false}
                                />
                            </div>

                            {/* Slider line + handle */}
                            <div
                                className="absolute top-0 bottom-0 z-10"
                                style={{ left: `${sliderPos}%`, transform: 'translateX(-50%)' }}
                            >
                                <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.5)]" style={{ left: '50%', transform: 'translateX(-50%)' }} />
                                <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 left-1/2 w-10 h-10 rounded-full bg-white shadow-lg shadow-black/30 flex items-center justify-center cursor-col-resize border-2 border-white">
                                    <GripVertical className="w-4 h-4 text-neutral-600" />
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

                        {/* Actions */}
                        <div className="flex items-center gap-3">
                            <button
                                onClick={handleDownload}
                                className={`flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-medium transition-all ${
                                    isLight
                                        ? 'bg-slate-900 text-white hover:bg-slate-800'
                                        : 'bg-white/10 text-white hover:bg-white/15'
                                }`}
                            >
                                <Download className="w-4 h-4" />
                                Download Enhanced
                            </button>
                            <button
                                onClick={handleEnhance}
                                disabled={isProcessing}
                                className="flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-medium bg-gradient-to-r from-rose-500 to-pink-500 text-white hover:opacity-90 transition-all disabled:opacity-50"
                            >
                                {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                                Re-enhance
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
