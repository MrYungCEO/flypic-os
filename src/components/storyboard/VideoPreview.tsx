'use client';

import React, { useMemo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Image as ImageIcon,
  Clock,
} from 'lucide-react';
import { Button } from '../ui/Button';
import {
  StoryboardProject,
  StoryboardScene,
  formatDuration,
  getTotalDuration,
} from '@/types/storyboard';
import type { StoryboardHook } from '@/hooks/useStoryboard';

// ═══════════════════════════════════════════════════════════════
// TIMELINE COMPONENT
// ═══════════════════════════════════════════════════════════════

interface TimelineProps {
  scenes: StoryboardScene[];
  currentIndex: number;
  currentProgress: number;
  onSeek: (index: number) => void;
}

const Timeline: React.FC<TimelineProps> = ({
  scenes,
  currentIndex,
  currentProgress,
  onSeek,
}) => {
  const totalDuration = getTotalDuration(scenes);

  // Calculate cumulative start times
  const sceneStarts = useMemo(() => {
    const starts: number[] = [];
    let elapsed = 0;
    scenes.forEach((scene) => {
      starts.push(elapsed);
      elapsed += scene.durationSeconds;
    });
    return starts;
  }, [scenes]);

  // Calculate current position as percentage
  const currentTime = sceneStarts[currentIndex] + currentProgress;
  const progressPercent = (currentTime / totalDuration) * 100;

  return (
    <div className="relative">
      {/* Timeline Track */}
      <div className="h-12 bg-neutral-900 rounded-lg overflow-hidden flex">
        {scenes.map((scene, index) => {
          const widthPercent = (scene.durationSeconds / totalDuration) * 100;
          const isActive = index === currentIndex;
          const isPast = index < currentIndex;

          return (
            <button
              key={scene.id}
              onClick={() => onSeek(index)}
              className={`
                relative h-full transition-all duration-200 group
                border-r border-neutral-800 last:border-r-0
                ${isActive 
                  ? 'bg-amber-500/20' 
                  : isPast 
                    ? 'bg-amber-500/10' 
                    : 'bg-neutral-900 hover:bg-neutral-800'
                }
              `}
              style={{ width: `${widthPercent}%` }}
            >
              {/* Scene Thumbnail */}
              <div className="absolute inset-0 flex items-center justify-center">
                {scene.imageUrl ? (
                  <img
                    src={scene.imageUrl}
                    alt={scene.title}
                    className="h-full w-full object-cover opacity-30 group-hover:opacity-50 transition-opacity"
                  />
                ) : (
                  <ImageIcon className="w-4 h-4 text-neutral-600" />
                )}
              </div>

              {/* Scene Number */}
              <div className={`
                absolute bottom-1 left-1 text-[9px] font-bold px-1.5 py-0.5 rounded
                ${isActive 
                  ? 'bg-amber-500 text-black' 
                  : 'bg-neutral-800 text-neutral-400'
                }
              `}>
                {index + 1}
              </div>

              {/* Duration Tooltip */}
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 bg-neutral-800 rounded text-[10px] text-white opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
                {scene.title} • {formatDuration(scene.durationSeconds)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Playhead */}
      <div
        className="absolute top-0 bottom-0 w-0.5 bg-amber-500 shadow-lg shadow-amber-500/50 pointer-events-none transition-all duration-100"
        style={{ left: `${progressPercent}%` }}
      >
        <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-amber-500" />
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// VIDEO PREVIEW COMPONENT
// ═══════════════════════════════════════════════════════════════

interface VideoPreviewProps {
  project: StoryboardProject;
  hook: StoryboardHook;
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({ project, hook }) => {
  const {
    state,
    togglePlayback,
    seekToScene,
    toggleMute,
    setVolume,
    stopPlayback,
    startPlayback,
  } = hook;

  const {
    isPlaying,
    playbackSceneIndex,
    playbackProgress,
    playbackMuted,
    playbackVolume,
  } = state;

  const currentScene = project.scenes[playbackSceneIndex];
  const totalDuration = getTotalDuration(project.scenes);

  // Calculate current elapsed time
  const elapsedTime = useMemo(() => {
    let time = 0;
    for (let i = 0; i < playbackSceneIndex; i++) {
      time += project.scenes[i].durationSeconds;
    }
    return time + playbackProgress;
  }, [project.scenes, playbackSceneIndex, playbackProgress]);

  const handlePrevScene = () => {
    const newIndex = Math.max(0, playbackSceneIndex - 1);
    seekToScene(newIndex);
  };

  const handleNextScene = () => {
    const newIndex = Math.min(project.scenes.length - 1, playbackSceneIndex + 1);
    seekToScene(newIndex);
  };

  if (project.scenes.length === 0) {
    return null;
  }

  return (
    <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden mb-6">
      {/* Preview Area */}
      <div className="aspect-video bg-neutral-950 relative flex items-center justify-center">
        {currentScene?.imageUrl ? (
          <img
            src={currentScene.imageUrl}
            alt={currentScene.title}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="flex flex-col items-center text-neutral-600">
            <ImageIcon className="w-16 h-16 mb-3" />
            <span className="text-sm">Scene {playbackSceneIndex + 1}</span>
            <span className="text-xs text-neutral-700">No image generated</span>
          </div>
        )}

        {/* Scene Info Overlay */}
        <div className="absolute top-4 left-4 right-4 flex items-start justify-between">
          <div className="bg-black/60 backdrop-blur-sm rounded-lg px-3 py-2">
            <div className="text-xs text-amber-400 font-medium">
              Scene {playbackSceneIndex + 1} of {project.scenes.length}
            </div>
            <div className="text-sm text-white font-semibold mt-0.5">
              {currentScene?.title || 'Untitled Scene'}
            </div>
          </div>
          
          <div className="bg-black/60 backdrop-blur-sm rounded-lg px-3 py-2">
            <div className="text-xs text-neutral-400">Duration</div>
            <div className="text-sm text-white font-mono">
              {formatDuration(Math.floor(elapsedTime))} / {formatDuration(totalDuration)}
            </div>
          </div>
        </div>

        {/* Voiceover Text (if any) */}
        {currentScene?.voiceover && (
          <div className="absolute bottom-4 left-4 right-4">
            <div className="bg-black/80 backdrop-blur-sm rounded-lg px-4 py-3 text-center">
              <p className="text-sm text-white italic leading-relaxed">
                "{currentScene.voiceover}"
              </p>
            </div>
          </div>
        )}

        {/* Large Play Button (when paused) */}
        {!isPlaying && (
          <button
            onClick={togglePlayback}
            className="absolute inset-0 flex items-center justify-center bg-black/40 hover:bg-black/50 transition-colors group"
          >
            <div className="w-20 h-20 rounded-full bg-amber-500/90 flex items-center justify-center shadow-2xl shadow-amber-500/30 group-hover:scale-110 transition-transform">
              <Play className="w-8 h-8 text-black ml-1" />
            </div>
          </button>
        )}
      </div>

      {/* Timeline */}
      <div className="p-4 border-t border-neutral-800 bg-neutral-900/80">
        <Timeline
          scenes={project.scenes}
          currentIndex={playbackSceneIndex}
          currentProgress={playbackProgress}
          onSeek={seekToScene}
        />
      </div>

      {/* Controls */}
      <div className="px-4 pb-4 flex items-center justify-between">
        {/* Left Controls */}
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handlePrevScene}
            disabled={playbackSceneIndex === 0}
            className="text-neutral-400 hover:text-white disabled:opacity-30"
          >
            <SkipBack className="w-4 h-4" />
          </Button>

          <Button
            onClick={togglePlayback}
            className={`
              w-10 h-10 rounded-full flex items-center justify-center
              ${isPlaying 
                ? 'bg-amber-500 text-black hover:bg-amber-400' 
                : 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 border border-amber-500/30'
              }
            `}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" />
            )}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleNextScene}
            disabled={playbackSceneIndex === project.scenes.length - 1}
            className="text-neutral-400 hover:text-white disabled:opacity-30"
          >
            <SkipForward className="w-4 h-4" />
          </Button>
        </div>

        {/* Center - Time Display */}
        <div className="flex items-center gap-2 text-xs text-neutral-400">
          <Clock className="w-3.5 h-3.5" />
          <span className="font-mono">
            {formatDuration(Math.floor(elapsedTime))} / {formatDuration(totalDuration)}
          </span>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-3">
          {/* Volume */}
          <div className="flex items-center gap-2">
            <button
              onClick={toggleMute}
              className="text-neutral-400 hover:text-white transition-colors"
            >
              {playbackMuted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={playbackMuted ? 0 : playbackVolume * 100}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              className="w-20 h-1 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
          </div>

          {/* Fullscreen */}
          <Button
            variant="ghost"
            size="sm"
            className="text-neutral-400 hover:text-white"
          >
            <Maximize2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default VideoPreview;
