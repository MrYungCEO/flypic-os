'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Film, Plus, Trash2, Loader2, Play, RefreshCw, MoreHorizontal, Wand2,
  Clock, ChevronRight, ChevronDown, Download, Eye, Settings2, Sparkles,
  FileText, Image as ImageIcon, Layers, Users, Monitor, Smartphone, Square,
  Save, FolderOpen, Zap, Palette, Video, Volume2, X, Check, GripVertical,
  ArrowRight, Camera, Lightbulb, PanelLeftClose, PanelRightClose
} from 'lucide-react';
import { Button } from './ui/Button';
import { Switch } from './ui/Switch';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';
import { Theme, DEFAULT_THEME } from '@/lib/themes';
import {
  StoryboardProject,
  StoryboardScene,
  Platform,
  PLATFORM_PRESETS,
  IMAGE_STYLES,
  EFFECT_PRESETS,
  MOTION_PRESETS,
  OVERLAY_PRESETS,
  createEmptyProject,
  generateSceneId,
  CharacterRef,
  EffectPreset,
} from '@/types/storyboard';
import { GeneratedImage } from '@/types';
import { Character, buildCharacterPrompt, getPrimaryImageUrl, getAllCharacterImageUrls } from '@/types/characters';
import { CharacterSelector } from './CharacterSelector';
import { CharacterManager } from './CharacterManager';
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';

// ═══════════════════════════════════════════════════════════════
// TYPES & INTERFACES
// ═══════════════════════════════════════════════════════════════

interface StoryboardStudioProps {
  onImageGenerated?: (image: GeneratedImage) => void;
  theme?: Theme;
  /** @deprecated credits are retired (pure BYOK) — ignored */
  credits?: number;
  /** @deprecated credits are retired (pure BYOK) — never called */
  onCreditsChange?: (credits: number) => void;
}

interface TabProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}

// ═══════════════════════════════════════════════════════════════
// SUB-COMPONENTS
// ═══════════════════════════════════════════════════════════════

