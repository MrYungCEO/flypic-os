'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
    Bot, Save, Plus, Trash2, Loader2, X, ChevronLeft, Eye, EyeOff,
    Copy, Check, Sparkles, Settings, MessageCircle, Wand2, Zap, BookOpen,
    RefreshCw, Search, AlertTriangle,
} from 'lucide-react';

interface SystemPrompt {
    id: string;
    name: string;
    content: string;
    description: string | null;
    isPublic: boolean;
    createdBy: string | null;
    updatedAt: string;
}

// Pre-defined system prompt slots
const PROMPT_SLOTS = [
    { name: 'design-agent-chat', label: 'Design Agent — Chat Mode', icon: Bot, description: 'Main system prompt for the Design Agent conversation', color: 'violet' },
    { name: 'design-agent-onboarding', label: 'Design Agent — Onboarding', icon: MessageCircle, description: 'Onboarding conversation prompt for new users', color: 'cyan' },
    { name: 'sticky-agent', label: 'Sticky Agent', icon: Zap, description: 'System prompt for the sidebar Sticky Agent chat', color: 'pink' },
    { name: 'prompt-enhancer', label: 'Prompt Enhancer', icon: Sparkles, description: 'System prompt for the enhance_prompt tool', color: 'amber' },
    { name: 'image-analyzer', label: 'Image Analyzer', icon: Eye, description: 'System prompt for the analyze_image tool', color: 'emerald' },
    { name: 'reverse-engineer-full', label: 'Reverse Engineer — Full', icon: Wand2, description: 'Full breakdown prompt for reverse_engineer_image', color: 'orange' },
    { name: 'reverse-engineer-prompt', label: 'Reverse Engineer — Prompt', icon: BookOpen, description: 'Prompt-only mode for reverse_engineer_image', color: 'blue' },
    { name: 'reverse-engineer-characters', label: 'Reverse Engineer — Characters', icon: Search, description: 'Character identification prompt', color: 'rose' },
    { name: 'reverse-engineer-style', label: 'Reverse Engineer — Style', icon: Settings, description: 'Style extraction prompt', color: 'purple' },
    { name: 'skin-enhancement', label: 'Skin Enhancement', icon: Sparkles, description: 'Hidden prompt for skin refinement mode — no user input required', color: 'rose' },
];

const COLOR_MAP: Record<string, { border: string; bg: string; text: string; icon: string }> = {
    violet: { border: 'border-violet-500/20', bg: 'from-violet-500/10', text: 'text-violet-400', icon: 'from-violet-400 to-purple-500' },
    cyan: { border: 'border-cyan-500/20', bg: 'from-cyan-500/10', text: 'text-cyan-400', icon: 'from-cyan-400 to-blue-500' },
    pink: { border: 'border-pink-500/20', bg: 'from-pink-500/10', text: 'text-pink-400', icon: 'from-pink-400 to-rose-500' },
    amber: { border: 'border-amber-500/20', bg: 'from-amber-500/10', text: 'text-amber-400', icon: 'from-amber-400 to-orange-500' },
    emerald: { border: 'border-emerald-500/20', bg: 'from-emerald-500/10', text: 'text-emerald-400', icon: 'from-emerald-400 to-green-500' },
    orange: { border: 'border-orange-500/20', bg: 'from-orange-500/10', text: 'text-orange-400', icon: 'from-orange-400 to-red-500' },
    blue: { border: 'border-blue-500/20', bg: 'from-blue-500/10', text: 'text-blue-400', icon: 'from-blue-400 to-cyan-500' },
    rose: { border: 'border-rose-500/20', bg: 'from-rose-500/10', text: 'text-rose-400', icon: 'from-rose-400 to-pink-500' },
    purple: { border: 'border-purple-500/20', bg: 'from-purple-500/10', text: 'text-purple-400', icon: 'from-purple-400 to-violet-500' },
};

