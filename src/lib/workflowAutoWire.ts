/**
 * Workflow Auto-Wire System
 * 
 * Automatically maps outputs from source nodes to appropriate
 * input fields on target nodes based on node type combinations.
 */

import { NODE_CONTRACTS } from './workflowContracts';

/**
 * Auto-mapping configuration.
 * Key format: "sourceType→targetType"
 * Value: mapping of source output path to target input field
 */
export const AUTO_MAPPINGS: Record<string, Record<string, string>> = {
  // Text Input → Various
  'text-input→ai-image': { 'output.text': 'prompt' },
  'text-input→ai-text': { 'output.text': 'userPrompt' },
  'text-input→ai-video': { 'output.text': 'prompt' },
  'text-input→telegram': { 'output.text': 'message' },
  'text-input→condition': { 'output.text': 'input' },

  // AI Text → Various
  'ai-text→ai-image': { 'output.text': 'prompt' },
  'ai-text→ai-text': { 'output.text': 'userPrompt' },
  'ai-text→ai-video': { 'output.text': 'prompt' },
  'ai-text→telegram': { 'output.text': 'message' },
  'ai-text→condition': { 'output.text': 'input' },

  // List Picker → Various
  'list-picker→ai-text': { 'output.text': 'userPrompt' },
  'list-picker→ai-image': { 'output.text': 'prompt' },
  'list-picker→ai-video': { 'output.text': 'prompt' },
  'list-picker→telegram': { 'output.text': 'message' },
  'list-picker→condition': { 'output.text': 'input' },

  // Image Set → Various
  'image-set→ai-image': { 'output.image': 'image' },
  'image-set→ai-text': { 'output.image': 'image' },
  'image-set→ai-video': { 'output.image': 'startFrameImage' },
  'image-set→telegram': { 'output.images': 'images' },
  'image-set→motion-control': { 'output.image': 'image' },

  // AI Image → Various
  'ai-image→telegram': { 'output.images': 'images' },
  'ai-image→ai-video': { 'output.image': 'startFrameImage' },
  'ai-image→motion-control': { 'output.image': 'image' },
  'ai-image→ai-image': { 'output.image': 'image' },
  'ai-image→ai-text': { 'output.image': 'image' },

  // AI Video → Various
  'ai-video→telegram': { 'output.video': 'video' },
  'ai-video→motion-control': { 'output.video': 'video' },

  // Condition → Various (condition outputs the input text to the matched branch)
  'condition→ai-text': { 'output.text': 'userPrompt' },
  'condition→ai-image': { 'output.text': 'prompt' },
  'condition→telegram': { 'output.text': 'message' },
};

export interface AutoWireResult {
  /** The target field to set */
  targetField: string;
  /** The source output path */
  sourcePath: string;
  /** Whether this is a primary (first) mapping */
  isPrimary: boolean;
}

/**
 * Get auto-wire mappings for a connection between two node types.
 */
export function getAutoWireMappings(
  sourceType: string,
  targetType: string
): AutoWireResult[] {
  const key = `${sourceType}→${targetType}`;
  const mapping = AUTO_MAPPINGS[key];

  if (!mapping) {
    // Fallback: infer from contracts
    return inferMappingsFromContracts(sourceType, targetType);
  }

  return Object.entries(mapping).map(([sourcePath, targetField], index) => ({
    targetField,
    sourcePath,
    isPrimary: index === 0
  }));
}

/**
 * Infer mappings when explicit mapping isn't defined.
 * Uses type contracts to find compatible connections.
 */
