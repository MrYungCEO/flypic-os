/**
 * Design Agent Module - Unified Export
 * 
 * Import from '@/lib/design-agent' for all design agent functionality.
 */

// Core agent
export { 
  runDesignAgent, 
  runSimpleAgent,
  calculateAgentCost,
  type DesignAgentContext,
  type DesignAgentResult,
} from './agent';

// Tools
export {
  DESIGN_TOOLS,
  executeDesignTool,
} from './tools';

// History Service
export {
  saveInteraction,
  saveUserMessage,
  saveAgentResponse,
  getHistory,
  getRecentInteractions,
  getDashboardStats,
  getGeneratedImages,
  getConversation,
  deleteConversation,
  searchHistory,
  cleanupOldHistory,
  type ChatMessage,
  type Conversation,
  type HistoryQueryOptions,
  type HistoryResult,
  type DashboardStats,
} from './history-service';

// Brand Context
export {
  buildSystemPrompt,
  VOICE_STYLE_DESCRIPTIONS,
} from './brand-context';

// Model Registry
export {
  resolveModelId,
  recommendModelForTask,
  getAgentModelContext,
  getAllImageModels,
  type ModelInfo,
} from './model-registry';
