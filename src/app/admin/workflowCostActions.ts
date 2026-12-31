'use server';

import { calculateWorkflowCost as calculateCost } from '@/lib/workflowUtils';

/**
 * Server action wrapper for calculateWorkflowCost
 * This keeps the Prisma/DB code on the server side only
 * 
 * NOTE: Server actions can't use imported TypeScript types in signatures
 * Import types directly from '@/lib/workflowUtils' in client code
 */
export async function calculateWorkflowCost(
    nodes: Array<{ id: string; type: string; data: { modelId?: string; count?: number } }>,
    edges: Array<{ source: string; target: string }>
) {
    return calculateCost(nodes as any, edges as any);
}
