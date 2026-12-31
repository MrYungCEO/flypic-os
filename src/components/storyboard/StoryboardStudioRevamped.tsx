'use client';

import React, { useState, useCallback } from 'react';
import {
  Layers,
  FileText,
  Users,
  Settings,
  Download,
  Wand2,
  Loader2,
} from 'lucide-react';
import { useStoryboard } from '@/hooks/useStoryboard';
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';
import { useTTSModels } from '@/hooks/useTTSModels';
import { useCharacters } from '@/hooks/useCharacters';
import { getPrimaryImageUrl, getAllCharacterImageUrls } from '@/types/characters';
import type { CharacterRef } from '@/types/storyboard';
import {
  StoryboardHeader,
  ProjectSidebar,
  SceneGrid,
  VideoPreview,
  ScriptEditor,
  SettingsPanel,
  CreateProjectDialog,
  ImagePreviewModal,
  ExportDialog,
} from './index';
import { Button } from '../ui/Button';
import { TabId, formatDuration, getTotalDuration } from '@/types/storyboard';
import { CharacterManager } from '../CharacterManager';
import { Theme, DEFAULT_THEME } from '@/lib/themes';

// Theme helper
function getThemeClasses(theme: Theme) {
  return {
    text: theme.uiColors.textPrimary,
    textSecondary: theme.uiColors.textSecondary,
    bg: theme.uiColors.bgPrimary,
    bgSecondary: theme.uiColors.bgSecondary,
    border: theme.uiColors.border,
    buttonGradient: `bg-gradient-to-r ${theme.uiColors.buttonGradient} ${theme.uiColors.buttonHover}`,
    ring: theme.uiColors.ring,
    icon: theme.uiColors.icon,
  };
}

// ═══════════════════════════════════════════════════════════════
// TAB COMPONENT
// ═══════════════════════════════════════════════════════════════

interface TabProps {
  id: TabId;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
  themeClasses: ReturnType<typeof getThemeClasses>;
}

const Tab: React.FC<TabProps> = ({ label, icon, active, onClick, themeClasses }) => (
  <button
    onClick={onClick}
    className={`
      flex items-center gap-2 px-4 py-2.5 text-xs font-medium transition-all border-b-2
      ${active
        ? `${themeClasses.text} ${themeClasses.border} ${themeClasses.bgSecondary}`
        : 'text-neutral-400 border-transparent hover:text-neutral-200 hover:bg-neutral-800/50'
      }
    `}
  >
    {icon}
    <span>{label}</span>
  </button>
);

// ═══════════════════════════════════════════════════════════════
// EMPTY STATE COMPONENT
// ═══════════════════════════════════════════════════════════════

interface EmptyStateProps {
  onCreateProject: () => void;
  themeClasses: ReturnType<typeof getThemeClasses>;
}

const EmptyState: React.FC<EmptyStateProps> = ({ onCreateProject, themeClasses }) => (
  <div className="flex-1 flex flex-col items-center justify-center p-8">
    <div className={`w-24 h-24 rounded-3xl ${themeClasses.bgSecondary} flex items-center justify-center mb-6`}>
      <Wand2 className={`w-12 h-12 ${themeClasses.icon}`} />
    </div>
    <h2 className="text-xl font-bold text-white mb-2">Select a Project</h2>
    <p className="text-sm text-neutral-500 text-center max-w-md mb-6">
      Choose a project from the sidebar or create a new storyboard to start generating your video content.
    </p>
    <Button
      onClick={onCreateProject}
      className={`${themeClasses.buttonGradient} text-white shadow-lg gap-2`}
    >
      <Wand2 className="w-4 h-4" />
      Create New Storyboard
    </Button>
  </div>
);

// ═══════════════════════════════════════════════════════════════
// MAIN STORYBOARD STUDIO COMPONENT
// ═══════════════════════════════════════════════════════════════

interface StoryboardStudioRevampedProps {
  /** @deprecated credits are retired (pure BYOK) — ignored */
  credits?: number;
  /** @deprecated credits are retired (pure BYOK) — never called */
  onCreditsChange?: (credits: number) => void;
  onImageGenerated?: (image: any) => void;
  theme?: Theme;
}

