'use client';

import React, { useState, useEffect } from 'react';
import {
  GripVertical,
  Clock,
  RefreshCw,
  Trash2,
  Eye,
  Edit3,
  Sparkles,
  Volume2,
  Image as ImageIcon,
  AlertCircle,
  Zap,
  Loader2,
  FileText,
  Play,
  Pause,
  Wand2,
} from 'lucide-react';
import { Button } from '../ui/Button';
import {
  StoryboardScene,
  EffectPreset,
  EFFECT_PRESETS,
  MOTION_PRESETS,
  formatDuration,
} from '@/types/storyboard';

// ═══════════════════════════════════════════════════════════════
// ANIMATIONS CSS (injected once)
// ═══════════════════════════════════════════════════════════════

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;
  
  const style = document.createElement('style');
  style.textContent = `
    /* Generation Animations */
    @keyframes sb-pulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.1); opacity: 0.8; }
    }
    
    @keyframes sb-ring-expand {
      0% { transform: scale(0.8); opacity: 1; }
      100% { transform: scale(2); opacity: 0; }
    }
    
    @keyframes sb-shimmer {
      0% { background-position: -200% 0; }
      100% { background-position: 200% 0; }
    }
    
    @keyframes sb-glow {
      0%, 100% { box-shadow: 0 0 20px rgba(234, 179, 8, 0.3); }
      50% { box-shadow: 0 0 40px rgba(234, 179, 8, 0.6); }
    }
    
    @keyframes sb-float {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-5px); }
    }
    
    @keyframes sb-spin-slow {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    
    @keyframes sb-gradient-shift {
      0% { background-position: 0% 50%; }
      50% { background-position: 100% 50%; }
      100% { background-position: 0% 50%; }
    }
    
    .sb-gen-animation {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    
    .sb-gen-pulse {
      position: absolute;
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: linear-gradient(135deg, rgba(234, 179, 8, 0.4), rgba(251, 191, 36, 0.2));
      animation: sb-pulse 2s ease-in-out infinite;
    }
    
    .sb-gen-ring {
      position: absolute;
      width: 80px;
      height: 80px;
      border-radius: 50%;
      border: 2px solid rgba(234, 179, 8, 0.5);
      animation: sb-ring-expand 1.5s ease-out infinite;
    }
    
    .sb-gen-ring-2 {
      animation-delay: 0.5s;
    }
    
    .sb-gen-ring-3 {
      animation-delay: 1s;
    }
    
    .sb-gen-icon {
      position: relative;
      z-index: 10;
      animation: sb-float 2s ease-in-out infinite;
    }
    
    .sb-generating-card {
      animation: sb-glow 2s ease-in-out infinite;
    }
    
    .sb-shimmer-overlay {
      position: absolute;
      inset: 0;
      background: linear-gradient(
        90deg,
        transparent,
        rgba(234, 179, 8, 0.1),
        transparent
      );
      background-size: 200% 100%;
      animation: sb-shimmer 2s linear infinite;
    }
    
    .sb-progress-bar {
      height: 3px;
      background: rgba(234, 179, 8, 0.2);
      border-radius: 2px;
      overflow: hidden;
    }
    
    .sb-progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #eab308, #fbbf24);
      background-size: 200% 100%;
      animation: sb-gradient-shift 2s ease infinite;
      transition: width 0.3s ease;
    }
    
    .sb-card-highlight {
      position: absolute;
      inset: -1px;
      border-radius: inherit;
      background: linear-gradient(135deg, rgba(234, 179, 8, 0.3), transparent, rgba(234, 179, 8, 0.3));
      background-size: 200% 200%;
      animation: sb-gradient-shift 3s ease infinite;
      z-index: -1;
    }
    
    .sb-scene-card-enter {
      animation: sb-card-enter 0.3s ease-out;
    }
    
    @keyframes sb-card-enter {
      from {
        opacity: 0;
        transform: translateY(20px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
    
    .sb-hover-glow:hover {
      box-shadow: 0 0 30px rgba(234, 179, 8, 0.15);
    }
    
    .sb-audio-wave {
      display: flex;
      align-items: center;
      gap: 2px;
      height: 16px;
    }
    
    .sb-audio-bar {
      width: 3px;
      background: #a855f7;
      border-radius: 2px;
      animation: sb-audio-bounce 0.5s ease-in-out infinite alternate;
    }
    
    .sb-audio-bar:nth-child(1) { height: 40%; animation-delay: 0s; }
    .sb-audio-bar:nth-child(2) { height: 70%; animation-delay: 0.1s; }
    .sb-audio-bar:nth-child(3) { height: 50%; animation-delay: 0.2s; }
    .sb-audio-bar:nth-child(4) { height: 80%; animation-delay: 0.15s; }
    .sb-audio-bar:nth-child(5) { height: 60%; animation-delay: 0.25s; }
    
    @keyframes sb-audio-bounce {
      to { height: 100%; }
    }
  `;
  document.head.appendChild(style);
}

