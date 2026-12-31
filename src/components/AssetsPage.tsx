'use client';

import React, { useState, useRef, useCallback, useMemo } from 'react';
import {
  Users, MapPin, Package, Plus, Trash2, Edit3, X, Check, Upload,
  Image as ImageIcon, Loader2, Star, Search, MoreVertical, Sparkles,
  Grid, List, ChevronDown, Pin, PinOff, Layers, Filter
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { useAssets } from '@/hooks/useAssets';
import type {
  Asset,
  AssetType,
  AssetCategory,
  CharacterAsset,
  LocationAsset,
  PropAsset,
  CreateAssetInput,
} from '@/types/assets';
import { getPrimaryImageUrl, ASSET_TYPE_CONFIG, ASSET_COLORS } from '@/types/assets';
import { Theme, DEFAULT_THEME } from '@/lib/themes';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface AssetsPageProps {
  theme?: Theme;
  filterType?: AssetType;
  onSelectAsset?: (asset: Asset) => void;
}

type ViewMode = 'grid' | 'list';

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export function AssetsPage({ theme = DEFAULT_THEME, filterType, onSelectAsset }: AssetsPageProps) {
  const {
    assets,
    filteredAssets,
    characters,
    locations,
    props,
    pinnedAssets,
    category,
    searchQuery,
    isLoading,
    isCreating,
    selectedAsset,
    setCategory,
    setSearchQuery,
    createAsset,
    updateAsset,
    deleteAsset,
    togglePin,
    selectAsset,
  } = useAssets();

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createType, setCreateType] = useState<AssetType>('character');
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);

  // Apply filter type if provided
  const displayAssets = useMemo(() => {
    if (filterType) {
      return assets.filter(a => a.type === filterType);
    }
    return filteredAssets;
  }, [filterType, assets, filteredAssets]);

  // Category buttons config
  const categories: { key: AssetCategory; label: string; icon: React.ReactNode; count: number }[] = [
    { key: 'all', label: 'All', icon: <Layers size={16} />, count: assets.length },
    { key: 'pinned', label: 'Pinned', icon: <Star size={16} />, count: pinnedAssets.length },
    { key: 'characters', label: 'Characters', icon: <Users size={16} />, count: characters.length },
    { key: 'locations', label: 'Locations', icon: <MapPin size={16} />, count: locations.length },
    { key: 'props', label: 'Props', icon: <Package size={16} />, count: props.length },
  ];

  const handleCreateNew = (type: AssetType) => {
    setCreateType(type);
    setShowCreateModal(true);
  };

  const handleEdit = (asset: Asset) => {
    setEditingAsset(asset);
  };

  const handleDelete = async (id: string) => {
    if (confirm('Delete this asset?')) {
      await deleteAsset(id);
    }
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="px-6 pt-6 pb-4 border-b border-white/5 space-y-4">
        {/* Title & Actions */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">
              {filterType ? ASSET_TYPE_CONFIG[filterType].label : 'Assets'}
            </h1>
            <p className="text-sm text-neutral-500 mt-1">
              {filterType 
                ? `Manage your ${ASSET_TYPE_CONFIG[filterType].label.toLowerCase()} for consistent generation`
                : 'Characters, locations, and props for consistent generation'
              }
            </p>
          </div>

          {/* Create Button */}
          <div className="relative group">
            <button
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white font-medium text-sm shadow-lg transition-all hover:scale-105`}
            >
              <Plus size={18} />
              Create New
              <ChevronDown size={14} className="opacity-60" />
            </button>
            
            {/* Dropdown */}
            <div className="absolute right-0 top-full mt-2 py-2 px-1 min-w-[160px] rounded-xl bg-black/95 border border-white/10 shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
              {(['character', 'location', 'prop'] as AssetType[]).map(type => (
                <button
                  key={type}
                  onClick={() => handleCreateNew(type)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-neutral-300 hover:bg-white/5 hover:text-white transition-colors"
                >
                  {type === 'character' && <Users size={16} />}
                  {type === 'location' && <MapPin size={16} />}
                  {type === 'prop' && <Package size={16} />}
                  {ASSET_TYPE_CONFIG[type].singular}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filters & Search */}
        <div className="flex items-center gap-3">
          {/* Category Tabs */}
          {!filterType && (
            <div className="flex items-center gap-1 p-1 bg-white/5 rounded-xl">
              {categories.map(cat => (
                <button
                  key={cat.key}
                  onClick={() => setCategory(cat.key)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    category === cat.key
                      ? `bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white`
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {cat.icon}
                  <span className="hidden sm:inline">{cat.label}</span>
                  <span className="text-xs opacity-60">{cat.count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Search */}
          <div className="flex-1 relative max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search assets..."
              className="w-full pl-10 pr-4 py-2 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20"
            />
          </div>

          {/* View Toggle */}
          <div className="flex items-center gap-1 p-1 bg-white/5 rounded-lg">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-2 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-white'}`}
            >
              <Grid size={16} />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-2 rounded-md transition-colors ${viewMode === 'list' ? 'bg-white/10 text-white' : 'text-neutral-500 hover:text-white'}`}
            >
              <List size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
          </div>
        ) : displayAssets.length === 0 ? (
          <EmptyState 
            filterType={filterType} 
            onCreateNew={handleCreateNew}
            theme={theme}
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {displayAssets.map(asset => (
              <AssetCard
                key={asset.id}
                asset={asset}
                theme={theme}
                onEdit={() => handleEdit(asset)}
                onDelete={() => handleDelete(asset.id)}
                onTogglePin={() => togglePin(asset.id)}
                onClick={() => onSelectAsset?.(asset)}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {displayAssets.map(asset => (
              <AssetListItem
                key={asset.id}
                asset={asset}
                theme={theme}
                onEdit={() => handleEdit(asset)}
                onDelete={() => handleDelete(asset.id)}
                onTogglePin={() => togglePin(asset.id)}
                onClick={() => onSelectAsset?.(asset)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Create Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <CreateAssetModal
            type={createType}
            theme={theme}
            isCreating={isCreating}
            onClose={() => setShowCreateModal(false)}
            onSubmit={async (input) => {
              const created = await createAsset(input);
              if (created) {
                setShowCreateModal(false);
              }
            }}
          />
        )}
      </AnimatePresence>

      {/* Edit Modal */}
      <AnimatePresence>
        {editingAsset && (
          <EditAssetModal
            asset={editingAsset}
            theme={theme}
            onClose={() => setEditingAsset(null)}
            onSave={async (input) => {
              await updateAsset(input);
              setEditingAsset(null);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUB-COMPONENTS
// ═══════════════════════════════════════════════════════════════

function EmptyState({ 
  filterType, 
  onCreateNew,
  theme 
}: { 
  filterType?: AssetType; 
  onCreateNew: (type: AssetType) => void;
  theme: Theme;
}) {
  const type = filterType || 'character';
  const config = ASSET_TYPE_CONFIG[type];

  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="relative mb-6">
        <div className={`w-20 h-20 rounded-2xl bg-gradient-to-br ${theme.uiColors.buttonGradient} opacity-20 blur-xl absolute inset-0`} />
        <div className="relative w-20 h-20 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
          {type === 'character' && <Users className="w-8 h-8 text-neutral-500" />}
          {type === 'location' && <MapPin className="w-8 h-8 text-neutral-500" />}
          {type === 'prop' && <Package className="w-8 h-8 text-neutral-500" />}
        </div>
      </div>
      <h3 className="text-lg font-semibold text-white mb-2">
        No {filterType ? config.label.toLowerCase() : 'assets'} yet
      </h3>
      <p className="text-sm text-neutral-500 max-w-sm mb-6">
        Create {filterType ? config.label.toLowerCase() : 'characters, locations, and props'} for consistent generation across your projects.
      </p>
      <button
        onClick={() => onCreateNew(type)}
        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r ${theme.uiColors.buttonGradient} text-white font-medium text-sm`}
      >
        <Plus size={18} />
        Create {config.singular}
      </button>
    </div>
  );
}

