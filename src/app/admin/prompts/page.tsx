'use client';

import React, { useState, useEffect } from 'react';
import {
    Plus, Folder, Trash2, Edit2, ChevronRight, Save, X,
    Sparkles, Settings, ArrowLeft, Loader2, RefreshCw
} from 'lucide-react';
import Link from 'next/link';

// Types
interface PromptCategory {
    id: string;
    name: string;
    description: string;
    sortOrder: number;
    prompts: Prompt[];
}

interface Prompt {
    id: string;
    title: string;
    content: string;
    description?: string;
    categoryId: string;
}

export default function AdminPromptsPage() {
    const [categories, setCategories] = useState<PromptCategory[]>([]);
    const [selectedCategory, setSelectedCategory] = useState<PromptCategory | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    // Modal States
    const [categoryModal, setCategoryModal] = useState<{ isOpen: boolean, mode: 'create' | 'edit', data?: any }>({ isOpen: false, mode: 'create' });
    const [promptModal, setPromptModal] = useState<{ isOpen: boolean, mode: 'create' | 'edit', data?: any }>({ isOpen: false, mode: 'create' });
    const [generatorModal, setGeneratorModal] = useState(false);
    const [settingsModal, setSettingsModal] = useState(false);

    // Generator State
    const [genTopic, setGenTopic] = useState('');
    const [genAmount, setGenAmount] = useState(5);
    const [isGenerating, setIsGenerating] = useState(false);
    const [generatedPrompts, setGeneratedPrompts] = useState<string[]>([]);

    // Settings State
    const [systemPrompt, setSystemPrompt] = useState('');
    const [loadingSys, setLoadingSys] = useState(false);

    useEffect(() => {
        fetchCategories();
    }, []);

    const fetchCategories = async () => {
        setIsLoading(true);
        try {
            const res = await fetch('/api/admin/prompts');
            const data = await res.json();
            if (data.categories) {
                setCategories(data.categories);
                // Refresh selected category if open
                if (selectedCategory) {
                    const updated = data.categories.find((c: any) => c.id === selectedCategory.id);
                    if (updated) setSelectedCategory(updated);
                }
            }
        } catch (err) {
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    };

    // --- Category Actions ---
    const handleSaveCategory = async (e: React.FormEvent) => {
        e.preventDefault();
        const form = e.target as HTMLFormElement;
        const name = (form.elements.namedItem('name') as HTMLInputElement).value;
        const description = (form.elements.namedItem('description') as HTMLInputElement).value;

        const payload = {
            type: 'category',
            action: categoryModal.mode,
            data: {
                id: categoryModal.data?.id,
                name,
                description
            }
        };

        await fetch('/api/admin/prompts', {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        setCategoryModal({ ...categoryModal, isOpen: false });
        fetchCategories();
    };

    const handleDeleteCategory = async (id: string) => {
        if (!confirm('Delete category and all its prompts?')) return;
        await fetch(`/api/admin/prompts?type=category&id=${id}`, { method: 'DELETE' });
        fetchCategories();
        if (selectedCategory?.id === id) setSelectedCategory(null);
    };

    // --- Prompt Actions ---
    const handleSavePrompt = async (e: React.FormEvent) => {
        e.preventDefault();
        const form = e.target as HTMLFormElement;
        const title = (form.elements.namedItem('title') as HTMLInputElement).value;
        const content = (form.elements.namedItem('content') as HTMLTextAreaElement).value;
        const description = (form.elements.namedItem('description') as HTMLInputElement).value;

        const payload = {
            type: 'prompt',
            action: promptModal.mode,
            data: {
                id: promptModal.data?.id,
                categoryId: selectedCategory?.id,
                title,
                content,
                description
            }
        };

        const res = await fetch('/api/admin/prompts', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        if (res.ok) {
            setPromptModal({ ...promptModal, isOpen: false });
            fetchCategories();
        }
    };

    const handleDeletePrompt = async (id: string) => {
        if (!confirm('Delete prompt?')) return;
        await fetch(`/api/admin/prompts?type=prompt&id=${id}`, { method: 'DELETE' });
        fetchCategories();
    };

    // --- Generator ---
    const handleGenerate = async () => {
        setIsGenerating(true);
        try {
            const res = await fetch('/api/admin/prompts/generate', {
                method: 'POST',
                body: JSON.stringify({ topic: genTopic, amount: genAmount })
            });
            const data = await res.json();
            if (data.prompts) setGeneratedPrompts(data.prompts);
        } catch (err) {
            console.error(err);
        } finally {
            setIsGenerating(false);
        }
    };

    const saveGeneratedPrompt = async (text: string) => {
        if (!selectedCategory) return;
        const title = genTopic + ' ' + Math.floor(Math.random() * 100);
        await fetch('/api/admin/prompts', {
            method: 'POST',
            body: JSON.stringify({
                type: 'prompt',
                action: 'create',
                data: {
                    categoryId: selectedCategory.id,
                    title: title,
                    content: text,
                    description: 'AI Generated'
                }
            })
        });
        // Remove from list or show success
        setGeneratedPrompts(prev => prev.filter(p => p !== text));
        fetchCategories();
    };

    // --- System Prompt ---
    const openSettings = async () => {
        setSettingsModal(true);
        setLoadingSys(true);
        try {
            const res = await fetch('/api/admin/prompts/system?name=PromptGenerator');
            const data = await res.json();
            if (data.systemPrompt) {
                setSystemPrompt(data.systemPrompt.content);
            }
        } finally {
            setLoadingSys(false);
        }
    };

    const saveSystemPrompt = async () => {
        await fetch('/api/admin/prompts/system', {
            method: 'POST',
            body: JSON.stringify({
                name: 'PromptGenerator',
                content: systemPrompt,
                description: 'System prompt for AI Prompt Generation'
            })
        });
        setSettingsModal(false);
    };


    return (
        <div className="min-h-screen bg-[#0a0a0a] text-white p-6 lg:p-10">
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex items-center justify-between mb-10">
                    <div className="flex items-center gap-4">
                        <Link href="/app/admin" className="p-2 bg-white/5 rounded-full hover:bg-white/10 transition-colors">
                            <ArrowLeft className="w-5 h-5" />
                        </Link>
                        <div>
                            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-indigo-400">
                                Prompt Library
                            </h1>
                            <p className="text-neutral-400 mt-1">Manage categories and prompts</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={openSettings}
                            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 transition-colors text-neutral-400 hover:text-white"
                            title="Generator Settings"
                        >
                            <Settings className="w-5 h-5" />
                        </button>
                        <button
                            onClick={() => setCategoryModal({ isOpen: true, mode: 'create' })}
                            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg flex items-center gap-2 transition-colors font-medium shadow-lg shadow-purple-900/20"
                        >
                            <Plus className="w-4 h-4" />
                            New Category
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 h-[calc(100vh-200px)]">
                    {/* Categories Sidebar */}
                    <div className="bg-[#111] border border-white/10 rounded-2xl p-4 overflow-y-auto scrollbar-thin flex flex-col gap-2">
                        <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-widest px-2 mb-2">Categories</h2>
                        {categories.map(cat => (
                            <div
                                key={cat.id}
                                onClick={() => setSelectedCategory(cat)}
                                className={`group flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all ${selectedCategory?.id === cat.id ? 'bg-purple-900/20 border border-purple-500/30 text-white' : 'hover:bg-white/5 text-neutral-400 hover:text-white border border-transparent'}`}
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <Folder className={`w-4 h-4 flex-shrink-0 ${selectedCategory?.id === cat.id ? 'text-purple-400' : 'text-neutral-600'}`} />
                                    <span className="truncate font-medium">{cat.name}</span>
                                </div>
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button
                                        onClick={(e) => { e.stopPropagation(); setCategoryModal({ isOpen: true, mode: 'edit', data: cat }); }}
                                        className="p-1.5 hover:bg-white/10 rounded-lg text-neutral-400 hover:text-white"
                                    >
                                        <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                        onClick={(e) => { e.stopPropagation(); handleDeleteCategory(cat.id); }}
                                        className="p-1.5 hover:bg-red-500/20 rounded-lg text-neutral-400 hover:text-red-400"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Prompts List */}
                    <div className="lg:col-span-3 bg-[#111] border border-white/10 rounded-2xl p-6 overflow-y-auto scrollbar-thin relative flex flex-col">
                        {selectedCategory ? (
                            <>
                                <div className="flex items-center justify-between mb-6 pb-6 border-b border-white/5">
                                    <div>
                                        <h2 className="text-2xl font-bold text-white mb-1">{selectedCategory.name}</h2>
                                        <p className="text-sm text-neutral-500">{selectedCategory.description || 'No description'}</p>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <button
                                            onClick={() => setGeneratorModal(true)}
                                            className="px-4 py-2 bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-600 hover:to-purple-600 text-white rounded-lg flex items-center gap-2 transition-all shadow-lg font-medium"
                                        >
                                            <Sparkles className="w-4 h-4" />
                                            Generate Ideas
                                        </button>
                                        <button
                                            onClick={() => setPromptModal({ isOpen: true, mode: 'create' })}
                                            className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg flex items-center gap-2 transition-colors font-medium"
                                        >
                                            <Plus className="w-4 h-4" />
                                            Add Prompt
                                        </button>
                                    </div>
                                </div>

                                {selectedCategory.prompts.length === 0 ? (
                                    <div className="flex-1 flex flex-col items-center justify-center text-neutral-500 opacity-50">
                                        <Folder className="w-16 h-16 mb-4 stroke-1" />
                                        <p>No prompts in this category</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {selectedCategory.prompts.map(prompt => (
                                            <div key={prompt.id} className="group bg-white/5 border border-white/5 rounded-xl p-4 hover:border-purple-500/30 transition-all hover:bg-white-[0.07] hover:-translate-y-1">
                                                <div className="flex items-start justify-between mb-2">
                                                    <h3 className="font-semibold text-white">{prompt.title}</h3>
                                                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                        <button
                                                            onClick={() => setPromptModal({ isOpen: true, mode: 'edit', data: prompt })}
                                                            className="p-1.5 hover:bg-white/10 rounded-lg text-neutral-400 hover:text-white"
                                                        >
                                                            <Edit2 className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeletePrompt(prompt.id)}
                                                            className="p-1.5 hover:bg-red-500/20 rounded-lg text-neutral-400 hover:text-red-400"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                                <p className="text-sm text-neutral-400 line-clamp-3 mb-2 font-light">{prompt.content}</p>
                                                {prompt.description && <p className="text-xs text-neutral-600 border-t border-white/5 pt-2 mt-2">{prompt.description}</p>}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center text-neutral-500">
                                <p>Select a category to manage prompts</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* --- MODALS --- */}

                {/* Category Modal */}
                {categoryModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-[#111] border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl">
                            <h3 className="text-xl font-bold text-white mb-4">{categoryModal.mode === 'create' ? 'New Category' : 'Edit Category'}</h3>
                            <form onSubmit={handleSaveCategory} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Name</label>
                                    <input name="name" defaultValue={categoryModal.data?.name} required className="w-full bg-black border border-white/10 rounded-lg p-3 text-white focus:border-purple-500/50 outline-none" />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Description</label>
                                    <input name="description" defaultValue={categoryModal.data?.description} className="w-full bg-black border border-white/10 rounded-lg p-3 text-white focus:border-purple-500/50 outline-none" />
                                </div>
                                <div className="flex justify-end gap-3 mt-6">
                                    <button type="button" onClick={() => setCategoryModal({ ...categoryModal, isOpen: false })} className="px-4 py-2 rounded-lg hover:bg-white/5 text-neutral-400 hover:text-white">Cancel</button>
                                    <button type="submit" className="px-4 py-2 bg-purple-600 rounded-lg text-white font-medium hover:bg-purple-700">Save</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Prompt Modal */}
                {promptModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-[#111] border border-white/10 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
                            <h3 className="text-xl font-bold text-white mb-4">{promptModal.mode === 'create' ? 'New Prompt' : 'Edit Prompt'}</h3>
                            <form onSubmit={handleSavePrompt} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Title</label>
                                    <input name="title" defaultValue={promptModal.data?.title} required className="w-full bg-black border border-white/10 rounded-lg p-3 text-white focus:border-purple-500/50 outline-none" placeholder="e.g. Cyberpunk City" />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Prompt Content</label>
                                    <textarea name="content" defaultValue={promptModal.data?.content} required className="w-full bg-black border border-white/10 rounded-lg p-3 text-white focus:border-purple-500/50 outline-none h-32 scrollbar-thin resize-none" placeholder="Enter the full image prompt here..." />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Description (Optional)</label>
                                    <input name="description" defaultValue={promptModal.data?.description} className="w-full bg-black border border-white/10 rounded-lg p-3 text-white focus:border-purple-500/50 outline-none" placeholder="Short description or tags" />
                                </div>
                                <div className="flex justify-end gap-3 mt-6">
                                    <button type="button" onClick={() => setPromptModal({ ...promptModal, isOpen: false })} className="px-4 py-2 rounded-lg hover:bg-white/5 text-neutral-400 hover:text-white">Cancel</button>
                                    <button type="submit" className="px-4 py-2 bg-purple-600 rounded-lg text-white font-medium hover:bg-purple-700">Save</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* AI Generator Modal */}
                {generatorModal && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-[#111] border border-white/10 rounded-2xl w-full max-w-2xl p-6 shadow-2xl max-h-[80vh] flex flex-col">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                    <Sparkles className="w-5 h-5 text-purple-400" />
                                    AI Prompt Generator
                                </h3>
                                <button onClick={() => setGeneratorModal(false)} className="text-neutral-500 hover:text-white"><X className="w-5 h-5" /></button>
                            </div>

                            <div className="flex gap-4 mb-6">
                                <input
                                    value={genTopic}
                                    onChange={(e) => setGenTopic(e.target.value)}
                                    placeholder="Enter a topic (e.g., 'Retro Sci-Fi Vehicles')"
                                    className="flex-1 bg-black border border-white/10 rounded-lg p-3 text-white focus:border-purple-500/50 outline-none"
                                />
                                <button
                                    onClick={handleGenerate}
                                    disabled={isGenerating || !genTopic}
                                    className="px-6 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                                    Generate
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto scrollbar-thin border-t border-white/5 pt-4 space-y-3">
                                {generatedPrompts.map((p, idx) => (
                                    <div key={idx} className="bg-white/5 p-4 rounded-xl border border-white/5 group hover:border-purple-500/30 transition-colors">
                                        <p className="text-sm text-neutral-300 font-light mb-3">{p}</p>
                                        <button
                                            onClick={() => saveGeneratedPrompt(p)}
                                            className="text-xs bg-purple-500/20 hover:bg-purple-500/40 text-purple-300 px-3 py-1.5 rounded-md transition-colors flex items-center gap-1 w-fit"
                                        >
                                            <Plus className="w-3 h-3" />
                                            Save to current category
                                        </button>
                                    </div>
                                ))}
                                {generatedPrompts.length === 0 && !isGenerating && (
                                    <div className="text-center text-neutral-500 text-sm py-10">
                                        Enter a topic and generate creative prompts instantly.
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Settings Modal (System Prompt) */}
                {settingsModal && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-[#111] border border-white/10 rounded-2xl w-full max-w-2xl p-6 shadow-2xl">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                    <Settings className="w-5 h-5 text-neutral-400" />
                                    Generator Settings
                                </h3>
                                <button onClick={() => setSettingsModal(false)} className="text-neutral-500 hover:text-white"><X className="w-5 h-5" /></button>
                            </div>

                            {loadingSys ? (
                                <div className="flex justify-center py-10"><Loader2 className="animate-spin text-purple-500" /></div>
                            ) : (
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-bold text-neutral-500 uppercase mb-2">System Prompt for AI Generator</label>
                                        <textarea
                                            value={systemPrompt}
                                            onChange={(e) => setSystemPrompt(e.target.value)}
                                            className="w-full h-48 bg-black border border-white/10 rounded-xl p-4 text-sm text-white font-mono leading-relaxed focus:border-purple-500/50 outline-none resize-none scrollbar-thin"
                                            placeholder="You are an expert prompt engineer..."
                                        />
                                        <p className="text-xs text-neutral-600 mt-2">This prompt instructs the AI on how to generate new prompts based on topics.</p>
                                    </div>
                                    <div className="flex justify-end gap-3 mt-4">
                                        <button onClick={() => setSettingsModal(false)} className="px-4 py-2 rounded-lg hover:bg-white/5 text-neutral-400 hover:text-white">Cancel</button>
                                        <button onClick={saveSystemPrompt} className="px-4 py-2 bg-purple-600 rounded-lg text-white font-medium hover:bg-purple-700">Save Configuration</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
}
