/**
 * Unified Asset System Types
 * Characters, Locations, and Props for consistent image generation
 */

// ═══════════════════════════════════════════════════════════════
// CORE ASSET TYPES
// ═══════════════════════════════════════════════════════════════

export type AssetType = 'character' | 'location' | 'prop';

export interface AssetImage {
  id: string;
  url: string;
  label?: string;
  isPrimary: boolean;
  uploadedAt: number;
}

export interface BaseAsset {
  id: string;
  userId: string;
  type: AssetType;
  name: string;
  description: string;
  tags: string[];
  images: AssetImage[];
  primaryImageId?: string;
  color: string;
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
}

// ═══════════════════════════════════════════════════════════════
// SPECIFIC ASSET TYPES
// ═══════════════════════════════════════════════════════════════

export interface CharacterAsset extends BaseAsset {
  type: 'character';
  appearance: string;           // Detailed visual description
  personality?: string;         // Personality traits
  outfit?: string;             // Default outfit
  pose?: string;               // Default pose
}

export interface LocationAsset extends BaseAsset {
  type: 'location';
  environment: string;          // Detailed environment description
  lighting?: string;           // Lighting conditions
  timeOfDay?: string;          // Day, night, sunset, etc.
  weather?: string;            // Weather conditions
  style?: string;              // Art style for location
}

export interface PropAsset extends BaseAsset {
  type: 'prop';
  details: string;             // Detailed prop description
  material?: string;           // Material/texture
  size?: string;               // Relative size
  style?: string;              // Art style
}

export type Asset = CharacterAsset | LocationAsset | PropAsset;

// ═══════════════════════════════════════════════════════════════
// CREATE / UPDATE INPUTS
// ═══════════════════════════════════════════════════════════════

export interface CreateAssetInput {
  type: AssetType;
  name: string;
  description: string;
  tags?: string[];
  color?: string;
  isPinned?: boolean;
  imageUrl?: string;
  imageFile?: File;
  // Character specific
  appearance?: string;
  personality?: string;
  outfit?: string;
  pose?: string;
  // Location specific
  environment?: string;
  lighting?: string;
  timeOfDay?: string;
  weather?: string;
  // Prop specific
  details?: string;
  material?: string;
  size?: string;
  style?: string;
}

export interface UpdateAssetInput {
  id: string;
  name?: string;
  description?: string;
  tags?: string[];
  color?: string;
  isPinned?: boolean;
  primaryImageId?: string;
  // Character specific
  appearance?: string;
  personality?: string;
  outfit?: string;
  pose?: string;
  // Location specific
  environment?: string;
  lighting?: string;
  timeOfDay?: string;
  weather?: string;
  // Prop specific
  details?: string;
  material?: string;
  size?: string;
  style?: string;
}

export interface AddAssetImageInput {
  assetId: string;
  imageUrl?: string;
  imageFile?: File;
  label?: string;
  isPrimary?: boolean;
}

// ═══════════════════════════════════════════════════════════════
// API RESPONSES
// ═══════════════════════════════════════════════════════════════

export interface AssetListResponse {
  success: boolean;
  assets: Asset[];
  total: number;
}

export interface AssetResponse {
  success: boolean;
  asset?: Asset;
  error?: string;
}

export interface AssetImageResponse {
  success: boolean;
  image?: AssetImage;
  error?: string;
}

// ═══════════════════════════════════════════════════════════════
// FILTER / CATEGORY
// ═══════════════════════════════════════════════════════════════

export type AssetCategory = 'all' | 'pinned' | 'characters' | 'locations' | 'props';

export interface AssetFilters {
  category: AssetCategory;
  search: string;
  tags: string[];
}

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════