export default function SystemPromptsAdmin() {
    const router = useRouter();
    const [prompts, setPrompts] = useState<SystemPrompt[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editContent, setEditContent] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState<string | null>(null);
    const [creating, setCreating] = useState<string | null>(null);
    const [customName, setCustomName] = useState('');
    const [customContent, setCustomContent] = useState('');
    const [customDescription, setCustomDescription] = useState('');
    const [showCustom, setShowCustom] = useState(false);

    useEffect(() => { loadPrompts(); }, []);

    const loadPrompts = async () => {
        try {
            const res = await fetch('/api/admin/system-prompts');
            if (res.ok) {
                const data = await res.json();
                setPrompts(data.prompts || []);
            }
        } catch (e) {
            console.error('Failed to load system prompts:', e);
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (prompt: SystemPrompt) => {
        setEditingId(prompt.id);
        setEditContent(prompt.content);
        setEditDescription(prompt.description || '');
    };

    const handleSave = async (id: string, name: string) => {
        setSaving(true);
        try {
            const res = await fetch('/api/admin/system-prompts', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, content: editContent, description: editDescription }),
            });
            if (res.ok) {
                setSaved(id);
                setTimeout(() => setSaved(null), 2000);
                setEditingId(null);
                loadPrompts();
            }
        } catch (e) {
            console.error('Save failed:', e);
        } finally {
            setSaving(false);
        }
    };

    const handleCreate = async (name: string, content: string, description: string) => {
        setCreating(name);
        try {
            const res = await fetch('/api/admin/system-prompts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, content, description }),
            });
            if (res.ok) {
                loadPrompts();
            }
        } catch (e) {
            console.error('Create failed:', e);
        } finally {
            setCreating(null);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Delete this system prompt?')) return;
        try {
            await fetch(`/api/admin/system-prompts?id=${id}`, { method: 'DELETE' });
            loadPrompts();
        } catch (e) {
            console.error('Delete failed:', e);
        }
    };

    const getPromptByName = (name: string) => prompts.find(p => p.name === name);
    const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
    const tokenEstimate = (text: string) => Math.round(text.length / 4);

    return (
        <div className="min-h-screen bg-black text-white">
            {/* Ambient */}
            <div className="fixed inset-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[10%] left-[15%] w-[500px] h-[500px] bg-violet-600/[0.03] rounded-full blur-[180px]" />
                <div className="absolute bottom-[20%] right-[10%] w-[400px] h-[400px] bg-cyan-500/[0.025] rounded-full blur-[150px]" />
            </div>

            <div className="relative max-w-6xl mx-auto px-6 py-8 space-y-8">
                {/* Header */}
                <div className="flex items-center gap-4">
                    <button onClick={() => router.push('/admin')} className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-all">
                        <ChevronLeft className="w-5 h-5 text-neutral-400" />
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold text-white tracking-tight">System Prompts</h1>
                        <p className="text-neutral-500 text-sm mt-0.5">Manage AI system prompts across all agents and tools</p>
                    </div>
                </div>

                {/* Warning */}
                <div className="relative rounded-xl overflow-hidden border border-amber-500/20 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent p-4">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/20 to-transparent" />
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                        <div>
                            <p className="text-sm text-amber-300 font-medium">Changes take effect immediately</p>
                            <p className="text-xs text-amber-400/60 mt-0.5">Editing system prompts will affect all users. Changes are applied on the next request — no restart needed. Prompts stored in the database override hardcoded defaults.</p>
                        </div>
                    </div>
                </div>

                {/* Prompt Slots */}
                <div className="space-y-4">
                    <div className="flex items-center gap-3">
                        <h2 className="text-lg font-semibold text-white">Agent & Tool Prompts</h2>
                        <div className="flex-1 h-px bg-gradient-to-r from-white/[0.06] to-transparent" />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {PROMPT_SLOTS.map(slot => {
                            const existing = getPromptByName(slot.name);
                            const Icon = slot.icon;
                            const c = COLOR_MAP[slot.color] || COLOR_MAP.violet;
                            const isEditing = editingId === existing?.id;

                            return (
                                <div key={slot.name} className={`relative rounded-2xl overflow-hidden border ${existing ? c.border : 'border-white/[0.06] border-dashed'} transition-all duration-300`} style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03), rgba(255,255,255,0.008))' }}>
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

                                    <div className="p-5">
                                        {/* Header */}
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className={`relative p-2 rounded-xl bg-gradient-to-br ${c.icon} shadow-[0_0_12px_-3px_rgba(139,92,246,0.3)]`}>
                                                <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                                <Icon className="w-4 h-4 text-white relative z-10" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <h3 className="text-sm font-semibold text-white truncate">{slot.label}</h3>
                                                <p className="text-[10px] text-neutral-500">{slot.description}</p>
                                            </div>
                                            {existing ? (
                                                <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-widest bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Active</span>
                                            ) : (
                                                <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-widest bg-white/[0.04] text-neutral-600 border border-white/[0.06]">Default</span>
                                            )}
                                        </div>

                                        {existing && !isEditing && (
                                            <>
                                                {/* Preview */}
                                                <div className="relative rounded-lg bg-black/30 border border-white/[0.04] p-3 text-[11px] text-neutral-500 leading-relaxed font-mono max-h-24 overflow-hidden mb-3">
                                                    {existing.content.slice(0, 300)}{existing.content.length > 300 ? '...' : ''}
                                                    <div className="absolute bottom-0 inset-x-0 h-6 bg-gradient-to-t from-[rgba(10,10,14,0.95)] to-transparent" />
                                                </div>
                                                {/* Meta */}
                                                <div className="flex items-center gap-3 text-[10px] text-neutral-600 mb-3">
                                                    <span>{wordCount(existing.content)} words</span>
                                                    <span>~{tokenEstimate(existing.content)} tokens</span>
                                                    <span>Updated {new Date(existing.updatedAt).toLocaleDateString()}</span>
                                                </div>
                                                {/* Actions */}
                                                <div className="flex gap-2">
                                                    <button onClick={() => handleEdit(existing)} className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-white transition-all bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.08] hover:border-white/[0.15]">
                                                        <Settings className="w-3 h-3" /> Edit
                                                    </button>
                                                    <button onClick={() => handleDelete(existing.id)} className="flex items-center justify-center px-3 py-2 rounded-xl text-xs text-red-400/60 hover:text-red-400 transition-all bg-gradient-to-b from-red-500/5 to-transparent border border-red-500/10 hover:border-red-500/20">
                                                        <Trash2 className="w-3 h-3" />
                                                    </button>
                                                </div>
                                            </>
                                        )}

                                        {existing && isEditing && (
                                            <div className="space-y-3">
                                                <div>
                                                    <label className="text-[9px] text-neutral-600 uppercase tracking-widest font-semibold mb-1 block">Description</label>
                                                    <input value={editDescription} onChange={e => setEditDescription(e.target.value)} className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500/30 transition-all" />
                                                </div>
                                                <div>
                                                    <div className="flex items-center justify-between mb-1">
                                                        <label className="text-[9px] text-neutral-600 uppercase tracking-widest font-semibold">System Prompt</label>
                                                        <span className="text-[9px] text-neutral-700">{wordCount(editContent)} words · ~{tokenEstimate(editContent)} tokens</span>
                                                    </div>
                                                    <textarea value={editContent} onChange={e => setEditContent(e.target.value)} rows={12} className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-3 text-xs text-white font-mono leading-relaxed focus:outline-none focus:border-violet-500/30 transition-all resize-y" />
                                                </div>
                                                <div className="flex gap-2">
                                                    <button onClick={() => handleSave(existing.id, existing.name)} disabled={saving} className="group/btn relative flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl overflow-hidden text-white text-xs font-bold transition-all hover:scale-[1.01] disabled:opacity-50">
                                                        <div className="absolute inset-0 bg-gradient-to-r from-emerald-500 to-green-600 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                                        {saving ? <Loader2 className="w-3 h-3 animate-spin relative z-10" /> : <Save className="w-3 h-3 relative z-10" />}
                                                        <span className="relative z-10">{saving ? 'Saving...' : 'Save Changes'}</span>
                                                    </button>
                                                    <button onClick={() => setEditingId(null)} className="px-4 py-2.5 rounded-xl text-xs text-neutral-400 bg-white/[0.04] border border-white/[0.06] hover:border-white/[0.12] transition-all">Cancel</button>
                                                </div>
                                            </div>
                                        )}

                                        {!existing && (
                                            <div className="text-center py-4">
                                                <p className="text-xs text-neutral-600 mb-3">Using hardcoded default. Create a DB override to customize.</p>
                                                <button
                                                    onClick={() => handleCreate(slot.name, `System prompt for ${slot.label}. Edit this to customize behavior.`, slot.description)}
                                                    disabled={creating === slot.name}
                                                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all ${c.text} bg-gradient-to-b ${c.bg} to-transparent border ${c.border} hover:scale-[1.02]`}
                                                >
                                                    {creating === slot.name ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                                                    Create Override
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Custom Prompts */}
                <div className="space-y-4">
                    <div className="flex items-center gap-3">
                        <h2 className="text-lg font-semibold text-white">Custom Prompts</h2>
                        <div className="flex-1 h-px bg-gradient-to-r from-white/[0.06] to-transparent" />
                        <button onClick={() => setShowCustom(!showCustom)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white bg-white/[0.04] border border-white/[0.06] hover:border-white/[0.12] transition-all">
                            <Plus className="w-3 h-3" /> Add Custom
                        </button>
                    </div>

                    {showCustom && (
                        <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] p-5 space-y-3" style={{ background: 'linear-gradient(to bottom, rgba(14,14,20,0.97), rgba(8,8,12,0.97))' }}>
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                            <input value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Unique name (e.g., my-custom-agent)" className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-violet-500/30 transition-all" />
                            <input value={customDescription} onChange={e => setCustomDescription(e.target.value)} placeholder="Description" className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-violet-500/30 transition-all" />
                            <textarea value={customContent} onChange={e => setCustomContent(e.target.value)} placeholder="System prompt content..." rows={6} className="w-full bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-4 py-2.5 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-violet-500/30 transition-all resize-none font-mono" />
                            <div className="flex gap-2">
                                <button onClick={() => { handleCreate(customName, customContent, customDescription); setCustomName(''); setCustomContent(''); setCustomDescription(''); setShowCustom(false); }} disabled={!customName.trim() || !customContent.trim()} className="group/btn relative flex-1 py-2.5 rounded-xl overflow-hidden text-white text-xs font-bold transition-all hover:scale-[1.01] disabled:opacity-50">
                                    <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                    <span className="relative z-10 flex items-center justify-center gap-2"><Plus className="w-3 h-3" /> Create</span>
                                </button>
                                <button onClick={() => setShowCustom(false)} className="px-4 py-2.5 rounded-xl text-xs text-neutral-400 bg-white/[0.04] border border-white/[0.06] transition-all">Cancel</button>
                            </div>
                        </div>
                    )}

                    {/* List custom (non-slot) prompts */}
                    {prompts.filter(p => !PROMPT_SLOTS.find(s => s.name === p.name)).map(p => (
                        <div key={p.id} className="relative rounded-xl overflow-hidden border border-white/[0.06] p-4" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.025), rgba(255,255,255,0.005))' }}>
                            <div className="flex items-center justify-between mb-2">
                                <div>
                                    <h3 className="text-sm font-semibold text-white">{p.name}</h3>
                                    {p.description && <p className="text-[10px] text-neutral-500">{p.description}</p>}
                                </div>
                                <button onClick={() => handleDelete(p.id)} className="p-1.5 rounded-lg text-red-400/60 hover:text-red-400 bg-red-500/5 hover:bg-red-500/10 border border-red-500/10 transition-all">
                                    <Trash2 className="w-3 h-3" />
                                </button>
                            </div>
                            <div className="rounded-lg bg-black/30 border border-white/[0.04] p-2 text-[10px] text-neutral-600 font-mono max-h-16 overflow-hidden">
                                {p.content.slice(0, 200)}...
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
