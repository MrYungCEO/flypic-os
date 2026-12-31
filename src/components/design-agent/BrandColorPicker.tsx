'use client';

import { useState, useRef, useEffect } from 'react';

interface BrandColorPickerProps {
    label: string;
    value: string;
    onChange: (color: string) => void;
}

export function BrandColorPicker({ label, value, onChange }: BrandColorPickerProps) {
    const [inputValue, setInputValue] = useState(value);
    const colorInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setInputValue(value);
    }, [value]);

    const handleHexChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        let hex = e.target.value;
        setInputValue(hex);
        
        // Auto-add # if missing
        if (hex && !hex.startsWith('#')) {
            hex = '#' + hex;
        }
        
        // Validate hex color
        if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
            onChange(hex);
        }
    };

    const handleColorPickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const color = e.target.value;
        setInputValue(color);
        onChange(color);
    };

    return (
        <div className="flex items-center gap-4 group">
            <div className="flex-1">
                <label className="block text-sm font-medium text-neutral-400 mb-2">
                    {label}
                </label>
                <div className="flex items-center gap-3">
                    {/* Color swatch */}
                    <button
                        type="button"
                        onClick={() => colorInputRef.current?.click()}
                        className="w-12 h-12 rounded-xl border-2 border-white/10 hover:border-purple-500/50 transition-all duration-300 cursor-pointer shadow-lg hover:shadow-purple-500/20 flex-shrink-0"
                        style={{ backgroundColor: value }}
                    />
                    
                    {/* Hidden native color picker */}
                    <input
                        ref={colorInputRef}
                        type="color"
                        value={value}
                        onChange={handleColorPickerChange}
                        className="sr-only"
                    />
                    
                    {/* Hex input */}
                    <input
                        type="text"
                        value={inputValue}
                        onChange={handleHexChange}
                        placeholder="#000000"
                        className="flex-1 bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-white text-sm font-mono focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/20 transition-all"
                    />
                </div>
            </div>
        </div>
    );
}

export default BrandColorPicker;
