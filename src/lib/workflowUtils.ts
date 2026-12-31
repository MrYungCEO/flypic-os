import { getNodeTypeCost, getModelCost } from './creditCostService';

export interface CostNode {
    id: string;
    type: string;
    data: any;
}

export interface CostEdge {
    source: string;
    target: string;
}

export interface NodeCostStats {
    runCount: number;
    cost: number;
    outputCardinality: number;
}

export interface WorkflowCostResult {
    totalCost: number;
    nodeStats: Record<string, NodeCostStats>;
}

export async function calculateWorkflowCost(
    nodes: CostNode[],
    edges: CostEdge[]
): Promise<WorkflowCostResult> {
    const nodeStats: Record<string, NodeCostStats> = {};

    // Pre-fetch default node type costs
    const aiTextCost = await getNodeTypeCost('ai-text');
    const aiImageCost = await getNodeTypeCost('ai-image');
    const aiVideoCost = await getNodeTypeCost('ai-video');
    const motionControlCost = await getNodeTypeCost('motion-control');
    const telegramCost = await getNodeTypeCost('telegram');

    // Pre-fetch per-model costs for nodes that have a model selected
    const modelCosts: Record<string, number> = {};
    for (const node of nodes) {
        const modelId = node.data?.model || node.data?.videoModel;
        if (modelId && !modelCosts[modelId]) {
            if (node.type === 'ai-text') {
                modelCosts[modelId] = await getModelCost(modelId, 'text');
            } else if (node.type === 'ai-image') {
                modelCosts[modelId] = await getModelCost(modelId, 'image');
            } else if (node.type === 'ai-video') {
                modelCosts[modelId] = await getModelCost(modelId, 'video');
            } else if (node.type === 'motion-control') {
                modelCosts[modelId] = await getModelCost(modelId, 'video');
            }
        }
    }

    // Initialize stats
    nodes.forEach(node => {
        nodeStats[node.id] = {
            runCount: 0,
            cost: 0,
            outputCardinality: 1 // Default to 1 (run once)
        };
    });

    // Build adjacency for traversal (Source -> Targets)
    const adj: Record<string, string[]> = {};
    const inDegree: Record<string, number> = {};

    nodes.forEach(n => {
        adj[n.id] = [];
        inDegree[n.id] = 0;
    });

    edges.forEach(e => {
        if (adj[e.source]) adj[e.source].push(e.target);
        if (typeof inDegree[e.target] !== 'undefined') inDegree[e.target]++;
    });

    // Topological sort (Kahn's algorithm)
    const queue: string[] = [];
    nodes.forEach(n => {
        if (inDegree[n.id] === 0) queue.push(n.id);
    });

    const sortedOrder: string[] = [];
    while (queue.length > 0) {
        const u = queue.shift()!;
        sortedOrder.push(u);

        if (adj[u]) {
            adj[u].forEach(v => {
                inDegree[v]--;
                if (inDegree[v] === 0) queue.push(v);
            });
        }
    }

    // Iterate in topological order to propagate cardinality
    // If cycles exist, those nodes won't be in sortedOrder (or we handle them poorly). 
    // We'll iterate strictly over the sorted list. Any node not in list is part of cycle or unreachable (shouldn't happen in well-formed DAG)
    // For simplicity, we fallback to original list if sort fails to capture all? No, just process what we have.
    // Actually, if cycles exist, cost is infinite or undefined. We assume DAG.

    const processOrder = sortedOrder.length === nodes.length ? sortedOrder : nodes.map(n => n.id); // Fallback to list order if cycles, just to show something.

    // Second pass: Calculate stats
    // We need to keep track of 'inputCardinality' for each node.
    // inputCardinality = Max(outputCardinality of all incoming nodes).
    // If no incoming nodes, inputCardinality = 1.

    // Map to store inputs per node
    const incomingValidCards: Record<string, number[]> = {};

    processOrder.forEach(nodeId => {
        const node = nodes.find(n => n.id === nodeId);
        if (!node) return;

        // Determine Input Cardinality
        const incoming = incomingValidCards[nodeId] || [];
        // If multiple inputs, we assume they are zipped/combined. 
        // The standard logic is we run for the Maximum length of inputs (e.g. if one input has 2 items, and another has 3, we run 3 times? Or 3 if zipped, reusing last? Or cartesian?)
        // Let's assume Maximum for now (standard parallelism).
        const inputCardinality = incoming.length > 0 ? Math.max(...incoming) : 1;

        let runCount = inputCardinality;
        let costPerRun = 0;
        let outputMultiplier = 1;

        // Apply Node-Specific Logic
        switch (node.type) {
            case 'list-picker':
                // List Picker ignores input cardinality (usually a root, or just passes through if triggered)
                // Actually if it has input, it might run multiple times? No, List Picker is usually a source.
                // Output Card = number of items picked.
                if (node.data.pickCount) {
                    outputMultiplier = node.data.pickCount;
                }
                // Also node.data.listItems length doesn't matter unless selectionMode is 'all' (not implemented yet for list-picker)
                // Wait, list picker doesn't multiply runCount?
                // Logic: It produces N outputs ONCE.
                // So RunCount = 1 (it's a source usually).
                // OutputCard = pickCount.
                if (incoming.length === 0) {
                    runCount = 1;
                }
                // If it has inputs, it runs N times, producing P picks each time? 
                // Rare case. Let's assume standard behavior:
                // It produces `pickCount` items.
                // So `outputCardinality` = runCount * pickCount.
                break;

            case 'image-set':
                // Similar to list picker
                if (incoming.length === 0) runCount = 1;
                const count = (node.data.mode === 'all')
                    ? (node.data.images?.length || 1)
                    : (node.data.pickCount || 1);
                outputMultiplier = count;
                // It costs 0.
                break;

            case 'ai-text':
                // Use pre-fetched cost from database
                // Runs = InputCard.
                // Multipliers:
                // - rerunEnabled (Loop): runCount *= runTimes
                // - multiOutput: OutputCard *= outputCount

                let localRuns = 1;
                if (node.data.rerunEnabled && node.data.runTimes) {
                    localRuns = node.data.runTimes;
                }

                // Total runs vs "Output" runs?
                // The node "executes" `runCount * localRuns` times.
                // Cost is proportional to executions.
                runCount = runCount * localRuns;
                costPerRun = (node.data?.model && modelCosts[node.data.model] !== undefined) ? modelCosts[node.data.model] : aiTextCost;

                if (node.data.multiOutput && node.data.outputCount) {
                    outputMultiplier = node.data.outputCount;
                }
                // JSON output: 1 API call produces N items (cost = 1 call, output cardinality = N)
                if (node.data.jsonOutput && node.data.jsonOutputCount) {
                    outputMultiplier = node.data.jsonOutputCount;
                    // Don't multiply runCount — it's a single API call
                }
                // Note: outputMultiplier applies to the *result* of the run.
                // If we ran 5 times (input=1, loop=5), and each produced 1 output, outputCard=5.
                // If input=2, loop=5 -> run=10. Output=10.

                // Special case: `localRuns` is folded into `runCount` for cost,
                // and `outputMultiplier` handles strict output expansion (like 'multiOutput' array).
                // But `loop` (rerun) IS an output expansion in time.
                // So runCount accounts for the loop.
                // outputMultiplier accounts for 'multiOutput' (which is array output).
                // If multiOutput is true, it returns ONE array item containing N strings?
                // Or does it iterate downstream N times?
                // Current implementation of 'multi-output': downstream iterates N times.
                // So yes, it multiplies cardinality.
                break;

            case 'ai-image':
                // `imageCount` determines how many images per prompt (batch).
                const imgsPerRun = node.data.imageCount || 1;

                // Loop mode: generates imageLoopCount independent iterations
                let imageLoopMultiplier = 1;
                if (node.data.imageLoopEnabled && node.data.imageLoopCount) {
                    imageLoopMultiplier = node.data.imageLoopCount;
                }

                // runCount already represents how many times the node executes.
                // Loop multiplier increases execution count.
                runCount = runCount * imageLoopMultiplier;
                const perImageCost = (node.data?.model && modelCosts[node.data.model] !== undefined) ? modelCosts[node.data.model] : aiImageCost;
                costPerRun = perImageCost * imgsPerRun;

                // Output cardinality: each run produces imgsPerRun images.
                // Since loop is already folded into runCount, outputMultiplier
                // only needs to account for batch size (imgsPerRun), not loop again.
                // totalOutputCard = runCount * outputMultiplier
                //   e.g. input=1, loop=3, batch=1 → runCount=3, outputMultiplier=1 → output=3
                //   e.g. input=1, loop=3, batch=2 → runCount=3, outputMultiplier=2 → output=6
                if (imgsPerRun > 1) {
                    outputMultiplier = imgsPerRun;
                }
                break;

            case 'ai-video': {
                const videoModelId = node.data?.videoModel || node.data?.model;
                costPerRun = (videoModelId && modelCosts[videoModelId] !== undefined)
                    ? modelCosts[videoModelId]
                    : aiVideoCost;
                // Videos produce 1 output per run
                break;
            }

            case 'motion-control':
                costPerRun = motionControlCost;
                break;

            case 'telegram':
                // Use pre-fetched cost for telegram sends
                costPerRun = telegramCost;
                // Telegram typically sends messages/images based on input
                // Cost is per message/image sent
                break;

            default:
                // Pass through
                break;
        }

        const totalNodeCost = runCount * costPerRun;
        const totalOutputCard = runCount * outputMultiplier;

        nodeStats[nodeId] = {
            runCount,
            cost: totalNodeCost,
            outputCardinality: totalOutputCard
        };

        // Propagate to children
        if (adj[nodeId]) {
            adj[nodeId].forEach(childId => {
                if (!incomingValidCards[childId]) incomingValidCards[childId] = [];
                incomingValidCards[childId].push(totalOutputCard);
            });
        }
    });

    // Sum total cost
    const totalCost = Object.values(nodeStats).reduce((acc, stat) => acc + stat.cost, 0);

    return { totalCost, nodeStats };
}