function AssetCard({
  asset,
  theme,
  onEdit,
  onDelete,
  onTogglePin,
  onClick,
}: {
  asset: Asset;
  theme: Theme;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onClick?: () => void;
}) {
  const [showMenu, setShowMenu] = useState(false);
  const imageUrl = getPrimaryImageUrl(asset);

  const TypeIcon = asset.type === 'character' ? Users : asset.type === 'location' ? MapPin : Package;

  return (
    <motion.div
      whileHover={{ scale: 1.02 }}
      className="relative group"
    >
      <button
        onClick={onClick}
        className="w-full aspect-[3/4] rounded-xl overflow-hidden border border-white/10 hover:border-white/20 transition-all bg-neutral-900/50"
      >
        {imageUrl ? (
          <div className="relative w-full h-full">
            <Image src={imageUrl} alt={asset.name} fill className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
          </div>
        ) : (
          <div 
            className="w-full h-full flex items-center justify-center"
            style={{ backgroundColor: asset.color + '15' }}
          >
            <TypeIcon className="w-10 h-10" style={{ color: asset.color }} />
          </div>
        )}

        {/* Info */}
        <div className="absolute bottom-0 left-0 right-0 p-3">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium"
              style={{ backgroundColor: asset.color, color: '#fff' }}
            >
              <TypeIcon size={10} />
            </span>
            <span className="text-sm text-white font-medium truncate">{asset.name}</span>
          </div>
          {asset.description && (
            <p className="text-xs text-neutral-400 truncate mt-1">{asset.description}</p>
          )}
        </div>

        {/* Pinned badge */}
        {asset.isPinned && (
          <div className="absolute top-2 right-2 p-1.5 bg-amber-500/90 rounded-full">
            <Star className="w-3 h-3 text-white fill-white" />
          </div>
        )}
      </button>

      {/* Menu Button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          setShowMenu(!showMenu);
        }}
        className="absolute top-2 left-2 p-1.5 bg-black/60 hover:bg-black/80 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
      >
        <MoreVertical className="w-4 h-4 text-white" />
      </button>

      {/* Dropdown Menu */}
      <AnimatePresence>
        {showMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="absolute top-10 left-2 bg-neutral-900 border border-white/10 rounded-lg overflow-hidden shadow-xl z-20 min-w-[120px]"
          >
            <button
              onClick={() => { onEdit(); setShowMenu(false); }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-300 hover:bg-white/5 hover:text-white"
            >
              <Edit3 size={12} />
              Edit
            </button>
            <button
              onClick={() => { onTogglePin(); setShowMenu(false); }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-300 hover:bg-white/5 hover:text-white"
            >
              {asset.isPinned ? <PinOff size={12} /> : <Pin size={12} />}
              {asset.isPinned ? 'Unpin' : 'Pin'}
            </button>
            <button
              onClick={() => { onDelete(); setShowMenu(false); }}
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

function AssetListItem({
  asset,
  theme,
  onEdit,
  onDelete,
  onTogglePin,
  onClick,
}: {
  asset: Asset;
  theme: Theme;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onClick?: () => void;
}) {
  const imageUrl = getPrimaryImageUrl(asset);
  const TypeIcon = asset.type === 'character' ? Users : asset.type === 'location' ? MapPin : Package;

  return (
    <div
      onClick={onClick}
      className="flex items-center gap-4 p-3 rounded-xl bg-white/5 border border-white/5 hover:border-white/10 transition-all cursor-pointer group"
    >
      {/* Thumbnail */}
      <div className="relative w-14 h-14 rounded-lg overflow-hidden flex-shrink-0">
        {imageUrl ? (
          <Image src={imageUrl} alt={asset.name} fill className="object-cover" />
        ) : (
          <div 
            className="w-full h-full flex items-center justify-center"
            style={{ backgroundColor: asset.color + '20' }}
          >
            <TypeIcon className="w-6 h-6" style={{ color: asset.color }} />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium"
            style={{ backgroundColor: asset.color, color: '#fff' }}
          >
            <TypeIcon size={10} />
            {ASSET_TYPE_CONFIG[asset.type].singular}
          </span>
          {asset.isPinned && <Star className="w-3 h-3 text-amber-500 fill-amber-500" />}
        </div>
        <h4 className="text-sm font-medium text-white truncate mt-1">{asset.name}</h4>
        <p className="text-xs text-neutral-500 truncate">{asset.description || 'No description'}</p>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={(e) => { e.stopPropagation(); onTogglePin(); }}
          className="p-2 hover:bg-white/10 rounded-lg"
        >
          {asset.isPinned ? <PinOff size={14} className="text-neutral-400" /> : <Pin size={14} className="text-neutral-400" />}
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onEdit(); }}
          className="p-2 hover:bg-white/10 rounded-lg"
        >
          <Edit3 size={14} className="text-neutral-400" />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          className="p-2 hover:bg-red-500/10 rounded-lg"
        >
          <Trash2 size={14} className="text-red-400" />
        </button>
      </div>
    </div>
  );
}

function CreateAssetModal({
  type,
  theme,
  isCreating,
  onClose,
  onSubmit,
}: {
  type: AssetType;
  theme: Theme;
  isCreating: boolean;
  onClose: () => void;
  onSubmit: (input: CreateAssetInput) => Promise<void>;
}) {
  const [formData, setFormData] = useState<Partial<CreateAssetInput>>({ type });
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const config = ASSET_TYPE_CONFIG[type];

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFormData(prev => ({ ...prev, imageFile: file }));
      const reader = new FileReader();
      reader.onload = () => setPreviewImage(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async () => {
    if (!formData.name?.trim()) return;
    await onSubmit({
      type,
      name: formData.name || '',
      description: formData.description || '',
      tags: formData.tags,
      color: formData.color,
      imageFile: formData.imageFile,
      appearance: formData.appearance,
      environment: formData.environment,
      details: formData.details,
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="bg-[#0c0c0c] border border-white/10 rounded-2xl w-full max-w-lg overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6 border-b border-white/5 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-white">Create {config.singular}</h3>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-lg">
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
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
              onChange={handleFileSelect}
              className="hidden"
            />
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs text-neutral-500 mb-1.5">Name</label>
            <input
              type="text"
              value={formData.name || ''}
              onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
              placeholder={`My ${config.singular.toLowerCase()}`}
              className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs text-neutral-500 mb-1.5">Description</label>
            <textarea
              value={formData.description || ''}
              onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
              placeholder={config.placeholder}
              rows={3}
              className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
            />
          </div>

          {/* Type-specific field */}
          {type === 'character' && (
            <div>
              <label className="block text-xs text-neutral-500 mb-1.5">Appearance</label>
              <textarea
                value={formData.appearance || ''}
                onChange={e => setFormData(prev => ({ ...prev, appearance: e.target.value }))}
                placeholder="Detailed visual description for consistent generation..."
                rows={3}
                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
              />
            </div>
          )}
          {type === 'location' && (
            <div>
              <label className="block text-xs text-neutral-500 mb-1.5">Environment</label>
              <textarea
                value={formData.environment || ''}
                onChange={e => setFormData(prev => ({ ...prev, environment: e.target.value }))}
                placeholder="Detailed environment description..."
                rows={3}
                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
              />
            </div>
          )}
          {type === 'prop' && (
            <div>
              <label className="block text-xs text-neutral-500 mb-1.5">Details</label>
              <textarea
                value={formData.details || ''}
                onChange={e => setFormData(prev => ({ ...prev, details: e.target.value }))}
                placeholder="Detailed prop description..."
                rows={3}
                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 resize-none"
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

        <div className="p-6 border-t border-white/5 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-white/10 hover:bg-white/5 rounded-xl text-sm font-medium text-neutral-400"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={isCreating || !formData.name?.trim()}
            className={`flex-1 py-2.5 bg-gradient-to-r ${theme.uiColors.buttonGradient} rounded-xl text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2`}
          >
            {isCreating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                Create
              </>
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function EditAssetModal({
  asset,
  theme,
  onClose,
  onSave,
}: {
  asset: Asset;
  theme: Theme;
  onClose: () => void;
  onSave: (input: { id: string; [key: string]: any }) => Promise<void>;
}) {
  const [formData, setFormData] = useState({
    name: asset.name,
    description: asset.description,
    color: asset.color,
    appearance: (asset as CharacterAsset).appearance || '',
    environment: (asset as LocationAsset).environment || '',
    details: (asset as PropAsset).details || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await onSave({
      id: asset.id,
      ...formData,
    });
    setSaving(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="bg-[#0c0c0c] border border-white/10 rounded-2xl w-full max-w-lg overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6 border-b border-white/5 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-white">Edit {asset.name}</h3>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-lg">
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          <div>
            <label className="block text-xs text-neutral-500 mb-1.5">Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
              className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-white/20"
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-500 mb-1.5">Description</label>
            <textarea
              value={formData.description}
              onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
              rows={3}
              className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-white/20 resize-none"
            />
          </div>

          {asset.type === 'character' && (
            <div>
              <label className="block text-xs text-neutral-500 mb-1.5">Appearance</label>
              <textarea
                value={formData.appearance}
                onChange={e => setFormData(prev => ({ ...prev, appearance: e.target.value }))}
                rows={3}
                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-white/20 resize-none"
              />
            </div>
          )}
          {asset.type === 'location' && (
            <div>
              <label className="block text-xs text-neutral-500 mb-1.5">Environment</label>
              <textarea
                value={formData.environment}
                onChange={e => setFormData(prev => ({ ...prev, environment: e.target.value }))}
                rows={3}
                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-white/20 resize-none"
              />
            </div>
          )}
          {asset.type === 'prop' && (
            <div>
              <label className="block text-xs text-neutral-500 mb-1.5">Details</label>
              <textarea
                value={formData.details}
                onChange={e => setFormData(prev => ({ ...prev, details: e.target.value }))}
                rows={3}
                className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-white/20 resize-none"
              />
            </div>
          )}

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

        <div className="p-6 border-t border-white/5 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-white/10 hover:bg-white/5 rounded-xl text-sm font-medium text-neutral-400"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className={`flex-1 py-2.5 bg-gradient-to-r ${theme.uiColors.buttonGradient} rounded-xl text-sm font-medium text-white disabled:opacity-50 flex items-center justify-center gap-2`}
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Save Changes
              </>
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export default AssetsPage;
