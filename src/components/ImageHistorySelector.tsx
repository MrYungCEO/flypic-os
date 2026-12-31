'use client';

import React, { useState, useEffect } from 'react';
import { X, Loader2, Image as ImageIcon, Search } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';

interface Generation {
    id: string;
    imageUrl: string;
    prompt: string;
    createdAt: string;
}

interface ImageHistorySelectorProps {
    isOpen: boolean;
    onClose: () => void;
    onSelect: (imageUrls: string[]) => void;
    multiSelect?: boolean;
    maxSelections?: number;
    title?: string;
}

export const ImageHistorySelector: React.FC<ImageHistorySelectorProps> = ({
    isOpen,
    onClose,
    onSelect,
    multiSelect = false,
    maxSelections = 5,
    title = 'Select from History',
}) => {
    const [generations, setGenerations] = useState<Generation[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        if (isOpen) {
            fetchGenerations();
            setSelectedIds(new Set());
        }
    }, [isOpen]);

    const fetchGenerations = async () => {
        setLoading(true);
        try {
            const response = await fetch('/api/generations/history?limit=50');
            const data = await response.json();
            setGenerations(data.generations || []);
        } catch (error) {
            console.error('Failed to fetch generations:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleImageClick = (gen: Generation) => {
        if (multiSelect) {
            const newSelected = new Set(selectedIds);
            if (newSelected.has(gen.id)) {
                newSelected.delete(gen.id);
            } else if (newSelected.size < maxSelections) {
                newSelected.add(gen.id);
            }
            setSelectedIds(newSelected);
        } else {
            // Single select - immediately select and close
            onSelect([gen.imageUrl]);
            onClose();
        }
    };

    const handleConfirm = () => {
        const selectedUrls = generations
            .filter(gen => selectedIds.has(gen.id))
            .map(gen => gen.imageUrl);
        onSelect(selectedUrls);
        onClose();
    };

    const filteredGenerations = generations.filter(gen =>
        gen.prompt.toLowerCase().includes(searchQuery.toLowerCase())
    );

    if (!isOpen) return null;

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/80 backdrop-blur-xl z-50 flex items-center justify-center p-4"
                onClick={onClose}
            >
                <motion.div
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    className="bg-[#0a0a0a] border border-white/10 rounded-2xl sm:rounded-3xl max-w-5xl w-full max-h-[90dvh] sm:max-h-[85vh] flex flex-col shadow-2xl mx-2 sm:mx-0"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header */}
                    <div className="p-4 sm:p-6 border-b border-white/5 flex items-center justify-between">
                        <div>
                            <h3 className="text-xl font-light tracking-wide text-white uppercase flex items-center gap-3">
                                <ImageIcon className="w-6 h-6 text-purple-400" />
                                {title}
                            </h3>
                            {multiSelect && (
                                <p className="text-sm text-neutral-500 mt-1">
                                    {selectedIds.size} / {maxSelections} selected
                                </p>
                            )}
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 hover:bg-white/10 rounded-full transition-colors"
                        >
                            <X className="w-5 h-5 text-neutral-400" />
                        </button>
                    </div>

                    {/* Search Bar */}
                    <div className="px-4 sm:px-6 pt-3 sm:pt-4">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search by prompt..."
                                className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-purple-500/50 transition-all"
                            />
                        </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 overflow-y-auto scrollbar-styled p-3 sm:p-6">
                        {loading ? (
                            <div className="flex flex-col items-center justify-center h-64">
                                <Loader2 className="w-12 h-12 text-purple-400 animate-spin mb-4" />
                                <p className="text-neutral-500 text-sm">Loading your history...</p>
                            </div>
                        ) : filteredGenerations.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-64">
                                <ImageIcon className="w-16 h-16 text-neutral-700 mb-4" />
                                <p className="text-neutral-500 text-sm">
                                    {searchQuery ? 'No matching images found' : 'No images in history yet'}
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3 md:gap-4">
                                {filteredGenerations.map((gen) => {
                                    const isSelected = selectedIds.has(gen.id);
                                    return (
                                        <button
                                            key={gen.id}
                                            onClick={() => handleImageClick(gen)}
                                            className={`group relative aspect-square bg-neutral-900 rounded-xl overflow-hidden border-2 transition-all duration-300 hover:scale-105 ${isSelected
                                                    ? 'border-purple-500 shadow-lg shadow-purple-500/20'
                                                    : 'border-white/5 hover:border-purple-500/50'
                                                }`}
                                        >
                                            <Image
                                                src={gen.imageUrl}
                                                alt={gen.prompt}
                                                fill
                                                className="object-cover"
                                            />

                                            {/* Selection Indicator */}
                                            {isSelected && (
                                                <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-purple-500 flex items-center justify-center shadow-lg">
                                                    <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                    </svg>
                                                </div>
                                            )}

                                            {/* Hover Overlay */}
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3">
                                                <p className="text-white text-xs font-light line-clamp-2 leading-relaxed">
                                                    {gen.prompt}
                                                </p>
                                                <p className="text-neutral-400 text-[10px] mt-1">
                                                    {new Date(gen.createdAt).toLocaleDateString()}
                                                </p>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    {multiSelect && (
                        <div className="p-4 sm:p-6 border-t border-white/5 flex justify-end gap-3">
                            <button
                                onClick={onClose}
                                className="px-6 py-2.5 rounded-xl bg-white/5 text-white hover:bg-white/10 transition-colors font-medium text-sm"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleConfirm}
                                disabled={selectedIds.size === 0}
                                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-white hover:brightness-110 transition-all font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Select {selectedIds.size > 0 && `(${selectedIds.size})`}
                            </button>
                        </div>
                    )}
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
};
