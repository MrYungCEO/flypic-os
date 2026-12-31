/**
 * Workflow Node Type Contracts
 * 
 * Defines input/output requirements for each node type.
 * Used for validation and auto-wiring.
 */

export type IORequirement = 'required' | 'optional';

export interface NodeContract {
  inputs: {
    text?: IORequirement;
    image?: IORequirement;
    images?: IORequirement;
    video?: IORequirement;
  };
  outputs: {
    text?: boolean;
    texts?: boolean;
    image?: boolean;
    images?: boolean;
    video?: boolean;
  };
}

export const NODE_CONTRACTS: Record<string, NodeContract> = {
  'ai-text': {
    inputs: { text: 'optional', image: 'optional' },
    outputs: { text: true, texts: true }
  },
  'ai-image': {
    inputs: { text: 'required', image: 'optional' },
    outputs: { image: true, images: true }
  },
  'ai-video': {
    inputs: { text: 'required', image: 'optional' },
    outputs: { video: true }
  },
  'motion-control': {
    inputs: { image: 'required', video: 'required' },
    outputs: { video: true }
  },
  'text-input': {
    inputs: {},
    outputs: { text: true }
  },
  'list-picker': {
    inputs: {},
    outputs: { text: true, texts: true }
  },
  'image-set': {
    inputs: {},
    outputs: { image: true, images: true }
  },
  'telegram': {
    inputs: { text: 'optional', images: 'optional' },
    outputs: {}
  },
  'condition': {
    inputs: { text: 'required' },
    outputs: { text: true }
  }
};

export interface ValidationResult {
  valid: boolean;
  missingRequired: string[];
  warnings: string[];
}

export interface NodeConnection {
  sourceId: string;
  targetId: string;
  sourceType?: string;
  targetType?: string;
}

export interface WorkflowNode {
  id: string;
  type: string;
  data?: any;
}

/**
 * Validates a single node's connections against its contract.
 * Returns validation result with missing requirements.
 */
export function validateNode(
  node: WorkflowNode,
  incomingConnections: NodeConnection[],
  allNodes: WorkflowNode[]
): ValidationResult {
  const contract = NODE_CONTRACTS[node.type];
  
  if (!contract) {
    return { valid: true, missingRequired: [], warnings: ['Unknown node type'] };
  }

  const missingRequired: string[] = [];
  const warnings: string[] = [];

  // Check each required input
  const inputs = contract.inputs;
  const requiredInputs = Object.entries(inputs).filter(([_, req]) => req === 'required');

  for (const [inputType, _] of requiredInputs) {
    // Check if there's an incoming connection that provides this input type
    const hasConnection = incomingConnections.some(conn => {
      const sourceNode = allNodes.find(n => n.id === conn.sourceId);
      if (!sourceNode) return false;
      
      const sourceContract = NODE_CONTRACTS[sourceNode.type];
      if (!sourceContract) return false;

      // Check if source provides the needed output type
      if (inputType === 'text' || inputType === 'texts') {
        return sourceContract.outputs.text || sourceContract.outputs.texts;
      }
      if (inputType === 'image' || inputType === 'images') {
        return sourceContract.outputs.image || sourceContract.outputs.images;
      }
      if (inputType === 'video') {
        return sourceContract.outputs.video;
      }
      return false;
    });

    if (!hasConnection) {
      // Special handling: check if node has inline data for the required input
      const hasInlineData = checkInlineData(node, inputType);
      if (!hasInlineData) {
        missingRequired.push(inputType);
      }
    }
  }

  // Type mismatch warnings
  for (const conn of incomingConnections) {
    const sourceNode = allNodes.find(n => n.id === conn.sourceId);
    if (!sourceNode) continue;

    const sourceContract = NODE_CONTRACTS[sourceNode.type];
    if (!sourceContract) continue;

    // Check if connection provides any useful data
    const providesText = sourceContract.outputs.text || sourceContract.outputs.texts;
    const providesImage = sourceContract.outputs.image || sourceContract.outputs.images;
    const providesVideo = sourceContract.outputs.video;

    const acceptsText = inputs.text !== undefined;
    const acceptsImage = inputs.image !== undefined || inputs.images !== undefined;
    const acceptsVideo = inputs.video !== undefined;

    const isUseful = 
      (providesText && acceptsText) ||
      (providesImage && acceptsImage) ||
      (providesVideo && acceptsVideo);

    if (!isUseful) {
      warnings.push(`Connection from ${sourceNode.type} may not be useful - type mismatch`);
    }
  }

  return {
    valid: missingRequired.length === 0,
    missingRequired,
    warnings
  };
}

/**
 * Check if a node has inline data that satisfies a required input.
 */
function checkInlineData(node: WorkflowNode, inputType: string): boolean {
  const data = node.data || {};

  if (inputType === 'text') {
    // ai-image has prompt, ai-text has userPrompt
    return !!(data.prompt || data.userPrompt || data.inputValue);
  }
  if (inputType === 'image') {
    return !!(data.image || data.startFrameImage);
  }
  if (inputType === 'video') {
    return !!(data.videos?.length);
  }
  return false;
}

/**
 * Validates an entire workflow - all nodes and their connections.
 */
export function validateWorkflow(
  nodes: WorkflowNode[],
  connections: NodeConnection[]
): Map<string, ValidationResult> {
  const results = new Map<string, ValidationResult>();

  for (const node of nodes) {
    const incomingConnections = connections.filter(c => c.targetId === node.id);
    results.set(node.id, validateNode(node, incomingConnections, nodes));
  }

  return results;
}

/**
 * Check if two node types are compatible for connection.
 */
export function areTypesCompatible(sourceType: string, targetType: string): boolean {
  const sourceContract = NODE_CONTRACTS[sourceType];
  const targetContract = NODE_CONTRACTS[targetType];

  if (!sourceContract || !targetContract) return true; // Unknown types, allow

  const sourceOutputs = sourceContract.outputs;
  const targetInputs = targetContract.inputs;

  // Check if source provides something target accepts
  if ((sourceOutputs.text || sourceOutputs.texts) && 
      (targetInputs.text !== undefined)) {
    return true;
  }
  if ((sourceOutputs.image || sourceOutputs.images) && 
      (targetInputs.image !== undefined || targetInputs.images !== undefined)) {
    return true;
  }
  if (sourceOutputs.video && targetInputs.video !== undefined) {
    return true;
  }

  return false;
}

/**
 * Get output types for a node type.
 */
export function getNodeOutputTypes(nodeType: string): string[] {
  const contract = NODE_CONTRACTS[nodeType];
  if (!contract) return ['unknown'];

  const outputs: string[] = [];
  if (contract.outputs.text || contract.outputs.texts) outputs.push('text');
  if (contract.outputs.image || contract.outputs.images) outputs.push('image');
  if (contract.outputs.video) outputs.push('video');

  return outputs.length > 0 ? outputs : ['none'];
}

/**
 * Get required input types for a node type.
 */
export function getNodeRequiredInputs(nodeType: string): string[] {
  const contract = NODE_CONTRACTS[nodeType];
  if (!contract) return [];

  return Object.entries(contract.inputs)
    .filter(([_, req]) => req === 'required')
    .map(([type, _]) => type);
}
