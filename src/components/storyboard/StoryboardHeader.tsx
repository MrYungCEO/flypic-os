'use client';

import React from 'react';
import {
  Clapperboard,
  Plus,
  RefreshCw,
  Palette,
  Settings,
  Download,
} from 'lucide-react';
import { Button } from '../ui/Button';
import type { StoryboardHook } from '@/hooks/useStoryboard';

interface StoryboardHeaderProps {
  hook: StoryboardHook;
  projectCount: number;
  onRefresh?: () => void;
}

export const StoryboardHeader: React.FC<StoryboardHeaderProps> = ({
  hook,
  projectCount,
  onRefresh,
}) => {
  return (
    <header className="h-14 bg-neutral-900/90 border-b border-neutral-800 backdrop-blur-md flex items-center justify-between px-6 shrink-0 z-30">
      {/* Left Section - Logo & Stats */}
      <div className="flex items-center gap-4">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/30 ring-1 ring-amber-400/20">
            <Clapperboard className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-tight">
              Storyboard Studio
            </h1>
            <p className="text-[10px] text-neutral-500 uppercase tracking-wider">
              AI-Powered Video Creation
            </p>
          </div>
        </div>

        {/* Divider */}
        <div className="h-8 w-px bg-neutral-800" />

        {/* Stats */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-800/50 border border-neutral-700/50">
            <span className="text-xs text-neutral-400">Projects</span>
            <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded">
              {projectCount}
            </span>
          </div>
        </div>
      </div>

      {/* Right Section - Actions */}
      <div className="flex items-center gap-2">
        {/* Preset Builder Button */}
        <Button
          variant="ghost"
          size="sm"
          className="text-neutral-400 hover:text-amber-400 hover:bg-amber-500/10 gap-2"
        >
          <Palette className="w-4 h-4" />
          <span className="hidden sm:inline">Presets</span>
        </Button>

        {/* Refresh Button */}
        {onRefresh && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            className="text-neutral-400 hover:text-white"
          >
            <RefreshCw className="w-4 h-4" />
          </Button>
        )}

        {/* Create New Project */}
        <Button
          onClick={hook.openCreateDialog}
          className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-lg shadow-amber-500/20 gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </Button>
      </div>
    </header>
  );
};

export default StoryboardHeader;
