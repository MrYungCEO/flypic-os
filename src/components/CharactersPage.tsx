'use client';

import React, { useState, useRef, useCallback } from 'react';
import {
  Users, Plus, Trash2, Edit3, X, Check, Upload, Image as ImageIcon,
  Loader2, Star, StarOff, Palette, Tag, Search, MoreVertical, Eye,
  Sparkles, User2, Camera, FileImage, Link2, AlertCircle, Save,
  RefreshCw, Grid, List, ChevronDown, Copy, Download, Wand2,
  Layers, Settings, Filter, SortAsc
} from 'lucide-react';
import { Button } from './ui/Button';
import { useCharacters } from '@/hooks/useCharacters';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';
import {
  Character,
  CharacterImage,
  DEFAULT_COLORS,
  createEmptyCharacter,
  getPrimaryImageUrl,
} from '@/types/characters';
import { Theme, DEFAULT_THEME } from '@/lib/themes';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface CharactersPageProps {
  onSelectForGeneration?: (character: Character) => void;
  theme?: Theme;
}

type ViewMode = 'grid' | 'list';
type SortBy = 'name' | 'created' | 'updated' | 'images';

// ═══════════════════════════════════════════════════════════════
// THEME HELPER
// ═══════════════════════════════════════════════════════════════

function getThemeClasses(theme: Theme) {
  return {
    text: theme.uiColors.textPrimary,
    textSecondary: theme.uiColors.textSecondary,
    textHighlight: theme.uiColors.textHighlight,
    bg: theme.uiColors.bgPrimary,
    bgSecondary: theme.uiColors.bgSecondary,
    border: theme.uiColors.border,
    buttonGradient: `bg-gradient-to-r ${theme.uiColors.buttonGradient} ${theme.uiColors.buttonHover}`,
    ring: theme.uiColors.ring,
    icon: theme.uiColors.icon,
    accent: theme.uiColors.accent,
  };
}

// ═══════════════════════════════════════════════════════════════
// SUB-COMPONENTS
// ═══════════════════════════════════════════════════════════════

const ColorPicker: React.FC<{
  value: string;
  onChange: (color: string) => void;
}> = ({ value, onChange }) => (
  <div className="flex flex-wrap gap-1.5">
    {DEFAULT_COLORS.map(color => (
      <button
        key={color}
        onClick={() => onChange(color)}
        className={`w-6 h-6 rounded-full border-2 transition-all ${
          value === color
            ? 'border-white scale-110 shadow-lg'
            : 'border-transparent hover:scale-105'
        }`}
        style={{ backgroundColor: color }}
      />
    ))}
  </div>
);

