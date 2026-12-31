'use client';

import { FC, memo } from 'react';
import {
    BaseEdge,
    EdgeLabelRenderer,
    getBezierPath,
    useReactFlow,
    type EdgeProps,
} from '@xyflow/react';
import { X } from 'lucide-react';

const CustomEdge: FC<EdgeProps> = ({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    style = {},
    markerEnd,
}) => {
    const { setEdges } = useReactFlow();
    const [edgePath, labelX, labelY] = getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
    });

    const onEdgeDelete = () => {
        setEdges((edges) => edges.filter((edge) => edge.id !== id));
    };

    return (
        <>
            <BaseEdge 
                path={edgePath} 
                markerEnd={markerEnd} 
                style={{ 
                    ...style, 
                    stroke: '#a855f7', 
                    strokeWidth: 2,
                }} 
            />
            <EdgeLabelRenderer>
                <div
                    style={{
                        position: 'absolute',
                        transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
                        pointerEvents: 'all',
                    }}
                    className="nodrag nopan"
                >
                    <button
                        className="group relative w-5 h-5 bg-neutral-900/90 hover:bg-red-500 border border-white/20 hover:border-red-400 rounded-full flex items-center justify-center transition-all duration-200 shadow-lg hover:shadow-red-500/30 hover:scale-110 backdrop-blur-sm"
                        onClick={onEdgeDelete}
                        title="Delete connection"
                    >
                        <X className="w-2.5 h-2.5 text-neutral-400 group-hover:text-white transition-colors" />
                    </button>
                </div>
            </EdgeLabelRenderer>
        </>
    );
};

export default memo(CustomEdge);
