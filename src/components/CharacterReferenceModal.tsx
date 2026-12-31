'use client';

import React, { useState, useEffect } from 'react';
import { X, Loader2, Users, Search, User2, Sparkles, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { Character, getPrimaryImageUrl } from '@/types/characters';

interface CharacterReferenceModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSelect: (characters: Character[]) => void;
    multiSelect?: boolean;
    maxSelections?: number;
    currentSelections?: Character[];
}

export const CharacterReferenceModal: React.FC<CharacterReferenceModalProps> = ({
    isOpen,
    onClose,
    onSelect,
    multiSelect = true,
    maxSelections = 5,
    currentSelections = [],
}) => {
    const [characters, setCharacters] = useState<Character[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [searchQuery, setSearchQuery] = useState('');
    const [activeTag, setActiveTag] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            fetchCharacters();
            // Pre-select current selections
            setSelectedIds(new Set(currentSelections.map(c => c.id)));
        }
    }, [isOpen, currentSelections]);

    const fetchCharacters = async () => {
        setLoading(true);
        
        // Try localStorage first
        const cached = localStorage.getItem('flypic_characters');
        if (cached) {
            try {
                setCharacters(JSON.parse(cached));
            } catch (e) {}
        }

        try {
            const res = await fetch('/api/characters');
            if (res.ok) {
                const data = await res.json();
                if (data.success && data.characters) {
                    setCharacters(data.characters);
                    localStorage.setItem('flypic_characters', JSON.stringify(data.characters));
                }
            }
        } catch (e) {
            console.error('Failed to fetch characters:', e);
        }

        setLoading(false);
    };

    const handleCharacterClick = (char: Character) => {
        if (multiSelect) {
            const newSelected = new Set(selectedIds);
            if (newSelected.has(char.id)) {
                newSelected.delete(char.id);
            } else if (newSelected.size < maxSelections) {
                newSelected.add(char.id);
            }
            setSelectedIds(newSelected);
        } else {
            onSelect([char]);
            onClose();
        }
    };

    const handleConfirm = () => {
        const selected = characters.filter(c => selectedIds.has(c.id));
        onSelect(selected);
        onClose();
    };

    // Get all unique tags
    const allTags = Array.from(new Set(characters.flatMap(c => c.tags || [])));

    // Filter characters
    const filteredCharacters = characters.filter(char => {
        const matchesSearch = !searchQuery || 
            char.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            char.description?.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesTag = !activeTag || char.tags?.includes(activeTag);
        return matchesSearch && matchesTag;
    });

    if (!isOpen) return null;

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/90 backdrop-blur-2xl z-50 flex items-center justify-center p-4"
                onClick={onClose}
            >
                <motion.div
                    initial={{ scale: 0.9, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.9, opacity: 0, y: 20 }}
                    transition={{ type: "spring", damping: 25, stiffness: 300 }}
                    className="relative bg-gradient-to-b from-[#0d0d0d] to-[#080808] border border-white/[0.08] rounded-[2rem] max-w-5xl w-full max-h-[85dvh] flex flex-col shadow-[0_0_100px_-20px_rgba(168,85,247,0.3)] overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Decorative gradient orbs */}
                    <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-[100px] pointer-events-none" />
                    <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-[100px] pointer-events-none" />

                    {/* Header */}
                    <div className="relative p-4 sm:p-8 border-b border-white/[0.05] flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-purple-500/30">
                                <Users className="w-6 h-6 text-white" />
                            </div>
                            <div>
                                <h3 className="text-2xl font-light tracking-wide text-white">
                                    Character References
                                </h3>
                                <p className="text-sm text-neutral-500 mt-0.5">
                                    Select characters for visual consistency
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-4">
                            {multiSelect && (
                                <div className="px-4 py-2 rounded-full bg-white/[0.03] border border-white/[0.05]">
                                    <span className="text-sm text-neutral-400">
                                        <span className="text-purple-400 font-semibold">{selectedIds.size}</span>
                                        <span className="mx-1">/</span>
                                        <span>{maxSelections}</span>
                                        <span className="ml-1.5 text-neutral-500">selected</span>
                                    </span>
                                </div>
                            )}
                            <button
                                onClick={onClose}
                                className="w-10 h-10 rounded-full bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] flex items-center justify-center transition-all duration-300 hover:scale-105"
                            >
                                <X className="w-5 h-5 text-neutral-400" />
                            </button>
                        </div>
                    </div>

                    {/* Search & Filters */}
                    <div className="relative px-4 sm:px-8 py-5 border-b border-white/[0.03] space-y-4">
                        {/* Search Bar */}
                        <div className="relative">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-600" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search characters by name or description..."
                                className="w-full bg-white/[0.02] border border-white/[0.05] rounded-2xl pl-12 pr-4 py-4 text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-purple-500/30 focus:bg-white/[0.04] transition-all duration-300"
                            />
                        </div>

                        {/* Tag Pills */}
                        {allTags.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => setActiveTag(null)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-300 ${
                                        activeTag === null
                                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                            : 'bg-white/[0.03] text-neutral-500 border border-white/[0.05] hover:bg-white/[0.06]'
                                    }`}
                                >
                                    All
                                </button>
                                {allTags.slice(0, 8).map(tag => (
                                    <button
                                        key={tag}
                                        onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-300 ${
                                            activeTag === tag
                                                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                                : 'bg-white/[0.03] text-neutral-500 border border-white/[0.05] hover:bg-white/[0.06]'
                                        }`}
                                    >
                                        {tag}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Content Grid */}
                    <div className="flex-1 overflow-y-auto scrollbar-styled p-4 sm:p-8">
                        {loading ? (
                            <div className="flex flex-col items-center justify-center h-64">
                                <div className="relative">
                                    <div className="w-16 h-16 rounded-full border-2 border-purple-500/20 border-t-purple-500 animate-spin" />
                                    <Users className="w-6 h-6 text-purple-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                                </div>
                                <p className="text-neutral-500 text-sm mt-6">Loading characters...</p>
                            </div>
                        ) : filteredCharacters.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-64">
                                <div className="w-20 h-20 rounded-3xl bg-white/[0.02] border border-white/[0.05] flex items-center justify-center mb-4">
                                    <User2 className="w-10 h-10 text-neutral-700" />
                                </div>
                                <p className="text-neutral-400 text-base font-light">
                                    {searchQuery || activeTag ? 'No matching characters' : 'No characters yet'}
                                </p>
                                <p className="text-neutral-600 text-sm mt-1">
                                    {!searchQuery && !activeTag && 'Create characters in the Characters tab'}
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                {filteredCharacters.map((char) => {
                                    const isSelected = selectedIds.has(char.id);
                                    const img = getPrimaryImageUrl(char);
                                    
                                    return (
                                        <motion.button
                                            key={char.id}
                                            onClick={() => handleCharacterClick(char)}
                                            whileHover={{ scale: 1.02, y: -4 }}
                                            whileTap={{ scale: 0.98 }}
                                            className={`group relative aspect-[3/4] rounded-2xl overflow-hidden transition-all duration-300 ${
                                                isSelected
                                                    ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-black shadow-lg shadow-purple-500/30'
                                                    : 'ring-1 ring-white/[0.05] hover:ring-white/[0.15]'
                                            }`}
                                        >
                                            {/* Image */}
                                            <div 
                                                className="absolute inset-0"
                                                style={{ backgroundColor: char.color || '#1a1a1a' }}
                                            >
                                                {img ? (
                                                    <Image
                                                        src={img}
                                                        alt={char.name}
                                                        fill
                                                        className="object-cover transition-transform duration-500 group-hover:scale-110"
                                                    />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                        <User2 className="w-12 h-12 text-white/20" />
                                                    </div>
                                                )}
                                            </div>

                                            {/* Gradient overlay */}
                                            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent opacity-80" />

                                            {/* Selection indicator */}
                                            <AnimatePresence>
                                                {isSelected && (
                                                    <motion.div
                                                        initial={{ scale: 0, opacity: 0 }}
                                                        animate={{ scale: 1, opacity: 1 }}
                                                        exit={{ scale: 0, opacity: 0 }}
                                                        className="absolute top-3 right-3 w-7 h-7 rounded-full bg-purple-500 flex items-center justify-center shadow-lg"
                                                    >
                                                        <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                        </svg>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>

                                            {/* Character info */}
                                            <div className="absolute bottom-0 left-0 right-0 p-4">
                                                <h4 className="text-white font-medium text-sm truncate">{char.name}</h4>
                                                {char.description && (
                                                    <p className="text-neutral-400 text-[10px] mt-0.5 line-clamp-1">{char.description}</p>
                                                )}
                                                {char.tags && char.tags.length > 0 && (
                                                    <div className="flex gap-1 mt-2">
                                                        {char.tags.slice(0, 2).map(tag => (
                                                            <span key={tag} className="px-1.5 py-0.5 rounded text-[8px] bg-white/10 text-neutral-400">
                                                                {tag}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Hover glow */}
                                            <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
                                                <div className="absolute inset-0 bg-gradient-to-t from-purple-500/20 to-transparent" />
                                            </div>
                                        </motion.button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    {multiSelect && (
                        <div className="relative p-6 border-t border-white/[0.05] flex items-center justify-between bg-black/40 backdrop-blur-xl">
                            <div className="flex items-center gap-3">
                                <Sparkles className="w-4 h-4 text-purple-400" />
                                <span className="text-xs text-neutral-500">
                                    Selected characters will maintain visual consistency across generations
                                </span>
                            </div>
                            <div className="flex gap-3">
                                <button
                                    onClick={onClose}
                                    className="px-6 py-3 rounded-xl bg-white/[0.03] border border-white/[0.05] text-neutral-300 hover:bg-white/[0.06] transition-all duration-300 font-medium text-sm"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleConfirm}
                                    disabled={selectedIds.size === 0}
                                    className="px-8 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-white hover:brightness-110 hover:shadow-lg hover:shadow-purple-500/30 transition-all duration-300 font-medium text-sm disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100 disabled:hover:shadow-none flex items-center gap-2"
                                >
                                    <Plus className="w-4 h-4" />
                                    Add {selectedIds.size > 0 && `(${selectedIds.size})`}
                                </button>
                            </div>
                        </div>
                    )}
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
};

export default CharacterReferenceModal;