function inferMappingsFromContracts(
  sourceType: string,
  targetType: string
): AutoWireResult[] {
  const sourceContract = NODE_CONTRACTS[sourceType];
  const targetContract = NODE_CONTRACTS[targetType];

  if (!sourceContract || !targetContract) return [];

  const results: AutoWireResult[] = [];
  let index = 0;

  // Text mapping
  if ((sourceContract.outputs.text || sourceContract.outputs.texts) &&
      targetContract.inputs.text !== undefined) {
    // Determine target field based on target type
    let targetField = 'text';
    if (targetType === 'ai-text') targetField = 'userPrompt';
    if (targetType === 'ai-image') targetField = 'prompt';
    if (targetType === 'ai-video') targetField = 'prompt';
    if (targetType === 'telegram') targetField = 'message';
    if (targetType === 'condition') targetField = 'input';

    results.push({
      targetField,
      sourcePath: sourceContract.outputs.texts ? 'output.texts' : 'output.text',
      isPrimary: index === 0
    });
    index++;
  }

  // Image mapping
  if ((sourceContract.outputs.image || sourceContract.outputs.images) &&
      (targetContract.inputs.image !== undefined || targetContract.inputs.images !== undefined)) {
    let targetField = 'image';
    if (targetType === 'telegram') targetField = 'images';
    if (targetType === 'ai-video') targetField = 'startFrameImage';

    results.push({
      targetField,
      sourcePath: sourceContract.outputs.images ? 'output.images' : 'output.image',
      isPrimary: index === 0
    });
    index++;
  }

  // Video mapping
  if (sourceContract.outputs.video && targetContract.inputs.video !== undefined) {
    results.push({
      targetField: 'video',
      sourcePath: 'output.video',
      isPrimary: index === 0
    });
  }

  return results;
}

/**
 * Suggests the best target node type to connect to a given source.
 */
export function suggestTargetNodeTypes(sourceType: string): string[] {
  const suggestions: string[] = [];
  const sourceContract = NODE_CONTRACTS[sourceType];

  if (!sourceContract) return [];

  for (const [targetType, targetContract] of Object.entries(NODE_CONTRACTS)) {
    if (targetType === sourceType) continue; // Don't suggest self

    // Check compatibility
    const providesText = sourceContract.outputs.text || sourceContract.outputs.texts;
    const providesImage = sourceContract.outputs.image || sourceContract.outputs.images;
    const providesVideo = sourceContract.outputs.video;

    const acceptsText = targetContract.inputs.text !== undefined;
    const acceptsImage = targetContract.inputs.image !== undefined || targetContract.inputs.images !== undefined;
    const acceptsVideo = targetContract.inputs.video !== undefined;

    if ((providesText && acceptsText) ||
        (providesImage && acceptsImage) ||
        (providesVideo && acceptsVideo)) {
      suggestions.push(targetType);
    }
  }

  // Sort by common usage patterns
  const priority = ['ai-image', 'ai-text', 'telegram', 'ai-video', 'condition'];
  suggestions.sort((a, b) => {
    const aIdx = priority.indexOf(a);
    const bIdx = priority.indexOf(b);
    return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
  });

  return suggestions;
}

/**
 * Get the primary output type for a node type (for visual indicators).
 */
export function getPrimaryOutputType(nodeType: string): 'text' | 'image' | 'video' | 'none' {
  const contract = NODE_CONTRACTS[nodeType];
  if (!contract) return 'none';

  // Priority: text > image > video
  if (contract.outputs.text || contract.outputs.texts) return 'text';
  if (contract.outputs.image || contract.outputs.images) return 'image';
  if (contract.outputs.video) return 'video';
  return 'none';
}

/**
 * Get the primary required input type for a node type.
 */
export function getPrimaryInputType(nodeType: string): 'text' | 'image' | 'video' | 'none' {
  const contract = NODE_CONTRACTS[nodeType];
  if (!contract) return 'none';

  const requiredInputs = Object.entries(contract.inputs)
    .filter(([_, req]) => req === 'required')
    .map(([type, _]) => type);

  if (requiredInputs.includes('text')) return 'text';
  if (requiredInputs.includes('image') || requiredInputs.includes('images')) return 'image';
  if (requiredInputs.includes('video')) return 'video';
  return 'none';
}
