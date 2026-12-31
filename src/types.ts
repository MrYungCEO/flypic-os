// Re-export everything from the canonical types location
// This file exists for backwards compatibility with imports from '@/types'
export * from './types/index';

// Legacy alias - types/index.ts uses AIModel (caps), some code might use AiModel
export type { AIModel as AiModel } from './types/index';
