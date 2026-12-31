'use client';

import { useState, useRef } from 'react';
import { X, Upload, Image as ImageIcon, Video, Sparkles, Globe, Lock, Loader2 } from 'lucide-react';

interface SaveAsTemplateModalProps {
    workflowId: string;
    workflowName: string;
    onClose: () => void;
    onSaved?: (template: any) => void;
}

const CATEGORIES = [
    { id: 'generation', label: 'Image Generation' },
    { id: 'editing', label: 'Image Editing' },
    { id: 'enhancement', label: 'Enhancement' },
    { id: 'automation', label: 'Automation' },
    { id: 'general', label: 'General' },
];

export default function SaveAsTemplateModal({ workflowId, workflowName, onClose, onSaved }: SaveAsTemplateModalProps) {
    const [title, setTitle] = useState(workflowName);
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('general');
    const [tags, setTags] = useState<string[]>([]);
    const [tagInput, setTagInput] = useState('');
    const [isPublic, setIsPublic] = useState(false);
    const [thumbnailUrl, setThumbnailUrl] = useState('');
    const [thumbnailType, setThumbnailType] = useState<'image' | 'video'>('image');
    const [uploading, setUploading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploading(true);
        setError('');

        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('templateId', 'new');

            const res = await fetch('/api/templates/upload', {
                method: 'POST',
                body: formData,
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Upload failed');
            }

            const data = await res.json();
            setThumbnailUrl(data.url);
            setThumbnailType(data.thumbnailType);
        } catch (err: any) {
            setError(err.message || 'Failed to upload thumbnail');
        } finally {
            setUploading(false);
        }
    };

    const handleAddTag = () => {
        const tag = tagInput.trim().toLowerCase();
        if (tag && !tags.includes(tag) && tags.length < 10) {
            setTags([...tags, tag]);
            setTagInput('');
        }
    };

    const handleRemoveTag = (tag: string) => {
        setTags(tags.filter(t => t !== tag));
    };

    const handleSave = async () => {
        if (!title.trim()) {
            setError('Title is required');
            return;
        }

        setSaving(true);
        setError('');

        try {
            const res = await fetch('/api/templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    workflowId,
                    title: title.trim(),
                    description: description.trim(),
                    thumbnailUrl: thumbnailUrl || null,
                    thumbnailType,
                    isPublic,
                    category,
                    tags,
                }),
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Failed to save template');
            }

            const data = await res.json();
            onSaved?.(data.template);
            onClose();
        } catch (err: any) {
            setError(err.message || 'Failed to save template');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80" onClick={onClose}>
            <div 
                className="bg-neutral-900 border border-white/10 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-auto"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between p-4 border-b border-white/10">
                    <div className="flex items-center gap-2">
                        <Sparkles className="w-5 h-5 text-purple-400" />
                        <h2 className="text-lg font-semibold">Save as Template</h2>
                    </div>
                    <button onClick={onClose} className="p-1 hover:bg-white/10 rounded">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-4 space-y-4">
                    {/* Thumbnail Upload */}
                    <div>
                        <label className="block text-sm font-medium text-neutral-300 mb-2">Thumbnail</label>
                        <div 
                            className="relative aspect-video bg-white/5 border border-dashed border-white/20 rounded-xl overflow-hidden cursor-pointer hover:border-purple-500/50 transition-colors"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {thumbnailUrl ? (
                                thumbnailType === 'video' ? (
                                    <video src={thumbnailUrl} className="w-full h-full object-cover" controls />
                                ) : (
                                    <img src={thumbnailUrl} alt="Thumbnail" className="w-full h-full object-cover" />
                                )
                            ) : (
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500">
                                    {uploading ? (
                                        <Loader2 className="w-8 h-8 animate-spin" />
                                    ) : (
                                        <>
                                            <Upload className="w-8 h-8 mb-2" />
                                            <span className="text-sm">Click to upload image or video</span>
                                            <span className="text-xs text-neutral-600 mt-1">JPG, PNG, GIF, MP4, WEBM</span>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*,video/*"
                            onChange={handleFileUpload}
                            className="hidden"
                        />
                    </div>

                    {/* Title */}
                    <div>
                        <label className="block text-sm font-medium text-neutral-300 mb-1">Title *</label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="My Awesome Workflow"
                            className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                        />
                    </div>

                    {/* Description */}
                    <div>
                        <label className="block text-sm font-medium text-neutral-300 mb-1">Description</label>
                        <textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Describe what this workflow does..."
                            rows={3}
                            className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50 resize-none"
                        />
                    </div>

                    {/* Category */}
                    <div>
                        <label className="block text-sm font-medium text-neutral-300 mb-1">Category</label>
                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                        >
                            {CATEGORIES.map((cat) => (
                                <option key={cat.id} value={cat.id}>{cat.label}</option>
                            ))}
                        </select>
                    </div>

                    {/* Tags */}
                    <div>
                        <label className="block text-sm font-medium text-neutral-300 mb-1">Tags</label>
                        <div className="flex flex-wrap gap-2 mb-2">
                            {tags.map((tag) => (
                                <span 
                                    key={tag}
                                    className="px-2 py-1 bg-purple-500/20 text-purple-300 rounded text-xs flex items-center gap-1"
                                >
                                    #{tag}
                                    <button onClick={() => handleRemoveTag(tag)} className="hover:text-white">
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
                                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                                placeholder="Add a tag..."
                                className="flex-1 px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                            />
                            <button
                                onClick={handleAddTag}
                                disabled={!tagInput.trim()}
                                className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm hover:bg-white/10 disabled:opacity-50"
                            >
                                Add
                            </button>
                        </div>
                    </div>

                    {/* Visibility */}
                    <div>
                        <label className="block text-sm font-medium text-neutral-300 mb-2">Visibility</label>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setIsPublic(false)}
                                className={`flex-1 p-3 rounded-xl border transition-all flex items-center justify-center gap-2 ${
                                    !isPublic 
                                        ? 'bg-purple-600/20 border-purple-500 text-purple-300' 
                                        : 'bg-white/5 border-white/10 text-neutral-400 hover:border-white/20'
                                }`}
                            >
                                <Lock className="w-4 h-4" />
                                Private
                            </button>
                            <button
                                onClick={() => setIsPublic(true)}
                                className={`flex-1 p-3 rounded-xl border transition-all flex items-center justify-center gap-2 ${
                                    isPublic 
                                        ? 'bg-purple-600/20 border-purple-500 text-purple-300' 
                                        : 'bg-white/5 border-white/10 text-neutral-400 hover:border-white/20'
                                }`}
                            >
                                <Globe className="w-4 h-4" />
                                Public
                            </button>
                        </div>
                        <p className="text-xs text-neutral-500 mt-2">
                            {isPublic 
                                ? 'Anyone can see and clone this template' 
                                : 'Only you can see this template'}
                        </p>
                    </div>

                    {/* Error */}
                    {error && (
                        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm">
                            {error}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="flex gap-3 p-4 border-t border-white/10">
                    <button
                        onClick={onClose}
                        className="flex-1 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm hover:bg-white/10"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving || !title.trim()}
                        className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                        {saving ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Saving...
                            </>
                        ) : (
                            <>
                                <Sparkles className="w-4 h-4" />
                                Save Template
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}
