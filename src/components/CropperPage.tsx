'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
    Upload, Download, RotateCcw, RotateCw,
    Crop, Maximize, Square, Smartphone, Monitor, Image as LucideImage,
    Loader2, X, Check, Lock, Unlock
} from 'lucide-react';

const PRESET_RATIOS = [
    { label: 'Free', value: 0, icon: Maximize },
    { label: '1:1', value: 1, icon: Square },
    { label: '4:5', value: 4 / 5, icon: Smartphone },
    { label: '9:16', value: 9 / 16, icon: Smartphone },
    { label: '16:9', value: 16 / 9, icon: Monitor },
    { label: '4:3', value: 4 / 3, icon: Monitor },
    { label: '3:2', value: 3 / 2, icon: LucideImage },
    { label: '2:3', value: 2 / 3, icon: LucideImage },
    { label: '21:9', value: 21 / 9, icon: Monitor },
];

interface CropBox {
    x: number; y: number; w: number; h: number;
}

interface CropperPageProps {
    initialImage?: string;
    onCropComplete?: (croppedUrl: string) => void;
}

export function CropperPage({ initialImage, onCropComplete }: CropperPageProps) {
    const [imageSrc, setImageSrc] = useState<string | null>(initialImage || null);
    const [imgNatural, setImgNatural] = useState({ w: 0, h: 0 });
    const [imgDisplay, setImgDisplay] = useState({ w: 0, h: 0, x: 0, y: 0 });
    const [cropBox, setCropBox] = useState<CropBox>({ x: 0, y: 0, w: 0, h: 0 });
    const [rotation, setRotation] = useState(0);
    const [aspect, setAspect] = useState<number | null>(null); // null = freeform
    const [isExporting, setIsExporting] = useState(false);
    const [customW, setCustomW] = useState('');
    const [customH, setCustomH] = useState('');
    const [dragging, setDragging] = useState<string | null>(null);
    const [dragStart, setDragStart] = useState({ mx: 0, my: 0, box: { x: 0, y: 0, w: 0, h: 0 } });

    const containerRef = useRef<HTMLDivElement>(null);
    const imgRef = useRef<HTMLImageElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Compute display dimensions when image loads or container resizes
    const computeLayout = useCallback(() => {
        if (!imgRef.current || !containerRef.current || !imgNatural.w) return;
        const cRect = containerRef.current.getBoundingClientRect();
        const padding = 40;
        const maxW = cRect.width - padding * 2;
        const maxH = cRect.height - padding * 2;
        const scale = Math.min(maxW / imgNatural.w, maxH / imgNatural.h, 1);
        const dw = imgNatural.w * scale;
        const dh = imgNatural.h * scale;
        const dx = (cRect.width - dw) / 2;
        const dy = (cRect.height - dh) / 2;
        setImgDisplay({ w: dw, h: dh, x: dx, y: dy });
        // Init crop box to full image if not set
        if (cropBox.w === 0 && cropBox.h === 0) {
            setCropBox({ x: 0, y: 0, w: dw, h: dh });
        }
    }, [imgNatural, cropBox.w, cropBox.h]);

    useEffect(() => { computeLayout(); }, [computeLayout]);
    useEffect(() => {
        const ro = new ResizeObserver(() => computeLayout());
        if (containerRef.current) ro.observe(containerRef.current);
        return () => ro.disconnect();
    }, [computeLayout]);

    const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
        const img = e.currentTarget;
        setImgNatural({ w: img.naturalWidth, h: img.naturalHeight });
        setCropBox({ x: 0, y: 0, w: 0, h: 0 }); // Reset so computeLayout sets it
    };

    // Scale factor from display to natural pixels
    const scale = imgNatural.w && imgDisplay.w ? imgNatural.w / imgDisplay.w : 1;

    // Pixel dimensions of crop in original image coords
    const pixelW = Math.round(cropBox.w * scale);
    const pixelH = Math.round(cropBox.h * scale);

    // Clamp crop box within image bounds
    const clampBox = (box: CropBox): CropBox => {
        const minSize = 20;
        let { x, y, w, h } = box;
        w = Math.max(w, minSize);
        h = Math.max(h, minSize);
        x = Math.max(0, Math.min(x, imgDisplay.w - w));
        y = Math.max(0, Math.min(y, imgDisplay.h - h));
        w = Math.min(w, imgDisplay.w - x);
        h = Math.min(h, imgDisplay.h - y);
        return { x, y, w, h };
    };

    // Enforce aspect ratio from a given edge
    const enforceAspect = (box: CropBox, anchor: string): CropBox => {
        if (!aspect) return box;
        let { x, y, w, h } = box;
        if (anchor.includes('e') || anchor.includes('w') || anchor === 'move') {
            h = w / aspect;
        } else {
            w = h * aspect;
        }
        return clampBox({ x, y, w, h });
    };

    // Drag handlers
    const handlePointerDown = (handle: string, e: React.PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setDragging(handle);
        setDragStart({ mx: e.clientX, my: e.clientY, box: { ...cropBox } });
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
    };

    const handlePointerMove = useCallback((e: React.PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - dragStart.mx;
        const dy = e.clientY - dragStart.my;
        const b = dragStart.box;
        let newBox: CropBox;

        switch (dragging) {
            case 'move':
                newBox = clampBox({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h });
                break;
            case 'n':
                newBox = clampBox({ x: b.x, y: b.y + dy, w: b.w, h: b.h - dy });
                break;
            case 's':
                newBox = clampBox({ x: b.x, y: b.y, w: b.w, h: b.h + dy });
                break;
            case 'w':
                newBox = clampBox({ x: b.x + dx, y: b.y, w: b.w - dx, h: b.h });
                break;
            case 'e':
                newBox = clampBox({ x: b.x, y: b.y, w: b.w + dx, h: b.h });
                break;
            case 'nw':
                newBox = clampBox({ x: b.x + dx, y: b.y + dy, w: b.w - dx, h: b.h - dy });
                break;
            case 'ne':
                newBox = clampBox({ x: b.x, y: b.y + dy, w: b.w + dx, h: b.h - dy });
                break;
            case 'sw':
                newBox = clampBox({ x: b.x + dx, y: b.y, w: b.w - dx, h: b.h + dy });
                break;
            case 'se':
                newBox = clampBox({ x: b.x, y: b.y, w: b.w + dx, h: b.h + dy });
                break;
            default:
                return;
        }

        if (aspect) newBox = enforceAspect(newBox, dragging);
        setCropBox(newBox);
    }, [dragging, dragStart, aspect, imgDisplay]);

    const handlePointerUp = useCallback(() => { setDragging(null); }, []);

    // File handling
    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => { setImageSrc(reader.result as string); setRotation(0); };
        reader.readAsDataURL(file);
    };

    const handlePaste = useCallback((e: ClipboardEvent) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of Array.from(items)) {
            if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                    const reader = new FileReader();
                    reader.onload = () => { setImageSrc(reader.result as string); setRotation(0); };
                    reader.readAsDataURL(file);
                }
            }
        }
    }, []);

    useEffect(() => {
        document.addEventListener('paste', handlePaste);
        return () => document.removeEventListener('paste', handlePaste);
    }, [handlePaste]);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file?.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = () => { setImageSrc(reader.result as string); setRotation(0); };
            reader.readAsDataURL(file);
        }
    }, []);

    const setPresetAspect = (value: number) => {
        if (value === 0) {
            setAspect(null);
        } else {
            setAspect(value);
            // Adjust current box to match ratio
            const newH = cropBox.w / value;
            setCropBox(clampBox({ ...cropBox, h: newH }));
        }
    };

    const applyCustomRatio = () => {
        const w = parseFloat(customW);
        const h = parseFloat(customH);
        if (w > 0 && h > 0) {
            setAspect(w / h);
            const newH = cropBox.w / (w / h);
            setCropBox(clampBox({ ...cropBox, h: newH }));
        }
    };

    // Export
    const handleExport = async () => {
        if (!imageSrc) return;
        setIsExporting(true);
        try {
            const image = new window.Image();
            image.crossOrigin = 'anonymous';
            await new Promise<void>((resolve, reject) => {
                image.onload = () => resolve();
                image.onerror = reject;
                image.src = imageSrc;
            });

            const cx = cropBox.x * scale;
            const cy = cropBox.y * scale;
            const cw = cropBox.w * scale;
            const ch = cropBox.h * scale;

            const canvas = document.createElement('canvas');
            canvas.width = Math.round(cw);
            canvas.height = Math.round(ch);
            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(image, cx, cy, cw, ch, 0, 0, cw, ch);

            const dataUrl = canvas.toDataURL('image/png');
            if (onCropComplete) onCropComplete(dataUrl);

            const link = document.createElement('a');
            link.href = dataUrl;
            link.download = `cropped-${Date.now()}.png`;
            link.click();
        } catch (err) {
            console.error('Export failed:', err);
        } finally {
            setIsExporting(false);
        }
    };

    // Edge handle cursor map
    const cursors: Record<string, string> = {
        n: 'cursor-ns-resize', s: 'cursor-ns-resize',
        w: 'cursor-ew-resize', e: 'cursor-ew-resize',
        nw: 'cursor-nwse-resize', se: 'cursor-nwse-resize',
        ne: 'cursor-nesw-resize', sw: 'cursor-nesw-resize',
        move: 'cursor-move',
    };

    return (
        <div
            className="h-full flex flex-col bg-black/20"
            onDrop={handleDrop}
            onDragOver={e => e.preventDefault()}
        >
            {/* Toolbar */}
            <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5 bg-black/30 flex-wrap">
                <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs text-neutral-300 transition-all"
                >
                    <Upload className="w-3.5 h-3.5" /> Upload Image
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />

                {imageSrc && (
                    <>
                        <div className="w-px h-6 bg-white/10 mx-1" />
                        <button onClick={() => setRotation(r => r - 90)} className="p-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-neutral-400 hover:text-white transition-all" title="Rotate left">
                            <RotateCcw className="w-4 h-4" />
                        </button>
                        <button onClick={() => setRotation(r => r + 90)} className="p-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-neutral-400 hover:text-white transition-all" title="Rotate right">
                            <RotateCw className="w-4 h-4" />
                        </button>
                        <div className="ml-auto flex items-center gap-2">
                            <button onClick={() => { setImageSrc(null); setRotation(0); setCropBox({ x: 0, y: 0, w: 0, h: 0 }); }} className="p-1.5 bg-white/5 hover:bg-red-500/20 rounded-lg text-neutral-400 hover:text-red-400 transition-all" title="Clear">
                                <X className="w-4 h-4" />
                            </button>
                            <button
                                onClick={handleExport}
                                disabled={isExporting || cropBox.w < 20}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-purple-600 to-pink-600 text-white rounded-lg text-xs font-medium disabled:opacity-50 hover:opacity-90 transition-all"
                            >
                                {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                                Export {pixelW}x{pixelH}
                            </button>
                        </div>
                    </>
                )}
            </div>

            <div className="flex-1 flex overflow-hidden">
                {/* Cropper Area */}
                <div
                    ref={containerRef}
                    className="flex-1 relative overflow-hidden bg-[#0a0a0a] select-none"
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                >
                    {imageSrc ? (
                        <>
                            {/* Image */}
                            <img
                                ref={imgRef}
                                src={imageSrc}
                                alt="Source"
                                onLoad={handleImageLoad}
                                className="absolute pointer-events-none"
                                style={{
                                    left: imgDisplay.x,
                                    top: imgDisplay.y,
                                    width: imgDisplay.w,
                                    height: imgDisplay.h,
                                    transform: `rotate(${rotation}deg)`,
                                }}
                                draggable={false}
                            />

                            {/* Dimmed overlay outside crop */}
                            {imgDisplay.w > 0 && (
                                <svg
                                    className="absolute pointer-events-none"
                                    style={{ left: imgDisplay.x, top: imgDisplay.y, width: imgDisplay.w, height: imgDisplay.h }}
                                >
                                    <defs>
                                        <mask id="cropMask">
                                            <rect width="100%" height="100%" fill="white" />
                                            <rect x={cropBox.x} y={cropBox.y} width={cropBox.w} height={cropBox.h} fill="black" />
                                        </mask>
                                    </defs>
                                    <rect width="100%" height="100%" fill="rgba(0,0,0,0.6)" mask="url(#cropMask)" />
                                </svg>
                            )}

                            {/* Crop box with handles */}
                            {imgDisplay.w > 0 && (
                                <div
                                    className="absolute"
                                    style={{
                                        left: imgDisplay.x + cropBox.x,
                                        top: imgDisplay.y + cropBox.y,
                                        width: cropBox.w,
                                        height: cropBox.h,
                                    }}
                                >
                                    {/* Crop border */}
                                    <div className="absolute inset-0 border-2 border-purple-500 pointer-events-none">
                                        {/* Rule of thirds grid */}
                                        <div className="absolute left-1/3 top-0 bottom-0 w-px bg-purple-500/30" />
                                        <div className="absolute left-2/3 top-0 bottom-0 w-px bg-purple-500/30" />
                                        <div className="absolute top-1/3 left-0 right-0 h-px bg-purple-500/30" />
                                        <div className="absolute top-2/3 left-0 right-0 h-px bg-purple-500/30" />
                                    </div>

                                    {/* Move handle (center area) */}
                                    <div
                                        className={`absolute inset-4 ${cursors.move}`}
                                        onPointerDown={e => handlePointerDown('move', e)}
                                    />

                                    {/* Edge handles — full side draggable */}
                                    {/* Top */}
                                    <div className={`absolute -top-1 left-4 right-4 h-3 ${cursors.n}`} onPointerDown={e => handlePointerDown('n', e)} />
                                    {/* Bottom */}
                                    <div className={`absolute -bottom-1 left-4 right-4 h-3 ${cursors.s}`} onPointerDown={e => handlePointerDown('s', e)} />
                                    {/* Left */}
                                    <div className={`absolute top-4 -left-1 bottom-4 w-3 ${cursors.w}`} onPointerDown={e => handlePointerDown('w', e)} />
                                    {/* Right */}
                                    <div className={`absolute top-4 -right-1 bottom-4 w-3 ${cursors.e}`} onPointerDown={e => handlePointerDown('e', e)} />

                                    {/* Corner handles */}
                                    {(['nw', 'ne', 'sw', 'se'] as const).map(corner => {
                                        const isTop = corner.includes('n');
                                        const isLeft = corner.includes('w');
                                        return (
                                            <div
                                                key={corner}
                                                className={`absolute w-4 h-4 bg-white border-2 border-purple-500 rounded-sm ${cursors[corner]}`}
                                                style={{
                                                    top: isTop ? -6 : undefined,
                                                    bottom: !isTop ? -6 : undefined,
                                                    left: isLeft ? -6 : undefined,
                                                    right: !isLeft ? -6 : undefined,
                                                }}
                                                onPointerDown={e => handlePointerDown(corner, e)}
                                            />
                                        );
                                    })}

                                    {/* Mid-edge handles */}
                                    {/* Top center */}
                                    <div className={`absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-2 bg-white rounded-full ${cursors.n}`} onPointerDown={e => handlePointerDown('n', e)} />
                                    {/* Bottom center */}
                                    <div className={`absolute -bottom-1 left-1/2 -translate-x-1/2 w-6 h-2 bg-white rounded-full ${cursors.s}`} onPointerDown={e => handlePointerDown('s', e)} />
                                    {/* Left center */}
                                    <div className={`absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-6 bg-white rounded-full ${cursors.w}`} onPointerDown={e => handlePointerDown('w', e)} />
                                    {/* Right center */}
                                    <div className={`absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-6 bg-white rounded-full ${cursors.e}`} onPointerDown={e => handlePointerDown('e', e)} />

                                    {/* Pixel dimension labels on edges */}
                                    {/* Top edge — width */}
                                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-purple-600 rounded text-[10px] font-mono text-white whitespace-nowrap pointer-events-none">
                                        {pixelW}px
                                    </div>
                                    {/* Bottom edge — width */}
                                    <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-purple-600 rounded text-[10px] font-mono text-white whitespace-nowrap pointer-events-none">
                                        {pixelW}px
                                    </div>
                                    {/* Left edge — height */}
                                    <div className="absolute top-1/2 -left-12 -translate-y-1/2 px-2 py-0.5 bg-purple-600 rounded text-[10px] font-mono text-white whitespace-nowrap pointer-events-none">
                                        {pixelH}px
                                    </div>
                                    {/* Right edge — height */}
                                    <div className="absolute top-1/2 -right-12 -translate-y-1/2 px-2 py-0.5 bg-purple-600 rounded text-[10px] font-mono text-white whitespace-nowrap pointer-events-none">
                                        {pixelH}px
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="h-full flex items-center justify-center">
                            <div
                                className="text-center p-12 border-2 border-dashed border-white/10 rounded-2xl max-w-md cursor-pointer hover:border-purple-500/30 transition-colors"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <LucideImage className="w-12 h-12 text-neutral-600 mx-auto mb-4" />
                                <p className="text-neutral-400 text-sm mb-2">Drop an image here, paste from clipboard, or click to upload</p>
                                <p className="text-neutral-600 text-xs">Supports PNG, JPG, WebP</p>
                            </div>
                        </div>
                    )}
                </div>

                {/* Side Panel */}
                {imageSrc && (
                    <div className="w-56 border-l border-white/5 bg-black/30 p-4 space-y-4 overflow-y-auto">
                        <div>
                            <h3 className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium mb-2">Aspect Ratio</h3>
                            <div className="grid grid-cols-3 gap-1.5">
                                {PRESET_RATIOS.map(r => {
                                    const Icon = r.icon as any;
                                    const isActive = r.value === 0 ? aspect === null : aspect === r.value;
                                    return (
                                        <button
                                            key={r.label}
                                            onClick={() => setPresetAspect(r.value)}
                                            className={`flex flex-col items-center gap-1 p-2 rounded-lg text-[10px] transition-all ${
                                                isActive
                                                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                                    : 'bg-white/5 text-neutral-500 hover:bg-white/10 hover:text-neutral-300 border border-transparent'
                                            }`}
                                        >
                                            <Icon className="w-3.5 h-3.5" />
                                            {r.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Custom Ratio */}
                        <div>
                            <h3 className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium mb-2">Custom Ratio</h3>
                            <div className="flex items-center gap-1.5">
                                <input value={customW} onChange={e => setCustomW(e.target.value)} placeholder="W" className="w-14 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white text-center placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-purple-500/50" />
                                <span className="text-neutral-600 text-xs">:</span>
                                <input value={customH} onChange={e => setCustomH(e.target.value)} placeholder="H" className="w-14 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white text-center placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-purple-500/50" />
                                <button onClick={applyCustomRatio} disabled={!customW || !customH} className="p-1.5 bg-purple-500/20 text-purple-400 rounded-lg disabled:opacity-30 hover:bg-purple-500/30 transition-all">
                                    <Check className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>

                        {/* Lock indicator */}
                        <div className="flex items-center gap-2 text-[10px] text-neutral-500">
                            {aspect ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                            {aspect ? `Ratio locked (${aspect.toFixed(2)})` : 'Freeform crop'}
                        </div>

                        {/* Output info */}
                        <div className="p-3 bg-white/5 rounded-lg space-y-1">
                            <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium">Output Size</p>
                            <p className="text-sm text-white font-medium font-mono">{pixelW} x {pixelH}</p>
                            <p className="text-[10px] text-neutral-600">{(pixelW * pixelH / 1000000).toFixed(2)} MP</p>
                        </div>

                        {/* Rotation */}
                        <div>
                            <h3 className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium mb-2">Rotation</h3>
                            <input type="range" min={-180} max={180} step={1} value={rotation} onChange={e => setRotation(parseInt(e.target.value))} className="w-full accent-purple-500" />
                            <div className="flex justify-between text-[10px] text-neutral-600 mt-1">
                                <span>-180</span>
                                <span className="text-white">{rotation}&deg;</span>
                                <span>180</span>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
