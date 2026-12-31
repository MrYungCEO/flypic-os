'use client';

import React, { useEffect } from 'react';
import {
  X,
  Clapperboard,
  Lightbulb,
  Tv,
  Smartphone,
  Instagram,
  Settings,
  Clock,
  Palette,
  Wand2,
  Mic,
  Image as ImageIcon,
  Monitor,
  Square,
  RectangleVertical,
  RectangleHorizontal,
  Loader2,
  Users,
  Check,
  User2,
} from 'lucide-react';
import { Button } from '../ui/Button';
import {
  Platform,
  PLATFORM_PRESETS,
  IMAGE_STYLES,
} from '@/types/storyboard';
import type { StoryboardHook } from '@/hooks/useStoryboard';
import { useImageModels } from '@/hooks/useImageModels';
import { useTTSModels } from '@/hooks/useTTSModels';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from '@/components/byok/ModelReadinessBadge';
import { useCharacters } from '@/hooks/useCharacters';
import { getPrimaryImageUrl } from '@/types/characters';

// ═══════════════════════════════════════════════════════════════
// PLATFORM ICONS
// ═══════════════════════════════════════════════════════════════

const PlatformIcon: React.FC<{ platform: Platform; className?: string }> = ({
  platform,
  className = 'w-5 h-5',
}) => {
  switch (platform) {
    case 'youtube': return <Tv className={className} />;
    case 'tiktok': return <Smartphone className={className} />;
    case 'shorts': return <Smartphone className={className} />;
    case 'instagram': return <Instagram className={className} />;
    default: return <Settings className={className} />;
  }
};

// ═══════════════════════════════════════════════════════════════
// CREATE PROJECT DIALOG
// ═══════════════════════════════════════════════════════════════

interface CreateProjectDialogProps {
  hook: StoryboardHook;
  onSubmit: () => void;
}