const Tab: React.FC<TabProps> = ({ label, icon, active, onClick }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-2 px-4 py-2 text-xs font-medium transition-all border-b-2 ${
      active
        ? 'text-purple-400 border-purple-500 bg-purple-500/10'
        : 'text-neutral-400 border-transparent hover:text-neutral-200 hover:bg-neutral-800/50'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

const PlatformButton: React.FC<{
  platform: Platform;
  selected: boolean;
  onClick: () => void;
}> = ({ platform, selected, onClick }) => {
  const preset = PLATFORM_PRESETS[platform];
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-1.5 p-3 rounded-lg border transition-all ${
        selected
          ? 'border-purple-500 bg-purple-500/20 text-purple-300'
          : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600 hover:bg-neutral-800'
      }`}
    >
      <span className="text-xl">{preset.icon}</span>
      <span className="text-[10px] font-medium">{preset.label}</span>
      <span className="text-[9px] text-neutral-500">{preset.aspectRatio}</span>
    </button>
  );
};

const SceneCard: React.FC<{
  scene: StoryboardScene;
  index: number;
  onRegenerate: () => void;
  onRemove: () => void;
  onUpdatePrompt: (prompt: string) => void;
  onSelectEffect: (effect: EffectPreset) => void;
  onView: () => void;
  isGenerating: boolean;
}> = ({ scene, index, onRegenerate, onRemove, onUpdatePrompt, onSelectEffect, onView, isGenerating }) => {
  const [showEffects, setShowEffects] = useState(false);
  
  return (
    <div className="bg-neutral-900/80 group rounded-xl border border-neutral-800 shadow-xl hover:border-purple-500/30 transition-all flex flex-col overflow-hidden backdrop-blur-sm">
      {/* Header */}
      <div className="h-10 px-3 border-b border-neutral-800 flex justify-between items-center bg-neutral-950/60">
        <div className="flex items-center gap-2">
          <GripVertical className="w-3 h-3 text-neutral-600 cursor-grab" />
          <span className="text-[11px] font-bold text-purple-400 bg-purple-500/20 px-2 py-0.5 rounded">
            #{String(index + 1).padStart(2, '0')}
          </span>
          <span className="text-[10px] text-neutral-500 flex items-center gap-1">
            <Clock className="w-3 h-3" /> {scene.durationSeconds}s
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowEffects(!showEffects)}
            className={`p-1.5 rounded text-neutral-400 hover:text-purple-400 transition-colors ${showEffects ? 'bg-purple-500/20 text-purple-400' : 'hover:bg-neutral-800'}`}
            title="Effects"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onRegenerate}
            disabled={isGenerating}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-400 hover:text-purple-400 disabled:opacity-30 transition-colors"
            title="Regenerate"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={onRemove}
            className="p-1.5 hover:bg-red-900/30 rounded text-neutral-600 hover:text-red-400 transition-colors"
            title="Delete"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Image Preview */}
      <div className="aspect-video bg-neutral-950 relative group/image overflow-hidden">
        {scene.imageUrl ? (
          <>
            <img 
              src={scene.imageUrl} 
              className="w-full h-full object-cover transition-transform duration-700 group-hover/image:scale-105" 
              alt={scene.title} 
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent opacity-0 group-hover/image:opacity-100 transition-opacity flex items-end justify-center pb-4 gap-2">
              <Button size="sm" variant="secondary" onClick={onView}>
                <Eye className="w-3 h-3 mr-1" /> View
              </Button>
              <Button size="sm" onClick={onRegenerate} disabled={isGenerating}>
                <RefreshCw className={`w-3 h-3 mr-1 ${isGenerating ? 'animate-spin' : ''}`} />
                Refine
              </Button>
            </div>
            {scene.effectPreset && scene.effectPreset !== 'none' && (
              <div className="absolute top-2 right-2 px-2 py-1 bg-black/60 backdrop-blur-sm rounded text-[10px] text-purple-300 flex items-center gap-1">
                <Zap className="w-3 h-3" />
                {EFFECT_PRESETS.find(e => e.id === scene.effectPreset)?.label}
              </div>
            )}
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {scene.imageStatus === 'generating' || isGenerating ? (
              <div className="flex flex-col items-center">
                <div className="relative">
                  <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
                  <div className="absolute inset-0 bg-purple-500/20 blur-xl rounded-full" />
                </div>
                <span className="text-[10px] text-purple-400 mt-3 tracking-widest uppercase font-medium">
                  Rendering...
                </span>
              </div>
            ) : scene.imageStatus === 'failed' ? (
              <div className="flex flex-col items-center text-red-400">
                <X className="w-8 h-8 mb-2" />
                <span className="text-[10px] uppercase tracking-wider">Failed</span>
                <span className="text-[9px] text-neutral-500 mt-1 max-w-[80%] text-center">
                  {scene.imageError || 'Generation failed'}
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center opacity-30">
                <ImageIcon className="w-8 h-8 text-neutral-500 mb-2" />
                <span className="text-[10px] font-medium text-neutral-600 tracking-widest uppercase">
                  Pending
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Effects Panel */}
      {showEffects && (
        <div className="p-3 border-b border-neutral-800 bg-neutral-950/50">
          <div className="text-[10px] text-neutral-500 uppercase tracking-wider mb-2">Motion Effect</div>
          <div className="flex flex-wrap gap-1">
            {MOTION_PRESETS.map(effect => (
              <button
                key={effect.id}
                onClick={() => onSelectEffect(effect.id)}
                className={`px-2 py-1 text-[10px] rounded border transition-all ${
                  scene.effectPreset === effect.id
                    ? 'border-purple-500 bg-purple-500/20 text-purple-300'
                    : 'border-neutral-700 text-neutral-400 hover:border-neutral-600'
                }`}
              >
                {effect.icon} {effect.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Scene Info */}
      <div className="p-3 flex-grow bg-neutral-900/50">
        <div className="text-[10px] font-bold text-neutral-500 uppercase mb-1.5 flex items-center gap-1">
          <FileText className="w-3 h-3" /> Scene {index + 1}: {scene.title}
        </div>
        <textarea
          value={scene.imagePrompt}
          onChange={(e) => onUpdatePrompt(e.target.value)}
          placeholder="Image prompt for this scene..."
          className="w-full bg-neutral-950/50 border border-neutral-800 hover:border-neutral-700 rounded-lg p-2.5 text-xs text-neutral-300 placeholder-neutral-600 resize-none focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/30 transition-all leading-relaxed min-h-[70px]"
        />
        {scene.voiceover && (
          <div className="mt-2 p-2 bg-neutral-950/50 rounded border border-neutral-800">
            <div className="text-[9px] text-neutral-500 uppercase tracking-wider mb-1 flex items-center gap-1">
              <Volume2 className="w-3 h-3" /> Voiceover
            </div>
            <p className="text-[11px] text-neutral-400 italic leading-relaxed">
              "{scene.voiceover}"
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export const StoryboardStudio: React.FC<StoryboardStudioProps> = ({
  onImageGenerated,
  theme = DEFAULT_THEME,
}) => {
  const { requireReady } = useProviderReadiness();
  // ─── State ───
  const [activeTab, setActiveTab] = useState<'setup' | 'script' | 'scenes' | 'export'>('setup');
  const [project, setProject] = useState<StoryboardProject>(createEmptyProject('Untitled Project'));
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [isSplittingScenes, setIsSplittingScenes] = useState(false);
  const [isGeneratingImages, setIsGeneratingImages] = useState(false);
  const [currentGeneratingScene, setCurrentGeneratingScene] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRightPanel, setShowRightPanel] = useState(true);
  
  // PhotoViewer
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  
  // Characters
  const [selectedCharacters, setSelectedCharacters] = useState<Character[]>([]);
  const [showCharacterManager, setShowCharacterManager] = useState(false);

  // Local storage persistence
  useEffect(() => {
    const saved = localStorage.getItem('flypic_storyboard_project');
    if (saved) {
      try {
        setProject(JSON.parse(saved));
      } catch (e) {}
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('flypic_storyboard_project', JSON.stringify(project));
  }, [project]);

  // ─── API Calls ───
  const generateScript = async () => {
    if (!project.prompt.trim()) {
      setError('Please enter a story premise');
      return;
    }
    if (!requireReady({ provider: 'openrouter', type: 'text', name: 'Storyboard script' })) return;

    setIsGeneratingScript(true);
    setError(null);

    try {
      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_script',
          prompt: project.prompt,
          platform: project.platform,
          targetDuration: project.targetDuration,
        }),
      });

      const data = await res.json();
      
      if (!res.ok) {
        handleProviderSetupError(data);
        throw new Error(data.error || 'Failed to generate script');
      }

      setProject(prev => ({
        ...prev,
        script: data.script,
        status: 'splitting',
        updatedAt: Date.now(),
      }));
      
      setActiveTab('script');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setIsGeneratingScript(false);
    }
  };

  const splitIntoScenes = async () => {
    if (!project.script?.trim()) {
      setError('No script to split');
      return;
    }
    if (!requireReady({ provider: 'openrouter', type: 'text', name: 'Storyboard scenes' })) return;

    setIsSplittingScenes(true);
    setError(null);

    try {
      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'split_scenes',
          script: project.script,
          platform: project.platform,
          targetDuration: project.targetDuration,
          imageStyle: project.imageStyle,
        }),
      });

      const data = await res.json();
      
      if (!res.ok) {
        handleProviderSetupError(data);
        throw new Error(data.error || 'Failed to split scenes');
      }

      const scenes: StoryboardScene[] = data.scenes.map((s: any, i: number) => ({
        ...s,
        id: generateSceneId(),
        projectId: project.id,
        index: i,
        imageStatus: 'pending' as const,
      }));

      setProject(prev => ({
        ...prev,
        scenes,
        status: 'generating',
        updatedAt: Date.now(),
      }));
      
      setActiveTab('scenes');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setIsSplittingScenes(false);
    }
  };

  const generateSceneImage = async (sceneId: string) => {
    const scene = project.scenes.find(s => s.id === sceneId);
    if (!scene) return;

    setCurrentGeneratingScene(sceneId);
    
    // Update scene status
    setProject(prev => ({
      ...prev,
      scenes: prev.scenes.map(s => 
        s.id === sceneId ? { ...s, imageStatus: 'generating' as const } : s
      ),
    }));

    try {
      // Get previous scene image for consistency
      const sceneIndex = project.scenes.findIndex(s => s.id === sceneId);
      const previousScene = sceneIndex > 0 ? project.scenes[sceneIndex - 1] : null;
      
      // Build reference images array (previous scene + character refs)
      const referenceImages: string[] = [];
      if (previousScene?.imageUrl) {
        referenceImages.push(previousScene.imageUrl);
      }
      
      // Add ALL character reference images
      selectedCharacters.forEach(char => {
        const charImgs = getAllCharacterImageUrls(char);
        charImgs.forEach(url => {
          if (!url.startsWith('data:')) {
            referenceImages.push(url);
          }
        });
      });

      // Build enhanced prompt with character consistency
      const characterPrompt = buildCharacterPrompt(selectedCharacters);
      const enhancedPrompt = characterPrompt
        ? `${scene.imagePrompt}\n\n${characterPrompt}`
        : scene.imagePrompt;

      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_image',
          prompt: enhancedPrompt,
          style: project.imageStyle,
          aspectRatio: project.aspectRatio,
          referenceImages: referenceImages.length > 0 ? referenceImages : undefined,
        }),
      });

      const data = await res.json();
      
      if (!res.ok) {
        handleProviderSetupError(data);
        throw new Error(data.error || 'Failed to generate image');
      }

      // Update scene with image
      setProject(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => 
          s.id === sceneId 
            ? { ...s, imageUrl: data.imageUrl, imageStatus: 'complete' as const } 
            : s
        ),
        updatedAt: Date.now(),
      }));

      // Notify parent
      if (onImageGenerated) {
        onImageGenerated({
          id: `storyboard-${sceneId}`,
          url: data.imageUrl,
          prompt: scene.imagePrompt,
          timestamp: Date.now(),
          type: 'storyboard',
        });
      }
    } catch (e: any) {
      setProject(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => 
          s.id === sceneId 
            ? { ...s, imageStatus: 'failed' as const, imageError: e.message } 
            : s
        ),
      }));
    } finally {
      setCurrentGeneratingScene(null);
    }
  };

  const generateAllImages = async () => {
    setIsGeneratingImages(true);
    setError(null);

    const pendingScenes = project.scenes.filter(s => s.imageStatus !== 'complete');
    
    for (const scene of pendingScenes) {
      await generateSceneImage(scene.id);
      // Small delay between generations
      await new Promise(r => setTimeout(r, 500));
    }

    setIsGeneratingImages(false);
    
    // Update project status
    const allComplete = project.scenes.every(s => s.imageStatus === 'complete');
    setProject(prev => ({
      ...prev,
      status: allComplete ? 'complete' : prev.status,
      completedAt: allComplete ? Date.now() : undefined,
    }));
  };

  // ─── Handlers ───
  const updatePlatform = (platform: Platform) => {
    const preset = PLATFORM_PRESETS[platform];
    setProject(prev => ({
      ...prev,
      platform,
      aspectRatio: preset.aspectRatio,
      targetDuration: preset.defaultDuration,
    }));
  };

  const updateScenePrompt = (sceneId: string, prompt: string) => {
    setProject(prev => ({
      ...prev,
      scenes: prev.scenes.map(s => 
        s.id === sceneId ? { ...s, imagePrompt: prompt } : s
      ),
    }));
  };

  const updateSceneEffect = (sceneId: string, effect: EffectPreset) => {
    setProject(prev => ({
      ...prev,
      scenes: prev.scenes.map(s => 
        s.id === sceneId ? { ...s, effectPreset: effect } : s
      ),
    }));
  };

  const removeScene = (sceneId: string) => {
    setProject(prev => ({
      ...prev,
      scenes: prev.scenes.filter(s => s.id !== sceneId).map((s, i) => ({ ...s, index: i })),
    }));
  };

  const addScene = () => {
    const newScene: StoryboardScene = {
      id: generateSceneId(),
      projectId: project.id,
      index: project.scenes.length,
      title: `Scene ${project.scenes.length + 1}`,
      description: '',
      durationSeconds: 5,
      imagePrompt: '',
      imageStatus: 'pending',
    };
    setProject(prev => ({
      ...prev,
      scenes: [...prev.scenes, newScene],
    }));
  };

  const resetProject = () => {
    if (confirm('Start a new project? Current progress will be lost.')) {
      setProject(createEmptyProject('Untitled Project'));
      setActiveTab('setup');
      setError(null);
    }
  };

  // PhotoViewer images
  const viewerImages: PhotoViewerImage[] = project.scenes
    .filter(s => s.imageUrl)
    .map(s => ({
      url: s.imageUrl!,
      prompt: s.imagePrompt,
    }));

  // ─── Render ───
  return (
    <div className="flex w-full h-full bg-neutral-950">
      {/* Main Content Area */}
      <div className="flex-grow flex flex-col overflow-hidden">
        {/* Header with Tabs */}
        <div className="h-12 bg-neutral-900/80 border-b border-neutral-800 flex items-center justify-between px-4 backdrop-blur-sm">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-500/20">
                <Film className="w-4 h-4 text-white" />
              </div>
              <span className="text-sm font-bold text-white tracking-tight">Storyboard Studio</span>
            </div>
            <div className="h-6 w-px bg-neutral-800" />
            <div className="flex">
              <Tab id="setup" label="Setup" icon={<Settings2 className="w-3.5 h-3.5" />} active={activeTab === 'setup'} onClick={() => setActiveTab('setup')} />
              <Tab id="script" label="Script" icon={<FileText className="w-3.5 h-3.5" />} active={activeTab === 'script'} onClick={() => setActiveTab('script')} />
              <Tab id="scenes" label="Scenes" icon={<Layers className="w-3.5 h-3.5" />} active={activeTab === 'scenes'} onClick={() => setActiveTab('scenes')} />
              <Tab id="export" label="Export" icon={<Download className="w-3.5 h-3.5" />} active={activeTab === 'export'} onClick={() => setActiveTab('export')} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-neutral-400 bg-neutral-800/50 px-2 py-1 rounded">
              {project.scenes.filter(s => s.imageStatus === 'complete').length}/{project.scenes.length} scenes
            </span>
            <button
              onClick={() => setShowRightPanel(!showRightPanel)}
              className="p-2 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
            >
              {showRightPanel ? <PanelRightClose className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="bg-red-900/30 border-b border-red-500/30 px-4 py-2 flex items-center justify-between">
            <span className="text-xs text-red-400">{error}</span>
            <button onClick={() => setError(null)} className="text-red-400 hover:text-red-300">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Tab Content */}
        <div className="flex-grow overflow-y-auto">
          {/* Setup Tab */}
          {activeTab === 'setup' && (
            <div className="p-8 max-w-4xl mx-auto space-y-8">
              {/* Project Name */}
              <div>
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2 block">
                  Project Name
                </label>
                <input
                  type="text"
                  value={project.name}
                  onChange={(e) => setProject(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/30"
                  placeholder="My Awesome Video"
                />
              </div>

              {/* Story Premise */}
              <div>
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2 block flex items-center gap-2">
                  <Lightbulb className="w-3.5 h-3.5 text-yellow-500" />
                  Story Premise
                </label>
                <textarea
                  value={project.prompt}
                  onChange={(e) => setProject(prev => ({ ...prev, prompt: e.target.value }))}
                  placeholder="Describe your video concept in detail. What's the story? Who are the characters? What happens?..."
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/30 h-32 resize-none"
                />
              </div>

              {/* Platform Selection */}
              <div>
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3 block">
                  Platform
                </label>
                <div className="grid grid-cols-5 gap-3">
                  {(Object.keys(PLATFORM_PRESETS) as Platform[]).map(platform => (
                    <PlatformButton
                      key={platform}
                      platform={platform}
                      selected={project.platform === platform}
                      onClick={() => updatePlatform(platform)}
                    />
                  ))}
                </div>
              </div>

              {/* Duration */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
                    Target Duration
                  </label>
                  <span className="text-sm font-mono text-purple-400">{project.targetDuration} min</span>
                </div>
                <input
                  type="range"
                  min={PLATFORM_PRESETS[project.platform].minDuration}
                  max={PLATFORM_PRESETS[project.platform].maxDuration}
                  step={0.5}
                  value={project.targetDuration}
                  onChange={(e) => setProject(prev => ({ ...prev, targetDuration: parseFloat(e.target.value) }))}
                  className="w-full h-2 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
                />
                <p className="text-[10px] text-neutral-500 mt-2">
                  ~{Math.ceil(project.targetDuration * 60 / 5)} scenes at 5 seconds each
                </p>
              </div>

              {/* Image Style */}
              <div>
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3 block">
                  Visual Style
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {IMAGE_STYLES.map(style => (
                    <button
                      key={style.id}
                      onClick={() => setProject(prev => ({ ...prev, imageStyle: style.id }))}
                      className={`flex flex-col items-center gap-1.5 p-3 rounded-lg border transition-all ${
                        project.imageStyle === style.id
                          ? 'border-purple-500 bg-purple-500/20 text-purple-300'
                          : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600'
                      }`}
                    >
                      <span className="text-lg">{style.icon}</span>
                      <span className="text-[10px] font-medium">{style.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Characters */}
              <div>
                <CharacterSelector
                  selectedCharacters={selectedCharacters}
                  onSelect={setSelectedCharacters}
                  maxSelection={5}
                  onOpenManager={() => setShowCharacterManager(true)}
                />
              </div>

              {/* Generate Button */}
              <Button
                onClick={generateScript}
                disabled={!project.prompt.trim() || isGeneratingScript}
                isLoading={isGeneratingScript}
                className="w-full py-4 text-base shadow-xl shadow-purple-500/20"
                size="lg"
                icon={<Wand2 className="w-5 h-5" />}
              >
                {isGeneratingScript ? 'Writing Script...' : 'Generate Script'}
              </Button>
            </div>
          )}

          {/* Script Tab */}
          {activeTab === 'script' && (
            <div className="p-8 max-w-4xl mx-auto space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileText className="w-5 h-5 text-purple-400" />
                  Generated Script
                </h2>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={generateScript}
                    disabled={isGeneratingScript}
                    icon={<RefreshCw className={`w-3.5 h-3.5 ${isGeneratingScript ? 'animate-spin' : ''}`} />}
                  >
                    Regenerate
                  </Button>
                </div>
              </div>

              <textarea
                value={project.script || ''}
                onChange={(e) => setProject(prev => ({ ...prev, script: e.target.value }))}
                placeholder="Your script will appear here after generation. You can also write or edit it manually."
                className="w-full bg-neutral-900 border border-neutral-700 rounded-xl px-4 py-4 text-neutral-200 text-sm focus:outline-none focus:border-purple-500 min-h-[400px] resize-y font-mono leading-relaxed"
              />

              <Button
                onClick={splitIntoScenes}
                disabled={!project.script?.trim() || isSplittingScenes}
                isLoading={isSplittingScenes}
                className="w-full py-3 shadow-lg shadow-purple-500/10"
                icon={<Layers className="w-4 h-4" />}
              >
                {isSplittingScenes ? 'Breaking Into Scenes...' : 'Split Into Scenes'}
              </Button>
            </div>
          )}

          {/* Scenes Tab */}
          {activeTab === 'scenes' && (
            <div className="p-6">
              {/* Toolbar */}
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-white">{project.scenes.length} Scenes</span>
                  <span className="text-xs text-neutral-500">
                    Est. runtime: {project.scenes.reduce((a, s) => a + s.durationSeconds, 0)}s
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={addScene}
                    icon={<Plus className="w-3.5 h-3.5" />}
                  >
                    Add Scene
                  </Button>
                  <Button
                    size="sm"
                    onClick={generateAllImages}
                    disabled={isGeneratingImages || project.scenes.length === 0}
                    isLoading={isGeneratingImages}
                    icon={<Camera className="w-3.5 h-3.5" />}
                  >
                    Generate All Images
                  </Button>
                </div>
              </div>

              {/* Scene Grid */}
              {project.scenes.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
                  {project.scenes.map((scene, index) => (
                    <SceneCard
                      key={scene.id}
                      scene={scene}
                      index={index}
                      onRegenerate={() => generateSceneImage(scene.id)}
                      onRemove={() => removeScene(scene.id)}
                      onUpdatePrompt={(prompt) => updateScenePrompt(scene.id, prompt)}
                      onSelectEffect={(effect) => updateSceneEffect(scene.id, effect)}
                      onView={() => {
                        const imgIndex = project.scenes.filter(s => s.imageUrl).findIndex(s => s.id === scene.id);
                        if (imgIndex >= 0) {
                          setViewerIndex(imgIndex);
                          setViewerOpen(true);
                        }
                      }}
                      isGenerating={currentGeneratingScene === scene.id}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 opacity-40">
                  <Layers className="w-16 h-16 text-neutral-600 mb-4" />
                  <h3 className="text-lg font-medium text-neutral-400">No Scenes Yet</h3>
                  <p className="text-sm text-neutral-500 mt-2 text-center max-w-md">
                    Generate a script first, then split it into scenes to start creating visuals.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Export Tab */}
          {activeTab === 'export' && (
            <div className="p-8 max-w-2xl mx-auto space-y-8">
              <div className="text-center py-8">
                <Video className="w-16 h-16 text-purple-500 mx-auto mb-4" />
                <h2 className="text-xl font-bold text-white mb-2">Export Storyboard</h2>
                <p className="text-neutral-400 text-sm">
                  Download your completed storyboard as images or prepare for video editing.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <button className="p-6 bg-neutral-900 border border-neutral-700 rounded-xl hover:border-purple-500/50 hover:bg-purple-500/5 transition-all text-left group">
                  <Download className="w-8 h-8 text-purple-400 mb-3 group-hover:scale-110 transition-transform" />
                  <h3 className="text-sm font-bold text-white mb-1">Download Images</h3>
                  <p className="text-[11px] text-neutral-500">Get all scene images as a ZIP</p>
                </button>
                
                <button className="p-6 bg-neutral-900 border border-neutral-700 rounded-xl hover:border-purple-500/50 hover:bg-purple-500/5 transition-all text-left group">
                  <FileText className="w-8 h-8 text-purple-400 mb-3 group-hover:scale-110 transition-transform" />
                  <h3 className="text-sm font-bold text-white mb-1">Export Script</h3>
                  <p className="text-[11px] text-neutral-500">Download script as Markdown</p>
                </button>
              </div>

              <div className="bg-neutral-900/50 border border-neutral-800 rounded-xl p-4">
                <h4 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3">Project Summary</h4>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <div className="text-2xl font-bold text-white">{project.scenes.length}</div>
                    <div className="text-[10px] text-neutral-500 uppercase">Scenes</div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-white">
                      {project.scenes.filter(s => s.imageStatus === 'complete').length}
                    </div>
                    <div className="text-[10px] text-neutral-500 uppercase">Complete</div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-white">
                      {project.scenes.reduce((a, s) => a + s.durationSeconds, 0)}s
                    </div>
                    <div className="text-[10px] text-neutral-500 uppercase">Runtime</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Panel - Project Summary */}
      {showRightPanel && (
        <div className="w-72 bg-neutral-900/80 border-l border-neutral-800 flex flex-col backdrop-blur-sm">
          <div className="p-4 border-b border-neutral-800">
            <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
              Project Overview
            </h3>
          </div>
          
          <div className="p-4 space-y-6 overflow-y-auto flex-grow">
            {/* Status */}
            <div>
              <div className="text-[10px] text-neutral-500 uppercase tracking-wider mb-2">Status</div>
              <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium ${
                project.status === 'complete' ? 'bg-green-500/20 text-green-400' :
                project.status === 'failed' ? 'bg-red-500/20 text-red-400' :
                project.status === 'generating' ? 'bg-purple-500/20 text-purple-400' :
                'bg-neutral-800 text-neutral-400'
              }`}>
                {project.status === 'generating' && <Loader2 className="w-3 h-3 animate-spin" />}
                {project.status === 'complete' && <Check className="w-3 h-3" />}
                {project.status.charAt(0).toUpperCase() + project.status.slice(1)}
              </div>
            </div>

            {/* Settings Summary */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-neutral-500 uppercase">Platform</span>
                <span className="text-xs text-neutral-300">
                  {PLATFORM_PRESETS[project.platform].icon} {PLATFORM_PRESETS[project.platform].label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-neutral-500 uppercase">Aspect</span>
                <span className="text-xs text-neutral-300">{project.aspectRatio}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-neutral-500 uppercase">Style</span>
                <span className="text-xs text-neutral-300 capitalize">{project.imageStyle}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-neutral-500 uppercase">Duration</span>
                <span className="text-xs text-neutral-300">{project.targetDuration} min</span>
              </div>
            </div>

            {/* Characters */}
            {selectedCharacters.length > 0 && (
              <div>
                <div className="text-[10px] text-neutral-500 uppercase mb-2">Characters ({selectedCharacters.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCharacters.map(char => {
                    const img = getPrimaryImageUrl(char);
                    return (
                      <div
                        key={char.id}
                        className="w-8 h-8 rounded-full overflow-hidden border-2 border-neutral-700"
                        style={{ borderColor: char.color }}
                        title={char.name}
                      >
                        {img ? (
                          <img src={img} alt={char.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center" style={{ backgroundColor: char.color }}>
                            <Users className="w-3.5 h-3.5 text-white/60" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Progress */}
            {project.scenes.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] text-neutral-500 uppercase">Progress</span>
                  <span className="text-xs text-purple-400">
                    {Math.round((project.scenes.filter(s => s.imageStatus === 'complete').length / project.scenes.length) * 100)}%
                  </span>
                </div>
                <div className="h-2 bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full transition-all duration-500"
                    style={{
                      width: `${(project.scenes.filter(s => s.imageStatus === 'complete').length / project.scenes.length) * 100}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Quick Actions */}
            <div className="space-y-2 pt-4 border-t border-neutral-800">
              <button
                onClick={resetProject}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                New Project
              </button>
              <button className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors">
                <FolderOpen className="w-3.5 h-3.5" />
                Load Project
              </button>
              <button className="w-full flex items-center gap-2 px-3 py-2 text-xs text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors">
                <Save className="w-3.5 h-3.5" />
                Save Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Character Manager Modal */}
      {showCharacterManager && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-neutral-950 border border-neutral-700 rounded-2xl w-full max-w-5xl h-[80vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-neutral-800">
              <h2 className="text-lg font-bold text-white">Character Manager</h2>
              <button
                onClick={() => setShowCharacterManager(false)}
                className="p-2 hover:bg-neutral-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-neutral-400" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <CharacterManager
                mode="select"
                selectedIds={selectedCharacters.map(c => c.id)}
                onSelect={(chars) => {
                  setSelectedCharacters(chars);
                }}
                maxSelection={5}
              />
            </div>
            <div className="p-4 border-t border-neutral-800 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowCharacterManager(false)}>
                Cancel
              </Button>
              <Button onClick={() => setShowCharacterManager(false)}>
                Done ({selectedCharacters.length} selected)
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* PhotoViewer Modal */}
      <PhotoViewer
        images={viewerImages}
        initialIndex={viewerIndex}
        isOpen={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
};

export default StoryboardStudio;
