'use client';

import { useFeature } from '@/hooks/useFeature';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
    Calendar, Plus, Search, Clock, Trash2, ChevronLeft, ChevronRight,
    MoreVertical, X, AlertCircle, CheckCircle2, Play, FileJson, Loader2, Coins, ArrowLeft, ArrowRight, LayoutTemplate, FolderOpen, Sparkles, Upload, Eye, Timer, RotateCcw, Check
} from 'lucide-react';
import {
    getScheduledWorkflowsByRange,
    scheduleWorkflow,
    deleteScheduledWorkflow,
    getScheduledWorkflowById,
    runScheduledWorkflowNow,
    forceStopAllWorkflows,
} from '@/app/admin/scheduledWorkflowActions';
import { executeVisualWorkflowWithProgress, getVisualWorkflowById, getUserVisualWorkflows, getPublicVisualWorkflows } from '@/app/admin/visualWorkflowActions';
import { getEnabledWorkflows } from '@/app/admin/workflowActions';
import { calculateWorkflowCost, WorkflowCostResult } from '@/app/admin/workflowCostActions';

interface TemplateWorkflow {
    id: string;
    name: string;
    description?: string | null;
    category?: string;
    inputs: WorkflowInput[];
}

interface VisualWorkflow {
    id: string;
    name: string;
    description?: string | null;
    isPublic: boolean;
    nodes: any;
}

interface WorkflowInput {
    id: string;
    fieldName: string;
    fieldType: string;
    label: string;
    placeholder?: string;
    required: boolean;
    options?: string[];
}

interface ExecutionProgress {
    currentNode?: string | null;
    completedNodes: string[];
    nodeResults: Record<string, { type: string; label: string; success: boolean; outputPreview?: string; error?: string }>;
    nodeErrors?: Record<string, string>;
}

interface ScheduledItem {
    id: string;
    workflowId: string;
    workflowName: string;
    workflowType?: string;
    formData: Record<string, any>;
    scheduledAt: string;
    executedAt?: string;
    status: string;
    executionProgress?: ExecutionProgress;
}

type ModalStep = 'select' | 'configure';
type WorkflowTab = 'templates' | 'personal' | 'public';

interface UnifiedWorkflow {
    id: string;
    name: string;
    description?: string | null;
    type: 'template' | 'visual';
    inputs?: WorkflowInput[];
    nodes?: any;
}

// Countdown hook
function useCountdown(targetDate: Date | null) {
    const [countdown, setCountdown] = useState<string>('');

    useEffect(() => {
        if (!targetDate) return;

        const updateCountdown = () => {
            const now = new Date().getTime();
            const target = new Date(targetDate).getTime();
            const diff = target - now;

            if (diff <= 0) {
                setCountdown('Now');
                return;
            }

            const days = Math.floor(diff / (1000 * 60 * 60 * 24));
            const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((diff % (1000 * 60)) / 1000);

            if (days > 0) {
                setCountdown(`${days}d ${hours}h ${minutes} m`);
            } else if (hours > 0) {
                setCountdown(`${hours}h ${minutes}m ${seconds} s`);
            } else if (minutes > 0) {
                setCountdown(`${minutes}m ${seconds} s`);
            } else {
                setCountdown(`${seconds} s`);
            }
        };

        updateCountdown();
        const interval = setInterval(updateCountdown, 1000);
        return () => clearInterval(interval);
    }, [targetDate]);

    return countdown;
}

