'use client';

import { useFeature } from '@/hooks/useFeature';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
    Sparkles, Loader2, Search, Wand2, Maximize, Clock, Globe, ExternalLink,
    Play, X, Upload, Plus, Check, Eye, Download, Image as ImageIcon, Zap, Video, Film, Send, Settings2, Save, Trash2,
    Type, List, Heart, TrendingUp, SortAsc, Filter, Shuffle, ArrowUpDown, FormInput
} from 'lucide-react';
import {
    getUserVisualWorkflows,
    getPublicVisualWorkflows,
    getVisualWorkflowById,
    executeVisualWorkflowWithProgress,
    saveVisualWorkflow,
    deleteVisualWorkflow
} from '@/app/admin/visualWorkflowActions';
import { getScheduledWorkflowById } from '@/app/admin/scheduledWorkflowActions';
import { dispatchOnboardingComplete } from '@/lib/onboarding-events';

interface VisualWorkflow {
    id: string;
    name: string;
    description: string | null;
    thumbnail: string | null;
    thumbnailType: string | null;
    isPublic: boolean;
    nodes: any;
    updatedAt: Date | string;
}

interface ExecutionProgress {
    currentNode?: string | null;
    completedNodes: string[];
    nodeResults: Record<string, { type: string; label: string; success: boolean; outputPreview?: string; error?: string; output?: any }>;
    nodeErrors?: Record<string, string>;
}

interface ExecutionResult {
    id: string;
    status: 'running' | 'completed' | 'failed';
    executionProgress?: ExecutionProgress;
}

type TabType = 'templates' | 'personal';
type ModalMode = null | 'configure' | 'executing' | 'results' | 'edit';

const inferCategory = (nodes: any[]) => {
    if (!nodes || !Array.isArray(nodes)) return { category: 'Generation', Icon: Sparkles };
    const types = new Set(nodes.map(n => n?.type));
    if (types.has('ai-video')) return { category: 'Video', Icon: Video };
    if (types.has('ai-image')) return { category: 'Image', Icon: ImageIcon };
    if (nodes.some(n => n?.type === 'image-set' && n?.data?.imageCategory === 'model')) return { category: 'Editing', Icon: Wand2 };
    if (nodes.some(n => n?.data?.label?.toLowerCase().includes('upscale'))) return { category: 'Enhancement', Icon: Maximize };
    return { category: 'Generation', Icon: Sparkles };
};

const countInputs = (nodes: any[]) => {
    if (!nodes || !Array.isArray(nodes)) return 0;
    return nodes.filter(n => ['text-input', 'image-set', 'list-picker'].includes(n?.type)).length;
};

// Extract preview thumbnails from workflow nodes
const extractThumbnails = (nodes: any[]): { images: string[], videos: string[] } => {
    if (!nodes || !Array.isArray(nodes)) return { images: [], videos: [] };
    
    const images: string[] = [];
    const videos: string[] = [];
    
    for (const node of nodes) {
        // Check for image outputs
        if (node?.data?.nodeOutput?.image) {
            images.push(node.data.nodeOutput.image);
        }
        if (node?.data?.nodeOutput?.images) {
            images.push(...node.data.nodeOutput.images.slice(0, 3));
        }
        // Check for video outputs
        if (node?.data?.nodeOutput?.video) {
            videos.push(node.data.nodeOutput.video);
        }
        // Check for image sets with uploaded images
        if (node?.type === 'image-set' && node?.data?.images?.length > 0) {
            images.push(...node.data.images.slice(0, 2));
        }
    }
    
    return { images: images.slice(0, 4), videos: videos.slice(0, 2) };
};

// List Picker Editor Component
function ListPickerEditor({
    nodeId,
    label,
    items,
    pickCount,
    selectionMode,
    onChange,
    onSettingsChange,
}: {
    nodeId: string;
    label: string;
    items: string[];
    pickCount?: number;
    selectionMode?: 'random' | 'sequential';
    onChange: (nodeId: string, items: string[]) => void;
    onSettingsChange?: (nodeId: string, settings: { pickCount?: number; selectionMode?: 'random' | 'sequential' }) => void;
}) {
    const [newItem, setNewItem] = useState('');
    const [showCsvInput, setShowCsvInput] = useState(false);
    const [csvText, setCsvText] = useState('');

    const addItem = () => {
        if (newItem.trim()) {
            onChange(nodeId, [...items, newItem.trim()]);
            setNewItem('');
        }
    };

    const removeItem = (index: number) => {
        onChange(nodeId, items.filter((_, i) => i !== index));
    };

    const importCsv = () => {
        const newItems = csvText
            .split(/[,\n]/)
            .map(s => s.trim())
            .filter(s => s.length > 0);
        if (newItems.length > 0) {
            onChange(nodeId, [...items, ...newItems]);
            setCsvText('');
            setShowCsvInput(false);
        }
    };

    const clearAll = () => {
        if (confirm('Remove all items?')) {
            onChange(nodeId, []);
        }
    };

    return (
        <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
                <span className="text-lg">📋</span>
                <span className="text-sm font-medium text-white">{label || 'List Picker'}</span>
                <span className="text-xs text-neutral-500">({items.length} items)</span>
                <div className="flex-1" />
                <button
                    onClick={() => setShowCsvInput(!showCsvInput)}
                    className="text-[10px] px-2 py-1 bg-neutral-900 hover:bg-neutral-800 border border-white/10 rounded text-neutral-400 hover:text-white transition-colors"
                >
                    CSV
                </button>
                {items.length > 0 && (
                    <button
                        onClick={clearAll}
                        className="text-[10px] px-2 py-1 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded text-red-400 transition-colors"
                    >
                        Clear
                    </button>
                )}
            </div>

            {/* Settings Row */}
            <div className="flex items-center gap-4 mb-3 p-2 bg-neutral-900/50 rounded-lg">
                <div className="flex items-center gap-2">
                    <span className="text-[10px] text-neutral-500">Pick:</span>
                    <input
                        type="number"
                        min={1}
                        max={items.length || 10}
                        value={pickCount ?? 1}
                        onChange={(e) => onSettingsChange?.(nodeId, { pickCount: parseInt(e.target.value) || 1 })}
                        className="w-14 px-2 py-1 bg-neutral-800 border border-white/10 text-white rounded text-xs text-center"
                    />
                    <span className="text-[10px] text-neutral-500">item(s)</span>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-[10px] text-neutral-500">Mode:</span>
                    <select
                        value={selectionMode || 'random'}
                        onChange={(e) => onSettingsChange?.(nodeId, { selectionMode: e.target.value as 'random' | 'sequential' })}
                        className="px-2 py-1 bg-neutral-800 border border-white/10 text-white rounded text-xs"
                    >
                        <option value="random">Random</option>
                        <option value="sequential">Sequential</option>
                    </select>
                </div>
            </div>

            {showCsvInput && (
                <div className="mb-3 p-3 bg-neutral-900/70 rounded-lg border border-white/5">
                    <p className="text-[10px] text-neutral-500 mb-2">Paste comma or newline separated items:</p>
                    <textarea
                        value={csvText}
                        onChange={(e) => setCsvText(e.target.value)}
                        placeholder="item1, item2, item3..."
                        className="w-full px-3 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg text-xs resize-none h-20 focus:border-purple-400 outline-none"
                    />
                    <div className="flex gap-2 mt-2">
                        <button
                            onClick={importCsv}
                            className="flex-1 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 rounded-lg text-white text-xs font-medium"
                        >
                            Import
                        </button>
                        <button
                            onClick={() => { setShowCsvInput(false); setCsvText(''); }}
                            className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-neutral-300 text-xs"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            <div className="space-y-1.5 max-h-40 overflow-y-auto mb-3">
                {items.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2 bg-neutral-900/50 rounded-lg px-3 py-2">
                        <span className="text-[10px] text-neutral-600 w-5">{idx + 1}</span>
                        <span className="flex-1 text-sm text-neutral-300 truncate">{item}</span>
                        <button
                            onClick={() => removeItem(idx)}
                            className="p-1 hover:bg-red-500/20 rounded text-red-400 text-xs"
                        >
                            <X className="w-3 h-3" />
                        </button>
                    </div>
                ))}
            </div>

            <div className="flex gap-2">
                <input
                    type="text"
                    value={newItem}
                    onChange={(e) => setNewItem(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addItem()}
                    placeholder="Add new item..."
                    className="flex-1 px-3 py-1.5 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-purple-400 outline-none"
                />
                <button
                    onClick={addItem}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 rounded-lg text-white text-sm font-medium"
                >
                    <Plus className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}

// Image Set Editor Component
function ImageSetEditor({
    nodeId,
    label,
    images,
    pickCount,
    selectionMode,
    onChange,
    onSettingsChange,
}: {
    nodeId: string;
    label: string;
    images: string[];
    pickCount?: number;
    selectionMode?: 'random' | 'sequential' | 'all';
    onChange: (nodeId: string, images: string[]) => void;
    onSettingsChange?: (nodeId: string, settings: { pickCount?: number; selectionMode?: 'random' | 'sequential' | 'all' }) => void;
}) {
    const removeImage = (index: number) => {
        onChange(nodeId, images.filter((_, i) => i !== index));
    };

    const handleAddImage = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length > 0) {
            Promise.all(files.map(file => {
                return new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result as string);
                    reader.readAsDataURL(file);
                });
            })).then(newImages => {
                onChange(nodeId, [...images, ...newImages]);
            });
        }
    };

    const clearAll = () => {
        if (confirm('Remove all images?')) {
            onChange(nodeId, []);
        }
    };

    return (
        <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
                <span className="text-lg">🖼️</span>
                <span className="text-sm font-medium text-white">{label || 'Image Set'}</span>
                <span className="text-xs text-neutral-500">({images.length} images)</span>
                <div className="flex-1" />
                {images.length > 0 && (
                    <button
                        onClick={clearAll}
                        className="text-[10px] px-2 py-1 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded text-red-400 transition-colors"
                    >
                        Clear All
                    </button>
                )}
            </div>

            {/* Settings Row */}
            <div className="flex items-center gap-4 mb-3 p-2 bg-neutral-900/50 rounded-lg">
                <div className="flex items-center gap-2">
                    <span className="text-[10px] text-neutral-500">Pick:</span>
                    <input
                        type="number"
                        min={1}
                        max={images.length || 10}
                        value={pickCount ?? 1}
                        onChange={(e) => onSettingsChange?.(nodeId, { pickCount: parseInt(e.target.value) || 1 })}
                        className="w-14 px-2 py-1 bg-neutral-800 border border-white/10 text-white rounded text-xs text-center"
                    />
                    <span className="text-[10px] text-neutral-500">image(s)</span>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-[10px] text-neutral-500">Mode:</span>
                    <select
                        value={selectionMode || 'random'}
                        onChange={(e) => onSettingsChange?.(nodeId, { selectionMode: e.target.value as 'random' | 'sequential' | 'all' })}
                        className="px-2 py-1 bg-neutral-800 border border-white/10 text-white rounded text-xs"
                    >
                        <option value="random">Random</option>
                        <option value="sequential">Sequential</option>
                        <option value="all">All</option>
                    </select>
                </div>
            </div>

            <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto mb-3">
                {images.map((img, idx) => (
                    <div key={idx} className="relative group aspect-square rounded-lg overflow-hidden bg-neutral-900">
                        <img src={img} alt="" className="w-full h-full object-cover" />
                        <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-[10px] text-white text-center py-0.5">{idx + 1}</div>
                        <button
                            onClick={() => removeImage(idx)}
                            className="absolute top-1 right-1 p-1 bg-red-500/80 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                            <X className="w-3 h-3 text-white" />
                        </button>
                    </div>
                ))}

                {/* Add Image Button */}
                <label className="aspect-square rounded-lg border-2 border-dashed border-white/10 hover:border-purple-500/50 flex flex-col items-center justify-center cursor-pointer transition-colors">
                    <input type="file" accept="image/*" multiple onChange={handleAddImage} className="hidden" />
                    <Plus className="w-6 h-6 text-neutral-500" />
                    <span className="text-[10px] text-neutral-600 mt-1">Add</span>
                </label>
            </div>
        </div>
    );
}

