'use client';

import React, { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Search, Plus, Users, MapPin, Package, Star, Grid3X3,
  Trash2, Edit3, MoreHorizontal, Upload, Image as ImageIcon,
  Loader2, ChevronRight, Check, Sparkles, Pin, PinOff
} from 'lucide-react';
import Image from 'next/image';
import { useAssets } from '@/hooks/useAssets';
import type { 
  Asset, 
  AssetType, 
  AssetCategory,
  CharacterAsset,
  LocationAsset,
  PropAsset,
  CreateAssetInput 
} from '@/types/assets';
import { getPrimaryImageUrl, ASSET_TYPE_CONFIG, ASSET_COLORS } from '@/types/assets';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface AssetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAsset?: (asset: Asset) => void;
  onSelectMultiple?: (assets: Asset[]) => void;
  multiSelect?: boolean;
  filterType?: AssetType;
  selectedAssetIds?: string[];
}

type ModalView = 'browse' | 'create' | 'edit';

// ═══════════════════════════════════════════════════════════════
// CATEGORY CONFIG
// ═══════════════════════════════════════════════════════════════

const CATEGORIES: { key: AssetCategory; label: string; icon: React.ReactNode }[] = [
  { key: 'all', label: 'All', icon: <Grid3X3 size={16} /> },
  { key: 'pinned', label: 'Pinned', icon: <Star size={16} /> },
  { key: 'characters', label: 'Characters', icon: <Users size={16} /> },
  { key: 'locations', label: 'Locations', icon: <MapPin size={16} /> },
  { key: 'props', label: 'Props', icon: <Package size={16} /> },
];

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export function AssetsModal({
  isOpen,
  onClose,
  onSelectAsset,
  onSelectMultiple,
  multiSelect = false,
  filterType,
  selectedAssetIds = [],
}: AssetsModalProps) {
  const {
    filteredAssets,
    category,
    searchQuery,
    isLoading,
    isCreating,
    setCategory,
    setSearchQuery,
    createAsset,
    deleteAsset,
    togglePin,
    selectAsset,
    selectedAsset,
  } = useAssets();

  const [view, setView] = useState<ModalView>('browse');
  const [createType, setCreateType] = useState<AssetType>('character');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(selectedAssetIds));
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [contextMenuId, setContextMenuId] = useState<string | null>(null);

  // ─── Create Form State ───
  const [formData, setFormData] = useState<Partial<CreateAssetInput>>({});
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── Handlers ───
  const handleAssetClick = useCallback((asset: Asset) => {
    if (multiSelect) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        if (next.has(asset.id)) {
          next.delete(asset.id);
        } else {
          next.add(asset.id);
        }
        return next;
      });
    } else {
      onSelectAsset?.(asset);
      onClose();
    }
  }, [multiSelect, onSelectAsset, onClose]);

  const handleConfirmSelection = useCallback(() => {
    const selected = filteredAssets.filter(a => selectedIds.has(a.id));
    onSelectMultiple?.(selected);
    onClose();
  }, [filteredAssets, selectedIds, onSelectMultiple, onClose]);

  const handleCreateNew = useCallback((type: AssetType) => {
    setCreateType(type);
    setFormData({ type, name: '', description: '' });
    setPreviewImage(null);
    setView('create');
  }, []);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFormData(prev => ({ ...prev, imageFile: file }));
      const reader = new FileReader();
      reader.onload = () => setPreviewImage(reader.result as string);
      reader.readAsDataURL(file);
    }
  }, []);

  const handleSubmitCreate = useCallback(async () => {
    if (!formData.name?.trim()) return;

    const input: CreateAssetInput = {
      type: createType,
      name: formData.name || '',
      description: formData.description || '',
      tags: formData.tags,
      color: formData.color,
      imageFile: formData.imageFile,
      imageUrl: formData.imageUrl,
      // Character
      appearance: formData.appearance,
      personality: formData.personality,
      outfit: formData.outfit,
      pose: formData.pose,
      // Location
      environment: formData.environment,
      lighting: formData.lighting,
      timeOfDay: formData.timeOfDay,
      weather: formData.weather,
      // Prop
      details: formData.details,
      material: formData.material,
      size: formData.size,
      style: formData.style,
    };

    const created = await createAsset(input);
    if (created) {
      setView('browse');
      setFormData({});
      setPreviewImage(null);
    }
  }, [formData, createType, createAsset]);

  const handleDelete = useCallback(async (id: string) => {
    await deleteAsset(id);
    setContextMenuId(null);
  }, [deleteAsset]);

  const handleTogglePin = useCallback(async (id: string) => {
    await togglePin(id);
    setContextMenuId(null);
  }, [togglePin]);

  // ─── Apply filter type if provided ───
  const displayAssets = filterType 
    ? filteredAssets.filter(a => a.type === filterType)
    : filteredAssets;

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="bg-[#0c0c0c] border border-white/10 rounded-2xl w-full max-w-4xl h-[600px] flex overflow-hidden shadow-2xl"
          onClick={e => e.stopPropagation()}
        >
          {/* Sidebar */}
          <div className="w-48 border-r border-white/5 flex flex-col">
            {/* Header */}
            <div className="p-4 border-b border-white/5">
              <h2 className="text-lg font-semibold text-white">Assets</h2>
            </div>

            {/* Categories */}
            <nav className="flex-1 p-2 space-y-1">
              {CATEGORIES.map(cat => (
                <button
                  key={cat.key}
                  onClick={() => {
                    setCategory(cat.key);
                    setView('browse');
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all ${
                    category === cat.key && view === 'browse'
                      ? 'bg-white/10 text-white'
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {cat.icon}
                  {cat.label}
                </button>
              ))}
            </nav>
          </div>

          {/* Main Content */}
          <div className="flex-1 flex flex-col">
            {/* Top Bar */}
            <div className="flex items-center gap-3 p-4 border-b border-white/5">
              {/* Search */}
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search..."
                  className="w-full pl-10 pr-4 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20"
                />
              </div>

              {/* Close */}
              <button
                onClick={onClose}
                className="p-2 hover:bg-white/10 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-neutral-400" />
              </button>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto p-4">
              <AnimatePresence mode="wait">
                {view === 'browse' ? (
                  <motion.div
                    key="browse"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3"
                  >
                    {/* Create New Card */}
                    <CreateNewCard onCreateType={handleCreateNew} />

                    {/* Asset Cards */}
                    {isLoading ? (
                      <div className="col-span-full flex items-center justify-center py-20">
                        <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
                      </div>
                    ) : displayAssets.length === 0 ? (
                      <div className="col-span-full flex flex-col items-center justify-center py-20 text-neutral-500">
                        <Sparkles className="w-10 h-10 mb-3 opacity-50" />
                        <p className="text-sm">No assets found</p>
                      </div>
                    ) : (
                      displayAssets.map(asset => (
                        <AssetCard
                          key={asset.id}
                          asset={asset}
                          isSelected={selectedIds.has(asset.id)}
                          isHovered={hoveredId === asset.id}
                          showContextMenu={contextMenuId === asset.id}
                          onClick={() => handleAssetClick(asset)}
                          onHover={setHoveredId}
                          onContextMenu={() => setContextMenuId(contextMenuId === asset.id ? null : asset.id)}
                          onDelete={() => handleDelete(asset.id)}
                          onTogglePin={() => handleTogglePin(asset.id)}
                        />
                      ))
                    )}
                  </motion.div>
                ) : view === 'create' ? (
                  <CreateAssetForm
                    type={createType}
                    formData={formData}
                    setFormData={setFormData}
                    previewImage={previewImage}
                    fileInputRef={fileInputRef}
                    onFileSelect={handleFileSelect}
                    onSubmit={handleSubmitCreate}
                    onCancel={() => setView('browse')}
                    isCreating={isCreating}
                  />
                ) : null}
              </AnimatePresence>
            </div>

            {/* Footer - Multi-select confirm */}
            {multiSelect && selectedIds.size > 0 && (
              <div className="p-4 border-t border-white/5 flex items-center justify-between">
                <span className="text-sm text-neutral-400">
                  {selectedIds.size} selected
                </span>
                <button
                  onClick={handleConfirmSelection}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-sm font-medium text-white transition-colors"
                >
                  Confirm Selection
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUB-COMPONENTS
// ═══════════════════════════════════════════════════════════════

function CreateNewCard({ onCreateType }: { onCreateType: (type: AssetType) => void }) {
  const [showOptions, setShowOptions] = useState(false);

  return (
    <div className="relative">
      <motion.button
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        onClick={() => setShowOptions(!showOptions)}
        className="w-full aspect-[3/4] rounded-xl bg-neutral-900/50 border-2 border-dashed border-white/10 hover:border-white/20 flex flex-col items-center justify-center gap-2 transition-all group"
      >
        <div className="p-3 rounded-full bg-white/5 group-hover:bg-white/10 transition-colors">
          <Plus className="w-6 h-6 text-neutral-400" />
        </div>
        <span className="text-xs text-neutral-400 font-medium">Create new</span>
      </motion.button>

      <AnimatePresence>
        {showOptions && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute top-full left-0 right-0 mt-2 bg-neutral-900 border border-white/10 rounded-lg overflow-hidden shadow-xl z-10"
          >
            {(['character', 'location', 'prop'] as AssetType[]).map(type => (
              <button
                key={type}
                onClick={() => {
                  onCreateType(type);
                  setShowOptions(false);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-neutral-300 hover:bg-white/5 hover:text-white transition-colors"
              >
                {type === 'character' && <Users size={14} />}
                {type === 'location' && <MapPin size={14} />}
                {type === 'prop' && <Package size={14} />}
                {ASSET_TYPE_CONFIG[type].singular}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AssetCard({
  asset,
  isSelected,
  isHovered,
  showContextMenu,
  onClick,
  onHover,
  onContextMenu,
  onDelete,
  onTogglePin,
}: {
  asset: Asset;
  isSelected: boolean;
  isHovered: boolean;
  showContextMenu: boolean;
  onClick: () => void;
  onHover: (id: string | null) => void;
  onContextMenu: () => void;
  onDelete: () => Promise<void> | void;
  onTogglePin: () => Promise<void> | void;
}) {
  const imageUrl = getPrimaryImageUrl(asset);
  const typeIcon = asset.type === 'character' ? <Users size={10} /> 
    : asset.type === 'location' ? <MapPin size={10} /> 
    : <Package size={10} />;

  return (
    <motion.div
      whileHover={{ scale: 1.02 }}
      className="relative group"
      onMouseEnter={() => onHover(asset.id)}
      onMouseLeave={() => onHover(null)}
    >
      <button
        onClick={onClick}
        className={`w-full aspect-[3/4] rounded-xl overflow-hidden border-2 transition-all ${
          isSelected
            ? 'border-purple-500 ring-2 ring-purple-500/30'
            : 'border-transparent hover:border-white/20'
        }`}
      >
        {/* Image or Placeholder */}
        {imageUrl ? (
          <div className="relative w-full h-full">
            <Image
              src={imageUrl}
              alt={asset.name}
              fill
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
          </div>
        ) : (
          <div 
            className="w-full h-full flex items-center justify-center"
            style={{ backgroundColor: asset.color + '20' }}
          >
            <div 
              className="p-4 rounded-full"
              style={{ backgroundColor: asset.color + '40' }}
            >
              {asset.type === 'character' && <Users className="w-6 h-6" style={{ color: asset.color }} />}
              {asset.type === 'location' && <MapPin className="w-6 h-6" style={{ color: asset.color }} />}
              {asset.type === 'prop' && <Package className="w-6 h-6" style={{ color: asset.color }} />}
            </div>
          </div>
        )}

        {/* Name & Type Badge */}
        <div className="absolute bottom-0 left-0 right-0 p-2">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium"
              style={{ backgroundColor: asset.color, color: '#fff' }}
            >
              {typeIcon}
            </span>
            <span className="text-xs text-white font-medium truncate">{asset.name}</span>
          </div>
        </div>

        {/* Selection Indicator */}
        {isSelected && (
          <div className="absolute top-2 right-2 p-1 bg-purple-500 rounded-full">
            <Check className="w-3 h-3 text-white" />
          </div>
        )}

        {/* Pinned Indicator */}
        {asset.isPinned && !isSelected && (
          <div className="absolute top-2 right-2 p-1 bg-amber-500/80 rounded-full">
            <Star className="w-3 h-3 text-white fill-white" />
          </div>
        )}
      </button>

      {/* Context Menu Button */}
      <button
        onClick={e => {
          e.stopPropagation();
          onContextMenu();
        }}
        className={`absolute top-2 left-2 p-1.5 bg-black/60 hover:bg-black/80 rounded-lg transition-all ${
          isHovered || showContextMenu ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <MoreHorizontal className="w-3 h-3 text-white" />
      </button>

      {/* Context Menu Dropdown */}
      <AnimatePresence>
        {showContextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="absolute top-8 left-2 bg-neutral-900 border border-white/10 rounded-lg overflow-hidden shadow-xl z-20 min-w-[120px]"
          >
            <button
              onClick={e => {
                e.stopPropagation();
                onTogglePin();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-300 hover:bg-white/5 hover:text-white"
            >
              {asset.isPinned ? <PinOff size={12} /> : <Pin size={12} />}
              {asset.isPinned ? 'Unpin' : 'Pin'}
            </button>
            <button
              onClick={e => {
                e.stopPropagation();
                onDelete();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-500/10 hover:text-red-300"
            >
              <Trash2 size={12} />
              Delete
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function CreateAssetForm({
  type,
  formData,
  setFormData,
  previewImage,
  fileInputRef,
  onFileSelect,
  onSubmit,
  onCancel,
  isCreating,
}: {
  type: AssetType;
  formData: Partial<CreateAssetInput>;
  setFormData: React.Dispatch<React.SetStateAction<Partial<CreateAssetInput>>>;
  previewImage: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSubmit: () => void;
  onCancel: () => void;
  isCreating: boolean;
}) {
  const config = ASSET_TYPE_CONFIG[type];

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="max-w-lg mx-auto space-y-6"
    >
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={onCancel}
          className="p-2 hover:bg-white/5 rounded-lg"
        >
          <ChevronRight className="w-5 h-5 text-neutral-400 rotate-180" />
        </button>
        <h3 className="text-lg font-semibold text-white">
          Create {config.singular}
        </h3>
      </div>

      {/* Image Upload */}
      <div
        onClick={() => fileInputRef.current?.click()}
        className="relative aspect-video rounded-xl border-2 border-dashed border-white/10 hover:border-white/20 cursor-pointer overflow-hidden transition-colors"
      >
        {previewImage ? (
          <Image src={previewImage} alt="Preview" fill className="object-cover" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-neutral-500">
            <Upload className="w-8 h-8" />
            <span className="text-sm">Upload reference image</span>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={onFileSelect}
          className="hidden"
        />
      </div>

      {/* Form Fields */}
      <div className="space-y-4">
        {/* Name */}
        <div>
          <label className="block text-xs text-neutral-500 mb-1">Name</label>
          <input
            type="text"
            value={formData.name || ''}
            onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
            placeholder={`My ${config.singular.toLowerCase()}`}
            className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20"
          />
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs text-neutral-500 mb-1">Description</label>
          <textarea
            value={formData.description || ''}
            onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
            placeholder={config.placeholder}
            rows={3}
            className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
          />
        </div>

        {/* Type-specific fields */}
        {type === 'character' && (
          <div>
            <label className="block text-xs text-neutral-500 mb-1">Appearance</label>
            <textarea
              value={formData.appearance || ''}
              onChange={e => setFormData(prev => ({ ...prev, appearance: e.target.value }))}
              placeholder="Detailed visual description..."
              rows={3}
              className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
            />
          </div>
        )}

        {type === 'location' && (
          <div>
            <label className="block text-xs text-neutral-500 mb-1">Environment</label>
            <textarea
              value={formData.environment || ''}
              onChange={e => setFormData(prev => ({ ...prev, environment: e.target.value }))}
              placeholder="Detailed environment description..."
              rows={3}
              className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
            />
          </div>
        )}

        {type === 'prop' && (
          <div>
            <label className="block text-xs text-neutral-500 mb-1">Details</label>
            <textarea
              value={formData.details || ''}
              onChange={e => setFormData(prev => ({ ...prev, details: e.target.value }))}
              placeholder="Detailed prop description..."
              rows={3}
              className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
            />
          </div>
        )}

        {/* Color Picker */}
        <div>
          <label className="block text-xs text-neutral-500 mb-2">Color</label>
          <div className="flex flex-wrap gap-2">
            {ASSET_COLORS.map(color => (
              <button
                key={color}
                onClick={() => setFormData(prev => ({ ...prev, color }))}
                className={`w-8 h-8 rounded-full border-2 transition-all ${
                  formData.color === color
                    ? 'border-white scale-110'
                    : 'border-transparent hover:scale-105'
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-3 pt-4">
        <button
          onClick={onCancel}
          className="flex-1 py-2.5 border border-white/10 hover:bg-white/5 rounded-lg text-sm font-medium text-neutral-400 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={onSubmit}
          disabled={isCreating || !formData.name?.trim()}
          className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium text-white transition-colors flex items-center justify-center gap-2"
        >
          {isCreating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Creating...
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" />
              Create {config.singular}
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
}

export default AssetsModal;
