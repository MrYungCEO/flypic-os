'use client';

import React from 'react';
import {
  FolderOpen,
  Plus,
  Clock,
  Layers,
  Users,
  Trash2,
  MoreHorizontal,
  CheckCircle,
  AlertCircle,
  Loader2,
  Tv,
  Smartphone,
  Square,
  Instagram,
  Settings,
} from 'lucide-react';
import { Button } from '../ui/Button';
import {
  StoryboardProject,
  Platform,
  getStatusColor,
  getStatusLabel,
} from '@/types/storyboard';
import type { StoryboardHook } from '@/hooks/useStoryboard';

// ═══════════════════════════════════════════════════════════════
// PLATFORM ICONS (SVG-based, no emojis)
// ═══════════════════════════════════════════════════════════════

const PlatformIcon: React.FC<{ platform: Platform; className?: string }> = ({
  platform,
  className = 'w-4 h-4',
}) => {
  switch (platform) {
    case 'youtube':
      return <Tv className={className} />;
    case 'tiktok':
    case 'shorts':
      return <Smartphone className={className} />;
    case 'instagram':
      return <Instagram className={className} />;
    default:
      return <Settings className={className} />;
  }
};

// ═══════════════════════════════════════════════════════════════
// PROJECT CARD
// ═══════════════════════════════════════════════════════════════

interface ProjectCardProps {
  project: StoryboardProject;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}

const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  isSelected,
  onSelect,
  onDelete,
}) => {
  const statusColor = getStatusColor(project.status);
  const isGenerating = project.status === 'generating' || project.status === 'scripting' || project.status === 'splitting';

  return (
    <div
      onClick={onSelect}
      className={`
        group relative p-3 rounded-xl cursor-pointer transition-all duration-200
        border backdrop-blur-sm
        ${isSelected
          ? 'bg-amber-500/10 border-amber-500/50 shadow-lg shadow-amber-500/10'
          : 'bg-neutral-900/50 border-neutral-800 hover:border-neutral-700 hover:bg-neutral-800/50'
        }
      `}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          {/* Platform Icon */}
          <div className={`
            w-8 h-8 rounded-lg flex items-center justify-center shrink-0
            ${isSelected ? 'bg-amber-500/20 text-amber-400' : 'bg-neutral-800 text-neutral-400'}
          `}>
            <PlatformIcon platform={project.platform} className="w-4 h-4" />
          </div>
          
          {/* Project Name */}
          <div className="min-w-0">
            <h3 className="text-sm font-medium text-white truncate">
              {project.name || 'Untitled'}
            </h3>
            <p className="text-[10px] text-neutral-500 truncate">
              {project.targetDuration}min • {project.aspectRatio}
            </p>
          </div>
        </div>

        {/* Delete Button (shown on hover) */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-500/20 text-neutral-500 hover:text-red-400 transition-all"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Status Badge */}
      <div className="flex items-center justify-between">
        <div
          className="flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-medium"
          style={{
            backgroundColor: `${statusColor}15`,
            color: statusColor,
          }}
        >
          {isGenerating ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : project.status === 'complete' ? (
            <CheckCircle className="w-3 h-3" />
          ) : project.status === 'failed' ? (
            <AlertCircle className="w-3 h-3" />
          ) : (
            <Clock className="w-3 h-3" />
          )}
          <span>{getStatusLabel(project.status)}</span>
        </div>

        {/* Scene Count */}
        <div className="flex items-center gap-2 text-[10px] text-neutral-500">
          <span className="flex items-center gap-1">
            <Layers className="w-3 h-3" />
            {project.scenes.length}
          </span>
          <span className="flex items-center gap-1">
            <Users className="w-3 h-3" />
            {project.characters.length}
          </span>
        </div>
      </div>

      {/* Progress Bar (when generating) */}
      {isGenerating && project.progress > 0 && (
        <div className="mt-2">
          <div className="h-1 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all duration-300"
              style={{ width: `${project.progress}%` }}
            />
          </div>
          <p className="text-[10px] text-amber-400 mt-1">{project.progress}%</p>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// SIDEBAR COMPONENT
// ═══════════════════════════════════════════════════════════════

interface ProjectSidebarProps {
  hook: StoryboardHook;
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({ hook }) => {
  const { state, selectProject, deleteProject, openCreateDialog } = hook;
  const { projects, selectedProjectId, isLoading } = state;

  return (
    <aside className="w-72 bg-neutral-950/80 border-r border-neutral-800 flex flex-col shrink-0 backdrop-blur-md">
      {/* Header */}
      <div className="p-4 border-b border-neutral-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-bold text-neutral-300 uppercase tracking-wider">
              Projects
            </h2>
          </div>
          <span className="text-[10px] text-neutral-500 bg-neutral-800 px-2 py-0.5 rounded">
            {projects.length}
          </span>
        </div>
      </div>

      {/* Project List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-12 text-neutral-500">
            <Loader2 className="w-6 h-6 animate-spin mb-3" />
            <p className="text-xs">Loading projects...</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-neutral-800/50 flex items-center justify-center mb-3">
              <FolderOpen className="w-6 h-6 text-neutral-600" />
            </div>
            <h3 className="text-sm font-medium text-neutral-400 mb-1">No Projects Yet</h3>
            <p className="text-xs text-neutral-600 mb-4 max-w-[180px]">
              Create your first storyboard to get started
            </p>
            <Button
              size="sm"
              onClick={openCreateDialog}
              className="bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 border border-amber-500/30"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Create Project
            </Button>
          </div>
        ) : (
          projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              isSelected={selectedProjectId === project.id}
              onSelect={() => selectProject(project.id)}
              onDelete={() => {
                if (confirm('Delete this project? This cannot be undone.')) {
                  deleteProject(project.id);
                }
              }}
            />
          ))
        )}
      </div>

      {/* Footer - Quick Create */}
      {projects.length > 0 && (
        <div className="p-3 border-t border-neutral-800">
          <Button
            variant="ghost"
            size="sm"
            onClick={openCreateDialog}
            className="w-full justify-center text-neutral-400 hover:text-amber-400 hover:bg-amber-500/10 gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>New Project</span>
          </Button>
        </div>
      )}
    </aside>
  );
};

export default ProjectSidebar;