// Telegram Config Editor Component
function TelegramConfigEditor({
    nodeId,
    label,
    chatId,
    message,
    onChange,
}: {
    nodeId: string;
    label: string;
    chatId: string;
    message: string;
    onChange: (nodeId: string, field: 'chatId' | 'message', value: string) => void;
}) {
    return (
        <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
                <span className="text-lg">📲</span>
                <span className="text-sm font-medium text-white">{label || 'Telegram Sender'}</span>
            </div>

            {/* Setup Instructions */}
            <div className="p-2.5 bg-sky-500/10 border border-sky-500/20 rounded-lg mb-3">
                <div className="flex items-start gap-2">
                    <Send className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
                    <div className="space-y-1.5 flex-1">
                        <p className="text-[10px] text-sky-200 font-medium">Send workflow outputs to Telegram!</p>
                        <ol className="text-[9px] text-sky-300/80 space-y-0.5 list-decimal list-inside">
                            <li>Message <a href="https://t.me/userinfobot" target="_blank" rel="noopener" className="underline hover:text-sky-200">@userinfobot</a> to get your Chat ID</li>
                            <li>Paste the ID below</li>
                            <li>Images & text from connected nodes will be sent automatically</li>
                        </ol>
                        <a
                            href="https://t.me/userinfobot"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 mt-1 px-2 py-1 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/30 rounded text-[10px] text-sky-200 font-medium transition-colors"
                        >
                            <Send className="w-3 h-3" />
                            Get Chat ID →
                        </a>
                    </div>
                </div>
            </div>

            {/* Chat ID Input */}
            <div className="space-y-2 mb-3">
                <label className="block text-xs text-neutral-400">Chat ID</label>
                <input
                    type="text"
                    value={chatId}
                    onChange={(e) => onChange(nodeId, 'chatId', e.target.value)}
                    placeholder="e.g. 123456789 or -100123456789 for groups"
                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-sky-400 outline-none"
                />
            </div>

            {/* Message Input */}
            <div className="space-y-2">
                <label className="block text-xs text-neutral-400">Message (optional)</label>
                <textarea
                    value={message}
                    onChange={(e) => onChange(nodeId, 'message', e.target.value)}
                    placeholder="Leave blank to send only connected outputs..."
                    rows={3}
                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-sky-400 outline-none resize-none"
                />
            </div>
        </div>
    );
}