export const StoryboardStudioRevamped: React.FC<StoryboardStudioRevampedProps> = ({
  onImageGenerated,
  theme = DEFAULT_THEME,
}) => {
  const themeClasses = getThemeClasses(theme);
  const hook = useStoryboard();
  const { state, selectedProject, setActiveTab, createProject, openCreateDialog, deleteProject } = hook;
  const { generateBatchVoiceovers, selectedVoiceId } = useTTSModels();
  const { requireReady } = useProviderReadiness();
  const { characters } = useCharacters();

  // API States
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [isSplittingScenes, setIsSplittingScenes] = useState(false);
  const [isGeneratingImages, setIsGeneratingImages] = useState(false);
  const [isGeneratingVoiceovers, setIsGeneratingVoiceovers] = useState(false);
  const [voiceoverProgress, setVoiceoverProgress] = useState<{ current: number; total: number } | null>(null);

  // ─── API Handlers ───

  const handleGenerateScript = useCallback(async () => {
    if (!selectedProject) return;
    if (!requireReady({ provider: 'openrouter', type: 'text', name: 'Storyboard script' })) return;

    setIsGeneratingScript(true);
    hook.setError(null);

    try {
      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_script',
          prompt: selectedProject.prompt,
          platform: selectedProject.platform,
          targetDuration: selectedProject.targetDuration,
        }),
        signal: AbortSignal.timeout(200000), // 200 second client-side timeout
      });

      const data = await res.json();

      if (!res.ok) {
        handleProviderSetupError(data);
        throw new Error(data.error || 'Failed to generate script');
      }

      hook.updateProject(selectedProject.id, {
        script: data.script,
        status: 'splitting',
      });

      hook.setActiveTab('script');
    } catch (e: any) {
      hook.setError(e.message);
    } finally {
      setIsGeneratingScript(false);
    }
  }, [selectedProject, hook]);

  const handleSplitScenes = useCallback(async () => {
    if (!selectedProject?.script) return;
    if (!requireReady({ provider: 'openrouter', type: 'text', name: 'Storyboard scenes' })) return;

    setIsSplittingScenes(true);
    hook.setError(null);

    try {
      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'split_scenes',
          script: selectedProject.script,
          platform: selectedProject.platform,
          targetDuration: selectedProject.targetDuration,
          imageStyle: selectedProject.imageStyle,
        }),
        signal: AbortSignal.timeout(200000), // 200 second client-side timeout
      });

      const data = await res.json();

      if (!res.ok) {
        handleProviderSetupError(data);
        throw new Error(data.error || 'Failed to split scenes');
      }

      const scenes = data.scenes.map((s: any, i: number) => ({
        ...s,
        id: `scene-${Date.now()}-${i}`,
        projectId: selectedProject.id,
        index: i,
        imageStatus: 'pending' as const,
      }));

      hook.updateProject(selectedProject.id, {
        scenes,
        status: 'generating',
      });

      hook.setActiveTab('scenes');
    } catch (e: any) {
      hook.setError(e.message);
    } finally {
      setIsSplittingScenes(false);
    }
  }, [selectedProject, hook]);

  const handleGenerateImage = useCallback(async (sceneId: string) => {
    if (!selectedProject) return;

    const scene = selectedProject.scenes.find(s => s.id === sceneId);
    if (!scene) return;
    if (!requireReady({ modelId: selectedProject.imageBackend, provider: 'openrouter', type: 'image', name: 'Storyboard images' })) return;

    hook.markSceneGenerating(sceneId, true);
    hook.updateScene(selectedProject.id, sceneId, { imageStatus: 'generating' });

    try {
      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_image',
          prompt: scene.imagePrompt,
          style: selectedProject.imageStyle,
          aspectRatio: selectedProject.aspectRatio,
          modelId: selectedProject.imageBackend, // Pass selected image model
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        handleProviderSetupError(data);
        throw new Error(data.error || 'Failed to generate image');
      }

      hook.updateScene(selectedProject.id, sceneId, {
        imageUrl: data.imageUrl,
        imageStatus: 'complete',
      });

      // Check if all scenes are complete
      const updatedProject = hook.state.projects.find(p => p.id === selectedProject.id);
      if (updatedProject) {
        const allComplete = updatedProject.scenes.every(s => s.imageStatus === 'complete');
        if (allComplete) {
          hook.updateProject(selectedProject.id, { status: 'complete' });
        }
      }
    } catch (e: any) {
      hook.updateScene(selectedProject.id, sceneId, {
        imageStatus: 'failed',
        imageError: e.message,
      });
    } finally {
      hook.markSceneGenerating(sceneId, false);
    }
  }, [selectedProject, hook, requireReady]);

  const handleGenerateAllImages = useCallback(async () => {
    if (!selectedProject) return;
    if (!requireReady({ modelId: selectedProject.imageBackend, provider: 'openrouter', type: 'image', name: 'Storyboard images' })) return;

    setIsGeneratingImages(true);

    const pendingScenes = selectedProject.scenes.filter(s => s.imageStatus !== 'complete');

    for (const scene of pendingScenes) {
      await handleGenerateImage(scene.id);
      await new Promise(r => setTimeout(r, 500)); // Small delay between generations
    }

    setIsGeneratingImages(false);
  }, [selectedProject, handleGenerateImage, requireReady]);

  const handleGenerateVoiceovers = useCallback(async () => {
    if (!selectedProject) return;
    
    // Get scenes that need voiceovers
    const scenesNeedingVO = selectedProject.scenes
      .filter(s => s.voiceover && !s.audioUrl)
      .map(s => ({ id: s.id, voiceover: s.voiceover || '' }));

    if (scenesNeedingVO.length === 0) {
      hook.setError('No scenes with voiceover text found');
      return;
    }

    // Get model ID from project settings
    const ttsModelId = selectedProject.ttsVoice || 'eleven_flash_v2_5';
    
    // Use the selected voice from the hook (persisted in localStorage)
    const voiceId = selectedVoiceId || '21m00Tcm4TlvDq8ikWAM'; // Fallback to default ElevenLabs voice

    if (!voiceId) {
      hook.setError('Please select a voice in the Settings tab');
      return;
    }

    if (!requireReady({ modelId: ttsModelId, provider: 'elevenlabs', type: 'audio', name: 'Voiceover' })) return;

    setIsGeneratingVoiceovers(true);
    setVoiceoverProgress({ current: 0, total: scenesNeedingVO.length });
    hook.setError(null);

    try {
      // Generate all voiceovers
      const result = await generateBatchVoiceovers(
        scenesNeedingVO,
        voiceId,
        ttsModelId
      );

      // Update scenes with generated audio URLs
      for (const voResult of result.results) {
        if (voResult.audioUrl) {
          hook.updateScene(selectedProject.id, voResult.sceneId, {
            audioUrl: voResult.audioUrl,
          });
        } else if (voResult.error) {
          console.error(`Voiceover failed for scene ${voResult.sceneId}:`, voResult.error);
        }
      }

      // Show success/partial failure message
      if (result.summary.failed > 0) {
        hook.setError(`Generated ${result.summary.successful}/${result.summary.total} voiceovers. ${result.summary.failed} failed.`);
      }

    } catch (e: any) {
      hook.setError(e.message || 'Voiceover generation failed');
    } finally {
      setIsGeneratingVoiceovers(false);
      setVoiceoverProgress(null);
    }
  }, [selectedProject, hook, generateBatchVoiceovers, selectedVoiceId, requireReady]);

  const handleCreateProject = useCallback(() => {
    // Convert selected character IDs to CharacterRef objects
    const selectedCharacterIds = state.createForm.selectedCharacterIds || [];
    const characterRefs: CharacterRef[] = [];
    
    for (const id of selectedCharacterIds) {
      const char = characters.find(c => c.id === id);
      if (char) {
        characterRefs.push({
          id: char.id,
          name: char.name,
          description: char.description || char.appearance || '',
          referenceImageUrl: getPrimaryImageUrl(char) || undefined,
          referenceImageUrls: getAllCharacterImageUrls(char),
          color: char.color,
        });
      }
    }
    
    createProject(characterRefs);
    hook.setActiveTab('scenes');
  }, [createProject, hook, state.createForm.selectedCharacterIds, characters]);

  const handleDeleteProject = useCallback(() => {
    if (!selectedProject) return;
    if (confirm('Delete this project? This cannot be undone.')) {
      deleteProject(selectedProject.id);
    }
  }, [selectedProject, deleteProject]);

  // ─── Render ───

  return (
    <div className="flex flex-col h-screen bg-neutral-950">
      {/* Animated Background */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-20%] left-[-10%] w-[40%] h-[40%] rounded-full bg-current/5 blur-[120px]" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[40%] h-[40%] rounded-full bg-current/5 blur-[120px]" />
        <div className="absolute inset-0 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:32px_32px] opacity-[0.015]" />
      </div>

      {/* Header */}
      <StoryboardHeader
        hook={hook}
        projectCount={state.projects.length}
      />

      {/* Main Layout */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Sidebar */}
        <ProjectSidebar hook={hook} />

        {/* Main Content */}
        <main className="flex-1 flex flex-col overflow-hidden">
          {selectedProject ? (
            <>
              {/* Project Header */}
              <div className="shrink-0 p-6 border-b border-neutral-800 bg-neutral-900/50">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-xl font-bold text-white">{selectedProject.name}</h2>
                    <div className="flex items-center gap-3 mt-1 text-xs text-neutral-500">
                      <span>{selectedProject.targetDuration} min</span>
                      <span>•</span>
                      <span>{selectedProject.aspectRatio}</span>
                      <span>•</span>
                      <span className="capitalize">{selectedProject.imageStyle}</span>
                      <span>•</span>
                      <span>{selectedProject.scenes.length} scenes</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Quick Actions based on project state */}
                    {selectedProject.status === 'draft' && !selectedProject.script && (
                      <Button
                        onClick={handleGenerateScript}
                        disabled={isGeneratingScript || !selectedProject.prompt}
                        className="${themeClasses.buttonGradient} text-white shadow-lg gap-2"
                      >
                        {isGeneratingScript ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                        Step 1: Generate Script
                      </Button>
                    )}

                    {selectedProject.script && selectedProject.scenes.length === 0 && (
                      <Button
                        onClick={handleSplitScenes}
                        disabled={isSplittingScenes}
                        className="${themeClasses.buttonGradient} text-white shadow-lg gap-2"
                      >
                        {isSplittingScenes ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Layers className="w-4 h-4" />
                        )}
                        Step 2: Split into Scenes
                      </Button>
                    )}

                    {selectedProject.status === 'complete' && (
                      <Button
                        onClick={hook.openExportDialog}
                        className="${themeClasses.buttonGradient} text-white shadow-lg gap-2"
                      >
                        <Download className="w-4 h-4" />
                        Export Video
                      </Button>
                    )}
                  </div>
                </div>

                {/* Error Banner */}
                {state.error && (
                  <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-sm text-red-400">
                    {state.error}
                  </div>
                )}

                {/* Tabs */}
                <div className="flex border-b border-neutral-800 -mb-px mt-4">
                  <Tab
                    id="scenes"
                    label="Scenes"
                    icon={<Layers className="w-3.5 h-3.5" />}
                    active={state.activeTab === 'scenes'}
                    onClick={() => setActiveTab('scenes')}
                    themeClasses={themeClasses}
                  />
                  <Tab
                    id="script"
                    label="Script"
                    icon={<FileText className="w-3.5 h-3.5" />}
                    active={state.activeTab === 'script'}
                    onClick={() => setActiveTab('script')}
                    themeClasses={themeClasses}
                  />
                  <Tab
                    id="characters"
                    label="Characters"
                    icon={<Users className="w-3.5 h-3.5" />}
                    active={state.activeTab === 'characters'}
                    onClick={() => setActiveTab('characters')}
                    themeClasses={themeClasses}
                  />
                  <Tab
                    id="settings"
                    label="Settings"
                    icon={<Settings className="w-3.5 h-3.5" />}
                    active={state.activeTab === 'settings'}
                    onClick={() => setActiveTab('settings')}
                    themeClasses={themeClasses}
                  />
                </div>
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                {/* Video Preview (shown on scenes tab when there are scenes) */}
                {state.activeTab === 'scenes' && selectedProject.scenes.length > 0 && (
                  <VideoPreview project={selectedProject} hook={hook} />
                )}

                {/* Scenes Tab */}
                {state.activeTab === 'scenes' && (
                  <>
                    {/* Prompt Display */}
                    {selectedProject.prompt && (
                      <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 p-4 mb-6">
                        <h4 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                          Story Premise
                        </h4>
                        <p className="text-sm text-neutral-300">{selectedProject.prompt}</p>
                      </div>
                    )}

                    <SceneGrid
                      project={selectedProject}
                      hook={hook}
                      onGenerateImage={handleGenerateImage}
                      onGenerateAllImages={handleGenerateAllImages}
                      onGenerateVoiceovers={handleGenerateVoiceovers}
                      isGeneratingImages={isGeneratingImages}
                      isGeneratingVoiceovers={isGeneratingVoiceovers}
                    />
                  </>
                )}

                {/* Script Tab */}
                {state.activeTab === 'script' && (
                  <ScriptEditor
                    project={selectedProject}
                    hook={hook}
                    onGenerateScript={handleGenerateScript}
                    onSplitScenes={handleSplitScenes}
                    isGenerating={isGeneratingScript}
                    isSplitting={isSplittingScenes}
                  />
                )}

                {/* Characters Tab */}
                {state.activeTab === 'characters' && (
                  <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
                    <CharacterManager
                      mode="manage"
                      maxSelection={10}
                    />
                  </div>
                )}

                {/* Settings Tab */}
                {state.activeTab === 'settings' && (
                  <SettingsPanel
                    project={selectedProject}
                    hook={hook}
                    onRegenerateScript={handleGenerateScript}
                    onRegenerateAllImages={handleGenerateAllImages}
                    onDeleteProject={handleDeleteProject}
                  />
                )}
              </div>
            </>
          ) : (
            <EmptyState onCreateProject={openCreateDialog} themeClasses={themeClasses} />
          )}
        </main>
      </div>

      {/* Dialogs */}
      <CreateProjectDialog hook={hook} onSubmit={handleCreateProject} />
      <ImagePreviewModal
        hook={hook}
        onRegenerate={
          state.previewSceneId
            ? () => handleGenerateImage(state.previewSceneId!)
            : undefined
        }
      />
      {selectedProject && <ExportDialog project={selectedProject} hook={hook} />}
    </div>
  );
};

export default StoryboardStudioRevamped;