const TagInput: React.FC<{
  tags: string[];
  onChange: (tags: string[]) => void;
  themeClasses: ReturnType<typeof getThemeClasses>;
}> = ({ tags, onChange, themeClasses }) => {
  const [input, setInput] = useState('');

  const addTag = () => {
    const tag = input.trim().toLowerCase();
    if (tag && !tags.includes(tag)) {
      onChange([...tags, tag]);
    }
    setInput('');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tags.map(tag => (
          <span
            key={tag}
            className={`inline-flex items-center gap-1 px-2 py-0.5 ${themeClasses.bgSecondary} ${themeClasses.textSecondary} rounded text-[10px] font-medium`}
          >
            #{tag}
            <button onClick={() => onChange(tags.filter(t => t !== tag))} className="hover:text-red-400">
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
          placeholder="Add tag..."
          className={`flex-1 bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-neutral-300 focus:outline-none focus:${themeClasses.border}`}
        />
        <Button size="sm" variant="secondary" onClick={addTag} disabled={!input.trim()}>
          <Plus className="w-3 h-3" />
        </Button>
      </div>
    </div>
  );
};

const ImageUploader: React.FC<{
  onUpload: (data: string | File) => void;
  isUploading: boolean;
  themeClasses: ReturnType<typeof getThemeClasses>;
}> = ({ onUpload, isUploading, themeClasses }) => {
  const [dragOver, setDragOver] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    onUpload(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-4 sm:p-8 text-center cursor-pointer transition-all ${
          dragOver
            ? `${themeClasses.border} ${themeClasses.bgSecondary}`
            : `border-neutral-700 hover:${themeClasses.border} hover:bg-neutral-900/50`
        }`}
      >
        {isUploading ? (
          <div className="flex flex-col items-center">
            <Loader2 className={`w-10 h-10 ${themeClasses.text} animate-spin mb-3`} />
            <span className="text-sm text-neutral-400">Uploading...</span>
          </div>
        ) : (
          <>
            <Upload className="w-10 h-10 text-neutral-500 mx-auto mb-3" />
            <p className="text-sm text-neutral-400">
              Drop image here or <span className={themeClasses.text}>click to browse</span>
            </p>
            <p className="text-xs text-neutral-600 mt-2">PNG, JPG, WebP up to 10MB</p>
          </>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          className="hidden"
        />
      </div>

      <div className="flex items-center gap-3">
        <div className="flex-1 h-px bg-neutral-800" />
        <span className="text-xs text-neutral-600 uppercase">or paste URL</span>
        <div className="flex-1 h-px bg-neutral-800" />
      </div>

      {showUrlInput ? (
        <div className="flex gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://..."
            className={`flex-1 bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-300 focus:outline-none focus:${themeClasses.border}`}
          />
          <Button
            size="sm"
            onClick={() => {
              if (urlInput.trim()) {
                onUpload(urlInput.trim());
                setUrlInput('');
                setShowUrlInput(false);
              }
            }}
            disabled={!urlInput.trim() || isUploading}
          >
            <Check className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setShowUrlInput(false)}>
            <X className="w-4 h-4" />
          </Button>
        </div>
      ) : (
        <button
          onClick={() => setShowUrlInput(true)}
          className={`w-full flex items-center justify-center gap-2 py-2.5 text-sm text-neutral-400 hover:${themeClasses.text} hover:bg-neutral-900 rounded-lg transition-colors border border-neutral-800`}
        >
          <Link2 className="w-4 h-4" />
          Use image URL
        </button>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// CHARACTER CARD
// ═══════════════════════════════════════════════════════════════

const CharacterCard: React.FC<{
  character: Character;
  viewMode: ViewMode;
  onEdit: () => void;
  onDelete: () => void;
  onSelect: () => void;
  isSelected: boolean;
  themeClasses: ReturnType<typeof getThemeClasses>;
}> = ({ character, viewMode, onEdit, onDelete, onSelect, isSelected, themeClasses }) => {
  const primaryImage = getPrimaryImageUrl(character);

  if (viewMode === 'list') {
    return (
      <div
        className={`group flex items-center gap-4 p-4 bg-neutral-900/50 rounded-xl border transition-all cursor-pointer ${
          isSelected ? `${themeClasses.border} ${themeClasses.bgSecondary}` : 'border-neutral-800 hover:border-neutral-700'
        }`}
        onClick={onSelect}
      >
        <div
          className="w-16 h-16 rounded-lg flex-shrink-0 bg-neutral-800 flex items-center justify-center overflow-hidden"
          style={{ borderColor: character.color, borderWidth: 2 }}
        >
          {primaryImage ? (
            <img src={primaryImage} alt={character.name} className="w-full h-full object-cover" />
          ) : (
            <User2 className="w-8 h-8 text-neutral-600" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-white truncate">{character.name}</h3>
          <p className="text-sm text-neutral-400 truncate">{character.description || 'No description'}</p>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs text-neutral-500">
              {character.images.length} image{character.images.length !== 1 ? 's' : ''}
            </span>
            {character.tags.slice(0, 3).map(tag => (
              <span key={tag} className="text-xs px-1.5 py-0.5 bg-neutral-800 rounded text-neutral-400">
                #{tag}
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); onEdit(); }}>
            <Edit3 className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); onDelete(); }}>
            <Trash2 className="w-4 h-4 text-red-400" />
          </Button>
        </div>
      </div>
    );
  }

  // Grid view
  return (
    <div
      className={`group relative bg-neutral-900/50 rounded-xl border overflow-hidden transition-all cursor-pointer ${
        isSelected ? `${themeClasses.border} ${themeClasses.ring} ring-2 ring-opacity-20` : 'border-neutral-800 hover:border-neutral-700'
      }`}
      onClick={onSelect}
    >
      <div className="aspect-square bg-neutral-800 relative overflow-hidden">
        {primaryImage ? (
          <img src={primaryImage} alt={character.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <User2 className="w-16 h-16 text-neutral-700" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

        {character.images.length > 1 && (
          <div className="absolute top-2 right-2 px-2 py-1 bg-black/60 backdrop-blur-sm rounded-lg text-xs text-white flex items-center gap-1">
            <Layers className="w-3 h-3" />
            {character.images.length}
          </div>
        )}

        <div
          className="absolute top-2 left-2 w-4 h-4 rounded-full border-2 border-white/50"
          style={{ backgroundColor: character.color }}
        />

        <div className="absolute bottom-2 left-2 right-2 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <Button
            size="sm"
            variant="secondary"
            className="flex-1 bg-black/60 backdrop-blur-sm border-neutral-700"
            onClick={(e) => { e.stopPropagation(); onEdit(); }}
          >
            <Edit3 className="w-3 h-3 mr-1" />
            Edit
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="bg-black/60 backdrop-blur-sm border-neutral-700"
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
          >
            <Trash2 className="w-3 h-3 text-red-400" />
          </Button>
        </div>
      </div>

      <div className="p-3">
        <h3 className="font-semibold text-white truncate">{character.name}</h3>
        <p className="text-xs text-neutral-500 truncate mt-0.5">
          {character.description || 'No description'}
        </p>
        {character.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {character.tags.slice(0, 2).map(tag => (
              <span key={tag} className="text-[10px] px-1.5 py-0.5 bg-neutral-800 rounded text-neutral-400">
                #{tag}
              </span>
            ))}
            {character.tags.length > 2 && (
              <span className="text-[10px] text-neutral-500">+{character.tags.length - 2}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// CHARACTER EDITOR MODAL
// ═══════════════════════════════════════════════════════════════

const CharacterEditor: React.FC<{
  character: Character | null;
  isNew: boolean;
  onSave: (data: any) => Promise<void>;
  onClose: () => void;
  onAddImage: (characterId: string, data: string | File) => Promise<void>;
  onDeleteImage: (characterId: string, imageId: string) => Promise<void>;
  onSetPrimary: (characterId: string, imageId: string) => Promise<void>;
  isLoading: boolean;
  isUploadingImage: boolean;
  themeClasses: ReturnType<typeof getThemeClasses>;
}> = ({ character, isNew, onSave, onClose, onAddImage, onDeleteImage, onSetPrimary, isLoading, isUploadingImage, themeClasses }) => {
  const [formData, setFormData] = useState({
    name: character?.name || '',
    description: character?.description || '',
    appearance: character?.appearance || '',
    personality: character?.personality || '',
    tags: character?.tags || [],
    color: character?.color || DEFAULT_COLORS[0],
  });

  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  const [photoViewerIndex, setPhotoViewerIndex] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(isNew ? formData : { id: character!.id, ...formData });
  };

  const photoViewerImages: PhotoViewerImage[] = (character?.images || []).map(img => ({
    url: img.url,
    src: img.url,
    alt: img.label || character?.name || 'Character image',
  }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[90dvh] bg-neutral-900 rounded-2xl border border-neutral-800 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-neutral-800">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <User2 className={`w-5 h-5 ${themeClasses.icon}`} />
            {isNew ? 'Create Character' : `Edit ${character?.name}`}
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-neutral-800 rounded-lg transition-colors">
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left Column - Form Fields */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-1.5">Name *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData(d => ({ ...d, name: e.target.value }))}
                  placeholder="Character name..."
                  required
                  className={`w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:${themeClasses.border}`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-1.5">Description</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData(d => ({ ...d, description: e.target.value }))}
                  placeholder="Brief description..."
                  className={`w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:${themeClasses.border}`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-1.5">
                  Visual Appearance <span className={themeClasses.text}>*</span>
                  <span className="text-neutral-600 ml-1">(used in generation prompts)</span>
                </label>
                <textarea
                  value={formData.appearance}
                  onChange={(e) => setFormData(d => ({ ...d, appearance: e.target.value }))}
                  placeholder="Detailed visual description: hair, eyes, clothing, style..."
                  rows={4}
                  required
                  className={`w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:${themeClasses.border} resize-none`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-1.5">Personality</label>
                <textarea
                  value={formData.personality}
                  onChange={(e) => setFormData(d => ({ ...d, personality: e.target.value }))}
                  placeholder="Personality traits, behavior patterns..."
                  rows={2}
                  className={`w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:${themeClasses.border} resize-none`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-2">Accent Color</label>
                <ColorPicker value={formData.color} onChange={(c) => setFormData(d => ({ ...d, color: c }))} />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-2">Tags</label>
                <TagInput tags={formData.tags} onChange={(tags) => setFormData(d => ({ ...d, tags }))} themeClasses={themeClasses} />
              </div>
            </div>

            {/* Right Column - Images */}
            <div className="space-y-4">
              <label className="block text-xs font-medium text-neutral-400">Reference Images</label>
              
              {character && character.images.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {character.images.map((img, idx) => (
                    <div
                      key={img.id}
                      className={`relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer group ${
                        img.isPrimary ? themeClasses.border : 'border-neutral-700'
                      }`}
                      onClick={() => { setPhotoViewerIndex(idx); setPhotoViewerOpen(true); }}
                    >
                      <img src={img.url} alt={img.label || ''} className="w-full h-full object-cover" />
                      
                      {img.isPrimary && (
                        <div className={`absolute top-1 left-1 px-1.5 py-0.5 ${themeClasses.bg} rounded text-[10px] font-bold text-black`}>
                          PRIMARY
                        </div>
                      )}

                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                        {!img.isPrimary && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onSetPrimary(character.id, img.id); }}
                            className={`p-1.5 ${themeClasses.bg} rounded-lg hover:opacity-80 transition-colors`}
                            title="Set as primary"
                          >
                            <Star className="w-4 h-4 text-black" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onDeleteImage(character.id, img.id); }}
                          className="p-1.5 bg-red-500 rounded-lg hover:bg-red-600 transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4 text-white" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {character && (
                <ImageUploader
                  onUpload={(data) => onAddImage(character.id, data)}
                  isUploading={isUploadingImage}
                  themeClasses={themeClasses}
                />
              )}

              {isNew && (
                <div className="p-4 bg-neutral-950 rounded-xl border border-neutral-800 text-center">
                  <ImageIcon className="w-8 h-8 text-neutral-600 mx-auto mb-2" />
                  <p className="text-xs text-neutral-500">
                    Save the character first, then add reference images
                  </p>
                </div>
              )}
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-neutral-800">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!formData.name || !formData.appearance || isLoading}
            className={themeClasses.buttonGradient}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Saving...
              </>
            ) : (
              <>
                <Save className="w-4 h-4 mr-2" />
                {isNew ? 'Create Character' : 'Save Changes'}
              </>
            )}
          </Button>
        </div>
      </div>

      {photoViewerOpen && photoViewerImages.length > 0 && (
        <PhotoViewer
          isOpen={photoViewerOpen}
          images={photoViewerImages}
          initialIndex={photoViewerIndex}
          onClose={() => setPhotoViewerOpen(false)}
        />
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// MAIN CHARACTERS PAGE
// ═══════════════════════════════════════════════════════════════

export const CharactersPage: React.FC<CharactersPageProps> = ({ onSelectForGeneration, theme = DEFAULT_THEME }) => {
  const themeClasses = getThemeClasses(theme);
  
  const {
    characters,
    selectedCharacter,
    isLoading,
    isCreating,
    isUpdating,
    isDeleting,
    isUploadingImage,
    error,
    createCharacter,
    updateCharacter,
    deleteCharacter,
    addImage,
    deleteImage,
    setPrimaryImage,
    selectCharacter,
    searchCharacters,
    refresh,
    clearError,
  } = useCharacters();

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<SortBy>('updated');
  const [searchQuery, setSearchQuery] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null);
  const [isNewCharacter, setIsNewCharacter] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const displayedCharacters = React.useMemo(() => {
    let result = searchQuery ? searchCharacters(searchQuery) : [...characters];
    
    result.sort((a, b) => {
      switch (sortBy) {
        case 'name': return a.name.localeCompare(b.name);
        case 'created': return b.createdAt - a.createdAt;
        case 'updated': return b.updatedAt - a.updatedAt;
        case 'images': return b.images.length - a.images.length;
        default: return 0;
      }
    });
    
    return result;
  }, [characters, searchQuery, sortBy, searchCharacters]);

  const handleCreateNew = () => {
    setEditingCharacter(null);
    setIsNewCharacter(true);
    setShowEditor(true);
  };

  const handleEdit = (character: Character) => {
    setEditingCharacter(character);
    setIsNewCharacter(false);
    setShowEditor(true);
  };

  const handleSave = async (data: any) => {
    if (isNewCharacter) {
      const created = await createCharacter(data);
      if (created) {
        setShowEditor(false);
        setEditingCharacter(created);
        setIsNewCharacter(false);
        setShowEditor(true);
      }
    } else {
      const updated = await updateCharacter(data);
      if (updated) {
        setEditingCharacter(updated);
      }
    }
  };

  const handleDelete = async (id: string) => {
    const success = await deleteCharacter(id);
    if (success) {
      setDeleteConfirm(null);
      if (showEditor && editingCharacter?.id === id) {
        setShowEditor(false);
      }
    }
  };

  const handleAddImage = async (characterId: string, data: string | File) => {
    if (typeof data === 'string') {
      await addImage({ characterId, imageUrl: data });
    } else {
      await addImage({ characterId, imageFile: data });
    }
    await refresh();
    if (editingCharacter?.id === characterId) {
      const updated = characters.find(c => c.id === characterId);
      if (updated) setEditingCharacter(updated);
    }
  };

  const handleDeleteImage = async (characterId: string, imageId: string) => {
    await deleteImage(characterId, imageId);
    await refresh();
  };

  const handleSetPrimary = async (characterId: string, imageId: string) => {
    await setPrimaryImage(characterId, imageId);
    await refresh();
  };

  return (
    <div className="h-full flex flex-col bg-neutral-950">
      {/* Header */}
      <div className="flex-shrink-0 p-4 border-b border-neutral-800">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl ${themeClasses.bgSecondary} flex items-center justify-center`}>
              <Users className={`w-5 h-5 ${themeClasses.icon}`} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Characters</h1>
              <p className="text-xs text-neutral-500">{characters.length} characters for consistent generation</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={refresh} disabled={isLoading}>
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
            <Button onClick={handleCreateNew} className={themeClasses.buttonGradient}>
              <Plus className="w-4 h-4 mr-2" />
              New Character
            </Button>
          </div>
        </div>

        {/* Search and Filters */}
        <div className="flex items-center gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search characters..."
              className={`w-full pl-10 pr-4 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-sm text-white placeholder-neutral-500 focus:outline-none focus:${themeClasses.border}`}
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-neutral-900 rounded-lg border border-neutral-800">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-2 rounded transition-colors ${viewMode === 'grid' ? `${themeClasses.bgSecondary} ${themeClasses.text}` : 'text-neutral-400 hover:text-white'}`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-2 rounded transition-colors ${viewMode === 'list' ? `${themeClasses.bgSecondary} ${themeClasses.text}` : 'text-neutral-400 hover:text-white'}`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className={`px-3 py-2 bg-neutral-900 border border-neutral-800 rounded-lg text-sm text-white focus:outline-none focus:${themeClasses.border}`}
          >
            <option value="updated">Recently Updated</option>
            <option value="created">Newest First</option>
            <option value="name">Name A-Z</option>
            <option value="images">Most Images</option>
          </select>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mx-4 mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg flex items-center justify-between">
          <div className="flex items-center gap-2 text-red-400">
            <AlertCircle className="w-4 h-4" />
            <span className="text-sm">{error}</span>
          </div>
          <button onClick={clearError} className="text-red-400 hover:text-red-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {isLoading && characters.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64">
            <Loader2 className={`w-8 h-8 ${themeClasses.text} animate-spin mb-3`} />
            <span className="text-sm text-neutral-500">Loading characters...</span>
          </div>
        ) : displayedCharacters.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64">
            <div className={`w-20 h-20 rounded-3xl ${themeClasses.bgSecondary} flex items-center justify-center mb-4`}>
              <Users className={`w-10 h-10 ${themeClasses.icon} opacity-50`} />
            </div>
            <h3 className="text-lg font-semibold text-current mb-1">
              {searchQuery ? 'No characters found' : 'No characters yet'}
            </h3>
            <p className="text-sm text-neutral-500 text-center max-w-md mb-4">
              {searchQuery
                ? 'Try adjusting your search query'
                : 'Create characters to maintain consistency across your generated images'}
            </p>
            {!searchQuery && (
              <Button onClick={handleCreateNew} className={themeClasses.buttonGradient}>
                <Plus className="w-4 h-4 mr-2" />
                Create Your First Character
              </Button>
            )}
          </div>
        ) : (
          <div className={viewMode === 'grid' 
            ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4'
            : 'space-y-3'
          }>
            {displayedCharacters.map(character => (
              <CharacterCard
                key={character.id}
                character={character}
                viewMode={viewMode}
                onEdit={() => handleEdit(character)}
                onDelete={() => setDeleteConfirm(character.id)}
                onSelect={() => selectCharacter(selectedCharacter?.id === character.id ? null : character)}
                isSelected={selectedCharacter?.id === character.id}
                themeClasses={themeClasses}
              />
            ))}
          </div>
        )}
      </div>

      {/* Selected Character Panel */}
      {selectedCharacter && onSelectForGeneration && (
        <div className="flex-shrink-0 p-4 border-t border-neutral-800 bg-neutral-900/50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-lg overflow-hidden border-2"
                style={{ borderColor: selectedCharacter.color }}
              >
                {getPrimaryImageUrl(selectedCharacter) ? (
                  <img
                    src={getPrimaryImageUrl(selectedCharacter)}
                    alt={selectedCharacter.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-neutral-800 flex items-center justify-center">
                    <User2 className="w-6 h-6 text-neutral-600" />
                  </div>
                )}
              </div>
              <div>
                <h3 className="font-semibold text-white">{selectedCharacter.name}</h3>
                <p className="text-xs text-neutral-500">{selectedCharacter.images.length} reference images</p>
              </div>
            </div>
            <Button onClick={() => onSelectForGeneration(selectedCharacter)} className={themeClasses.buttonGradient}>
              <Wand2 className="w-4 h-4 mr-2" />
              Use in Generation
            </Button>
          </div>
        </div>
      )}

      {/* Editor Modal */}
      {showEditor && (
        <CharacterEditor
          character={editingCharacter}
          isNew={isNewCharacter}
          onSave={handleSave}
          onClose={() => { setShowEditor(false); setEditingCharacter(null); }}
          onAddImage={handleAddImage}
          onDeleteImage={handleDeleteImage}
          onSetPrimary={handleSetPrimary}
          isLoading={isCreating || isUpdating}
          isUploadingImage={isUploadingImage}
          themeClasses={themeClasses}
        />
      )}

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-neutral-900 rounded-xl border border-neutral-800 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h3 className="font-semibold text-white">Delete Character?</h3>
                <p className="text-xs text-neutral-500">This action cannot be undone</p>
              </div>
            </div>
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => setDeleteConfirm(null)}>
                Cancel
              </Button>
              <Button
                className="flex-1 bg-red-500 hover:bg-red-600"
                onClick={() => handleDelete(deleteConfirm)}
                disabled={isDeleting}
              >
                {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CharactersPage;
