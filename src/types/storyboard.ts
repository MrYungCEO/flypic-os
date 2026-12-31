/**
 * Storyboard Studio Types — Full Pipeline
 * Enhanced for FlyPic with all Infinibot features
 */

// ═══════════════════════════════════════════════════════════════
// CORE TYPES
// ═══════════════════════════════════════════════════════════════

export type Platform = "youtube" | "tiktok" | "shorts" | "instagram" | "custom";
export type ProjectStatus = "draft" | "scripting" | "splitting" | "generating" | "complete" | "failed";
export type SceneStatus = "pending" | "generating" | "complete" | "failed";
// ImageBackend can be any model ID string from the database
export type ImageBackend = string;
export type TtsProvider = "elevenlabs" | "edge" | "openai";

// ═══════════════════════════════════════════════════════════════
// EFFECT PRESETS
// ═══════════════════════════════════════════════════════════════

export type EffectPreset = 
  | "none"
  | "ken-burns"
  | "dramatic-push"
  | "parallax"
  | "punch-zoom"
  | "slow-drift"
  | "pull-back"
  | "spin-reveal"
  | "glitch"
  | "atmospheric-mist"
  | "cinematic-grain"
  | "light-leak"
  | "dust-particles";

export type EffectCategory = "motion" | "transition" | "overlay";

export interface EffectPresetInfo {
  id: EffectPreset;
  label: string;
  description: string;
  icon: string;
  category: EffectCategory;
}

export const EFFECT_PRESETS: EffectPresetInfo[] = [
  { id: "none", label: "None", description: "No effect (static)", icon: "⏹️", category: "motion" },
  { id: "ken-burns", label: "Ken Burns", description: "Classic documentary zoom & pan", icon: "🎬", category: "motion" },
  { id: "dramatic-push", label: "Dramatic Push", description: "Cinematic forward motion", icon: "🚀", category: "motion" },
  { id: "parallax", label: "Parallax Drift", description: "Subtle side drift with depth", icon: "🌊", category: "motion" },
  { id: "punch-zoom", label: "Punch Zoom", description: "Fast impact zoom (TikTok style)", icon: "💥", category: "motion" },
  { id: "slow-drift", label: "Slow Drift", description: "Very subtle constant movement", icon: "🍃", category: "motion" },
  { id: "pull-back", label: "Pull Back Reveal", description: "Start tight, expand outward", icon: "🔭", category: "transition" },
  { id: "spin-reveal", label: "Spin Reveal", description: "Rotate in with scale", icon: "🌀", category: "transition" },
  { id: "glitch", label: "Glitch Flash", description: "Cyberpunk style effects", icon: "⚡", category: "overlay" },
  { id: "atmospheric-mist", label: "Atmospheric Mist", description: "Dreamy fog overlay", icon: "🌫️", category: "overlay" },
  { id: "cinematic-grain", label: "Cinematic Grain", description: "Film grain texture", icon: "🎞️", category: "overlay" },
  { id: "light-leak", label: "Light Leak", description: "Analog film light leaks", icon: "☀️", category: "overlay" },
  { id: "dust-particles", label: "Dust Particles", description: "Floating dust motes", icon: "✨", category: "overlay" },
];

export const MOTION_PRESETS = EFFECT_PRESETS.filter(p => p.category === "motion" && p.id !== "none");
export const TRANSITION_PRESETS = EFFECT_PRESETS.filter(p => p.category === "transition");
export const OVERLAY_PRESETS = EFFECT_PRESETS.filter(p => p.category === "overlay");

// ═══════════════════════════════════════════════════════════════
// SCENE & PROJECT
// ═══════════════════════════════════════════════════════════════

export interface StoryboardScene {
  id: string;
  projectId: string;
  index: number;
  title: string;
  description: string;
  dialogue?: string;
  voiceover?: string;
  durationSeconds: number;
  imagePrompt: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  audioUrl?: string;
  imageStatus: SceneStatus;
  imageError?: string;
  effectPreset?: EffectPreset;
  overlayPreset?: EffectPreset;
}

export interface CharacterRef {
  id: string;
  name: string;
  description: string;
  referenceImageUrl?: string;
  referenceImageUrls?: string[];
  color?: string;
}

export interface StoryboardProject {
  id: string;
  name: string;
  prompt: string;
  targetDuration: number;
  platform: Platform;
  aspectRatio: string;
  imageStyle: string;
  imageBackend: ImageBackend;
  language: string;
  ttsProvider: TtsProvider;
  ttsVoice: string;        // Voice actor ID (ElevenLabs voice_id)
  ttsModel?: string;       // Model ID (eleven_flash_v2_5, etc.)
  script?: string;
  scenes: StoryboardScene[];
  characters: CharacterRef[];
  status: ProjectStatus;
  error?: string;
  progress: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  totalCreditsUsed?: number;
}

// ═══════════════════════════════════════════════════════════════
// PLATFORM PRESETS
// ═══════════════════════════════════════════════════════════════

