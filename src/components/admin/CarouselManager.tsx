'use client';

import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, Save, X, Image, Eye, EyeOff, GripVertical, Loader2 } from 'lucide-react';
import {
    getCarouselItems,
    createCarouselItem,
    updateCarouselItem,
    deleteCarouselItem,
    toggleCarouselItemEnabled,
    reorderCarouselItems,
    CarouselItemData
} from '@/app/admin/carouselActions';

interface CarouselItem {
    id: string;
    title: string;
    description: string | null;
    imageUrl: string;
    toolId: string;
    badgeText: string | null;
    badgeColor: string | null;
    orderIndex: number;
    enabled: boolean;
}

export default function CarouselManager() {
    const [items, setItems] = useState<CarouselItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingItem, setEditingItem] = useState<CarouselItem | null>(null);
    const [showAddForm, setShowAddForm] = useState(false);
    const [saving, setSaving] = useState(false);
    const [draggedItem, setDraggedItem] = useState<CarouselItem | null>(null);

    useEffect(() => {
        loadCarouselItems();
    }, []);

    const loadCarouselItems = async () => {
        try {
            const data = await getCarouselItems();
            setItems(data as CarouselItem[]);
        } catch (error) {
            console.error('Error loading carousel items:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (item: CarouselItemData) => {
        setSaving(true);
        try {
            if (item.id) {
                await updateCarouselItem(item.id, item);
            } else {
                await createCarouselItem(item);
            }
            await loadCarouselItems();
            setEditingItem(null);
            setShowAddForm(false);
        } catch (error) {
            console.error('Error saving carousel item:', error);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to delete this carousel item?')) return;

        try {
            await deleteCarouselItem(id);
            await loadCarouselItems();
        } catch (error) {
            console.error('Error deleting carousel item:', error);
        }
    };

    const handleToggleEnabled = async (item: CarouselItem) => {
        try {
            await toggleCarouselItemEnabled(item.id);
            await loadCarouselItems();
        } catch (error) {
            console.error('Error toggling carousel item:', error);
        }
    };

    const handleDragStart = (e: React.DragEvent, item: CarouselItem) => {
        setDraggedItem(item);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    };

    const handleDrop = async (e: React.DragEvent, targetItem: CarouselItem) => {
        e.preventDefault();

        if (!draggedItem || draggedItem.id === targetItem.id) {
            setDraggedItem(null);
            return;
        }

        const draggedIndex = items.findIndex(item => item.id === draggedItem.id);
        const targetIndex = items.findIndex(item => item.id === targetItem.id);

        const newItems = [...items];
        newItems.splice(draggedIndex, 1);
        newItems.splice(targetIndex, 0, draggedItem);

        const updatedItems = newItems.map((item, index) => ({
            ...item,
            orderIndex: index + 1,
        }));

        setItems(updatedItems);

        try {
            await reorderCarouselItems(updatedItems.map(item => item.id));
        } catch (error) {
            console.error('Error updating order:', error);
            await loadCarouselItems();
        }

        setDraggedItem(null);
    };

    const handleDragEnd = () => {
        setDraggedItem(null);
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-bold text-white uppercase tracking-tight">Carousel Items</h2>
                    <p className="text-sm text-neutral-400 mt-1">Manage the tools carousel on the dashboard</p>
                </div>
                <button
                    onClick={() => setShowAddForm(true)}
                    className="px-6 py-3 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white font-bold uppercase tracking-wider text-sm transition-all duration-300 flex items-center gap-2 rounded-xl"
                >
                    <Plus className="w-4 h-4" />
                    Add Item
                </button>
            </div>

            {(showAddForm || editingItem) && (
                <CarouselItemForm
                    item={editingItem}
                    onSave={handleSave}
                    onCancel={() => {
                        setEditingItem(null);
                        setShowAddForm(false);
                    }}
                    saving={saving}
                />
            )}

            <div className="grid gap-4">
                {items.map((item) => (
                    <div
                        key={item.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, item)}
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, item)}
                        onDragEnd={handleDragEnd}
                        className={`relative backdrop-blur-xl bg-neutral-900/80 border-2 transition-all p-4 cursor-move rounded-xl ${draggedItem?.id === item.id
                                ? 'border-purple-400 opacity-50'
                                : 'border-white/10 hover:border-purple-400/40'
                            }`}
                    >
                        <div className="flex items-start gap-4">
                            <div className="flex-shrink-0 cursor-grab active:cursor-grabbing">
                                <GripVertical className="w-5 h-5 text-neutral-400" />
                            </div>

                            {item.imageUrl ? (
                                <img
                                    src={item.imageUrl}
                                    alt={item.title}
                                    className="w-24 h-24 object-cover rounded-lg border border-white/20"
                                />
                            ) : (
                                <div className="w-24 h-24 bg-neutral-800 border border-white/20 rounded-lg flex items-center justify-center">
                                    <Image className="w-8 h-8 text-neutral-600" />
                                </div>
                            )}

                            <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <h3 className="text-lg font-bold text-white">{item.title}</h3>
                                        <p className="text-sm text-neutral-400">Tool ID: {item.toolId}</p>
                                        {item.badgeText && (
                                            <span
                                                className="inline-block mt-2 px-2 py-1 text-xs font-bold text-white rounded"
                                                style={{ backgroundColor: item.badgeColor || '#a855f7' }}
                                            >
                                                {item.badgeText}
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={() => handleToggleEnabled(item)}
                                            className={`p-2 border-2 transition-all rounded-lg ${item.enabled
                                                    ? 'border-green-400/40 bg-green-500/20 text-green-300'
                                                    : 'border-neutral-600 bg-neutral-800 text-neutral-500'
                                                }`}
                                        >
                                            {item.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                                        </button>
                                        <button
                                            onClick={() => setEditingItem(item)}
                                            className="p-2 border-2 border-blue-400/40 bg-blue-500/20 text-blue-300 hover:bg-blue-500/30 transition-all rounded-lg"
                                        >
                                            <Pencil className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={() => handleDelete(item.id)}
                                            className="p-2 border-2 border-red-400/40 bg-red-500/20 text-red-300 hover:bg-red-500/30 transition-all rounded-lg"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                ))}

                {items.length === 0 && (
                    <div className="text-center py-12 text-neutral-500">
                        No carousel items yet. Add one to get started.
                    </div>
                )}
            </div>
        </div>
    );
}

function CarouselItemForm({
    item,
    onSave,
    onCancel,
    saving,
}: {
    item: CarouselItem | null;
    onSave: (item: CarouselItemData) => void;
    onCancel: () => void;
    saving: boolean;
}) {
    const [formData, setFormData] = useState<CarouselItemData>(
        item || {
            title: '',
            description: '',
            imageUrl: '',
            toolId: '',
            badgeText: '',
            badgeColor: '#a855f7',
            enabled: true,
        }
    );

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onSave(formData);
    };

    return (
        <div className="relative backdrop-blur-xl bg-neutral-900/90 border-2 border-purple-400/40 p-6 rounded-xl">
            <h3 className="text-xl font-bold text-white mb-4">{item ? 'Edit Item' : 'Add New Item'}</h3>

            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-bold text-white mb-2">Title</label>
                        <input
                            type="text"
                            value={formData.title}
                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                            required
                            className="w-full px-4 py-2 bg-neutral-800 border-2 border-white/20 text-white focus:border-purple-400/60 outline-none transition-colors rounded-lg"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-white mb-2">Tool ID</label>
                        <select
                            value={formData.toolId}
                            onChange={(e) => setFormData({ ...formData, toolId: e.target.value })}
                            required
                            className="w-full px-4 py-2 bg-neutral-800 border-2 border-white/20 text-white focus:border-purple-400/60 outline-none transition-colors rounded-lg"
                        >
                            <option value="">Select Tool</option>
                            <option value="generate">Generate</option>
                            <option value="edit">Edit</option>
                            <option value="storyboard">Storyboard</option>
                            <option value="angles">Angles</option>
                        </select>
                    </div>

                    <div className="md:col-span-2">
                        <label className="block text-sm font-bold text-white mb-2">Image URL</label>
                        <input
                            type="text"
                            value={formData.imageUrl}
                            onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                            required
                            placeholder="https://example.com/image.gif"
                            className="w-full px-4 py-2 bg-neutral-800 border-2 border-white/20 text-white focus:border-purple-400/60 outline-none transition-colors rounded-lg"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-white mb-2">Badge Text (Optional)</label>
                        <input
                            type="text"
                            value={formData.badgeText || ''}
                            onChange={(e) => setFormData({ ...formData, badgeText: e.target.value })}
                            placeholder="NEW"
                            className="w-full px-4 py-2 bg-neutral-800 border-2 border-white/20 text-white focus:border-purple-400/60 outline-none transition-colors rounded-lg"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-bold text-white mb-2">Badge Color</label>
                        <input
                            type="color"
                            value={formData.badgeColor || '#a855f7'}
                            onChange={(e) => setFormData({ ...formData, badgeColor: e.target.value })}
                            className="w-full h-10 px-2 py-1 bg-neutral-800 border-2 border-white/20 focus:border-purple-400/60 outline-none transition-colors rounded-lg"
                        />
                    </div>
                </div>

                <div className="flex items-center gap-4 pt-4 border-t-2 border-white/10">
                    <button
                        type="submit"
                        disabled={saving}
                        className="px-6 py-3 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white font-bold uppercase tracking-wider text-sm transition-all duration-300 flex items-center gap-2 disabled:opacity-50 rounded-xl"
                    >
                        {saving ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Saving...
                            </>
                        ) : (
                            <>
                                <Save className="w-4 h-4" />
                                Save
                            </>
                        )}
                    </button>
                    <button
                        type="button"
                        onClick={onCancel}
                        className="px-6 py-3 border-2 border-white/20 hover:border-red-400/60 text-white font-bold uppercase tracking-wider text-sm transition-all duration-300 flex items-center gap-2 rounded-xl"
                    >
                        <X className="w-4 h-4" />
                        Cancel
                    </button>
                </div>
            </form>
        </div>
    );
}
