'use client';

import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, Save, X, Sparkles, MoveUp, MoveDown, Loader2, Eye, EyeOff, ArrowLeft } from 'lucide-react';
import {
    getWorkflows,
    createWorkflow,
    updateWorkflow,
    deleteWorkflow,
    toggleWorkflowEnabled,
    WorkflowData,
    WorkflowInputData
} from '@/app/admin/workflowActions';

interface Workflow {
    id: string;
    name: string;
    description: string | null;
    webhookUrl: string;
    outputType: string;
    outputCount: number;
    icon: string;
    category: string;
    enabled: boolean;
    thumbnail: string | null;
    inputs: WorkflowInputData[];
}

export default function WorkflowManager() {
    const [workflows, setWorkflows] = useState<Workflow[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingWorkflow, setEditingWorkflow] = useState<Workflow | null>(null);
    const [showEditor, setShowEditor] = useState(false);
    const [saving, setSaving] = useState(false);

    const [formData, setFormData] = useState<WorkflowData>({
        name: '',
        description: '',
        webhookUrl: '',
        outputType: 'images',
        outputCount: 1,
        icon: 'Sparkles',
        category: 'generation',
        enabled: true,
        thumbnail: '',
        inputs: [],
    });

    useEffect(() => {
        loadWorkflows();
    }, []);

    const loadWorkflows = async () => {
        try {
            const data = await getWorkflows();
            setWorkflows(data as Workflow[]);
        } catch (error) {
            console.error('Error loading workflows:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleNew = () => {
        setEditingWorkflow(null);
        setFormData({
            name: '',
            description: '',
            webhookUrl: '',
            outputType: 'images',
            outputCount: 1,
            icon: 'Sparkles',
            category: 'generation',
            enabled: true,
            thumbnail: '',
            inputs: [],
        });
        setShowEditor(true);
    };

    const handleEdit = (workflow: Workflow) => {
        setEditingWorkflow(workflow);
        setFormData({
            id: workflow.id,
            name: workflow.name,
            description: workflow.description,
            webhookUrl: workflow.webhookUrl,
            outputType: workflow.outputType,
            outputCount: workflow.outputCount,
            icon: workflow.icon,
            category: workflow.category,
            enabled: workflow.enabled,
            thumbnail: workflow.thumbnail,
            inputs: workflow.inputs || [],
        });
        setShowEditor(true);
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            if (editingWorkflow) {
                await updateWorkflow(editingWorkflow.id, formData);
            } else {
                await createWorkflow(formData);
            }
            await loadWorkflows();
            setShowEditor(false);
        } catch (error) {
            console.error('Error saving workflow:', error);
            alert('Failed to save workflow');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to delete this workflow?')) return;
        try {
            await deleteWorkflow(id);
            await loadWorkflows();
        } catch (error) {
            console.error('Error deleting workflow:', error);
        }
    };

    const handleToggleEnabled = async (workflow: Workflow) => {
        try {
            await toggleWorkflowEnabled(workflow.id);
            await loadWorkflows();
        } catch (error) {
            console.error('Error toggling workflow:', error);
        }
    };

    const addInput = () => {
        const newInputs = [...(formData.inputs || [])];
        newInputs.push({
            fieldName: `field_${Date.now()}`,
            fieldType: 'text',
            label: 'New Field',
            placeholder: '',
            required: false,
            options: [],
            orderIndex: newInputs.length,
        });
        setFormData({ ...formData, inputs: newInputs });
    };

    const updateInput = (index: number, updates: Partial<WorkflowInputData>) => {
        const newInputs = [...(formData.inputs || [])];
        newInputs[index] = { ...newInputs[index], ...updates };
        setFormData({ ...formData, inputs: newInputs });
    };

    const removeInput = (index: number) => {
        const newInputs = (formData.inputs || []).filter((_, i) => i !== index);
        setFormData({ ...formData, inputs: newInputs });
    };

    const moveInput = (index: number, direction: 'up' | 'down') => {
        const newInputs = [...(formData.inputs || [])];
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= newInputs.length) return;
        [newInputs[index], newInputs[targetIndex]] = [newInputs[targetIndex], newInputs[index]];
        newInputs.forEach((input, i) => input.orderIndex = i);
        setFormData({ ...formData, inputs: newInputs });
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
            </div>
        );
    }

    if (showEditor) {
        return (
            <div className="space-y-6">
                <button
                    onClick={() => setShowEditor(false)}
                    className="flex items-center gap-2 text-neutral-400 hover:text-white transition-colors"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Back to Workflows
                </button>

                <div className="bg-neutral-900/80 border border-white/10 rounded-xl p-6">
                    <h2 className="text-xl font-bold text-white mb-6">
                        {editingWorkflow ? 'Edit Workflow' : 'Create Workflow'}
                    </h2>

                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm text-neutral-400 mb-2">Name</label>
                                <input
                                    type="text"
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    className="w-full px-4 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg focus:border-purple-400 outline-none"
                                    placeholder="Workflow name"
                                />
                            </div>
                            <div>
                                <label className="block text-sm text-neutral-400 mb-2">Category</label>
                                <select
                                    value={formData.category}
                                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                    className="w-full px-4 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg focus:border-purple-400 outline-none"
                                >
                                    <option value="generation">Generation</option>
                                    <option value="editing">Editing</option>
                                    <option value="enhancement">Enhancement</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm text-neutral-400 mb-2">Description</label>
                            <textarea
                                value={formData.description || ''}
                                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                className="w-full px-4 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg focus:border-purple-400 outline-none min-h-[80px]"
                                placeholder="Describe what this workflow does"
                            />
                        </div>

                        <div>
                            <label className="block text-sm text-neutral-400 mb-2">Webhook URL</label>
                            <input
                                type="url"
                                value={formData.webhookUrl}
                                onChange={(e) => setFormData({ ...formData, webhookUrl: e.target.value })}
                                className="w-full px-4 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg focus:border-purple-400 outline-none"
                                placeholder="https://your-webhook.com/endpoint"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm text-neutral-400 mb-2">Output Type</label>
                                <select
                                    value={formData.outputType}
                                    onChange={(e) => setFormData({ ...formData, outputType: e.target.value })}
                                    className="w-full px-4 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg focus:border-purple-400 outline-none"
                                >
                                    <option value="images">Images</option>
                                    <option value="video">Video</option>
                                    <option value="text">Text</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm text-neutral-400 mb-2">Output Count</label>
                                <input
                                    type="number"
                                    min="1"
                                    max="10"
                                    value={formData.outputCount}
                                    onChange={(e) => setFormData({ ...formData, outputCount: parseInt(e.target.value) || 1 })}
                                    className="w-full px-4 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg focus:border-purple-400 outline-none"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm text-neutral-400 mb-2">Thumbnail URL (optional)</label>
                            <input
                                type="url"
                                value={formData.thumbnail || ''}
                                onChange={(e) => setFormData({ ...formData, thumbnail: e.target.value })}
                                className="w-full px-4 py-2 bg-neutral-800 border border-white/10 text-white rounded-lg focus:border-purple-400 outline-none"
                                placeholder="https://example.com/thumbnail.png"
                            />
                        </div>

                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={formData.enabled}
                                onChange={(e) => setFormData({ ...formData, enabled: e.target.checked })}
                                className="w-4 h-4 rounded"
                            />
                            <span className="text-sm text-neutral-300">Enabled</span>
                        </label>

                        {/* Input Fields Section */}
                        <div className="border-t border-white/10 pt-6 mt-6">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-semibold text-white">Input Fields</h3>
                                <button
                                    onClick={addInput}
                                    className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-white text-sm"
                                >
                                    <Plus className="w-4 h-4" />
                                    Add Field
                                </button>
                            </div>

                            <div className="space-y-3">
                                {(formData.inputs || []).map((input, index) => (
                                    <div key={index} className="bg-neutral-800/50 border border-white/10 rounded-lg p-4">
                                        <div className="flex items-center justify-between mb-3">
                                            <span className="text-sm font-medium text-white">Field {index + 1}</span>
                                            <div className="flex gap-1">
                                                <button
                                                    onClick={() => moveInput(index, 'up')}
                                                    disabled={index === 0}
                                                    className="p-1 hover:bg-white/10 rounded disabled:opacity-30"
                                                >
                                                    <MoveUp className="w-4 h-4 text-neutral-400" />
                                                </button>
                                                <button
                                                    onClick={() => moveInput(index, 'down')}
                                                    disabled={index === (formData.inputs?.length || 0) - 1}
                                                    className="p-1 hover:bg-white/10 rounded disabled:opacity-30"
                                                >
                                                    <MoveDown className="w-4 h-4 text-neutral-400" />
                                                </button>
                                                <button
                                                    onClick={() => removeInput(index)}
                                                    className="p-1 hover:bg-red-500/20 rounded text-red-400"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs text-neutral-500 mb-1">Field Name</label>
                                                <input
                                                    type="text"
                                                    value={input.fieldName}
                                                    onChange={(e) => updateInput(index, { fieldName: e.target.value })}
                                                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white text-sm rounded focus:border-purple-400 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs text-neutral-500 mb-1">Type</label>
                                                <select
                                                    value={input.fieldType}
                                                    onChange={(e) => updateInput(index, { fieldType: e.target.value })}
                                                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white text-sm rounded focus:border-purple-400 outline-none"
                                                >
                                                    <option value="text">Text</option>
                                                    <option value="textarea">Textarea</option>
                                                    <option value="image">Image</option>
                                                    <option value="number">Number</option>
                                                    <option value="select">Select</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-xs text-neutral-500 mb-1">Label</label>
                                                <input
                                                    type="text"
                                                    value={input.label}
                                                    onChange={(e) => updateInput(index, { label: e.target.value })}
                                                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white text-sm rounded focus:border-purple-400 outline-none"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs text-neutral-500 mb-1">Placeholder</label>
                                                <input
                                                    type="text"
                                                    value={input.placeholder || ''}
                                                    onChange={(e) => updateInput(index, { placeholder: e.target.value })}
                                                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white text-sm rounded focus:border-purple-400 outline-none"
                                                />
                                            </div>
                                        </div>

                                        {input.fieldType === 'select' && (
                                            <div className="mt-3">
                                                <label className="block text-xs text-neutral-500 mb-1">Options (comma separated)</label>
                                                <input
                                                    type="text"
                                                    value={(input.options || []).join(', ')}
                                                    onChange={(e) => updateInput(index, { options: e.target.value.split(',').map(s => s.trim()) })}
                                                    className="w-full px-3 py-2 bg-neutral-900 border border-white/10 text-white text-sm rounded focus:border-purple-400 outline-none"
                                                    placeholder="Option 1, Option 2, Option 3"
                                                />
                                            </div>
                                        )}

                                        <label className="flex items-center gap-2 mt-3 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={input.required}
                                                onChange={(e) => updateInput(index, { required: e.target.checked })}
                                                className="w-3 h-3 rounded"
                                            />
                                            <span className="text-xs text-neutral-400">Required</span>
                                        </label>
                                    </div>
                                ))}

                                {(formData.inputs || []).length === 0 && (
                                    <div className="text-center py-8 text-neutral-500 text-sm">
                                        No input fields. Click "Add Field" to create one.
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="flex gap-3 pt-4 border-t border-white/10">
                            <button
                                onClick={handleSave}
                                disabled={saving || !formData.name || !formData.webhookUrl}
                                className="flex items-center gap-2 px-6 py-3 bg-purple-600 hover:bg-purple-500 rounded-lg text-white font-medium disabled:opacity-50"
                            >
                                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                Save Workflow
                            </button>
                            <button
                                onClick={() => setShowEditor(false)}
                                className="px-6 py-3 border border-white/20 rounded-lg text-white hover:bg-white/5"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-bold text-white uppercase tracking-tight">Workflows</h2>
                    <p className="text-sm text-neutral-400 mt-1">Create custom workflows with webhook integrations</p>
                </div>
                <button
                    onClick={handleNew}
                    className="px-6 py-3 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white font-bold uppercase tracking-wider text-sm transition-all rounded-xl flex items-center gap-2"
                >
                    <Plus className="w-4 h-4" />
                    New Workflow
                </button>
            </div>

            <div className="grid gap-4">
                {workflows.map((workflow) => (
                    <div
                        key={workflow.id}
                        className="relative backdrop-blur-xl bg-neutral-900/80 border border-white/10 hover:border-purple-400/40 rounded-xl p-6 transition-all"
                    >
                        <div className="flex items-start gap-4">
                            {workflow.thumbnail ? (
                                <img
                                    src={workflow.thumbnail}
                                    alt={workflow.name}
                                    className="w-20 h-20 object-cover rounded-lg border border-white/20"
                                />
                            ) : (
                                <div className="w-20 h-20 bg-neutral-800 border border-white/10 rounded-lg flex items-center justify-center">
                                    <Sparkles className="w-8 h-8 text-purple-400" />
                                </div>
                            )}

                            <div className="flex-1">
                                <div className="flex items-center gap-3 mb-2">
                                    <h3 className="text-lg font-bold text-white">{workflow.name}</h3>
                                    <span className={`px-2 py-1 text-xs rounded-full ${workflow.enabled ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
                                        {workflow.enabled ? 'Active' : 'Disabled'}
                                    </span>
                                </div>
                                {workflow.description && (
                                    <p className="text-neutral-400 text-sm mb-2">{workflow.description}</p>
                                )}
                                <div className="flex items-center gap-4 text-xs text-neutral-500">
                                    <span className="capitalize">{workflow.category}</span>
                                    <span>{workflow.outputCount} {workflow.outputType}</span>
                                    <span>{workflow.inputs?.length || 0} inputs</span>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => handleToggleEnabled(workflow)}
                                    className={`p-2 border-2 rounded-lg transition-all ${workflow.enabled
                                            ? 'border-green-400/40 bg-green-500/20 text-green-300'
                                            : 'border-neutral-600 bg-neutral-800 text-neutral-500'
                                        }`}
                                >
                                    {workflow.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                                </button>
                                <button
                                    onClick={() => handleEdit(workflow)}
                                    className="p-2 border-2 border-blue-400/40 bg-blue-500/20 text-blue-300 hover:bg-blue-500/30 rounded-lg transition-all"
                                >
                                    <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                    onClick={() => handleDelete(workflow.id)}
                                    className="p-2 border-2 border-red-400/40 bg-red-500/20 text-red-300 hover:bg-red-500/30 rounded-lg transition-all"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                ))}

                {workflows.length === 0 && (
                    <div className="text-center py-12 text-neutral-500">
                        No workflows yet. Create one to get started.
                    </div>
                )}
            </div>
        </div>
    );
}
