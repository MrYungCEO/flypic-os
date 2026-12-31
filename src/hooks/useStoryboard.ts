/**
 * useStoryboard Hook — State management for Storyboard Studio
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import {
  StoryboardProject,
  StoryboardScene,
  StoryboardState,
  CreateProjectFormData,
  DEFAULT_CREATE_FORM,
  Platform,
  TabId,
  ProjectStatus,
  generateProjectId,
  generateSceneId,
  PLATFORM_PRESETS,
  EffectPreset,
  CharacterRef,
} from '@/types/storyboard';

const STORAGE_KEY = 'flypic_storyboard_projects';
const DEBOUNCE_MS = 1000; // Debounce saves to avoid spamming API

// ═══════════════════════════════════════════════════════════════
// INITIAL STATE
// ═══════════════════════════════════════════════════════════════

const initialState: StoryboardState = {
  projects: [],
  selectedProjectId: null,
  isLoading: true, // Start loading
  error: null,
  activeTab: 'scenes',
  showCreateDialog: false,
  showExportDialog: false,
  showSceneEditor: false,
  showImagePreview: false,
  editingSceneId: null,
  previewSceneId: null,
  previewImageUrl: null,
  isPipelineRunning: false,
  pipelineProgress: 0,
  pipelineMessage: '',
  generatingSceneIds: new Set(),
  isEditingScript: false,
  scriptDraft: '',
  isPlaying: false,
  playbackSceneIndex: 0,
  playbackProgress: 0,
  playbackMuted: false,
  playbackVolume: 0.8,
  createForm: DEFAULT_CREATE_FORM,
};

// ═══════════════════════════════════════════════════════════════
// HOOK
// ═══════════════════════════════════════════════════════════════

export function useStoryboard() {
  const [state, setState] = useState<StoryboardState>(initialState);
  const playbackIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isInitializedRef = useRef(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingSaveRef = useRef<StoryboardProject | null>(null);

  // ─── Database Persistence ───
  
  // Load from database on mount
  useEffect(() => {
    async function loadProjects() {
      try {
        const res = await fetch('/api/storyboard/projects');
        if (res.ok) {
          const data = await res.json();
          setState(prev => ({ 
            ...prev, 
            projects: data.projects || [],
            isLoading: false,
          }));
        } else {
          // Fallback to localStorage if API fails
          const saved = localStorage.getItem(STORAGE_KEY);
          if (saved) {
            const projects = JSON.parse(saved) as StoryboardProject[];
            setState(prev => ({ ...prev, projects, isLoading: false }));
          } else {
            setState(prev => ({ ...prev, isLoading: false }));
          }
        }
      } catch (e) {
        console.error('Failed to load projects from API:', e);
        // Fallback to localStorage
        try {
          const saved = localStorage.getItem(STORAGE_KEY);
          if (saved) {
            const projects = JSON.parse(saved) as StoryboardProject[];
            setState(prev => ({ ...prev, projects, isLoading: false }));
          }
        } catch {
          // Ignore
        }
        setState(prev => ({ ...prev, isLoading: false }));
      }
      isInitializedRef.current = true;
    }
    
    loadProjects();
  }, []);

  // Debounced save to database
  const saveProjectToDb = useCallback(async (project: StoryboardProject) => {
    try {
      const res = await fetch('/api/storyboard/projects', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(project),
      });
      
      if (!res.ok) {
        console.error('Failed to save project to database');
      }
    } catch (e) {
      console.error('Error saving project:', e);
    }
  }, []);

  // Auto-save when projects change (debounced)
  useEffect(() => {
    if (!isInitializedRef.current) return;
    
    // Also save to localStorage as backup
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.projects));
    } catch (e) {
      console.error('Failed to save projects to localStorage:', e);
    }

    // If there's a pending save, debounce it
    if (pendingSaveRef.current) {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      
      const projectToSave = pendingSaveRef.current;
      saveTimeoutRef.current = setTimeout(() => {
        saveProjectToDb(projectToSave);
        pendingSaveRef.current = null;
      }, DEBOUNCE_MS);
    }
  }, [state.projects, saveProjectToDb]);

  // Cleanup
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  // ─── Selectors ───
  const selectedProject = state.selectedProjectId
    ? state.projects.find(p => p.id === state.selectedProjectId) ?? null
    : null;

  // ─── Actions ───
  const setLoading = useCallback((isLoading: boolean) => {
    setState(prev => ({ ...prev, isLoading }));
  }, []);

  const setError = useCallback((error: string | null) => {
    setState(prev => ({ ...prev, error }));
  }, []);

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }));
  }, []);

  const setActiveTab = useCallback((tab: TabId) => {
    setState(prev => ({ ...prev, activeTab: tab }));
  }, []);

  // ─── Project Actions ───
  const selectProject = useCallback((id: string | null) => {
    setState(prev => ({
      ...prev,
      selectedProjectId: id,
      activeTab: 'scenes',
      isEditingScript: false,
      scriptDraft: '',
    }));
  }, []);

  const openCreateDialog = useCallback(() => {
    setState(prev => ({
      ...prev,
      showCreateDialog: true,
      createForm: DEFAULT_CREATE_FORM,
    }));
  }, []);

  const closeCreateDialog = useCallback(() => {
    setState(prev => ({ ...prev, showCreateDialog: false }));
  }, []);

  const updateCreateForm = useCallback((updates: Partial<CreateProjectFormData>) => {
    setState(prev => {
      const newForm = { ...prev.createForm, ...updates };
      
      // Auto-update aspect ratio when platform changes
      if (updates.platform) {
        const preset = PLATFORM_PRESETS[updates.platform];
        newForm.aspectRatio = preset.aspectRatio;
        newForm.targetDuration = preset.defaultDuration;
      }
      
      return { ...prev, createForm: newForm };
    });
  }, []);

  const createProject = useCallback(async (characters: CharacterRef[] = []): Promise<StoryboardProject> => {
    const createForm = state.createForm;
    
    // Create locally first for instant feedback
    const tempProject: StoryboardProject = {
      id: generateProjectId(),
      name: createForm.name || 'Untitled Project',
      prompt: createForm.prompt,
      platform: createForm.platform,
      targetDuration: createForm.targetDuration,
      aspectRatio: createForm.aspectRatio,
      imageStyle: createForm.imageStyle,
      imageBackend: createForm.imageBackend,
      language: 'en',
      ttsProvider: 'elevenlabs',
      ttsVoice: createForm.ttsVoice,
      ttsModel: createForm.ttsModel,
      scenes: [],
      characters: characters,
      status: 'draft',
      progress: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    setState(prev => ({
      ...prev,
      projects: [tempProject, ...prev.projects],
      selectedProjectId: tempProject.id,
      showCreateDialog: false,
      createForm: DEFAULT_CREATE_FORM,
    }));

    // Save to database
    try {
      const res = await fetch('/api/storyboard/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: tempProject, characters }),
      });
      
      if (res.ok) {
        const data = await res.json();
        const dbProject = data.project as StoryboardProject;
        
        // Update with real ID from database
        setState(prev => ({
          ...prev,
          projects: prev.projects.map(p => 
            p.id === tempProject.id ? { ...dbProject, scenes: p.scenes } : p
          ),
          selectedProjectId: dbProject.id,
        }));
        
        return dbProject;
      }
    } catch (e) {
      console.error('Failed to save project to database:', e);
    }

    return tempProject;
  }, [state.createForm]);

  const updateProject = useCallback((id: string, updates: Partial<StoryboardProject>) => {
    setState(prev => {
      const updatedProjects = prev.projects.map(p =>
        p.id === id ? { ...p, ...updates, updatedAt: Date.now() } : p
      );
      
      // Mark project for database save
      const updatedProject = updatedProjects.find(p => p.id === id);
      if (updatedProject) {
        pendingSaveRef.current = updatedProject;
      }
      
      return {
        ...prev,
        projects: updatedProjects,
      };
    });
  }, []);

  const deleteProject = useCallback(async (id: string) => {
    // Delete locally first
    setState(prev => ({
      ...prev,
      projects: prev.projects.filter(p => p.id !== id),
      selectedProjectId: prev.selectedProjectId === id ? null : prev.selectedProjectId,
    }));

    // Delete from database
    try {
      await fetch(`/api/storyboard/projects?id=${id}`, {
        method: 'DELETE',
      });
    } catch (e) {
      console.error('Failed to delete project from database:', e);
    }
  }, []);

  // ─── Scene Actions ───
  const addScene = useCallback((projectId: string) => {
    const project = state.projects.find(p => p.id === projectId);
    if (!project) return;

    const newScene: StoryboardScene = {
      id: generateSceneId(),
      projectId,
      index: project.scenes.length,
      title: `Scene ${project.scenes.length + 1}`,
      description: '',
      durationSeconds: 5,
      imagePrompt: '',
      imageStatus: 'pending',
    };

    updateProject(projectId, {
      scenes: [...project.scenes, newScene],
    });
  }, [state.projects, updateProject]);

  const updateScene = useCallback((projectId: string, sceneId: string, updates: Partial<StoryboardScene>) => {
    setState(prev => ({
      ...prev,
      projects: prev.projects.map(p =>
        p.id === projectId
          ? {
              ...p,
              scenes: p.scenes.map(s => (s.id === sceneId ? { ...s, ...updates } : s)),
              updatedAt: Date.now(),
            }
          : p
      ),
    }));
  }, []);

  const removeScene = useCallback((projectId: string, sceneId: string) => {
    const project = state.projects.find(p => p.id === projectId);
    if (!project) return;

    const updatedScenes = project.scenes
      .filter(s => s.id !== sceneId)
      .map((s, i) => ({ ...s, index: i }));

    updateProject(projectId, { scenes: updatedScenes });
  }, [state.projects, updateProject]);

  const updateSceneEffect = useCallback((projectId: string, sceneId: string, effect: EffectPreset) => {
    updateScene(projectId, sceneId, { effectPreset: effect });
  }, [updateScene]);

  // ─── Scene Editor Modal ───
  const openSceneEditor = useCallback((sceneId: string) => {
    setState(prev => ({
      ...prev,
      showSceneEditor: true,
      editingSceneId: sceneId,
    }));
  }, []);

  const closeSceneEditor = useCallback(() => {
    setState(prev => ({
      ...prev,
      showSceneEditor: false,
      editingSceneId: null,
    }));
  }, []);

  // ─── Image Preview Modal ───
  const openImagePreview = useCallback((sceneId: string, imageUrl: string) => {
    setState(prev => ({
      ...prev,
      showImagePreview: true,
      previewSceneId: sceneId,
      previewImageUrl: imageUrl,
    }));
  }, []);

  const closeImagePreview = useCallback(() => {
    setState(prev => ({
      ...prev,
      showImagePreview: false,
      previewSceneId: null,
      previewImageUrl: null,
    }));
  }, []);

  // ─── Export Dialog ───
  const openExportDialog = useCallback(() => {
    setState(prev => ({ ...prev, showExportDialog: true }));
  }, []);

  const closeExportDialog = useCallback(() => {
    setState(prev => ({ ...prev, showExportDialog: false }));
  }, []);

  // ─── Script Editing ───
  const startEditingScript = useCallback((currentScript: string) => {
    setState(prev => ({
      ...prev,
      isEditingScript: true,
      scriptDraft: currentScript,
    }));
  }, []);

  const cancelEditingScript = useCallback(() => {
    setState(prev => ({
      ...prev,
      isEditingScript: false,
      scriptDraft: '',
    }));
  }, []);

  const updateScriptDraft = useCallback((script: string) => {
    setState(prev => ({ ...prev, scriptDraft: script }));
  }, []);

  const saveScript = useCallback((projectId: string) => {
    updateProject(projectId, { script: state.scriptDraft });
    setState(prev => ({
      ...prev,
      isEditingScript: false,
      scriptDraft: '',
    }));
  }, [state.scriptDraft, updateProject]);

  // ─── Pipeline State ───
  const setPipelineRunning = useCallback((running: boolean, message: string = '') => {
    setState(prev => ({
      ...prev,
      isPipelineRunning: running,
      pipelineProgress: running ? 0 : prev.pipelineProgress,
      pipelineMessage: message,
    }));
  }, []);

  const updatePipelineProgress = useCallback((progress: number, message: string) => {
    setState(prev => ({
      ...prev,
      pipelineProgress: progress,
      pipelineMessage: message,
    }));
  }, []);

  const markSceneGenerating = useCallback((sceneId: string, generating: boolean) => {
    setState(prev => {
      const newSet = new Set(prev.generatingSceneIds);
      if (generating) {
        newSet.add(sceneId);
      } else {
        newSet.delete(sceneId);
      }
      return { ...prev, generatingSceneIds: newSet };
    });
  }, []);

  // ─── Playback ───
  const startPlayback = useCallback(() => {
    if (!selectedProject || selectedProject.scenes.length === 0) return;
    
    setState(prev => ({
      ...prev,
      isPlaying: true,
      playbackSceneIndex: 0,
      playbackProgress: 0,
    }));

    // Start interval for progress updates
    playbackIntervalRef.current = setInterval(() => {
      setState(prev => {
        if (!prev.isPlaying) return prev;
        
        const project = prev.projects.find(p => p.id === prev.selectedProjectId);
        if (!project) return prev;
        
        const currentScene = project.scenes[prev.playbackSceneIndex];
        if (!currentScene) return prev;
        
        const newProgress = prev.playbackProgress + 0.1;
        
        if (newProgress >= currentScene.durationSeconds) {
          const nextIndex = prev.playbackSceneIndex + 1;
          if (nextIndex >= project.scenes.length) {
            // End of playback
            return {
              ...prev,
              isPlaying: false,
              playbackSceneIndex: 0,
              playbackProgress: 0,
            };
          }
          return {
            ...prev,
            playbackSceneIndex: nextIndex,
            playbackProgress: 0,
          };
        }
        
        return { ...prev, playbackProgress: newProgress };
      });
    }, 100);
  }, [selectedProject]);

  const stopPlayback = useCallback(() => {
    if (playbackIntervalRef.current) {
      clearInterval(playbackIntervalRef.current);
      playbackIntervalRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setState(prev => ({
      ...prev,
      isPlaying: false,
      playbackProgress: 0,
    }));
  }, []);

  const togglePlayback = useCallback(() => {
    if (state.isPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  }, [state.isPlaying, startPlayback, stopPlayback]);

  const seekToScene = useCallback((index: number) => {
    setState(prev => ({
      ...prev,
      playbackSceneIndex: index,
      playbackProgress: 0,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    setState(prev => ({ ...prev, playbackMuted: !prev.playbackMuted }));
  }, []);

  const setVolume = useCallback((volume: number) => {
    setState(prev => ({
      ...prev,
      playbackVolume: Math.max(0, Math.min(1, volume)),
      playbackMuted: volume === 0,
    }));
  }, []);

  // ─── Cleanup ───
  useEffect(() => {
    return () => {
      if (playbackIntervalRef.current) {
        clearInterval(playbackIntervalRef.current);
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  return {
    // State
    state,
    selectedProject,
    
    // Loading/Error
    setLoading,
    setError,
    clearError,
    
    // Navigation
    setActiveTab,
    
    // Projects
    selectProject,
    openCreateDialog,
    closeCreateDialog,
    updateCreateForm,
    createProject,
    updateProject,
    deleteProject,
    
    // Scenes
    addScene,
    updateScene,
    removeScene,
    updateSceneEffect,
    openSceneEditor,
    closeSceneEditor,
    
    // Image Preview
    openImagePreview,
    closeImagePreview,
    
    // Export
    openExportDialog,
    closeExportDialog,
    
    // Script
    startEditingScript,
    cancelEditingScript,
    updateScriptDraft,
    saveScript,
    
    // Pipeline
    setPipelineRunning,
    updatePipelineProgress,
    markSceneGenerating,
    
    // Playback
    startPlayback,
    stopPlayback,
    togglePlayback,
    seekToScene,
    toggleMute,
    setVolume,
  };
}

export type StoryboardHook = ReturnType<typeof useStoryboard>;
