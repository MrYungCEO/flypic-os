'use client';

import { useState, useCallback } from 'react';
import { Upload, X, ArrowRight, Sparkles, AlertCircle, Download, Loader2, ImageIcon, Check, Star } from 'lucide-react';
import { performFaceSwapAction } from '@/app/admin/faceSwapActions';

export function FaceSwapClient() {
    const [sourceFace, setSourceFace] = useState<string | null>(null);
    const [targetBody, setTargetBody] = useState<string | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [resultImage, setResultImage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    // New Features
    const [skinTone, setSkinTone] = useState<'white' | 'light-brown' | 'dark-brown' | undefined>(undefined);
    const [isFamous, setIsFamous] = useState(false);
    const [famousPersonName, setFamousPersonName] = useState("");

    // File Handler
    const handleFile = (file: File | undefined, type: 'source' | 'target') => {
        if (!file) return;

        if (file.size > 5 * 1024 * 1024) {
            setError("File size too large. Max 5MB.");
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            const result = e.target?.result as string;
            if (type === 'source') setSourceFace(result);
            else setTargetBody(result);
            setError(null);
        };
        reader.readAsDataURL(file);
    };

    const handleSwap = async () => {
        if (!sourceFace || !targetBody) {
            setError("Please upload both source and target images.");
            return;
        }

        setIsProcessing(true);
        setError(null);
        setResultImage(null);

        try {
            const images = await performFaceSwapAction(sourceFace, targetBody, undefined, 1, skinTone, isFamous ? famousPersonName : undefined);
            if (images && images.length > 0) {
                setResultImage(images[0]);
            } else {
                setError("Failed to generate swap. Please try again.");
            }
        } catch (e: any) {
            setError(e.message || "Something went wrong.");
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <div className="max-w-6xl mx-auto space-y-8">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-white mb-2">Face Swap Studio</h1>
                    <p className="text-neutral-400">Swap faces seamlessly using our advanced AI model.</p>
                </div>
            </div>

            {/* Main Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">

                {/* Inputs */}
                <div className="space-y-6">
                    {/* Source Face */}
                    <div className="bg-neutral-900/50 border border-white/5 rounded-2xl p-6">
                        <div className="flex items-center justify-between mb-4">
                            <label className="text-sm font-semibold text-white flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-purple-500" />
                                Source Face
                            </label>
                            {sourceFace && (
                                <button onClick={() => setSourceFace(null)} className="text-neutral-500 hover:text-white transition-colors">
                                    <X size={16} />
                                </button>
                            )}
                        </div>

                        <div className={`relative aspect-square rounded-xl border-2 border-dashed transition-all overflow-hidden group ${sourceFace ? 'border-purple-500/30 bg-neutral-900' : 'border-white/10 hover:border-purple-500/30 hover:bg-white/5'
                            }`}>
                            {sourceFace ? (
                                <img src={sourceFace} alt="Source" className="w-full h-full object-cover" />
                            ) : (
                                <label className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer">
                                    <div className="w-12 h-12 rounded-full bg-neutral-800 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                                        <Upload className="w-6 h-6 text-neutral-400 group-hover:text-purple-400" />
                                    </div>
                                    <p className="text-sm text-neutral-400 font-medium">Click to upload face</p>
                                    <p className="text-xs text-neutral-600 mt-1">PNG, JPG up to 5MB</p>
                                    <input type="file" className="hidden" accept="image/*" onChange={(e) => handleFile(e.target.files?.[0], 'source')} />
                                </label>
                            )}
                        </div>
                    </div>

                    {/* Target Body */}
                    <div className="bg-neutral-900/50 border border-white/5 rounded-2xl p-6">
                        <div className="flex items-center justify-between mb-4">
                            <label className="text-sm font-semibold text-white flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-pink-500" />
                                Target Body
                            </label>
                            {targetBody && (
                                <button onClick={() => setTargetBody(null)} className="text-neutral-500 hover:text-white transition-colors">
                                    <X size={16} />
                                </button>
                            )}
                        </div>
                        <div className={`relative aspect-[3/4] rounded-xl border-2 border-dashed transition-all overflow-hidden group ${targetBody ? 'border-pink-500/30 bg-neutral-900' : 'border-white/10 hover:border-pink-500/30 hover:bg-white/5'
                            }`}>
                            {targetBody ? (
                                <img src={targetBody} alt="Target" className="w-full h-full object-cover" />
                            ) : (
                                <label className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer">
                                    <div className="w-12 h-12 rounded-full bg-neutral-800 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                                        <Upload className="w-6 h-6 text-neutral-400 group-hover:text-pink-400" />
                                    </div>
                                    <p className="text-sm text-neutral-400 font-medium">Click to upload target body</p>
                                    <p className="text-xs text-neutral-600 mt-1">PNG, JPG up to 5MB</p>
                                    <input type="file" className="hidden" accept="image/*" onChange={(e) => handleFile(e.target.files?.[0], 'target')} />
                                </label>
                            )}
                        </div>
                    </div>

                    {/* Advanced Controls */}
                    <div className="bg-neutral-900/40 border border-white/10 rounded-2xl p-6 backdrop-blur-sm transition-all hover:bg-neutral-900/60">
                        <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
                            <div className="p-1 rounded bg-indigo-500/10">
                                <Sparkles size={14} className="text-indigo-400" />
                            </div>
                            Enhancements
                        </h3>

                        <div className="space-y-6">
                            {/* Skin Tone */}
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-medium text-neutral-400 uppercase tracking-widest">Target Skin Tone</label>
                                    {skinTone && (
                                        <button onClick={() => setSkinTone(undefined)} className="text-[10px] text-indigo-400 hover:text-indigo-300 transition-colors">
                                            Reset
                                        </button>
                                    )}
                                </div>
                                <div className="grid grid-cols-3 gap-3">
                                    {[
                                        { id: 'white', label: 'White', color: 'bg-[#ffdecb]', border: 'border-[#e0bba7]' },
                                        { id: 'light-brown', label: 'Tan', color: 'bg-[#d09e86]', border: 'border-[#b58066]' },
                                        { id: 'dark-brown', label: 'Dark', color: 'bg-[#6b453a]', border: 'border-[#4e342e]' }
                                    ].map((tone) => (
                                        <button
                                            key={tone.id}
                                            onClick={() => setSkinTone(tone.id as any)}
                                            className={`group relative p-3 rounded-xl border transition-all duration-300 flex flex-col items-center gap-2 overflow-hidden ${skinTone === tone.id
                                                ? 'bg-neutral-800 border-indigo-500/50 shadow-[0_0_20px_-5px_rgba(99,102,241,0.2)]'
                                                : 'bg-neutral-900/50 border-white/5 hover:border-white/20 hover:bg-neutral-800'
                                                }`}
                                        >
                                            <div className={`w-8 h-8 rounded-full ${tone.color} shadow-inner bg-opacity-90 ring-1 ring-inset ring-black/10 transition-transform group-hover:scale-110`} />
                                            <span className={`text-xs font-medium transition-colors ${skinTone === tone.id ? 'text-white' : 'text-neutral-500 group-hover:text-neutral-300'}`}>
                                                {tone.label}
                                            </span>

                                            {/* Selection Indicator */}
                                            {skinTone === tone.id && (
                                                <div className="absolute top-2 right-2 flex w-2 h-2">
                                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                                                </div>
                                            )}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="w-full h-px bg-white/5" />

                            {/* Famous Person */}
                            <div className="space-y-4">
                                <div className="flex items-center justify-between cursor-pointer group" onClick={() => setIsFamous(!isFamous)}>
                                    <div className="flex flex-col">
                                        <label className="text-xs font-medium text-neutral-400 uppercase tracking-widest cursor-pointer group-hover:text-neutral-300 transition-colors">Celebrity Context</label>
                                        <span className="text-[10px] text-neutral-600 mt-0.5">Improve likeness for famous faces</span>
                                    </div>
                                    <div
                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-neutral-900 ${isFamous ? 'bg-indigo-600' : 'bg-neutral-700'
                                            }`}
                                    >
                                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isFamous ? 'translate-x-6' : 'translate-x-1'
                                            }`} />
                                    </div>
                                </div>

                                {isFamous && (
                                    <div className="animate-in slide-in-from-top-2 fade-in duration-300">
                                        <div className="relative group">
                                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                                <Star className="text-indigo-400 w-4 h-4 group-focus-within:scale-110 transition-transform" />
                                            </div>
                                            <input
                                                type="text"
                                                value={famousPersonName}
                                                onChange={(e) => setFamousPersonName(e.target.value)}
                                                placeholder="e.g. Elon Musk, Marilyn Monroe"
                                                className="block w-full bg-neutral-950 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-600 focus:border-indigo-500/50 focus:ring-1 focus:ring-indigo-500/50 focus:bg-neutral-900 transition-all"
                                            />
                                            <div className="absolute inset-y-0 right-0 pr-3 flex items-center mb-0.5">
                                                <span className="text-[10px] text-neutral-700 border border-neutral-800 rounded px-1.5 py-0.5">OPTIONAL</span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Processing & Output */}
                <div className="flex flex-col gap-8 h-full">
                    {/* Action Area (Desktop: Top aligned, Mobile: Middle) */}
                    <div className="flex flex-col items-center justify-center p-8 bg-gradient-to-br from-neutral-900/50 to-indigo-900/10 border border-white/5 rounded-2xl text-center space-y-4">
                        <div className="p-3 rounded-full bg-white/5 border border-white/10">
                            <Sparkles className="w-6 h-6 text-indigo-400" />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-white">Ready to Swap?</h3>
                            <p className="text-sm text-neutral-400">Our AI will seamlessly blend the source face onto the target body.</p>
                        </div>

                        <button
                            onClick={handleSwap}
                            disabled={!sourceFace || !targetBody || isProcessing}
                            className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all shadow-lg ${!sourceFace || !targetBody || isProcessing
                                ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                                : 'bg-white text-black hover:bg-indigo-50 hover:scale-[1.02] shadow-white/10'
                                }`}
                        >
                            {isProcessing ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    Generating...
                                </>
                            ) : (
                                <>
                                    Swap Faces
                                    <ArrowRight className="w-5 h-5" />
                                </>
                            )}
                        </button>

                        {error && (
                            <div className="flex items-center gap-2 text-red-400 text-sm bg-red-400/10 px-4 py-2 rounded-lg">
                                <AlertCircle className="w-4 h-4" />
                                {error}
                            </div>
                        )}
                    </div>

                    {/* Result Preview */}
                    <div className="flex-1 min-h-[400px] bg-neutral-950/50 border border-white/5 rounded-2xl relative overflow-hidden flex flex-col">
                        <div className="p-4 border-b border-white/5 flex items-center justify-between bg-neutral-900/30">
                            <span className="text-sm font-semibold text-neutral-300">Result</span>
                            {resultImage && (
                                <a
                                    href={resultImage}
                                    download="faceswap-result.png"
                                    target="_blank"
                                    className="flex items-center gap-1 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 rounded-lg transition-colors"
                                >
                                    <Download className="w-3 h-3" />
                                    Download
                                </a>
                            )}
                        </div>

                        <div className="flex-1 relative flex items-center justify-center p-8 bg-neutral-900/50">
                            {/* Background Pattern */}
                            <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 pointer-events-none" />

                            {resultImage ? (
                                <img
                                    src={resultImage}
                                    alt="Result"
                                    className="relative z-10 w-auto h-auto max-w-full max-h-[70vh] rounded-lg shadow-2xl shadow-black/50 object-contain"
                                />
                            ) : (
                                <div className="relative z-10 text-center text-neutral-500 opacity-50">
                                    <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-white/5 flex items-center justify-center">
                                        <ImageIcon className="w-8 h-8" />
                                    </div>
                                    <p>Result will appear here</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
