'use client';

import { handleFeatureLockedMessage } from '@/components/plans/featureUpgradeBus';
import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
    ReactFlow,
    Background,
    Controls,
    useNodesState,
    useEdgesState,
    addEdge,
    Connection,
    Edge,
    Node,
    MiniMap,
    ReactFlowProvider,
    useReactFlow
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import {
    Save, Play, X, Type, Image as ImageIcon, FormInput, List, Sparkles, LayoutTemplate, FolderOpen, Send, Shuffle, Trash2, History as HistoryIcon,
    Video, Film, Loader2, Copy, RefreshCw, Grid3X3, LayoutList, Search, Clock, Globe, Lock, MoreHorizontal, Eye, Download, Share2, Zap, ChevronRight, Plus, Workflow, AlertTriangle, Upload, Edit3
} from 'lucide-react';
import Dock from './Dock';
import StarBorder from './StarBorder';
import { useSearchParams, useRouter } from 'next/navigation';
import { Toast } from './ui/Toast';
import {
    getWorkflowModels,
    saveVisualWorkflow,
    loadVisualWorkflow,
    getUserVisualWorkflows,
    getPublicVisualWorkflows,
    deleteVisualWorkflow,
    executeNode,
    WorkflowNode,
    NodeConnection
} from '@/app/admin/visualWorkflowActions';
import { CustomWorkflowNode } from './CustomWorkflowNode';
import StickyNoteNode from './StickyNoteNode';
import CustomEdge from './CustomEdge';
import DataInspector from './DataInspector';
import { saveWorkflowExecution, getWorkflowExecutions, getExecutionDetails } from '@/app/admin/executionActions';
import { History, PlayCircle, AlertCircle as AlertIcon, CheckCircle2, KeyRound } from 'lucide-react';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { openProviderSetup } from './byok/providerSetupBus';
import { PROVIDER_CATALOG, type ProviderId } from '@/lib/byok/providers';
import { calculateWorkflowCost } from '@/app/admin/workflowCostActions';
import type { WorkflowCostResult, CostNode, CostEdge } from '@/lib/workflowUtils';
import { WorkflowCostContext } from './WorkflowCostContext';

interface SavedWorkflow {
    id: string;
    name: string;
    updatedAt: string;
    isPublic: boolean;
    isMine: boolean;
    thumbnail?: string | null;
    thumbnailType?: string | null;
}

interface ExtendedConnection extends NodeConnection {
    sourcePort?: number;
}

export default function WorkflowBuilder({ initialWorkflow }: { initialWorkflow?: any }) {
    return (
        <ReactFlowProvider>
            <WorkflowBuilderContent initialWorkflow={initialWorkflow} />
        </ReactFlowProvider>
    );
}

// ----------------------------------------------------------------------------
// Helper: Map data formats
// ----------------------------------------------------------------------------
const mapWorkflowNodeToReactFlow = (node: WorkflowNode): Node => {
    // Migration: Migrate 'items' to 'listItems' if present
    const data = { ...node.data, label: node.data.label || node.type } as any;
    if (data.items && !data.listItems) {
        data.listItems = data.items;
        delete data.items;
    }
    return {
        id: node.id,
        type: node.type,
        position: node.position,
        data,
    };
};

const mapReactFlowNodeToWorkflow = (node: Node): WorkflowNode => {
    // Strip out non-serializable properties (functions, React refs, etc.)
    // Also strip out large arrays that cause "Maximum array nesting exceeded" errors
    const { 
        onDelete, 
        onUpdate, 
        onSetTempSystemPrompt, 
        onShowSystemPromptModal, 
        onShowPromptModal,
        onInsertVariable,
        onInspect,
        availableTextModels,
        availableImageModels,
        availableVideoModels, // Strip this large array
        executing,
        nodeOutput,
        nodeExecutionData,
        upstreamVariables,
        inputSource,
        imageSource,
        ...serializableData 
    } = node.data as any;
    
    return {
        id: node.id,
        type: node.type as any,
        position: node.position,
        data: serializableData,
    };
};

const mapConnectionToEdge = (conn: NodeConnection): Edge => ({
    id: conn.id,
    source: conn.sourceId,
    target: conn.targetId,
    sourceHandle: (conn as ExtendedConnection).sourcePort !== undefined ? `output-${(conn as ExtendedConnection).sourcePort}` : undefined,
    animated: true,
    style: { stroke: '#a855f7', strokeWidth: 2 },
});

