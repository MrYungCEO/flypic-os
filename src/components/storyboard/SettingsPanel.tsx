'use client';

import React, { useEffect, useState, useMemo } from 'react';
import {
  Settings,
  Image as ImageIcon,
  Mic,
  Clock,
  Monitor,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Square,
  RectangleVertical,
  RectangleHorizontal,
  Loader2,
  Volume2,
  Info,
} from 'lucide-react';
import { Button } from '../ui/Button';
import {
  StoryboardProject,
  IMAGE_STYLES,
  TTS_PROVIDERS,
  ASPECT_RATIOS,
  PLATFORM_PRESETS,
} from '@/types/storyboard';
import type { StoryboardHook } from '@/hooks/useStoryboard';
import { useProviderReadiness } from '@/hooks/useProviderReadiness';
import { ModelReadinessBadge } from '@/components/byok/ModelReadinessBadge';
import { useTTSModels, TTSModel, TTSVoice } from '@/hooks/useTTSModels';
import { useImageModels } from '@/hooks/useImageModels';

// ═══════════════════════════════════════════════════════════════
// VOICE SELECTOR COMPONENT
// ═══════════════════════════════════════════════════════════════

interface VoiceSelectorProps {
  voices: TTSVoice[];
  selectedVoiceId: string;
  onSelect: (voiceId: string) => void;
  isLoading: boolean;
}