export default function WorkflowsPage({ setActiveTab: setParentActiveTab }: { setActiveTab?: (tab: any) => void }) {
    const router = useRouter();
    const workflowsFeature = useFeature('workflows');
    const [personalWorkflows, setPersonalWorkflows] = useState<VisualWorkflow[]>([]);
    const [publicWorkflows, setPublicWorkflows] = useState<VisualWorkflow[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTabRaw] = useState<TabType>(() => {
        if (typeof window !== 'undefined') {
            const saved = sessionStorage.getItem('flypic_wf_tab');
            if (saved === 'templates' || saved === 'personal') return saved;
        }
        return 'templates';
    });
    const setActiveTab = (tab: TabType) => {
        setActiveTabRaw(tab);
        sessionStorage.setItem('flypic_wf_tab', tab);
    };
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState<'newest' | 'popular' | 'most-used'>('newest');
    const [filterCategories, setFilterCategories] = useState<Set<string>>(new Set());
    const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
    // Mobile-only: the sort/category bar is collapsed by default and toggled via a Filters button
    // so the card feed gets the viewport instead of sharing it with a second chrome row.
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

    const CATEGORIES = [
        { id: 'advertisement', label: 'Advertisement', emoji: '' },
        { id: 'clothing', label: 'Clothing', emoji: '' },
        { id: 'music', label: 'Music', emoji: '' },
        { id: 'social-media', label: 'Social Media', emoji: '' },
        { id: 'graphic-design', label: 'Graphic Design', emoji: '' },
        { id: 'photography', label: 'Photography', emoji: '' },
        { id: 'video', label: 'Video', emoji: '' },
        { id: 'branding', label: 'Branding', emoji: '' },
        { id: 'ecommerce', label: 'E-Commerce', emoji: '' },
        { id: 'automation', label: 'Automation', emoji: '' },
    ];

    const toggleCategory = (catId: string) => {
        setFilterCategories(prev => {
            const next = new Set(prev);
            if (next.has(catId)) next.delete(catId);
            else next.add(catId);
            return next;
        });
    };

    // Instant execution states
    const [modalMode, setModalMode] = useState<ModalMode>(null);
    const [selectedWorkflow, setSelectedWorkflow] = useState<VisualWorkflow | null>(null);
    const [fullWorkflowData, setFullWorkflowData] = useState<any>(null);
    const [formData, setFormData] = useState<Record<string, any>>({});
    const [executing, setExecuting] = useState(false);
    const [executionId, setExecutionId] = useState<string | null>(null);
    const [executionProgress, setExecutionProgress] = useState<ExecutionProgress | null>(null);
    const [finalImages, setFinalImages] = useState<string[]>([]);
    const [editName, setEditName] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [editThumbnail, setEditThumbnail] = useState<string | null>(null);
    const [editThumbnailType, setEditThumbnailType] = useState<string | null>(null);
    const [editCategory, setEditCategory] = useState('general');
    const [editTags, setEditTags] = useState<string[]>([]);
    const [tagInput, setTagInput] = useState('');

    const WF_CATEGORIES = ['general', 'advertisement', 'clothing', 'music', 'social-media', 'graphic-design', 'photography', 'video', 'branding', 'ecommerce', 'automation'];
    const [saving, setSaving] = useState(false);
    const [uploadingThumbnail, setUploadingThumbnail] = useState(false);

    // Delete workflow states
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleting, setDeleting] = useState(false);

    const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

    // browse-templates completes via guided tour, not page visit
    useEffect(() => {
        loadAllWorkflows();
    }, []);

    // Cleanup polling on unmount
    useEffect(() => {
        return () => {
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
            }
        };
    }, []);

    const fetchLikes = async () => {
        try {
            const res = await fetch('/api/workflows/like');
            if (res.ok) {
                const data = await res.json();
                setLikedIds(new Set(data.likedIds || []));
            }
        } catch {}
    };

    const toggleLike = async (workflowId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const wasLiked = likedIds.has(workflowId);
        // Optimistic update
        setLikedIds(prev => {
            const next = new Set(prev);
            if (wasLiked) next.delete(workflowId);
            else next.add(workflowId);
            return next;
        });
        // Update counts in local state
        const updateCount = (wfs: VisualWorkflow[]) => wfs.map(w =>
            w.id === workflowId ? { ...w, likeCount: (w as any).likeCount + (wasLiked ? -1 : 1) } : w
        );
        setPersonalWorkflows(prev => updateCount(prev));
        setPublicWorkflows(prev => updateCount(prev));

        try {
            await fetch('/api/workflows/like', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ workflowId }),
            });
        } catch {
            // Revert on error
            setLikedIds(prev => {
                const next = new Set(prev);
                if (wasLiked) next.add(workflowId);
                else next.delete(workflowId);
                return next;
            });
        }
    };

    const loadAllWorkflows = async () => {
        try {
            const [personal, publicWfs] = await Promise.all([
                getUserVisualWorkflows(),
                getPublicVisualWorkflows(),
                fetchLikes(),
            ]);
            setPersonalWorkflows(personal as VisualWorkflow[]);
            setPublicWorkflows(publicWfs as VisualWorkflow[]);
        } catch (error) {
            console.error('Error loading workflows:', error);
        } finally {
            setLoading(false);
        }
    };

    // Helper to get node type icons for badges
    const getNodeTypeBadges = (nodes: any[]) => {
        if (!nodes || !Array.isArray(nodes)) return [];
        const types = new Set(nodes.filter(n => n?.type !== 'sticky-note').map(n => n?.type));
        const badges: { type: string; icon: string; color: string; label: string }[] = [];
        if (types.has('ai-image')) badges.push({ type: 'ai-image', icon: 'image', color: 'purple', label: 'Image' });
        if (types.has('ai-text')) badges.push({ type: 'ai-text', icon: 'text', color: 'blue', label: 'Text' });
        if (types.has('ai-video')) badges.push({ type: 'ai-video', icon: 'video', color: 'cyan', label: 'Video' });
        if (types.has('motion-control')) badges.push({ type: 'motion-control', icon: 'film', color: 'teal', label: 'Motion' });
        if (types.has('telegram')) badges.push({ type: 'telegram', icon: 'send', color: 'sky', label: 'Telegram' });
        if (types.has('list-picker')) badges.push({ type: 'list-picker', icon: 'list', color: 'orange', label: 'List' });
        if (types.has('text-input')) badges.push({ type: 'text-input', icon: 'input', color: 'green', label: 'Input' });
        if (types.has('image-set')) badges.push({ type: 'image-set', icon: 'shuffle', color: 'pink', label: 'Media' });
        return badges;
    };

    // Filter and sort
    const filterAndSort = (workflows: VisualWorkflow[]) => {
        let result = workflows;
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            result = result.filter(w => w.name.toLowerCase().includes(q) || w.description?.toLowerCase().includes(q));
        }
        if (filterCategories.size > 0) {
            result = result.filter(w => filterCategories.has((w as any).category || 'general'));
        }
        if (showFavoritesOnly) {
            result = result.filter(w => likedIds.has(w.id));
        }
        // Sort
        result = [...result];
        if (sortBy === 'popular') {
            result.sort((a, b) => ((b as any).likeCount || 0) - ((a as any).likeCount || 0));
        } else if (sortBy === 'most-used') {
            result.sort((a, b) => ((b as any).runCount || 0) - ((a as any).runCount || 0));
        } else {
            result.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
        }
        return result;
    };

    const filteredPersonal = useMemo(() => filterAndSort(personalWorkflows), [personalWorkflows, searchQuery, filterCategories, showFavoritesOnly, sortBy, likedIds]);
    const filteredTemplates = useMemo(() => filterAndSort(publicWorkflows), [publicWorkflows, searchQuery, filterCategories, showFavoritesOnly, sortBy, likedIds]);

    const handleOpenInBuilder = (workflowId: string) => {
        if (setParentActiveTab) {
            router.push(`/app?mode=builder&workflowId=${workflowId}`);
        } else {
            router.push(`/app?mode=builder&workflowId=${workflowId}`);
        }
    };

    const handleRunNow = async (workflow: VisualWorkflow) => {
        setSelectedWorkflow(workflow);
        setFormData({});

        // Fetch full workflow data
        try {
            const fullData = await getVisualWorkflowById(workflow.id);
            setFullWorkflowData(fullData);

            // Check if workflow has input nodes
            const nodes = Array.isArray(fullData?.nodes) ? fullData.nodes : [];
            const hasInputs = nodes.some((n: any) =>
                ['text-input', 'image-set', 'list-picker', 'telegram', 'ai-image', 'ai-text'].includes(n.type)
            );

            if (hasInputs) {
                setModalMode('configure');
            } else {
                // Execute immediately if no inputs
                executeWorkflow(workflow.id, {});
            }
        } catch (error) {
            console.error('Error loading workflow:', error);
        }
    };

    const handleEditWorkflow = async (workflow: VisualWorkflow) => {
        setSelectedWorkflow(workflow);
        setEditName(workflow.name);
        setEditDescription(workflow.description || '');
        
        // Fetch full workflow data for isPublic state
        try {
            const fullData = await getVisualWorkflowById(workflow.id);
            setFullWorkflowData(fullData);
            setEditThumbnail(fullData?.thumbnail || null);
            setEditThumbnailType(fullData?.thumbnailType || null);
            setEditCategory(fullData?.category || 'general');
            setEditTags(Array.isArray(fullData?.tags) ? fullData.tags : []);
            setTagInput('');
            setFormData({ isPublic: fullData?.isPublic ?? false });
            setModalMode('edit');
        } catch (error) {
            console.error('Error loading workflow for edit:', error);
        }
    };

    const handleSaveWorkflow = async () => {
        if (!selectedWorkflow || !fullWorkflowData) return;
        
        setSaving(true);
        try {
            // Save the workflow metadata (not nodes - that's done in builder)
            const result = await saveVisualWorkflow({
                id: selectedWorkflow.id,
                name: editName,
                description: editDescription,
                category: editCategory,
                thumbnail: editThumbnail,
                thumbnailType: editThumbnailType,
                nodes: fullWorkflowData.nodes,
                connections: fullWorkflowData.connections || [],
                isPublic: formData.isPublic ?? false,
            });

            if (result.success) {
                // Reload workflows
                await loadAllWorkflows();
                closeModal();
                dispatchOnboardingComplete('workflows-builder', 'create-workflow');
            } else {
                console.error('Failed to save workflow:', result.error);
            }
        } catch (error) {
            console.error('Error saving workflow:', error);
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteWorkflow = async () => {
        if (!selectedWorkflow) return;

        setDeleting(true);
        try {
            await deleteVisualWorkflow(selectedWorkflow.id);
            // Reload workflows and close modal
            await loadAllWorkflows();
            closeModal();
            setShowDeleteConfirm(false);
        } catch (error) {
            console.error('Error deleting workflow:', error);
            alert('Failed to delete workflow');
        } finally {
            setDeleting(false);
        }
    };

    const openDeleteConfirm = (workflow: VisualWorkflow, e?: React.MouseEvent) => {
        e?.stopPropagation();
        setSelectedWorkflow(workflow);
        setShowDeleteConfirm(true);
    };

    const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingThumbnail(true);
        try {
            // Determine type
            let type = 'image';
            if (file.type.startsWith('video/')) type = 'video';
            else if (file.type === 'image/gif') type = 'gif';

            // Upload to blob storage
            const formData = new FormData();
            formData.append('file', file);
            
            const res = await fetch('/api/upload', {
                method: 'POST',
                body: formData,
            });

            if (res.ok) {
                const data = await res.json();
                setEditThumbnail(data.url);
                setEditThumbnailType(type);
            } else {
                console.error('Failed to upload thumbnail');
            }
        } catch (error) {
            console.error('Error uploading thumbnail:', error);
        } finally {
            setUploadingThumbnail(false);
        }
    };

    const executeWorkflow = async (workflowId: string, inputs: Record<string, any>) => {
        // Running workflows is a plan feature — prompt to upgrade when locked.
        if (!workflowsFeature.requireFeature()) return;
        setExecuting(true);
        setModalMode('executing');
        setExecutionProgress(null);
        setFinalImages([]);

        try {
            // Create a schedule entry in the database for tracking
            const { scheduleWorkflow } = await import('@/app/admin/scheduledWorkflowActions');

            const scheduledAt = new Date(); // Execute now
            const result = await scheduleWorkflow({
                workflowId,
                workflowName: selectedWorkflow?.name || 'Workflow',
                workflowType: 'visual',
                formData: inputs,
                scheduledAt,
                repeatCount: 1,
            });

            // The result should contain the schedule ID
            const tempExecId = result.id || `temp_${Date.now()}`;
            setExecutionId(tempExecId);

            // Execute workflow (this will mark it as running and process it)
            executeVisualWorkflowWithProgress(workflowId, tempExecId).catch(err => {
                console.error('Background execution error:', err);
            });

            // Poll for execution status
            pollIntervalRef.current = setInterval(async () => {
                try {
                    const result = await getScheduledWorkflowById(tempExecId) as ExecutionResult;

                    if (result) {
                        setExecutionProgress(result.executionProgress || null);

                        if (result.status === 'completed' || result.status === 'failed') {
                            if (pollIntervalRef.current) {
                                clearInterval(pollIntervalRef.current);
                            }
                            setExecuting(false);

                            // Extract final images from results
                            if (result.executionProgress?.nodeResults) {
                                const images: string[] = [];
                                Object.values(result.executionProgress.nodeResults).forEach(nodeResult => {
                                    if (nodeResult.output) {
                                        // Check for image outputs
                                        if (Array.isArray(nodeResult.output.images)) {
                                            images.push(...nodeResult.output.images.filter((item: any) =>
                                                typeof item === 'string' && (item.startsWith('data:image') || item.startsWith('http'))
                                            ));
                                        } else if (nodeResult.output.image && typeof nodeResult.output.image === 'string') {
                                            images.push(nodeResult.output.image);
                                        }
                                    }
                                });
                                setFinalImages(images);
                            }

                            setModalMode('results');
                            if (result.status === 'completed') {
                                dispatchOnboardingComplete('workflows-builder', 'run-workflow');
                            }
                        }
                    }
                } catch (error) {
                    console.error('Error polling execution:', error);
                }
            }, 1000);

        } catch (error) {
            console.error('Error executing workflow:', error);
            setExecuting(false);
            setModalMode(null);
        }
    };

    const handleExecute = () => {
        if (selectedWorkflow) {
            executeWorkflow(selectedWorkflow.id, formData);
        }
    };

    const closeModal = () => {
        setModalMode(null);
        setSelectedWorkflow(null);
        setFullWorkflowData(null);
        setFormData({});
        setExecutionProgress(null);
        setFinalImages([]);
        setExecutionId(null);
        setShowDeleteConfirm(false);
        if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
        }
    };

    const downloadImage = (imageData: string, index: number) => {
        const link = document.createElement('a');
        link.href = imageData;
        link.download = `workflow-result-${index + 1}.png`;
        link.click();
    };

    if (loading) {
        return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-purple-400 animate-spin" /></div>;
    }

    // Extract input nodes from full workflow data
    const getInputNodes = () => {
        if (!fullWorkflowData?.nodes) return { textInputs: [], listPickers: [], imageSets: [], telegramNodes: [], aiImageNodes: [], aiTextNodes: [] };
        const nodes = Array.isArray(fullWorkflowData.nodes) ? fullWorkflowData.nodes : [];
        return {
            textInputs: nodes.filter((n: any) => n.type === 'text-input'),
            listPickers: nodes.filter((n: any) => n.type === 'list-picker'),
            imageSets: nodes.filter((n: any) => n.type === 'image-set'),
            telegramNodes: nodes.filter((n: any) => n.type === 'telegram'),
            aiImageNodes: nodes.filter((n: any) => n.type === 'ai-image'),
            aiTextNodes: nodes.filter((n: any) => n.type === 'ai-text'),
            aiVideoNodes: nodes.filter((n: any) => n.type === 'ai-video'),
        };
    };

    const inputNodes = getInputNodes();

    return (
        <div className="h-full flex flex-col overflow-hidden relative">
            {/* Ambient background */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[5%] left-[10%] w-[500px] h-[500px] bg-violet-600/[0.03] rounded-full blur-[180px]" />
                <div className="absolute bottom-[15%] right-[5%] w-[400px] h-[400px] bg-cyan-500/[0.025] rounded-full blur-[150px]" />
            </div>

            {/* Header — compact on mobile (hide subtitle + logo, tighter padding) */}
            <div className="relative shrink-0 px-3 py-2 lg:p-8 flex items-center justify-between">
                <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                <div>
                    <h1 className="text-lg lg:text-2xl font-bold text-current tracking-tight">Workflows</h1>
                    <p className="hidden lg:block text-neutral-500 mt-1 text-sm">Discover and create custom AI workflows</p>
                </div>
                <img src="https://i.ibb.co/ch8zNPYR/logo2-transparent2.png" alt="Logo" className="hidden lg:block h-12 w-12 object-contain opacity-60" />
            </div>

            {/* Tabs and Search — single row on mobile too, compact padding */}
            <div className="relative shrink-0 px-3 lg:px-8 py-2 lg:py-4 flex flex-row gap-2 lg:gap-4 justify-between items-center">
                <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.04] to-transparent" />
                <div className="p-0.5 lg:p-1 rounded-lg lg:rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] backdrop-blur-xl flex gap-0.5 lg:gap-1 shrink-0">
                    <button onClick={() => setActiveTab('templates')} className={`relative px-2.5 lg:px-5 py-1 lg:py-2 rounded-md lg:rounded-lg text-[11px] lg:text-xs font-semibold transition-all duration-300 overflow-hidden whitespace-nowrap ${activeTab === 'templates' ? 'bg-gradient-to-b from-white/[0.1] to-white/[0.04] text-white border border-white/[0.1] shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-300 border border-transparent'}`}>
                        {activeTab === 'templates' && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/30 to-transparent" />}
                        <Globe className="w-3 h-3 inline mr-1 lg:mr-1.5" />Templates
                    </button>
                    <button data-tour="workflows-create" onClick={() => setActiveTab('personal')} className={`relative px-2.5 lg:px-5 py-1 lg:py-2 rounded-md lg:rounded-lg text-[11px] lg:text-xs font-semibold transition-all duration-300 overflow-hidden whitespace-nowrap ${activeTab === 'personal' ? 'bg-gradient-to-b from-white/[0.1] to-white/[0.04] text-white border border-white/[0.1] shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-300 border border-transparent'}`}>
                        {activeTab === 'personal' && <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/30 to-transparent" />}
                        <Wand2 className="w-3 h-3 inline mr-1 lg:mr-1.5" /><span className="lg:hidden">Mine</span><span className="hidden lg:inline">My Workflows</span>
                    </button>
                </div>
                <div className="relative flex-1 lg:flex-none lg:w-64">
                    <Search className="absolute left-2.5 lg:left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-600" />
                    <input type="text" placeholder="Search…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full bg-gradient-to-b from-white/[0.04] to-white/[0.01] border border-white/[0.06] rounded-lg lg:rounded-xl py-1.5 lg:py-2.5 pl-8 lg:pl-10 pr-3 lg:pr-4 text-[11px] lg:text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-violet-500/30 focus:shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)] transition-all duration-300 backdrop-blur-xl" />
                </div>
            </div>

            {/* Filter & Sort Bar — collapsed behind a Filters button on mobile, always-open on lg+ */}
            <div className="px-3 lg:px-8 py-1.5 lg:py-3 border-b border-white/[0.04]">
                {/* Mobile-only toggle row */}
                <div className="flex lg:hidden items-center justify-between gap-2">
                    <button
                        onClick={() => setMobileFiltersOpen(o => !o)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all ${
                            mobileFiltersOpen || filterCategories.size > 0 || showFavoritesOnly || sortBy !== 'newest'
                                ? 'bg-violet-500/15 text-violet-200 border-violet-500/30'
                                : 'text-neutral-400 border-white/[0.06] bg-white/[0.03]'
                        }`}
                    >
                        <Filter className="w-3 h-3" />
                        Filters
                        {(filterCategories.size > 0 || showFavoritesOnly) && (
                            <span className="ml-0.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-violet-500/30 text-[9px] font-bold text-violet-100">
                                {filterCategories.size + (showFavoritesOnly ? 1 : 0)}
                            </span>
                        )}
                    </button>
                    {(filterCategories.size > 0 || showFavoritesOnly) && (
                        <button
                            onClick={() => { setFilterCategories(new Set()); setShowFavoritesOnly(false); }}
                            className="text-[10px] text-neutral-500 hover:text-white transition-colors"
                        >
                            Clear
                        </button>
                    )}
                </div>

                <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} lg:block space-y-2.5 pt-2 lg:pt-0`}>
                    {/* Row 1: Sort + Favorites */}
                    <div className="flex items-center gap-2 flex-wrap">
                        <ArrowUpDown className="w-3.5 h-3.5 text-neutral-600" />
                        <div className="flex bg-white/[0.03] border border-white/[0.06] rounded-lg p-0.5">
                            {([['newest', 'Newest'], ['popular', 'Most Liked'], ['most-used', 'Most Run']] as const).map(([key, label]) => (
                                <button
                                    key={key}
                                    onClick={() => setSortBy(key)}
                                    className={`px-3 py-1.5 rounded-md text-[10px] font-medium transition-all ${
                                        sortBy === key ? 'bg-violet-500/20 text-violet-300' : 'text-neutral-500 hover:text-white'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <button
                            onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-medium transition-all border ${
                                showFavoritesOnly
                                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/20'
                                    : 'text-neutral-500 hover:text-white border-white/[0.06] bg-white/[0.03]'
                            }`}
                        >
                            <Heart className={`w-3 h-3 ${showFavoritesOnly ? 'fill-rose-400' : ''}`} />
                            Favorites
                        </button>
                        {filterCategories.size > 0 && (
                            <button
                                onClick={() => setFilterCategories(new Set())}
                                className="text-[10px] text-neutral-500 hover:text-white transition-colors"
                            >
                                Clear filters
                            </button>
                        )}
                    </div>
                    {/* Row 2: Category multi-select */}
                    <div className="flex flex-wrap gap-1.5">
                        {CATEGORIES.map(cat => {
                            const isActive = filterCategories.has(cat.id);
                            return (
                                <button
                                    key={cat.id}
                                    onClick={() => toggleCategory(cat.id)}
                                    className={`px-2.5 py-1 rounded-full text-[10px] font-medium transition-all border ${
                                        isActive
                                            ? 'bg-violet-500/20 text-violet-300 border-violet-500/30'
                                            : 'text-neutral-500 hover:text-white border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'
                                    }`}
                                >
                                    {cat.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className="relative flex-1 overflow-y-auto px-3 py-3 lg:p-8">
                {activeTab === 'templates' && (
                    <div data-tour="workflows-templates">
                        {filteredTemplates.length === 0 ? (
                            <div className="text-center py-20">
                                <div className="relative w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.06] flex items-center justify-center">
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                                    <Globe className="w-7 h-7 text-neutral-600" />
                                </div>
                                <p className="text-neutral-500 text-sm">No templates available yet.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {filteredTemplates.map((workflow) => {
                                    const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
                                    const { category, Icon } = inferCategory(nodes);
                                    const inputCount = countInputs(nodes);
                                    const thumbnails = extractThumbnails(nodes);
                                    const hasThumbnails = thumbnails.images.length > 0 || thumbnails.videos.length > 0;
                                    const hasCustomThumb = !!(workflow as any).thumbnail;
                                    const showThumbnail = hasCustomThumb || hasThumbnails;
                                    const catStyle = {
                                        'Image': { bg: 'bg-purple-500/10', text: 'text-purple-400', border: 'border-purple-500/20', glow: 'rgba(139,92,246,' },
                                        'Video': { bg: 'bg-cyan-500/10', text: 'text-cyan-400', border: 'border-cyan-500/20', glow: 'rgba(6,182,212,' },
                                        'Editing': { bg: 'bg-orange-500/10', text: 'text-orange-400', border: 'border-orange-500/20', glow: 'rgba(249,115,22,' },
                                        'Enhancement': { bg: 'bg-emerald-500/10', text: 'text-emerald-400', border: 'border-emerald-500/20', glow: 'rgba(16,185,129,' },
                                        'Generation': { bg: 'bg-purple-500/10', text: 'text-purple-400', border: 'border-purple-500/20', glow: 'rgba(139,92,246,' },
                                    }[category] || { bg: 'bg-neutral-800/50', text: 'text-neutral-500', border: 'border-white/5', glow: 'rgba(163,163,163,' };

                                    return (
                                        <div key={workflow.id} className="relative rounded-2xl overflow-hidden border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 group break-inside-avoid hover:shadow-[0_0_30px_-8px_rgba(139,92,246,0.15)]" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.035), rgba(255,255,255,0.008))' }}>
                                            {/* Top reflection */}
                                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />

                                            {showThumbnail && (
                                                <div className="relative bg-black/30 border-b border-white/[0.04]">
                                                    {hasCustomThumb ? (
                                                        <div>
                                                            {(workflow as any).thumbnailType === 'video' ? (
                                                                <video src={(workflow as any).thumbnail} className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" muted autoPlay loop playsInline />
                                                            ) : (
                                                                <img src={(workflow as any).thumbnail} alt="" className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" />
                                                            )}
                                                        </div>
                                                    ) : thumbnails.images.length === 1 && thumbnails.videos.length === 0 ? (
                                                        <img src={thumbnails.images[0]} alt="" className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" />
                                                    ) : (
                                                        <div className="grid grid-cols-2 gap-px p-px bg-white/[0.02]">
                                                            {thumbnails.images.slice(0, 4).map((img, i) => (
                                                                <div key={i} className="relative bg-black/40 overflow-hidden">
                                                                    <img src={img} alt="" className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" />
                                                                </div>
                                                            ))}
                                                            {thumbnails.videos.map((vid, i) => (
                                                                <div key={`v${i}`} className="relative bg-black/40 overflow-hidden flex items-center justify-center">
                                                                    <video src={vid} className="w-full h-auto object-contain opacity-75" muted />
                                                                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                                                                        <div className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center">
                                                                            <Play className="w-4 h-4 text-white ml-0.5" />
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <div className="absolute top-2.5 right-2.5">
                                                        <span className={`relative px-2.5 py-1 text-[9px] uppercase tracking-widest font-bold rounded-lg ${catStyle.bg} ${catStyle.text} backdrop-blur-xl border ${catStyle.border} overflow-hidden`}>
                                                            <span className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                                                            {category}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="p-4">
                                                <div className="flex items-start gap-3">
                                                    {!hasThumbnails && (
                                                        <div className={`relative w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${catStyle.bg} border ${catStyle.border} overflow-hidden`}>
                                                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                                                            <Icon className={`w-4 h-4 ${catStyle.text} relative z-10`} />
                                                        </div>
                                                    )}
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <h3 className="font-semibold text-white text-sm truncate group-hover:text-violet-200 transition-colors">{workflow.name}</h3>
                                                            <Globe className="w-3 h-3 text-violet-400/60 shrink-0" />
                                                        </div>
                                                        <p className="text-neutral-600 text-xs mt-0.5 line-clamp-2">{workflow.description || 'No description'}</p>
                                                    </div>
                                                </div>
                                                {/* Node type badges */}
                                                {(() => {
                                                    const badges = getNodeTypeBadges(nodes);
                                                    return badges.length > 0 && (
                                                        <div className="flex flex-wrap gap-1 mt-2.5">
                                                            {badges.map(b => (
                                                                <span key={b.type} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-${b.color}-500/10 text-${b.color}-400 border border-${b.color}-500/15`}>
                                                                    {b.type === 'ai-image' && <ImageIcon className="w-2.5 h-2.5" />}
                                                                    {b.type === 'ai-text' && <Type className="w-2.5 h-2.5" />}
                                                                    {b.type === 'ai-video' && <Video className="w-2.5 h-2.5" />}
                                                                    {b.type === 'motion-control' && <Film className="w-2.5 h-2.5" />}
                                                                    {b.type === 'telegram' && <Send className="w-2.5 h-2.5" />}
                                                                    {b.type === 'list-picker' && <List className="w-2.5 h-2.5" />}
                                                                    {b.type === 'text-input' && <FormInput className="w-2.5 h-2.5" />}
                                                                    {b.type === 'image-set' && <Shuffle className="w-2.5 h-2.5" />}
                                                                    {b.label}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    );
                                                })()}
                                                <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/[0.04]">
                                                    <div className="flex items-center gap-3">
                                                        <button onClick={(e) => toggleLike(workflow.id, e)} className={`flex items-center gap-1 text-[10px] transition-colors ${likedIds.has(workflow.id) ? 'text-rose-400' : 'text-neutral-600 hover:text-rose-400'}`}>
                                                            <Heart className={`w-3 h-3 ${likedIds.has(workflow.id) ? 'fill-rose-400' : ''}`} />
                                                            {(workflow as any).likeCount || 0}
                                                        </button>
                                                        <span className="flex items-center gap-1 text-[10px] text-neutral-600">
                                                            <Play className="w-3 h-3" /> {(workflow as any).runCount || 0} runs
                                                        </span>
                                                        <span className="text-[10px] text-neutral-700">{nodes.filter((n: any) => n?.type !== 'sticky-note').length} nodes</span>
                                                    </div>
                                                    <div className="flex items-center gap-1 text-[10px] text-neutral-600">
                                                        <Clock className="w-3 h-3" />
                                                        {new Date(workflow.updatedAt).toLocaleDateString()}
                                                    </div>
                                                </div>
                                                <div className="mt-3 flex gap-2">
                                                    <button
                                                        onClick={() => handleRunNow(workflow)}
                                                        className="group/btn relative flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl overflow-hidden text-white text-xs font-bold transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]"
                                                    >
                                                        <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent translate-x-[-100%] group-hover/btn:translate-x-[100%] transition-transform duration-700" />
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                                        <Zap className="w-3 h-3 relative z-10" /> <span className="relative z-10">Run Now</span>
                                                    </button>
                                                    <button
                                                        onClick={() => handleOpenInBuilder(workflow.id)}
                                                        className="relative flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl overflow-hidden text-neutral-400 hover:text-white text-xs font-medium transition-all duration-300 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] hover:border-white/[0.12]"
                                                    >
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                                                        <ExternalLink className="w-3 h-3 relative z-10" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'personal' && (
                    <>
                        {filteredPersonal.length === 0 ? (
                            <div className="text-center py-20">
                                <div className="relative w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.06] flex items-center justify-center">
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                                    <Wand2 className="w-7 h-7 text-neutral-600" />
                                </div>
                                <p className="text-neutral-500 text-sm">No personal workflows yet.</p>
                                <button onClick={() => router.push('/app?mode=builder')} className="mt-3 inline-flex items-center gap-1.5 text-violet-400 text-xs font-medium hover:text-violet-300 transition-colors">
                                    <Plus className="w-3 h-3" /> Create one in the Builder
                                </button>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {filteredPersonal.map((workflow) => {
                                    const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
                                    const { category, Icon } = inferCategory(nodes);
                                    const inputCount = countInputs(nodes);
                                    const thumbnails = extractThumbnails(nodes);
                                    const hasThumbnails = thumbnails.images.length > 0 || thumbnails.videos.length > 0;
                                    const hasCustomThumb = !!workflow.thumbnail;
                                    const showThumbnail = hasCustomThumb || hasThumbnails;
                                    const catStyle = {
                                        'Image': { bg: 'bg-purple-500/10', text: 'text-purple-400', border: 'border-purple-500/20' },
                                        'Video': { bg: 'bg-cyan-500/10', text: 'text-cyan-400', border: 'border-cyan-500/20' },
                                        'Editing': { bg: 'bg-orange-500/10', text: 'text-orange-400', border: 'border-orange-500/20' },
                                        'Enhancement': { bg: 'bg-emerald-500/10', text: 'text-emerald-400', border: 'border-emerald-500/20' },
                                        'Generation': { bg: 'bg-purple-500/10', text: 'text-purple-400', border: 'border-purple-500/20' },
                                    }[category] || { bg: 'bg-neutral-800/50', text: 'text-neutral-500', border: 'border-white/5' };

                                    return (
                                        <div key={workflow.id} className="relative rounded-2xl overflow-hidden border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 group break-inside-avoid mb-4 hover:shadow-[0_0_30px_-8px_rgba(139,92,246,0.15)]" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.035), rgba(255,255,255,0.008))' }}>
                                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />

                                            {showThumbnail && (
                                                <div className="relative bg-black/30 border-b border-white/[0.04]">
                                                    {hasCustomThumb ? (
                                                        <div>
                                                            {workflow.thumbnailType === 'video' ? (
                                                                <video src={workflow.thumbnail!} className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" muted autoPlay loop playsInline />
                                                            ) : (
                                                                <img src={workflow.thumbnail!} alt="" className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" />
                                                            )}
                                                        </div>
                                                    ) : thumbnails.images.length === 1 && thumbnails.videos.length === 0 ? (
                                                        <img src={thumbnails.images[0]} alt="" className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" />
                                                    ) : (
                                                        <div className="grid grid-cols-2 gap-px p-px bg-white/[0.02]">
                                                            {thumbnails.images.slice(0, 4).map((img, i) => (
                                                                <div key={i} className="relative bg-black/40 overflow-hidden">
                                                                    <img src={img} alt="" className="w-full h-auto object-contain opacity-75 group-hover:opacity-100 transition-opacity duration-500" />
                                                                </div>
                                                            ))}
                                                            {thumbnails.videos.map((vid, i) => (
                                                                <div key={`v${i}`} className="relative bg-black/40 overflow-hidden flex items-center justify-center">
                                                                    <video src={vid} className="w-full h-auto object-contain opacity-75" muted />
                                                                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                                                                        <div className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center">
                                                                            <Play className="w-4 h-4 text-white ml-0.5" />
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <div className="absolute top-2.5 right-2.5">
                                                        <span className={`relative px-2.5 py-1 text-[9px] uppercase tracking-widest font-bold rounded-lg ${catStyle.bg} ${catStyle.text} backdrop-blur-xl border ${catStyle.border} overflow-hidden`}>
                                                            <span className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                                                            {category}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="p-4">
                                                <div className="flex items-start gap-3">
                                                    {!showThumbnail && (
                                                        <div className={`relative w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${catStyle.bg} border ${catStyle.border} overflow-hidden`}>
                                                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                                                            <Icon className={`w-4 h-4 ${catStyle.text} relative z-10`} />
                                                        </div>
                                                    )}
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <h3 className="font-semibold text-white text-sm truncate group-hover:text-violet-200 transition-colors">{workflow.name}</h3>
                                                            {workflow.isPublic && <Globe className="w-3 h-3 text-violet-400/60 shrink-0" />}
                                                        </div>
                                                        <p className="text-neutral-600 text-xs mt-0.5 line-clamp-2">{workflow.description || 'No description'}</p>
                                                    </div>
                                                </div>
                                                {/* Node type badges */}
                                                {(() => {
                                                    const badges = getNodeTypeBadges(nodes);
                                                    return badges.length > 0 && (
                                                        <div className="flex flex-wrap gap-1 mt-2.5">
                                                            {badges.map(b => (
                                                                <span key={b.type} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-${b.color}-500/10 text-${b.color}-400 border border-${b.color}-500/15`}>
                                                                    {b.type === 'ai-image' && <ImageIcon className="w-2.5 h-2.5" />}
                                                                    {b.type === 'ai-text' && <Type className="w-2.5 h-2.5" />}
                                                                    {b.type === 'ai-video' && <Video className="w-2.5 h-2.5" />}
                                                                    {b.type === 'motion-control' && <Film className="w-2.5 h-2.5" />}
                                                                    {b.type === 'telegram' && <Send className="w-2.5 h-2.5" />}
                                                                    {b.type === 'list-picker' && <List className="w-2.5 h-2.5" />}
                                                                    {b.type === 'text-input' && <FormInput className="w-2.5 h-2.5" />}
                                                                    {b.type === 'image-set' && <Shuffle className="w-2.5 h-2.5" />}
                                                                    {b.label}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    );
                                                })()}
                                                <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/[0.04]">
                                                    <div className="flex items-center gap-3">
                                                        <button onClick={(e) => toggleLike(workflow.id, e)} className={`flex items-center gap-1 text-[10px] transition-colors ${likedIds.has(workflow.id) ? 'text-rose-400' : 'text-neutral-600 hover:text-rose-400'}`}>
                                                            <Heart className={`w-3 h-3 ${likedIds.has(workflow.id) ? 'fill-rose-400' : ''}`} />
                                                            {(workflow as any).likeCount || 0}
                                                        </button>
                                                        <span className="flex items-center gap-1 text-[10px] text-neutral-600">
                                                            <Play className="w-3 h-3" /> {(workflow as any).runCount || 0} runs
                                                        </span>
                                                        <span className="text-[10px] text-neutral-700">{nodes.filter((n: any) => n?.type !== 'sticky-note').length} nodes</span>
                                                    </div>
                                                    <div className="flex items-center gap-1 text-[10px] text-neutral-600">
                                                        <Clock className="w-3 h-3" />
                                                        {new Date(workflow.updatedAt).toLocaleDateString()}
                                                    </div>
                                                </div>
                                                <div className="mt-3 flex gap-2">
                                                    <button
                                                        onClick={() => handleRunNow(workflow)}
                                                        className="group/btn relative flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl overflow-hidden text-white text-xs font-bold transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]"
                                                    >
                                                        <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600 opacity-80 group-hover/btn:opacity-100 transition-opacity" />
                                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent translate-x-[-100%] group-hover/btn:translate-x-[100%] transition-transform duration-700" />
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                                        <Zap className="w-3 h-3 relative z-10" /> <span className="relative z-10">Run Now</span>
                                                    </button>
                                                    <button
                                                        onClick={() => handleEditWorkflow(workflow)}
                                                        className="relative flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl overflow-hidden text-cyan-400 hover:text-white text-xs font-medium transition-all duration-300 bg-gradient-to-b from-cyan-500/10 to-cyan-600/5 border border-cyan-500/20 hover:border-cyan-400/30"
                                                        title="Edit workflow settings"
                                                    >
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent" />
                                                        <Settings2 className="w-3 h-3 relative z-10" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleOpenInBuilder(workflow.id)}
                                                        className="relative flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl overflow-hidden text-neutral-400 hover:text-white text-xs font-medium transition-all duration-300 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] hover:border-white/[0.12]"
                                                        title="Open in Builder"
                                                    >
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                                                        <ExternalLink className="w-3 h-3 relative z-10" />
                                                    </button>
                                                    <button
                                                        onClick={(e) => openDeleteConfirm(workflow, e)}
                                                        className="relative flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl overflow-hidden text-red-400 hover:text-red-300 text-xs font-medium transition-all duration-300 bg-gradient-to-b from-red-500/10 to-red-600/5 border border-red-500/20 hover:border-red-400/30"
                                                        title="Delete workflow"
                                                    >
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-400/15 to-transparent" />
                                                        <Trash2 className="w-3 h-3 relative z-10" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Configuration Modal */}
            {modalMode === 'configure' && selectedWorkflow && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={closeModal}>
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-2xl" />
                    <div className="absolute top-1/3 left-1/3 w-[400px] h-[400px] bg-violet-600/10 rounded-full blur-[150px] pointer-events-none" />

                    <div className="relative w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col rounded-2xl border border-white/[0.08] backdrop-blur-3xl shadow-[0_0_60px_-15px_rgba(139,92,246,0.2),0_20px_40px_-15px_rgba(0,0,0,0.5)]" style={{ background: 'linear-gradient(to bottom, rgba(14,14,20,0.97), rgba(8,8,12,0.97))' }} onClick={(e) => e.stopPropagation()}>
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                        <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/15 to-transparent" />

                        <div className="relative p-5 flex items-center justify-between shrink-0">
                            <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                            <div className="flex items-center gap-3">
                                <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-[0_0_15px_-3px_rgba(139,92,246,0.4)]">
                                    <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                    <Zap className="w-5 h-5 text-white relative z-10" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white">{selectedWorkflow.name}</h3>
                                    <p className="text-xs text-neutral-500">Configure inputs and run</p>
                                </div>
                            </div>
                            <button onClick={closeModal} className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                <X className="w-4 h-4 text-neutral-400" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5 space-y-4">
                            {/* Text Inputs */}
                            {inputNodes.textInputs.map((node: any) => (
                                <div key={node.id} className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
                                    <label className="block text-sm font-medium text-white mb-2">
                                        {node.data?.label || 'Text Input'}
                                    </label>
                                    <input
                                        type="text"
                                        value={formData[`text_${node.id}`] || ''}
                                        onChange={(e) => setFormData({ ...formData, [`text_${node.id}`]: e.target.value })}
                                        placeholder={node.data?.placeholder || 'Enter text...'}
                                        className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-purple-400 outline-none"
                                    />
                                </div>
                            ))}

                            {/* List Pickers */}
                            {inputNodes.listPickers.map((node: any) => (
                                <ListPickerEditor
                                    key={node.id}
                                    nodeId={node.id}
                                    label={node.data?.label || 'List Picker'}
                                    items={formData[`picker_${node.id}`] || node.data?.listItems || []}
                                    pickCount={formData[`pickCount_${node.id}`] ?? node.data?.pickCount ?? 1}
                                    selectionMode={formData[`selectionMode_${node.id}`] ?? node.data?.selectionMode ?? 'random'}
                                    onChange={(id, items) => setFormData({ ...formData, [`picker_${id}`]: items })}
                                    onSettingsChange={(id, settings) => setFormData({
                                        ...formData,
                                        ...(settings.pickCount !== undefined && { [`pickCount_${id}`]: settings.pickCount }),
                                        ...(settings.selectionMode !== undefined && { [`selectionMode_${id}`]: settings.selectionMode }),
                                    })}
                                />
                            ))}

                            {/* Image Sets */}
                            {inputNodes.imageSets.map((node: any) => (
                                <ImageSetEditor
                                    key={node.id}
                                    nodeId={node.id}
                                    label={node.data?.label || 'Image Set'}
                                    images={formData[`images_${node.id}`] || node.data?.images || []}
                                    pickCount={formData[`pickCount_${node.id}`] ?? node.data?.pickCount ?? 1}
                                    selectionMode={formData[`selectionMode_${node.id}`] ?? node.data?.selectionMode ?? 'random'}
                                    onChange={(id, images) => setFormData({ ...formData, [`images_${id}`]: images })}
                                    onSettingsChange={(id, settings) => setFormData({
                                        ...formData,
                                        ...(settings.pickCount !== undefined && { [`pickCount_${id}`]: settings.pickCount }),
                                        ...(settings.selectionMode !== undefined && { [`selectionMode_${id}`]: settings.selectionMode }),
                                    })}
                                />
                            ))}

                            {/* Telegram Nodes */}
                            {inputNodes.telegramNodes.map((node: any) => (
                                <TelegramConfigEditor
                                    key={node.id}
                                    nodeId={node.id}
                                    label={node.data?.label || 'Telegram Sender'}
                                    chatId={formData[`telegram_chatId_${node.id}`] ?? node.data?.chatId ?? ''}
                                    message={formData[`telegram_message_${node.id}`] ?? node.data?.message ?? ''}
                                    onChange={(id, field, value) => setFormData({
                                        ...formData,
                                        [`telegram_${field}_${id}`]: value
                                    })}
                                />
                            ))}

                            {/* AI Image Nodes — Prompt + Loop Controls */}
                            {inputNodes.aiImageNodes.map((node: any) => {
                                const prompt = formData[`aiImg_prompt_${node.id}`] ?? node.data?.prompt ?? '';
                                const negPrompt = formData[`aiImg_neg_${node.id}`] ?? node.data?.negativePrompt ?? '';
                                const loopEnabled = formData[`imgLoop_${node.id}`] ?? node.data?.imageLoopEnabled ?? false;
                                const loopCount = formData[`imgLoopCount_${node.id}`] ?? node.data?.imageLoopCount ?? 3;
                                const loopPrompt = formData[`imgLoopPrompt_${node.id}`] ?? node.data?.imageLoopPrompt ?? '';
                                return (
                                    <div key={node.id} className="bg-purple-500/5 border border-purple-500/10 rounded-xl overflow-hidden">
                                        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/[0.04]">
                                            <span className="w-2 h-2 rounded-full bg-purple-400" />
                                            <span className="text-xs font-semibold text-white">{node.data?.label || 'AI Image'}</span>
                                            <span className="text-[9px] text-neutral-600 ml-auto">{node.data?.model?.split('/').pop() || ''}</span>
                                        </div>
                                        <div className="p-3 space-y-2.5">
                                            {/* Prompt */}
                                            <div>
                                                <label className="text-[9px] text-neutral-500 uppercase tracking-wider font-bold mb-1 block">Prompt</label>
                                                <textarea
                                                    value={prompt}
                                                    onChange={(e) => setFormData({ ...formData, [`aiImg_prompt_${node.id}`]: e.target.value })}
                                                    placeholder="Describe the image..."
                                                    className="w-full px-3 py-2 bg-black/30 border border-white/[0.06] text-white rounded-lg text-xs font-mono focus:border-purple-500/30 outline-none resize-y min-h-[50px] max-h-[150px]"
                                                    rows={2}
                                                />
                                            </div>
                                            {/* Negative Prompt (collapsed) */}
                                            {negPrompt && (
                                                <div>
                                                    <label className="text-[9px] text-neutral-500 uppercase tracking-wider font-bold mb-1 block">Negative</label>
                                                    <input
                                                        type="text"
                                                        value={negPrompt}
                                                        onChange={(e) => setFormData({ ...formData, [`aiImg_neg_${node.id}`]: e.target.value })}
                                                        className="w-full px-3 py-1.5 bg-black/30 border border-white/[0.06] text-white rounded-lg text-xs focus:border-purple-500/30 outline-none"
                                                    />
                                                </div>
                                            )}
                                            {/* Loop toggle */}
                                            <div className="flex items-center justify-between pt-1">
                                                <span className="text-[10px] text-neutral-400">Loop Mode</span>
                                                <button
                                                    onClick={() => setFormData({ ...formData, [`imgLoop_${node.id}`]: !loopEnabled })}
                                                    className={`w-9 h-5 rounded-full transition-colors flex items-center ${loopEnabled ? 'bg-purple-500 justify-end' : 'bg-white/10 justify-start'}`}
                                                >
                                                    <div className="w-4 h-4 bg-white rounded-full mx-0.5 shadow-sm" />
                                                </button>
                                            </div>
                                        {loopEnabled && (
                                            <div className="space-y-2 pl-3 border-l-2 border-purple-500/20">
                                                <div className="flex items-center gap-3">
                                                    <label className="text-xs text-neutral-400 w-20 shrink-0">Count</label>
                                                    <input
                                                        type="number" min={1} max={20}
                                                        value={loopCount}
                                                        onChange={(e) => setFormData({ ...formData, [`imgLoopCount_${node.id}`]: Math.max(1, Math.min(20, parseInt(e.target.value) || 1)) })}
                                                        className="w-20 px-2 py-1.5 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-purple-400 outline-none"
                                                    />
                                                    <span className="text-[10px] text-neutral-500">images to generate</span>
                                                </div>
                                                <div>
                                                    <label className="text-xs text-neutral-400 block mb-1">Variation Prompt</label>
                                                    <input
                                                        type="text"
                                                        value={loopPrompt}
                                                        onChange={(e) => setFormData({ ...formData, [`imgLoopPrompt_${node.id}`]: e.target.value })}
                                                        placeholder="Create a unique variation"
                                                        className="w-full px-3 py-1.5 bg-neutral-900 border border-white/10 text-white rounded-lg text-xs focus:border-purple-400 outline-none"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                        </div>
                                    </div>
                                );
                            })}

                            {/* AI Text Nodes — Prompt + Loop Controls */}
                            {inputNodes.aiTextNodes.map((node: any) => {
                                const userPrompt = formData[`aiTxt_prompt_${node.id}`] ?? node.data?.userPrompt ?? '';
                                const sysPrompt = formData[`aiTxt_sys_${node.id}`] ?? node.data?.systemPrompt ?? '';
                                const rerunEnabled = formData[`txtRerun_${node.id}`] ?? node.data?.rerunEnabled ?? false;
                                const runTimes = formData[`txtRunTimes_${node.id}`] ?? node.data?.runTimes ?? 3;
                                const loopPrompt = formData[`txtLoopPrompt_${node.id}`] ?? node.data?.loopPrompt ?? '';
                                return (
                                    <div key={node.id} className="bg-blue-500/5 border border-blue-500/10 rounded-xl overflow-hidden">
                                        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/[0.04]">
                                            <span className="w-2 h-2 rounded-full bg-blue-400" />
                                            <span className="text-xs font-semibold text-white">{node.data?.label || 'AI Text'}</span>
                                            <span className="text-[9px] text-neutral-600 ml-auto">{node.data?.model?.split('/').pop() || ''}</span>
                                        </div>
                                        <div className="p-3 space-y-2.5">
                                            {/* User Prompt */}
                                            {(userPrompt || !node.data?.systemPrompt) && (
                                                <div>
                                                    <label className="text-[9px] text-neutral-500 uppercase tracking-wider font-bold mb-1 block">Prompt</label>
                                                    <textarea
                                                        value={userPrompt}
                                                        onChange={(e) => setFormData({ ...formData, [`aiTxt_prompt_${node.id}`]: e.target.value })}
                                                        placeholder="Enter prompt..."
                                                        className="w-full px-3 py-2 bg-black/30 border border-white/[0.06] text-white rounded-lg text-xs font-mono focus:border-blue-500/30 outline-none resize-y min-h-[50px] max-h-[150px]"
                                                        rows={2}
                                                    />
                                                </div>
                                            )}
                                            {/* System Prompt */}
                                            {sysPrompt && (
                                                <div>
                                                    <label className="text-[9px] text-neutral-500 uppercase tracking-wider font-bold mb-1 block">System</label>
                                                    <textarea
                                                        value={sysPrompt}
                                                        onChange={(e) => setFormData({ ...formData, [`aiTxt_sys_${node.id}`]: e.target.value })}
                                                        className="w-full px-3 py-1.5 bg-black/30 border border-white/[0.06] text-white rounded-lg text-[10px] font-mono focus:border-blue-500/30 outline-none resize-y min-h-[40px] max-h-[100px]"
                                                        rows={2}
                                                    />
                                                </div>
                                            )}
                                            {/* Loop toggle */}
                                            <div className="flex items-center justify-between pt-1">
                                                <span className="text-[10px] text-neutral-400">Loop Mode</span>
                                                <button
                                                    onClick={() => setFormData({ ...formData, [`txtRerun_${node.id}`]: !rerunEnabled })}
                                                    className={`w-9 h-5 rounded-full transition-colors flex items-center ${rerunEnabled ? 'bg-blue-500 justify-end' : 'bg-white/10 justify-start'}`}
                                                >
                                                    <div className="w-4 h-4 bg-white rounded-full mx-0.5 shadow-sm" />
                                            </button>
                                        </div>
                                        {rerunEnabled && (
                                            <div className="space-y-2 pl-4 border-l-2 border-blue-500/20">
                                                <div className="flex items-center gap-3">
                                                    <label className="text-xs text-neutral-400 w-20 shrink-0">Run Times</label>
                                                    <input
                                                        type="number" min={1} max={20}
                                                        value={runTimes}
                                                        onChange={(e) => setFormData({ ...formData, [`txtRunTimes_${node.id}`]: Math.max(1, Math.min(20, parseInt(e.target.value) || 1)) })}
                                                        className="w-20 px-2 py-1.5 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-blue-400 outline-none"
                                                    />
                                                    <span className="text-[10px] text-neutral-500">iterations</span>
                                                </div>
                                                <div>
                                                    <label className="text-xs text-neutral-400 block mb-1">Loop Instruction</label>
                                                    <input
                                                        type="text"
                                                        value={loopPrompt}
                                                        onChange={(e) => setFormData({ ...formData, [`txtLoopPrompt_${node.id}`]: e.target.value })}
                                                        placeholder="Make response different from previous"
                                                        className="w-full px-3 py-1.5 bg-neutral-900 border border-white/10 text-white rounded-lg text-xs focus:border-blue-400 outline-none"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                        </div>
                                    </div>
                                );
                            })}

                            {/* AI Video Nodes — Prompt */}
                            {(inputNodes as any).aiVideoNodes?.map((node: any) => {
                                const prompt = formData[`aiVid_prompt_${node.id}`] ?? node.data?.prompt ?? '';
                                return (
                                    <div key={node.id} className="bg-cyan-500/5 border border-cyan-500/10 rounded-xl overflow-hidden">
                                        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/[0.04]">
                                            <span className="w-2 h-2 rounded-full bg-cyan-400" />
                                            <span className="text-xs font-semibold text-white">{node.data?.label || 'AI Video'}</span>
                                            <span className="text-[9px] text-neutral-600 ml-auto">{(node.data?.videoModel || node.data?.model || '').split('/').pop()}</span>
                                        </div>
                                        <div className="p-3">
                                            <label className="text-[9px] text-neutral-500 uppercase tracking-wider font-bold mb-1 block">Prompt</label>
                                            <textarea
                                                value={prompt}
                                                onChange={(e) => setFormData({ ...formData, [`aiVid_prompt_${node.id}`]: e.target.value })}
                                                placeholder="Describe the video..."
                                                className="w-full px-3 py-2 bg-black/30 border border-white/[0.06] text-white rounded-lg text-xs font-mono focus:border-cyan-500/30 outline-none resize-y min-h-[50px] max-h-[150px]"
                                                rows={2}
                                            />
                                        </div>
                                    </div>
                                );
                            })}

                            {inputNodes.textInputs.length === 0 && inputNodes.listPickers.length === 0 && inputNodes.imageSets.length === 0 && inputNodes.telegramNodes.length === 0 && inputNodes.aiImageNodes.length === 0 && inputNodes.aiTextNodes.length === 0 && !(inputNodes as any).aiVideoNodes?.length && (
                                <div className="text-center py-8 text-neutral-500 text-sm">
                                    <Sparkles className="w-8 h-8 mx-auto mb-2 opacity-50" />
                                    <p>No inputs required. Ready to execute!</p>
                                </div>
                            )}
                        </div>

                        <div className="relative p-4 shrink-0">
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                            <button
                                onClick={handleExecute}
                                disabled={executing}
                                className="group/exec relative w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl overflow-hidden text-white text-sm font-bold disabled:opacity-50 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]"
                            >
                                <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600 opacity-80 group-hover/exec:opacity-100 transition-opacity" />
                                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent translate-x-[-100%] group-hover/exec:translate-x-[100%] transition-transform duration-700" />
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                {executing ? <Loader2 className="w-4 h-4 animate-spin relative z-10" /> : <Zap className="w-4 h-4 relative z-10" />}
                                <span className="relative z-10">Execute Now</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Executing Modal */}
            {modalMode === 'executing' && (
                <div className="fixed inset-0 bg-black/70 backdrop-blur-2xl flex items-center justify-center z-50 p-4">
                    <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[300px] h-[300px] bg-cyan-500/8 rounded-full blur-[120px] pointer-events-none" />
                    <div className="relative bg-[rgba(10,10,14,0.97)] border border-white/[0.08] rounded-2xl backdrop-blur-3xl shadow-[0_0_60px_-12px_rgba(59,130,246,0.2),0_20px_40px_-15px_rgba(0,0,0,0.5)] w-full max-w-md overflow-hidden">
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent" />
                        <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-cyan-500/15 to-transparent" />

                        <div className="relative p-6">
                            <div className="flex items-center gap-4 mb-6">
                                <div className="relative w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-[0_0_20px_-4px_rgba(6,182,212,0.4)]">
                                    <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                    <Loader2 className="w-6 h-6 text-white animate-spin relative z-10" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold text-white">Executing Workflow</h3>
                                    <p className="text-xs text-neutral-500 mt-0.5">Processing nodes...</p>
                                </div>
                            </div>

                            {/* Running Inputs Summary */}
                            {fullWorkflowData?.nodes && (() => {
                                const nodes = Array.isArray(fullWorkflowData.nodes) ? fullWorkflowData.nodes : [];
                                const textInputs = nodes.filter((n: any) => n.type === 'text-input');
                                const imageSets = nodes.filter((n: any) => n.type === 'image-set');
                                const listPickers = nodes.filter((n: any) => n.type === 'list-picker');
                                const hasInputs = textInputs.length > 0 || imageSets.length > 0 || listPickers.length > 0;
                                if (!hasInputs) return null;
                                return (
                                    <div className="mb-4 space-y-2">
                                        <span className="text-[10px] text-neutral-500 uppercase tracking-[0.2em] font-semibold">Running Inputs</span>
                                        <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                                            {textInputs.map((node: any) => {
                                                const val = formData[`text_${node.id}`] || node.data?.inputValue || '';
                                                return (
                                                    <div key={node.id} className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                                                        <Type className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                                                        <div className="min-w-0 flex-1">
                                                            <span className="text-[9px] text-neutral-500 font-medium block">{node.data?.label || 'Text Input'}</span>
                                                            <span className="text-[11px] text-neutral-300 block truncate">{val || <span className="italic text-neutral-600">empty</span>}</span>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {listPickers.map((node: any) => {
                                                const items = formData[`picker_${node.id}`] || node.data?.listItems || [];
                                                const mode = formData[`selectionMode_${node.id}`] ?? node.data?.selectionMode ?? 'random';
                                                const count = formData[`pickCount_${node.id}`] ?? node.data?.pickCount ?? 1;
                                                return (
                                                    <div key={node.id} className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                                                        <List className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                                                        <div className="min-w-0 flex-1">
                                                            <span className="text-[9px] text-neutral-500 font-medium block">{node.data?.label || 'List Picker'}</span>
                                                            <span className="text-[11px] text-neutral-300 block truncate">{items.length} items &middot; {mode} &middot; pick {count}</span>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {imageSets.map((node: any) => {
                                                const images = formData[`images_${node.id}`] || node.data?.images || [];
                                                const mode = formData[`selectionMode_${node.id}`] ?? node.data?.selectionMode ?? 'random';
                                                return (
                                                    <div key={node.id} className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                                                        <ImageIcon className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                                                        <div className="min-w-0 flex-1">
                                                            <span className="text-[9px] text-neutral-500 font-medium block">{node.data?.label || 'Image Set'}</span>
                                                            <div className="flex items-center gap-1.5 mt-1">
                                                                {images.slice(0, 4).map((img: string, i: number) => (
                                                                    <div key={i} className="w-7 h-7 rounded border border-white/10 overflow-hidden bg-black/30">
                                                                        <img src={img} className="w-full h-full object-cover" alt="" />
                                                                    </div>
                                                                ))}
                                                                {images.length > 4 && (
                                                                    <span className="text-[9px] text-neutral-500">+{images.length - 4}</span>
                                                                )}
                                                                <span className="text-[9px] text-neutral-500 ml-auto">{mode}</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })()}

                            {executionProgress && (() => {
                                const completed = executionProgress.completedNodes?.length || 0;
                                const total = Math.max(1, Object.keys(executionProgress.nodeResults || {}).length);
                                const pct = Math.min(100, (completed / total) * 100);
                                return (
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[10px] text-neutral-500 uppercase tracking-[0.2em] font-semibold">Progress</span>
                                            <span className="text-xs text-cyan-400 font-bold tabular-nums">{completed} / {total} nodes</span>
                                        </div>
                                        <div className="relative h-3 rounded-full bg-white/[0.04] border border-white/[0.06] overflow-hidden">
                                            <div
                                                className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full transition-all duration-700 ease-out relative"
                                                style={{ width: `${pct}%` }}
                                            >
                                                <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-white/40 via-white/20 to-white/40" />
                                                <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full" style={{ boxShadow: '0 0 12px 2px rgba(6,182,212,0.5)' }} />
                                            </div>
                                        </div>
                                        {executionProgress.currentNode && (
                                            <p className="text-[11px] text-neutral-600 truncate">Running: <span className="text-neutral-400">{executionProgress.currentNode}</span></p>
                                        )}
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                </div>
            )}

            {/* Results Modal */}
            {modalMode === 'results' && (
                <div className="fixed inset-0 bg-black/70 backdrop-blur-2xl flex items-center justify-center z-50 p-3 sm:p-4">
                    <div className="absolute top-1/4 right-1/4 w-[50vw] max-w-[400px] h-[50vw] max-h-[400px] bg-emerald-500/6 rounded-full blur-[150px] pointer-events-none" />
                    <div className="relative bg-[rgba(10,10,14,0.97)] border border-white/[0.08] rounded-2xl backdrop-blur-3xl shadow-[0_0_60px_-12px_rgba(16,185,129,0.15),0_20px_40px_-15px_rgba(0,0,0,0.5)] w-full max-w-4xl max-h-[90vh] sm:max-h-[85vh] overflow-hidden flex flex-col">
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/20 to-transparent" />
                        <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-emerald-500/15 to-transparent" />

                        <div className="relative p-5 flex items-center justify-between shrink-0">
                            <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                            <div className="flex items-center gap-3">
                                <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-green-600 flex items-center justify-center shadow-[0_0_15px_-3px_rgba(16,185,129,0.4)]">
                                    <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                    <Check className="w-5 h-5 text-white relative z-10" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white">Execution Complete</h3>
                                    <p className="text-xs text-neutral-500">{finalImages.length} images generated</p>
                                </div>
                            </div>
                            <button onClick={closeModal} className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                <X className="w-4 h-4 text-neutral-500 hover:text-white transition-colors" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5">
                            {finalImages.length > 0 ? (
                                <div className={`grid gap-3 sm:gap-4 ${finalImages.length === 1 ? 'grid-cols-1 max-w-md mx-auto' : finalImages.length === 2 ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-3'}`}>
                                    {finalImages.map((img, idx) => (
                                        <div key={idx} className="group relative rounded-2xl overflow-hidden border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 hover:shadow-[0_0_25px_-6px_rgba(139,92,246,0.2)]" style={{ background: 'linear-gradient(to bottom, rgba(255,255,255,0.03), rgba(255,255,255,0.005))' }}>
                                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />
                                            <img src={img} alt={`Result ${idx + 1}`} className="w-full h-auto opacity-90 group-hover:opacity-100 transition-opacity duration-300" loading="lazy" />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                                            <button
                                                onClick={() => downloadImage(img, idx)}
                                                className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 p-2 sm:p-2.5 rounded-xl overflow-hidden opacity-0 group-hover:opacity-100 transition-all duration-300 text-white hover:scale-110"
                                            >
                                                <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600" />
                                                <div className="absolute inset-0 bg-gradient-to-b from-white/15 to-transparent" />
                                                <Download className="w-4 h-4 relative z-10" />
                                            </button>
                                            <div className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 px-2 py-0.5 rounded-md bg-black/40 backdrop-blur-sm text-[10px] text-white/70 font-medium border border-white/10">{idx + 1}</div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-16">
                                    <div className="relative w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.06] flex items-center justify-center">
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                                        <ImageIcon className="w-7 h-7 text-neutral-600" />
                                    </div>
                                    <p className="text-neutral-500 text-sm">No images were generated</p>
                                </div>
                            )}
                        </div>

                        <div className="relative p-4 shrink-0">
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                            <button
                                onClick={closeModal}
                                className="w-full px-4 py-3 rounded-xl text-white text-sm font-medium transition-all duration-300 bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.06] hover:border-white/[0.12] hover:from-white/[0.08] hover:to-white/[0.03]"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Workflow Modal */}
            {modalMode === 'edit' && selectedWorkflow && (
                <div className="fixed inset-0 bg-black/70 backdrop-blur-2xl flex items-center justify-center z-50 p-4">
                    <div className="bg-[rgba(10,10,14,0.97)] border border-white/[0.08] rounded-2xl backdrop-blur-3xl shadow-[0_0_50px_-12px_rgba(139,92,246,0.15),0_20px_40px_-15px_rgba(0,0,0,0.5)] w-full max-w-lg max-h-[85vh] overflow-hidden flex flex-col shadow-2xl">
                        <div className="p-5 border-b border-white/5 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-sky-500/10 flex items-center justify-center">
                                    <Settings2 className="w-5 h-5 text-sky-400" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white">Edit Workflow</h3>
                                    <p className="text-xs text-neutral-500">Update workflow details</p>
                                </div>
                            </div>
                            <button onClick={closeModal} className="p-1.5 hover:bg-white/10 rounded-lg transition-colors">
                                <X className="w-4 h-4 text-neutral-400" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5 space-y-4">
                            {/* Thumbnail Upload */}
                            <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-3">
                                    <ImageIcon className="w-4 h-4 text-neutral-400" />
                                    <span className="text-sm font-medium text-white">Thumbnail</span>
                                    <span className="text-xs text-neutral-500">(image, gif, or video)</span>
                                </div>
                                
                                {editThumbnail ? (
                                    <div className="relative group">
                                        <div className="aspect-video rounded-lg overflow-hidden bg-neutral-900 border border-white/10">
                                            {editThumbnailType === 'video' ? (
                                                <video src={editThumbnail} className="w-full h-full object-cover" muted autoPlay loop playsInline />
                                            ) : (
                                                <img src={editThumbnail} alt="Thumbnail" className="w-full h-full object-cover" />
                                            )}
                                        </div>
                                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                            <label className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 rounded-lg text-white text-xs font-medium cursor-pointer transition-colors">
                                                <input type="file" accept="image/*,video/*" onChange={handleThumbnailUpload} className="hidden" />
                                                Change
                                            </label>
                                            <button
                                                onClick={() => { setEditThumbnail(null); setEditThumbnailType(null); }}
                                                className="px-3 py-1.5 bg-red-600 hover:bg-red-500 rounded-lg text-white text-xs font-medium transition-colors"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                        {editThumbnailType && (
                                            <span className="absolute top-2 right-2 px-2 py-0.5 bg-black/60 rounded text-[10px] text-white uppercase">
                                                {editThumbnailType}
                                            </span>
                                        )}
                                    </div>
                                ) : (
                                    <label className="block aspect-video rounded-lg border-2 border-dashed border-white/10 hover:border-sky-500/50 bg-neutral-900/50 cursor-pointer transition-colors">
                                        <input type="file" accept="image/*,video/*" onChange={handleThumbnailUpload} className="hidden" />
                                        <div className="h-full flex flex-col items-center justify-center gap-2">
                                            {uploadingThumbnail ? (
                                                <Loader2 className="w-8 h-8 text-sky-400 animate-spin" />
                                            ) : (
                                                <>
                                                    <Upload className="w-8 h-8 text-neutral-600" />
                                                    <span className="text-xs text-neutral-500">Click to upload thumbnail</span>
                                                    <span className="text-[10px] text-neutral-600">Supports JPG, PNG, GIF, MP4, WebM</span>
                                                </>
                                            )}
                                        </div>
                                    </label>
                                )}
                            </div>

                            {/* Name */}
                            <div className="space-y-2">
                                <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider">Name</label>
                                <input
                                    type="text"
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    placeholder="Workflow name..."
                                    className="w-full px-4 py-3 bg-neutral-800/50 border border-white/10 text-white rounded-xl text-sm focus:border-sky-400 outline-none transition-colors"
                                />
                            </div>

                            {/* Description */}
                            <div className="space-y-2">
                                <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider">Description</label>
                                <textarea
                                    value={editDescription}
                                    onChange={(e) => setEditDescription(e.target.value)}
                                    placeholder="Describe what this workflow does..."
                                    rows={3}
                                    className="w-full px-4 py-3 bg-neutral-800/50 border border-white/10 text-white rounded-xl text-sm focus:border-sky-400 outline-none resize-none transition-colors"
                                />
                            </div>

                            {/* Category */}
                            <div className="space-y-2">
                                <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider">Category</label>
                                <select
                                    value={editCategory}
                                    onChange={(e) => setEditCategory(e.target.value)}
                                    className="w-full px-4 py-3 bg-neutral-800/50 border border-white/10 text-white rounded-xl text-sm focus:border-sky-400 outline-none transition-colors capitalize"
                                >
                                    {WF_CATEGORIES.map(cat => (
                                        <option key={cat} value={cat}>{cat.replace('-', ' ')}</option>
                                    ))}
                                </select>
                            </div>

                            {/* Tags */}
                            <div className="space-y-2">
                                <label className="block text-xs font-medium text-neutral-400 uppercase tracking-wider">Tags</label>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {editTags.map((tag, i) => (
                                        <span
                                            key={i}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-violet-500/15 text-violet-300 border border-violet-500/20"
                                        >
                                            {tag}
                                            <button
                                                onClick={() => setEditTags(prev => prev.filter((_, idx) => idx !== i))}
                                                className="hover:text-red-400 transition-colors"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={tagInput}
                                        onChange={(e) => setTagInput(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && tagInput.trim()) {
                                                e.preventDefault();
                                                if (!editTags.includes(tagInput.trim().toLowerCase())) {
                                                    setEditTags(prev => [...prev, tagInput.trim().toLowerCase()]);
                                                }
                                                setTagInput('');
                                            }
                                        }}
                                        placeholder="Add tag and press Enter..."
                                        className="flex-1 px-4 py-2.5 bg-neutral-800/50 border border-white/10 text-white rounded-xl text-xs focus:border-sky-400 outline-none transition-colors"
                                    />
                                    <button
                                        onClick={() => {
                                            if (tagInput.trim() && !editTags.includes(tagInput.trim().toLowerCase())) {
                                                setEditTags(prev => [...prev, tagInput.trim().toLowerCase()]);
                                                setTagInput('');
                                            }
                                        }}
                                        className="px-3 py-2.5 bg-violet-500/20 text-violet-300 rounded-xl text-xs font-medium hover:bg-violet-500/30 transition-colors"
                                    >
                                        Add
                                    </button>
                                </div>
                            </div>

                            {/* Visibility Toggle */}
                            <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${formData.isPublic ? 'bg-green-500/10' : 'bg-neutral-700/50'}`}>
                                            <Globe className={`w-5 h-5 ${formData.isPublic ? 'text-green-400' : 'text-neutral-500'}`} />
                                        </div>
                                        <div>
                                            <p className="text-sm font-medium text-white">Public Workflow</p>
                                            <p className="text-xs text-neutral-500">
                                                {formData.isPublic ? 'Visible to everyone in Templates' : 'Only visible to you'}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => setFormData({ ...formData, isPublic: !formData.isPublic })}
                                        className={`relative w-12 h-7 rounded-full transition-colors ${formData.isPublic ? 'bg-green-500' : 'bg-neutral-700'}`}
                                    >
                                        <div className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow-sm transition-all ${formData.isPublic ? 'left-6' : 'left-1'}`} />
                                    </button>
                                </div>
                            </div>

                            {/* Builder Link */}
                            <div className="bg-neutral-800/20 border border-white/5 rounded-xl p-4">
                                <p className="text-xs text-neutral-500 mb-2">Need to edit nodes or connections?</p>
                                <button
                                    onClick={() => {
                                        closeModal();
                                        handleOpenInBuilder(selectedWorkflow.id);
                                    }}
                                    className="flex items-center gap-2 text-sm text-sky-400 hover:text-sky-300 transition-colors"
                                >
                                    <ExternalLink className="w-4 h-4" />
                                    Open in Workflow Builder
                                </button>
                            </div>
                        </div>

                        <div className="p-4 border-t border-white/5 shrink-0 flex gap-3">
                            <button
                                onClick={closeModal}
                                className="flex-1 px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 rounded-xl text-white text-sm font-medium transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleSaveWorkflow}
                                disabled={saving || !editName.trim()}
                                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-500 rounded-xl text-white text-sm font-bold disabled:opacity-50 transition-colors"
                            >
                                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {showDeleteConfirm && selectedWorkflow && (
                <div className="fixed inset-0 bg-black/70 backdrop-blur-2xl flex items-center justify-center z-50 p-4">
                    <div className="bg-[rgba(10,10,14,0.97)] border border-red-500/20 rounded-2xl w-full max-w-md overflow-hidden shadow-[0_0_50px_-12px_rgba(239,68,68,0.15),0_20px_40px_-15px_rgba(0,0,0,0.5)] backdrop-blur-3xl">
                        <div className="relative p-5 flex items-center gap-3">
                            <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-red-500/15 to-transparent" />
                            <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center">
                                <Trash2 className="w-5 h-5 text-red-400" />
                            </div>
                            <div>
                                <h3 className="text-base font-bold text-white">Delete Workflow</h3>
                                <p className="text-xs text-neutral-500">This action cannot be undone</p>
                            </div>
                        </div>

                        <div className="p-5">
                            <p className="text-sm text-neutral-300">
                                Are you sure you want to delete <span className="font-semibold text-white">{selectedWorkflow.name}</span>?
                            </p>
                            <p className="text-xs text-neutral-500 mt-3">
                                This will permanently remove the workflow and all its data.
                            </p>
                        </div>

                        <div className="p-4 border-t border-red-500/20 flex gap-3">
                            <button
                                onClick={() => setShowDeleteConfirm(false)}
                                className="flex-1 px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 rounded-xl text-white text-sm font-medium transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleDeleteWorkflow}
                                disabled={deleting}
                                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-500 rounded-xl text-white text-sm font-bold disabled:opacity-50 transition-colors"
                            >
                                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                Delete Forever
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