// ----------------------------------------------------------------------------
// Inner Component (Access to React Flow Context)
// ----------------------------------------------------------------------------
function WorkflowBuilderContent({ initialWorkflow }: { initialWorkflow?: any }) {
    // React Flow State
    const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
    const { fitView } = useReactFlow();

    // Application State
    const [availableTextModels, setAvailableTextModels] = useState<any[]>([]);
    const [availableImageModels, setAvailableImageModels] = useState<any[]>([]);
    const [availableVideoModels, setAvailableVideoModels] = useState<any[]>([]);
    const [savedWorkflows, setSavedWorkflows] = useState<SavedWorkflow[]>([]);
    const [isLoadingWorkflows, setIsLoadingWorkflows] = useState(false);
    const [executingNodeId, setExecutingNodeId] = useState<string | null>(null);
    const abortRef = useRef(false);
    const [workflowDescription, setWorkflowDescription] = useState('');
    const [workflowCategory, setWorkflowCategory] = useState('general');
    const WF_CATEGORIES = ['general', 'advertisement', 'clothing', 'music', 'social-media', 'graphic-design', 'photography', 'video', 'branding', 'ecommerce', 'automation'];
    const [isPublic, setIsPublic] = useState(false);
    const [isLoading, setIsLoading] = useState(false);

    // Calculate workflow cost
    const [costStats, setCostStats] = useState<WorkflowCostResult>({ totalCost: 0, nodeStats: {} });

    // Pure BYOK: which provider keys this workflow's AI nodes still need.
    const { statusFor } = useProviderReadiness();
    const missingProviders = useMemo(() => {
        const missing = new Set<ProviderId>();
        for (const n of nodes) {
            const d = n.data as any;
            const ref =
                n.type === 'ai-text' ? { modelId: d?.model, type: 'text', provider: availableTextModels.find((m: any) => m.modelId === d?.model || m.id === d?.model)?.provider }
                : n.type === 'ai-image' ? { modelId: d?.imageModel || d?.model, type: 'image', provider: availableImageModels.find((m: any) => m.modelId === (d?.imageModel || d?.model))?.provider }
                : n.type === 'ai-video' ? { modelId: d?.videoModel || d?.model, type: 'video', provider: availableVideoModels.find((m: any) => m.modelId === (d?.videoModel || d?.model))?.provider }
                : n.type === 'motion-control' ? { provider: 'replicate', type: 'video' }
                : null;
            if (!ref) continue;
            const r = statusFor(ref);
            if (r.status !== 'ready' && r.provider) missing.add(r.provider);
        }
        return [...missing];
    }, [nodes, statusFor, availableTextModels, availableImageModels, availableVideoModels]);
    const [isCalculatingCost, setIsCalculatingCost] = useState(false);

    // Debounced cost recalculation — avoids thrashing during drag/config changes
    useEffect(() => {
        if (nodes.length === 0) {
            setCostStats({ totalCost: 0, nodeStats: {} });
            return;
        }

        setIsCalculatingCost(true);
        const timer = setTimeout(async () => {
            try {
                // Strip large data and skip non-executable nodes
                const costNodes = nodes.filter(n => n.type !== 'sticky-note').map(n => {
                    const d = n.data as any;
                    return {
                        id: n.id,
                        type: n.type || 'default',
                        data: {
                            model: d?.model,
                            videoModel: d?.videoModel,
                            imageCount: d?.imageCount,
                            imageLoopEnabled: d?.imageLoopEnabled,
                            imageLoopCount: d?.imageLoopCount,
                            rerunEnabled: d?.rerunEnabled,
                            runTimes: d?.runTimes,
                            multiOutput: d?.multiOutput,
                            outputCount: d?.outputCount,
                            jsonOutput: d?.jsonOutput,
                            jsonOutputCount: d?.jsonOutputCount,
                            pickCount: d?.pickCount,
                            mode: d?.mode,
                            // For image-set: only pass the count, not the actual base64 data
                            images: d?.images ? new Array(d.images.length) : undefined,
                            listItems: d?.listItems ? new Array(d.listItems.length) : undefined,
                        },
                    };
                });
                const costEdges = edges.map(e => ({
                    source: e.source,
                    target: e.target
                }));

                const result = await calculateWorkflowCost(costNodes, costEdges);
                setCostStats(result);
            } catch (error) {
                console.error('Cost calculation error:', error);
                setCostStats({ totalCost: 0, nodeStats: {} });
            }
            setIsCalculatingCost(false);
        }, 300);

        return () => clearTimeout(timer);
    }, [nodes, edges]);
    const [executionResults, setExecutionResults] = useState<{ nodeId: string; output: any }[]>([]);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

    // UI State
    const [showSaveModal, setShowSaveModal] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [justSaved, setJustSaved] = useState(false);
    const [saveThumbnail, setSaveThumbnail] = useState<string | null>(null);
    const [saveThumbnailType, setSaveThumbnailType] = useState<string | null>(null);
    const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
    const [showLoadModal, setShowLoadModal] = useState(false);
    const [showRunModal, setShowRunModal] = useState(false);
    const [runModalInputs, setRunModalInputs] = useState<Record<string, Record<string, any>>>({});
    const [showResultsModal, setShowResultsModal] = useState(false);
    const [finalResults, setFinalResults] = useState<{ images: string[]; texts: string[] }>({ images: [], texts: [] });
    const [workflowName, setWorkflowName] = useState('');
    const [executions, setExecutions] = useState<any[]>([]); // History list
    const [systemPromptModal, setSystemPromptModal] = useState<{ open: boolean; nodeId: string | null; prompt: string }>({
        open: false, nodeId: null, prompt: ''
    });
    // New unified prompt modal with field support
    const [promptModal, setPromptModal] = useState<{ 
        open: boolean; 
        nodeId: string | null; 
        field: 'prompt' | 'userPrompt' | 'systemPrompt'; 
        title: string;
        value: string;
    }>({
        open: false, nodeId: null, field: 'prompt', title: 'Edit Prompt', value: ''
    });
    const [inspectorData, setInspectorData] = useState<any | null>(null);
    const [loadModalTab, setLoadModalTab] = useState<'mine' | 'templates' | 'recent'>('mine');
    const [workflowViewMode, setWorkflowViewMode] = useState<'grid' | 'list'>('grid');
    const [workflowSearchQuery, setWorkflowSearchQuery] = useState('');
    const [workflowSortBy, setWorkflowSortBy] = useState<'date' | 'name'>('date');
    const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
    const [selectedWorkflowPreview, setSelectedWorkflowPreview] = useState<SavedWorkflow | null>(null);

    const router = useRouter();
    const searchParams = useSearchParams();
    const workflowIdParam = searchParams.get('id');

    // Custom Nodes Memo
    const nodeTypes = useMemo(() => ({
        'ai-text': CustomWorkflowNode,
        'ai-image': CustomWorkflowNode,
        'ai-video': CustomWorkflowNode,
        'motion-control': CustomWorkflowNode,
        'text-input': CustomWorkflowNode,
        'list-picker': CustomWorkflowNode,
        'telegram': CustomWorkflowNode,
        'image-set': CustomWorkflowNode,
        'sticky-note': StickyNoteNode,
    }), []) as any; // Cast to any to avoid strict type mismatch with generic props

    // Custom Edge Types with delete button
    const edgeTypes = useMemo(() => ({
        default: CustomEdge,
    }), []);

    // Fetch Models & Init
    useEffect(() => {
        getWorkflowModels().then(models => {
            setAvailableTextModels(models.textModels);
            setAvailableImageModels(models.imageModels);
            setAvailableVideoModels(models.videoModels || []);
        });

        if (workflowIdParam) {
            // Optimization: Use server-fetched data if available and matches ID
            if (initialWorkflow && initialWorkflow.id === workflowIdParam) {
                // We're already on client, but we have server data
                handleLoadWorkflowFromData(initialWorkflow);
            } else {
                handleLoadWorkflow(workflowIdParam);
            }
        }
        refreshWorkflows();
    }, [workflowIdParam]);

    const handleLoadWorkflowFromData = (workflow: any) => {
        if (!workflow) return;
        setWorkflowName(workflow.name);
        setWorkflowDescription(workflow.description || '');
        setWorkflowCategory(workflow.category || 'general');
        setIsPublic(!!workflow.isPublic);
        setSaveThumbnail(workflow.thumbnail || null);
        setSaveThumbnailType(workflow.thumbnailType || null);

        // Parse nodes/edges
        let loadedNodes: WorkflowNode[] = [];
        let loadedConnections: NodeConnection[] = [];

        try {
            if (typeof workflow.nodes === 'string') {
                loadedNodes = JSON.parse(workflow.nodes);
            } else {
                loadedNodes = workflow.nodes as any; // Already object from server action? server action returns JSON object for JSON fields in Prisma? 
                // Prisma returns JSON fields as objects automatically if typed correctly, BUT `loadVisualWorkflow` return type might be inferred.
                // Let's assume it might depend on the wire format. Next.js serialization might keep it as object.
            }

            if (typeof workflow.connections === 'string') {
                loadedConnections = JSON.parse(workflow.connections);
            } else {
                loadedConnections = workflow.connections as any;
            }

            const rfNodes = loadedNodes.map(mapWorkflowNodeToReactFlow);
            const rfEdges = loadedConnections.map(mapConnectionToEdge);

            setNodes(rfNodes);
            setEdges(rfEdges);

            setTimeout(() => {
                fitView({ padding: 0.2 });
            }, 100);

        } catch (e) {
            console.error('Failed to parse workflow data', e);
            setToast({ message: 'Failed to parse workflow data', type: 'error' });
        }
    };

    // Load a workflow (now delegates to handleLoadWorkflowFromData)
    const handleLoadWorkflow = async (id: string) => {
        setIsLoading(true);
        try {
            const workflow = await loadVisualWorkflow(id);
            if (workflow) {
                handleLoadWorkflowFromData(workflow);
            }
        } catch (error) {
            console.error('Failed to load workflow:', error);
            setToast({ message: 'Failed to load workflow', type: 'error' });
        } finally {
            setIsLoading(false);
        }
    };

    const refreshWorkflows = async () => {
        setIsLoadingWorkflows(true);
        try {
            const [personal, publicWfs] = await Promise.all([
                getUserVisualWorkflows(),
                getPublicVisualWorkflows()
            ]);

            const dataset = new Map<string, SavedWorkflow>();

            // Process Personal
            personal.forEach((w: any) => {
                dataset.set(w.id, {
                    id: w.id,
                    name: w.name,
                    updatedAt: w.updatedAt.toString(),
                    isPublic: !!w.isPublic,
                    isMine: true,
                    thumbnail: w.thumbnail || null,
                    thumbnailType: w.thumbnailType || null,
                });
            });

            // Process Public (merge)
            publicWfs.forEach((w: any) => {
                const existing = dataset.get(w.id);
                if (existing) {
                    existing.isPublic = true; // Ensure flagged as public
                } else {
                    dataset.set(w.id, {
                        id: w.id,
                        name: w.name,
                        updatedAt: w.updatedAt.toString(),
                        isPublic: true,
                        isMine: false,
                        thumbnail: w.thumbnail || null,
                        thumbnailType: w.thumbnailType || null,
                    });
                }
            });

            // Sort by date desc
            const sorted = Array.from(dataset.values()).sort((a, b) =>
                new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
            );

            setSavedWorkflows(sorted);
        } catch (error) {
            console.error('Failed to fetch workflows:', error);
        } finally {
            setIsLoadingWorkflows(false);
        }
    };

    const refreshExecutions = async () => {
        if (!workflowIdParam) return;
        const history = await getWorkflowExecutions(workflowIdParam);
        setExecutions(history);
    };


    const handleLoadExecution = async (execId: string) => {
        const details = await getExecutionDetails(execId);
        if (details && details.executionData) {
            // Restore execution results for inspection
            const savedData = details.executionData as any[];
            if (Array.isArray(savedData)) {
                setExecutionResults(savedData);
                setToast({ message: `Loaded execution from ${new Date(details.startTime).toLocaleTimeString()}`, type: 'success' });
            }
        }
    };

    // ------------------------------------------------------------------------
    // Node Data Updates (Passing handlers to custom nodes)
    // ------------------------------------------------------------------------
    const updateNodeData = useCallback((id: string, newData: any) => {
        setNodes((nds) =>
            nds.map((node) => {
                if (node.id === id) {
                    return { ...node, data: { ...node.data, ...newData } };
                }
                return node;
            })
        );
    }, [setNodes]);

    const deleteNode = useCallback((id: string) => {
        setNodes((nds) => nds.filter((n) => n.id !== id));
        setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    }, [setNodes, setEdges]);

    // Inject handlers into node data
    useEffect(() => {
        // We only want to run this if meaningful context changed, to avoid loops.
        // However, updating `executing` or `nodeOutput` requires this.
        setNodes((nds) => nds.map(node => {
            const newNodeData = {
                ...node.data,
                onDelete: deleteNode,
                onUpdate: updateNodeData,
                onSetTempSystemPrompt: (text: string) => setSystemPromptModal(prev => ({ ...prev, prompt: text })),
                onShowSystemPromptModal: (id: string) => setSystemPromptModal(prev => ({ ...prev, open: true, nodeId: id })),
                onShowPromptModal: (nodeId: string, field: 'prompt' | 'userPrompt' | 'systemPrompt', title: string) => {
                    const targetNode = nds.find(n => n.id === nodeId);
                    const currentValue = targetNode?.data?.[field] as string || '';
                    setPromptModal({ open: true, nodeId, field, title, value: currentValue });
                },
                onInsertVariable: (nodeId: string, field: string, varPath: string) => {
                    const currentNode = nds.find(n => n.id === nodeId);
                    if (!currentNode) return;

                    const currentValue = (currentNode.data[field] as string) || '';
                    const newValue = currentValue + ` {{${varPath}}}`;
                    updateNodeData(nodeId, { [field]: newValue });
                    // Note: updateNodeData calls setNodes, so this is safe inside the handler, but not inside this effect.
                },
                availableTextModels,
                availableImageModels,
                availableVideoModels,
                executing: executingNodeId === node.id,
                nodeOutput: executionResults.find(r => r.nodeId === node.id)?.output,
                nodeExecutionData: (executionResults.find(r => r.nodeId === node.id) as any)?.executionData,
                onInspect: (data: any) => setInspectorData(data),
                upstreamVariables: getUpstreamVariables(node.id, nds, edges),
                inputSource: edges.find(e => e.target === node.id)?.source || null,
                imageSource: edges.find(e => e.target === node.id && (nds.find(n => n.id === e.source)?.type === 'ai-image' || nds.find(n => n.id === e.source)?.type === 'image-set'))?.source || null,
            };

            return { ...node, data: newNodeData };
        }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [edges, availableTextModels, availableImageModels, availableVideoModels, executingNodeId, executionResults, updateNodeData, deleteNode]);
    // Removed `nodes` from dependency to prevent loop. Using functional update in setNodes gets latest `nds`.

    // ------------------------------------------------------------------------
    // Connection Handling
    // ------------------------------------------------------------------------
    const onConnect = useCallback((params: Connection) => {
        if (params.source === params.target) return;
        setEdges((eds) => addEdge({ ...params, animated: true, style: { stroke: '#a855f7', strokeWidth: 2 } }, eds));
    }, [setEdges]);

    // Add node to canvas (for dock clicks)
    const addNodeToCanvas = useCallback((nodeType: string) => {
        const newNode: Node = {
            id: `node_${Date.now()}`,
            type: nodeType,
            position: {
                x: Math.random() * 400 + 100,
                y: Math.random() * 300 + 100
            },
            data: {
                label: nodeType,
                model: nodeType === 'ai-text' ? availableTextModels[0]?.id : 
                       nodeType === 'ai-image' ? availableImageModels[0]?.id : 
                       nodeType === 'ai-video' ? availableVideoModels[0]?.modelId : undefined,
                onDelete: deleteNode,
                onUpdate: updateNodeData,
                availableTextModels,
                availableImageModels,
                availableVideoModels,
            }
        };
        setNodes((nds) => [...nds, newNode]);
    }, [availableTextModels, availableImageModels, availableVideoModels, setNodes, deleteNode, updateNodeData]);

    // ------------------------------------------------------------------------
    // Actions: Add Node
    // ------------------------------------------------------------------------
    const addNode = (type: WorkflowNode['type']) => {
        const id = crypto.randomUUID();
        const newNode: Node = {
            id,
            type,
            position: { x: 100 + Math.random() * 50, y: 100 + Math.random() * 50 },
            data: {
                label: type === 'ai-text' ? 'AI Text Generator' :
                    type === 'ai-image' ? 'AI Image Generator' :
                        type === 'ai-video' ? 'AI Video Generator' :
                            type === 'motion-control' ? 'Motion Control' :
                                type === 'text-input' ? 'Text Input' :
                                    type === 'list-picker' ? 'List Picker' :
                                        type === 'telegram' ? 'Telegram Sender' :
                                            type === 'image-set' ? 'Media Picker' : 'Node',
                model: type === 'ai-text' ? 'google/gemini-2.0-flash-exp:free' : undefined,
                listItems: type === 'list-picker' ? ['Option 1', 'Option 2'] : undefined,
                maxContext: type === 'ai-text' ? 0 : undefined,
            },
        };
        setNodes((nds) => [...nds, newNode]);
    };

    // ------------------------------------------------------------------------
    // Logic: Save / Load / Execute
    // ------------------------------------------------------------------------
    // Save mode: 'update' (overwrite existing) or 'new' (create new copy)
    const [saveMode, setSaveMode] = useState<'update' | 'new'>('update');

    const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingThumbnail(true);
        try {
            let type = 'image';
            if (file.type.startsWith('video/')) type = 'video';
            else if (file.type === 'image/gif') type = 'gif';

            const formData = new FormData();
            formData.append('file', file);
            const res = await fetch('/api/upload', { method: 'POST', body: formData });
            if (res.ok) {
                const data = await res.json();
                setSaveThumbnail(data.url);
                setSaveThumbnailType(type);
            } else {
                setToast({ message: 'Failed to upload thumbnail', type: 'error' });
            }
        } catch (error) {
            console.error('Error uploading thumbnail:', error);
        } finally {
            setUploadingThumbnail(false);
        }
    };

    const handleSaveWorkflow = async (forceNew: boolean = false) => {
        if (!workflowName) {
            setToast({ message: 'Please enter a workflow name', type: 'error' });
            return;
        }

        setIsSaving(true);

        const workflowNodes = nodes.map(mapReactFlowNodeToWorkflow);
        const workflowConnections = edges.map(e => ({
            id: e.id,
            sourceId: e.source,
            targetId: e.target,
            sourcePort: e.sourceHandle ? parseInt(e.sourceHandle.replace('output-', '')) : undefined
        }));

        // Determine if we should update existing or create new
        const shouldUpdate = workflowIdParam && !forceNew;

        try {
            const result = await saveVisualWorkflow({
                nodes: workflowNodes,
                connections: workflowConnections,
                name: workflowName,
                description: workflowDescription,
                category: workflowCategory,
                isPublic: isPublic,
                id: shouldUpdate ? workflowIdParam : undefined,
                thumbnail: saveThumbnail,
                thumbnailType: saveThumbnailType,
            });

            if (result.success && 'id' in result) {
                const message = shouldUpdate
                    ? 'Workflow updated!'
                    : forceNew
                        ? 'Saved as new workflow!'
                        : 'Workflow saved!';
                setToast({ message, type: 'success' });
                setShowSaveModal(false);
                setJustSaved(true);
                setTimeout(() => setJustSaved(false), 2000);
                refreshWorkflows();

                // Navigate to the new workflow if we created a copy
                if (!shouldUpdate && result.id !== workflowIdParam) {
                    router.replace(`/app?mode=builder&id=${result.id}`);
                }
            } else if (!result.success && 'error' in result) {
                handleFeatureLockedMessage(result.error, 'visualWorkflows');
                setToast({ message: result.error, type: 'error' });
            } else {
                setToast({ message: 'Failed to save workflow', type: 'error' });
            }
        } catch (error: any) {
            console.error('Save workflow error:', error);
            setToast({ message: error.message || 'Failed to save workflow', type: 'error' });
        } finally {
            setIsSaving(false);
        }
    };



    const handleDeleteWorkflow = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (confirm('Are you sure you want to delete this workflow?')) {
            await deleteVisualWorkflow(id);
            setToast({ message: 'Workflow deleted', type: 'success' });
            refreshWorkflows();
        }
    };

    const stopWorkflow = () => {
        abortRef.current = true;
    };

    // Open run modal — extract editable fields from all nodes
    const openRunModal = () => {
        const inputs: Record<string, Record<string, any>> = {};
        for (const node of nodes) {
            if (node.type === 'sticky-note') continue;
            const d = node.data as any;
            const fields: Record<string, any> = {};
            switch (node.type) {
                case 'ai-text':
                    if (d.userPrompt) fields.userPrompt = d.userPrompt;
                    if (d.systemPrompt) fields.systemPrompt = d.systemPrompt;
                    break;
                case 'ai-image':
                    if (d.prompt) fields.prompt = d.prompt;
                    if (d.negativePrompt) fields.negativePrompt = d.negativePrompt;
                    break;
                case 'ai-video':
                    if (d.prompt) fields.prompt = d.prompt;
                    break;
                case 'text-input':
                    fields.inputValue = d.inputValue || '';
                    break;
                case 'list-picker':
                    fields.listItems = (d.listItems || []).join('\n');
                    break;
                case 'telegram':
                    // Always expose chatId in the Quick Run modal — public
                    // workflows ship with chatId stripped, and the viewer
                    // needs a way to supply their own at run time.
                    fields.chatId = d.chatId || '';
                    if (d.message) fields.message = d.message;
                    break;
            }
            if (Object.keys(fields).length > 0) {
                inputs[node.id] = fields;
            }
        }
        setRunModalInputs(inputs);
        setShowRunModal(true);
    };

    // Apply run modal inputs to nodes and execute
    const applyAndRun = () => {
        // Apply edits to node data
        for (const [nodeId, fields] of Object.entries(runModalInputs)) {
            const updates: any = { ...fields };
            // Convert list items back to array
            if (typeof updates.listItems === 'string') {
                updates.listItems = updates.listItems.split('\n').filter((l: string) => l.trim());
            }
            updateNodeData(nodeId, updates);
        }
        setShowRunModal(false);
        // Small delay to let state propagate before running
        setTimeout(() => runWorkflow(), 50);
    };

    const runWorkflow = async () => {
        // HARD GATE (pure BYOK): every AI node needs your own key for its provider.
        if (missingProviders.length) {
            openProviderSetup({ provider: missingProviders[0], modelName: workflowName || 'This workflow' });
            return;
        }
        abortRef.current = false;
        setExecutionResults([]);

        // Filter out sticky notes — they're visual-only, not executable
        const executableNodes = nodes.filter(n => n.type !== 'sticky-note');
        const workflowNodes = executableNodes.map(mapReactFlowNodeToWorkflow);
        const workflowConnections = edges
            .filter(e => executableNodes.some(n => n.id === e.source) && executableNodes.some(n => n.id === e.target))
            .map(e => ({
                id: e.id,
                sourceId: e.source,
                targetId: e.target,
                sourcePort: e.sourceHandle ? parseInt(e.sourceHandle.replace('output-', '')) : undefined
            }));

        try {
            const sortedIds = topologicalSort(workflowNodes, workflowConnections);
            const results: any[] = [];

            for (const nodeId of sortedIds) {
                // Check if user requested stop
                if (abortRef.current) {
                    setExecutingNodeId(null);
                    setToast({ message: 'Workflow stopped', type: 'info' });
                    return;
                }

                // Use flushSync to force immediate state update for animation
                flushSync(() => {
                    setExecutingNodeId(nodeId);
                });
                const node = workflowNodes.find(n => n.id === nodeId)!;

                // Variable resolution - only resolve text fields, don't copy large arrays like listItems
                const resolvedData: Record<string, any> = {};
                
                // Only copy and resolve string fields that need variable substitution
                if (typeof node.data.userPrompt === 'string') {
                    resolvedData.userPrompt = resolveVariables(node.data.userPrompt, results, workflowNodes);
                }
                if (typeof node.data.prompt === 'string') {
                    resolvedData.prompt = resolveVariables(node.data.prompt, results, workflowNodes);
                }
                if (typeof node.data.message === 'string') {
                    resolvedData.message = resolveVariables(node.data.message, results, workflowNodes);
                }
                if (typeof node.data.loopPrompt === 'string') {
                    resolvedData.loopPrompt = resolveVariables(node.data.loopPrompt, results, workflowNodes);
                }
                if (typeof node.data.inputValue === 'string') {
                    resolvedData.inputValue = resolveVariables(node.data.inputValue, results, workflowNodes);
                }
                // Copy image category for context injection
                if (node.data.imageCategory) {
                    resolvedData.imageCategory = node.data.imageCategory;
                }

                // Gather incoming data (Parity with server-side logic)
                const incomingConns = workflowConnections.filter(c => c.targetId === nodeId);
                const incomingTexts: string[] = [];
                const incomingImages: string[] = [];
                const inputDataLog: any = {};

                for (const conn of incomingConns) {
                    const sourceResult = results.find(r => r.nodeId === conn.sourceId);
                    if (sourceResult?.output) {
                        const out = sourceResult.output;
                        // Check if source node has multiple output ports (multiOutput mode)
                        const sourceNode = workflowNodes.find(n => n.id === conn.sourceId);
                        const hasMultiplePorts = sourceNode?.data?.multiOutput && (sourceNode?.data?.outputCount || 1) > 1;

                        if (out.texts && conn.sourcePort !== undefined && hasMultiplePorts) {
                            // Specific port on a multi-output node — push that single output
                            incomingTexts.push(out.texts[conn.sourcePort]);
                        } else if (Array.isArray(out.texts) && out.texts.length > 0) {
                            // Multiple texts (loop mode, multi-output, etc.) — push ALL
                            incomingTexts.push(...out.texts);
                        } else if (out.text) {
                            incomingTexts.push(out.text);
                        }
                        if (Array.isArray(out.images) && out.images.length > 0) {
                            incomingImages.push(...out.images);
                        } else if (out.image) {
                            incomingImages.push(out.image);
                        }
                    }
                }

                if (incomingTexts.length > 0) {
                    inputDataLog.text = incomingTexts.join('\n\n');
                    inputDataLog.texts = incomingTexts;
                }
                if (incomingImages.length > 0) {
                    inputDataLog.image = incomingImages[0];
                    inputDataLog.images = incomingImages;
                }

                // Combine config and inputs
                const combinedInput = { ...resolvedData, ...inputDataLog };

                // Track Start
                const startTime = Date.now();

                // Handle list-picker locally to avoid sending huge arrays to server
                let result: { success: boolean, output?: any, error?: string } | undefined = undefined;
                
                if (node.type === 'list-picker') {
                    // Execute list-picker client-side
                    const items = node.data.listItems || [];
                    const pickCount = node.data.pickCount || 1;
                    let output: any = { text: '' };
                    
                    if (items.length > 0) {
                        if (pickCount > 1) {
                            const texts: string[] = [];
                            if (node.data.selectionMode === 'random') {
                                const shuffled = [...items].sort(() => Math.random() - 0.5);
                                for (let i = 0; i < Math.min(pickCount, items.length); i++) {
                                    texts.push(shuffled[i]);
                                }
                            } else {
                                const startIdx = node.data.currentIndex || 0;
                                for (let i = 0; i < Math.min(pickCount, items.length); i++) {
                                    texts.push(items[(startIdx + i) % items.length]);
                                }
                            }
                            output = { texts, text: texts.join('\n\n') };
                        } else {
                            let selectedText = '';
                            if (node.data.selectionMode === 'random') {
                                const randomIdx = Math.floor(Math.random() * items.length);
                                selectedText = items[randomIdx];
                            } else {
                                const idx = (node.data.currentIndex || 0) % items.length;
                                selectedText = items[idx];
                            }
                            output = { text: selectedText };
                        }
                    }
                    result = { success: true, output };
                } else if (node.type === 'image-set') {
                    // Execute image-set client-side to avoid sending large image arrays
                    const images = node.data.images || [];
                    const pickCount = node.data.pickCount || 1;
                    const selectionMode = node.data.selectionMode || 'random';
                    let output: any = { images: [] };
                    
                    if (images.length > 0) {
                        const selectedImages: string[] = [];
                        if (selectionMode === 'random') {
                            const shuffled = [...images].sort(() => Math.random() - 0.5);
                            for (let i = 0; i < Math.min(pickCount, images.length); i++) {
                                selectedImages.push(shuffled[i]);
                            }
                        } else if (selectionMode === 'all') {
                            selectedImages.push(...images);
                        } else {
                            // Sequential
                            const startIdx = node.data.currentIndex || 0;
                            for (let i = 0; i < Math.min(pickCount, images.length); i++) {
                                selectedImages.push(images[(startIdx + i) % images.length]);
                            }
                        }
                        output = { 
                            images: selectedImages,
                            image: selectedImages[0] || null,
                            imageCategory: node.data.imageCategory || 'none'
                        };
                    }
                    result = { success: true, output };
                } else if (node.type === 'text-input') {
                    // Execute text-input client-side (simple passthrough)
                    result = { success: true, output: { text: node.data.inputValue || '' } };
                } else {
                    // Create minimal node for server action - ONLY include what's needed
                    const lightNode = {
                        id: node.id,
                        type: node.type,
                        position: node.position,
                        data: {
                            // Only include scalar values and small configs, NOT arrays
                            label: node.data.label,
                            model: node.data.model,
                            imageModel: node.data.imageModel, // For AI Image nodes
                            videoModel: node.data.videoModel, // For AI Video nodes
                            aspectRatio: node.data.aspectRatio,
                            prompt: node.data.prompt,
                            userPrompt: node.data.userPrompt,
                            systemPrompt: node.data.systemPrompt,
                            negativePrompt: node.data.negativePrompt,
                            message: node.data.message,
                            chatId: node.data.chatId,
                            imageCategory: node.data.imageCategory,
                            quality: node.data.quality,
                            loopEnabled: node.data.loopEnabled,
                            batchProcessing: node.data.batchProcessing,
                            // Image loop mode fields
                            imageLoopEnabled: node.data.imageLoopEnabled,
                            imageLoopCount: node.data.imageLoopCount,
                            imageLoopPrompt: node.data.imageLoopPrompt,
                            // AI Text rerun fields
                            rerunEnabled: node.data.rerunEnabled,
                            runTimes: node.data.runTimes,
                            loopPrompt: node.data.loopPrompt,
                            maxContext: node.data.maxContext,
                            multiOutput: node.data.multiOutput,
                            outputCount: node.data.outputCount,
                        }
                    };
                    // Collect available texts and images (as arrays for server to randomly pick from)
                    const availableTexts: string[] = Array.isArray(combinedInput.texts)
                        ? combinedInput.texts.filter((txt: any) => typeof txt === 'string')
                        : (typeof combinedInput.text === 'string' && combinedInput.text ? [combinedInput.text] : []);
                    const availableImages: string[] = Array.isArray(combinedInput.images)
                        ? combinedInput.images.filter((img: any) => typeof img === 'string')
                        : (typeof combinedInput.image === 'string' && combinedInput.image ? [combinedInput.image] : []);

                    // Create input with arrays for server to pick from randomly each iteration
                    // Server controls generation count via node.data.imageLoopCount
                    const lightInput: Record<string, any> = {
                        // Pass both single values (for backward compat) and arrays (for random picking)
                        text: availableTexts[0] || '',
                        texts: availableTexts.length > 0 ? availableTexts : undefined,
                        image: availableImages[0] || null,
                        images: availableImages.length > 0 ? availableImages : undefined,
                        imageCategory: typeof combinedInput.imageCategory === 'string' ? combinedInput.imageCategory : undefined,
                        // Include resolved prompts
                        userPrompt: typeof resolvedData.userPrompt === 'string' ? resolvedData.userPrompt : undefined,
                        prompt: typeof resolvedData.prompt === 'string' ? resolvedData.prompt : undefined,
                        message: typeof resolvedData.message === 'string' ? resolvedData.message : undefined,
                    };
                    
                    console.log(`[Workflow] Node ${node.type} execution:`, {
                        availableTexts: availableTexts.length,
                        availableImages: availableImages.length,
                        imageLoopEnabled: lightNode.data.imageLoopEnabled,
                        imageLoopCount: lightNode.data.imageLoopCount,
                    });
                    
                    // Single server call - server handles loop count and random picking
                    result = await executeNode(lightNode, lightInput);
                    console.log(`[Workflow] Node ${node.type} result:`, { success: result?.success, hasOutput: !!result?.output, images: result?.output?.images?.length, error: result?.error });
                }
                const endTime = Date.now();
                const duration = endTime - startTime;

                // Ensure result is defined (should always be at this point)
                if (!result) {
                    throw new Error('Execution result is undefined - this should not happen');
                }

                if (result.success) {
                    // Create full execution record - sanitize inputData to avoid arrays
                    const sanitizedInputData = {
                        text: combinedInput.text || '',
                        image: combinedInput.image || null,
                        imageCategory: combinedInput.imageCategory,
                        // Include counts for debugging, not full arrays
                        textsCount: Array.isArray(combinedInput.texts) ? combinedInput.texts.length : 0,
                        imagesCount: Array.isArray(combinedInput.images) ? combinedInput.images.length : 0,
                    };
                    const executionRecord = {
                        nodeLabel: node.data.label || node.type,
                        nodeType: node.type,
                        startTime,
                        endTime,
                        duration,
                        status: 'success',
                        inputData: sanitizedInputData, // Sanitized - no large arrays
                        output: result.output
                    };

                    results.push({ nodeId, output: result.output, executionData: executionRecord }); // Store metadata in results map if needed, but we mostly use state

                    // Update state incrementally
                    setExecutionResults(prev => [
                        ...prev.filter(p => p.nodeId !== nodeId),
                        { nodeId, output: result.output, executionData: executionRecord }
                    ]);
                } else {
                    // Sanitize inputData for error record too
                    const sanitizedErrorInputData = {
                        text: combinedInput.text || '',
                        image: combinedInput.image || null,
                        imageCategory: combinedInput.imageCategory,
                        textsCount: Array.isArray(combinedInput.texts) ? combinedInput.texts.length : 0,
                        imagesCount: Array.isArray(combinedInput.images) ? combinedInput.images.length : 0,
                    };
                    const errorRecord = {
                        nodeLabel: node.data.label || node.type,
                        nodeType: node.type,
                        startTime,
                        endTime,
                        duration,
                        status: 'error',
                        error: result.error,
                        inputData: sanitizedErrorInputData,
                        output: null
                    };
                    // Update state with error
                    setExecutionResults(prev => [
                        ...prev.filter(p => p.nodeId !== nodeId),
                        { nodeId, output: null, executionData: errorRecord }
                    ]);
                    handleFeatureLockedMessage(result.error, 'workflows');
                    throw new Error(result.error || 'Unknown error');
                }

                // Check abort after node execution
                if (abortRef.current) {
                    setExecutingNodeId(null);
                    setToast({ message: 'Workflow stopped', type: 'info' });
                    return;
                }

                // Brief delay for visual feedback (reduced from 500ms for speed)
                await new Promise(r => setTimeout(r, 150));
            }

            setExecutingNodeId(null);

            // Collect all generated images and text outputs for results modal
            const collectedImages: string[] = [];
            const collectedTexts: string[] = [];
            for (const r of results) {
                if (r.output?.image) collectedImages.push(r.output.image);
                if (r.output?.images?.length) collectedImages.push(...r.output.images);
                if (r.output?.text && typeof r.output.text === 'string') collectedTexts.push(r.output.text);
            }
            if (collectedImages.length > 0 || collectedTexts.length > 0) {
                setFinalResults({ images: collectedImages, texts: collectedTexts });
                setShowResultsModal(true);
            } else {
                setToast({ message: 'Workflow executed successfully', type: 'success' });
            }

            // SAVING HISTORY
            if (workflowIdParam) {
                // Prepare lightweight data for history (strip large arrays to avoid nesting errors)
                const snapshotNodes = workflowNodes.map(n => ({
                    id: n.id,
                    type: n.type,
                    position: n.position,
                    data: {
                        label: n.data.label,
                        model: n.data.model,
                        // Don't include listItems, images, etc. - too large
                    }
                }));
                const snapshotConnections = workflowConnections;
                // Simplify results to avoid deep nesting
                const simplifiedResults = results.map(r => ({
                    nodeId: r.nodeId,
                    output: r.output ? {
                        text: r.output.text,
                        image: r.output.image,
                        images: r.output.images || null,
                    } : null
                }));

                await saveWorkflowExecution({
                    workflowId: workflowIdParam,
                    workflowName: workflowName || 'Untitled Workflow',
                    nodes: snapshotNodes,
                    connections: snapshotConnections,
                    executionData: simplifiedResults,
                    status: 'success',
                    startTime: Date.now() - 1000,
                    endTime: Date.now(),
                });
                refreshExecutions();

                // Auto-set workflow thumbnail from first generated image
                const firstImage = results.find(r => r.output?.image || (r.output?.images && r.output.images.length > 0))?.output;
                const thumbnailUrl = firstImage?.image || firstImage?.images?.[0];
                if (thumbnailUrl && typeof thumbnailUrl === 'string' && thumbnailUrl.startsWith('http')) {
                    try {
                        await saveVisualWorkflow({
                            id: workflowIdParam,
                            name: workflowName || 'Untitled Workflow',
                            nodes: nodes.map(mapReactFlowNodeToWorkflow),
                            connections: workflowConnections,
                            thumbnail: thumbnailUrl,
                            thumbnailType: 'image',
                        });
                        refreshWorkflows();
                    } catch (e) {
                        // Non-critical — don't block on thumbnail save failure
                    }
                }
            }

        } catch (error: any) {
            setExecutingNodeId(null);
            setToast({ message: `Execution failed: ${error.message}`, type: 'error' });

            // Save Failed Execution (lightweight to avoid nesting errors)
            if (workflowIdParam) {
                const snapshotNodes = workflowNodes.map(n => ({
                    id: n.id,
                    type: n.type,
                    position: n.position,
                    data: { label: n.data.label, model: n.data.model }
                }));
                const simplifiedResults = executionResults.map(r => ({
                    nodeId: r.nodeId,
                    output: r.output ? { text: r.output.text, image: r.output.image, images: r.output.images || null } : null
                }));
                await saveWorkflowExecution({
                    workflowId: workflowIdParam,
                    workflowName: workflowName || 'Untitled Workflow',
                    nodes: snapshotNodes,
                    connections: workflowConnections,
                    executionData: simplifiedResults,
                    status: 'error',
                    error: error.message,
                    startTime: Date.now() - 1000,
                    endTime: Date.now(),
                });
                refreshExecutions();
            }
        }
    };

    // ------------------------------------------------------------------------
    // Copy/Paste selected nodes
    // ------------------------------------------------------------------------
    const copySelectedNodes = () => {
        const selected = nodes.filter(n => n.selected);
        if (selected.length === 0) return;
        const selectedIds = new Set(selected.map(n => n.id));
        const relevantEdges = edges.filter(e => selectedIds.has(e.source) && selectedIds.has(e.target));
        const payload = { nodes: selected.map(n => ({ ...n, data: { ...n.data, onDelete: undefined, onUpdate: undefined, availableTextModels: undefined, availableImageModels: undefined, availableVideoModels: undefined } })), edges: relevantEdges };
        navigator.clipboard.writeText(JSON.stringify(payload));
        setToast({ message: `Copied ${selected.length} node(s)`, type: 'success' });
    };

    const pasteNodes = async () => {
        try {
            const text = await navigator.clipboard.readText();
            const payload = JSON.parse(text);
            if (!payload.nodes || !Array.isArray(payload.nodes)) return;
            const idMap = new Map<string, string>();
            const offset = 50 + Math.random() * 50;
            const newNodes = payload.nodes.map((n: any) => {
                const newId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                idMap.set(n.id, newId);
                return { ...n, id: newId, selected: true, position: { x: (n.position?.x || 0) + offset, y: (n.position?.y || 0) + offset }, data: { ...n.data, onDelete: deleteNode, onUpdate: updateNodeData } };
            });
            const newEdges = (payload.edges || []).map((e: any) => ({
                ...e, id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                source: idMap.get(e.source) || e.source, target: idMap.get(e.target) || e.target,
            })).filter((e: any) => idMap.has(e.source) || newNodes.some((n: any) => n.id === e.source));
            setNodes(prev => [...prev.map(n => ({ ...n, selected: false })), ...newNodes]);
            setEdges(prev => [...prev, ...newEdges]);
            setToast({ message: `Pasted ${newNodes.length} node(s)`, type: 'success' });
        } catch { setToast({ message: 'Nothing to paste', type: 'error' }); }
    };

    // ------------------------------------------------------------------------
    // Export/Import workflow JSON
    // ------------------------------------------------------------------------
    const exportWorkflow = () => {
        const workflow = {
            name: workflowName || 'Untitled Workflow',
            description: workflowDescription,
            category: workflowCategory,
            nodes: nodes.map(n => ({ ...n, data: { ...n.data, onDelete: undefined, onUpdate: undefined, availableTextModels: undefined, availableImageModels: undefined, availableVideoModels: undefined, nodeOutput: undefined, nodeExecutionData: undefined, executing: undefined, referenceImages: undefined } })),
            edges,
            exportedAt: new Date().toISOString(),
            version: 1,
        };
        const blob = new Blob([JSON.stringify(workflow, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(workflowName || 'workflow').replace(/[^a-z0-9]/gi, '-').toLowerCase()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setToast({ message: 'Workflow exported', type: 'success' });
    };

    const importWorkflow = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const data = JSON.parse(ev.target?.result as string);
                if (!data.nodes || !Array.isArray(data.nodes)) throw new Error('Invalid workflow file');
                setWorkflowName(data.name || 'Imported Workflow');
                setWorkflowDescription(data.description || '');
                if (data.category) setWorkflowCategory(data.category);
                const importedNodes = data.nodes.map((n: any) => ({
                    ...n, data: { ...n.data, onDelete: deleteNode, onUpdate: updateNodeData },
                }));
                setNodes(importedNodes);
                setEdges(data.edges || []);
                setToast({ message: `Imported "${data.name || 'workflow'}" (${importedNodes.length} nodes)`, type: 'success' });
            } catch (err) {
                setToast({ message: 'Invalid workflow file', type: 'error' });
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    // Keyboard shortcuts
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'c') { const sel = nodes.filter(n => n.selected); if (sel.length > 0) { e.preventDefault(); copySelectedNodes(); } }
            if ((e.ctrlKey || e.metaKey) && e.key === 'v') { e.preventDefault(); pasteNodes(); }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [nodes, edges]);

    // ------------------------------------------------------------------------
    // Render
    // ------------------------------------------------------------------------
    return (
        <WorkflowCostContext.Provider value={costStats}>
            <div className="flex h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-[#0a0a0a] to-black text-white overflow-hidden font-sans selection:bg-purple-500/30">
                {/* Background Ambient Glows */}
                <div className="fixed inset-0 pointer-events-none">
                    <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-500/10 blur-[120px] rounded-full mix-blend-screen" />
                    <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-500/10 blur-[120px] rounded-full mix-blend-screen" />
                </div>


                {/* Main Canvas Area */}
                <div className="flex-1 relative bg-transparent">
                    {/* Top Toolbar */}
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 p-1.5 bg-black/10 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl">
                        <button onClick={() => { refreshWorkflows(); setShowLoadModal(true); }} className="p-2 hover:bg-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors" title="Load"><FolderOpen className="w-4 h-4" /></button>
                        <button onClick={exportWorkflow} className="p-2 hover:bg-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors" title="Export as JSON"><Download className="w-4 h-4" /></button>
                        <label className="p-2 hover:bg-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors cursor-pointer" title="Import JSON">
                            <Upload className="w-4 h-4" />
                            <input type="file" accept=".json" onChange={importWorkflow} className="hidden" />
                        </label>
                        <div className="w-px h-6 bg-white/10 mx-1" />
                        <input
                            type="text"
                            value={workflowName}
                            onChange={(e) => setWorkflowName(e.target.value)}
                            placeholder="Untitled Workflow"
                            className="bg-transparent border-none text-sm font-medium text-white placeholder-neutral-500 focus:ring-0 w-40 text-center"
                        />
                        <div className="w-px h-6 bg-white/10 mx-1" />

                        {/* Key readiness: every AI node runs on your own provider key */}
                        <button
                            type="button"
                            data-testid="workflow-readiness"
                            data-status={missingProviders.length ? 'setup-needed' : 'ready'}
                            onClick={() => openProviderSetup(missingProviders.length ? { provider: missingProviders[0], modelName: workflowName || 'This workflow' } : {})}
                            title={missingProviders.length
                                ? `Add your ${missingProviders.map(p => PROVIDER_CATALOG[p].name).join(' + ')} key to run this workflow`
                                : 'Unlimited with your own keys'}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
                                missingProviders.length
                                    ? 'text-amber-300 bg-amber-500/10 hover:bg-amber-500/20'
                                    : 'text-emerald-300 hover:bg-white/5'
                            }`}
                        >
                            <KeyRound className="w-3.5 h-3.5" />
                            {missingProviders.length ? 'Setup needed' : 'Ready'}
                        </button>

                        <div className="w-px h-6 bg-white/10 mx-1" />
                        {workflowIdParam ? (
                            <>
                                <button
                                    onClick={() => { if (workflowName) handleSaveWorkflow(false); else setShowSaveModal(true); }}
                                    disabled={isSaving}
                                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition-colors disabled:opacity-50 ${
                                        justSaved ? 'bg-emerald-500/20 text-emerald-400' : 'hover:bg-white/10 text-neutral-400 hover:text-white'
                                    }`}
                                    title="Save changes to current workflow"
                                >
                                    {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" /> : justSaved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                                    <span className="text-[10px] font-medium hidden sm:inline">{justSaved ? 'Saved' : 'Save'}</span>
                                </button>
                                <button
                                    onClick={() => setShowSaveModal(true)}
                                    className="flex items-center gap-1.5 px-2.5 py-1.5 hover:bg-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors"
                                    title="Save as new copy or edit settings"
                                >
                                    <Copy className="w-3.5 h-3.5" />
                                    <span className="text-[10px] font-medium hidden sm:inline">Save As</span>
                                </button>
                            </>
                        ) : (
                            <button
                                onClick={() => setShowSaveModal(true)}
                                className="flex items-center gap-1.5 px-2.5 py-1.5 hover:bg-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors"
                                title="Save workflow"
                            >
                                <Save className="w-3.5 h-3.5" />
                                <span className="text-[10px] font-medium hidden sm:inline">Save</span>
                            </button>
                        )}
                        {executingNodeId !== null ? (
                            <button
                                onClick={stopWorkflow}
                                className="flex items-center gap-2 px-3 py-1.5 text-white text-xs font-bold rounded-xl transition-all shadow-lg bg-red-600 hover:bg-red-500 hover:shadow-red-500/25"
                            >
                                <X className="w-3 h-3" strokeWidth={3} />
                                Stop
                            </button>
                        ) : (
                            <button
                                onClick={openRunModal}
                                className="flex items-center gap-2 px-3 py-1.5 text-white text-xs font-bold rounded-xl transition-all shadow-lg bg-purple-600 hover:bg-purple-500 hover:shadow-purple-500/25"
                            >
                                <Play className="w-3 h-3 fill-current" /> Run
                            </button>
                        )}
                    </div>

                    {/* React Flow Canvas */}
                    <div className="w-full h-full">
                        <ReactFlow
                            nodes={nodes}
                            edges={edges}
                            onNodesChange={onNodesChange}
                            onEdgesChange={onEdgesChange}
                            onConnect={onConnect}
                            nodeTypes={nodeTypes}
                            edgeTypes={edgeTypes}
                            fitView
                            className="bg-transparent"
                            minZoom={0.2}
                            maxZoom={2}
                            defaultEdgeOptions={{
                                type: 'default',
                                animated: true,
                                style: { stroke: '#a855f7', strokeWidth: 2 },
                            }}
                        >
                            <Background color="#333" gap={20} />
                            <Controls className="!bg-black/20 !backdrop-blur-md !border-white/10 !fill-white !rounded-xl overflow-hidden" />
                            <MiniMap
                                className="!bg-black/20 !backdrop-blur-md !border-white/10 !rounded-xl"
                                maskColor="rgba(0,0,0, 0.7)"
                                nodeColor={(n) => {
                                    if (n.type === 'ai-text') return '#3b82f6';
                                    if (n.type === 'ai-image') return '#a855f7';
                                    if (n.type === 'ai-video') return '#06b6d4';
                                    if (n.type === 'motion-control') return '#14b8a6';
                                    return '#525252';
                                }}
                            />
                        </ReactFlow>
                    </div>

                    {/* Node Dock at Bottom */}
                    <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 z-[100]">
                        <StarBorder
                            as="div"
                            color="rgba(139, 92, 246, 0.5)"
                            speed="8s"
                            thickness={1}
                        >
                            <Dock
                                items={[
                                    {
                                        icon: <Type size={22} />,
                                        label: 'AI Text',
                                        description: 'Generate text with AI models like GPT-4, Claude, or Gemini',
                                        onClick: () => addNodeToCanvas('ai-text'),
                                        className: 'text-blue-400'
                                    },
                                    {
                                        icon: <ImageIcon size={22} />,
                                        label: 'AI Image',
                                        description: 'Create images using FLUX, Stable Diffusion, or DALL-E',
                                        onClick: () => addNodeToCanvas('ai-image'),
                                        className: 'text-purple-400'
                                    },
                                    {
                                        icon: <Video size={22} />,
                                        label: 'AI Video',
                                        description: 'Generate videos from text prompts or images',
                                        onClick: () => addNodeToCanvas('ai-video'),
                                        className: 'text-cyan-400'
                                    },
                                    {
                                        icon: <Film size={22} />,
                                        label: 'Motion Control',
                                        description: 'Add motion to images with camera moves and effects',
                                        onClick: () => addNodeToCanvas('motion-control'),
                                        className: 'text-teal-400'
                                    },
                                    {
                                        icon: <FormInput size={22} />,
                                        label: 'Text Input',
                                        description: 'Static text input for prompts, messages, or variables',
                                        onClick: () => addNodeToCanvas('text-input'),
                                        className: 'text-green-400'
                                    },
                                    {
                                        icon: <List size={22} />,
                                        label: 'List Picker',
                                        description: 'Pick from a list of options or iterate through items',
                                        onClick: () => addNodeToCanvas('list-picker'),
                                        className: 'text-orange-400'
                                    },
                                    {
                                        icon: <Send size={22} />,
                                        label: 'Telegram',
                                        description: 'Send results to Telegram channels or chats',
                                        onClick: () => addNodeToCanvas('telegram'),
                                        className: 'text-sky-400'
                                    },
                                    {
                                        icon: <Shuffle size={22} />,
                                        label: 'Media Picker',
                                        description: 'Select images from your library as workflow inputs',
                                        onClick: () => addNodeToCanvas('image-set'),
                                        className: 'text-pink-400'
                                    },
                                    {
                                        icon: <Edit3 size={22} />,
                                        label: 'Note',
                                        description: 'Add a sticky note to annotate your workflow',
                                        onClick: () => addNodeToCanvas('sticky-note'),
                                        className: 'text-amber-400'
                                    }
                                ]}
                                spring={{ mass: 0.15, stiffness: 180, damping: 18 }}
                                panelHeight={68}
                                baseItemSize={46}
                                magnification={66}
                                distance={130}
                            />
                        </StarBorder>
                    </div>
                </div>

                {/* Legacy System Prompt Modal - kept for compatibility */}
                {
                    systemPromptModal.open && (
                        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm">
                            <div className="w-full max-w-[600px] bg-neutral-900/80 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
                                <div className="p-4 border-b border-white/5 flex justify-between items-center">
                                    <h3 className="font-bold flex items-center gap-2.5">
                                        <Sparkles className="w-4 h-4 text-purple-400" />
                                        Edit System Prompt
                                    </h3>
                                    <button onClick={() => setSystemPromptModal({ ...systemPromptModal, open: false })}><X className="w-5 h-5 opacity-50 hover:opacity-100" /></button>
                                </div>
                                <div className="p-4">
                                    <textarea
                                        value={systemPromptModal.prompt}
                                        onChange={(e) => setSystemPromptModal({ ...systemPromptModal, prompt: e.target.value })}
                                        className="w-full h-64 bg-black/30 border border-white/10 rounded-xl p-4 text-sm focus:outline-none focus:border-purple-500/50 resize-none font-mono leading-relaxed"
                                        placeholder="Enter system instructions..."
                                    />
                                    <div className="flex justify-end mt-4">
                                        <button
                                            onClick={() => {
                                                updateNodeData(systemPromptModal.nodeId!, { systemPrompt: systemPromptModal.prompt });
                                                setSystemPromptModal({ ...systemPromptModal, open: false });
                                            }}
                                            className="px-4 py-2 bg-purple-600 rounded-lg text-sm font-bold hover:bg-purple-500"
                                        >
                                            Save Changes
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )
                }

                {/* New Full Prompt Editor Modal with Variable Support */}
                {promptModal.open && (() => {
                    // Get upstream variables for the target node
                    const targetNode = nodes.find(n => n.id === promptModal.nodeId);
                    const upstreamVars = targetNode ? getUpstreamVariables(promptModal.nodeId!, nodes, edges) : [];
                    
                    return (
                        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-sm p-8">
                            <div className="w-full max-w-3xl max-h-[90vh] bg-neutral-900/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
                                {/* Header */}
                                <div className="p-4 border-b border-white/10 flex justify-between items-center shrink-0">
                                    <div>
                                        <h3 className="font-bold text-lg flex items-center gap-2.5">
                                            <Sparkles className="w-5 h-5 text-purple-400" />
                                            {promptModal.title}
                                        </h3>
                                        <p className="text-xs text-neutral-500 mt-0.5">
                                            {promptModal.field === 'systemPrompt' 
                                                ? 'Instructions that define how the AI behaves' 
                                                : 'The main prompt sent to the AI model'}
                                        </p>
                                    </div>
                                    <button 
                                        onClick={() => setPromptModal({ ...promptModal, open: false })}
                                        className="p-2 hover:bg-white/10 rounded-lg transition-colors"
                                    >
                                        <X className="w-5 h-5 opacity-50 hover:opacity-100" />
                                    </button>
                                </div>

                                {/* Variable Toolbar */}
                                {upstreamVars.length > 0 && (
                                    <div className="px-4 py-3 border-b border-white/5 bg-black/20 shrink-0">
                                        <div className="flex items-center gap-2 mb-2">
                                            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                                            <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">Insert Variables</span>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {upstreamVars.map((v: any) => (
                                                <button
                                                    key={v.id}
                                                    onClick={() => {
                                                        setPromptModal(prev => ({
                                                            ...prev,
                                                            value: prev.value + `{{${v.varPath}}}`
                                                        }));
                                                    }}
                                                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all flex items-center gap-1.5 ${v.color} bg-opacity-20 border-white/10 hover:border-white/30 hover:bg-opacity-30`}
                                                >
                                                    <div className={`w-2 h-2 rounded-full ${v.color}`} />
                                                    {v.label}
                                                </button>
                                            ))}
                                        </div>
                                        <p className="text-[10px] text-neutral-500 mt-2">
                                            Click to insert at cursor position. Variables like <code className="bg-black/30 px-1 rounded">{'{{Text Input 1.output}}'}</code> will be replaced with actual values at runtime.
                                        </p>
                                    </div>
                                )}

                                {/* Editor */}
                                <div className="p-4 flex-1 overflow-hidden flex flex-col min-h-0">
                                    <textarea
                                        value={promptModal.value}
                                        onChange={(e) => setPromptModal({ ...promptModal, value: e.target.value })}
                                        className="w-full flex-1 min-h-[300px] bg-black/30 border border-white/10 rounded-xl p-4 text-sm focus:outline-none focus:border-purple-500/50 resize-none font-mono leading-relaxed"
                                        placeholder={promptModal.field === 'systemPrompt' 
                                            ? "You are a helpful assistant that..."
                                            : "Enter your prompt here. Use {{variable}} to insert dynamic values from connected nodes..."}
                                        autoFocus
                                    />
                                    <div className="flex items-center justify-between mt-3 text-xs text-neutral-500">
                                        <span>{promptModal.value.length} characters</span>
                                        <span>Press Ctrl+Enter to save</span>
                                    </div>
                                </div>

                                {/* Footer */}
                                <div className="p-4 border-t border-white/10 flex justify-between items-center shrink-0 bg-black/20">
                                    <button
                                        onClick={() => setPromptModal({ ...promptModal, value: '' })}
                                        className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition-colors"
                                    >
                                        Clear
                                    </button>
                                    <div className="flex gap-3">
                                        <button
                                            onClick={() => setPromptModal({ ...promptModal, open: false })}
                                            className="px-4 py-2 bg-white/5 border border-white/10 rounded-lg text-sm hover:bg-white/10 transition-colors"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={() => {
                                                updateNodeData(promptModal.nodeId!, { [promptModal.field]: promptModal.value });
                                                setPromptModal({ ...promptModal, open: false });
                                            }}
                                            className="px-6 py-2 bg-purple-600 rounded-lg text-sm font-bold hover:bg-purple-500 transition-colors"
                                        >
                                            Save Changes
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* ═══════════════════════════════════════════════════════════════════════════
                    WORKFLOW MANAGEMENT HUD - Futuristic Glassmorphism Design
                ═══════════════════════════════════════════════════════════════════════════ */}
                {showLoadModal && (
                    <div 
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4"
                        onClick={(e) => { if (e.target === e.currentTarget) setShowLoadModal(false); }}
                    >
                        {/* Animated background */}
                        <div className="absolute inset-0 bg-black/80 backdrop-blur-xl" />
                        <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 via-transparent to-cyan-900/20" />
                        
                        {/* Floating HUD Container */}
                        <div className="relative w-full max-w-5xl max-h-[85vh] flex flex-col">
                            {/* Glow effects */}
                            <div className="absolute -inset-1 bg-gradient-to-r from-purple-500/20 via-cyan-500/20 to-purple-500/20 rounded-3xl blur-xl opacity-50" />
                            
                            {/* Main Panel */}
                            <div className="relative bg-black/40 backdrop-blur-2xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl shadow-purple-500/10">
                                {/* Scanline effect */}
                                <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-2xl">
                                    <div className="absolute inset-0 bg-[linear-gradient(transparent_50%,rgba(255,255,255,0.02)_50%)] bg-[length:100%_4px]" />
                                </div>
                                
                                {/* ─────────────── Header ─────────────── */}
                                <div className="relative px-6 py-4 border-b border-white/10 bg-gradient-to-r from-purple-500/10 via-transparent to-cyan-500/10">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            {/* Logo/Icon */}
                                            <div className="relative">
                                                <div className="absolute inset-0 bg-purple-500/50 blur-lg rounded-full" />
                                                <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-cyan-500 flex items-center justify-center">
                                                    <Workflow className="w-5 h-5 text-white" />
                                                </div>
                                            </div>
                                            <div>
                                                <h2 className="text-xl font-bold bg-gradient-to-r from-white to-white/70 bg-clip-text text-transparent">
                                                    Workflow Hub
                                                </h2>
                                                <p className="text-xs text-neutral-500">Manage, create, and explore workflows</p>
                                            </div>
                                        </div>
                                        
                                        {/* Header Actions */}
                                        <div className="flex items-center gap-3">
                                            <button
                                                onClick={() => { setShowLoadModal(false); setWorkflowName(''); }}
                                                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-500 to-purple-600 rounded-xl text-sm font-bold hover:from-purple-400 hover:to-purple-500 transition-all shadow-lg shadow-purple-500/25"
                                            >
                                                <Plus className="w-4 h-4" />
                                                New Workflow
                                            </button>
                                            <button 
                                                onClick={() => setShowLoadModal(false)}
                                                className="p-2 hover:bg-white/10 rounded-xl transition-colors group"
                                            >
                                                <X className="w-5 h-5 text-neutral-400 group-hover:text-white transition-colors" />
                                            </button>
                                        </div>
                                    </div>
                                    
                                    {/* Search & Controls Bar */}
                                    <div className="flex items-center gap-4 mt-4">
                                        {/* Search */}
                                        <div className="flex-1 relative">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                                            <input
                                                type="text"
                                                placeholder="Search workflows..."
                                                value={workflowSearchQuery}
                                                onChange={(e) => setWorkflowSearchQuery(e.target.value)}
                                                className="w-full pl-10 pr-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm placeholder-neutral-500 focus:outline-none focus:border-purple-500/50 focus:bg-white/10 transition-all"
                                            />
                                        </div>
                                        
                                        {/* View Toggle */}
                                        <div className="flex items-center bg-white/5 rounded-xl p-1 border border-white/10">
                                            <button
                                                onClick={() => setWorkflowViewMode('grid')}
                                                className={`p-2 rounded-lg transition-all ${workflowViewMode === 'grid' ? 'bg-purple-500/30 text-purple-300' : 'text-neutral-500 hover:text-white'}`}
                                            >
                                                <Grid3X3 className="w-4 h-4" />
                                            </button>
                                            <button
                                                onClick={() => setWorkflowViewMode('list')}
                                                className={`p-2 rounded-lg transition-all ${workflowViewMode === 'list' ? 'bg-purple-500/30 text-purple-300' : 'text-neutral-500 hover:text-white'}`}
                                            >
                                                <LayoutList className="w-4 h-4" />
                                            </button>
                                        </div>
                                        
                                        {/* Sort */}
                                        <select
                                            value={workflowSortBy}
                                            onChange={(e) => setWorkflowSortBy(e.target.value as 'date' | 'name')}
                                            className="px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-neutral-300 focus:outline-none focus:border-purple-500/50 cursor-pointer"
                                        >
                                            <option value="date">Recent</option>
                                            <option value="name">Name</option>
                                        </select>
                                    </div>
                                </div>
                                
                                {/* ─────────────── Tabs ─────────────── */}
                                <div className="px-6 py-3 border-b border-white/5 bg-black/20 flex items-center gap-1">
                                    {[
                                        { id: 'mine', label: 'My Workflows', icon: Lock, count: savedWorkflows.filter(w => w.isMine).length },
                                        { id: 'templates', label: 'Community', icon: Globe, count: savedWorkflows.filter(w => w.isPublic && !w.isMine).length },
                                        { id: 'recent', label: 'Recent', icon: Clock, count: Math.min(5, savedWorkflows.length) },
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            onClick={() => setLoadModalTab(tab.id as any)}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                                                loadModalTab === tab.id
                                                    ? 'bg-white/10 text-white border border-white/10'
                                                    : 'text-neutral-500 hover:text-white hover:bg-white/5'
                                            }`}
                                        >
                                            <tab.icon className="w-4 h-4" />
                                            {tab.label}
                                            <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                                loadModalTab === tab.id ? 'bg-purple-500/30 text-purple-300' : 'bg-white/10 text-neutral-400'
                                            }`}>
                                                {tab.count}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                                
                                {/* ─────────────── Content ─────────────── */}
                                <div className="p-6 overflow-y-auto max-h-[50vh] custom-scrollbar">
                                    {isLoadingWorkflows ? (
                                        <div className="flex flex-col items-center justify-center py-16">
                                            <Loader2 className="w-8 h-8 text-purple-400 animate-spin mb-4" />
                                            <p className="text-sm text-neutral-500">Loading workflows...</p>
                                        </div>
                                    ) : (() => {
                                        // Filter workflows
                                        let filteredWorkflows = savedWorkflows.filter(w => {
                                            if (loadModalTab === 'mine') return w.isMine;
                                            if (loadModalTab === 'templates') return w.isPublic && !w.isMine;
                                            if (loadModalTab === 'recent') return true; // All, sorted by date
                                            return true;
                                        });
                                        
                                        // Search filter
                                        if (workflowSearchQuery) {
                                            filteredWorkflows = filteredWorkflows.filter(w => 
                                                w.name.toLowerCase().includes(workflowSearchQuery.toLowerCase())
                                            );
                                        }
                                        
                                        // Sort
                                        filteredWorkflows = [...filteredWorkflows].sort((a, b) => {
                                            if (workflowSortBy === 'name') return a.name.localeCompare(b.name);
                                            return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
                                        });
                                        
                                        // Limit recent
                                        if (loadModalTab === 'recent') filteredWorkflows = filteredWorkflows.slice(0, 5);
                                        
                                        if (filteredWorkflows.length === 0) {
                                            return (
                                                <div className="flex flex-col items-center justify-center py-16 text-center">
                                                    <div className="w-16 h-16 rounded-2xl bg-white/5 flex items-center justify-center mb-4">
                                                        <Workflow className="w-8 h-8 text-neutral-600" />
                                                    </div>
                                                    <h3 className="text-lg font-medium text-neutral-400 mb-2">
                                                        {workflowSearchQuery ? 'No workflows found' : 'No workflows yet'}
                                                    </h3>
                                                    <p className="text-sm text-neutral-600 max-w-xs">
                                                        {workflowSearchQuery 
                                                            ? 'Try a different search term' 
                                                            : loadModalTab === 'mine' 
                                                                ? 'Create your first workflow to get started'
                                                                : 'Community templates will appear here'}
                                                    </p>
                                                </div>
                                            );
                                        }
                                        
                                        // Grid View
                                        if (workflowViewMode === 'grid') {
                                            return (
                                                <div className="grid grid-cols-3 gap-4">
                                                    {filteredWorkflows.map(workflow => (
                                                        <div 
                                                            key={workflow.id}
                                                            className="group relative bg-gradient-to-br from-white/5 to-white/[0.02] border border-white/10 rounded-xl overflow-hidden hover:border-purple-500/30 hover:shadow-lg hover:shadow-purple-500/10 transition-all cursor-pointer"
                                                            onClick={() => {
                                                                handleLoadWorkflow(workflow.id);
                                                                setShowLoadModal(false);
                                                            }}
                                                        >
                                                            {/* Card Glow on Hover */}
                                                            <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-cyan-500/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                                                            
                                                            {/* Preview Area */}
                                                            <div className="relative bg-gradient-to-br from-purple-500/5 to-cyan-500/5 flex items-center justify-center overflow-hidden" style={{ minHeight: '7rem' }}>
                                                                {workflow.thumbnail ? (
                                                                    workflow.thumbnailType?.startsWith('video') ? (
                                                                        <video src={workflow.thumbnail} className="w-full h-auto object-contain" muted autoPlay loop playsInline />
                                                                    ) : (
                                                                        <img src={workflow.thumbnail} alt={workflow.name} className="w-full h-auto object-contain" />
                                                                    )
                                                                ) : (
                                                                    <Workflow className="w-10 h-10 text-white/10" />
                                                                )}
                                                                {/* Status Badge */}
                                                                <div className="absolute top-2 right-2">
                                                                    {workflow.isPublic ? (
                                                                        <span className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-400 border border-cyan-500/20">
                                                                            <Globe className="w-3 h-3" />
                                                                            Public
                                                                        </span>
                                                                    ) : (
                                                                        <span className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold bg-white/10 text-neutral-400 border border-white/10">
                                                                            <Lock className="w-3 h-3" />
                                                                            Private
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            
                                                            {/* Card Content */}
                                                            <div className="relative p-4">
                                                                <h4 className="font-bold text-sm text-white truncate mb-1 group-hover:text-purple-300 transition-colors">
                                                                    {workflow.name}
                                                                </h4>
                                                                <div className="flex items-center gap-2 text-[11px] text-neutral-500">
                                                                    <Clock className="w-3 h-3" />
                                                                    {new Date(workflow.updatedAt).toLocaleDateString()}
                                                                </div>
                                                                
                                                                {/* Action Buttons */}
                                                                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                    {workflow.isMine && (
                                                                        <button
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                setDeleteConfirmId(workflow.id);
                                                                            }}
                                                                            className="p-1.5 bg-red-500/20 hover:bg-red-500/30 rounded-lg transition-colors"
                                                                        >
                                                                            <Trash2 className="w-3.5 h-3.5 text-red-400" />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            );
                                        }
                                        
                                        // List View
                                        return (
                                            <div className="space-y-2">
                                                {filteredWorkflows.map(workflow => (
                                                    <div 
                                                        key={workflow.id}
                                                        className="group flex items-center gap-4 p-4 bg-white/[0.02] border border-white/5 rounded-xl hover:bg-white/5 hover:border-purple-500/20 transition-all cursor-pointer"
                                                        onClick={() => {
                                                            handleLoadWorkflow(workflow.id);
                                                            setShowLoadModal(false);
                                                        }}
                                                    >
                                                        {/* Icon / Thumbnail */}
                                                        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-500/20 to-cyan-500/20 flex items-center justify-center shrink-0 overflow-hidden">
                                                            {workflow.thumbnail ? (
                                                                workflow.thumbnailType?.startsWith('video') ? (
                                                                    <video src={workflow.thumbnail} className="w-full h-full object-cover" muted autoPlay loop playsInline />
                                                                ) : (
                                                                    <img src={workflow.thumbnail} alt={workflow.name} className="w-full h-full object-cover" />
                                                                )
                                                            ) : (
                                                                <Workflow className="w-6 h-6 text-purple-400" />
                                                            )}
                                                        </div>
                                                        
                                                        {/* Info */}
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <h4 className="font-bold text-white truncate group-hover:text-purple-300 transition-colors">
                                                                    {workflow.name}
                                                                </h4>
                                                                {workflow.isPublic && (
                                                                    <span className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-400 border border-cyan-500/20">
                                                                        <Globe className="w-2.5 h-2.5" />
                                                                        Public
                                                                    </span>
                                                                )}
                                                                {!workflow.isMine && (
                                                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-400 border border-purple-500/20">
                                                                        Community
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-3 text-xs text-neutral-500">
                                                                <span className="flex items-center gap-1">
                                                                    <Clock className="w-3 h-3" />
                                                                    {new Date(workflow.updatedAt).toLocaleDateString()}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        
                                                        {/* Actions */}
                                                        <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            {workflow.isMine && (
                                                                <button
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setDeleteConfirmId(workflow.id);
                                                                    }}
                                                                    className="p-2 bg-red-500/10 hover:bg-red-500/20 rounded-lg transition-colors"
                                                                >
                                                                    <Trash2 className="w-4 h-4 text-red-400" />
                                                                </button>
                                                            )}
                                                            <ChevronRight className="w-5 h-5 text-neutral-600 group-hover:text-purple-400 transition-colors" />
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        );
                                    })()}
                                </div>

                                
                                {/* ─────────────── Footer Stats ─────────────── */}
                                <div className="px-6 py-3 border-t border-white/5 bg-black/30 flex items-center justify-between">
                                    <div className="flex items-center gap-4 text-xs text-neutral-500">
                                        <span className="flex items-center gap-1.5">
                                            <div className="w-2 h-2 rounded-full bg-purple-500" />
                                            {savedWorkflows.filter(w => w.isMine).length} personal
                                        </span>
                                        <span className="flex items-center gap-1.5">
                                            <div className="w-2 h-2 rounded-full bg-cyan-500" />
                                            {savedWorkflows.filter(w => w.isPublic).length} public
                                        </span>
                                    </div>
                                    <button
                                        onClick={() => refreshWorkflows()}
                                        className="flex items-center gap-1.5 text-xs text-neutral-500 hover:text-white transition-colors"
                                    >
                                        <RefreshCw className="w-3 h-3" />
                                        Refresh
                                    </button>
                                </div>
                            </div>
                        </div>
                        
                        {/* ═══════════ Delete Confirmation Modal ═══════════ */}
                        {deleteConfirmId && (
                            <div className="absolute inset-0 flex items-center justify-center z-10">
                                <div className="absolute inset-0 bg-black/60" onClick={() => setDeleteConfirmId(null)} />
                                <div className="relative bg-neutral-900/95 backdrop-blur-xl border border-red-500/20 rounded-2xl p-6 w-[400px] shadow-2xl shadow-red-500/10">
                                    <div className="flex items-center gap-3 mb-4">
                                        <div className="w-12 h-12 rounded-xl bg-red-500/20 flex items-center justify-center">
                                            <AlertTriangle className="w-6 h-6 text-red-400" />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-white">Delete Workflow?</h3>
                                            <p className="text-sm text-neutral-500">This action cannot be undone</p>
                                        </div>
                                    </div>
                                    <p className="text-sm text-neutral-400 mb-6">
                                        Are you sure you want to permanently delete "<span className="text-white font-medium">{savedWorkflows.find(w => w.id === deleteConfirmId)?.name}</span>"?
                                    </p>
                                    <div className="flex gap-3">
                                        <button
                                            onClick={() => setDeleteConfirmId(null)}
                                            className="flex-1 px-4 py-2.5 bg-white/10 hover:bg-white/20 rounded-xl font-medium transition-colors"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={async () => {
                                                await deleteVisualWorkflow(deleteConfirmId);
                                                setDeleteConfirmId(null);
                                                refreshWorkflows();
                                                setToast({ message: 'Workflow deleted', type: 'success' });
                                            }}
                                            className="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 rounded-xl font-bold transition-colors flex items-center justify-center gap-2"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Save Workflow Modal */}
                {showSaveModal && (
                    <div
                        className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
                        onClick={(e) => {
                            if (e.target === e.currentTarget) setShowSaveModal(false);
                        }}
                    >
                        <div
                            className="w-full max-w-[480px] bg-neutral-900/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Header */}
                            <div className="p-5 border-b border-white/10">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-lg font-bold flex items-center gap-2">
                                        {workflowIdParam ? (
                                            <><Copy className="w-5 h-5 text-purple-400" /> Save As New / Edit Settings</>
                                        ) : (
                                            <><Save className="w-5 h-5 text-purple-400" /> Save Workflow</>
                                        )}
                                    </h3>
                                    <button
                                        onClick={() => setShowSaveModal(false)}
                                        className="p-1.5 hover:bg-white/10 rounded-lg transition-colors"
                                    >
                                        <X className="w-4 h-4 opacity-60 hover:opacity-100" />
                                    </button>
                                </div>
                                {workflowIdParam && (
                                    <p className="text-xs text-neutral-500 mt-1">
                                        Current: <span className="text-neutral-400">{workflowName || 'Untitled'}</span> &middot; Changes here save to a new copy or update settings
                                    </p>
                                )}
                            </div>

                            {/* Form */}
                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="block text-xs font-medium text-neutral-400 mb-1.5">Workflow Name</label>
                                    <input
                                        type="text"
                                        className="w-full px-4 py-3 bg-black/30 border border-white/10 rounded-xl focus:border-purple-500 outline-none transition-colors"
                                        placeholder="My Awesome Workflow"
                                        value={workflowName}
                                        onChange={(e) => setWorkflowName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && workflowName) {
                                                handleSaveWorkflow(false);
                                            }
                                        }}
                                        autoFocus
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-medium text-neutral-400 mb-1.5">Description</label>
                                    <textarea
                                        className="w-full px-4 py-3 bg-black/30 border border-white/10 rounded-xl focus:border-purple-500 outline-none resize-none h-20 transition-colors"
                                        placeholder="What does this workflow do?"
                                        value={workflowDescription}
                                        onChange={(e) => setWorkflowDescription(e.target.value)}
                                    />
                                </div>

                                {/* Category */}
                                <div>
                                    <label className="block text-xs font-medium text-neutral-400 mb-1.5">Category</label>
                                    <select
                                        value={workflowCategory}
                                        onChange={(e) => setWorkflowCategory(e.target.value)}
                                        className="w-full px-4 py-3 bg-black/30 border border-white/10 rounded-xl focus:border-purple-500 outline-none transition-colors text-white capitalize"
                                    >
                                        {WF_CATEGORIES.map(cat => (
                                            <option key={cat} value={cat} className="capitalize">{cat.replace('-', ' ')}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Thumbnail */}
                                <div>
                                    <label className="block text-xs font-medium text-neutral-400 mb-1.5">Thumbnail</label>
                                    <div className="flex items-start gap-3">
                                        <div className="w-24 h-16 rounded-lg border border-white/10 bg-black/30 overflow-hidden flex items-center justify-center shrink-0">
                                            {saveThumbnail ? (
                                                saveThumbnailType === 'video' ? (
                                                    <video src={saveThumbnail} className="w-full h-full object-cover" muted autoPlay loop playsInline />
                                                ) : (
                                                    <img src={saveThumbnail} alt="Thumbnail" className="w-full h-full object-cover" />
                                                )
                                            ) : (
                                                <ImageIcon className="w-5 h-5 text-neutral-600" />
                                            )}
                                        </div>
                                        <div className="flex flex-col gap-1.5 flex-1">
                                            <label className="flex items-center gap-2 px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg cursor-pointer transition-colors">
                                                <input type="file" accept="image/*,video/*" onChange={handleThumbnailUpload} className="hidden" />
                                                {uploadingThumbnail ? (
                                                    <Loader2 className="w-3.5 h-3.5 text-purple-400 animate-spin" />
                                                ) : (
                                                    <Upload className="w-3.5 h-3.5 text-neutral-400" />
                                                )}
                                                <span className="text-xs text-neutral-300">{saveThumbnail ? 'Change' : 'Upload'}</span>
                                            </label>
                                            {saveThumbnail && (
                                                <button
                                                    type="button"
                                                    onClick={() => { setSaveThumbnail(null); setSaveThumbnailType(null); }}
                                                    className="text-[10px] text-red-400 hover:text-red-300 transition-colors text-left px-1"
                                                >
                                                    Remove thumbnail
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <label className="flex items-center gap-3 p-3 bg-white/5 rounded-xl cursor-pointer hover:bg-white/10 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={isPublic}
                                        onChange={(e) => setIsPublic(e.target.checked)}
                                        className="rounded border-white/20 bg-neutral-900 text-purple-500 focus:ring-purple-500"
                                    />
                                    <div>
                                        <span className="text-sm font-medium">Make workflow public</span>
                                        <p className="text-xs text-neutral-500">Others can view and use as template</p>
                                    </div>
                                </label>
                            </div>

                            {/* Actions */}
                            <div className="p-5 border-t border-white/10 bg-black/20">
                                {workflowIdParam ? (
                                    <div className="space-y-3">
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleSaveWorkflow(false)}
                                                disabled={!workflowName || isSaving}
                                                className="flex-1 px-4 py-2.5 bg-purple-600 rounded-xl font-bold hover:bg-purple-500 active:bg-purple-700 active:scale-[0.98] shadow-lg shadow-purple-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 text-sm"
                                            >
                                                {isSaving ? (
                                                    <>
                                                        <Loader2 className="w-4 h-4 animate-spin" />
                                                        Saving...
                                                    </>
                                                ) : (
                                                    <>
                                                        <Save className="w-4 h-4" />
                                                        Update Current
                                                    </>
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleSaveWorkflow(true)}
                                                disabled={!workflowName || isSaving}
                                                className="flex-1 px-4 py-2.5 bg-emerald-600 rounded-xl font-bold hover:bg-emerald-500 active:scale-[0.98] shadow-lg shadow-emerald-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 text-sm"
                                                title="Create a new copy of this workflow"
                                            >
                                                <Copy className="w-4 h-4" />
                                                Save as New Copy
                                            </button>
                                        </div>
                                        <p className="text-[10px] text-neutral-500 text-center">
                                            <strong className="text-purple-400">Update Current</strong> overwrites this workflow &middot; <strong className="text-emerald-400">Save as New Copy</strong> creates a separate duplicate
                                        </p>
                                    </div>
                                ) : (
                                    <div className="flex gap-2 justify-end">
                                        <button
                                            type="button"
                                            onClick={() => setShowSaveModal(false)}
                                            className="px-4 py-2.5 text-neutral-400 hover:text-white active:scale-95 transition-all"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleSaveWorkflow(false)}
                                            disabled={!workflowName || isSaving}
                                            className="px-6 py-2.5 bg-purple-600 rounded-xl font-bold hover:bg-purple-500 active:bg-purple-700 active:scale-[0.98] shadow-lg shadow-purple-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
                                        >
                                            {isSaving ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                    Saving...
                                                </>
                                            ) : (
                                                <>
                                                    <Save className="w-4 h-4" />
                                                    Save Workflow
                                                </>
                                            )}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Quick Run Modal */}
                {showRunModal && (
                    <div
                        className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
                        onClick={(e) => { if (e.target === e.currentTarget) setShowRunModal(false); }}
                    >
                        <div
                            className="w-full max-w-[560px] max-h-[80vh] bg-neutral-900/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Header */}
                            <div className="p-5 border-b border-white/10 flex items-center justify-between shrink-0">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600">
                                        <Play className="w-4 h-4 text-white fill-current" />
                                    </div>
                                    <div>
                                        <h3 className="text-base font-bold text-white">{workflowName || 'Run Workflow'}</h3>
                                        <div className="flex items-center gap-2 mt-0.5">
                                            <span className="text-[10px] text-neutral-500">{Object.keys(runModalInputs).length} configurable nodes</span>
                                        </div>
                                    </div>
                                </div>
                                <button onClick={() => setShowRunModal(false)} className="p-1.5 hover:bg-white/10 rounded-lg">
                                    <X className="w-4 h-4 text-neutral-400" />
                                </button>
                            </div>

                            {/* Node Inputs */}
                            <div className="flex-1 overflow-y-auto p-5 space-y-4">
                                {Object.keys(runModalInputs).length === 0 ? (
                                    <div className="text-center py-8 text-neutral-500">
                                        <Play className="w-8 h-8 mx-auto mb-3 opacity-40" />
                                        <p className="text-sm">No editable inputs — workflow will run with current settings.</p>
                                    </div>
                                ) : (
                                    nodes.filter(n => runModalInputs[n.id]).map(node => {
                                        const d = node.data as any;
                                        const fields = runModalInputs[node.id];
                                        const typeColors: Record<string, { icon: string; border: string; bg: string }> = {
                                            'ai-text': { icon: 'text-blue-400', border: 'border-blue-500/20', bg: 'from-blue-500/5' },
                                            'ai-image': { icon: 'text-purple-400', border: 'border-purple-500/20', bg: 'from-purple-500/5' },
                                            'ai-video': { icon: 'text-cyan-400', border: 'border-cyan-500/20', bg: 'from-cyan-500/5' },
                                            'text-input': { icon: 'text-green-400', border: 'border-green-500/20', bg: 'from-green-500/5' },
                                            'list-picker': { icon: 'text-orange-400', border: 'border-orange-500/20', bg: 'from-orange-500/5' },
                                            'telegram': { icon: 'text-sky-400', border: 'border-sky-500/20', bg: 'from-sky-500/5' },
                                        };
                                        const tc = typeColors[node.type || ''] || typeColors['ai-text'];
                                        const stat = costStats.nodeStats[node.id];

                                        return (
                                            <div key={node.id} className={`relative rounded-xl border ${tc.border} bg-gradient-to-b ${tc.bg} to-transparent overflow-hidden`}>
                                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                                                {/* Node header */}
                                                <div className="flex items-center gap-2.5 px-4 py-2.5 border-b border-white/[0.04]">
                                                    <div className="p-1 rounded-md bg-white/5">
                                                        {node.type === 'ai-text' && <Type className="w-3.5 h-3.5 text-blue-300" />}
                                                        {node.type === 'ai-image' && <ImageIcon className="w-3.5 h-3.5 text-purple-300" />}
                                                        {node.type === 'ai-video' && <Video className="w-3.5 h-3.5 text-cyan-300" />}
                                                        {node.type === 'text-input' && <FormInput className="w-3.5 h-3.5 text-green-300" />}
                                                        {node.type === 'list-picker' && <List className="w-3.5 h-3.5 text-orange-300" />}
                                                        {node.type === 'telegram' && <Send className="w-3.5 h-3.5 text-sky-300" />}
                                                    </div>
                                                    <span className="text-xs font-semibold text-white flex-1">{d.label || node.type}</span>
                                                    {stat && stat.runCount > 1 && (
                                                        <span className="text-[9px] font-bold text-neutral-500">{stat.runCount}x</span>
                                                    )}
                                                </div>
                                                {/* Fields */}
                                                <div className="p-3 space-y-2.5">
                                                    {Object.entries(fields).map(([fieldKey, fieldValue]) => {
                                                        const labels: Record<string, string> = {
                                                            userPrompt: 'Prompt', systemPrompt: 'System Prompt',
                                                            prompt: 'Prompt', negativePrompt: 'Negative Prompt',
                                                            inputValue: 'Value', listItems: 'Items (one per line)',
                                                            message: 'Message',
                                                            chatId: 'Telegram Chat ID',
                                                        };
                                                        const isLong = typeof fieldValue === 'string' && fieldValue.length > 60;
                                                        return (
                                                            <div key={fieldKey}>
                                                                <label className="block text-[9px] text-neutral-500 uppercase tracking-wider font-bold mb-1">{labels[fieldKey] || fieldKey}</label>
                                                                {isLong || fieldKey === 'listItems' || fieldKey === 'systemPrompt' ? (
                                                                    <textarea
                                                                        value={fields[fieldKey]}
                                                                        onChange={(e) => setRunModalInputs(prev => ({
                                                                            ...prev,
                                                                            [node.id]: { ...prev[node.id], [fieldKey]: e.target.value }
                                                                        }))}
                                                                        className="w-full px-3 py-2 bg-black/30 border border-white/[0.06] rounded-lg text-xs text-white font-mono focus:outline-none focus:border-purple-500/30 resize-y min-h-[60px] max-h-[200px] transition-colors"
                                                                        rows={fieldKey === 'listItems' ? 4 : 3}
                                                                    />
                                                                ) : (
                                                                    <input
                                                                        type="text"
                                                                        value={fields[fieldKey]}
                                                                        onChange={(e) => setRunModalInputs(prev => ({
                                                                            ...prev,
                                                                            [node.id]: { ...prev[node.id], [fieldKey]: e.target.value }
                                                                        }))}
                                                                        className="w-full px-3 py-2 bg-black/30 border border-white/[0.06] rounded-lg text-xs text-white focus:outline-none focus:border-purple-500/30 transition-colors"
                                                                    />
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Actions */}
                            <div className="p-4 border-t border-white/10 bg-black/20 flex items-center justify-between shrink-0">
                                <button
                                    onClick={() => setShowRunModal(false)}
                                    className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={applyAndRun}
                                    className="group/run relative flex items-center gap-2.5 px-6 py-2.5 rounded-xl overflow-hidden text-white font-bold text-sm transition-all hover:scale-[1.02] active:scale-[0.98]"
                                >
                                    <div className="absolute inset-0 bg-gradient-to-r from-purple-600 to-indigo-600 opacity-90 group-hover/run:opacity-100 transition-opacity" />
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                    <Play className="w-4 h-4 fill-current relative z-10" />
                                    <span className="relative z-10">Run Workflow</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Results Modal */}
                {showResultsModal && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" onClick={() => setShowResultsModal(false)}>
                        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
                        <div
                            className="relative w-full max-w-2xl max-h-[90vh] sm:max-h-[85vh] flex flex-col rounded-2xl border border-white/[0.08] bg-[rgba(12,12,18,0.97)] shadow-2xl overflow-hidden"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/30 to-transparent" />

                            {/* Header */}
                            <div className="flex items-center justify-between p-5 border-b border-white/[0.06]">
                                <div className="flex items-center gap-3">
                                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/20 to-green-500/20 border border-emerald-500/20 flex items-center justify-center">
                                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                                    </div>
                                    <div>
                                        <h3 className="text-base font-semibold text-white">Execution Complete</h3>
                                        <p className="text-xs text-neutral-500">
                                            {finalResults.images.length > 0 && `${finalResults.images.length} image${finalResults.images.length !== 1 ? 's' : ''}`}
                                            {finalResults.images.length > 0 && finalResults.texts.length > 0 && ' · '}
                                            {finalResults.texts.length > 0 && `${finalResults.texts.length} text output${finalResults.texts.length !== 1 ? 's' : ''}`}
                                        </p>
                                    </div>
                                </div>
                                <button onClick={() => setShowResultsModal(false)} className="p-2 rounded-lg hover:bg-white/[0.06] transition-colors">
                                    <X className="w-4 h-4 text-neutral-500" />
                                </button>
                            </div>

                            {/* Scrollable Content */}
                            <div className="flex-1 overflow-y-auto p-5 space-y-5">
                                {/* Images */}
                                {finalResults.images.length > 0 && (
                                    <div>
                                        <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-3">Generated Images</div>
                                        <div className={`grid gap-3 ${finalResults.images.length === 1 ? 'grid-cols-1 max-w-sm mx-auto' : finalResults.images.length === 2 ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-3'}`}>
                                            {finalResults.images.map((url, i) => (
                                                <div key={i} className="group relative rounded-xl overflow-hidden border border-white/[0.06] hover:border-white/[0.12] bg-black/40 transition-all duration-300 hover:shadow-[0_0_25px_-6px_rgba(139,92,246,0.2)]">
                                                    {url.endsWith('.mp4') || url.includes('video') ? (
                                                        <video src={url} controls muted playsInline className="w-full h-auto" />
                                                    ) : (
                                                        <img src={url} alt={`Result ${i + 1}`} className="w-full h-auto" loading="lazy" />
                                                    )}
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end justify-between p-2 sm:p-3">
                                                        <div className="px-2 py-0.5 rounded-md bg-black/40 backdrop-blur-sm text-[10px] text-white/70 font-medium border border-white/10">{i + 1}</div>
                                                        <a
                                                            href={url}
                                                            download={`workflow-result-${i + 1}.png`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="p-2 sm:p-2.5 rounded-xl overflow-hidden text-white hover:scale-110 transition-transform"
                                                        >
                                                            <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600 rounded-xl" />
                                                            <Download className="w-4 h-4 relative z-10" />
                                                        </a>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Text Outputs */}
                                {finalResults.texts.length > 0 && (
                                    <div>
                                        <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-3">Text Outputs</div>
                                        <div className="space-y-2">
                                            {finalResults.texts.map((text, i) => (
                                                <div key={i} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                                    <p className="text-sm text-neutral-300 whitespace-pre-wrap leading-relaxed">{text}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {finalResults.images.length === 0 && finalResults.texts.length === 0 && (
                                    <div className="text-center py-8 text-neutral-500 text-sm">
                                        No outputs were generated.
                                    </div>
                                )}
                            </div>

                            {/* Footer */}
                            <div className="flex items-center justify-end gap-3 p-4 border-t border-white/[0.06]">
                                <button
                                    onClick={() => setShowResultsModal(false)}
                                    className="px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.06] text-sm font-medium text-white transition-colors"
                                >
                                    Close
                                </button>
                                <button
                                    onClick={() => { setShowResultsModal(false); openRunModal(); }}
                                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity"
                                >
                                    <RefreshCw className="w-4 h-4" />
                                    Run Again
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Data Inspector */}
                <DataInspector
                    isOpen={!!inspectorData}
                    onClose={() => setInspectorData(null)}
                    data={inspectorData}
                />

                {
                    toast && (
                        <div className="absolute top-4 right-4 z-[9999] pointer-events-auto">
                            <Toast
                                id="workflow-toast"
                                message={toast.message}
                                type={toast.type}
                                onClose={() => setToast(null)}
                                duration={3000}
                            />
                        </div>
                    )
                }
            </div >
        </WorkflowCostContext.Provider>
    );
}

// ----------------------------------------------------------------------------
// Utility Functions (Local)
// ----------------------------------------------------------------------------
const topologicalSort = (nodes: WorkflowNode[], connections: NodeConnection[]) => {
    const inDegree = new Map<string, number>();
    const adjacency = new Map<string, string[]>();

    nodes.forEach(n => {
        inDegree.set(n.id, 0);
        adjacency.set(n.id, []);
    });

    connections.forEach(c => {
        adjacency.get(c.sourceId)?.push(c.targetId);
        inDegree.set(c.targetId, (inDegree.get(c.targetId) || 0) + 1);
    });

    const queue: string[] = [];
    inDegree.forEach((deg, id) => {
        if (deg === 0) queue.push(id);
    });

    const executionOrder: string[] = [];
    while (queue.length > 0) {
        const nodeId = queue.shift()!;
        executionOrder.push(nodeId);
        for (const next of adjacency.get(nodeId) || []) {
            inDegree.set(next, (inDegree.get(next) || 0) - 1);
            if (inDegree.get(next) === 0) queue.push(next);
        }
    }
    return executionOrder;
};

const resolveVariables = (text: string, results: { nodeId: string; output: any }[], nodes: WorkflowNode[]) => {
    if (!text) return '';

    // Pre-calculate virtual labels for all nodes to support unique naming
    const labelCounts = new Map<string, number>();
    const nodeLabelMap = new Map<string, string>(); // Virtual Label -> Node ID

    // Sort nodes by position or ID to ensure deterministic numbering?
    // Using ID sort for stability
    const sortedNodes = [...nodes].sort((a, b) => a.id.localeCompare(b.id));

    sortedNodes.forEach(node => {
        const baseLabel = (node.data.label as string) || node.type || 'Node';
        const currentCount = labelCounts.get(baseLabel) || 0;

        // Check if there are multiple nodes with this label
        const totalWithLabel = nodes.filter(n => (n.data.label as string) === baseLabel).length;

        let virtualLabel = baseLabel;
        if (totalWithLabel > 1) {
            virtualLabel = `${baseLabel} ${currentCount + 1}`;
        }

        labelCounts.set(baseLabel, currentCount + 1);
        nodeLabelMap.set(virtualLabel, node.id);
    });

    // Match {{ ...}} pattern
    return text.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
        // Parse path: "Node Name.output" or "Node Name.output[0]" or "UUID.output"
        const parts = path.match(/^(.+)\.output(?:\[(\d+)\])?$/);
        if (!parts) return match;

        const sourceKey = parts[1]; // Virtual Label or ID
        const index = parts[2] ? parseInt(parts[2]) : undefined;

        // Resolve Node by ID directly OR by Virtual Label map
        let sourceId = sourceKey;

        // Try to find a node with this ID
        const directNode = nodes.find(n => n.id === sourceKey);
        if (!directNode) {
            // Not a direct ID, try virtual label map
            const mappedId = nodeLabelMap.get(sourceKey);
            if (mappedId) {
                sourceId = mappedId;
            } else {
                // Not found map, try direct label match (fallback for unique labels not processed?)
                // Actually the map covers all labels. If not in map, it's invalid or old data.
                return match;
            }
        }

        const result = results.find(r => r.nodeId === sourceId);
        if (!result || !result.output) return '';

        if (index !== undefined) {
            if (
                typeof result.output === 'object' &&
                result.output !== null &&
                'texts' in result.output &&
                Array.isArray(result.output.texts) &&
                result.output.texts[index]
            ) {
                return result.output.texts[index];
            }
            return '';
        } else {
            if (typeof result.output === 'string') return result.output;
            if (typeof result.output === 'object' && result.output.text) return result.output.text;
            return JSON.stringify(result.output);
        }
    });
};

const getUpstreamVariables = (nodeId: string, allNodes: Node[], allEdges: Edge[]) => {
    const visited = new Set<string>();
    const variables: { id: string; label: string; varPath: string; color: string; originalId: string; suffix: string }[] = [];

    // Pre-calculate virtual labels for ALL nodes (to ensure consistency globally)
    // We must use the same logic as resolveVariables
    const labelCounts = new Map<string, number>();
    const nodeLabelMap = new Map<string, string>(); // Node ID -> Virtual Label

    // Sort nodes deterministically
    const sortedNodes = [...allNodes].sort((a, b) => a.id.localeCompare(b.id));

    sortedNodes.forEach(node => {
        const baseLabel = (node.data.label as string) || node.type || 'Node';
        const currentCount = labelCounts.get(baseLabel) || 0;
        const totalWithLabel = allNodes.filter(n => (n.data.label as string) === baseLabel).length;

        let virtualLabel = baseLabel;
        if (totalWithLabel > 1) {
            virtualLabel = `${baseLabel} ${currentCount + 1}`;
        }
        labelCounts.set(baseLabel, currentCount + 1);
        nodeLabelMap.set(node.id, virtualLabel);
    });

    const traverse = (currentId: string) => {
        const incoming = allEdges.filter(e => e.target === currentId);
        for (const edge of incoming) {
            if (visited.has(edge.source)) continue;
            visited.add(edge.source);

            const sourceNode = allNodes.find(n => n.id === edge.source);
            if (sourceNode) {
                let vars: any[] = [];
                if (sourceNode.type === 'ai-text') {
                    if (sourceNode.data.multiOutput && sourceNode.data.outputCount && typeof sourceNode.data.outputCount === 'number') {
                        for (let i = 0; i < sourceNode.data.outputCount; i++) {
                            vars.push({ suffix: `.output[${i}]`, label: `#${i + 1}` });
                        }
                    } else {
                        vars.push({ suffix: '.output', label: '' });
                    }
                } else if (sourceNode.type === 'ai-image') {
                    vars.push({ suffix: '.output', label: '' });
                } else if (sourceNode.type === 'text-input') {
                    vars.push({ suffix: '.output', label: '' });
                } else if (sourceNode.type === 'list-picker') {
                    vars.push({ suffix: '.output', label: '' });
                } else if (sourceNode.type === 'image-set') {
                    vars.push({ suffix: '.output', label: '' });
                }

                const virtualLabel = nodeLabelMap.get(sourceNode.id) || sourceNode.data.label as string;

                vars.forEach(v => {
                    variables.push({
                        id: `${sourceNode.id}-${v.suffix}`,
                        label: v.label ? `${virtualLabel} ${v.label}` : virtualLabel,
                        varPath: `${virtualLabel}${v.suffix}`,
                        color: getColorForType(sourceNode.type || ''),
                        originalId: sourceNode.id, // Track ID for strict matching if needed
                        suffix: v.suffix // Pass suffix for migration reconstruction
                    });
                });
            }
            traverse(edge.source);
        }
    };

    traverse(nodeId);
    return variables;
};

const getColorForType = (type: string) => {
    if (type === 'ai-text') return 'bg-blue-500';
    if (type === 'ai-image') return 'bg-purple-500';
    if (type === 'text-input') return 'bg-green-500';
    if (type === 'list-picker') return 'bg-orange-500';
    if (type === 'telegram') return 'bg-sky-500';
    if (type === 'image-set') return 'bg-pink-500';
    return 'bg-neutral-500';
}


