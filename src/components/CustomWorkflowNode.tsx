import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from './byok/ModelReadinessBadge';
import { memo, useState, useMemo, useEffect, useRef } from 'react';
import { Handle, Position, NodeProps, useNodes, useEdges, NodeResizer } from '@xyflow/react';
import {
    X, Type, Image as ImageIcon, Grip, List, Send, Shuffle,
    RefreshCw, Sparkles, Expand, FormInput, Upload, Trash2, Activity, Check, Eye, PlayCircle,
    Video, Film, Maximize2, Edit3, AlertTriangle
} from 'lucide-react';
import { WorkflowNode } from '@/app/admin/visualWorkflowActions';
import type { NodeCostStats } from '@/app/admin/workflowCostActions';
import { useWorkflowCost } from './WorkflowCostContext';
import CameraAngleSphere, { getCameraAnglePrompt, BEST_ANGLES } from './CameraAngleSphere';

// Type definition for our custom node data
type CustomNodeData = WorkflowNode['data'] & {
    label: string;
    onDelete?: (id: string) => void;
    onUpdate?: (id: string, data: any) => void;
    onSetTempSystemPrompt?: (text: string) => void;
    onShowSystemPromptModal?: (id: string) => void;
    onShowPromptModal?: (id: string, field: 'prompt' | 'userPrompt' | 'systemPrompt', title: string) => void;
    onInsertVariable?: (nodeId: string, field: any, varPath: string) => void;
    availableTextModels?: any[];
    availableImageModels?: any[];
    availableVideoModels?: any[];
    upstreamVariables?: { id: string; label: string; varPath: string; color: string }[];
    executing?: boolean;
    nodeOutput?: any;
    inputSource?: string;
    imageSource?: string;
    nodeCostStats?: NodeCostStats;
    // Specific Fields
    imageCount?: number;
    negativePrompt?: string;
    listItems?: string[];
    message?: string;
    aspectRatio?: string;
    selectionMode?: 'random' | 'sequential';
    // AI Text Advanced
    maxContext?: number;
    rerunEnabled?: boolean;
    runTimes?: number;
    loopPrompt?: string;
    // Inspector
    nodeExecutionData?: any;
    onInspect?: (data: any) => void;
};

// Helper to determine Handle positions dynamically
const getOutputPorts = (data: CustomNodeData, type: string) => {
    if (type === 'ai-text' && data.multiOutput) {
        return data.outputCount || 4;
    }
    if (type === 'ai-text' && data.jsonOutput) {
        return data.jsonOutputCount || 5;
    }
    if (type === 'list-picker' && (data.pickCount || 1) > 1) {
        return data.pickCount || 1;
    }
    if (type === 'image-set' && (data.pickCount || 1) > 1 && data.mode !== 'all') {
        return data.pickCount || 1;
    }
    if (type === 'image-set' && data.mode === 'all') {
        return (data.images || []).length || 1;
    }
    return 1;
};

// ----------------------------------------------------------------------------
// Highlighter Input Component
// ----------------------------------------------------------------------------
const HighlighterInput = ({ value, onChange, placeholder, variables, className = '', inputRef, onFocus, onBlur }: {
    value: string,
    onChange: (e: any) => void,
    placeholder?: string,
    variables: any[],
    className?: string,
    inputRef?: any,
    onFocus?: () => void,
    onBlur?: () => void
}) => {
    const renderHighlights = (text: string) => {
        if (!text) return null;
        // Split by {{...}} pattern
        const parts = text.split(/(\{\{[^}]+\}\})/g);
        return parts.map((part, i) => {
            if (part.match(/^\{\{[^}]+\}\}$/)) {
                // It's a variable
                const content = part.slice(2, -2); // Remove {{ }}
                // Find matching variable to get color
                // Match by:
                // 1. Exact varPath match (e.g. "List Picker 1.output")
                // 2. ID match (legacy "node_123.output" contains node_123)
                const match = variables.find(v => content === v.varPath || (v.originalId && content.includes(v.originalId)));
                const colorClass = match ? match.color : 'bg-neutral-600';

                // We use inline-block to act like a chip, but we must ensure it doesn't break flow
                // Actually, strict overlay requires exact text match.
                // We just color the background of the span.
                return (
                    <span key={i} className={`rounded px-0.5 py-[1px] mx-[1px] text-white/90 font-bold text-[10px] shadow-sm tracking-wide ${colorClass} bg-opacity-40 border border-white/20`} style={{ display: 'inline', WebkitBoxDecorationBreak: 'clone', boxDecorationBreak: 'clone' }}>
                        {part}
                    </span>
                );
            }
            return <span key={i} className="opacity-0">{part}</span>; // Hide non-variable text in backdrop (let textarea show it? No, textarea is transparent)
            // Wait: If textarea is transparent, we rely on Backdrop for ALL text?
            // If we rely on Backdrop for all text, caret is just floating in space. This is standard.
            // BUT native browser selection highlights might be invisible.
            // Better strategy:
            // Textarea: Color TRANSPARENT, Caret WHITE.
            // Backdrop: Variable Spans VISIBLE (colored bg + white text). Regular Spans INVISIBLE (opacity 0).
            // Result: User sees Textarea caret. User sees Backdrop Variables. User DOES NOT SEE Textarea Variables (transparent).
            // User DOES NOT SEE Backdrop Regular Text (invisible). User DOES SEE Textarea Regular Text (Transparent... wait).
            // NO. Textarea text must be VISIBLE for regular text.
            // Textarea: color: white.
            // Backdrop: Regular text: transparent. Variables: Colored BG + Transparent Text?
            // If backdrop variable text is transparent, and textarea variable text is white...
            // Then we see White text on Colored BG. Perfect.
        });
    };

    return (
        <div className="relative font-mono text-[11px] leading-relaxed group">
            {/* Backdrop Layer */}
            <div className={`absolute inset-0 p-2.5 whitespace-pre-wrap break-words pointer-events-none ${className} border-transparent bg-transparent overflow-hidden`} aria-hidden="true">
                {/* To ensure exact alignment, styles must match textarea perfectly */}
                {/* We iterate and render backgrounds for variables */}
                {value.split(/(\{\{[^}]+\}\})/g).map((part, i) => {
                    if (part.match(/^\{\{[^}]+\}\}$/)) {
                        const content = part.slice(2, -2);
                        const match = variables.find(v => content === v.varPath || (v.originalId && content.includes(v.originalId)) || content.includes(v.label));
                        const colorClass = match ? match.color : 'bg-neutral-500';
                        return (
                            <span key={i} className={`rounded-sm ${colorClass} bg-opacity-30 border-b border-white/20`} style={{ marginLeft: '0px', marginRight: '0px' }}>
                                <span className="opacity-0">{part}</span>
                            </span>
                        )
                    }
                    return <span key={i}>{part}</span>;
                })}
            </div>

            {/* Input Layer */}
            <textarea
                ref={inputRef}
                className={`relative w-full p-2.5 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white resize-y min-h-[80px] focus:border-purple-500/50 outline-none font-medium ${className}`}
                value={value}
                onChange={onChange}
                onFocus={onFocus}
                onBlur={onBlur}
                placeholder={placeholder}
                spellCheck={false}
                style={{ background: 'transparent' }} // Let backdrop bg show? No, backdrop has no bg.
            />
        </div>
    );
};