const VoiceSelector: React.FC<VoiceSelectorProps> = ({
  voices,
  selectedVoiceId,
  onSelect,
  isLoading,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);

  const filteredVoices = voices.filter(
    v => v.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
         v.category?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handlePreview = async (voice: TTSVoice) => {
    if (!voice.previewUrl) return;
    
    setPlayingVoice(voice.id);
    try {
      const audio = new Audio(voice.previewUrl);
      audio.onended = () => setPlayingVoice(null);
      await audio.play();
    } catch (e) {
      setPlayingVoice(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
        <span className="ml-2 text-sm text-neutral-400">Loading voices...</span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <input
        type="text"
        placeholder="Search voices..."
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-neutral-300 focus:outline-none focus:border-purple-500 placeholder-neutral-500"
      />
      
      <div className="max-h-48 overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
        {filteredVoices.map((voice) => (
          <div
            key={voice.id}
            onClick={() => onSelect(voice.id)}
            className={`
              flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-all
              ${selectedVoiceId === voice.id
                ? 'border-purple-500 bg-purple-500/20'
                : 'border-neutral-700 bg-neutral-900 hover:border-neutral-600'
              }
            `}
          >
            <div className="flex-1 min-w-0">
              <span className={`text-xs font-medium ${selectedVoiceId === voice.id ? 'text-purple-300' : 'text-neutral-300'}`}>
                {voice.name}
              </span>
              {voice.category && (
                <span className="text-[10px] text-neutral-500 ml-2 capitalize">
                  ({voice.category})
                </span>
              )}
            </div>
            
            {voice.previewUrl && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handlePreview(voice);
                }}
                className="p-1.5 rounded hover:bg-neutral-700 transition-colors"
              >
                {playingVoice === voice.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-neutral-400" />
                )}
              </button>
            )}
          </div>
        ))}
        
        {filteredVoices.length === 0 && (
          <p className="text-xs text-neutral-500 text-center py-4">
            No voices found
          </p>
        )}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// SETTINGS PANEL COMPONENT
// ═══════════════════════════════════════════════════════════════

interface SettingsPanelProps {
  project: StoryboardProject;
  hook: StoryboardHook;
  onRegenerateScript: () => void;
  onRegenerateAllImages: () => void;
  onDeleteProject: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  project,
  hook,
  onRegenerateScript,
  onRegenerateAllImages,
  onDeleteProject,
}) => {
  const { updateProject } = hook;
  const { requireReady } = useProviderReadiness();
  const { 
    models: ttsModels, 
    voices: ttsVoices, 
    isLoading: isTTSLoading,
    selectedVoiceId,
    setSelectedVoiceId,
  } = useTTSModels();
  
  const {
    models: imageModels,
    isLoading: isImageModelsLoading,
    formatModelName: formatImageModelName,
  } = useImageModels();

  // Get selected model ID from project (defaults to flash)
  const selectedModelId = ttsModels.some(m => m.id === project.ttsVoice) 
    ? project.ttsVoice 
    : 'eleven_flash_v2_5';

  const handleUpdate = (updates: Partial<StoryboardProject>) => {
    updateProject(project.id, updates);
  };

  // Handle model selection - store model ID in ttsVoice for now
  const handleModelSelect = (modelId: string) => {
    handleUpdate({ ttsVoice: modelId });
  };

  // Handle voice selection - persisted via the hook
  const handleVoiceSelect = (voiceId: string) => {
    setSelectedVoiceId(voiceId);
  };

  // Get selected model info
  const selectedModel = useMemo(() => 
    ttsModels.find(m => m.id === selectedModelId) || ttsModels[0],
    [ttsModels, selectedModelId]
  );

  return (
    <div className="space-y-6">
      {/* Image Generation Settings */}
      <section className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
        <div className="p-4 border-b border-neutral-800 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center">
            <ImageIcon className="w-4 h-4 text-amber-400" />
          </div>
          <h3 className="text-sm font-bold text-white">Image Generation</h3>
        </div>

        <div className="p-4 space-y-5">
          {/* Image Model Selection */}
          <div>
            <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-3 block">
              Image Model
            </label>
            {isImageModelsLoading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span className="ml-2 text-xs text-neutral-500">Loading models...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                {imageModels.map((model) => (
                  <button
                    key={model.modelId}
                    onClick={() => {
                      if (!requireReady({ modelId: model.modelId, provider: model.provider, type: 'image', name: model.name })) return;
                      handleUpdate({ imageBackend: model.modelId });
                    }}
                    className={`
                      p-3 rounded-lg border text-left transition-all
                      ${project.imageBackend === model.modelId
                        ? 'border-amber-500 bg-amber-500/20'
                        : 'border-neutral-700 bg-neutral-900 hover:border-neutral-600'
                      }
                    `}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className={`text-sm font-medium ${project.imageBackend === model.modelId ? 'text-amber-300' : 'text-neutral-300'}`}>
                          {formatImageModelName(model)}
                        </span>
                        <p className="text-[10px] text-neutral-500 mt-0.5 capitalize">
                          {model.provider}
                        </p>
                      </div>
                      
                      <ModelReadinessBadge model={{ modelId: model.modelId, provider: model.provider, type: 'image', name: model.name }} />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Image Style */}
          <div>
            <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-3 block">
              Visual Style
            </label>
            <div className="grid grid-cols-4 gap-2">
              {IMAGE_STYLES.map((style) => (
                <button
                  key={style.id}
                  onClick={() => handleUpdate({ imageStyle: style.id })}
                  className={`
                    p-2.5 rounded-lg border text-center transition-all
                    ${project.imageStyle === style.id
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600'
                    }
                  `}
                >
                  <span className="text-xs font-medium">{style.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Voice & Audio Settings */}
      <section className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
              <Mic className="w-4 h-4 text-purple-400" />
            </div>
            <h3 className="text-sm font-bold text-white">Voice & Audio</h3>
          </div>
          
          {/* Your ElevenLabs key status */}
          <ModelReadinessBadge model={{ provider: 'elevenlabs', type: 'audio', name: 'ElevenLabs voices' }} />
        </div>

        <div className="p-4 space-y-5">
          {/* TTS Provider */}
          <div>
            <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-3 block">
              TTS Provider
            </label>
            <div className="grid grid-cols-2 gap-3">
              {TTS_PROVIDERS.map((provider) => (
                <button
                  key={provider.id}
                  onClick={() => handleUpdate({ ttsProvider: provider.id })}
                  className={`
                    flex flex-col p-3 rounded-xl border transition-all
                    ${project.ttsProvider === provider.id
                      ? 'border-purple-500 bg-purple-500/20'
                      : 'border-neutral-700 bg-neutral-900 hover:border-neutral-600'
                    }
                  `}
                >
                  <span className={`text-sm font-medium ${project.ttsProvider === provider.id ? 'text-purple-300' : 'text-neutral-300'}`}>
                    {provider.label}
                  </span>
                  <span className="text-[10px] text-neutral-500 mt-1">{provider.description}</span>
                </button>
              ))}
            </div>
          </div>

          {/* ElevenLabs Model Selection */}
          {project.ttsProvider === 'elevenlabs' && (
            <>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider">
                    Voice Model
                  </label>
                </div>
                
                {isTTSLoading ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2 className="w-5 h-5 animate-spin text-purple-400" />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2">
                    {ttsModels.map((model) => (
                      <button
                        key={model.id}
                        onClick={() => {
                          if (!requireReady({ modelId: model.id, provider: 'elevenlabs', type: 'audio', name: model.name })) return;
                          handleModelSelect(model.id);
                        }}
                        className={`
                          p-3 rounded-lg border text-left transition-all
                          ${selectedModelId === model.id
                            ? 'border-purple-500 bg-purple-500/20'
                            : 'border-neutral-700 bg-neutral-900 hover:border-neutral-600'
                          }
                        `}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <span className={`text-sm font-medium ${selectedModelId === model.id ? 'text-purple-300' : 'text-neutral-300'}`}>
                              {model.name}
                            </span>
                            <p className="text-[10px] text-neutral-500 mt-0.5">
                              {model.description}
                            </p>
                          </div>
                          
                          <ModelReadinessBadge model={{ modelId: model.id, provider: 'elevenlabs', type: 'audio', name: model.name }} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Voice Selection */}
              <div>
                <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-3 block">
                  Voice Actor
                </label>
                <VoiceSelector
                  voices={ttsVoices}
                  selectedVoiceId={selectedVoiceId}
                  onSelect={handleVoiceSelect}
                  isLoading={isTTSLoading}
                />
              </div>
            </>
          )}
        </div>
      </section>

      {/* Project Settings */}
      <section className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
        <div className="p-4 border-b border-neutral-800 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
            <Settings className="w-4 h-4 text-blue-400" />
          </div>
          <h3 className="text-sm font-bold text-white">Project Settings</h3>
        </div>

        <div className="p-4 space-y-5">
          {/* Project Name */}
          <div>
            <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-2 block">
              Project Name
            </label>
            <input
              type="text"
              value={project.name}
              onChange={(e) => handleUpdate({ name: e.target.value })}
              className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-neutral-300 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Duration */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-3.5 h-3.5" />
                Target Duration
              </label>
              <span className="text-sm font-mono text-blue-400">{project.targetDuration} min</span>
            </div>
            <input
              type="range"
              min={PLATFORM_PRESETS[project.platform].minDuration}
              max={PLATFORM_PRESETS[project.platform].maxDuration}
              step={0.5}
              value={project.targetDuration}
              onChange={(e) => handleUpdate({ targetDuration: parseFloat(e.target.value) })}
              className="w-full h-2 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
          </div>

          {/* Aspect Ratio */}
          <div>
            <label className="text-xs font-medium text-neutral-400 uppercase tracking-wider mb-3 block">
              Aspect Ratio
            </label>
            <div className="flex gap-2">
              {ASPECT_RATIOS.map((ratio) => (
                <button
                  key={ratio.id}
                  onClick={() => handleUpdate({ aspectRatio: ratio.id })}
                  className={`
                    flex-1 p-2.5 rounded-lg border text-center transition-all flex flex-col items-center gap-1
                    ${project.aspectRatio === ratio.id
                      ? 'border-blue-500 bg-blue-500/20 text-blue-300'
                      : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600'
                    }
                  `}
                >
                  {ratio.id === '16:9' && <RectangleHorizontal className="w-5 h-3" />}
                  {ratio.id === '9:16' && <RectangleVertical className="w-3 h-5" />}
                  {ratio.id === '1:1' && <Square className="w-4 h-4" />}
                  {ratio.id === '4:3' && <Monitor className="w-4 h-3" />}
                  <span className="text-xs font-medium">{ratio.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Danger Zone */}
      <section className="bg-red-500/5 rounded-xl border border-red-500/20 overflow-hidden">
        <div className="p-4 border-b border-red-500/20 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-red-500/20 flex items-center justify-center">
            <AlertTriangle className="w-4 h-4 text-red-400" />
          </div>
          <h3 className="text-sm font-bold text-red-400">Danger Zone</h3>
        </div>

        <div className="p-4 flex flex-wrap gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onRegenerateAllImages}
            className="text-red-400 hover:bg-red-500/20 border border-red-500/30 gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Regenerate All Images
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRegenerateScript}
            className="text-red-400 hover:bg-red-500/20 border border-red-500/30 gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Regenerate Script
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onDeleteProject}
            className="text-red-400 hover:bg-red-500/20 border border-red-500/30 gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Project
          </Button>
        </div>
      </section>
    </div>
  );
};

export default SettingsPanel;