// ═══════════════════════════════════════════════════════════════
// SCENE CARD COMPONENT
// ═══════════════════════════════════════════════════════════════

interface SceneCardProps {
  scene: StoryboardScene;
  isGenerating: boolean;
  isActive?: boolean;
  isHovered?: boolean;
  isPlaying?: boolean;
  generationProgress?: number;
  onRegenerate: () => void;
  onRemove: () => void;
  onUpdatePrompt: (prompt: string) => void;
  onSelectEffect: (effect: EffectPreset) => void;
  onView: () => void;
  onEdit: () => void;
  onPlayAudio?: () => void;
}

export const SceneCard: React.FC<SceneCardProps> = ({
  scene,
  isGenerating,
  isActive = false,
  isHovered = false,
  isPlaying = false,
  generationProgress,
  onRegenerate,
  onRemove,
  onUpdatePrompt,
  onSelectEffect,
  onView,
  onEdit,
  onPlayAudio,
}) => {
  const [showEffects, setShowEffects] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [localProgress, setLocalProgress] = useState(0);
  
  const effectInfo = EFFECT_PRESETS.find(e => e.id === scene.effectPreset);
  const isLoading = scene.imageStatus === 'generating' || isGenerating;

  // Inject animations CSS
  useEffect(() => {
    injectStyles();
  }, []);

  // Simulate progress animation when generating
  useEffect(() => {
    if (isLoading && generationProgress === undefined) {
      const interval = setInterval(() => {
        setLocalProgress(prev => {
          if (prev >= 90) return 90;
          return prev + Math.random() * 5;
        });
      }, 500);
      return () => clearInterval(interval);
    } else if (!isLoading) {
      setLocalProgress(0);
    }
  }, [isLoading, generationProgress]);

  const progress = generationProgress ?? localProgress;

  return (
    <div
      className={`
        sb-scene-card-enter sb-hover-glow
        bg-neutral-900/80 group rounded-xl border shadow-xl backdrop-blur-sm
        transition-all duration-300 flex flex-col overflow-hidden relative
        ${isActive 
          ? 'border-amber-500/60 ring-2 ring-amber-500/30 scale-[1.02]' 
          : isHovered 
            ? 'border-amber-500/40 shadow-amber-500/10' 
            : 'border-neutral-800 hover:border-neutral-700'
        }
        ${isLoading ? 'sb-generating-card' : ''}
      `}
    >
      {/* Highlight border for active/generating */}
      {(isActive || isLoading) && (
        <div className="sb-card-highlight" />
      )}

      {/* Header */}
      <div className="h-11 px-3 border-b border-neutral-800 flex justify-between items-center bg-neutral-950/60">
        <div className="flex items-center gap-2">
          <GripVertical className="w-3 h-3 text-neutral-600 cursor-grab active:cursor-grabbing hover:text-neutral-400 transition-colors" />
          <span className={`
            text-[11px] font-bold px-2 py-0.5 rounded transition-all
            ${isActive 
              ? 'text-amber-300 bg-amber-500/30 ring-1 ring-amber-500/50' 
              : 'text-amber-400 bg-amber-500/20'
            }
          `}>
            #{String(scene.index + 1).padStart(2, '0')}
          </span>
          <span className="text-[10px] text-neutral-500 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {formatDuration(scene.durationSeconds)}
          </span>
          {/* Audio indicator */}
          {scene.audioUrl && (
            <button 
              onClick={onPlayAudio}
              className="text-purple-400 hover:text-purple-300 transition-colors"
              title="Play voiceover"
            >
              <Volume2 className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowEffects(!showEffects)}
            className={`
              p-1.5 rounded transition-all
              ${showEffects 
                ? 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30' 
                : 'text-neutral-400 hover:text-amber-400 hover:bg-neutral-800'
              }
            `}
            title="Effects"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onEdit}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white transition-colors"
            title="Edit Scene"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onRegenerate}
            disabled={isLoading}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-400 hover:text-amber-400 disabled:opacity-30 transition-colors"
            title="Regenerate"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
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
              className={`
                w-full h-full object-cover transition-all duration-700 
                group-hover/image:scale-105
                ${imageLoaded ? 'opacity-100' : 'opacity-0'}
              `}
              alt={scene.title}
              onLoad={() => setImageLoaded(true)}
            />
            {!imageLoaded && (
              <div className="absolute inset-0 bg-neutral-900 animate-pulse" />
            )}
            
            {/* Hover Overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover/image:opacity-100 transition-all duration-300 flex items-end justify-center pb-4 gap-2">
              <Button 
                size="sm" 
                variant="secondary" 
                onClick={onView}
                className="backdrop-blur-sm bg-white/10 hover:bg-white/20 border-white/20"
              >
                <Eye className="w-3 h-3 mr-1" /> View
              </Button>
              <Button 
                size="sm" 
                onClick={onRegenerate} 
                disabled={isLoading}
                className="backdrop-blur-sm bg-amber-500/80 hover:bg-amber-500 text-black"
              >
                <RefreshCw className={`w-3 h-3 mr-1 ${isLoading ? 'animate-spin' : ''}`} />
                Refine
              </Button>
            </div>
            
            {/* Effect Badge */}
            {effectInfo && effectInfo.id !== 'none' && (
              <div className="absolute top-2 right-2 px-2 py-1 bg-black/70 backdrop-blur-sm rounded-lg text-[10px] text-amber-300 flex items-center gap-1 border border-amber-500/20">
                <Zap className="w-3 h-3" />
                {effectInfo.label}
              </div>
            )}
            
            {/* Playback indicator */}
            {isPlaying && (
              <div className="absolute top-2 left-2 px-2 py-1 bg-green-500/90 backdrop-blur-sm rounded-lg text-[10px] text-white flex items-center gap-1">
                <Play className="w-3 h-3 fill-current" />
                Playing
              </div>
            )}
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {isLoading ? (
              <>
                {/* Shimmer overlay */}
                <div className="sb-shimmer-overlay" />
                
                {/* Generation animation */}
                <div className="sb-gen-animation">
                  <div className="sb-gen-pulse" />
                  <div className="sb-gen-ring" />
                  <div className="sb-gen-ring sb-gen-ring-2" />
                  <div className="sb-gen-ring sb-gen-ring-3" />
                  <span className="sb-gen-icon">
                    <Wand2 className="w-10 h-10 text-amber-400" />
                  </span>
                </div>
                
                <span className="text-xs text-amber-400 mt-6 tracking-widest uppercase font-medium animate-pulse">
                  Generating...
                </span>
                
                {/* Progress bar */}
                <div className="w-32 mt-3">
                  <div className="sb-progress-bar">
                    <div 
                      className="sb-progress-fill" 
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-amber-500/60 text-center mt-1">
                    {Math.round(progress)}%
                  </div>
                </div>
              </>
            ) : scene.imageStatus === 'failed' ? (
              <div className="flex flex-col items-center text-red-400">
                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mb-3 border border-red-500/20">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <span className="text-xs uppercase tracking-wider font-medium">Failed</span>
                <span className="text-[10px] text-neutral-500 mt-1 max-w-[80%] text-center px-4 line-clamp-2">
                  {scene.imageError || 'Generation failed'}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onRegenerate}
                  className="mt-4 bg-red-500/10 hover:bg-red-500/20 border-red-500/30 text-red-400"
                >
                  <RefreshCw className="w-3 h-3 mr-1" /> Retry
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center opacity-60 hover:opacity-80 transition-opacity cursor-pointer" onClick={onRegenerate}>
                <div className="w-16 h-16 rounded-full bg-neutral-800/50 flex items-center justify-center mb-3 border border-neutral-700/50 group-hover:border-amber-500/30 transition-colors">
                  <ImageIcon className="w-8 h-8 text-neutral-500" />
                </div>
                <span className="text-xs font-medium text-neutral-500 tracking-widest uppercase">
                  Pending
                </span>
                <span className="text-[10px] text-neutral-600 mt-1">
                  Click to generate
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Effects Panel */}
      {showEffects && (
        <div className="p-3 border-b border-neutral-800 bg-neutral-950/50 animate-in slide-in-from-top-2 duration-200">
          <div className="text-[10px] text-neutral-500 uppercase tracking-wider mb-2 flex items-center gap-1">
            <Sparkles className="w-3 h-3" />
            Motion Effect
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => onSelectEffect('none')}
              className={`
                px-2.5 py-1.5 text-[10px] rounded-lg border transition-all
                ${!scene.effectPreset || scene.effectPreset === 'none'
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30'
                  : 'border-neutral-700 text-neutral-400 hover:border-neutral-600 hover:bg-neutral-800/50'
                }
              `}
            >
              None
            </button>
            {MOTION_PRESETS.map(effect => (
              <button
                key={effect.id}
                onClick={() => onSelectEffect(effect.id)}
                className={`
                  px-2.5 py-1.5 text-[10px] rounded-lg border transition-all flex items-center gap-1
                  ${scene.effectPreset === effect.id
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30'
                    : 'border-neutral-700 text-neutral-400 hover:border-neutral-600 hover:bg-neutral-800/50'
                  }
                `}
                title={effect.description}
              >
                <span>{effect.icon}</span>
                {effect.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Scene Info */}
      <div className="p-3 flex-grow bg-neutral-900/50">
        <div className="text-[10px] font-bold text-neutral-500 uppercase mb-1.5 flex items-center gap-1.5">
          <FileText className="w-3 h-3" />
          {scene.title || `Scene ${scene.index + 1}`}
        </div>
        <textarea
          value={scene.imagePrompt}
          onChange={(e) => onUpdatePrompt(e.target.value)}
          placeholder="Image prompt for this scene..."
          className="w-full bg-neutral-950/50 border border-neutral-800 hover:border-neutral-700 rounded-lg p-2.5 text-xs text-neutral-300 placeholder-neutral-600 resize-none focus:outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/30 transition-all leading-relaxed min-h-[70px] custom-scrollbar"
        />
        {scene.voiceover && (
          <div className="mt-2 p-2.5 bg-neutral-950/50 rounded-lg border border-neutral-800 hover:border-purple-500/30 transition-colors group/vo">
            <div className="text-[9px] text-purple-400/70 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Volume2 className="w-3 h-3" /> 
              Voiceover
              {scene.audioUrl && (
                <span className="ml-auto text-green-400/70 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
                  Generated
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-400 italic leading-relaxed line-clamp-2 group-hover/vo:line-clamp-none transition-all">
              "{scene.voiceover}"
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default SceneCard;