export const CreateProjectDialog: React.FC<CreateProjectDialogProps> = ({
  hook,
  onSubmit,
}) => {
  const { state, closeCreateDialog, updateCreateForm } = hook;
  const { showCreateDialog, createForm } = state;
  
  // Fetch dynamic models
  const { models: imageModels, isLoading: imageModelsLoading, formatModelName } = useImageModels();
  const { 
    models: ttsModels, 
    voices, 
    selectedVoiceId, 
    setSelectedVoiceId,
    isLoading: ttsModelsLoading 
  } = useTTSModels();
  
  // Fetch characters
  const { characters, isLoading: charactersLoading } = useCharacters();
  const { loaded: readinessLoaded, statusFor, requireReady } = useProviderReadiness();
  
  // Toggle character selection
  const toggleCharacter = (characterId: string) => {
    const currentIds = createForm.selectedCharacterIds || [];
    if (currentIds.includes(characterId)) {
      updateCreateForm({ selectedCharacterIds: currentIds.filter(id => id !== characterId) });
    } else {
      // Max 5 characters
      if (currentIds.length < 5) {
        updateCreateForm({ selectedCharacterIds: [...currentIds, characterId] });
      }
    }
  };

  // Set default image model when loaded
  useEffect(() => {
    if (imageModels.length > 0 && !createForm.imageBackend) {
      const defaultModel = imageModels.find(m => m.isDefault) || imageModels[0];
      if (defaultModel) {
        updateCreateForm({ imageBackend: defaultModel.modelId as any });
      }
    }
  }, [imageModels, createForm.imageBackend, updateCreateForm]);

  // Set default voice when voices load
  useEffect(() => {
    if (voices.length > 0 && !createForm.ttsVoice) {
      updateCreateForm({ ttsVoice: selectedVoiceId || voices[0].id });
    }
  }, [voices, selectedVoiceId, createForm.ttsVoice, updateCreateForm]);

  // Set default TTS model when models load
  useEffect(() => {
    if (ttsModels.length > 0 && !createForm.ttsModel) {
      updateCreateForm({ ttsModel: ttsModels[0].id });
    }
  }, [ttsModels, createForm.ttsModel, updateCreateForm]);

  if (!showCreateDialog) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={closeCreateDialog}
    >
      <div
        className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
              <Clapperboard className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Create New Storyboard</h2>
              <p className="text-xs text-neutral-500">Set up your video project</p>
            </div>
          </div>
          <button
            onClick={closeCreateDialog}
            className="p-2 hover:bg-neutral-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto max-h-[calc(90vh-200px)]">
          {/* Project Name */}
          <div>
            <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2 block">
              Project Name
            </label>
            <input
              type="text"
              value={createForm.name}
              onChange={(e) => updateCreateForm({ name: e.target.value })}
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30"
              placeholder="My Awesome Video"
            />
          </div>

          {/* Story Premise */}
          <div>
            <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2 block flex items-center gap-2">
              <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
              Story Premise
            </label>
            <textarea
              value={createForm.prompt}
              onChange={(e) => updateCreateForm({ prompt: e.target.value })}
              placeholder="Describe your video concept in detail. What's the story? Who are the characters? What happens?..."
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 h-28 resize-none"
            />
          </div>

          {/* Platform Selection */}
          <div>
            <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3 block">
              Platform
            </label>
            <div className="grid grid-cols-5 gap-3">
              {(Object.keys(PLATFORM_PRESETS) as Platform[]).map((platform) => {
                const preset = PLATFORM_PRESETS[platform];
                const isSelected = createForm.platform === platform;
                
                return (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => updateCreateForm({ platform })}
                    className={`
                      flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-all
                      ${isSelected
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                        : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600 hover:bg-neutral-800'
                      }
                    `}
                  >
                    <PlatformIcon platform={platform} className="w-5 h-5" />
                    <span className="text-[10px] font-medium">{preset.label}</span>
                    <span className="text-[9px] text-neutral-500">{preset.aspectRatio}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-3.5 h-3.5" />
                Target Duration
              </label>
              <span className="text-sm font-mono text-amber-400">{createForm.targetDuration} min</span>
            </div>
            <input
              type="range"
              min={PLATFORM_PRESETS[createForm.platform].minDuration}
              max={PLATFORM_PRESETS[createForm.platform].maxDuration}
              step={0.5}
              value={createForm.targetDuration}
              onChange={(e) => updateCreateForm({ targetDuration: parseFloat(e.target.value) })}
              className="w-full h-2 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
            <p className="text-[10px] text-neutral-500 mt-2">
              ~{Math.ceil(createForm.targetDuration * 60 / 5)} scenes at 5 seconds each
            </p>
          </div>

          {/* Two Column Layout for Style Settings */}
          <div className="grid grid-cols-2 gap-4">
            {/* Image Style */}
            <div>
              <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3 block flex items-center gap-2">
                <Palette className="w-3.5 h-3.5" />
                Visual Style
              </label>
              <div className="grid grid-cols-2 gap-2">
                {IMAGE_STYLES.slice(0, 4).map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => updateCreateForm({ imageStyle: style.id })}
                    className={`
                      flex flex-col items-center gap-1 p-2 rounded-lg border transition-all text-center
                      ${createForm.imageStyle === style.id
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                        : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600'
                      }
                    `}
                  >
                    <span className="text-[10px] font-medium">{style.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Image Model Selection */}
            <div>
              <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3 block flex items-center gap-2">
                <ImageIcon className="w-3.5 h-3.5" />
                Image Model
              </label>
              {imageModelsLoading ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                  <span className="ml-2 text-xs text-neutral-500">Loading models...</span>
                </div>
              ) : imageModels.length === 0 ? (
                <p className="text-xs text-neutral-500 py-2">No image models available</p>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto custom-scrollbar pr-1">
                  {imageModels.map((model) => (
                    <button
                      key={model.modelId}
                      type="button"
                      onClick={() => {
                        if (!requireReady({ modelId: model.modelId, provider: model.provider, type: 'image', name: model.name })) return;
                        updateCreateForm({ imageBackend: model.modelId as any });
                      }}
                      className={`
                        w-full flex items-center justify-between p-2.5 rounded-lg border transition-all
                        ${createForm.imageBackend === model.modelId
                          ? 'border-amber-500 bg-amber-500/20'
                          : 'border-neutral-700 bg-neutral-900 hover:border-neutral-600'
                        }
                      `}
                    >
                      <div className="flex flex-col items-start">
                        <span className={`text-xs font-medium ${createForm.imageBackend === model.modelId ? 'text-amber-300' : 'text-neutral-300'}`}>
                          {formatModelName(model)}
                        </span>
                        <span className="text-[9px] text-neutral-500 capitalize">
                          {model.provider}
                        </span>
                      </div>
                      <ModelReadinessBadge model={{ modelId: model.modelId, provider: model.provider, type: 'image', name: model.name }} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* TTS Settings - ElevenLabs Only */}
          <div>
            <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3 block flex items-center gap-2">
              <Mic className="w-3.5 h-3.5" />
              Voice Settings (ElevenLabs)
            </label>
            <div className="grid grid-cols-2 gap-4">
              {/* Voice Selection */}
              <div>
                <span className="text-[10px] text-neutral-500 block mb-2">Voice Actor</span>
                {ttsModelsLoading ? (
                  <div className="flex items-center py-2">
                    <Loader2 className="w-3 h-3 animate-spin text-purple-400" />
                    <span className="ml-2 text-xs text-neutral-500">Loading voices...</span>
                  </div>
                ) : voices.length === 0 ? (
                  <p className="text-xs text-neutral-500 py-2">No voices available</p>
                ) : (
                  <select
                    value={createForm.ttsVoice || selectedVoiceId}
                    onChange={(e) => {
                      if (!requireReady({ provider: 'elevenlabs', type: 'audio', name: 'ElevenLabs voices' })) return;
                      updateCreateForm({ ttsVoice: e.target.value });
                      setSelectedVoiceId(e.target.value);
                    }}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-neutral-300 focus:outline-none focus:border-purple-500"
                  >
                    {voices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.name} ({voice.category})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Model Selection */}
              <div>
                <span className="text-[10px] text-neutral-500 block mb-2">Quality Model</span>
                {ttsModelsLoading ? (
                  <div className="flex items-center py-2">
                    <Loader2 className="w-3 h-3 animate-spin text-purple-400" />
                  </div>
                ) : (
                  <select
                    value={createForm.ttsModel}
                    onChange={(e) => {
                      const picked = ttsModels.find(m => m.id === e.target.value);
                      if (!requireReady({ modelId: e.target.value, provider: 'elevenlabs', type: 'audio', name: picked?.name })) return;
                      updateCreateForm({ ttsModel: e.target.value });
                    }}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-neutral-300 focus:outline-none focus:border-purple-500"
                  >
                    {ttsModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.name}{readinessLoaded ? (statusFor({ modelId: model.id, provider: 'elevenlabs', type: 'audio' }).status === 'ready' ? ' — ready' : ' — setup needed') : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Character Selection */}
          <div>
            <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3 block flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-purple-400" />
              Characters
              {(createForm.selectedCharacterIds?.length || 0) > 0 && (
                <span className="text-purple-400">({createForm.selectedCharacterIds?.length || 0}/5)</span>
              )}
              <span className="text-neutral-500 font-normal normal-case ml-1">(optional)</span>
            </label>
            
            {charactersLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                <span className="ml-2 text-xs text-neutral-500">Loading characters...</span>
              </div>
            ) : characters.length === 0 ? (
              <div className="py-4 px-3 bg-neutral-900/50 border border-neutral-800 rounded-lg text-center">
                <User2 className="w-8 h-8 text-neutral-700 mx-auto mb-2" />
                <p className="text-xs text-neutral-500">No characters yet</p>
                <p className="text-[10px] text-neutral-600 mt-1">Create characters in the Assets section</p>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                {characters.map((character) => {
                  const isSelected = createForm.selectedCharacterIds?.includes(character.id);
                  const img = getPrimaryImageUrl(character);
                  
                  return (
                    <button
                      key={character.id}
                      type="button"
                      onClick={() => toggleCharacter(character.id)}
                      className={`
                        relative flex flex-col items-center p-2 rounded-xl border-2 transition-all
                        ${isSelected
                          ? 'border-purple-500 bg-purple-500/20 ring-1 ring-purple-500/30'
                          : 'border-neutral-700 bg-neutral-900 hover:border-neutral-600 hover:bg-neutral-800'
                        }
                      `}
                    >
                      {/* Selection check */}
                      {isSelected && (
                        <div className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-purple-500 rounded-full flex items-center justify-center shadow-lg">
                          <Check className="w-3 h-3 text-white" />
                        </div>
                      )}
                      
                      {/* Character image */}
                      <div
                        className="w-12 h-12 rounded-lg overflow-hidden mb-1.5 flex-shrink-0"
                        style={{ backgroundColor: character.color || '#6366f1' }}
                      >
                        {img ? (
                          <img src={img} alt={character.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <User2 className="w-6 h-6 text-white/60" />
                          </div>
                        )}
                      </div>
                      
                      {/* Character name */}
                      <span className={`text-[10px] font-medium truncate w-full text-center ${
                        isSelected ? 'text-purple-300' : 'text-neutral-300'
                      }`}>
                        {character.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            
            {(createForm.selectedCharacterIds?.length || 0) > 0 && (
              <p className="text-[10px] text-purple-400 mt-2 flex items-center gap-1">
                <Check className="w-3 h-3" />
                Selected characters will be included in image prompts for consistency
              </p>
            )}
          </div>

          {/* Project size summary — generations run on the user's own AI keys */}
          <div className="mt-6 p-4 bg-gradient-to-br from-emerald-500/10 to-teal-500/5 border border-emerald-500/20 rounded-xl">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>🎬 ~{Math.ceil(createForm.targetDuration * 60 / 5)} scenes</span>
              <span className="font-mono">5s each</span>
            </div>
            <p className="mt-2 text-xs text-emerald-300 font-medium">Unlimited with your own AI keys</p>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-6 border-t border-neutral-800 bg-neutral-900/50">
          <Button variant="ghost" type="button" onClick={closeCreateDialog}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onSubmit}
            disabled={!createForm.name.trim() || !createForm.prompt.trim()}
            className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-lg shadow-amber-500/20 gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Wand2 className="w-4 h-4" />
            Create Project
          </Button>
        </div>
      </div>
    </div>
  );
};

export default CreateProjectDialog;