// Modern Time Wheel Picker Component
function TimeWheelPicker({ value, onChange }: { value: string; onChange: (time: string) => void }) {
    const [hour, minute] = value.split(':').map(Number);
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const minutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

    const hourScrollRef = useRef<HTMLDivElement>(null);
    const minuteScrollRef = useRef<HTMLDivElement>(null);
    const isScrollingRef = useRef(false);

    // Auto-select on scroll
    const handleHourScroll = useCallback(() => {
        if (!hourScrollRef.current) return;
        const container = hourScrollRef.current;
        const scrollTop = container.scrollTop;
        const itemHeight = 40; // h-10 = 40px
        const centerIndex = Math.round(scrollTop / itemHeight);
        const selectedHour = hours[Math.min(Math.max(centerIndex, 0), hours.length - 1)];
        if (selectedHour !== hour && !isScrollingRef.current) {
            onChange(`${selectedHour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')} `);
        }
    }, [hour, minute, hours, onChange]);

    const handleMinuteScroll = useCallback(() => {
        if (!minuteScrollRef.current) return;
        const container = minuteScrollRef.current;
        const scrollTop = container.scrollTop;
        const itemHeight = 40;
        const centerIndex = Math.round(scrollTop / itemHeight);
        const selectedMinute = minutes[Math.min(Math.max(centerIndex, 0), minutes.length - 1)];
        if (selectedMinute !== minute && !isScrollingRef.current) {
            onChange(`${hour.toString().padStart(2, '0')}:${selectedMinute.toString().padStart(2, '0')} `);
        }
    }, [hour, minute, minutes, onChange]);

    // Scroll to current value on mount
    useEffect(() => {
        isScrollingRef.current = true;
        setTimeout(() => {
            if (hourScrollRef.current) {
                hourScrollRef.current.scrollTop = hour * 40;
            }
            if (minuteScrollRef.current) {
                const minuteIndex = minutes.indexOf(minute) !== -1 ? minutes.indexOf(minute) : 0;
                minuteScrollRef.current.scrollTop = minuteIndex * 40;
            }
            setTimeout(() => { isScrollingRef.current = false; }, 100);
        }, 50);
    }, []);

    return (
        <div className="bg-neutral-900/50 border border-white/10 rounded-xl p-3">
            <div className="flex items-center gap-2">
                {/* Hour Wheel */}
                <div className="flex-1">
                    <div className="text-[10px] text-neutral-600 uppercase tracking-wide text-center mb-2">Hour</div>
                    <div className="relative h-32 overflow-hidden">
                        <div className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-neutral-900 to-transparent z-10 pointer-events-none" />
                        <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-neutral-900 to-transparent z-10 pointer-events-none" />
                        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-10 bg-purple-500/10 border-y border-purple-500/20 z-0" />
                        <div
                            ref={hourScrollRef}
                            onScroll={handleHourScroll}
                            className="h-full overflow-y-auto scrollbar-hide snap-y snap-mandatory"
                            style={{ scrollbarWidth: 'none' }}
                        >
                            <div className="py-11">
                                {hours.map((h) => (
                                    <div
                                        key={h}
                                        className={`w-full h-10 flex items-center justify-center snap-center transition-all ${h === hour
                                            ? 'text-white text-xl font-bold'
                                            : 'text-neutral-500 text-sm'
                                            }`}
                                    >
                                        {h.toString().padStart(2, '0')}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="text-2xl text-purple-400 font-bold">:</div>

                {/* Minute Wheel */}
                <div className="flex-1">
                    <div className="text-[10px] text-neutral-600 uppercase tracking-wide text-center mb-2">Min</div>
                    <div className="relative h-32 overflow-hidden">
                        <div className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-neutral-900 to-transparent z-10 pointer-events-none" />
                        <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-neutral-900 to-transparent z-10 pointer-events-none" />
                        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-10 bg-purple-500/10 border-y border-purple-500/20 z-0" />
                        <div
                            ref={minuteScrollRef}
                            onScroll={handleMinuteScroll}
                            className="h-full overflow-y-auto scrollbar-hide snap-y snap-mandatory"
                            style={{ scrollbarWidth: 'none' }}
                        >
                            <div className="py-11">
                                {minutes.map((m) => (
                                    <div
                                        key={m}
                                        className={`w-full h-10 flex items-center justify-center snap-center transition-all ${m === minute
                                            ? 'text-white text-xl font-bold'
                                            : 'text-neutral-500 text-sm'
                                            }`}
                                    >
                                        {m.toString().padStart(2, '0')}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Current Time Display */}
            <div className="mt-3 pt-3 border-t border-white/5 text-center">
                <span className="text-2xl font-bold text-white tabular-nums">{value}</span>
                <span className="text-xs text-neutral-500 ml-2">
                    {hour < 12 ? 'AM' : 'PM'}
                </span>
            </div>
        </div>
    );
}

// Execution Node Preview with animations
function ExecutionNodePreview({
    nodes,
    progress
}: {
    nodes: { id: string; type: string; data?: { label?: string } }[];
    progress: ExecutionProgress | null;
}) {
    if (!nodes || nodes.length === 0) {
        return (
            <div className="text-center py-4 text-neutral-500 text-sm">
                No nodes to display
            </div>
        );
    }

    const getNodeStatus = (nodeId: string) => {
        if (!progress) return 'pending';
        if (progress.currentNode === nodeId) return 'running';
        if (progress.completedNodes?.includes(nodeId)) {
            const result = progress.nodeResults?.[nodeId];
            return result?.success === false ? 'error' : 'completed';
        }
        return 'pending';
    };

    const getNodeColor = (status: string) => {
        switch (status) {
            case 'running': return 'border-purple-500 bg-purple-500/20';
            case 'completed': return 'border-green-500 bg-green-500/10';
            case 'error': return 'border-red-500 bg-red-500/10';
            default: return 'border-neutral-700 bg-neutral-800/50';
        }
    };

    const getNodeIcon = (type: string) => {
        switch (type) {
            case 'ai-text': return 'ðŸ¤–';
            case 'ai-image': return 'ðŸŽ¨';
            case 'text-input': return 'ðŸ“';
            case 'list-picker': return 'ðŸ“‹';
            case 'telegram': return 'ðŸ“±';
            case 'image-set': return 'ðŸ–¼ï¸';
            default: return 'âš¡';
        }
    };

    return (
        <div className="space-y-2">
            <div className="text-xs text-neutral-500 uppercase tracking-wide mb-3">
                Execution Progress ({progress?.completedNodes?.length || 0}/{nodes.length})
            </div>
            <div className="space-y-1.5">
                {nodes.map((node, index) => {
                    const status = getNodeStatus(node.id);
                    const result = progress?.nodeResults?.[node.id];

                    return (
                        <div
                            key={node.id}
                            className={`relative flex items-center gap-3 p-2.5 rounded-lg border transition-all ${getNodeColor(status)} ${status === 'running' ? 'animate-pulse shadow-lg shadow-purple-500/20' : ''
                                }`}
                        >
                            {/* Node number */}
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${status === 'completed' ? 'bg-green-500 text-white' :
                                status === 'error' ? 'bg-red-500 text-white' :
                                    status === 'running' ? 'bg-purple-500 text-white' :
                                        'bg-neutral-700 text-neutral-400'
                                }`}>
                                {status === 'completed' ? <Check className="w-3 h-3" /> :
                                    status === 'error' ? <X className="w-3 h-3" /> :
                                        status === 'running' ? <Loader2 className="w-3 h-3 animate-spin" /> :
                                            index + 1}
                            </div>

                            {/* Node info */}
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm">{getNodeIcon(node.type)}</span>
                                    <span className="text-sm font-medium text-white truncate">
                                        {node.data?.label || node.type}
                                    </span>
                                </div>
                                {result?.outputPreview && (
                                    <p className="text-[10px] text-neutral-500 truncate mt-0.5">
                                        {result.outputPreview}...
                                    </p>
                                )}
                                {result?.error && (
                                    <p className="text-[10px] text-red-400 truncate mt-0.5">
                                        {result.error}
                                    </p>
                                )}
                            </div>

                            {/* Status indicator */}
                            <div className={`w-2 h-2 rounded-full ${status === 'completed' ? 'bg-green-500' :
                                status === 'error' ? 'bg-red-500' :
                                    status === 'running' ? 'bg-purple-500 animate-pulse' :
                                        'bg-neutral-600'
                                }`} />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

// List Picker Editor Component
function ListPickerEditor({
    nodeId,
    label,
    items,
    pickCount,
    selectionMode,
    onChange,
    onSettingsChange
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
                <span className="text-lg">ðŸ“‹</span>
                <span className="text-sm font-medium text-white">{label || 'List Picker'}</span>
                <span className="text-xs text-neutral-500">({items.length} items)</span>
                <div className="flex-1" />
                <button
                    onClick={() => setShowCsvInput(!showCsvInput)}
                    className="text-[10px] px-2 py-1 bg-neutral-900 hover:bg-neutral-800 border border-white/10 rounded text-neutral-400 hover:text-white transition-colors"
                >
                    CSV Import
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

            {/* CSV Import Panel */}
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
                            Import {csvText.split(/[,\n]/).filter(s => s.trim()).length} Items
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
    onSettingsChange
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
                <span className="text-lg">ðŸ–¼ï¸</span>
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

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto mb-3">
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

// Schedule Item with Countdown Tooltip
function ScheduleItemWithTooltip({ schedule, onDelete, onPreview, getStatusColor }: {
    schedule: ScheduledItem;
    onDelete: (id: string) => void;
    onPreview: (schedule: ScheduledItem) => void;
    getStatusColor: (status: string) => string;
}) {
    const [isHovered, setIsHovered] = useState(false);
    const countdown = useCountdown(isHovered ? new Date(schedule.scheduledAt) : null);

    return (
        <div
            className="group relative flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-neutral-800/80 border border-white/5 cursor-pointer hover:bg-neutral-700/80 transition-colors"
            onClick={async (e) => {
                e.stopPropagation();
                onPreview(schedule);
                // Fetch full details if needed (since ScheduleItemWithTooltip is used in calendar)
                // Note: The onPreview prop passed here is setPreviewSchedule state setter directly in some contexts, but
                // in the calendar usage it receives setPreviewSchedule. We can't easily inject the async fetch here without changing the prop signature
                // or the parent's handler. Let's update the parent loop where this is used.
            }}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
        >
            <span className={`w-1.5 h-1.5 rounded-full ${getStatusColor(schedule.status)}`} />
            <span className="truncate flex-1 text-neutral-300">{schedule.workflowName}</span>
            <button onClick={(e) => { e.stopPropagation(); onDelete(schedule.id); }} className="opacity-0 group-hover:opacity-100 hover:text-red-400 p-0.5">
                <X className="w-2.5 h-2.5" />
            </button>

            {/* Countdown Tooltip */}
            {isHovered && countdown && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1.5 bg-neutral-800 border border-white/10 rounded-lg shadow-xl z-50 whitespace-nowrap animate-in fade-in slide-in-from-bottom-1 duration-150">
                    <div className="flex items-center gap-1.5">
                        <Timer className="w-3 h-3 text-purple-400" />
                        <span className="text-xs font-medium text-white">{countdown}</span>
                    </div>
                    <div className="text-[10px] text-neutral-500 mt-0.5">
                        {new Date(schedule.scheduledAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    {/* Tooltip Arrow */}
                    <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-neutral-800" />
                </div>
            )}
        </div>
    );
}

// Schedule Panel Item with expandable info
function SchedulePanelItem({
    schedule,
    onPreview,
    onRun
}: {
    schedule: ScheduledItem;
    onPreview: (s: ScheduledItem) => void;
    onRun?: (s: ScheduledItem) => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const countdown = useCountdown(schedule.status === 'pending' ? new Date(schedule.scheduledAt) : null);
    const isOverdue = schedule.status === 'pending' && new Date(schedule.scheduledAt) <= new Date();

    const getStatusInfo = (status: string) => {
        switch (status) {
            case 'completed': return { color: 'bg-green-500', label: 'Completed', icon: <Check className="w-3 h-3" /> };
            case 'failed': return { color: 'bg-red-500', label: 'Failed', icon: <AlertCircle className="w-3 h-3" /> };
            case 'running': return { color: 'bg-blue-500 animate-pulse', label: 'Running', icon: <Loader2 className="w-3 h-3 animate-spin" /> };
            default: return { color: 'bg-purple-500', label: 'Pending', icon: <Clock className="w-3 h-3" /> };
        }
    };

    const statusInfo = getStatusInfo(schedule.status);

    return (
        <div
            className={`relative overflow-hidden rounded-xl border transition-all duration-300 ${schedule.status === 'running'
                ? 'bg-blue-500/5 border-blue-500/30 shadow-lg shadow-blue-500/10'
                : isOverdue
                    ? 'bg-orange-500/5 border-orange-500/30'
                    : 'bg-neutral-900/50 border-white/5 hover:border-white/10'
                }`}
        >
            {/* Running animation overlay */}
            {schedule.status === 'running' && (
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-500/5 to-transparent animate-shimmer" />
            )}

            <div
                className="relative p-4 cursor-pointer"
                onClick={() => onPreview(schedule)}
            >
                <div className="flex items-start gap-3">
                    {/* Status Indicator */}
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${statusInfo.color.replace('bg-', 'bg-').replace('-500', '-500/20')}`}>
                        <div className={statusInfo.color.replace('bg-', 'text-')}>
                            {statusInfo.icon}
                        </div>
                    </div>

                    {/* Main Info */}
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                            <h4 className="text-sm font-semibold text-white truncate">{schedule.workflowName}</h4>
                            {schedule.workflowType === 'visual' && (
                                <span className="text-[10px] px-1.5 py-0.5 bg-blue-500/10 text-blue-400 rounded">Builder</span>
                            )}
                        </div>
                        <div className="flex items-center gap-3 mt-1">
                            <span className="text-xs text-neutral-500">
                                {new Date(schedule.scheduledAt).toLocaleString('en-US', {
                                    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                                })}
                            </span>
                            {schedule.status === 'pending' && countdown && (
                                <span className={`text-xs font-medium ${isOverdue ? 'text-orange-400' : 'text-purple-400'}`}>
                                    {isOverdue ? 'Starting...' : countdown}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Status Badge */}
                    <div className={`px-2.5 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 ${statusInfo.color.replace('bg-', 'bg-').replace('-500', '-500/20')
                        } ${statusInfo.color.replace('bg-', 'text-')}`}>
                        {statusInfo.icon}
                        {statusInfo.label}
                    </div>
                </div>

                {/* Execution Progress (if running) */}
                {schedule.status === 'running' && schedule.executionProgress && (
                    <div className="mt-3 pt-3 border-t border-white/5">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-[10px] text-neutral-500 uppercase tracking-wide">
                                Node {(schedule.executionProgress.completedNodes?.length || 0) + 1} Running
                            </span>
                            <span className="text-xs text-blue-400 font-medium">
                                {schedule.executionProgress.completedNodes?.length || 0} completed
                            </span>
                        </div>
                        <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-500"
                                style={{ width: `${Math.max(10, ((schedule.executionProgress.completedNodes?.length || 0) / 5) * 100)}% ` }}
                            />
                        </div>
                    </div>
                )}

                {/* Expand/Collapse */}
                <button
                    onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
                    className="absolute bottom-2 right-2 p-1 hover:bg-white/5 rounded transition-colors"
                >
                    <ChevronRight className={`w-4 h-4 text-neutral-500 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                </button>
            </div>

            {/* Expanded Info */}
            {expanded && (
                <div className="px-4 pb-4 pt-0 border-t border-white/5 space-y-3 animate-in slide-in-from-top-2 duration-200">
                    {/* Form Data */}
                    {Object.keys(schedule.formData || {}).length > 0 && (
                        <div>
                            <p className="text-[10px] text-neutral-500 uppercase tracking-wide mb-2">Input Data</p>
                            <div className="space-y-1">
                                {Object.entries(schedule.formData).slice(0, 3).map(([key, value]) => (
                                    <div key={key} className="flex items-center justify-between text-xs">
                                        <span className="text-neutral-500 capitalize">{key.replace(/_/g, ' ').substring(0, 20)}</span>
                                        <span className="text-neutral-300 truncate max-w-[150px]">
                                            {typeof value === 'string' && value.startsWith('data:') ? '(Image)' : String(value).substring(0, 30)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Quick Actions */}
                    <div className="flex gap-2 pt-2">
                        {schedule.status === 'pending' && schedule.workflowType === 'visual' && onRun && (
                            <button
                                onClick={(e) => { e.stopPropagation(); onRun(schedule); }}
                                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-white text-xs font-medium transition-colors"
                            >
                                <Play className="w-3 h-3" /> Run Now
                            </button>
                        )}
                        <button
                            onClick={(e) => { e.stopPropagation(); onPreview(schedule); }}
                            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-white text-xs font-medium transition-colors"
                        >
                            <Eye className="w-3 h-3" /> Details
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

export default function ScheduledWorkflowsPage() {
    const scheduledFeature = useFeature('scheduledWorkflows');
    const [currentDate, setCurrentDate] = useState(new Date());
    const [schedules, setSchedules] = useState<ScheduledItem[]>([]);
    const [personalWorkflows, setPersonalWorkflows] = useState<VisualWorkflow[]>([]);
    const [publicWorkflows, setPublicWorkflows] = useState<VisualWorkflow[]>([]);
    const [loading, setLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [modalStep, setModalStep] = useState<ModalStep>('select');
    const [workflowTab, setWorkflowTab] = useState<WorkflowTab>('templates');
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [selectedTime, setSelectedTime] = useState('12:00');
    const [repeatCount, setRepeatCount] = useState(1);
    const [scheduleFrequency, setScheduleFrequency] = useState<'once' | 'daily' | 'weekly' | 'monthly'>('once');
    const [frequencyEndDate, setFrequencyEndDate] = useState<Date | null>(null);
    const [selectedWorkflow, setSelectedWorkflow] = useState<UnifiedWorkflow | null>(null);
    const [formData, setFormData] = useState<Record<string, any>>({});
    const [saving, setSaving] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedWorkflowCost, setSelectedWorkflowCost] = useState<number>(0);

    // Preview state
    const [previewSchedule, setPreviewSchedule] = useState<ScheduledItem | null>(null);
    const [previewNodes, setPreviewNodes] = useState<{ id: string; type: string; data?: { label?: string } }[]>([]);
    const [isRunning, setIsRunning] = useState(false);

    // Load data function - defined early so useEffects can reference it
    const loadData = useCallback(async () => {
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        const startDate = new Date(year, month, 1);
        const endDate = new Date(year, month + 1, 0, 23, 59, 59);

        try {
            const [schedulesData, personalData, publicData] = await Promise.all([
                getScheduledWorkflowsByRange(startDate, endDate),
                getUserVisualWorkflows(),
                getPublicVisualWorkflows(),
            ]);
            setSchedules(schedulesData as ScheduledItem[]);
            setPersonalWorkflows(personalData as VisualWorkflow[]);
            setPublicWorkflows(publicData as VisualWorkflow[]);
        } catch (error) {
            console.error('Error loading data:', error);
        } finally {
            setLoading(false);
        }
    }, [currentDate]);

    // Enhanced polling for real-time execution status
    useEffect(() => {
        if (!previewSchedule) {
            setPreviewNodes([]);
            return;
        }

        // Fetch workflow nodes if it's a visual workflow
        const fetchNodes = async () => {
            if (previewSchedule.workflowType === 'visual') {
                const workflow = await getVisualWorkflowById(previewSchedule.workflowId);
                if (workflow?.nodes) {
                    setPreviewNodes(workflow.nodes as any);
                }
            }
        };
        fetchNodes();

        // Poll for status updates when running (faster for real-time)
        if (previewSchedule.status === 'running') {
            setIsRunning(true);
            const interval = setInterval(async () => {
                const updated = await getScheduledWorkflowById(previewSchedule.id);
                if (updated) {
                    setPreviewSchedule(updated as ScheduledItem);
                    if (updated.status !== 'running') {
                        setIsRunning(false);
                        clearInterval(interval);
                        // Also refresh the main schedule list
                        loadData();
                    }
                }
            }, 500); // Faster polling for real-time updates
            return () => clearInterval(interval);
        } else {
            setIsRunning(false);
        }
    }, [previewSchedule?.id, previewSchedule?.status]);

    // Auto-trigger due workflows (with tracking to prevent re-triggers)
    const triggeredSchedulesRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        const checkAndTriggerDue = async () => {
            const now = new Date();
            const dueSchedules = schedules.filter(s =>
                s.status === 'pending' &&
                s.workflowType === 'visual' &&
                new Date(s.scheduledAt) <= now &&
                !triggeredSchedulesRef.current.has(s.id) // Skip already triggered
            );

            for (const schedule of dueSchedules) {
                // Mark as triggered immediately to prevent re-trigger
                triggeredSchedulesRef.current.add(schedule.id);

                try {
                    // Mark as running in database
                    await runScheduledWorkflowNow(schedule.id);
                    // Execute in background (don't await - fire and forget)
                    executeVisualWorkflowWithProgress(schedule.workflowId, schedule.id);
                    // If this schedule is currently being previewed, update it
                    if (previewSchedule?.id === schedule.id) {
                        const updated = await getScheduledWorkflowById(schedule.id);
                        if (updated) setPreviewSchedule(updated as ScheduledItem);
                    }
                } catch (error) {
                    console.error('Error auto-triggering workflow:', error);
                    // Remove from triggered set so it can retry
                    triggeredSchedulesRef.current.delete(schedule.id);
                }
            }
            // Refresh schedules if any were triggered
            if (dueSchedules.length > 0) {
                loadData();
            }
        };

        // Check every second for due workflows
        const interval = setInterval(checkAndTriggerDue, 1000);
        // Also check immediately
        checkAndTriggerDue();

        return () => clearInterval(interval);
    }, [schedules, previewSchedule?.id]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // Refresh only schedules (for real-time status updates)
    const refreshSchedules = useCallback(async () => {
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        const startDate = new Date(year, month, 1);
        const endDate = new Date(year, month + 1, 0, 23, 59, 59);

        try {
            const schedulesData = await getScheduledWorkflowsByRange(startDate, endDate);
            setSchedules(schedulesData as ScheduledItem[]);

            // Update preview if open
            if (previewSchedule) {
                const updated = (schedulesData as ScheduledItem[]).find(s => s.id === previewSchedule.id);
                if (updated) setPreviewSchedule(updated);
            }
        } catch (error) {
            console.error('Error refreshing schedules:', error);
        }
    }, [currentDate, previewSchedule]);

    // Polling effect - refresh every 5 seconds for real-time status updates
    useEffect(() => {
        const interval = setInterval(() => {
            refreshSchedules();
        }, 5000); // Poll every 5 seconds

        return () => clearInterval(interval);
    }, [refreshSchedules]);

    const displayedWorkflows = useMemo(() => {
        let source: UnifiedWorkflow[] = [];
        // 'templates' tab now serves Public Visual Workflows
        if (workflowTab === 'templates') {
            source = publicWorkflows.map(w => ({ ...w, type: 'visual' as const, inputs: [] }));
        } else if (workflowTab === 'personal') {
            source = personalWorkflows.map(w => ({ ...w, type: 'visual' as const, inputs: [] }));
        }
        if (!searchQuery) return source;
        return source.filter(w => w.name.toLowerCase().includes(searchQuery.toLowerCase()) || w.description?.toLowerCase().includes(searchQuery.toLowerCase()));
    }, [workflowTab, personalWorkflows, publicWorkflows, searchQuery]);

    const getDaysInMonth = () => {
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const days: (number | null)[] = [];
        for (let i = 0; i < firstDay; i++) days.push(null);
        for (let i = 1; i <= daysInMonth; i++) days.push(i);
        return days;
    };

    const getSchedulesForDay = (day: number) => {
        return schedules.filter(s => {
            const schedDate = new Date(s.scheduledAt);
            return schedDate.getDate() === day && schedDate.getMonth() === currentDate.getMonth() && schedDate.getFullYear() === currentDate.getFullYear();
        });
    };

    const handleDayClick = (day: number) => {
        const date = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
        setSelectedDate(date);
        setSelectedTime('12:00');
        setSelectedWorkflow(null);
        setFormData({});
        setSearchQuery('');
        setWorkflowTab('templates');
        setModalStep('select');
        setShowModal(true);
    };

    const handleWorkflowSelect = async (wf: UnifiedWorkflow) => {
        setSelectedWorkflow(wf);
        setFormData({});
        setModalStep('configure');
        setSelectedWorkflowCost(0); // Reset

        if (wf.type === 'visual') {
            try {
                const fullWf = await getVisualWorkflowById(wf.id);
                if (fullWf) {
                    const costNodes = (fullWf.nodes as any[]).map(n => ({
                        id: n.id,
                        type: n.type || 'default',
                        data: n.data
                    }));
                    const costEdges = (fullWf.connections as any[] || []).map((e: any) => ({
                        source: e.sourceId,
                        target: e.targetId
                    }));
                    const result = await calculateWorkflowCost(costNodes, costEdges);
                    setSelectedWorkflowCost(result.totalCost);
                }
            } catch (e) {
                console.error("Cost calculation failed", e);
            }
        }
    };

    const handleSchedule = async () => {
        if (!selectedDate || !selectedWorkflow) return;
        // Scheduling is a plan feature — prompt to upgrade when locked.
        if (!scheduledFeature.requireFeature()) return;
        setSaving(true);
        try {
            const [hours, minutes] = selectedTime.split(':').map(Number);
            const baseDate = new Date(selectedDate);
            baseDate.setHours(hours, minutes, 0, 0);

            // Generate schedule dates based on frequency
            const scheduleDates: Date[] = [];

            if (scheduleFrequency === 'once') {
                scheduleDates.push(baseDate);
            } else if (frequencyEndDate) {
                let currentDate = new Date(baseDate);
                const endDate = new Date(frequencyEndDate);
                endDate.setHours(23, 59, 59, 999); // End of day

                while (currentDate <= endDate) {
                    scheduleDates.push(new Date(currentDate));

                    // Advance to next date based on frequency
                    if (scheduleFrequency === 'daily') {
                        currentDate.setDate(currentDate.getDate() + 1);
                    } else if (scheduleFrequency === 'weekly') {
                        currentDate.setDate(currentDate.getDate() + 7);
                    } else if (scheduleFrequency === 'monthly') {
                        currentDate.setMonth(currentDate.getMonth() + 1);
                    }
                }
            } else {
                // No end date selected, just schedule once
                scheduleDates.push(baseDate);
            }

            // Schedule for each date
            for (const scheduledAt of scheduleDates) {
                await scheduleWorkflow({
                    workflowId: selectedWorkflow.id,
                    workflowName: selectedWorkflow.name,
                    workflowType: selectedWorkflow.type,
                    formData,
                    scheduledAt,
                    repeatCount: scheduleFrequency === 'once' ? repeatCount : 1, // Only use repeatCount for 'once'
                });
            }

            await loadData();
            setShowModal(false);
            // Reset frequency settings
            setScheduleFrequency('once');
            setFrequencyEndDate(null);
        } catch (error) {
            console.error('Error scheduling:', error);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Cancel this scheduled workflow?')) return;
        try {
            await deleteScheduledWorkflow(id);
            await loadData();
            if (previewSchedule?.id === id) setPreviewSchedule(null);
        } catch (error) {
            console.error('Error deleting:', error);
        }
    };

    const handleFileChange = async (fieldName: string, file: File) => {
        const reader = new FileReader();
        reader.onloadend = () => { setFormData({ ...formData, [fieldName]: reader.result }); };
        reader.readAsDataURL(file);
    };

    const prevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1));
    const nextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1));

    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'completed': return 'bg-green-500';
            case 'failed': return 'bg-red-500';
            case 'running': return 'bg-blue-500';
            default: return 'bg-purple-500';
        }
    };

    const getStatusLabel = (status: string) => {
        switch (status) {
            case 'completed': return 'Completed';
            case 'failed': return 'Failed';
            case 'running': return 'Running';
            default: return 'Pending';
        }
    };

    if (loading) {
        return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 text-purple-400 animate-spin" /></div>;
    }

    return (
        <div className="h-full flex flex-col overflow-hidden">
            {/* Header */}
            <div className="shrink-0 p-6 border-b border-white/10 flex items-center justify-between min-h-[80px]">
                <div>
                    {/* Title removed to avoid duplication with Studio layout */}
                </div>
                {(schedules.some(s => s.status === 'running' || s.status === 'pending')) && (
                    <button
                        onClick={async () => {
                            if (confirm('This will stop all running and pending workflows. Continue?')) {
                                try {
                                    triggeredSchedulesRef.current.clear();
                                    await forceStopAllWorkflows();
                                    loadData();
                                } catch (error) {
                                    console.error('Error stopping workflows:', error);
                                }
                            }
                        }}
                        className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 rounded-lg text-red-400 text-sm font-medium flex items-center gap-2 transition-colors"
                    >
                        <X className="w-4 h-4" />
                        Force Stop All
                    </button>
                )}
            </div>

            {/* Main Content - Calendar + Panels Side by Side */}
            <div className="flex-1 overflow-y-auto p-6">
                <div className="max-w-7xl mx-auto flex flex-col xl:flex-row gap-6">
                    {/* Calendar Section */}
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-6">
                            <button onClick={prevMonth} className="p-2 hover:bg-black/40 rounded-lg transition-colors"><ChevronLeft className="w-5 h-5 text-neutral-400" /></button>
                            <h2 className="text-xl font-bold text-white shadow-black/50 drop-shadow-md">{monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}</h2>
                            <button onClick={nextMonth} className="p-2 hover:bg-black/40 rounded-lg transition-colors"><ChevronRight className="w-5 h-5 text-neutral-400" /></button>
                        </div>

                        <div className="bg-neutral-950/80 backdrop-blur-md border border-white/10 rounded-xl overflow-hidden shadow-2xl">
                            <div className="grid grid-cols-7 border-b border-white/5 bg-black/20">
                                {dayNames.map(day => (<div key={day} className="p-3 text-center text-xs font-medium text-neutral-400">{day}</div>))}
                            </div>
                            <div className="grid grid-cols-7">
                                {getDaysInMonth().map((day, idx) => {
                                    const daySchedules = day ? getSchedulesForDay(day) : [];
                                    const isToday = day === new Date().getDate() && currentDate.getMonth() === new Date().getMonth() && currentDate.getFullYear() === new Date().getFullYear();
                                    return (
                                        <div key={idx} onClick={() => day && handleDayClick(day)} className={`min-h-[90px] p-2 border-b border-r border-white/5 cursor-pointer transition-colors ${day ? 'hover:bg-white/5' : ''} ${isToday ? 'bg-purple-500/10' : ''}`}>
                                            {day && (
                                                <>
                                                    <div className={`text-xs mb-1.5 ${isToday ? 'text-purple-400 font-bold' : 'text-neutral-500'}`}>{day}</div>
                                                    <div className="space-y-1">
                                                        {daySchedules.slice(0, 2).map(s => (
                                                            <ScheduleItemWithTooltip
                                                                key={s.id}
                                                                schedule={s}
                                                                onDelete={handleDelete}
                                                                onPreview={async (s) => {
                                                                    setPreviewSchedule(s);
                                                                    try {
                                                                        const full = await getScheduledWorkflowById(s.id);
                                                                        if (full) setPreviewSchedule(full as ScheduledItem);
                                                                    } catch (e) {
                                                                        console.error("Failed to load full schedule details", e);
                                                                    }
                                                                }}
                                                                getStatusColor={getStatusColor}
                                                            />
                                                        ))}
                                                        {daySchedules.length > 2 && (
                                                            <div className="text-[9px] text-neutral-500 px-1">+{daySchedules.length - 2} more</div>
                                                        )}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="mt-4 flex items-center gap-4 text-xs text-neutral-300 font-medium bg-black/40 p-2 rounded-lg inline-flex backdrop-blur-sm border border-white/5">
                            <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-purple-500" /> Pending</div>
                            <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-500" /> Running</div>
                            <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-green-500" /> Done</div>
                            <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-500" /> Failed</div>
                        </div>
                    </div>

                    {/* Schedule Panels - Right Side on Desktop */}
                    <div className="xl:w-96 shrink-0 space-y-4">
                        {/* Running & Upcoming Panel */}
                        <div className="bg-neutral-950/80 backdrop-blur-md border border-white/10 rounded-2xl p-4 shadow-xl">
                            <div className="flex items-center gap-2 mb-3">
                                <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center">
                                    <Clock className="w-4 h-4 text-purple-400" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-bold text-white">Upcoming & Running</h3>
                                    <p className="text-[10px] text-neutral-400">
                                        {schedules.filter(s => s.status === 'running').length} running, {schedules.filter(s => s.status === 'pending').length} pending
                                    </p>
                                </div>
                            </div>
                            <div className="space-y-2 max-h-[250px] overflow-y-auto custom-scrollbar">
                                {schedules
                                    .filter(s => s.status === 'running' || s.status === 'pending')
                                    .sort((a, b) => {
                                        // Running first, then by scheduled time
                                        if (a.status === 'running' && b.status !== 'running') return -1;
                                        if (b.status === 'running' && a.status !== 'running') return 1;
                                        return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
                                    })
                                    .slice(0, 5)
                                    .map(s => (
                                        <SchedulePanelItem
                                            key={s.id}
                                            schedule={s}
                                            onPreview={async (s) => {
                                                // Set partial data first for immediate feedback
                                                setPreviewSchedule(s);
                                                // Fetch full data (including executionProgress)
                                                try {
                                                    const full = await getScheduledWorkflowById(s.id);
                                                    if (full) setPreviewSchedule(full as ScheduledItem);
                                                } catch (e) {
                                                    console.error("Failed to load full schedule details", e);
                                                }
                                            }}
                                            onRun={async (sched) => {
                                                try {
                                                    await runScheduledWorkflowNow(sched.id);
                                                    executeVisualWorkflowWithProgress(sched.workflowId, sched.id);
                                                    loadData();
                                                } catch (error) {
                                                    console.error('Error running:', error);
                                                }
                                            }}
                                        />
                                    ))
                                }
                                {schedules.filter(s => s.status === 'running' || s.status === 'pending').length === 0 && (
                                    <div className="text-center py-6 text-neutral-500 text-xs">
                                        No upcoming workflows
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Completed Panel */}
                        <div className="bg-neutral-950/80 backdrop-blur-md border border-white/10 rounded-2xl p-4 shadow-xl">
                            <div className="flex items-center gap-2 mb-3">
                                <div className="w-8 h-8 rounded-lg bg-green-500/10 flex items-center justify-center">
                                    <Check className="w-4 h-4 text-green-400" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-bold text-white">Recently Completed</h3>
                                    <p className="text-[10px] text-neutral-500">
                                        {schedules.filter(s => s.status === 'completed').length} completed, {schedules.filter(s => s.status === 'failed').length} failed
                                    </p>
                                </div>
                            </div>
                            <div className="space-y-2 max-h-[250px] overflow-y-auto">
                                {schedules
                                    .filter(s => s.status === 'completed' || s.status === 'failed')
                                    .sort((a, b) => new Date(b.executedAt || b.scheduledAt).getTime() - new Date(a.executedAt || a.scheduledAt).getTime())
                                    .slice(0, 5)
                                    .map(s => (
                                        <SchedulePanelItem
                                            key={s.id}
                                            schedule={s}
                                            onPreview={async (s) => {
                                                setPreviewSchedule(s);
                                                try {
                                                    const full = await getScheduledWorkflowById(s.id);
                                                    if (full) setPreviewSchedule(full as ScheduledItem);
                                                } catch (e) {
                                                    console.error("Failed to load full schedule details", e);
                                                }
                                            }}
                                        />
                                    ))
                                }
                                {schedules.filter(s => s.status === 'completed' || s.status === 'failed').length === 0 && (
                                    <div className="text-center py-6 text-neutral-600 text-xs">
                                        No completed workflows yet
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Preview Modal */}
            {previewSchedule && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-neutral-900 border border-white/10 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
                        <div className="p-5 border-b border-white/5 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${getStatusColor(previewSchedule.status).replace('bg-', 'bg-').replace('-500', '-500/20')}`}>
                                    <Eye className={`w-5 h-5 ${getStatusColor(previewSchedule.status).replace('bg-', 'text-')}`} />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white">{previewSchedule.workflowName}</h3>
                                    <p className="text-xs text-neutral-500">{getStatusLabel(previewSchedule.status)}</p>
                                </div>
                            </div>
                            <button onClick={() => setPreviewSchedule(null)} className="p-1.5 hover:bg-white/10 rounded-lg transition-colors">
                                <X className="w-4 h-4 text-neutral-400" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            {/* Countdown Display */}
                            <CountdownDisplay targetDate={new Date(previewSchedule.scheduledAt)} />

                            {/* Schedule Details */}
                            <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4 space-y-3">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-neutral-500">Scheduled For</span>
                                    <span className="text-white font-medium">
                                        {new Date(previewSchedule.scheduledAt).toLocaleString('en-US', {
                                            weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                                        })}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-neutral-500">Status</span>
                                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${getStatusColor(previewSchedule.status).replace('bg-', 'bg-').replace('-500', '-500/20')} ${getStatusColor(previewSchedule.status).replace('bg-', 'text-')}`}>
                                        {getStatusLabel(previewSchedule.status)}
                                    </span>
                                </div>
                                {previewSchedule.workflowType && (
                                    <div className="flex items-center justify-between text-sm">
                                        <span className="text-neutral-500">Type</span>
                                        <span className="text-neutral-300 capitalize">{previewSchedule.workflowType}</span>
                                    </div>
                                )}
                            </div>

                            {/* Execution Progress for Visual Workflows */}
                            {previewSchedule.workflowType === 'visual' && previewNodes.length > 0 && (
                                <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
                                    <ExecutionNodePreview
                                        nodes={previewNodes}
                                        progress={previewSchedule.executionProgress || null}
                                    />
                                </div>
                            )}

                            {/* Form Data Preview */}
                            {Object.keys(previewSchedule.formData || {}).length > 0 && (
                                <div className="bg-neutral-800/30 border border-white/5 rounded-xl p-4">
                                    <p className="text-xs text-neutral-500 uppercase tracking-wide mb-2">Input Data</p>
                                    <div className="space-y-2">
                                        {Object.entries(previewSchedule.formData).map(([key, value]) => (
                                            <div key={key} className="flex items-start justify-between gap-4 text-sm">
                                                <span className="text-neutral-500 capitalize">{key.replace(/_/g, ' ')}</span>
                                                <span className="text-neutral-300 text-right truncate max-w-[200px]">
                                                    {typeof value === 'string' && value.startsWith('data:') ? '(Image)' : String(value)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="p-4 border-t border-white/5 flex gap-2">
                            {/* Run Now button for pending visual workflows */}
                            {previewSchedule.status === 'pending' && previewSchedule.workflowType === 'visual' && (
                                <button
                                    onClick={async () => {
                                        try {
                                            await runScheduledWorkflowNow(previewSchedule.id);
                                            // Start execution in background
                                            executeVisualWorkflowWithProgress(previewSchedule.workflowId, previewSchedule.id);
                                            // Refresh to show running status
                                            const updated = await getScheduledWorkflowById(previewSchedule.id);
                                            if (updated) setPreviewSchedule(updated as ScheduledItem);
                                        } catch (error) {
                                            console.error('Error running workflow:', error);
                                        }
                                    }}
                                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-xl text-white text-sm font-bold transition-colors"
                                >
                                    <Play className="w-4 h-4" /> Run Now
                                </button>
                            )}
                            <button
                                onClick={() => { handleDelete(previewSchedule.id); }}
                                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded-xl text-red-400 text-sm font-medium transition-colors"
                            >
                                <Trash2 className="w-4 h-4" /> Cancel
                            </button>
                            <button
                                onClick={() => setPreviewSchedule(null)}
                                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-xl text-white text-sm font-medium transition-colors"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Schedule Modal */}
            {showModal && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-neutral-900 border border-white/10 rounded-2xl w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl">
                        <div className="p-5 border-b border-white/5 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3">
                                {modalStep === 'configure' && (
                                    <button onClick={() => setModalStep('select')} className="p-1.5 hover:bg-white/10 rounded-lg transition-colors">
                                        <ArrowLeft className="w-4 h-4 text-neutral-400" />
                                    </button>
                                )}
                                <div>
                                    <h3 className="text-base font-bold text-white">{modalStep === 'select' ? 'Select Workflow' : selectedWorkflow?.name}</h3>
                                    <p className="text-xs text-neutral-500 mt-0.5">
                                        {selectedDate?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                    </p>
                                </div>
                            </div>
                            <button onClick={() => setShowModal(false)} className="p-1.5 hover:bg-white/10 rounded-lg transition-colors"><X className="w-4 h-4 text-neutral-400" /></button>
                        </div>

                        {modalStep === 'select' && (
                            <div className="flex-1 overflow-hidden flex flex-col">
                                <div className="px-4 pt-4 pb-2 shrink-0">
                                    <div className="p-1 bg-neutral-800/50 rounded-lg border border-white/5 flex gap-0.5">
                                        <button onClick={() => setWorkflowTab('templates')} className={`flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${workflowTab === 'templates' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}><LayoutTemplate className="w-3 h-3" /> Templates</button>
                                        <button onClick={() => setWorkflowTab('personal')} className={`flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${workflowTab === 'personal' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}><FolderOpen className="w-3 h-3" /> My Workflows</button>
                                    </div>
                                </div>
                                <div className="px-4 pb-3 shrink-0">
                                    <div className="relative">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-600" />
                                        <input type="text" placeholder="Search workflows..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full bg-neutral-800/50 border border-white/5 rounded-lg py-2 pl-9 pr-3 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-white/20" />
                                    </div>
                                </div>
                                <div className="flex-1 overflow-y-auto px-4 pb-4">
                                    {displayedWorkflows.length === 0 ? (
                                        <div className="text-center py-12 text-neutral-600 text-sm">{workflowTab === 'personal' ? 'No personal workflows. Create one in the Builder!' : 'No workflows available.'}</div>
                                    ) : (
                                        <div className="grid grid-cols-2 gap-2">
                                            {displayedWorkflows.map((wf) => (
                                                <button key={wf.id} onClick={() => handleWorkflowSelect(wf)} className="text-left bg-neutral-800/30 border border-white/5 hover:border-purple-500/30 hover:bg-purple-500/5 rounded-xl p-3 transition-all group">
                                                    <div className="flex items-start gap-2.5">
                                                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-blue-500/10`}>
                                                            <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <h4 className="font-medium text-white text-sm truncate group-hover:text-purple-200">{wf.name}</h4>
                                                            <p className="text-[10px] text-neutral-600 mt-0.5 line-clamp-1">{wf.description || 'No description'}</p>
                                                        </div>
                                                    </div>
                                                    <div className="mt-2 flex items-center justify-between">
                                                        <span className={`text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400`}>Visual Workflow</span>
                                                        <ArrowRight className="w-3 h-3 text-neutral-600 group-hover:text-purple-400 transition-colors" />
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {modalStep === 'configure' && selectedWorkflow && (
                            <>
                                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                                    {/* Enhanced Date & Time Picker */}
                                    <div className="bg-neutral-800/30 border border-white/5 rounded-xl overflow-hidden">
                                        {/* Date Section */}
                                        <div className="p-3 border-b border-white/5">
                                            <label className="flex items-center gap-2 text-xs text-neutral-500 mb-3">
                                                <Calendar className="w-3.5 h-3.5" /> Date
                                            </label>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    onClick={() => setSelectedDate(new Date())}
                                                    className={`px - 3 py - 1.5 rounded - lg text - xs font - medium transition - colors ${selectedDate?.toDateString() === new Date().toDateString()
                                                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                                        : 'bg-neutral-900 text-neutral-400 border border-white/10 hover:border-purple-500/30'
                                                        } `}
                                                >
                                                    Today
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        const tomorrow = new Date();
                                                        tomorrow.setDate(tomorrow.getDate() + 1);
                                                        setSelectedDate(tomorrow);
                                                    }}
                                                    className={`px - 3 py - 1.5 rounded - lg text - xs font - medium transition - colors ${selectedDate?.toDateString() === new Date(Date.now() + 86400000).toDateString()
                                                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                                        : 'bg-neutral-900 text-neutral-400 border border-white/10 hover:border-purple-500/30'
                                                        } `}
                                                >
                                                    Tomorrow
                                                </button>
                                                <div className="flex-1 text-right">
                                                    <span className="text-sm text-white font-medium">
                                                        {selectedDate?.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                                    </span>
                                                </div>
                                            </div>
                                            {/* Mini Calendar */}
                                            <div className="mt-3 grid grid-cols-7 gap-1">
                                                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                                                    <div key={i} className="text-[10px] text-neutral-600 text-center py-1">{d}</div>
                                                ))}
                                                {(() => {
                                                    const today = new Date();
                                                    const days = [];
                                                    for (let i = 0; i < 14; i++) {
                                                        const d = new Date(today);
                                                        d.setDate(today.getDate() + i);
                                                        const isSelected = selectedDate?.toDateString() === d.toDateString();
                                                        const isToday = i === 0;
                                                        days.push(
                                                            <button
                                                                key={i}
                                                                onClick={() => setSelectedDate(d)}
                                                                className={`py - 1.5 rounded - lg text - xs font - medium transition - colors ${isSelected
                                                                    ? 'bg-purple-500 text-white'
                                                                    : isToday
                                                                        ? 'bg-purple-500/20 text-purple-300'
                                                                        : 'bg-neutral-900 text-neutral-400 hover:bg-neutral-800'
                                                                    } `}
                                                            >
                                                                {d.getDate()}
                                                            </button>
                                                        );
                                                    }
                                                    return days;
                                                })()}
                                            </div>
                                        </div>

                                        {/* Time Section */}
                                        <div className="p-3">
                                            <label className="flex items-center gap-2 text-xs text-neutral-500 mb-3">
                                                <Clock className="w-3.5 h-3.5" /> Time
                                            </label>
                                            {/* Quick Time Presets */}
                                            <div className="flex flex-wrap gap-1.5 mb-3">
                                                {['09:00', '12:00', '15:00', '18:00', '21:00'].map((t) => (
                                                    <button
                                                        key={t}
                                                        onClick={() => setSelectedTime(t)}
                                                        className={`px - 2.5 py - 1 rounded - lg text - xs font - medium transition - colors ${selectedTime === t
                                                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                                            : 'bg-neutral-900 text-neutral-400 border border-white/10 hover:border-purple-500/30'
                                                            } `}
                                                    >
                                                        {t}
                                                    </button>
                                                ))}
                                            </div>
                                            {/* Modern Time Wheel Picker */}
                                            <TimeWheelPicker
                                                value={selectedTime}
                                                onChange={setSelectedTime}
                                            />
                                        </div>
                                    </div>

                                    {/* Run Count Section - Only show for 'once' frequency */}
                                    {scheduleFrequency === 'once' && (
                                        <div className="p-3 pt-0">
                                            <label className="flex items-center gap-2 text-xs text-neutral-500 mb-2">
                                                <RotateCcw className="w-3.5 h-3.5" /> Run Count (Batch)
                                            </label>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max="50"
                                                    value={repeatCount}
                                                    onChange={(e) => setRepeatCount(Math.max(1, parseInt(e.target.value) || 1))}
                                                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-purple-400 outline-none"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {/* Schedule Frequency Section */}
                                    <div className="p-3 pt-0">
                                        <label className="flex items-center gap-2 text-xs text-neutral-500 mb-3">
                                            <Calendar className="w-3.5 h-3.5" /> Schedule Frequency
                                        </label>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                                            {(['once', 'daily', 'weekly', 'monthly'] as const).map((freq) => (
                                                <button
                                                    key={freq}
                                                    onClick={() => {
                                                        setScheduleFrequency(freq);
                                                        if (freq !== 'once' && !frequencyEndDate && selectedDate) {
                                                            // Default end date to 7 days from start
                                                            const defaultEnd = new Date(selectedDate);
                                                            defaultEnd.setDate(defaultEnd.getDate() + 7);
                                                            setFrequencyEndDate(defaultEnd);
                                                        }
                                                    }}
                                                    className={`px-2 py-2 rounded-lg text-xs font-medium transition-all ${scheduleFrequency === freq
                                                            ? 'bg-purple-500 text-white shadow-lg shadow-purple-500/20'
                                                            : 'bg-neutral-900 text-neutral-400 border border-white/10 hover:border-purple-500/30'
                                                        }`}
                                                >
                                                    {freq.charAt(0).toUpperCase() + freq.slice(1)}
                                                </button>
                                            ))}
                                        </div>

                                        {/* End Date Picker (for recurring frequencies) */}
                                        {scheduleFrequency !== 'once' && (
                                            <div className="mt-4 p-3 bg-neutral-900/50 rounded-xl border border-white/5">
                                                <label className="flex items-center gap-2 text-xs text-neutral-500 mb-2">
                                                    <ArrowRight className="w-3.5 h-3.5" /> Repeat Until
                                                </label>
                                                <div className="grid grid-cols-7 gap-1">
                                                    {(() => {
                                                        const startDate = selectedDate || new Date();
                                                        const days = [];
                                                        for (let i = 1; i <= 28; i++) {
                                                            const d = new Date(startDate);
                                                            d.setDate(startDate.getDate() + i);
                                                            const isSelected = frequencyEndDate?.toDateString() === d.toDateString();
                                                            days.push(
                                                                <button
                                                                    key={i}
                                                                    onClick={() => setFrequencyEndDate(d)}
                                                                    className={`py-1.5 rounded text-xs font-medium transition-colors ${isSelected
                                                                            ? 'bg-purple-500 text-white'
                                                                            : 'bg-neutral-800 text-neutral-400 hover:bg-neutral-700'
                                                                        }`}
                                                                >
                                                                    {d.getDate()}
                                                                </button>
                                                            );
                                                        }
                                                        return days;
                                                    })()}
                                                </div>
                                                {frequencyEndDate && (
                                                    <div className="mt-2 text-xs text-neutral-400 text-center">
                                                        {(() => {
                                                            if (!selectedDate) return '';
                                                            const start = new Date(selectedDate);
                                                            const end = frequencyEndDate;
                                                            let count = 0;
                                                            const temp = new Date(start);
                                                            while (temp <= end) {
                                                                count++;
                                                                if (scheduleFrequency === 'daily') temp.setDate(temp.getDate() + 1);
                                                                else if (scheduleFrequency === 'weekly') temp.setDate(temp.getDate() + 7);
                                                                else temp.setMonth(temp.getMonth() + 1);
                                                            }
                                                            return `${count} scheduled runs`;
                                                        })()}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {selectedWorkflow.type === 'template' && selectedWorkflow.inputs && selectedWorkflow.inputs.length > 0 && (
                                        <div className="space-y-3">
                                            <p className="text-xs text-neutral-500 uppercase tracking-wide">Workflow Inputs</p>
                                            {selectedWorkflow.inputs.map((input) => (
                                                <div key={input.id} className="bg-neutral-800/30 border border-white/5 rounded-xl p-3">
                                                    <label className="block text-xs text-neutral-400 mb-1.5">{input.label}{input.required && <span className="text-red-400 ml-1">*</span>}</label>
                                                    {input.fieldType === 'select' ? (
                                                        <select value={formData[input.fieldName] || ''} onChange={(e) => setFormData({ ...formData, [input.fieldName]: e.target.value })} className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-purple-400 outline-none">
                                                            <option value="">Select...</option>
                                                            {(input.options || []).map((opt, i) => (<option key={i} value={opt}>{opt}</option>))}
                                                        </select>
                                                    ) : input.fieldType === 'textarea' ? (
                                                        <textarea value={formData[input.fieldName] || ''} onChange={(e) => setFormData({ ...formData, [input.fieldName]: e.target.value })} placeholder={input.placeholder} className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-purple-400 outline-none min-h-[70px] resize-none" />
                                                    ) : input.fieldType === 'image' ? (
                                                        <div>
                                                            {formData[input.fieldName] && (
                                                                <div className="relative w-full h-24 rounded-lg overflow-hidden mb-2 border border-white/10">
                                                                    <img src={formData[input.fieldName]} alt="Preview" className="w-full h-full object-cover" />
                                                                    <button onClick={() => setFormData({ ...formData, [input.fieldName]: undefined })} className="absolute top-1 right-1 p-1 bg-red-500/80 rounded"><X className="w-3 h-3 text-white" /></button>
                                                                </div>
                                                            )}
                                                            <label className="flex items-center justify-center gap-2 px-3 py-2 bg-neutral-900 border border-white/10 rounded-lg cursor-pointer hover:border-purple-400/50 transition-colors">
                                                                <Upload className="w-3.5 h-3.5 text-neutral-400" /><span className="text-xs text-neutral-300">Upload Image</span>
                                                                <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && handleFileChange(input.fieldName, e.target.files[0])} className="hidden" />
                                                            </label>
                                                        </div>
                                                    ) : (
                                                        <input type={input.fieldType === 'number' ? 'number' : 'text'} value={formData[input.fieldName] || ''} onChange={(e) => setFormData({ ...formData, [input.fieldName]: e.target.value })} placeholder={input.placeholder} className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white rounded-lg text-sm focus:border-purple-400 outline-none" />
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {selectedWorkflow.type === 'visual' && (() => {
                                        // Extract picker nodes from the workflow
                                        const nodes = selectedWorkflow.nodes as any[] || [];
                                        const listPickerNodes = nodes.filter((n: any) => n.type === 'list-picker');
                                        const imageSetNodes = nodes.filter((n: any) => n.type === 'image-set');
                                        const hasPickerNodes = listPickerNodes.length > 0 || imageSetNodes.length > 0;

                                        // Helper to get/set picker data in formData
                                        const getListItems = (nodeId: string) =>
                                            formData[`picker_${nodeId}`] ?? nodes.find((n: any) => n.id === nodeId)?.data?.listItems ?? [];
                                        const getImageItems = (nodeId: string) =>
                                            formData[`images_${nodeId}`] ?? nodes.find((n: any) => n.id === nodeId)?.data?.images ?? [];
                                        const getPickCount = (nodeId: string) =>
                                            formData[`pickCount_${nodeId}`] ?? nodes.find((n: any) => n.id === nodeId)?.data?.pickCount ?? 1;
                                        const getSelectionMode = (nodeId: string) =>
                                            formData[`selectionMode_${nodeId}`] ?? nodes.find((n: any) => n.id === nodeId)?.data?.selectionMode ?? 'random';

                                        const handleListChange = (nodeId: string, items: string[]) => {
                                            setFormData({ ...formData, [`picker_${nodeId}`]: items });
                                        };
                                        const handleImageChange = (nodeId: string, images: string[]) => {
                                            setFormData({ ...formData, [`images_${nodeId}`]: images });
                                        };
                                        const handleSettingsChange = (nodeId: string, settings: { pickCount?: number; selectionMode?: 'random' | 'sequential' | 'all' }) => {
                                            setFormData({
                                                ...formData,
                                                ...(settings.pickCount !== undefined && { [`pickCount_${nodeId}`]: settings.pickCount }),
                                                ...(settings.selectionMode !== undefined && { [`selectionMode_${nodeId}`]: settings.selectionMode }),
                                            });
                                        };

                                        return (
                                            <div className="space-y-4">
                                                {hasPickerNodes ? (
                                                    <>
                                                        <p className="text-xs text-neutral-500 uppercase tracking-wide">Edit Node Data</p>
                                                        {listPickerNodes.map((node: any) => (
                                                            <ListPickerEditor
                                                                key={node.id}
                                                                nodeId={node.id}
                                                                label={node.data?.label || 'List Picker'}
                                                                items={getListItems(node.id)}
                                                                pickCount={getPickCount(node.id)}
                                                                selectionMode={getSelectionMode(node.id)}
                                                                onChange={handleListChange}
                                                                onSettingsChange={handleSettingsChange}
                                                            />
                                                        ))}
                                                        {imageSetNodes.map((node: any) => (
                                                            <ImageSetEditor
                                                                key={node.id}
                                                                nodeId={node.id}
                                                                label={node.data?.label || 'Image Set'}
                                                                images={getImageItems(node.id)}
                                                                pickCount={getPickCount(node.id)}
                                                                selectionMode={getSelectionMode(node.id) as 'random' | 'sequential' | 'all'}
                                                                onChange={handleImageChange}
                                                                onSettingsChange={handleSettingsChange}
                                                            />
                                                        ))}
                                                    </>
                                                ) : (
                                                    <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 text-center">
                                                        <FolderOpen className="w-8 h-8 text-blue-400 mx-auto mb-2" />
                                                        <p className="text-sm text-blue-200 font-medium">Builder Workflow</p>
                                                        <p className="text-xs text-blue-300/60 mt-1">Will run with its saved configuration.</p>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {selectedWorkflow.type === 'template' && (!selectedWorkflow.inputs || selectedWorkflow.inputs.length === 0) && (
                                        <div className="text-center py-6 text-neutral-600 text-sm">No configurable inputs.</div>
                                    )}
                                </div>
                                <div className="p-4 border-t border-white/5 shrink-0">
                                    <button onClick={handleSchedule} disabled={saving} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-purple-600 hover:bg-purple-500 rounded-xl text-white text-sm font-bold disabled:opacity-50 transition-colors">
                                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
                                        {saving ? 'Scheduling...' : 'Schedule Workflow'}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

// Countdown Display Component
function CountdownDisplay({ targetDate }: { targetDate: Date }) {
    const [countdown, setCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0, isPast: false });

    useEffect(() => {
        const update = () => {
            const now = new Date().getTime();
            const target = new Date(targetDate).getTime();
            const diff = target - now;

            if (diff <= 0) {
                setCountdown({ days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true });
                return;
            }

            setCountdown({
                days: Math.floor(diff / (1000 * 60 * 60 * 24)),
                hours: Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
                minutes: Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)),
                seconds: Math.floor((diff % (1000 * 60)) / 1000),
                isPast: false
            });
        };

        update();
        const interval = setInterval(update, 1000);
        return () => clearInterval(interval);
    }, [targetDate]);

    if (countdown.isPast) {
        return (
            <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4 text-center">
                <p className="text-green-400 font-bold">Execution Time Reached</p>
            </div>
        );
    }

    return (
        <div className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-4">
            <div className="flex items-center justify-center gap-1 mb-2">
                <Timer className="w-4 h-4 text-purple-400" />
                <span className="text-xs text-purple-400 uppercase tracking-wide">Time Until Execution</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {[
                    { value: countdown.days, label: 'Days' },
                    { value: countdown.hours, label: 'Hours' },
                    { value: countdown.minutes, label: 'Min' },
                    { value: countdown.seconds, label: 'Sec' },
                ].map((item) => (
                    <div key={item.label} className="bg-neutral-900/50 rounded-lg p-2 text-center">
                        <div className="text-xl font-bold text-white tabular-nums">{item.value.toString().padStart(2, '0')}</div>
                        <div className="text-[10px] text-neutral-500 uppercase">{item.label}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}
