'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Layers,
  Plus,
  RefreshCw,
  Camera,
  Mic,
  Wand2,
  Grid3X3,
  LayoutGrid,
  List,
  Play,
  Pause,
  Volume2,
  VolumeX,
  SkipForward,
  SkipBack,
  Sparkles,
  CheckCircle,
  Clock,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { SceneCard } from './SceneCard';
import {
  StoryboardProject,
  EffectPreset,
  formatDuration,
} from '@/types/storyboard';
import type { StoryboardHook } from '@/hooks/useStoryboard';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

type ViewMode = 'grid' | 'compact' | 'list';

interface SceneGridProps {
  project: StoryboardProject;
  hook: StoryboardHook;
  onGenerateImage: (sceneId: string) => void;
  onGenerateAllImages: () => void;
  onGenerateVoiceovers: () => void;
  isGeneratingImages: boolean;
  isGeneratingVoiceovers: boolean;
}

// ═══════════════════════════════════════════════════════════════
// STATS CARD COMPONENT
// ═══════════════════════════════════════════════════════════════

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  subValue?: string;
  color?: 'amber' | 'green' | 'red' | 'purple' | 'blue';
  pulse?: boolean;
}

const StatCard: React.FC<StatCardProps> = ({ 
  icon, 
  label, 
  value, 
  subValue, 
  color = 'amber',
  pulse = false,
}) => {
  const colorClasses = {
    amber: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    green: 'text-green-400 bg-green-500/10 border-green-500/20',
    red: 'text-red-400 bg-red-500/10 border-red-500/20',
    purple: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
    blue: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
  };

  return (
    <div className={`
      flex items-center gap-3 px-4 py-3 rounded-xl border backdrop-blur-sm
      ${colorClasses[color]}
      ${pulse ? 'animate-pulse' : ''}
    `}>
      <div className="shrink-0">{icon}</div>
      <div>
        <div className="text-[10px] uppercase tracking-wider opacity-70">{label}</div>
        <div className="text-sm font-bold">{value}</div>
        {subValue && <div className="text-[10px] opacity-50">{subValue}</div>}
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// SCENE GRID COMPONENT
// ═══════════════════════════════════════════════════════════════

export const SceneGrid: React.FC<SceneGridProps> = ({
  project,
  hook,
  onGenerateImage,
  onGenerateAllImages,
  onGenerateVoiceovers,
  isGeneratingImages,
  isGeneratingVoiceovers,
}) => {
  const { state, addScene, updateScene, removeScene, updateSceneEffect, openSceneEditor, openImagePreview } = hook;
  const { generatingSceneIds, playbackSceneIndex, isPlaying } = state;
  
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [hoveredSceneIndex, setHoveredSceneIndex] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Stats
  const totalScenes = project.scenes.length;
  const pendingScenes = project.scenes.filter(s => s.imageStatus === 'pending').length;
  const completedScenes = project.scenes.filter(s => s.imageStatus === 'complete').length;
  const failedScenes = project.scenes.filter(s => s.imageStatus === 'failed').length;
  const generatingCount = project.scenes.filter(s => s.imageStatus === 'generating' || generatingSceneIds.has(s.id)).length;
  const totalDuration = project.scenes.reduce((sum, s) => sum + s.durationSeconds, 0);
  const scenesWithVoiceover = project.scenes.filter(s => s.voiceover && !s.audioUrl).length;

  // Play audio preview
  const playSceneAudio = (sceneId: string) => {
    const scene = project.scenes.find(s => s.id === sceneId);
    if (!scene?.audioUrl) return;
    
    if (audioRef.current) {
      audioRef.current.pause();
    }
    
    audioRef.current = new Audio(scene.audioUrl);
    audioRef.current.play();
  };

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  // Empty State
  if (project.scenes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-amber-500/20 to-amber-600/10 flex items-center justify-center mb-6 border border-amber-500/20">
          <Layers className="w-12 h-12 text-amber-500/70" />
        </div>
        <h3 className="text-xl font-bold text-white mb-2">No Scenes Yet</h3>
        <p className="text-sm text-neutral-500 max-w-md text-center mb-6">
          Generate a script and split it into scenes, or add scenes manually to start creating your storyboard.
        </p>
        <Button
          onClick={() => addScene(project.id)}
          variant="secondary"
          className="gap-2 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-400"
        >
          <Plus className="w-4 h-4" />
          Add Scene Manually
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
        <StatCard
          icon={<Layers className="w-5 h-5" />}
          label="Total Scenes"
          value={totalScenes}
          color="amber"
        />
        <StatCard
          icon={<CheckCircle className="w-5 h-5" />}
          label="Completed"
          value={completedScenes}
          subValue={`${Math.round((completedScenes / totalScenes) * 100)}%`}
          color="green"
        />
        {generatingCount > 0 ? (
          <StatCard
            icon={<Loader2 className="w-5 h-5 animate-spin" />}
            label="Generating"
            value={generatingCount}
            color="amber"
            pulse
          />
        ) : pendingScenes > 0 ? (
          <StatCard
            icon={<Clock className="w-5 h-5" />}
            label="Pending"
            value={pendingScenes}
            color="blue"
          />
        ) : null}
        {failedScenes > 0 && (
          <StatCard
            icon={<AlertCircle className="w-5 h-5" />}
            label="Failed"
            value={failedScenes}
            color="red"
          />
        )}
        <StatCard
          icon={<Clock className="w-5 h-5" />}
          label="Runtime"
          value={formatDuration(totalDuration)}
          color="purple"
        />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-neutral-900/50 rounded-xl border border-neutral-800">
        <div className="flex items-center gap-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-400" />
            Scene Grid
          </h3>
          
          {/* View Mode Toggle */}
          <div className="flex items-center gap-1 p-1 bg-neutral-800/50 rounded-lg">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded transition-all ${
                viewMode === 'grid' 
                  ? 'bg-amber-500/20 text-amber-400' 
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Grid view"
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('compact')}
              className={`p-1.5 rounded transition-all ${
                viewMode === 'compact' 
                  ? 'bg-amber-500/20 text-amber-400' 
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Compact view"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded transition-all ${
                viewMode === 'list' 
                  ? 'bg-amber-500/20 text-amber-400' 
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="List view"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => addScene(project.id)}
            className="text-neutral-400 hover:text-white gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Scene
          </Button>

          {pendingScenes > 0 && (
            <Button
              size="sm"
              onClick={onGenerateAllImages}
              disabled={isGeneratingImages}
              className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-medium gap-2 shadow-lg shadow-amber-500/20"
            >
              {isGeneratingImages ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              Generate {pendingScenes} Image{pendingScenes > 1 ? 's' : ''}
            </Button>
          )}

          {scenesWithVoiceover > 0 && (
            <Button
              size="sm"
              onClick={onGenerateVoiceovers}
              disabled={isGeneratingVoiceovers}
              className="bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-400 hover:to-purple-500 text-white font-medium gap-2 shadow-lg shadow-purple-500/20"
            >
              {isGeneratingVoiceovers ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Mic className="w-3.5 h-3.5" />
              )}
              Generate {scenesWithVoiceover} Voiceover{scenesWithVoiceover > 1 ? 's' : ''}
            </Button>
          )}
          
          {completedScenes === totalScenes && totalScenes > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-green-500/10 border border-green-500/30 rounded-lg text-green-400 text-xs font-medium">
              <CheckCircle className="w-3.5 h-3.5" />
              All images ready
            </div>
          )}
        </div>
      </div>

      {/* Generation Progress Banner */}
      {isGeneratingImages && (
        <div className="p-4 bg-gradient-to-r from-amber-500/10 via-amber-600/10 to-amber-500/10 border border-amber-500/30 rounded-xl">
          <div className="flex items-center gap-4">
            <div className="shrink-0">
              <div className="w-12 h-12 rounded-full bg-amber-500/20 flex items-center justify-center">
                <Wand2 className="w-6 h-6 text-amber-400 animate-pulse" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-amber-300">
                  Generating images...
                </span>
                <span className="text-xs text-amber-400/70">
                  {completedScenes}/{totalScenes} complete
                </span>
              </div>
              <div className="h-2 bg-amber-500/20 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-amber-400 to-amber-500 rounded-full transition-all duration-500"
                  style={{ width: `${(completedScenes / totalScenes) * 100}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scene Grid */}
      <div className={`
        ${viewMode === 'grid' 
          ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-5' 
          : viewMode === 'compact'
            ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3'
            : 'flex flex-col gap-3'
        }
      `}>
        {project.scenes.map((scene, index) => (
          <div
            key={scene.id}
            onMouseEnter={() => setHoveredSceneIndex(index)}
            onMouseLeave={() => setHoveredSceneIndex(null)}
          >
            {viewMode === 'list' ? (
              // List view - compact horizontal
              <div 
                className={`
                  flex items-center gap-4 p-3 bg-neutral-900/80 rounded-xl border transition-all
                  ${isPlaying && playbackSceneIndex === index 
                    ? 'border-amber-500/50 ring-2 ring-amber-500/20' 
                    : 'border-neutral-800 hover:border-neutral-700'
                  }
                `}
              >
                {/* Thumbnail */}
                <div className="shrink-0 w-32 aspect-video rounded-lg overflow-hidden bg-neutral-950 relative">
                  {scene.imageUrl ? (
                    <img 
                      src={scene.imageUrl} 
                      alt={scene.title}
                      className="w-full h-full object-cover"
                    />
                  ) : scene.imageStatus === 'generating' || generatingSceneIds.has(scene.id) ? (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                    </div>
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Camera className="w-6 h-6 text-neutral-600" />
                    </div>
                  )}
                </div>
                
                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-bold text-amber-400">
                      #{String(scene.index + 1).padStart(2, '0')}
                    </span>
                    <span className="text-sm font-medium text-white truncate">
                      {scene.title || `Scene ${scene.index + 1}`}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 line-clamp-1">
                    {scene.imagePrompt || 'No prompt'}
                  </p>
                </div>
                
                {/* Duration & Status */}
                <div className="shrink-0 flex items-center gap-3">
                  <span className="text-xs text-neutral-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatDuration(scene.durationSeconds)}
                  </span>
                  
                  {scene.imageStatus === 'complete' ? (
                    <CheckCircle className="w-4 h-4 text-green-400" />
                  ) : scene.imageStatus === 'generating' || generatingSceneIds.has(scene.id) ? (
                    <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />
                  ) : scene.imageStatus === 'failed' ? (
                    <AlertCircle className="w-4 h-4 text-red-400" />
                  ) : (
                    <Clock className="w-4 h-4 text-neutral-600" />
                  )}
                  
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openSceneEditor(scene.id)}
                    className="text-neutral-400 hover:text-white"
                  >
                    Edit
                  </Button>
                </div>
              </div>
            ) : (
              // Grid/Compact view
              <SceneCard
                scene={scene}
                isGenerating={generatingSceneIds.has(scene.id)}
                isActive={isPlaying && playbackSceneIndex === index}
                isHovered={hoveredSceneIndex === index}
                isPlaying={isPlaying && playbackSceneIndex === index}
                onRegenerate={() => onGenerateImage(scene.id)}
                onRemove={() => removeScene(project.id, scene.id)}
                onUpdatePrompt={(prompt) => updateScene(project.id, scene.id, { imagePrompt: prompt })}
                onSelectEffect={(effect) => updateSceneEffect(project.id, scene.id, effect)}
                onView={() => scene.imageUrl && openImagePreview(scene.id, scene.imageUrl)}
                onEdit={() => openSceneEditor(scene.id)}
                onPlayAudio={() => playSceneAudio(scene.id)}
              />
            )}
          </div>
        ))}
      </div>

      {/* Quick Actions Footer */}
      <div className="flex items-center justify-center gap-3 pt-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => addScene(project.id)}
          className="text-neutral-500 hover:text-amber-400 gap-2"
        >
          <Plus className="w-4 h-4" />
          Add Another Scene
        </Button>
        
        {project.scenes.length > 0 && (
          <>
            <span className="text-neutral-700">•</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const effects: EffectPreset[] = ['ken-burns', 'dramatic-push', 'parallax', 'punch-zoom', 'slow-drift'];
                project.scenes.forEach(scene => {
                  const randomEffect = effects[Math.floor(Math.random() * effects.length)];
                  updateSceneEffect(project.id, scene.id, randomEffect);
                });
              }}
              className="text-neutral-500 hover:text-purple-400 gap-2"
            >
              <Sparkles className="w-4 h-4" />
              Randomize Effects
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default SceneGrid;
