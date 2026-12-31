import { createContext, useContext } from 'react';
import type { WorkflowCostResult } from '@/app/admin/workflowCostActions';

export const WorkflowCostContext = createContext<WorkflowCostResult | null>(null);

export const useWorkflowCost = () => useContext(WorkflowCostContext);
