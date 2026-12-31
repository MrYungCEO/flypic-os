'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Plus, Pencil, Trash2, Save, X, Eye, EyeOff, Loader2, Sparkles,
    GripVertical, ChevronDown, ChevronRight, Play, Copy, Wand2,
    MapPin, MousePointer2, ArrowUp, ArrowDown, LayoutDashboard,
} from 'lucide-react';

// ── Types ────────────────────────────────────────────────

interface TourStep {
    id?: string;
    target: string;
    title: string;
    content: string;
    placement: string;
    action: string | null;
    spotlightPadding: number | null;
    sortOrder: number;
}

interface Tour {
    id: string;
    name: string;
    description: string | null;
    courseId: string;
    stepId: string;
    targetPage: string;
    isActive: boolean;
    sortOrder: number;
    createdBy: string | null;
    createdAt: string;
    updatedAt: string;
    steps: TourStep[];
}

const PAGES = [
    { value: 'dashboard', label: 'Dashboard' },
    { value: 'generate', label: 'Image Studio' },
    { value: 'video', label: 'Video Studio' },
    { value: 'history', label: 'History' },
    { value: 'settings', label: 'Settings' },
    { value: 'canvas', label: 'Canvas' },
    { value: 'design-agent', label: 'Design Agent' },
    { value: 'workflows', label: 'Workflows' },
    { value: 'builder', label: 'Builder' },
    { value: 'community', label: 'Community' },
    { value: 'courses', label: 'Courses' },
];

const COURSES = [
    { value: 'getting-started', label: 'Getting Started' },
    { value: 'image-generation', label: 'Image Generation Mastery' },
    { value: 'canvas-studio', label: 'Canvas Studio' },
    { value: 'design-agent', label: 'Design Agent' },
    { value: 'workflows-builder', label: 'Workflows & Builder' },
    { value: 'video-creation', label: 'Video Creation' },
    { value: 'custom', label: 'Custom Course' },
];

const PLACEMENTS = ['top', 'bottom', 'left', 'right', 'auto'];

// ── Component ────────────────────────────────────────────

