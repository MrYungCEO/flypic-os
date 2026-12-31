/**
 * Character System Types — Full Character Management for Consistent Generation
 */

// ═══════════════════════════════════════════════════════════════
// CORE CHARACTER TYPES
// ═══════════════════════════════════════════════════════════════

export interface CharacterImage {
  id: string;
  url: string;
  label?: string;
  isPrimary: boolean;
  uploadedAt: number;
}

export interface Character {
  id: string;
  userId: string;
  name: string;
  description: string;
  appearance: string;           // Detailed visual description for prompts
  personality?: string;         // Optional personality traits
  tags: string[];               // For organization/filtering
  images: CharacterImage[];     // Reference images
  primaryImageId?: string;      // Which image is the main reference
  color: string;                // UI accent color
  createdAt: number;
  updatedAt: number;
}

// ═══════════════════════════════════════════════════════════════
// CHARACTER CREATION / UPDATE
// ═══════════════════════════════════════════════════════════════

export interface CreateCharacterInput {
  name: string;
  description: string;
  appearance: string;
  personality?: string;
  tags?: string[];
  color?: string;
  imageUrl?: string;            // Initial reference image URL
  imageFile?: File;             // Or upload a file
}

export interface UpdateCharacterInput {
  id: string;
  name?: string;
  description?: string;
  appearance?: string;
  personality?: string;
  tags?: string[];
  color?: string;
  primaryImageId?: string;
}

export interface AddCharacterImageInput {
  characterId: string;
  imageUrl?: string;
  imageFile?: File;
  label?: string;
  isPrimary?: boolean;
}

// ═══════════════════════════════════════════════════════════════
// API RESPONSES
// ═══════════════════════════════════════════════════════════════

export interface CharacterListResponse {
  success: boolean;
  characters: Character[];
  total: number;
}

export interface CharacterResponse {
  success: boolean;
  character?: Character;
  error?: string;
}

export interface CharacterImageResponse {
  success: boolean;
  image?: CharacterImage;
  error?: string;
}

// ═══════════════════════════════════════════════════════════════
// CHARACTER REF FOR GENERATION (simplified for prompts)
// ═══════════════════════════════════════════════════════════════

export interface CharacterPromptRef {
  name: string;
  appearance: string;
  referenceImageUrl?: string;
}

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════

export function generateCharacterId(): string {
  return `char-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function generateImageId(): string {
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const DEFAULT_COLORS = [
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
  return DEFAULT_COLORS[Math.floor(Math.random() * DEFAULT_COLORS.length)];
}

export function createEmptyCharacter(userId: string, name: string = 'New Character'): Character {
  return {
    id: generateCharacterId(),
    userId,
    name,
    description: '',
    appearance: '',
    tags: [],
    images: [],
    color: getRandomColor(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

/**
 * Get ALL image URLs from a character's images array
 */
export function getAllCharacterImageUrls(character: Character): string[] {
  return character.images.map(img => img.url).filter(Boolean);
}

/**
 * Get the primary reference image URL for a character
 */
export function getPrimaryImageUrl(character: Character): string | undefined {
  if (character.primaryImageId) {
    const img = character.images.find(i => i.id === character.primaryImageId);
    if (img) return img.url;
  }
  // Fallback to first image or one marked as primary
  const primary = character.images.find(i => i.isPrimary);
  return primary?.url || character.images[0]?.url;
}

/**
 * Convert a Character to a prompt-friendly reference
 */
export function toPromptRef(character: Character): CharacterPromptRef {
  return {
    name: character.name,
    appearance: character.appearance || character.description,
    referenceImageUrl: getPrimaryImageUrl(character),
  };
}

/**
 * Build a character consistency prompt segment
 */
export function buildCharacterPrompt(characters: Character[]): string {
  if (characters.length === 0) return '';
  
  const charDescriptions = characters.map(c => {
    const desc = c.appearance || c.description;
    return `Character "${c.name}": ${desc}`;
  }).join('\n\n');
  
  return `
IMPORTANT - Maintain strict visual consistency for these characters:

${charDescriptions}

Each character must look EXACTLY as described throughout all scenes. Pay attention to:
- Face structure and features
- Hair color, style, and length  
- Body type and proportions
- Clothing and accessories
- Any distinctive features or markings
`;
}
