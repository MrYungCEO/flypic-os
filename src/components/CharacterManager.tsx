'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Users, Plus, Trash2, Edit3, X, Check, Upload, Image as ImageIcon,
  Loader2, Star, StarOff, Palette, Tag, ChevronDown, ChevronRight,
  Search, Filter, MoreVertical, Copy, Eye, EyeOff, Sparkles, User2,
  Camera, FileImage, Link2, AlertCircle, Save, RefreshCw, Grid, List
} from 'lucide-react';
import { Button } from './ui/Button';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';
import {
  Character,
  CharacterImage,
  DEFAULT_COLORS,
  createEmptyCharacter,
  getPrimaryImageUrl,
} from '@/types/characters';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface CharacterManagerProps {
  onSelect?: (characters: Character[]) => void;
  selectedIds?: string[];
  mode?: 'manage' | 'select';
  maxSelection?: number;
}

interface CharacterFormData {
  name: string;
  description: string;
  appearance: string;
  personality: string;
  tags: string[];
  color: string;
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
}> = ({ tags, onChange }) => {
  const [input, setInput] = useState('');

  const addTag = () => {
    const tag = input.trim().toLowerCase();
    if (tag && !tags.includes(tag)) {
      onChange([...tags, tag]);
    }
    setInput('');
  };

  const removeTag = (tag: string) => {
    onChange(tags.filter(t => t !== tag));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tags.map(tag => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-[10px] font-medium"
          >
            #{tag}
            <button onClick={() => removeTag(tag)} className="hover:text-red-400">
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
          className="flex-1 bg-neutral-950 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-300 focus:outline-none focus:border-purple-500"
        />
        <Button size="sm" variant="secondary" onClick={addTag} disabled={!input.trim()}>
          <Plus className="w-3 h-3" />
        </Button>
      </div>
    </div>
  );
};

const ImageUploader: React.FC<{
  onUpload: (imageData: string) => void;
  isUploading: boolean;
}> = ({ onUpload, isUploading }) => {
  const [dragOver, setDragOver] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result;
      if (typeof result === 'string') {
        onUpload(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const handleUrlSubmit = () => {
    if (urlInput.trim()) {
      onUpload(urlInput.trim());
      setUrlInput('');
      setShowUrlInput(false);
    }
  };

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-4 sm:p-6 text-center cursor-pointer transition-all ${
          dragOver
            ? 'border-purple-500 bg-purple-500/10'
            : 'border-neutral-700 hover:border-neutral-600 hover:bg-neutral-900/50'
        }`}
      >
        {isUploading ? (
          <div className="flex flex-col items-center">
            <Loader2 className="w-8 h-8 text-purple-500 animate-spin mb-2" />
            <span className="text-xs text-neutral-400">Uploading...</span>
          </div>
        ) : (
          <>
            <Upload className="w-8 h-8 text-neutral-500 mx-auto mb-2" />
            <p className="text-xs text-neutral-400">
              Drop image here or <span className="text-purple-400">click to browse</span>
            </p>
            <p className="text-[10px] text-neutral-600 mt-1">PNG, JPG up to 10MB</p>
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

      <div className="flex items-center gap-2">
        <div className="flex-1 h-px bg-neutral-800" />
        <span className="text-[10px] text-neutral-600 uppercase">or</span>
        <div className="flex-1 h-px bg-neutral-800" />
      </div>

      {showUrlInput ? (
        <div className="flex gap-2">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://..."
            className="flex-1 bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-neutral-300 focus:outline-none focus:border-purple-500"
          />
          <Button size="sm" onClick={handleUrlSubmit} disabled={!urlInput.trim() || isUploading}>
            <Check className="w-3 h-3" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setShowUrlInput(false)}>
            <X className="w-3 h-3" />
          </Button>
        </div>
      ) : (
        <button
          onClick={() => setShowUrlInput(true)}
          className="w-full flex items-center justify-center gap-2 py-2 text-xs text-neutral-400 hover:text-neutral-300 hover:bg-neutral-900 rounded-lg transition-colors"
        >
          <Link2 className="w-3.5 h-3.5" />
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
  isSelected?: boolean;
  onSelect?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onView: () => void;
  selectable?: boolean;
}> = ({ character, isSelected, onSelect, onEdit, onDelete, onView, selectable }) => {
  const primaryImage = getPrimaryImageUrl(character);
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div
      className={`relative group bg-neutral-900/80 rounded-xl border overflow-hidden transition-all ${
        isSelected
          ? 'border-purple-500 ring-2 ring-purple-500/30'
          : 'border-neutral-800 hover:border-neutral-700'
      }`}
      onClick={selectable ? onSelect : undefined}
      style={{ cursor: selectable ? 'pointer' : 'default' }}
    >
      {/* Color accent bar */}
      <div
        className="h-1"
        style={{ backgroundColor: character.color }}
      />

      {/* Image */}
      <div className="aspect-square relative bg-neutral-950">
        {primaryImage ? (
          <img
            src={primaryImage}
            alt={character.name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <User2 className="w-12 h-12 text-neutral-700" />
          </div>
        )}

        {/* Selection checkbox */}
        {selectable && (
          <div className={`absolute top-2 left-2 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
            isSelected
              ? 'border-purple-500 bg-purple-500'
              : 'border-neutral-500 bg-neutral-900/80'
          }`}>
            {isSelected && <Check className="w-3 h-3 text-white" />}
          </div>
        )}

        {/* Image count badge */}
        {character.images.length > 1 && (
          <div className="absolute bottom-2 right-2 px-1.5 py-0.5 bg-black/60 backdrop-blur-sm rounded text-[10px] text-neutral-300 flex items-center gap-1">
            <FileImage className="w-3 h-3" />
            {character.images.length}
          </div>
        )}

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3">
          <div className="flex gap-1.5 w-full">
            <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); onView(); }} className="flex-1">
              <Eye className="w-3 h-3 mr-1" /> View
            </Button>
            <Button size="sm" onClick={(e) => { e.stopPropagation(); onEdit(); }} className="flex-1">
              <Edit3 className="w-3 h-3 mr-1" /> Edit
            </Button>
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-white truncate">
              {character.name}
            </h3>
            {character.description && (
              <p className="text-[11px] text-neutral-400 line-clamp-2 mt-0.5">
                {character.description}
              </p>
            )}
          </div>
          
          {/* Menu */}
          <div className="relative">
            <button
              onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
              className="p-1 hover:bg-neutral-800 rounded transition-colors"
            >
              <MoreVertical className="w-4 h-4 text-neutral-500" />
            </button>
            
            {showMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 top-full mt-1 w-32 bg-neutral-900 border border-neutral-700 rounded-lg shadow-xl z-50 py-1">
                  <button
                    onClick={(e) => { e.stopPropagation(); setShowMenu(false); onEdit(); }}
                    className="w-full px-3 py-1.5 text-left text-xs text-neutral-300 hover:bg-neutral-800 flex items-center gap-2"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setShowMenu(false); onDelete(); }}
                    className="w-full px-3 py-1.5 text-left text-xs text-red-400 hover:bg-red-900/20 flex items-center gap-2"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Tags */}
        {character.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {character.tags.slice(0, 3).map(tag => (
              <span
                key={tag}
                className="px-1.5 py-0.5 bg-neutral-800 text-neutral-400 rounded text-[9px]"
              >
                #{tag}
              </span>
            ))}
            {character.tags.length > 3 && (
              <span className="px-1.5 py-0.5 text-neutral-500 text-[9px]">
                +{character.tags.length - 3}
              </span>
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
  isOpen: boolean;
  onClose: () => void;
  onSave: (character: Character) => void;
  isNew?: boolean;
}> = ({ character, isOpen, onClose, onSave, isNew }) => {
  const [form, setForm] = useState<CharacterFormData>({
    name: '',
    description: '',
    appearance: '',
    personality: '',
    tags: [],
    color: DEFAULT_COLORS[0],
  });
  const [images, setImages] = useState<CharacterImage[]>([]);
  const [primaryImageId, setPrimaryImageId] = useState<string | undefined>();
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'info' | 'images'>('info');

  // Load character data when opened
  useEffect(() => {
    if (character) {
      setForm({
        name: character.name,
        description: character.description,
        appearance: character.appearance,
        personality: character.personality || '',
        tags: character.tags,
        color: character.color,
      });
      setImages(character.images);
      setPrimaryImageId(character.primaryImageId);
    } else {
      setForm({
        name: '',
        description: '',
        appearance: '',
        personality: '',
        tags: [],
        color: DEFAULT_COLORS[Math.floor(Math.random() * DEFAULT_COLORS.length)],
      });
      setImages([]);
      setPrimaryImageId(undefined);
    }
    setActiveTab('info');
  }, [character, isOpen]);

  const handleImageUpload = async (imageData: string) => {
    setIsUploading(true);
    
    try {
      if (character?.id && !character.id.startsWith('char-')) {
        // For existing characters saved to API, upload immediately
        const formData = new FormData();
        formData.append('characterId', character.id);
        formData.append('isPrimary', (images.length === 0).toString());
        
        // Convert data URL to blob for upload
        if (imageData.startsWith('data:')) {
          const res = await fetch(imageData);
          const blob = await res.blob();
          formData.append('image', blob, `upload-${Date.now()}.png`);
        } else {
          formData.append('imageUrl', imageData);
        }
        
        const response = await fetch('/api/characters/image', {
          method: 'POST',
          body: formData,
        });
        
        if (response.ok) {
          const data = await response.json();
          if (data.image) {
            setImages(prev => [...prev, data.image]);
            if (images.length === 0) {
              setPrimaryImageId(data.image.id);
            }
          }
        } else {
          console.error('Failed to upload image:', await response.text());
          // Fallback to local storage
          addLocalImage(imageData);
        }
      } else {
        // For new characters (not yet saved), store locally
        addLocalImage(imageData);
      }
    } catch (err) {
      console.error('Image upload error:', err);
      // Fallback to local storage
      addLocalImage(imageData);
    }
    
    setIsUploading(false);
  };
  
  const addLocalImage = (imageData: string) => {
    const newImage: CharacterImage = {
      id: `temp-${Date.now()}`,
      url: imageData,
      isPrimary: images.length === 0,
      uploadedAt: Date.now(),
    };
    
    setImages(prev => [...prev, newImage]);
    if (images.length === 0) {
      setPrimaryImageId(newImage.id);
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    const target = images.find(i => i.id === imageId);
    if (!target) return;

    // Optimistic local removal so the UI feels instant.
    const previousImages = images;
    const previousPrimary = primaryImageId;
    const remaining = images.filter(i => i.id !== imageId);
    setImages(remaining);
    if (primaryImageId === imageId) {
      setPrimaryImageId(remaining[0]?.id);
    }

    // Temp/local-only images never hit the server — nothing else to do.
    const isPersistedImage = !imageId.startsWith('temp-');
    const characterIsSaved = character?.id && !character.id.startsWith('char-');
    if (!isPersistedImage || !characterIsSaved) return;

    // Otherwise delete server-side so the image doesn't reappear on reload.
    try {
      const response = await fetch(
        `/api/characters/image?characterId=${encodeURIComponent(character!.id)}&imageId=${encodeURIComponent(imageId)}`,
        { method: 'DELETE' },
      );
      if (!response.ok) throw new Error(`status ${response.status}`);
    } catch (err) {
      console.error('Failed to delete character image:', err);
      // Revert — avoid showing the user a "success" for a silent failure.
      setImages(previousImages);
      setPrimaryImageId(previousPrimary);
      alert("We couldn't delete that image. Please try again.");
    }
  };

  const handleSetPrimary = (imageId: string) => {
    setPrimaryImageId(imageId);
    setImages(prev => prev.map(img => ({
      ...img,
      isPrimary: img.id === imageId,
    })));
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    
    setIsSaving(true);
    
    try {
      // Separate temp images (need upload) from already-uploaded ones
      const tempImages = images.filter(img => img.id.startsWith('temp-'));
      const uploadedImages = images.filter(img => !img.id.startsWith('temp-'));
      
      // For new character creation with temp images, include the first image data
      const firstTempImage = tempImages[0];
      
      const savedCharacter: Character = {
        id: character?.id || `char-${Date.now()}`,
        userId: character?.userId || '',
        name: form.name.trim(),
        description: form.description.trim(),
        appearance: form.appearance.trim(),
        personality: form.personality.trim() || undefined,
        tags: form.tags,
        images: uploadedImages, // Start with already-uploaded images
        primaryImageId: uploadedImages.find(i => i.isPrimary)?.id || uploadedImages[0]?.id,
        color: form.color,
        createdAt: character?.createdAt || Date.now(),
        updatedAt: Date.now(),
      };
      
      // If creating new character with images, pass the first image to be uploaded
      if (!character && firstTempImage) {
        (savedCharacter as any)._pendingImageData = firstTempImage.url;
        (savedCharacter as any)._pendingImages = tempImages.slice(1).map(img => img.url);
      }
      
      // For existing character with new temp images, those were already uploaded via handleImageUpload
      // But if they failed and are still temp, add them back for local storage fallback
      if (character && tempImages.length > 0) {
        savedCharacter.images = [...uploadedImages, ...tempImages];
        if (!savedCharacter.primaryImageId && tempImages.length > 0) {
          savedCharacter.primaryImageId = tempImages[0].id;
        }
      }
      
      onSave(savedCharacter);
    } catch (err) {
      console.error('Save error:', err);
    }
    
    setIsSaving(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-2xl max-h-[90dvh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center"
              style={{ backgroundColor: form.color }}
            >
              <User2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                {isNew ? 'Create Character' : 'Edit Character'}
              </h2>
              <p className="text-xs text-neutral-400">
                {isNew ? 'Add a new character for consistent generation' : form.name || 'Unnamed'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-neutral-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-neutral-800">
          <button
            onClick={() => setActiveTab('info')}
            className={`flex-1 px-4 py-2.5 text-xs font-medium transition-colors ${
              activeTab === 'info'
                ? 'text-purple-400 border-b-2 border-purple-500'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5 inline mr-1.5" />
            Character Info
          </button>
          <button
            onClick={() => setActiveTab('images')}
            className={`flex-1 px-4 py-2.5 text-xs font-medium transition-colors ${
              activeTab === 'images'
                ? 'text-purple-400 border-b-2 border-purple-500'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Camera className="w-3.5 h-3.5 inline mr-1.5" />
            Reference Images ({images.length})
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === 'info' ? (
            <div className="space-y-5">
              {/* Name */}
              <div>
                <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5 block">
                  Name *
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g., Sarah Chen"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* Description */}
              <div>
                <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5 block">
                  Description
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Brief character description..."
                  rows={2}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-200 focus:outline-none focus:border-purple-500 resize-none"
                />
              </div>

              {/* Appearance - CRITICAL for generation */}
              <div>
                <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                  Visual Appearance *
                </label>
                <p className="text-[10px] text-neutral-500 mb-2">
                  Be specific! This is used to maintain consistency across all generated images.
                </p>
                <textarea
                  value={form.appearance}
                  onChange={(e) => setForm(prev => ({ ...prev, appearance: e.target.value }))}
                  placeholder="e.g., Young woman in her late 20s with shoulder-length black hair, almond-shaped brown eyes, fair skin with light freckles, heart-shaped face, wearing a red leather jacket over a white t-shirt..."
                  rows={4}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-200 focus:outline-none focus:border-purple-500 resize-none"
                />
              </div>

              {/* Personality (optional) */}
              <div>
                <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-1.5 block">
                  Personality (optional)
                </label>
                <textarea
                  value={form.personality}
                  onChange={(e) => setForm(prev => ({ ...prev, personality: e.target.value }))}
                  placeholder="e.g., Confident, witty, has a habit of crossing arms when thinking..."
                  rows={2}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-200 focus:outline-none focus:border-purple-500 resize-none"
                />
              </div>

              {/* Color */}
              <div>
                <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2 block">
                  Accent Color
                </label>
                <ColorPicker value={form.color} onChange={(color) => setForm(prev => ({ ...prev, color }))} />
              </div>

              {/* Tags */}
              <div>
                <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2 block">
                  Tags
                </label>
                <TagInput tags={form.tags} onChange={(tags) => setForm(prev => ({ ...prev, tags }))} />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Upload area */}
              <ImageUploader onUpload={handleImageUpload} isUploading={isUploading} />

              {/* Image grid */}
              {images.length > 0 && (
                <div>
                  <h4 className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-3">
                    Reference Images ({images.length})
                  </h4>
                  <div className="grid grid-cols-3 gap-3">
                    {images.map(img => (
                      <div
                        key={img.id}
                        className={`relative aspect-square rounded-lg overflow-hidden border-2 group ${
                          img.id === primaryImageId
                            ? 'border-purple-500'
                            : 'border-transparent hover:border-neutral-600'
                        }`}
                      >
                        <img src={img.url} alt="" className="w-full h-full object-cover" />
                        
                        {/* Primary badge */}
                        {img.id === primaryImageId && (
                          <div className="absolute top-1 left-1 px-1.5 py-0.5 bg-purple-500 rounded text-[9px] text-white font-medium flex items-center gap-0.5">
                            <Star className="w-2.5 h-2.5" /> Primary
                          </div>
                        )}

                        {/* Hover actions */}
                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          {img.id !== primaryImageId && (
                            <button
                              onClick={() => handleSetPrimary(img.id)}
                              className="p-1.5 bg-purple-500 rounded-full text-white hover:bg-purple-400"
                              title="Set as primary"
                            >
                              <Star className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteImage(img.id)}
                            className="p-1.5 bg-red-500 rounded-full text-white hover:bg-red-400"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {images.length === 0 && (
                <div className="text-center py-8 text-neutral-500">
                  <FileImage className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No reference images yet</p>
                  <p className="text-xs">Upload images to help maintain visual consistency</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-neutral-800 bg-neutral-950/50">
          <div className="text-xs text-neutral-500">
            {form.name ? `${form.name}` : 'Enter character name'} • {images.length} images
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={!form.name.trim() || isSaving}
              isLoading={isSaving}
              icon={<Save className="w-4 h-4" />}
            >
              {isNew ? 'Create Character' : 'Save Changes'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export const CharacterManager: React.FC<CharacterManagerProps> = ({
  onSelect,
  selectedIds = [],
  mode = 'manage',
  maxSelection = 5,
}) => {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCharacterIds, setSelectedCharacterIds] = useState<string[]>(selectedIds);
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>('grid');
  
  // PhotoViewer
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerImages, setViewerImages] = useState<PhotoViewerImage[]>([]);

  // Load characters from localStorage (and sync with API when available)
  useEffect(() => {
    loadCharacters();
  }, []);

  const loadCharacters = async () => {
    setIsLoading(true);
    setError(null);

    // First try localStorage
    const cached = localStorage.getItem('flypic_characters');
    if (cached) {
      try {
        setCharacters(JSON.parse(cached));
      } catch (e) {}
    }

    // Then try API
    try {
      const res = await fetch('/api/characters');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.characters) {
          setCharacters(data.characters);
          localStorage.setItem('flypic_characters', JSON.stringify(data.characters));
        }
      }
    } catch (e) {
      console.warn('Failed to fetch characters from API, using cache');
    }

    setIsLoading(false);
  };

  const saveCharacter = async (characterData: Character) => {
    const isNew = !characters.find(c => c.id === characterData.id);
    const pendingImageData = (characterData as any)._pendingImageData;
    const pendingImages = (characterData as any)._pendingImages || [];
    
    // Clean up internal fields
    const character = { ...characterData };
    delete (character as any)._pendingImageData;
    delete (character as any)._pendingImages;

    // Try to sync with API first
    try {
      if (isNew) {
        // For new characters with images, use FormData to upload properly
        if (pendingImageData) {
          const formData = new FormData();
          formData.append('action', 'create');
          formData.append('name', character.name);
          formData.append('description', character.description || '');
          formData.append('appearance', character.appearance || '');
          formData.append('personality', character.personality || '');
          formData.append('color', character.color);
          formData.append('tags', JSON.stringify(character.tags));
          
          // Convert data URL to blob
          if (pendingImageData.startsWith('data:')) {
            const res = await fetch(pendingImageData);
            const blob = await res.blob();
            formData.append('image', blob, `upload-${Date.now()}.png`);
          } else {
            formData.append('imageUrl', pendingImageData);
          }
          
          const response = await fetch('/api/characters', {
            method: 'POST',
            body: formData,
          });
          
          if (response.ok) {
            const data = await response.json();
            if (data.character) {
              // Use the server-created character with proper IDs and uploaded image URLs
              character.id = data.character.id;
              character.images = data.character.images || [];
              character.primaryImageId = data.character.primaryImageId;
              
              // Upload any additional pending images
              for (const imgData of pendingImages) {
                try {
                  const imgFormData = new FormData();
                  imgFormData.append('characterId', character.id);
                  imgFormData.append('isPrimary', 'false');
                  
                  if (imgData.startsWith('data:')) {
                    const imgRes = await fetch(imgData);
                    const imgBlob = await imgRes.blob();
                    imgFormData.append('image', imgBlob, `upload-${Date.now()}.png`);
                  } else {
                    imgFormData.append('imageUrl', imgData);
                  }
                  
                  const imgResponse = await fetch('/api/characters/image', {
                    method: 'POST',
                    body: imgFormData,
                  });
                  
                  if (imgResponse.ok) {
                    const imgResult = await imgResponse.json();
                    if (imgResult.image) {
                      character.images.push(imgResult.image);
                    }
                  }
                } catch (imgErr) {
                  console.warn('Failed to upload additional image:', imgErr);
                }
              }
            }
          }
        } else {
          // No images, just JSON
          await fetch('/api/characters', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'create',
              ...character,
            }),
          });
        }
      } else {
        // Update existing character
        await fetch('/api/characters', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(character),
        });
      }
    } catch (e) {
      console.warn('Failed to sync character with API:', e);
    }
    
    // Update local state
    let updatedCharacters: Character[];
    if (isNew) {
      updatedCharacters = [...characters, character];
    } else {
      updatedCharacters = characters.map(c => c.id === character.id ? character : c);
    }

    setCharacters(updatedCharacters);
    localStorage.setItem('flypic_characters', JSON.stringify(updatedCharacters));

    setIsEditorOpen(false);
    setEditingCharacter(null);
    setIsCreatingNew(false);
  };

  const deleteCharacter = async (characterId: string) => {
    if (!confirm('Delete this character? This cannot be undone.')) return;

    const updatedCharacters = characters.filter(c => c.id !== characterId);
    setCharacters(updatedCharacters);
    localStorage.setItem('flypic_characters', JSON.stringify(updatedCharacters));

    // Try API delete
    try {
      await fetch(`/api/characters?id=${characterId}`, { method: 'DELETE' });
    } catch (e) {}
  };

  const toggleSelection = (characterId: string) => {
    setSelectedCharacterIds(prev => {
      if (prev.includes(characterId)) {
        return prev.filter(id => id !== characterId);
      } else if (prev.length < maxSelection) {
        return [...prev, characterId];
      }
      return prev;
    });
  };

  useEffect(() => {
    if (onSelect) {
      const selected = characters.filter(c => selectedCharacterIds.includes(c.id));
      onSelect(selected);
    }
  }, [selectedCharacterIds, characters, onSelect]);

  const viewCharacterImages = (character: Character) => {
    setViewerImages(character.images.map(img => ({
      url: img.url,
      prompt: `${character.name} - ${img.label || 'Reference'}`,
    })));
    setViewerOpen(true);
  };

  // Filter characters
  const filteredCharacters = characters.filter(c => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.tags.some(t => t.includes(q))
    );
  });

  return (
    <div className="h-full flex flex-col bg-neutral-950">
      {/* Header */}
      <div className="p-4 border-b border-neutral-800 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-500/20">
              <Users className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Characters</h2>
              <p className="text-xs text-neutral-400">
                {characters.length} character{characters.length !== 1 ? 's' : ''} saved
                {mode === 'select' && ` • ${selectedCharacterIds.length}/${maxSelection} selected`}
              </p>
            </div>
          </div>
          <Button
            onClick={() => { setIsCreatingNew(true); setEditingCharacter(null); setIsEditorOpen(true); }}
            icon={<Plus className="w-4 h-4" />}
          >
            New Character
          </Button>
        </div>

        {/* Search & filters */}
        <div className="flex gap-2">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search characters..."
              className="w-full bg-neutral-900 border border-neutral-700 rounded-lg pl-9 pr-3 py-2 text-sm text-neutral-200 focus:outline-none focus:border-purple-500"
            />
          </div>
          <div className="flex border border-neutral-700 rounded-lg overflow-hidden">
            <button
              onClick={() => setViewLayout('grid')}
              className={`p-2 ${viewLayout === 'grid' ? 'bg-purple-500/20 text-purple-400' : 'text-neutral-400 hover:bg-neutral-800'}`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewLayout('list')}
              className={`p-2 ${viewLayout === 'list' ? 'bg-purple-500/20 text-purple-400' : 'text-neutral-400 hover:bg-neutral-800'}`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
          </div>
        ) : filteredCharacters.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Users className="w-16 h-16 text-neutral-700 mb-4" />
            <h3 className="text-lg font-medium text-neutral-400">
              {characters.length === 0 ? 'No characters yet' : 'No matches found'}
            </h3>
            <p className="text-sm text-neutral-500 mt-1 max-w-sm">
              {characters.length === 0
                ? 'Create your first character to maintain visual consistency across generations.'
                : 'Try a different search term.'}
            </p>
            {characters.length === 0 && (
              <Button
                onClick={() => { setIsCreatingNew(true); setIsEditorOpen(true); }}
                className="mt-4"
                icon={<Plus className="w-4 h-4" />}
              >
                Create Character
              </Button>
            )}
          </div>
        ) : (
          <div className={viewLayout === 'grid'
            ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4'
            : 'space-y-2'
          }>
            {filteredCharacters.map(character => (
              <CharacterCard
                key={character.id}
                character={character}
                isSelected={selectedCharacterIds.includes(character.id)}
                onSelect={() => toggleSelection(character.id)}
                onEdit={() => { setEditingCharacter(character); setIsCreatingNew(false); setIsEditorOpen(true); }}
                onDelete={() => deleteCharacter(character.id)}
                onView={() => viewCharacterImages(character)}
                selectable={mode === 'select'}
              />
            ))}
          </div>
        )}
      </div>

      {/* Selection footer (select mode only) */}
      {mode === 'select' && selectedCharacterIds.length > 0 && (
        <div className="p-4 border-t border-neutral-800 bg-neutral-900/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm text-neutral-300">
                {selectedCharacterIds.length} selected
              </span>
              <button
                onClick={() => setSelectedCharacterIds([])}
                className="text-xs text-neutral-500 hover:text-neutral-300"
              >
                Clear all
              </button>
            </div>
            <div className="flex -space-x-2">
              {selectedCharacterIds.slice(0, 5).map(id => {
                const char = characters.find(c => c.id === id);
                if (!char) return null;
                const img = getPrimaryImageUrl(char);
                return (
                  <div
                    key={id}
                    className="w-8 h-8 rounded-full border-2 border-neutral-900 overflow-hidden"
                    style={{ backgroundColor: char.color }}
                  >
                    {img ? (
                      <img src={img} alt={char.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <User2 className="w-4 h-4 text-white/60" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Character Editor Modal */}
      <CharacterEditor
        character={editingCharacter}
        isOpen={isEditorOpen}
        onClose={() => { setIsEditorOpen(false); setEditingCharacter(null); setIsCreatingNew(false); }}
        onSave={saveCharacter}
        isNew={isCreatingNew}
      />

      {/* PhotoViewer */}
      <PhotoViewer
        images={viewerImages}
        initialIndex={0}
        isOpen={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
};

export default CharacterManager;