export interface PlatformPreset {
  label: string;
  icon: string;
  aspectRatio: string;
  defaultDuration: number;
  minDuration: number;
  maxDuration: number;
  sceneDuration: { min: number; max: number };
}

export const PLATFORM_PRESETS: Record<Platform, PlatformPreset> = {
  youtube: {
    label: "YouTube",
    icon: "📺",
    aspectRatio: "16:9",
    defaultDuration: 10,
    minDuration: 1,
    maxDuration: 60,
    sceneDuration: { min: 3, max: 30 },
  },
  tiktok: {
    label: "TikTok",
    icon: "📱",
    aspectRatio: "9:16",
    defaultDuration: 1,
    minDuration: 0.25,
    maxDuration: 10,
    sceneDuration: { min: 2, max: 10 },
  },
  shorts: {
    label: "Shorts",
    icon: "📲",
    aspectRatio: "9:16",
    defaultDuration: 1,
    minDuration: 0.25,
    maxDuration: 1,
    sceneDuration: { min: 2, max: 10 },
  },
  instagram: {
    label: "Reels",
    icon: "📸",
    aspectRatio: "9:16",
    defaultDuration: 1,
    minDuration: 0.25,
    maxDuration: 1.5,
    sceneDuration: { min: 2, max: 10 },
  },
  custom: {
    label: "Custom",
    icon: "⚙️",
    aspectRatio: "16:9",
    defaultDuration: 5,
    minDuration: 0.25,
    maxDuration: 120,
    sceneDuration: { min: 2, max: 60 },
  },
};

export const IMAGE_STYLES = [
  { id: "cinematic", label: "Cinematic", description: "Film-quality, dramatic lighting", icon: "🎬" },
  { id: "realistic", label: "Realistic", description: "Photorealistic imagery", icon: "📷" },
  { id: "anime", label: "Anime", description: "Japanese animation style", icon: "🎌" },
  { id: "illustrated", label: "Illustrated", description: "Digital illustration", icon: "🎨" },
  { id: "3d-render", label: "3D Render", description: "CGI/3D rendered scenes", icon: "🎮" },
  { id: "watercolor", label: "Watercolor", description: "Soft watercolor painting", icon: "🖌️" },
  { id: "comic", label: "Comic Book", description: "Bold lines, comic panels", icon: "💥" },
  { id: "minimalist", label: "Minimalist", description: "Clean, simple visuals", icon: "⬜" },
];

// Legacy IMAGE_BACKENDS - now using dynamic models from /api/models?type=image
// Kept for backwards compatibility
export const IMAGE_BACKENDS = [
  { id: "google/gemini-3-pro-image-preview", label: "Nano Banana Pro", description: "Google Gemini 3 Pro" },
];

// Default image model ID
export const DEFAULT_IMAGE_MODEL = "google/gemini-3-pro-image-preview";

// ElevenLabs is the only TTS provider - Edge TTS removed
export const TTS_PROVIDERS = [
  { id: "elevenlabs" as TtsProvider, label: "ElevenLabs", description: "Premium AI voices (your ElevenLabs key)" },
];

// Note: ElevenLabs models are now fetched dynamically from /api/storyboard/tts?action=models
// Legacy static models (for fallback only):
export const ELEVENLABS_MODELS = [
  { id: "eleven_flash_v2_5", label: "Flash v2.5", description: "Fastest" },
  { id: "eleven_turbo_v2_5", label: "Turbo v2.5", description: "Balanced" },
  { id: "eleven_multilingual_v2", label: "Multilingual v2", description: "Best quality" },
];

// Default model for new projects
export const DEFAULT_TTS_MODEL = "eleven_flash_v2_5";

export const ASPECT_RATIOS = [
  { id: "16:9", label: "16:9", description: "Landscape" },
  { id: "9:16", label: "9:16", description: "Portrait" },
  { id: "1:1", label: "1:1", description: "Square" },
  { id: "4:3", label: "4:3", description: "Classic" },
];

// ═══════════════════════════════════════════════════════════════
// EXPORT SETTINGS
// ═══════════════════════════════════════════════════════════════

export interface KenBurnsOptions {
  zoomDirection: "in" | "out" | "random";
  zoomAmount: number;
  panDirection: "left" | "right" | "up" | "down" | "random" | "none";
  panAmount: number;
}

export interface ExportSettings {
  fps: number;
  fadeTransition: number;
  quality: "draft" | "standard" | "high";
  kenBurns: KenBurnsOptions;
  includeAudio: boolean;
  outputFormat: "mp4" | "webm";
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  fps: 30,
  fadeTransition: 0.3,
  quality: "standard",
  kenBurns: {
    zoomDirection: "random",
    zoomAmount: 1.08,
    panDirection: "random",
    panAmount: 30,
  },
  includeAudio: true,
  outputFormat: "mp4",
};