export function generateAssetId(type: AssetType): string {
  const prefix = type === 'character' ? 'char' : type === 'location' ? 'loc' : 'prop';
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function generateImageId(): string {
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const ASSET_COLORS = [
  '#8B5CF6', // Purple
  '#EC4899', // Pink
  '#3B82F6', // Blue
  '#10B981', // Green
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#6366F1', // Indigo
  '#14B8A6', // Teal
  '#F97316', // Orange
  '#84CC16', // Lime
];

export function getRandomColor(): string {
  return ASSET_COLORS[Math.floor(Math.random() * ASSET_COLORS.length)];
}

export function createEmptyAsset(userId: string, type: AssetType, name: string = 'New Asset'): Asset {
  const base: BaseAsset = {
    id: generateAssetId(type),
    userId,
    type,
    name,
    description: '',
    tags: [],
    images: [],
    color: getRandomColor(),
    isPinned: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  switch (type) {
    case 'character':
      return { ...base, type: 'character', appearance: '' } as CharacterAsset;
    case 'location':
      return { ...base, type: 'location', environment: '' } as LocationAsset;
    case 'prop':
      return { ...base, type: 'prop', details: '' } as PropAsset;
  }
}

export function getPrimaryImageUrl(asset: Asset): string | undefined {
  if (asset.primaryImageId) {
    const img = asset.images.find(i => i.id === asset.primaryImageId);
    if (img) return img.url;
  }
  const primary = asset.images.find(i => i.isPrimary);
  return primary?.url || asset.images[0]?.url;
}

export function getAssetPromptDescription(asset: Asset): string {
  switch (asset.type) {
    case 'character':
      return (asset as CharacterAsset).appearance || asset.description;
    case 'location':
      return (asset as LocationAsset).environment || asset.description;
    case 'prop':
      return (asset as PropAsset).details || asset.description;
  }
}

/**
 * Build a prompt segment from selected assets
 */
export function buildAssetsPrompt(assets: Asset[]): string {
  if (assets.length === 0) return '';

  const characters = assets.filter(a => a.type === 'character') as CharacterAsset[];
  const locations = assets.filter(a => a.type === 'location') as LocationAsset[];
  const props = assets.filter(a => a.type === 'prop') as PropAsset[];

  const parts: string[] = [];

  if (characters.length > 0) {
    parts.push(`
CHARACTERS (maintain strict visual consistency):
${characters.map(c => `- "${c.name}": ${c.appearance || c.description}${c.outfit ? ` Wearing: ${c.outfit}` : ''}${c.pose ? ` Pose: ${c.pose}` : ''}`).join('\n')}
`);
  }

  if (locations.length > 0) {
    parts.push(`
LOCATION/SETTING:
${locations.map(l => `- "${l.name}": ${l.environment || l.description}${l.lighting ? ` Lighting: ${l.lighting}` : ''}${l.timeOfDay ? ` Time: ${l.timeOfDay}` : ''}${l.weather ? ` Weather: ${l.weather}` : ''}`).join('\n')}
`);
  }

  if (props.length > 0) {
    parts.push(`
PROPS/OBJECTS:
${props.map(p => `- "${p.name}": ${p.details || p.description}${p.material ? ` Material: ${p.material}` : ''}`).join('\n')}
`);
  }

  return parts.join('\n');
}

// ═══════════════════════════════════════════════════════════════
// ICONS & UI HELPERS
// ═══════════════════════════════════════════════════════════════

export const ASSET_TYPE_CONFIG = {
  character: {
    label: 'Characters',
    singular: 'Character',
    icon: 'Users',
    placeholder: 'A young woman with...',
    fields: ['appearance', 'personality', 'outfit', 'pose'],
  },
  location: {
    label: 'Locations',
    singular: 'Location',
    icon: 'MapPin',
    placeholder: 'A cozy coffee shop...',
    fields: ['environment', 'lighting', 'timeOfDay', 'weather', 'style'],
  },
  prop: {
    label: 'Props',
    singular: 'Prop',
    icon: 'Package',
    placeholder: 'A vintage camera...',
    fields: ['details', 'material', 'size', 'style'],
  },
} as const;
