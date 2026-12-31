'use client';

import React, { useState } from 'react';
import { X, BookmarkPlus, Loader2 } from 'lucide-react';

interface SavePromptModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialPrompt?: string;
    initialThumbnail?: string;
}

const CATEGORIES = [
    { id: 'general', name: 'General' },
    { id: 'portrait', name: 'Portrait' },
    { id: 'product', name: 'Product' },
    { id: 'social_media', name: 'Social Media' },
    { id: 'landscape', name: 'Landscape' },
    { id: 'anime', name: 'Anime' },
    { id: 'abstract', name: 'Abstract' },
    { id: 'editorial', name: 'Editorial' },
    { id: 'branding', name: 'Branding' },
];

export const SavePromptModal: React.FC<SavePromptModalProps> = ({ isOpen, onClose, initialPrompt = '', initialThumbnail = '' }) => {
    const [title, setTitle] = useState('');
    const [prompt, setPrompt] = useState(initialPrompt);
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('general');
    const [tags, setTags] = useState('');
    const [isPublic, setIsPublic] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    // Reset form when opened with new data
    React.useEffect(() => {
        if (isOpen) {
            setPrompt(initialPrompt);
            setTitle('');
            setDescription('');
            setCategory('general');
            setTags('');
            setIsPublic(false);
            setSaved(false);
        }
    }, [isOpen, initialPrompt]);

    const handleSave = async () => {
        if (!title.trim() || !prompt.trim()) return;
        setSaving(true);
        try {
            const res = await fetch('/api/prompt-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: title.trim(),
                    prompt: prompt.trim(),
                    description: description.trim() || null,
                    category,
                    tags: tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : [],
                    isPublic,
                    thumbnail: initialThumbnail || null,
                    negativePrompt: null,
                    aspectRatio: null,
                    recommendedModel: null,
                }),
            });
            if (res.ok) {
                setSaved(true);
                setTimeout(() => onClose(), 1200);
            }
        } catch (err) {
            console.error('Failed to save prompt template', err);
        } finally {
            setSaving(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
            <div
                className="w-full max-w-md bg-[#0e0e12] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between p-5 border-b border-white/5">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-violet-500/10 rounded-lg text-violet-400">
                            <BookmarkPlus className="w-5 h-5" />
                        </div>
                        <h2 className="text-lg font-bold text-white">Save to Library</h2>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full text-neutral-400 hover:text-white transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Form */}
                <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto scrollbar-styled">
                    {/* Title */}
                    <div>
                        <label className="block text-xs font-semibold text-white/50 uppercase tracking-wider mb-1.5">Title *</label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="e.g. Cinematic Portrait"
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white placeholder-white/20 focus:outline-none focus:border-violet-500/50 transition-colors"
                        />
                    </div>

                    {/* Prompt */}
                    <div>
                        <label className="block text-xs font-semibold text-white/50 uppercase tracking-wider mb-1.5">Prompt *</label>
                        <textarea
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            rows={3}
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white placeholder-white/20 focus:outline-none focus:border-violet-500/50 transition-colors resize-none"
                        />
                    </div>

                    {/* Description */}
                    <div>
                        <label className="block text-xs font-semibold text-white/50 uppercase tracking-wider mb-1.5">Description</label>
                        <input
                            type="text"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Brief description (optional)"
                            className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white placeholder-white/20 focus:outline-none focus:border-violet-500/50 transition-colors"
                        />
                    </div>

                    {/* Category + Tags row */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-semibold text-white/50 uppercase tracking-wider mb-1.5">Category</label>
                            <select
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-violet-500/50 transition-colors appearance-none"
                            >
                                {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-white/50 uppercase tracking-wider mb-1.5">Tags</label>
                            <input
                                type="text"
                                value={tags}
                                onChange={(e) => setTags(e.target.value)}
                                placeholder="e.g. portrait, dark"
                                className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white placeholder-white/20 focus:outline-none focus:border-violet-500/50 transition-colors"
                            />
                        </div>
                    </div>

                    {/* Public toggle */}
                    <label className="flex items-center gap-3 cursor-pointer">
                        <div
                            className={`w-10 h-5 rounded-full transition-colors relative ${isPublic ? 'bg-violet-500' : 'bg-white/10'}`}
                            onClick={() => setIsPublic(!isPublic)}
                        >
                            <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${isPublic ? 'translate-x-5' : 'translate-x-0.5'}`} />
                        </div>
                        <span className="text-sm text-white/60">Share with community</span>
                    </label>
                </div>

                {/* Footer */}
                <div className="p-5 border-t border-white/5 flex gap-3">
                    <button onClick={onClose} className="flex-1 py-2.5 rounded-xl text-sm font-medium text-white/50 bg-white/5 hover:bg-white/10 transition-colors">
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={!title.trim() || !prompt.trim() || saving || saved}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-semibold text-white transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${
                            saved
                                ? 'bg-emerald-500'
                                : 'bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500'
                        }`}
                    >
                        {saving ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : saved ? (
                            'Saved!'
                        ) : (
                            <>
                                <BookmarkPlus className="w-4 h-4" />
                                Save
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};