// ═══════════════════════════════════════════════════════════════
// API REQUEST/RESPONSE TYPES
// ═══════════════════════════════════════════════════════════════

export interface CreateProjectRequest {
  name: string;
  prompt: string;
  platform: Platform;
  targetDuration: number;
  imageStyle: string;
  imageBackend?: ImageBackend;
  aspectRatio?: string;
  ttsProvider?: TtsProvider;
  ttsVoice?: string;
  characters?: CharacterRef[];
}

export interface UpdateProjectRequest {
  id: string;
  name?: string;
  prompt?: string;
  platform?: Platform;
  targetDuration?: number;
  imageStyle?: string;
  imageBackend?: ImageBackend;
  aspectRatio?: string;
  ttsProvider?: TtsProvider;
  ttsVoice?: string;
  script?: string;
  status?: ProjectStatus;
}

export interface PipelineProgress {
  stage: "scripting" | "splitting" | "generating" | "voiceover" | "complete" | "failed";
  progress: number;
  currentScene?: number;
  totalScenes?: number;
  message: string;
  creditsUsed?: number;
}

// ═══════════════════════════════════════════════════════════════
// STATE MANAGEMENT
// ═══════════════════════════════════════════════════════════════

export type TabId = "scenes" | "script" | "characters" | "settings";

export interface StoryboardState {
  // Projects
  projects: StoryboardProject[];
  selectedProjectId: string | null;
  isLoading: boolean;
  error: string | null;
  
  // UI State
  activeTab: TabId;
  showCreateDialog: boolean;
  showExportDialog: boolean;
  showSceneEditor: boolean;
  showImagePreview: boolean;
  
  // Scene Editor
  editingSceneId: string | null;
  
  // Image Preview
  previewSceneId: string | null;
  previewImageUrl: string | null;
  
  // Pipeline
  isPipelineRunning: boolean;
  pipelineProgress: number;
  pipelineMessage: string;
  generatingSceneIds: Set<string>;
  
  // Script Editing
  isEditingScript: boolean;
  scriptDraft: string;
  
  // Playback
  isPlaying: boolean;
  playbackSceneIndex: number;
  playbackProgress: number;
  playbackMuted: boolean;
  playbackVolume: number;
  
  // Form State
  createForm: CreateProjectFormData;
}

export interface CreateProjectFormData {
  name: string;
  prompt: string;
  platform: Platform;
  targetDuration: number;
  imageStyle: string;
  imageBackend: ImageBackend;
  aspectRatio: string;
  ttsProvider: TtsProvider;
  ttsVoice: string;    // Voice actor ID
  ttsModel: string;    // Quality model ID
  selectedCharacterIds: string[];  // Selected character IDs for the project
}

export const DEFAULT_CREATE_FORM: CreateProjectFormData = {
  name: "",
  prompt: "",
  platform: "youtube",
  targetDuration: 5,
  imageStyle: "cinematic",
  imageBackend: DEFAULT_IMAGE_MODEL, // Will be overridden with actual model from DB
  aspectRatio: "16:9",
  ttsProvider: "elevenlabs",
  ttsVoice: "",                      // Will be set from useTTSModels
  ttsModel: DEFAULT_TTS_MODEL,       // Default model for quality
  selectedCharacterIds: [],          // No characters selected by default
};

// ═══════════════════════════════════════════════════════════════
// HELPER FUNCTIONS
// ═══════════════════════════════════════════════════════════════

export function generateProjectId(): string {
  return `storyboard-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function generateSceneId(): string {
  return `scene-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyProject(name: string, platform: Platform = "youtube"): StoryboardProject {
  const preset = PLATFORM_PRESETS[platform];
  return {
    id: generateProjectId(),
    name,
    prompt: "",
    targetDuration: preset.defaultDuration,
    platform,
    aspectRatio: preset.aspectRatio,
    imageStyle: "cinematic",
    imageBackend: DEFAULT_IMAGE_MODEL, // Will be overridden with model from DB
    language: "en",
    ttsProvider: "elevenlabs",
    ttsVoice: "",           // Voice actor ID - set from useTTSModels
    ttsModel: DEFAULT_TTS_MODEL, // Quality model ID
    scenes: [],
    characters: [],
    status: "draft",
    progress: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function getTotalDuration(scenes: StoryboardScene[]): number {
  return scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
}

export function getStatusColor(status: ProjectStatus): string {
  switch (status) {
    case "complete": return "#22c55e";
    case "generating": return "#eab308";
    case "scripting": return "#3b82f6";
    case "splitting": return "#8b5cf6";
    case "failed": return "#ef4444";
    default: return "#6b7280";
  }
}

export function getStatusLabel(status: ProjectStatus): string {
  switch (status) {
    case "draft": return "Draft";
    case "scripting": return "Writing Script";
    case "splitting": return "Creating Scenes";
    case "generating": return "Generating Images";
    case "complete": return "Complete";
    case "failed": return "Failed";
    default: return status;
  }
}