export const CustomWorkflowNode = memo(({ data, id, selected, type }: NodeProps<WorkflowNode>) => {
    // Cast data to our extended type
    const nodeData = data as CustomNodeData;
    const { statusFor, requireReady, sortByReadiness } = useProviderReadiness();
    // <option> can't hold a badge, so readiness goes in the label text.
    const modelOptionNote = (m: any) =>
        statusFor(m).status === 'ready' ? 'ready' : 'setup needed';
    const costStats = useWorkflowCost();
    const stats = costStats ? costStats.nodeStats[id] : nodeData.nodeCostStats;

    // Handlers from data
    const {
        onDelete, onUpdate, onSetTempSystemPrompt,
        onShowSystemPromptModal, onInsertVariable
    } = nodeData;

    const [listMode, setListMode] = useState<'visual' | 'raw'>('visual');

    const nodes = useNodes();
    const edges = useEdges();

    const incomingEdges = edges.filter(e => e.target === id);
    const primaryEdge = incomingEdges[0];
    const sourceNode = primaryEdge ? nodes.find(n => n.id === primaryEdge.source) : null;

    const connectedFrom = sourceNode ? {
        label: (sourceNode.data.label as string) || sourceNode.type,
        color: sourceNode.type === 'ai-text' ? 'bg-blue-500' :
            sourceNode.type === 'ai-image' ? 'bg-purple-500' :
                sourceNode.type === 'list-picker' ? 'bg-orange-500' :
                    sourceNode.type === 'image-set' ? 'bg-pink-500' : 'bg-neutral-500',
        id: sourceNode.id
    } : null;

    // Active Field Tracking for Insertion
    const [activeField, setActiveField] = useState<string | null>(null);
    const inputRefs = {
        userPrompt: useMemo(() => ({ current: null as any }), []),
        systemPrompt: useMemo(() => ({ current: null as any }), []),
        loopPrompt: useMemo(() => ({ current: null as any }), []),
        inputValue: useMemo(() => ({ current: null as any }), []),
        message: useMemo(() => ({ current: null as any }), []),
        prompt: useMemo(() => ({ current: null as any }), []),
    };

    const handleInsertVariableLocal = (varPath: string, specificField?: string) => {
        const targetField = specificField || activeField;
        // Default fallbacks if no active field
        const finalField = targetField ||
            (type === 'ai-text' ? 'userPrompt' :
                type === 'ai-image' ? 'prompt' :
                    type === 'telegram' ? 'message' :
                        type === 'text-input' ? 'inputValue' : null);

        if (!finalField) return;

        // @ts-ignore
        const ref = inputRefs[finalField]?.current;
        const currentVal = (nodeData as any)[finalField] || '';

        if (ref && (ref instanceof HTMLTextAreaElement || ref instanceof HTMLInputElement)) {
            const start = ref.selectionStart || 0;
            const end = ref.selectionEnd || 0;

            const before = currentVal.substring(0, start);
            const after = currentVal.substring(end);

            // Insert with space if needed? No, user might want tight packing.
            // But usually variables need spacing. Let's insert exactly as requested: " {{varPath}}" is what existing logic did.
            // Existing logic: const newValue = currentValue + ` {{${varPath}}}`;
            // If we insert at cursor, we should just insert ` {{varPath}}`.
            // Wait, existing logic adds a leading space.
            const insertion = ` {{${varPath}}}`;

            const newValue = before + insertion + after;

            onUpdate?.(id, { [finalField]: newValue });

            // Restore focus and cursor (next tick)
            setTimeout(() => {
                ref.focus();
                const newCursorPos = start + insertion.length;
                ref.setSelectionRange(newCursorPos, newCursorPos);
            }, 0);
        } else {
            // Fallback to append
            onInsertVariable?.(id, finalField, varPath);
        }
    };

    const isSourceBatch = sourceNode && (
        (sourceNode.type === 'ai-text' && (
            (sourceNode.data?.rerunEnabled && (sourceNode.data?.runTimes as number || 0) > 1) ||
            (sourceNode.data?.multiOutput && (sourceNode.data.outputCount as number || 0) > 1)
        )) ||
        (sourceNode.type === 'list-picker' && (sourceNode.data?.pickCount as number || 0) > 1) ||
        (sourceNode.type === 'image-set' && (sourceNode.data?.pickCount as number || 0) > 1)
    );

    // Calculate Virtual Labels (Duplicate Name Handling)
    const nodeLabelMap = useMemo(() => {
        const map = new Map<string, string>();
        const nameCounts = new Map<string, number>();
        const nameIndices = new Map<string, number>();

        // 1. Count occurrences
        nodes.forEach(node => {
            const baseName = (node.data.label as string) || node.type || 'Node';
            nameCounts.set(baseName, (nameCounts.get(baseName) || 0) + 1);
        });

        // 2. Assign labels
        nodes.forEach(node => {
            const baseName = (node.data.label as string) || node.type || 'Node';
            const count = nameCounts.get(baseName) || 0;

            if (count > 1) {
                const currentIndex = (nameIndices.get(baseName) || 0) + 1;
                nameIndices.set(baseName, currentIndex);
                map.set(node.id, `${baseName} ${currentIndex}`);
            } else {
                map.set(node.id, baseName);
            }
        });
        return map;
    }, [nodes]);

    const displayVariables = useMemo(() => {
        const varsMap = new Map<string, any>();

        incomingEdges.forEach(edge => {
            const sNode = nodes.find(n => n.id === edge.source);
            if (!sNode) return;

            let vars: any[] = [];

            // Define variables based on node type
            if (sNode.type === 'ai-text') {
                if (sNode.data.multiOutput && sNode.data.outputCount && typeof sNode.data.outputCount === 'number') {
                    for (let i = 0; i < sNode.data.outputCount; i++) vars.push({ suffix: `.output[${i}]`, label: `#${i + 1}` });
                } else {
                    vars.push({ suffix: '.output', label: '' });
                }
            } else if (sNode.type === 'list-picker') {
                const pickCount = (sNode.data.pickCount as number) || 1;
                if (pickCount > 1) {
                    for (let i = 0; i < pickCount; i++) vars.push({ suffix: `.output[${i}]`, label: `#${i + 1}` });
                } else {
                    vars.push({ suffix: '.output', label: '' });
                }
            } else if (['ai-image', 'text-input', 'image-set'].includes(sNode.type || '')) {
                vars.push({ suffix: '.output', label: '' });
            }

            // Map to variable objects
            const virtualLabel = nodeLabelMap.get(sNode.id) || sNode.data.label as string || sNode.type;

            vars.forEach(v => {
                const id = `${sNode.id}-${v.suffix}`;
                // Only add if not already present (Deduplication)
                if (!varsMap.has(id)) {
                    varsMap.set(id, {
                        id,
                        // Label for the chip
                        label: v.label ? `${virtualLabel} ${v.label}` : virtualLabel,
                        // The actual string to insert/match
                        varPath: `${virtualLabel}${v.suffix}`,
                        color: sNode.type === 'ai-text' ? 'bg-blue-500' : sNode.type === 'ai-image' ? 'bg-purple-500' : sNode.type === 'list-picker' ? 'bg-orange-500' : 'bg-neutral-500',
                        originalId: sNode.id,
                        suffix: v.suffix
                    });
                }
            });
        });

        return Array.from(varsMap.values());
    }, [incomingEdges, nodes, nodeLabelMap]);

    // Auto-migrate legacy variable paths
    useEffect(() => {
        if (!onUpdate || !displayVariables.length) return;

        const migrateText = (text: string) => {
            if (!text || typeof text !== 'string') return null;
            let newText = text;
            let modified = false;

            const processedIds = new Set<string>();

            displayVariables.forEach((v: any) => {
                if (v.originalId && !processedIds.has(v.originalId)) {
                    processedIds.add(v.originalId);

                    // Derive Virtual Label from varPath
                    let virtualLabel = v.varPath;
                    if (v.suffix) {
                        const suffixIndex = v.varPath.lastIndexOf(v.suffix);
                        if (suffixIndex > 0) {
                            virtualLabel = v.varPath.substring(0, suffixIndex);
                        }
                    }

                    // Regex to replace {{node_ID. with {{Virtual Label.
                    const idRegex = new RegExp(`\\{\\{${v.originalId}\\.`, 'g');
                    const targetStr = `{{${virtualLabel}.`;

                    if (newText.match(idRegex)) {
                        newText = newText.replace(idRegex, targetStr);
                        modified = true;
                    }
                }
            });

            return modified ? newText : null;
        };

        const updates: any = {};

        ['userPrompt', 'prompt', 'loopPrompt', 'inputValue', 'message'].forEach(field => {
            // @ts-ignore
            const val = nodeData[field];
            if (val) {
                const migrated = migrateText(val);
                if (migrated) updates[field] = migrated;
            }
        });

        if (Object.keys(updates).length > 0) {
            onUpdate(id, updates);
        }

    }, [
        nodeData.userPrompt, nodeData.prompt, nodeData.loopPrompt, nodeData.inputValue, nodeData.message,
        displayVariables, id, onUpdate
    ]);



    const numOutputPorts = getOutputPorts(nodeData, type || 'default');

    return (
        <div
            className={`rounded-2xl transition-all duration-300 backdrop-blur-2xl bg-neutral-900/40 border w-[300px] ${nodeData.executing
                ? 'border-cyan-400/80 shadow-[0_0_30px_rgba(6,182,212,0.5)]'
                : selected
                    ? 'border-white/30 shadow-[0_0_40px_rgba(255,255,255,0.15)]'
                    : 'border-white/10 hover:border-white/20 hover:shadow-[0_0_30px_rgba(255,255,255,0.08)]'
                }`}
        >
            {/* Handles - Input */}
            <Handle
                type="target"
                position={Position.Left}
                className="!w-3 !h-3 !-left-1.5 !bg-neutral-400 !border-2 !border-neutral-900 hover:!bg-purple-400 transition-colors"
            />

            {/* Atmospheric glow effect */}
            <div className={`absolute -inset-1 rounded-2xl blur-xl -z-10 opacity-60 ${nodeData.executing ? 'bg-cyan-500/40 animate-pulse' :
                type === 'ai-text' ? 'bg-blue-500/20' :
                    type === 'ai-image' ? 'bg-purple-500/20' :
                        type === 'telegram' ? 'bg-sky-500/20' :
                            type === 'text-input' ? 'bg-green-500/20' :
                                'bg-orange-500/20'
                }`} />

            {/* Header */}
            <div className={`flex items-center justify-between px-4 py-3 border-b border-white/10 rounded-t-2xl ${type === 'ai-text' ? 'bg-blue-500/10' :
                type === 'ai-image' ? 'bg-purple-500/10' :
                    type === 'telegram' ? 'bg-sky-500/10' :
                        type === 'text-input' ? 'bg-green-500/10' :
                            'bg-orange-500/10'
                }`}>
                <div className="flex items-center gap-3">
                    <div className="p-1.5 rounded-lg bg-white/5">
                        {type === 'ai-text' && <Type className="w-4 h-4 text-blue-300" />}
                        {type === 'ai-image' && <ImageIcon className="w-4 h-4 text-purple-300" />}
                        {type === 'ai-video' && <Video className="w-4 h-4 text-cyan-300" />}
                        {type === 'motion-control' && <Film className="w-4 h-4 text-teal-300" />}
                        {type === 'text-input' && <FormInput className="w-4 h-4 text-green-300" />}
                        {type === 'list-picker' && <List className="w-4 h-4 text-orange-300" />}
                        {type === 'telegram' && <Send className="w-4 h-4 text-sky-300" />}
                        {type === 'image-set' && <Shuffle className="w-4 h-4 text-pink-300" />}
                    </div>
                    <span className="text-sm font-semibold text-white tracking-wide">{nodeData.label}</span>
                </div>
                {/* Actions */}
                <div className="flex items-center gap-2">
                    {stats && stats.runCount > 1 && (
                        <div className="flex items-center gap-2 mr-2 px-1.5 py-0.5 rounded bg-black/20 border border-white/5">
                            {stats.runCount > 1 && (
                                <div className="flex items-center gap-1 text-[9px] text-blue-400 font-mono">
                                    <PlayCircle className="w-3 h-3" />
                                    x{stats.runCount}
                                </div>
                            )}
                        </div>
                    )}
                    {nodeData.nodeExecutionData && (
                        <button
                            className="nodrag p-1.5 hover:bg-white/10 rounded-lg text-white/50 hover:text-white transition-colors"
                            onClick={(e) => {
                                e.stopPropagation();
                                nodeData.onInspect?.(nodeData.nodeExecutionData);
                            }}
                            title="Inspect Execution Data"
                        >
                            <Eye className="w-4 h-4" />
                        </button>
                    )}
                    <button
                        className="nodrag p-1.5 hover:bg-red-500/30 rounded-lg text-red-400/70 hover:text-red-300 transition-colors"
                        onClick={(e) => {
                            e.stopPropagation();
                            onDelete?.(id);
                        }}
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* Body Content */}
            <div className="p-4 space-y-3 text-xs">
                {/* Connected From Indicator */}
                {connectedFrom && (
                    <div className={`flex items-center gap-2 p-2 rounded-lg bg-white/5 border border-white/5 mb-1 backdrop-blur-sm shadow-sm`}>
                        <div className={`w-2 h-2 rounded-full ${connectedFrom.color} shadow-[0_0_5px_currentColor]`} />
                        <span className="text-neutral-500 font-medium">Connected from:</span>
                        <span className="text-white font-bold">{connectedFrom.label}</span>
                    </div>
                )}
                {/* AI Text Node */}
                {type === 'ai-text' && (() => {
                    const selectedTextModel = nodeData.availableTextModels?.find((m: any) => m.modelId === nodeData.model);
                    return (
                    <div className="space-y-2">
                        <div className="relative">
                        <select
                            className="nodrag w-full px-2 py-1.5 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white focus:border-blue-500/50 outline-none"
                            value={nodeData.model || ''}
                            onChange={(e) => {
                                // Hard gate: a model without your key opens the setup modal instead of being selected.
                                const picked = nodeData.availableTextModels?.find((m: any) => m.modelId === e.target.value);
                                if (picked && !requireReady({ ...picked, type: 'text' })) return;
                                onUpdate?.(id, { model: e.target.value });
                            }}
                        >
                            <option value="">Select Model</option>
                            {sortByReadiness(nodeData.availableTextModels, 'text').map((m: any) => (
                                <option key={m.modelId} value={m.modelId}>{m.name} ({modelOptionNote({ ...m, type: 'text' })})</option>
                            ))}
                        </select>
                        {selectedTextModel && (
                            <div className="nodrag absolute right-8 top-1/2 -translate-y-1/2">
                                <ModelReadinessBadge model={{ ...selectedTextModel, type: 'text' }} compact />
                            </div>
                            )}
                        </div>

                        {/* System Prompt Button + Options */}
                        <div className="flex gap-2">
                            <button
                                onClick={() => nodeData.onShowPromptModal?.(id, 'systemPrompt', 'System Prompt')}
                                className={`flex-1 py-1.5 px-2 border rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                                    nodeData.systemPrompt 
                                        ? 'bg-purple-500/20 border-purple-500/30 text-purple-200 hover:bg-purple-500/30' 
                                        : 'bg-white/5 border-white/10 hover:bg-white/10 text-neutral-300'
                                }`}
                            >
                                <Edit3 className="w-3 h-3 text-purple-400" />
                                <span className="text-[10px]">{nodeData.systemPrompt ? 'Edit System' : 'Add System Prompt'}</span>
                            </button>
                            <div className="flex items-center gap-1">
                                <div className="flex items-center gap-1.5 px-2 py-1 bg-white/5 border border-white/10 rounded-lg">
                                    <input
                                        type="checkbox"
                                        checked={nodeData.multiOutput || false}
                                        onChange={(e) => onUpdate?.(id, { multiOutput: e.target.checked, jsonOutput: false })}
                                        className="rounded border-white/20 bg-neutral-900 w-3 h-3"
                                    />
                                    <span className="text-[9px] text-neutral-400">Multi</span>
                                </div>
                                <div className="flex items-center gap-1.5 px-2 py-1 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                                    <input
                                        type="checkbox"
                                        checked={nodeData.jsonOutput || false}
                                        onChange={(e) => onUpdate?.(id, { jsonOutput: e.target.checked, multiOutput: false })}
                                        className="rounded border-amber-500/30 bg-neutral-900 w-3 h-3 accent-amber-500"
                                    />
                                    <span className="text-[9px] text-amber-400">JSON</span>
                                </div>
                            </div>
                        </div>
                        {/* System Prompt Preview */}
                        {nodeData.systemPrompt && (
                            <div className="p-2 bg-purple-500/10 border border-purple-500/20 rounded-lg">
                                <div className="text-[8px] text-purple-400 uppercase font-bold mb-1">System Prompt</div>
                                <div className="text-[9px] text-purple-200/80 line-clamp-2 font-mono">
                                    {(nodeData.systemPrompt as string).substring(0, 100)}{(nodeData.systemPrompt as string).length > 100 ? '...' : ''}
                                </div>
                            </div>
                        )}

                        {nodeData.multiOutput && (
                            <div className="flex items-center gap-2">
                                <label className="text-neutral-400 text-[10px]">Outputs:</label>
                                <input
                                    type="number"
                                    className="nodrag w-16 px-2 py-1 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-xs"
                                    value={nodeData.outputCount || 4}
                                    onChange={(e) => onUpdate?.(id, { outputCount: Math.max(1, Math.min(50, parseInt(e.target.value) || 1)) })}
                                    min={1} max={50}
                                />
                                <span className="text-[9px] text-neutral-600">separate API calls</span>
                            </div>
                        )}

                        {nodeData.jsonOutput && (
                            <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg space-y-2">
                                <div className="flex items-center gap-2">
                                    <div className="text-[8px] text-amber-400 uppercase font-bold">JSON Array Output</div>
                                    <span className="text-[8px] text-amber-500/60">1 API call → N items</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <label className="text-[10px] text-amber-300/80">Items:</label>
                                    <input
                                        type="number"
                                        className="nodrag w-16 px-2 py-1 bg-black/30 border border-amber-500/20 rounded-lg text-xs text-amber-200"
                                        value={nodeData.jsonOutputCount || 5}
                                        onChange={(e) => onUpdate?.(id, { jsonOutputCount: Math.max(1, Math.min(50, parseInt(e.target.value) || 5)) })}
                                        min={1} max={50}
                                    />
                                </div>
                                <p className="text-[8px] text-amber-400/50 leading-relaxed">
                                    AI generates a JSON array of {nodeData.jsonOutputCount || 5} items in one call. Each item flows sequentially to connected nodes.
                                </p>
                            </div>
                        )}

                        <div className="flex items-center gap-4 text-[10px] text-neutral-400">
                            <div className="flex items-center gap-1">
                                <span>Context:</span>
                                <input
                                    type="number"
                                    className="nodrag w-12 bg-black/20 backdrop-blur-sm border border-white/10 rounded px-1"
                                    value={nodeData.maxContext || 0}
                                    onChange={(e) => onUpdate?.(id, { maxContext: parseInt(e.target.value) })}
                                />
                            </div>
                            <label className="flex items-center gap-1 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={nodeData.rerunEnabled || false}
                                    onChange={(e) => onUpdate?.(id, { rerunEnabled: e.target.checked })}
                                />
                                <span>Loop</span>
                            </label>
                        </div>

                        {/* Multimodal Upload */}
                        <div className="relative group">
                            <input
                                type="file"
                                id={`upload-${id}`}
                                className="hidden"
                                accept="image/*"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                        const reader = new FileReader();
                                        reader.onload = (ev) => onUpdate?.(id, { image: ev.target?.result });
                                        reader.readAsDataURL(file);
                                    }
                                }}
                            />
                            <label
                                htmlFor={`upload-${id}`}
                                className={`flex items-center justify-center gap-2 w-full p-2.5 rounded-xl border border-dashed cursor-pointer transition-all ${nodeData.image ? 'border-purple-500/50 bg-purple-500/10 text-purple-200' : 'border-white/10 hover:border-white/20 hover:bg-white/5 text-neutral-400 hover:text-neutral-200'}`}
                            >
                                <ImageIcon className={`w-4 h-4 ${nodeData.image ? 'text-purple-400' : 'text-neutral-500 group-hover:text-purple-400'} transition-colors`} />
                                <span className="text-[10px] font-medium">{nodeData.image ? 'Image Attached' : 'Upload Image (Multimodal)'}</span>
                            </label>
                            {nodeData.image && (
                                <button
                                    onClick={(e) => {
                                        e.preventDefault();
                                        onUpdate?.(id, { image: null });
                                    }}
                                    className="absolute -top-1 -right-1 p-1 bg-neutral-900 border border-white/10 rounded-full text-neutral-400 hover:text-red-400"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            )}
                        </div>

                        {nodeData.rerunEnabled && (
                            <div className="rounded-xl overflow-hidden border border-purple-500/30 bg-purple-500/10 shadow-lg shadow-purple-900/20">
                                <div className="p-2.5 bg-purple-500/20 flex items-center justify-between border-b border-purple-500/10">
                                    <div className="flex items-center gap-2">
                                        <RefreshCw className="w-3.5 h-3.5 text-purple-300" />
                                        <div className="flex flex-col leading-none gap-0.5">
                                            <span className="font-bold text-[11px] text-purple-100">Loop Mode</span>
                                            <span className="text-[8px] text-purple-300 opacity-80">Generates {nodeData.runTimes || 2} unique outputs</span>
                                        </div>
                                    </div>
                                    <div className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/30 text-purple-200 font-mono text-[9px] font-bold">
                                        ×{nodeData.runTimes || 2}
                                    </div>
                                </div>
                                <div className="p-3 space-y-3">
                                    <div className="space-y-1.5">
                                        <label className="text-[9px] text-purple-200/60 uppercase font-bold tracking-wider ml-0.5">Iterations</label>
                                        <div className="flex bg-black/20 p-1 rounded-lg gap-1 items-center">
                                            {[1, 2, 3, 4, 5].map(i => (
                                                <button
                                                    key={i}
                                                    onClick={() => onUpdate?.(id, { runTimes: i })}
                                                    className={`h-6 flex-1 rounded text-[10px] font-bold transition-all ${(nodeData.runTimes || 2) === i
                                                        ? 'bg-purple-500 text-white shadow-md'
                                                        : 'text-purple-300/50 hover:bg-purple-500/20 hover:text-purple-200'
                                                        }`}
                                                >
                                                    {i}
                                                </button>
                                            ))}
                                            <input
                                                type="number"
                                                min={1}
                                                max={50}
                                                value={nodeData.runTimes || 2}
                                                onChange={(e) => {
                                                    const v = Math.max(1, Math.min(50, parseInt(e.target.value) || 1));
                                                    onUpdate?.(id, { runTimes: v });
                                                }}
                                                className="nodrag h-6 w-10 rounded bg-black/30 border border-purple-500/20 text-center text-[10px] font-bold text-purple-200 focus:border-purple-500/50 outline-none"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[9px] text-purple-200/60 uppercase font-bold tracking-wider ml-0.5">Variation Prompt</label>
                                        <HighlighterInput
                                            className="bg-black/20 text-purple-100 placeholder-purple-300/20 text-[10px]"
                                            value={(nodeData.loopPrompt as string) || ''}
                                            onChange={(e: any) => onUpdate?.(id, { loopPrompt: e.target.value })}
                                            placeholder="Make each variation unique..."
                                            variables={displayVariables}
                                            // @ts-ignore
                                            inputRef={inputRefs.loopPrompt}
                                            onFocus={() => setActiveField('loopPrompt')}
                                        />
                                    </div>
                                    <div className="flex items-center gap-1.5 pt-1 border-t border-purple-500/10">
                                        <Sparkles className="w-3 h-3 text-purple-400/70" />
                                        <span className="text-[9px] text-purple-300/50">Outputs {nodeData.runTimes || 2} texts to connected nodes</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* User Prompt with Expand */}
                        <div className="relative">
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">User Prompt</label>
                                <button
                                    onClick={() => nodeData.onShowPromptModal?.(id, 'userPrompt', 'User Prompt')}
                                    className="text-[9px] text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors"
                                >
                                    <Maximize2 className="w-3 h-3" /> Expand
                                </button>
                            </div>
                            <textarea
                                ref={inputRefs.userPrompt as any}
                                className="nodrag nopan nowheel w-full p-2.5 bg-black/30 border border-white/10 rounded-lg text-white text-[11px] resize-y min-h-[80px] focus:border-blue-500/50 outline-none font-mono leading-relaxed placeholder:text-neutral-500 overflow-auto"
                                value={(nodeData.userPrompt as string) || ''}
                                onChange={(e) => onUpdate?.(id, { userPrompt: e.target.value })}
                                onFocus={(e) => {
                                    // Prevent auto-select-all on focus
                                    e.target.setSelectionRange(e.target.value.length, e.target.value.length);
                                    setActiveField('userPrompt');
                                }}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                                placeholder="Enter your prompt... Use {{variable}} for dynamic inputs"
                                style={{ maxHeight: 'none' }}
                            />
                            {/* Quick Variable Insert */}
                            {displayVariables.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                    {displayVariables.slice(0, 4).map((v: any) => (
                                        <button
                                            key={v.id}
                                            onClick={() => {
                                                const current = (nodeData.userPrompt as string) || '';
                                                onUpdate?.(id, { userPrompt: current + `{{${v.varPath}}}` });
                                            }}
                                            className="text-[8px] px-1.5 py-0.5 bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/30 rounded text-blue-200 transition-colors"
                                        >
                                            + {v.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Output Display */}
                        {nodeData.nodeOutput && (nodeData.nodeOutput.text || nodeData.nodeOutput.texts) && (
                            <div className="mt-2 p-2 bg-blue-500/10 border border-blue-500/20 rounded-lg">
                                <span className="text-[9px] font-bold text-blue-300 block mb-1 uppercase tracking-wider">Output</span>
                                <div className="max-h-[150px] overflow-y-auto custom-scrollbar text-[10px] text-blue-100 whitespace-pre-wrap font-mono">
                                    {nodeData.nodeOutput.texts ? nodeData.nodeOutput.texts.join('\n\n---\n\n') : nodeData.nodeOutput.text}
                                </div>
                            </div>
                        )}
                    </div>
                    );
                })()}

                {/* AI Image Node */}
                {type === 'ai-image' && (() => {
                    const selectedImageModel = nodeData.availableImageModels?.find((m: any) => m.modelId === nodeData.model);
                    return (
                    <div className="space-y-3">
                        {/* Connected Source Meta */}
                        {isSourceBatch && connectedFrom && (
                            <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 p-2.5 flex items-center gap-2.5 animate-pulse-slow">
                                <div className="p-1.5 bg-blue-500/20 rounded text-blue-300">
                                    <RefreshCw className="w-3.5 h-3.5" />
                                </div>
                                <div className="flex flex-col">
                                    <span className="text-[10px] font-bold text-blue-200">Batch Processing</span>
                                    <span className="text-[8px] text-blue-300/70">Generates images for each input from <span className="text-white">{connectedFrom.label}</span></span>
                                </div>
                            </div>
                        )}

                        <div className="relative">
                        <select
                            className="nodrag w-full px-2 py-1.5 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white focus:border-purple-500/50 outline-none"
                            value={nodeData.model || ''}
                            onChange={(e) => {
                                // Hard gate: a model without your key opens the setup modal instead of being selected.
                                const picked = nodeData.availableImageModels?.find((m: any) => m.modelId === e.target.value);
                                if (picked && !requireReady({ ...picked, type: 'image' })) return;
                                onUpdate?.(id, { model: e.target.value });
                            }}
                        >
                            <option value="">Select Model</option>
                            {sortByReadiness(nodeData.availableImageModels, 'image').map((m: any) => (
                                <option key={m.modelId} value={m.modelId}>{m.name} ({modelOptionNote({ ...m, type: 'image' })})</option>
                            ))}
                        </select>
                        {selectedImageModel && (
                            <div className="nodrag absolute right-8 top-1/2 -translate-y-1/2">
                                <ModelReadinessBadge model={{ ...selectedImageModel, type: 'image' }} compact />
                            </div>
                            )}
                        </div>

                        {/* Image Prompt - Expandable Design */}
                        <div className="relative">
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">Image Prompt</label>
                                <button
                                    onClick={() => nodeData.onShowPromptModal?.(id, 'prompt', 'Image Prompt')}
                                    className="text-[9px] text-purple-400 hover:text-purple-300 flex items-center gap-1 transition-colors"
                                >
                                    <Maximize2 className="w-3 h-3" /> Expand
                                </button>
                            </div>
                            {nodeData.upstreamVariables && nodeData.upstreamVariables.length > 0 && (
                                <div className="mb-2 p-1.5 rounded bg-purple-500/10 border border-purple-500/20 flex items-center gap-1.5">
                                    <Sparkles className="w-3 h-3 text-purple-400 shrink-0" />
                                    <span className="text-[8px] text-purple-200/80">Use <code className="bg-black/30 px-1 rounded">{'{{variable}}'}</code> for dynamic inputs</span>
                                </div>
                            )}
                            <textarea
                                ref={inputRefs.prompt as any}
                                className="nodrag nopan nowheel w-full p-2.5 bg-black/30 border border-white/10 rounded-lg text-white text-[11px] resize-y min-h-[80px] focus:border-purple-500/50 outline-none font-mono leading-relaxed placeholder:text-neutral-500 overflow-auto"
                                value={(nodeData.prompt as string) || ''}
                                onChange={(e) => onUpdate?.(id, { prompt: e.target.value })}
                                onFocus={(e) => {
                                    // Prevent auto-select-all on focus
                                    e.target.setSelectionRange(e.target.value.length, e.target.value.length);
                                    setActiveField('prompt');
                                }}
                                onMouseDown={(e) => {
                                    // Stop propagation to prevent react-flow from interfering
                                    e.stopPropagation();
                                }}
                                onClick={(e) => e.stopPropagation()}
                                placeholder="Describe the image you want to generate..."
                                style={{ maxHeight: 'none' }}
                            />
                            {/* Quick Variable Insert */}
                            {displayVariables.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                    {displayVariables.slice(0, 3).map((v: any) => (
                                        <button
                                            key={v.id}
                                            onClick={() => {
                                                const current = (nodeData.prompt as string) || '';
                                                onUpdate?.(id, { prompt: current + `{{${v.varPath}}}` });
                                            }}
                                            className="text-[8px] px-1.5 py-0.5 bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 rounded text-purple-200 transition-colors"
                                        >
                                            + {v.label}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {/* Reference Images */}
                            <div className="mt-2">
                                <div className="flex items-center justify-between mb-1">
                                    <label className="text-[9px] text-neutral-500">Reference Images</label>
                                    <label className="nodrag flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 cursor-pointer transition-colors text-[8px] text-purple-200">
                                        <Upload className="w-2.5 h-2.5" />
                                        Add
                                        <input
                                            type="file"
                                            accept="image/*"
                                            multiple
                                            className="hidden"
                                            onChange={(e) => {
                                                const files = Array.from(e.target.files || []);
                                                if (!files.length) return;
                                                const existing = (nodeData.referenceImages as string[]) || [];
                                                Promise.all(files.map(f => new Promise<string>((resolve) => {
                                                    const reader = new FileReader();
                                                    reader.onload = () => resolve(reader.result as string);
                                                    reader.readAsDataURL(f);
                                                }))).then(base64s => {
                                                    onUpdate?.(id, { referenceImages: [...existing, ...base64s].slice(0, 5) });
                                                });
                                                e.target.value = '';
                                            }}
                                        />
                                    </label>
                                </div>
                                {((nodeData.referenceImages as string[]) || []).length > 0 && (
                                    <div className="flex gap-1.5 flex-wrap">
                                        {((nodeData.referenceImages as string[]) || []).map((img: string, idx: number) => (
                                            <div key={idx} className="relative w-12 h-12 rounded-lg overflow-hidden border border-white/10 group/ref">
                                                <img src={img} alt="" className="w-full h-full object-cover" />
                                                <button
                                                    onClick={() => {
                                                        const refs = [...((nodeData.referenceImages as string[]) || [])];
                                                        refs.splice(idx, 1);
                                                        onUpdate?.(id, { referenceImages: refs });
                                                    }}
                                                    className="absolute inset-0 bg-black/60 opacity-0 group-hover/ref:opacity-100 flex items-center justify-center transition-opacity"
                                                >
                                                    <X className="w-3 h-3 text-red-400" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-[9px] text-neutral-500 block mb-1">Aspect Ratio</label>
                                <select
                                    className="nodrag w-full px-2 py-1.5 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-[10px]"
                                    value={nodeData.aspectRatio || '1:1'}
                                    onChange={(e) => onUpdate?.(id, { aspectRatio: e.target.value })}
                                >
                                    <option value="1:1">1:1 (Square)</option>
                                    <option value="16:9">16:9 (Landscape)</option>
                                    <option value="9:16">9:16 (Portrait)</option>
                                    <option value="4:3">4:3</option>
                                    <option value="3:4">3:4</option>
                                    <option value="21:9">21:9</option>
                                </select>
                            </div>
                            <div className="flex items-end gap-2">
                                <label className="flex items-center gap-1.5 cursor-pointer px-2 py-1.5 bg-black/20 border border-white/10 rounded-lg hover:border-purple-500/30 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={nodeData.imageLoopEnabled || false}
                                        onChange={(e) => onUpdate?.(id, { imageLoopEnabled: e.target.checked })}
                                        className="rounded border-white/20 bg-neutral-900"
                                    />
                                    <span className="text-[10px] text-neutral-400">Loop</span>
                                </label>
                            </div>
                        </div>

                        {/* Quality Selector */}
                        <div>
                            <label className="text-[9px] text-neutral-500 block mb-1.5 uppercase tracking-wider font-bold">Quality</label>
                            <div className="flex bg-black/20 p-1 rounded-lg gap-1">
                                {([
                                    { value: 'standard', label: 'Standard', res: '1K', mult: '1x' },
                                    { value: 'hd', label: 'HD', res: '2K', mult: '1.5x' },
                                    { value: 'ultra', label: 'Ultra', res: '4K', mult: '2x' },
                                ] as const).map(q => (
                                    <button
                                        key={q.value}
                                        onClick={() => onUpdate?.(id, { quality: q.value })}
                                        className={`flex-1 py-1.5 px-1 rounded text-center transition-all ${
                                            (nodeData.quality || 'standard') === q.value
                                                ? 'bg-purple-500 text-white shadow-md'
                                                : 'text-neutral-400 hover:bg-white/5 hover:text-neutral-300'
                                        }`}
                                    >
                                        <span className="text-[10px] font-bold block leading-tight">{q.label}</span>
                                        <span className="text-[8px] opacity-60 block leading-tight">{q.res}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Camera Angle Control */}
                        <div className="rounded-xl overflow-hidden border border-white/10 bg-black/20">
                            <button
                                onClick={() => onUpdate?.(id, { cameraAngleEnabled: !nodeData.cameraAngleEnabled })}
                                className={`w-full p-2 flex items-center justify-between transition-colors ${
                                    nodeData.cameraAngleEnabled ? 'bg-purple-500/20 border-b border-purple-500/10' : 'hover:bg-white/5'
                                }`}
                            >
                                <div className="flex items-center gap-2">
                                    <span className="text-sm">🎥</span>
                                    <span className="text-[10px] font-bold text-neutral-300">Camera Angle</span>
                                </div>
                                <div className={`w-7 h-4 rounded-full transition-colors flex items-center ${
                                    nodeData.cameraAngleEnabled ? 'bg-purple-500 justify-end' : 'bg-white/10 justify-start'
                                }`}>
                                    <div className="w-3 h-3 bg-white rounded-full mx-0.5 shadow-sm" />
                                </div>
                            </button>
                            {nodeData.cameraAngleEnabled && (
                                <div className="p-3 space-y-3">
                                    <CameraAngleSphere
                                        rotation={nodeData.cameraRotation ?? 0}
                                        tilt={nodeData.cameraTilt ?? 0}
                                        zoom={nodeData.cameraZoom ?? 20}
                                        size={130}
                                        onChange={({ rotation: r, tilt: t, zoom: z }) =>
                                            onUpdate?.(id, { cameraRotation: r, cameraTilt: t, cameraZoom: z })
                                        }
                                    />

                                    {/* Generated prompt preview */}
                                    <div className="p-2 bg-purple-500/10 border border-purple-500/20 rounded-lg">
                                        <span className="text-[8px] font-bold text-purple-400 uppercase tracking-wider block mb-1">Camera Prompt</span>
                                        <p className="text-[10px] text-purple-200 leading-relaxed">
                                            {getCameraAnglePrompt(
                                                nodeData.cameraRotation ?? 0,
                                                nodeData.cameraTilt ?? 0,
                                                nodeData.cameraZoom ?? 20
                                            )}
                                        </p>
                                    </div>

                                    {/* Generate from 12 best angles */}
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={nodeData.cameraBestAngles || false}
                                            onChange={(e) => onUpdate?.(id, { cameraBestAngles: e.target.checked })}
                                            className="rounded border-white/20 bg-neutral-900 text-purple-500"
                                        />
                                        <span className="text-[10px] text-neutral-400">Generate from 12 best angles</span>
                                    </label>
                                    {nodeData.cameraBestAngles && (
                                        <div className="grid grid-cols-4 gap-1">
                                            {BEST_ANGLES.map((a, i) => (
                                                <button
                                                    key={i}
                                                    onClick={() => onUpdate?.(id, { cameraRotation: a.rotation, cameraTilt: a.tilt, cameraZoom: a.zoom })}
                                                    className={`p-1.5 rounded text-[8px] font-medium border transition-colors ${
                                                        (nodeData.cameraRotation ?? 0) === a.rotation &&
                                                        (nodeData.cameraTilt ?? 0) === a.tilt &&
                                                        (nodeData.cameraZoom ?? 20) === a.zoom
                                                            ? 'bg-purple-500/30 border-purple-500/50 text-purple-200'
                                                            : 'bg-white/5 border-white/10 text-neutral-400 hover:bg-white/10'
                                                    }`}
                                                >
                                                    {a.label}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Image Loop Mode Panel */}
                        {nodeData.imageLoopEnabled && (
                            <div className="rounded-xl overflow-hidden border border-purple-500/30 bg-purple-500/10 shadow-lg shadow-purple-900/20">
                                <div className="p-2.5 bg-purple-500/20 flex items-center justify-between border-b border-purple-500/10">
                                    <div className="flex items-center gap-2">
                                        <RefreshCw className="w-3.5 h-3.5 text-purple-300" />
                                        <div className="flex flex-col leading-none gap-0.5">
                                            <span className="font-bold text-[11px] text-purple-100">Image Loop Mode</span>
                                            <span className="text-[8px] text-purple-300 opacity-80">Generates {nodeData.imageLoopCount || 2} unique images</span>
                                        </div>
                                    </div>
                                    <div className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/30 text-purple-200 font-mono text-[9px] font-bold">
                                        ×{nodeData.imageLoopCount || 2}
                                    </div>
                                </div>
                                <div className="p-3 space-y-3">
                                    <div className="space-y-1.5">
                                        <label className="text-[9px] text-purple-200/60 uppercase font-bold tracking-wider ml-0.5">Iterations</label>
                                        <div className="flex bg-black/20 p-1 rounded-lg gap-1 items-center">
                                            {[1, 2, 3, 4, 5].map(i => (
                                                <button
                                                    key={i}
                                                    onClick={() => onUpdate?.(id, { imageLoopCount: i })}
                                                    className={`h-6 flex-1 rounded text-[10px] font-bold transition-all ${(nodeData.imageLoopCount || 2) === i
                                                        ? 'bg-purple-500 text-white shadow-md'
                                                        : 'text-purple-300/50 hover:bg-purple-500/20 hover:text-purple-200'
                                                        }`}
                                                >
                                                    {i}
                                                </button>
                                            ))}
                                            <input
                                                type="number"
                                                min={1}
                                                max={50}
                                                value={nodeData.imageLoopCount || 2}
                                                onChange={(e) => {
                                                    const v = Math.max(1, Math.min(50, parseInt(e.target.value) || 1));
                                                    onUpdate?.(id, { imageLoopCount: v });
                                                }}
                                                className="nodrag h-6 w-10 rounded bg-black/30 border border-purple-500/20 text-center text-[10px] font-bold text-purple-200 focus:border-purple-500/50 outline-none"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <label className="text-[9px] text-purple-200/60 uppercase font-bold tracking-wider ml-0.5">Variation Prompt</label>
                                        <textarea
                                            className="nodrag w-full p-2.5 bg-black/20 border border-white/10 rounded-lg text-purple-100 placeholder-purple-300/20 text-[10px] resize-y min-h-[60px] focus:border-purple-500/50 outline-none"
                                            value={(nodeData.imageLoopPrompt as string) || ''}
                                            onChange={(e) => onUpdate?.(id, { imageLoopPrompt: e.target.value })}
                                            placeholder="Add variation instructions (e.g., 'different angle', 'varied lighting')"
                                        />
                                    </div>
                                    <div className="flex items-center gap-1.5 pt-1 border-t border-purple-500/10">
                                        <Sparkles className="w-3 h-3 text-purple-400/70" />
                                        <span className="text-[9px] text-purple-300/50">Outputs {nodeData.imageLoopCount || 2} unique images independently</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        <textarea
                            className="nodrag w-full p-2 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white resize-y min-h-[40px] focus:border-red-500/30 outline-none text-[10px]"
                            value={nodeData.negativePrompt || ''}
                            onChange={(e) => onUpdate?.(id, { negativePrompt: e.target.value })}
                            placeholder="Negative Prompt (Optional)..."
                        />

                        {/* Output Display */}
                        {nodeData.nodeOutput && (nodeData.nodeOutput.image || (nodeData.nodeOutput.images && nodeData.nodeOutput.images.length > 0)) && (
                            <div className="mt-2 p-2 bg-purple-500/10 border border-purple-500/20 rounded-lg">
                                <span className="text-[9px] font-bold text-purple-300 block mb-1 uppercase tracking-wider">Generated Result</span>
                                <div className="grid grid-cols-2 gap-1 max-h-[400px] overflow-y-auto custom-scrollbar">
                                    {(nodeData.nodeOutput.images || [nodeData.nodeOutput.image]).map((img: string, i: number) => (
                                        <a key={i} href={img} target="_blank" rel="noopener noreferrer" className="relative block aspect-square rounded overflow-hidden border border-purple-500/30 hover:border-purple-500 transition-colors">
                                            <img src={img} className="w-full h-full object-cover" alt="Generated" />
                                        </a>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                    );
                })()}

                {/* AI Video Node - Dynamic with Input Schema */}
                {type === 'ai-video' && (() => {
                    // Get selected model and its input schema (with safety checks)
                    const videoModels = Array.isArray(nodeData.availableVideoModels) ? nodeData.availableVideoModels : [];
                    const selectedModel = videoModels.find((m: any) => m?.modelId === (nodeData.videoModel || nodeData.model));
                    const inputSchema = selectedModel?.inputSchema || {};
                    const durationOptions = Array.isArray(inputSchema.duration?.values) ? inputSchema.duration.values : [5, 10];
                    const aspectOptions = Array.isArray(inputSchema.aspect_ratio?.values) ? inputSchema.aspect_ratio.values : ['16:9', '9:16', '1:1'];
                    const isI2V = selectedModel?.modelId?.includes?.('i2v') || selectedModel?.modelId?.includes?.('I2V') || selectedModel?.name?.includes?.('I2V') || false;
                    const isMotionControl = selectedModel?.modelId?.includes?.('motion-control') || false;

                    return (
                        <div className="space-y-2">
                            {/* Connected Input Indicator with Dynamic Type Detection */}
                            {connectedFrom && (
                                <div className={`p-2 rounded-lg flex items-center gap-2 ${
                                    connectedFrom.color.includes('purple') 
                                        ? 'bg-purple-500/10 border border-purple-500/20' 
                                        : connectedFrom.color.includes('cyan')
                                        ? 'bg-cyan-500/10 border border-cyan-500/20'
                                        : 'bg-neutral-500/10 border border-neutral-500/20'
                                }`}>
                                    {connectedFrom.color.includes('purple') ? (
                                        <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                                    ) : (
                                        <Video className="w-3.5 h-3.5 text-cyan-400" />
                                    )}
                                    <div className="flex-1">
                                        <span className={`text-[9px] font-bold block uppercase tracking-wider ${
                                            connectedFrom.color.includes('purple') ? 'text-purple-300' : 'text-cyan-300'
                                        }`}>
                                            {connectedFrom.color.includes('purple') ? 'Image Input' : 'Motion Reference'}
                                        </span>
                                        <span className={`text-[8px] ${
                                            connectedFrom.color.includes('purple') ? 'text-purple-200/70' : 'text-cyan-200/70'
                                        }`}>From: {connectedFrom.label}</span>
                                    </div>
                                </div>
                            )}

                            {/* Model selector with key readiness */}
                            <div className="relative">
                                <select
                                    className="nodrag w-full px-2 py-2 bg-gradient-to-r from-cyan-900/30 to-blue-900/30 backdrop-blur-sm border border-cyan-500/30 rounded-lg text-white focus:border-cyan-400 outline-none text-[11px] font-medium"
                                    value={nodeData.videoModel || nodeData.model || ''}
                                    onChange={(e) => {
                                        const model = videoModels.find((m: any) => m?.modelId === e.target.value);
                                        // Hard gate: a model without your key opens the setup modal instead of being selected.
                                        if (model && !requireReady({ ...model, type: 'video' })) return;
                                        onUpdate?.(id, { 
                                            videoModel: e.target.value,
                                            // Reset settings to model defaults
                                            videoDuration: model?.inputSchema?.duration?.default?.toString() || '5',
                                            aspectRatio: model?.inputSchema?.aspect_ratio?.default || '16:9'
                                        });
                                    }}
                                >
                                    <option value="">🎬 Select Video Model</option>
                                    {sortByReadiness(videoModels, 'video').map((m: any) => (
                                        <option key={m?.modelId || Math.random()} value={m?.modelId || ''}>
                                            {m?.name || 'Unknown'} ({modelOptionNote({ ...m, type: 'video' })})
                                        </option>
                                    ))}
                                </select>
                                {selectedModel && (
                                    <div className="nodrag absolute right-8 top-1/2 -translate-y-1/2">
                                        <ModelReadinessBadge model={{ ...selectedModel, type: 'video' }} compact />
                                    </div>
                                    )}
                            </div>

                            {/* Model Description */}
                            {selectedModel?.description && (
                                <div className="text-[9px] text-cyan-300/60 px-1 leading-tight">
                                    {selectedModel.description.substring(0, 80)}...
                                </div>
                            )}

                            {/* Video Prompt with Expand */}
                            <div className="relative">
                                <div className="flex items-center justify-between mb-1">
                                    <label className="text-[9px] font-bold text-neutral-500 uppercase tracking-wider">Video Prompt</label>
                                    <button
                                        onClick={() => nodeData.onShowPromptModal?.(id, 'prompt', 'Video Prompt')}
                                        className="text-[9px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition-colors"
                                    >
                                        <Maximize2 className="w-3 h-3" /> Expand
                                    </button>
                                </div>
                                <textarea
                                    ref={inputRefs.prompt as any}
                                    className="nodrag nopan nowheel w-full p-2 bg-black/30 border border-white/10 rounded-lg text-white text-[11px] resize-y min-h-[60px] focus:border-cyan-500/50 outline-none font-mono leading-relaxed placeholder:text-neutral-500"
                                    value={(nodeData.prompt as string) || ''}
                                    onChange={(e) => onUpdate?.(id, { prompt: e.target.value })}
                                    onFocus={() => setActiveField('prompt')}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    placeholder="Describe the motion and scene..."
                                />
                                {/* Quick Variable Insert */}
                                {displayVariables.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                        {displayVariables.slice(0, 3).map((v: any) => (
                                            <button
                                                key={v.id}
                                                onClick={() => {
                                                    const current = (nodeData.prompt as string) || '';
                                                    onUpdate?.(id, { prompt: current + `{{${v.varPath}}}` });
                                                }}
                                                className="text-[8px] px-1.5 py-0.5 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/30 rounded text-cyan-200 transition-colors"
                                            >
                                                + {v.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Dynamic Settings Grid - Based on Model Schema */}
                            <div className="grid grid-cols-2 gap-2">
                                {/* Aspect Ratio - Dynamic from Schema */}
                                <div>
                                    <label className="text-[9px] text-neutral-500 block mb-1">Aspect Ratio</label>
                                    <div className="flex bg-black/20 p-0.5 rounded-lg gap-0.5">
                                        {aspectOptions.slice(0, 3).map((ratio: string) => (
                                            <button
                                                key={ratio}
                                                onClick={() => onUpdate?.(id, { aspectRatio: ratio })}
                                                className={`flex-1 py-1.5 rounded text-[9px] font-bold transition-all ${
                                                    (nodeData.aspectRatio || '16:9') === ratio
                                                        ? 'bg-cyan-500 text-white shadow-md'
                                                        : 'text-cyan-300/50 hover:bg-cyan-500/20 hover:text-cyan-200'
                                                }`}
                                            >
                                                {ratio}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Duration - Dynamic from Schema */}
                                <div>
                                    <label className="text-[9px] text-neutral-500 block mb-1">Duration</label>
                                    <div className="flex bg-black/20 p-0.5 rounded-lg gap-0.5">
                                        {durationOptions.slice(0, 4).map((dur: number) => (
                                            <button
                                                key={dur}
                                                onClick={() => onUpdate?.(id, { videoDuration: dur.toString() })}
                                                className={`flex-1 py-1.5 rounded text-[9px] font-bold transition-all ${
                                                    (nodeData.videoDuration || '5') === dur.toString()
                                                        ? 'bg-cyan-500 text-white shadow-md'
                                                        : 'text-cyan-300/50 hover:bg-cyan-500/20 hover:text-cyan-200'
                                                }`}
                                            >
                                                {dur}s
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Camera Angle Control */}
                            <div className="rounded-xl overflow-hidden border border-white/10 bg-black/20">
                                <button
                                    onClick={() => onUpdate?.(id, { cameraAngleEnabled: !nodeData.cameraAngleEnabled })}
                                    className={`w-full p-2 flex items-center justify-between transition-colors ${
                                        nodeData.cameraAngleEnabled ? 'bg-cyan-500/20 border-b border-cyan-500/10' : 'hover:bg-white/5'
                                    }`}
                                >
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm">🎥</span>
                                        <span className="text-[10px] font-bold text-neutral-300">Camera Angle</span>
                                    </div>
                                    <div className={`w-7 h-4 rounded-full transition-colors flex items-center ${
                                        nodeData.cameraAngleEnabled ? 'bg-cyan-500 justify-end' : 'bg-white/10 justify-start'
                                    }`}>
                                        <div className="w-3 h-3 bg-white rounded-full mx-0.5 shadow-sm" />
                                    </div>
                                </button>
                                {nodeData.cameraAngleEnabled && (
                                    <div className="p-3 space-y-3">
                                        <CameraAngleSphere
                                            rotation={nodeData.cameraRotation ?? 0}
                                            tilt={nodeData.cameraTilt ?? 0}
                                            zoom={nodeData.cameraZoom ?? 20}
                                            size={130}
                                            onChange={({ rotation: r, tilt: t, zoom: z }) =>
                                                onUpdate?.(id, { cameraRotation: r, cameraTilt: t, cameraZoom: z })
                                            }
                                        />
                                        <div className="p-2 bg-cyan-500/10 border border-cyan-500/20 rounded-lg">
                                            <span className="text-[8px] font-bold text-cyan-400 uppercase tracking-wider block mb-1">Camera Prompt</span>
                                            <p className="text-[10px] text-cyan-200 leading-relaxed">
                                                {getCameraAnglePrompt(
                                                    nodeData.cameraRotation ?? 0,
                                                    nodeData.cameraTilt ?? 0,
                                                    nodeData.cameraZoom ?? 20
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Frame Inputs - Compact Inline Design */}
                            <div className="grid grid-cols-2 gap-2">
                                {/* Start Frame */}
                                <div className="relative group">
                                    <input
                                        type="file"
                                        id={`start-frame-${id}`}
                                        className="hidden"
                                        accept="image/*"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                                const reader = new FileReader();
                                                reader.onload = (ev) => onUpdate?.(id, { startFrameImage: ev.target?.result });
                                                reader.readAsDataURL(file);
                                            }
                                        }}
                                    />
                                    <label
                                        htmlFor={`start-frame-${id}`}
                                        className={`flex flex-col items-center justify-center h-16 rounded-lg border border-dashed cursor-pointer transition-all ${
                                            nodeData.startFrameImage || nodeData.imageSource
                                                ? 'border-cyan-500/50 bg-cyan-500/10'
                                                : 'border-white/10 hover:border-cyan-500/30 hover:bg-white/5'
                                        }`}
                                    >
                                        {nodeData.startFrameImage ? (
                                            <img src={nodeData.startFrameImage} alt="Start" className="w-full h-full object-cover rounded-lg" />
                                        ) : nodeData.imageSource ? (
                                            <div className="flex flex-col items-center">
                                                <div className="w-6 h-6 rounded-full bg-purple-500/30 flex items-center justify-center mb-1">
                                                    <ImageIcon className="w-3 h-3 text-purple-400" />
                                                </div>
                                                <span className="text-[8px] text-purple-300">Connected</span>
                                            </div>
                                        ) : (
                                            <>
                                                <Upload className="w-4 h-4 text-neutral-500 mb-1" />
                                                <span className="text-[8px] text-neutral-500">Start Frame</span>
                                            </>
                                        )}
                                    </label>
                                    {nodeData.startFrameImage && (
                                        <button
                                            onClick={() => onUpdate?.(id, { startFrameImage: null })}
                                            className="absolute -top-1 -right-1 p-0.5 bg-red-500/80 rounded-full text-white"
                                        >
                                            <X className="w-2.5 h-2.5" />
                                        </button>
                                    )}
                                </div>

                                {/* End Frame */}
                                <div className="relative group">
                                    <input
                                        type="file"
                                        id={`end-frame-${id}`}
                                        className="hidden"
                                        accept="image/*"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                                const reader = new FileReader();
                                                reader.onload = (ev) => onUpdate?.(id, { endFrameImage: ev.target?.result });
                                                reader.readAsDataURL(file);
                                            }
                                        }}
                                    />
                                    <label
                                        htmlFor={`end-frame-${id}`}
                                        className={`flex flex-col items-center justify-center h-16 rounded-lg border border-dashed cursor-pointer transition-all ${
                                            nodeData.endFrameImage
                                                ? 'border-cyan-500/50 bg-cyan-500/10'
                                                : 'border-white/10 hover:border-cyan-500/30 hover:bg-white/5'
                                        }`}
                                    >
                                        {nodeData.endFrameImage ? (
                                            <img src={nodeData.endFrameImage} alt="End" className="w-full h-full object-cover rounded-lg" />
                                        ) : (
                                            <>
                                                <Upload className="w-4 h-4 text-neutral-500 mb-1" />
                                                <span className="text-[8px] text-neutral-500">End Frame</span>
                                            </>
                                        )}
                                    </label>
                                    {nodeData.endFrameImage && (
                                        <button
                                            onClick={() => onUpdate?.(id, { endFrameImage: null })}
                                            className="absolute -top-1 -right-1 p-0.5 bg-red-500/80 rounded-full text-white"
                                        >
                                            <X className="w-2.5 h-2.5" />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Motion Transfer Section - For Motion Control Models */}
                            {isMotionControl && (
                                <div className="rounded-lg overflow-hidden border border-teal-500/30 bg-teal-500/10">
                                    <div className="p-2 bg-teal-500/20 flex items-center gap-2 border-b border-teal-500/10">
                                        <Film className="w-3.5 h-3.5 text-teal-300" />
                                        <span className="font-bold text-[10px] text-teal-100">Motion Transfer</span>
                                    </div>
                                    <div className="p-2 space-y-2">
                                        {/* Motion Video Upload */}
                                        <div className="relative">
                                            <input
                                                type="file"
                                                id={`motion-video-${id}`}
                                                className="hidden"
                                                accept="video/*"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (file) {
                                                        const reader = new FileReader();
                                                        reader.onload = (ev) => onUpdate?.(id, { motionVideoUrl: ev.target?.result });
                                                        reader.readAsDataURL(file);
                                                    }
                                                }}
                                            />
                                            <label
                                                htmlFor={`motion-video-${id}`}
                                                className={`flex items-center justify-center gap-2 w-full p-2 rounded-lg border border-dashed cursor-pointer transition-all ${
                                                    nodeData.motionVideoUrl
                                                        ? 'border-teal-500/50 bg-teal-500/10 text-teal-200'
                                                        : 'border-white/10 hover:border-teal-500/30 text-neutral-400'
                                                }`}
                                            >
                                                <Video className="w-3.5 h-3.5" />
                                                <span className="text-[10px]">
                                                    {nodeData.motionVideoUrl ? 'Motion Reference ✓' : 'Upload Motion Video'}
                                                </span>
                                            </label>
                                        </div>
                                        
                                        {/* Motion Strength Slider */}
                                        <div>
                                            <div className="flex justify-between text-[9px] mb-1">
                                                <span className="text-teal-300/70">Motion Strength</span>
                                                <span className="text-teal-200 font-bold">{nodeData.motionStrength || 50}%</span>
                                            </div>
                                            <input
                                                type="range"
                                                min="0"
                                                max="100"
                                                className="nodrag w-full h-1 bg-black/30 rounded-lg appearance-none cursor-pointer accent-teal-500"
                                                value={nodeData.motionStrength || 50}
                                                onChange={(e) => onUpdate?.(id, { motionStrength: parseInt(e.target.value) })}
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Advanced Settings Toggle */}
                            <details className="group">
                                <summary className="text-[9px] text-neutral-500 cursor-pointer hover:text-neutral-300 flex items-center gap-1">
                                    <Sparkles className="w-3 h-3" />
                                    Advanced Settings
                                </summary>
                                <div className="mt-2 space-y-2 pl-4 border-l border-white/10">
                                    {/* Negative Prompt */}
                                    <div>
                                        <label className="text-[9px] text-neutral-500 block mb-1">Negative Prompt</label>
                                        <textarea
                                            className="nodrag w-full p-2 bg-black/20 border border-white/10 rounded-lg text-white resize-none min-h-[40px] focus:border-red-500/30 outline-none text-[10px]"
                                            value={nodeData.negativePrompt || ''}
                                            onChange={(e) => onUpdate?.(id, { negativePrompt: e.target.value })}
                                            placeholder="What to avoid..."
                                        />
                                    </div>
                                    
                                    {/* Video Loop Option */}
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={nodeData.videoLoop || false}
                                            onChange={(e) => onUpdate?.(id, { videoLoop: e.target.checked })}
                                            className="rounded border-white/20 bg-neutral-900 w-3 h-3"
                                        />
                                        <span className="text-[10px] text-neutral-400">Loop Video</span>
                                    </label>
                                </div>
                            </details>

                            {/* Output Display */}
                            {nodeData.nodeOutput?.video && (
                                <div className="mt-2 p-2 bg-cyan-500/10 border border-cyan-500/20 rounded-lg">
                                    <span className="text-[9px] font-bold text-cyan-300 block mb-1 uppercase tracking-wider">Generated Video</span>
                                    <video src={nodeData.nodeOutput.video} controls className="w-full rounded border border-cyan-500/30" />
                                </div>
                            )}
                        </div>
                    );
                })()}

                {/* Motion Control Node */}
                {type === 'motion-control' && (
                    <div className="space-y-3">
                        {/* Connected Sources */}
                        {incomingEdges.length > 0 && (
                            <div className="space-y-2">
                                {incomingEdges.map((edge, idx) => {
                                    const sourceNode = nodes.find(n => n.id === edge.source);
                                    if (!sourceNode) return null;

                                    const isImageSource = sourceNode.type === 'ai-image';
                                    const isVideoSource = sourceNode.type === 'ai-video' || sourceNode.type === 'image-set';

                                    return (
                                        <div key={edge.id} className={`p-2 rounded-lg border flex items-center gap-2 ${isImageSource ? 'bg-purple-500/10 border-purple-500/20' : 'bg-cyan-500/10 border-cyan-500/20'
                                            }`}>
                                            {isImageSource ? (
                                                <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                                            ) : (
                                                <Video className="w-3.5 h-3.5 text-cyan-400" />
                                            )}
                                            <div className="flex-1">
                                                <span className={`text-[9px] font-bold block uppercase tracking-wider ${isImageSource ? 'text-purple-300' : 'text-cyan-300'
                                                    }`}>
                                                    {isImageSource ? 'Character Reference' : 'Motion Reference'}
                                                </span>
                                                <span className={`text-[8px] ${isImageSource ? 'text-purple-200/70' : 'text-cyan-200/70'
                                                    }`}>
                                                    From: {sourceNode.data.label as string || sourceNode.type}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Required Inputs Info */}
                        {incomingEdges.length === 0 && (
                            <div className="p-2 rounded-lg bg-teal-500/10 border border-teal-500/20">
                                <span className="text-[9px] font-bold text-teal-300 block mb-1 uppercase tracking-wider">Required Inputs</span>
                                <div className="text-[8px] text-teal-200/70 space-y-0.5">
                                    <div>• Character Image (from AI Image node)</div>
                                    <div>• Motion Video (from AI Video/Media node)</div>
                                </div>
                            </div>
                        )}

                        {/* Manual Input Fields */}
                        <div className="space-y-2">
                            <label className="text-[9px] font-bold text-neutral-500 block uppercase tracking-wider">Manual Inputs (Optional)</label>

                            {/* Character Image Upload */}
                            <div className="relative group">
                                <input
                                    type="file"
                                    id={`character-image-${id}`}
                                    className="hidden"
                                    accept="image/*"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            const reader = new FileReader();
                                            reader.onload = (ev) => onUpdate?.(id, { image: ev.target?.result });
                                            reader.readAsDataURL(file);
                                        }
                                    }}
                                />
                                <label
                                    htmlFor={`character-image-${id}`}
                                    className={`flex items-center justify-center gap-2 w-full p-2 rounded-lg border border-dashed cursor-pointer transition-all ${nodeData.image
                                        ? 'border-purple-500/50 bg-purple-500/10 text-purple-200'
                                        : 'border-white/10 hover:border-white/20 hover:bg-white/5 text-neutral-400 hover:text-neutral-200'
                                        }`}
                                >
                                    <ImageIcon className={`w-3.5 h-3.5 ${nodeData.image ? 'text-purple-400' : 'text-neutral-500 group-hover:text-purple-400'} transition-colors`} />
                                    <span className="text-[10px] font-medium">
                                        {nodeData.image ? 'Character Image Uploaded' : 'Upload Character Image'}
                                    </span>
                                </label>
                                {nodeData.image && (
                                    <button
                                        onClick={(e) => {
                                            e.preventDefault();
                                            onUpdate?.(id, { image: null });
                                        }}
                                        className="absolute -top-1 -right-1 p-1 bg-neutral-900 border border-white/10 rounded-full text-neutral-400 hover:text-red-400"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                            </div>

                            {/* Motion Video Upload */}
                            <div className="relative group">
                                <input
                                    type="file"
                                    id={`motion-video-${id}`}
                                    className="hidden"
                                    accept="video/*"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            const reader = new FileReader();
                                            reader.onload = (ev) => {
                                                const result = ev.target?.result;
                                                if (result) {
                                                    // Store video as first item in videos array
                                                    onUpdate?.(id, { videos: [result as string] });
                                                }
                                            };
                                            reader.readAsDataURL(file);
                                        }
                                    }}
                                />
                                <label
                                    htmlFor={`motion-video-${id}`}
                                    className={`flex items-center justify-center gap-2 w-full p-2 rounded-lg border border-dashed cursor-pointer transition-all ${nodeData.videos?.[0]
                                            ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200'
                                            : 'border-white/10 hover:border-white/20 hover:bg-white/5 text-neutral-400 hover:text-neutral-200'
                                        }`}
                                >
                                    <Video className={`w-3.5 h-3.5 ${nodeData.videos?.[0] ? 'text-cyan-400' : 'text-neutral-500 group-hover:text-cyan-400'} transition-colors`} />
                                    <span className="text-[10px] font-medium">
                                        {nodeData.videos?.[0] ? 'Motion Video Uploaded' : 'Upload Motion Video'}
                                    </span>
                                </label>
                                {nodeData.videos?.[0] && (
                                    <button
                                        onClick={(e) => {
                                            e.preventDefault();
                                            onUpdate?.(id, { videos: [] });
                                        }}
                                        className="absolute -top-1 -right-1 p-1 bg-neutral-900 border border-white/10 rounded-full text-neutral-400 hover:text-red-400"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                            </div>

                            {/* Optional Prompt */}
                            <div>
                                <label className="text-[9px] text-neutral-500 block mb-1">Prompt (Optional)</label>
                                <textarea
                                    className="nodrag w-full p-2 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white resize-y min-h-[60px] focus:border-teal-500/30 outline-none text-[10px]"
                                    value={nodeData.prompt || ''}
                                    onChange={(e) => onUpdate?.(id, { prompt: e.target.value })}
                                    placeholder="Additional instructions for motion transfer..."
                                />
                            </div>
                        </div>

                        {/* Motion Strength Control */}
                        <div>
                            <label className="text-[9px] text-neutral-500 block mb-1">Motion Strength</label>
                            <input
                                type="range"
                                min="0"
                                max="100"
                                className="nodrag w-full"
                                value={nodeData.motionStrength || 50}
                                onChange={(e) => onUpdate?.(id, { motionStrength: parseInt(e.target.value) })}
                            />
                            <div className="flex justify-between items-center mt-1">
                                <span className="text-[10px] text-neutral-400">{nodeData.motionStrength || 50}%</span>
                                <span className="text-[8px] text-neutral-500">
                                    {(nodeData.motionStrength || 50) < 30 ? 'Subtle' :
                                        (nodeData.motionStrength || 50) < 70 ? 'Moderate' : 'Strong'}
                                </span>
                            </div>
                        </div>

                        {/* Video Output */}
                        {nodeData.nodeOutput?.video && (
                            <div className="mt-2 p-2 bg-teal-500/10 border border-teal-500/20 rounded-lg">
                                <span className="text-[9px] font-bold text-teal-300 block mb-1 uppercase tracking-wider">Result</span>
                                <video src={nodeData.nodeOutput.video} controls className="w-full rounded border border-teal-500/30" />
                            </div>
                        )}
                    </div>
                )}

                {/* Text Input Node */}
                {type === 'text-input' && (
                    <div className="space-y-2">
                        <input
                            type="text"
                            className="nodrag w-full px-3 py-2 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white font-bold"
                            value={nodeData.label || 'Text Input'}
                            onChange={(e) => onUpdate?.(id, { label: e.target.value })}
                            placeholder="Label (e.g. Topic)"
                        />
                        <HighlighterInput
                            className="bg-black/20 text-white min-h-[60px]"
                            value={(nodeData.inputValue as string) || ''}
                            onChange={(e: any) => onUpdate?.(id, { inputValue: e.target.value })}
                            placeholder="Default Value..."
                            variables={displayVariables}
                            // @ts-ignore
                            inputRef={inputRefs.inputValue}
                            onFocus={() => setActiveField('inputValue')}
                        />
                    </div>
                )}

                {/* List Picker Node */}
                {type === 'list-picker' && (
                    <div className="space-y-2">
                        <input
                            type="text"
                            className="nodrag w-full px-3 py-2 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white"
                            value={nodeData.label || 'List Picker'}
                            onChange={(e) => onUpdate?.(id, { label: e.target.value })}
                        />
                        <div className="flex gap-2 text-[10px]">
                            <label className="flex items-center gap-1">
                                <input type="radio" checked={nodeData.selectionMode !== 'sequential'} onChange={() => onUpdate?.(id, { selectionMode: 'random' })} /> Random
                            </label>
                            <label className="flex items-center gap-1">
                                <input type="radio" checked={nodeData.selectionMode === 'sequential'} onChange={() => onUpdate?.(id, { selectionMode: 'sequential' })} /> Seq
                            </label>
                        </div>
                        <div className="flex items-center gap-2">
                            <label className="text-neutral-400">Pick:</label>
                            <input
                                type="number"
                                className="nodrag w-16 px-2 py-1 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg"
                                value={nodeData.pickCount || 1}
                                onChange={(e) => onUpdate?.(id, { pickCount: parseInt(e.target.value) })}
                                min={1}
                            />
                        </div>
                        <div className="flex justify-between items-center bg-black/20 p-1 rounded-lg mb-2">
                            <div className="flex gap-1">
                                <button
                                    className={`px-2 py-0.5 rounded text-[10px] transition-colors ${listMode === 'visual' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}
                                    onClick={() => setListMode('visual')}
                                >
                                    Visual
                                </button>
                                <button
                                    className={`px-2 py-0.5 rounded text-[10px] transition-colors ${listMode === 'raw' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-neutral-300'}`}
                                    onClick={() => setListMode('raw')}
                                >
                                    Raw Text
                                </button>
                            </div>
                            <label className="cursor-pointer text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-1 px-2">
                                <Upload className="w-3 h-3" /> Import
                                <input
                                    type="file"
                                    accept=".csv,.txt"
                                    className="hidden"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            const reader = new FileReader();
                                            reader.onload = (ev) => {
                                                const text = ev.target?.result as string;
                                                if (text) {
                                                    const lines = text.split(/\r?\n/).filter(line => line.trim() !== '');
                                                    onUpdate?.(id, { listItems: lines });
                                                }
                                            };
                                            reader.readAsText(file);
                                        }
                                    }}
                                />
                            </label>
                        </div>

                        {listMode === 'raw' ? (
                            <textarea
                                className="nodrag w-full px-3 py-2 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white min-h-[120px] font-mono text-[10px] whitespace-pre"
                                value={(nodeData.listItems || []).join('\n')}
                                onChange={(e) => onUpdate?.(id, { listItems: e.target.value.split('\n') })}
                                placeholder="Item 1&#10;Item 2&#10;Item 3"
                            />
                        ) : (
                            <div className="bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg overflow-hidden flex flex-col max-h-[160px]">
                                <div className="overflow-y-auto p-1 space-y-1 flex-1 custom-scrollbar">
                                    {(nodeData.listItems || []).map((item, idx) => (
                                        <div key={idx} className="group flex items-center justify-between p-1.5 bg-white/5 rounded hover:bg-white/10 border border-white/5 text-[10px]">
                                            <span className="truncate flex-1 text-neutral-300">{item}</span>
                                            <button
                                                className="p-1 text-neutral-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                                                onClick={() => {
                                                    const newItems = [...(nodeData.listItems || [])];
                                                    newItems.splice(idx, 1);
                                                    onUpdate?.(id, { listItems: newItems });
                                                }}
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    ))}
                                    {(nodeData.listItems || []).length === 0 && <div className="text-center text-neutral-600 py-4 italic text-[10px]">No items</div>}
                                </div>
                                <div className="p-1 border-t border-white/5">
                                    <input
                                        type="text"
                                        className="nodrag w-full bg-neutral-900 border border-white/10 rounded px-2 py-1 text-[10px] text-white focus:border-blue-500/50 outline-none"
                                        placeholder="+ Add item..."
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                const val = (e.target as HTMLInputElement).value.trim();
                                                if (val) {
                                                    onUpdate?.(id, { listItems: [...(nodeData.listItems || []), val] });
                                                    (e.target as HTMLInputElement).value = '';
                                                }
                                            }
                                        }}
                                    />
                                </div>
                            </div>
                        )}
                        <div className="text-[9px] text-neutral-500 text-right">
                            Count: {(nodeData.listItems || []).length}
                        </div>
                    </div>
                )}

                {/* Image Set Node */}
                {type === 'image-set' && (
                    <div className="space-y-3">
                        {/* Controls */}
                        <div className="flex gap-2 text-[10px]">
                            <select
                                className="nodrag bg-black/20 backdrop-blur-sm border border-white/10 rounded px-1 py-0.5 text-white flex-1"
                                value={nodeData.mode || 'random'}
                                onChange={(e) => onUpdate?.(id, { mode: e.target.value })}
                            >
                                <option value="random">Random</option>
                                <option value="sequential">Sequential</option>
                                <option value="all">All</option>
                            </select>
                            {nodeData.mode !== 'all' && (
                                <input
                                    type="number"
                                    className="nodrag w-12 bg-black/20 backdrop-blur-sm border border-white/10 rounded px-1"
                                    value={nodeData.pickCount || 1}
                                    onChange={(e) => onUpdate?.(id, { pickCount: parseInt(e.target.value) })}
                                    min={1}
                                />
                            )}
                        </div>

                        <select
                            className="nodrag w-full bg-black/20 backdrop-blur-sm border border-white/10 rounded px-2 py-1 text-[10px] text-white"
                            value={nodeData.imageCategory || 'none'}
                            onChange={(e) => onUpdate?.(id, { imageCategory: e.target.value })}
                        >
                            <option value="none">No Category</option>
                            <option value="style">Style Reference</option>
                            <option value="model">Character/Model</option>
                            <option value="clothing">Clothing/Outfit</option>
                            <option value="location">Location/Bg</option>
                        </select>

                        {/* Image Grid */}
                        <div className="grid grid-cols-3 gap-1 max-h-[150px] overflow-y-auto p-1 bg-neutral-950/30 rounded border border-white/5">
                            {(nodeData.images || []).map((img, idx) => (
                                <div key={idx} className="relative group aspect-square">
                                    <img src={img} className="w-full h-full object-cover rounded shadow-sm" alt="Set item" />
                                    <button
                                        className="absolute top-0 right-0 p-0.5 bg-red-500/80 text-white opacity-0 group-hover:opacity-100 transition-opacity rounded-bl"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            const newImages = [...(nodeData.images || [])];
                                            newImages.splice(idx, 1);
                                            onUpdate?.(id, { images: newImages });
                                        }}
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </div>
                            ))}
                            {/* Upload Button */}
                            <label className="flex flex-col items-center justify-center aspect-square border-2 border-dashed border-white/10 rounded hover:bg-white/5 cursor-pointer transition-colors text-neutral-500 hover:text-white">
                                <Upload className="w-4 h-4 mb-1" />
                                <span className="text-[8px]">Add</span>
                                <input
                                    type="file"
                                    className="hidden"
                                    multiple
                                    accept="image/*"
                                    onChange={(e) => {
                                        const files = Array.from(e.target.files || []);
                                        files.forEach(file => {
                                            const reader = new FileReader();
                                            reader.onload = (ev) => {
                                                const result = ev.target?.result as string;
                                                if (result) {
                                                    // Append to existing
                                                    onUpdate?.(id, { images: [...(nodeData.images || []), result] });
                                                }
                                            };
                                            reader.readAsDataURL(file);
                                        });
                                    }}
                                />
                            </label>
                        </div>
                    </div>
                )}

                {/* Telegram Node */}
                {type === 'telegram' && (
                    <div className="space-y-2">
                        {/* Setup Instructions Banner */}
                        <div className="p-2.5 bg-sky-500/10 border border-sky-500/20 rounded-lg">
                            <div className="flex items-start gap-2">
                                <Send className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
                                <div className="space-y-1.5 flex-1">
                                    <p className="text-[10px] text-sky-200 font-medium">Send workflow outputs to Telegram</p>
                                    <ol className="text-[9px] text-sky-300/80 space-y-0.5 list-decimal list-inside">
                                        <li>Open <a href="https://t.me/Flypic_bot" target="_blank" rel="noopener" className="underline hover:text-sky-200 font-medium">@Flypic_bot</a> and send <span className="font-mono bg-sky-500/20 px-1 rounded">/start</span></li>
                                        <li>Message <a href="https://t.me/userinfobot" target="_blank" rel="noopener" className="underline hover:text-sky-200">@userinfobot</a> to get your Chat ID</li>
                                        <li>Paste the Chat ID below</li>
                                    </ol>
                                    <div className="flex items-center gap-1.5 mt-1.5 p-1.5 bg-amber-500/10 border border-amber-500/20 rounded">
                                        <AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0" />
                                        <span className="text-[8px] text-amber-300/90">You must message the bot first or it can't send to you</span>
                                    </div>
                                    <div className="flex gap-1.5 mt-1">
                                        <a
                                            href="https://t.me/Flypic_bot"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 px-2 py-1 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/30 rounded text-[10px] text-sky-200 font-medium transition-colors"
                                        >
                                            <Send className="w-3 h-3" />
                                            Message Bot
                                        </a>
                                        <a
                                            href="https://t.me/userinfobot"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 px-2 py-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-[10px] text-neutral-300 font-medium transition-colors"
                                        >
                                            Get Chat ID
                                        </a>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <input
                            type="text"
                            className="nodrag w-full px-3 py-2 bg-black/20 backdrop-blur-sm border border-white/10 rounded-lg text-white"
                            value={nodeData.chatId || ''}
                            onChange={(e) => onUpdate?.(id, { chatId: e.target.value })}
                            placeholder="Chat ID (e.g. 123456789)"
                        />
                        <HighlighterInput
                            className="bg-black/20 text-white resize-y min-h-[60px]"
                            value={(nodeData.message as string) || ''}
                            onChange={(e: any) => onUpdate?.(id, { message: e.target.value })}
                            placeholder="Optional message... (leave blank to send only connected outputs)"
                            variables={displayVariables}
                            // @ts-ignore
                            inputRef={inputRefs.message}
                            onFocus={() => setActiveField('message')}
                        />
                        {/* Insert Var Button for Message */}
                        <div className="flex justify-end">
                            <div className="group relative inline-block">
                                <button className="text-[10px] text-sky-400 hover:text-sky-300 flex items-center gap-1"><List className="w-3 h-3" /> Insert Var</button>
                                <div className="hidden group-hover:block absolute right-0 top-full mt-1 w-48 bg-neutral-900 border border-white/10 rounded-lg shadow-xl z-50 p-1">
                                    {nodeData.upstreamVariables?.map(v => (
                                        <button
                                            key={v.id}
                                            onClick={() => handleInsertVariableLocal(v.varPath, 'message')}
                                            className="w-full text-left px-2 py-1.5 hover:bg-white/10 rounded text-[10px] flex items-center gap-2 truncate"
                                        >
                                            <div className={`w-1.5 h-1.5 rounded-full ${v.color}`} />
                                            {v.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* What will be sent indicator */}
                        {connectedFrom && (
                            <div className="text-[9px] text-neutral-400 flex items-center gap-1">
                                <Check className="w-3 h-3 text-green-400" />
                                Will send: text + images from "{connectedFrom.label}"
                            </div>
                        )}

                        {/* Output Display */}
                        {nodeData.nodeOutput && (
                            <div className={`mt-2 p-2 border rounded-lg ${(nodeData.nodeOutput.failCount || 0) > 0 ? 'bg-red-500/10 border-red-500/20' : 'bg-green-500/10 border-green-500/20'}`}>
                                <span className="text-[9px] font-bold block mb-1 uppercase tracking-wider text-neutral-400">Sent to Telegram</span>
                                <div className="text-[10px] space-y-0.5">
                                    {nodeData.nodeOutput.messageCount !== undefined && nodeData.nodeOutput.messageCount > 0 && (
                                        <div className="text-green-400 flex items-center gap-1">
                                            <Check className="w-3 h-3" /> {nodeData.nodeOutput.messageCount} message{nodeData.nodeOutput.messageCount !== 1 ? 's' : ''}
                                        </div>
                                    )}
                                    {nodeData.nodeOutput.imageCount !== undefined && nodeData.nodeOutput.imageCount > 0 && (
                                        <div className="text-green-400 flex items-center gap-1">
                                            <Check className="w-3 h-3" /> {nodeData.nodeOutput.imageCount} image{nodeData.nodeOutput.imageCount !== 1 ? 's' : ''}
                                        </div>
                                    )}
                                    {nodeData.nodeOutput.sentTo && (
                                        <div className="text-neutral-400">To: {nodeData.nodeOutput.sentTo}</div>
                                    )}
                                    {nodeData.nodeOutput.error && (
                                        <div className="text-red-400 mt-1">
                                            {nodeData.nodeOutput.error.includes('chat not found') ? (
                                                <div className="space-y-1">
                                                    <p>Chat not found — you must message the bot first.</p>
                                                    <a href="https://t.me/Flypic_bot" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 underline">
                                                        <Send className="w-3 h-3" /> Open @Flypic_bot and send /start
                                                    </a>
                                                </div>
                                            ) : nodeData.nodeOutput.error}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Variable System Footer */}
            {displayVariables.length > 0 && (
                <div className="px-3 py-2 border-t border-white/5 bg-black/10 backdrop-blur-sm rounded-b-2xl">
                    <div className="flex items-center gap-1.5 mb-2 text-neutral-500">
                        <Sparkles className="w-3 h-3 text-purple-400" />
                        <span className="text-[9px] uppercase font-bold tracking-wider">Input Variables</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {displayVariables.map((v: any) => (
                            <button
                                key={v.id}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleInsertVariableLocal(v.varPath);
                                }}
                                className={`group flex items-center gap-1 px-2 py-1 rounded-full border transition-all text-[9px] font-bold shadow-sm ${v.color === 'bg-orange-500' ? 'bg-orange-500/10 border-orange-500/20 text-orange-200 hover:bg-orange-500/20' : 'bg-white/5 border-white/10 text-neutral-300 hover:bg-white/10'}`}
                                title={`Insert ${v.label}`}
                            >
                                <span className={`w-3.5 h-3.5 flex items-center justify-center rounded-full text-[8px] font-bold ${v.color === 'bg-orange-500' ? 'bg-orange-500 text-white' : 'bg-neutral-600 text-white'}`}>
                                    {v.label && typeof v.label === 'string' && v.label.match(/\d+/) ? v.label.match(/\d+/)?.[0] : '?'}
                                </span>
                                <span className="truncate max-w-[100px]">{v.label}</span>
                                <span className="opacity-50 text-[8px] ml-0.5">→</span>
                            </button>
                        ))}
                    </div>

                    {/* Active Connections indicator if needed */}
                    {incomingEdges.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-white/5">
                            <div className="flex items-center gap-1 text-[8px] text-blue-400 font-medium">
                                <Activity className="w-3 h-3" />
                                <span>Active Connections</span>
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1">
                                {incomingEdges.map(e => {
                                    const src = nodes.find(n => n.id === e.source);
                                    return (
                                        <div key={e.id} className="px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-[8px] text-blue-200 flex items-center gap-1">
                                            <Check className="w-2 h-2" />
                                            {(src?.data.label as string) || src?.type}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Dynamic Output Handles */}
            {Array.from({ length: numOutputPorts }).map((_, i) => (
                <Handle
                    key={i}
                    type="source"
                    position={Position.Right}
                    id={`output-${i}`}
                    style={{
                        top: numOutputPorts === 1 ? '50%' : `${((i + 1) * 100) / (numOutputPorts + 1)}%`,
                    }}
                    className="!w-3 !h-3 !-right-1.5 !bg-neutral-400 !border-2 !border-neutral-900 hover:!bg-purple-400 transition-colors"
                />
            ))}
        </div>
    );
});

CustomWorkflowNode.displayName = 'CustomWorkflowNode';