export default function GuidedTourManager() {
    const [tours, setTours] = useState<Tour[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingTour, setEditingTour] = useState<Partial<Tour> | null>(null);
    const [editSteps, setEditSteps] = useState<TourStep[]>([]);
    const [expandedTour, setExpandedTour] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [generating, setGenerating] = useState(false);
    const [aiPrompt, setAiPrompt] = useState({ featureName: '', featureDescription: '', targetPage: 'dashboard', stepCount: '' });
    const [showAiPanel, setShowAiPanel] = useState(false);
    const [filter, setFilter] = useState<string>('all');

    const loadTours = useCallback(async () => {
        try {
            const res = await fetch('/api/admin/guided-tours');
            const data = await res.json();
            setTours(data.tours || []);
        } catch (e) {
            console.error('Failed to load tours:', e);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { loadTours(); }, [loadTours]);

    // ── CRUD ─────────────────────────────────────────────

    const saveTour = async () => {
        if (!editingTour?.name || !editingTour.courseId || !editingTour.stepId || !editingTour.targetPage) return;
        setSaving(true);
        try {
            const method = editingTour.id ? 'PUT' : 'POST';
            const res = await fetch('/api/admin/guided-tours', {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...editingTour, steps: editSteps }),
            });
            if (res.ok) {
                await loadTours();
                setEditingTour(null);
                setEditSteps([]);
            }
        } catch (e) {
            console.error('Save error:', e);
        } finally {
            setSaving(false);
        }
    };

    const deleteTour = async (id: string) => {
        if (!confirm('Delete this tour? This cannot be undone.')) return;
        await fetch(`/api/admin/guided-tours?id=${id}`, { method: 'DELETE' });
        await loadTours();
    };

    const toggleActive = async (tour: Tour) => {
        await fetch('/api/admin/guided-tours', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: tour.id, isActive: !tour.isActive }),
        });
        await loadTours();
    };

    const duplicateTour = (tour: Tour) => {
        setEditingTour({
            name: `${tour.name} (Copy)`,
            description: tour.description,
            courseId: tour.courseId,
            stepId: `${tour.stepId}-copy`,
            targetPage: tour.targetPage,
            isActive: false,
        });
        setEditSteps(tour.steps.map((s, i) => ({ ...s, id: undefined, sortOrder: i })));
    };

    // ── Step management ──────────────────────────────────

    const addStep = () => {
        setEditSteps(prev => [...prev, {
            target: '',
            title: '',
            content: '',
            placement: 'bottom',
            action: null,
            spotlightPadding: 8,
            sortOrder: prev.length,
        }]);
    };

    const updateStep = (index: number, field: string, value: any) => {
        setEditSteps(prev => prev.map((s, i) => i === index ? { ...s, [field]: value } : s));
    };

    const removeStep = (index: number) => {
        setEditSteps(prev => prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, sortOrder: i })));
    };

    const moveStep = (index: number, dir: -1 | 1) => {
        const newIdx = index + dir;
        if (newIdx < 0 || newIdx >= editSteps.length) return;
        setEditSteps(prev => {
            const arr = [...prev];
            [arr[index], arr[newIdx]] = [arr[newIdx], arr[index]];
            return arr.map((s, i) => ({ ...s, sortOrder: i }));
        });
    };

    // ── AI Generation ────────────────────────────────────

    const generateWithAI = async () => {
        if (!aiPrompt.featureName || !aiPrompt.targetPage) return;
        setGenerating(true);
        try {
            const res = await fetch('/api/admin/guided-tours/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(aiPrompt),
            });
            const data = await res.json();
            if (data.steps) {
                setEditSteps(data.steps.map((s: any, i: number) => ({ ...s, sortOrder: i })));
                setEditingTour(prev => ({
                    ...prev,
                    name: prev?.name || data.name,
                    targetPage: prev?.targetPage || aiPrompt.targetPage,
                }));
                setShowAiPanel(false);
            }
        } catch (e) {
            console.error('AI generation failed:', e);
        } finally {
            setGenerating(false);
        }
    };

    // ── Render helpers ───────────────────────────────────

    const filteredTours = filter === 'all' ? tours : tours.filter(t => t.courseId === filter);
    const groupedTours: Record<string, Tour[]> = {};
    for (const t of filteredTours) {
        (groupedTours[t.courseId] ||= []).push(t);
    }

    const courseLabel = (id: string) => COURSES.find(c => c.value === id)?.label || id;
    const pageLabel = (id: string) => PAGES.find(p => p.value === id)?.label || id;

    const inputCls = 'w-full px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-white text-sm placeholder-neutral-500 focus:border-violet-500/40 focus:outline-none transition-colors';
    const selectCls = 'px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-white text-sm focus:border-violet-500/40 focus:outline-none transition-colors';
    const btnPrimary = 'flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-semibold hover:from-violet-500 hover:to-purple-500 transition-all active:scale-95 disabled:opacity-50';
    const btnGhost = 'flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-all';

    // ══════════════════════════════════════════════════════
    // RENDER
    // ══════════════════════════════════════════════════════

    if (loading) {
        return (
            <div className="flex items-center justify-center py-20">
                <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* ─── Header ─── */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                        <LayoutDashboard className="w-5 h-5 text-violet-400" />
                        Guided Tour Manager
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">{tours.length} tours configured</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={() => setShowAiPanel(!showAiPanel)} className={`${btnGhost} border border-violet-500/20 bg-violet-500/5`}>
                        <Wand2 className="w-3.5 h-3.5 text-violet-400" /> AI Create
                    </button>
                    <button onClick={() => {
                        setEditingTour({ name: '', courseId: '', stepId: '', targetPage: 'dashboard', isActive: true });
                        setEditSteps([]);
                    }} className={btnPrimary}>
                        <Plus className="w-3.5 h-3.5" /> New Tour
                    </button>
                </div>
            </div>

            {/* ─── AI Generation Panel ─── */}
            {showAiPanel && (
                <div className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.03] p-5 space-y-4">
                    <div className="flex items-center gap-2 mb-1">
                        <Sparkles className="w-4 h-4 text-violet-400" />
                        <h3 className="text-sm font-semibold text-white">AI Tour Generator</h3>
                        <button onClick={() => setShowAiPanel(false)} className="ml-auto p-1 rounded hover:bg-white/[0.06]">
                            <X className="w-3.5 h-3.5 text-neutral-500" />
                        </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Feature Name *</label>
                            <input className={inputCls} placeholder="e.g. Prompt Library" value={aiPrompt.featureName}
                                onChange={e => setAiPrompt(p => ({ ...p, featureName: e.target.value }))} />
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Target Page *</label>
                            <select className={selectCls} value={aiPrompt.targetPage}
                                onChange={e => setAiPrompt(p => ({ ...p, targetPage: e.target.value }))}>
                                {PAGES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                            </select>
                        </div>
                    </div>
                    <div>
                        <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Description (optional)</label>
                        <input className={inputCls} placeholder="What does this feature do? What should users learn?"
                            value={aiPrompt.featureDescription}
                            onChange={e => setAiPrompt(p => ({ ...p, featureDescription: e.target.value }))} />
                    </div>
                    <div className="flex items-center gap-3">
                        <div>
                            <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Steps</label>
                            <input className={`${inputCls} w-20`} placeholder="Auto" type="number" min="1" max="8"
                                value={aiPrompt.stepCount}
                                onChange={e => setAiPrompt(p => ({ ...p, stepCount: e.target.value }))} />
                        </div>
                        <button onClick={generateWithAI} disabled={generating || !aiPrompt.featureName} className={`${btnPrimary} mt-4`}>
                            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                            {generating ? 'Generating...' : 'Generate Tour Steps'}
                        </button>
                    </div>
                </div>
            )}

            {/* ─── Filter ─── */}
            <div className="flex items-center gap-1.5 flex-wrap">
                <button onClick={() => setFilter('all')} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filter === 'all' ? 'bg-white/[0.08] text-white border border-white/[0.1]' : 'text-neutral-500 hover:text-neutral-300 border border-transparent'}`}>
                    All ({tours.length})
                </button>
                {COURSES.filter(c => c.value !== 'custom').map(c => {
                    const count = tours.filter(t => t.courseId === c.value).length;
                    return (
                        <button key={c.value} onClick={() => setFilter(c.value)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filter === c.value ? 'bg-white/[0.08] text-white border border-white/[0.1]' : 'text-neutral-500 hover:text-neutral-300 border border-transparent'}`}>
                            {c.label} ({count})
                        </button>
                    );
                })}
            </div>

            {/* ─── Edit / Create Form ─── */}
            {editingTour && (
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-4">
                    <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-semibold text-white">{editingTour.id ? 'Edit Tour' : 'Create New Tour'}</h3>
                        <button onClick={() => { setEditingTour(null); setEditSteps([]); }} className="p-1 rounded hover:bg-white/[0.06]">
                            <X className="w-4 h-4 text-neutral-500" />
                        </button>
                    </div>

                    {/* Tour metadata */}
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Tour Name *</label>
                            <input className={inputCls} placeholder="Explore Dashboard" value={editingTour.name || ''}
                                onChange={e => setEditingTour(p => ({ ...p, name: e.target.value }))} />
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Target Page *</label>
                            <select className={selectCls} value={editingTour.targetPage || ''} onChange={e => setEditingTour(p => ({ ...p, targetPage: e.target.value }))}>
                                <option value="">Select page...</option>
                                {PAGES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Course *</label>
                            <select className={selectCls} value={editingTour.courseId || ''} onChange={e => setEditingTour(p => ({ ...p, courseId: e.target.value }))}>
                                <option value="">Select course...</option>
                                {COURSES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Step ID *</label>
                            <input className={inputCls} placeholder="explore-dashboard" value={editingTour.stepId || ''}
                                onChange={e => setEditingTour(p => ({ ...p, stepId: e.target.value }))} />
                        </div>
                    </div>
                    <div>
                        <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1 block">Description</label>
                        <input className={inputCls} placeholder="Admin notes about this tour..." value={editingTour.description || ''}
                            onChange={e => setEditingTour(p => ({ ...p, description: e.target.value }))} />
                    </div>

                    {/* Steps builder */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <h4 className="text-xs font-semibold text-neutral-300">Tour Steps ({editSteps.length})</h4>
                            <div className="flex items-center gap-2">
                                <button onClick={() => { setAiPrompt(p => ({ ...p, featureName: editingTour.name || '', targetPage: editingTour.targetPage || 'dashboard' })); setShowAiPanel(true); }} className={btnGhost}>
                                    <Wand2 className="w-3 h-3 text-violet-400" /> AI Fill
                                </button>
                                <button onClick={addStep} className={btnGhost}>
                                    <Plus className="w-3 h-3" /> Add Step
                                </button>
                            </div>
                        </div>

                        {editSteps.length === 0 && (
                            <div className="text-center py-8 text-neutral-600 text-xs">
                                No steps yet. Add steps manually or use AI to generate them.
                            </div>
                        )}

                        {editSteps.map((step, idx) => (
                            <div key={idx} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <GripVertical className="w-3.5 h-3.5 text-neutral-600" />
                                        <span className="w-5 h-5 rounded-md bg-violet-500/15 border border-violet-500/20 flex items-center justify-center text-[9px] font-bold text-violet-400">{idx + 1}</span>
                                        <span className="text-xs font-medium text-neutral-300">{step.title || 'Untitled Step'}</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <button onClick={() => moveStep(idx, -1)} disabled={idx === 0} className="p-1 rounded hover:bg-white/[0.06] disabled:opacity-20">
                                            <ArrowUp className="w-3 h-3 text-neutral-500" />
                                        </button>
                                        <button onClick={() => moveStep(idx, 1)} disabled={idx === editSteps.length - 1} className="p-1 rounded hover:bg-white/[0.06] disabled:opacity-20">
                                            <ArrowDown className="w-3 h-3 text-neutral-500" />
                                        </button>
                                        <button onClick={() => removeStep(idx)} className="p-1 rounded hover:bg-red-500/10 text-neutral-500 hover:text-red-400">
                                            <Trash2 className="w-3 h-3" />
                                        </button>
                                    </div>
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                    <div>
                                        <label className="text-[9px] text-neutral-500 block mb-0.5">Target (data-tour)</label>
                                        <input className={`${inputCls} text-xs`} placeholder="prompt-input" value={step.target}
                                            onChange={e => updateStep(idx, 'target', e.target.value)} />
                                    </div>
                                    <div>
                                        <label className="text-[9px] text-neutral-500 block mb-0.5">Title</label>
                                        <input className={`${inputCls} text-xs`} placeholder="Step title" value={step.title}
                                            onChange={e => updateStep(idx, 'title', e.target.value)} />
                                    </div>
                                    <div className="flex gap-2">
                                        <div className="flex-1">
                                            <label className="text-[9px] text-neutral-500 block mb-0.5">Placement</label>
                                            <select className={`${selectCls} text-xs w-full`} value={step.placement}
                                                onChange={e => updateStep(idx, 'placement', e.target.value)}>
                                                {PLACEMENTS.map(p => <option key={p} value={p}>{p}</option>)}
                                            </select>
                                        </div>
                                        <div className="w-16">
                                            <label className="text-[9px] text-neutral-500 block mb-0.5">Padding</label>
                                            <input className={`${inputCls} text-xs`} type="number" min="0" max="32"
                                                value={step.spotlightPadding ?? ''} placeholder="8"
                                                onChange={e => updateStep(idx, 'spotlightPadding', e.target.value ? parseInt(e.target.value) : null)} />
                                        </div>
                                    </div>
                                </div>
                                <div>
                                    <label className="text-[9px] text-neutral-500 block mb-0.5">Content</label>
                                    <textarea className={`${inputCls} text-xs resize-none`} rows={2} placeholder="Explain what this element does..."
                                        value={step.content} onChange={e => updateStep(idx, 'content', e.target.value)} />
                                </div>
                                <div>
                                    <label className="text-[9px] text-neutral-500 block mb-0.5">Button Text (empty = &quot;Next&quot;)</label>
                                    <input className={`${inputCls} text-xs`} placeholder="Next" value={step.action || ''}
                                        onChange={e => updateStep(idx, 'action', e.target.value || null)} />
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Save/Cancel */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.04]">
                        <button onClick={() => { setEditingTour(null); setEditSteps([]); }} className={btnGhost}>Cancel</button>
                        <button onClick={saveTour} disabled={saving || !editingTour.name || !editingTour.courseId || !editingTour.stepId || !editingTour.targetPage} className={btnPrimary}>
                            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            {editingTour.id ? 'Update Tour' : 'Create Tour'}
                        </button>
                    </div>
                </div>
            )}

            {/* ─── Tour List ─── */}
            {Object.keys(groupedTours).length === 0 && !editingTour && (
                <div className="text-center py-16">
                    <MapPin className="w-8 h-8 text-neutral-700 mx-auto mb-3" />
                    <p className="text-sm text-neutral-500">No tours yet. Create one or use AI to generate.</p>
                </div>
            )}

            {Object.entries(groupedTours).map(([courseId, courseTours]) => (
                <div key={courseId} className="space-y-2">
                    <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider px-1">{courseLabel(courseId)}</h3>
                    {courseTours.map(tour => (
                        <div key={tour.id} className={`rounded-xl border transition-all ${tour.isActive ? 'border-white/[0.08] bg-white/[0.02]' : 'border-white/[0.04] bg-white/[0.01] opacity-60'}`}>
                            {/* Tour header */}
                            <div className="flex items-center gap-3 px-4 py-3 cursor-pointer" onClick={() => setExpandedTour(expandedTour === tour.id ? null : tour.id)}>
                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                    {expandedTour === tour.id ? <ChevronDown className="w-3.5 h-3.5 text-neutral-500 flex-shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-neutral-500 flex-shrink-0" />}
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-semibold text-white truncate">{tour.name}</span>
                                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-neutral-500">{tour.courseId}:{tour.stepId}</span>
                                        </div>
                                        <div className="flex items-center gap-2 mt-0.5">
                                            <span className="text-[10px] text-neutral-500">Page: {pageLabel(tour.targetPage)}</span>
                                            <span className="text-[10px] text-neutral-600">&middot;</span>
                                            <span className="text-[10px] text-neutral-500">{tour.steps.length} step{tour.steps.length !== 1 ? 's' : ''}</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                                    <button onClick={() => toggleActive(tour)} className={btnGhost} title={tour.isActive ? 'Deactivate' : 'Activate'}>
                                        {tour.isActive ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                                    </button>
                                    <button onClick={() => duplicateTour(tour)} className={btnGhost} title="Duplicate">
                                        <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => { setEditingTour(tour); setEditSteps(tour.steps); }} className={btnGhost} title="Edit">
                                        <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => deleteTour(tour.id)} className={`${btnGhost} hover:text-red-400`} title="Delete">
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>

                            {/* Expanded steps preview */}
                            {expandedTour === tour.id && tour.steps.length > 0 && (
                                <div className="px-4 pb-3 space-y-1.5 border-t border-white/[0.04] pt-3">
                                    {tour.steps.map((step, i) => (
                                        <div key={i} className="flex items-start gap-2 py-1.5 px-3 rounded-lg bg-white/[0.02]">
                                            <span className="w-4 h-4 rounded flex-shrink-0 bg-violet-500/15 flex items-center justify-center text-[8px] font-bold text-violet-400 mt-0.5">{i + 1}</span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-xs font-medium text-white">{step.title}</span>
                                                    <span className="text-[9px] font-mono text-neutral-600">@{step.target}</span>
                                                    <span className="text-[9px] text-neutral-600">{step.placement}</span>
                                                </div>
                                                <p className="text-[11px] text-neutral-500 mt-0.5 line-clamp-1">{step.content}</p>
                                            </div>
                                            {step.action && <span className="text-[9px] px-2 py-0.5 rounded bg-violet-500/10 text-violet-400 flex-shrink-0">{step.action}</span>}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
}
