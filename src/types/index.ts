/**
 * FlyPic Core Types
 */

// ═══════════════════════════════════════════════════════════════
// APP MODES
// ═══════════════════════════════════════════════════════════════

export enum AppMode {
  DASHBOARD = 'dashboard',
  GENERATE = 'generate',
  EDIT = 'edit',
  STORYBOARD = 'storyboard',
  ANGLES = 'angles',
  FACE_SWAP = 'face-swap',
  WORKFLOWS = 'workflows',
  SCHEDULED = 'scheduled',
  BUILDER = 'builder',
  VIDEO = 'video',
  MOTION_TRANSFER = 'motion-transfer',
  DESIGN_AGENT = 'design-agent',
  CHARACTERS = 'characters',
  ASSETS = 'assets',
  LOCATIONS = 'locations',
  PROPS = 'props',
  PROJECTS = 'projects',
  COMMUNITY = 'community',
  HISTORY = 'history',
  SETTINGS = 'settings',
  BILLING = 'billing',
  USAGE = 'usage',
  CROP = 'crop',
  UPSCALE = 'upscale',
  BG_REMOVE = 'bg-remove',
  PROMPT_LIBRARY = 'prompt-library',
  CANVAS = 'canvas',
  SKIN_ENHANCE = 'skin-enhance',
  REFERRALS = 'referrals',
  COURSES = 'courses',
}

// ═══════════════════════════════════════════════════════════════
// GENERATED IMAGE
// ═══════════════════════════════════════════════════════════════

export interface GeneratedImage {
  id: string;
  url: string;
  prompt: string;
  timestamp: number;
  type?: 'generate' | 'edit' | 'storyboard' | 'workflow' | 'video';
  model?: string;
  aspectRatio?: string;
}

// ═══════════════════════════════════════════════════════════════
// STORYBOARD TYPES (Legacy - for old StoryboardTab)
// ═══════════════════════════════════════════════════════════════

export interface StoryboardFrame {
  id: string;
  sceneDescription: string;
  imageUrl?: string;
  isLoading: boolean;
  duration?: number;
}

// ═══════════════════════════════════════════════════════════════
// WORKFLOW TYPES
// ═══════════════════════════════════════════════════════════════

export interface WorkflowInput {
  id: string;
  fieldName: string;
  fieldType: 'text' | 'textarea' | 'select' | 'number' | 'image' | 'toggle';
  label: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  orderIndex: number;
}

export interface Workflow {
  id: string;
  name: string;
  description?: string;
  webhookUrl: string;
  outputType: 'images' | 'video' | 'text';
  outputCount: number;
  icon: string;
  category: string;
  enabled: boolean;
  thumbnail?: string;
  inputs: WorkflowInput[];
}

// ═══════════════════════════════════════════════════════════════
// MODEL TYPES
// ═══════════════════════════════════════════════════════════════

export interface AIModel {
  id: string;
  modelId: string;
  name: string;
  description?: string;
  type: 'image' | 'text' | 'video';
  provider: string;
  tier?: string;
  creditCost?: number;
  isActive: boolean;
  isDefault: boolean;
  iconUrl?: string;
}

// ═══════════════════════════════════════════════════════════════
// RE-EXPORTS
// ═══════════════════════════════════════════════════════════════

export * from './storyboard';
export * from './tasks';

// Characters - export all
export * from './characters';

// Assets - export types only (utility functions conflict with characters)
export type {
  AssetType,
  Asset,
  AssetImage,
  BaseAsset,
  CharacterAsset,
  LocationAsset,
  PropAsset,
  CreateAssetInput,
  UpdateAssetInput,
  AddAssetImageInput,
  AssetListResponse,
  AssetResponse,
  AssetImageResponse,
  AssetCategory,
  AssetFilters,
} from './assets';
// Re-export asset-specific utilities with different names to avoid collision
export {
  generateAssetId,
  generateImageId as generateAssetImageId,
  getRandomColor as getAssetRandomColor,
  getPrimaryImageUrl as getAssetPrimaryImageUrl,
  createEmptyAsset,
  getAssetPromptDescription,
  buildAssetsPrompt,
  ASSET_COLORS,
  ASSET_TYPE_CONFIG,
} from './assets';
