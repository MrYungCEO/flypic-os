'use client';

import { memo, useState } from 'react';
import { NodeProps, NodeResizer } from '@xyflow/react';
import { X, GripVertical } from 'lucide-react';

const COLORS = [
    { name: 'yellow', bg: 'bg-amber-500/15', border: 'border-amber-500/30', text: 'text-amber-200', accent: 'bg-amber-400' },
    { name: 'purple', bg: 'bg-violet-500/15', border: 'border-violet-500/30', text: 'text-violet-200', accent: 'bg-violet-400' },
    { name: 'blue', bg: 'bg-blue-500/15', border: 'border-blue-500/30', text: 'text-blue-200', accent: 'bg-blue-400' },
    { name: 'green', bg: 'bg-emerald-500/15', border: 'border-emerald-500/30', text: 'text-emerald-200', accent: 'bg-emerald-400' },
    { name: 'pink', bg: 'bg-pink-500/15', border: 'border-pink-500/30', text: 'text-pink-200', accent: 'bg-pink-400' },
    { name: 'orange', bg: 'bg-orange-500/15', border: 'border-orange-500/30', text: 'text-orange-200', accent: 'bg-orange-400' },
];

function StickyNoteNode({ id, data, selected }: NodeProps) {
    const [isEditing, setIsEditing] = useState(false);
    const nodeData = data as any;
    const colorIdx = nodeData.colorIndex ?? 0;
    const color = COLORS[colorIdx % COLORS.length];
    const content = (nodeData.content as string) || '';
    const onUpdate = nodeData.onUpdate;
    const onDelete = nodeData.onDelete;

    return (
        <>
            <NodeResizer
                minWidth={160}
                minHeight={80}
                isVisible={selected}
                lineClassName="!border-white/20"
                handleClassName="!w-2 !h-2 !bg-white/40 !border-white/60"
            />
            <div className={`relative rounded-xl ${color.bg} border ${color.border} backdrop-blur-sm shadow-lg overflow-hidden transition-all ${selected ? 'ring-1 ring-white/20' : ''}`}
                style={{ minWidth: 160, minHeight: 80, width: '100%', height: '100%' }}
            >
                {/* Top accent bar */}
                <div className={`h-1 ${color.accent} opacity-60`} />

                {/* Header */}
                <div className="flex items-center justify-between px-3 py-1.5">
                    <div className="flex items-center gap-1.5">
                        <GripVertical className="w-3 h-3 text-white/20" />
                        <span className={`text-[9px] font-bold uppercase tracking-wider ${color.text} opacity-60`}>Note</span>
                    </div>
                    <div className="flex items-center gap-1">
                        {/* Color dots */}
                        {COLORS.map((c, i) => (
                            <button
                                key={c.name}
                                onClick={() => onUpdate?.(id, { colorIndex: i })}
                                className={`w-2.5 h-2.5 rounded-full ${c.accent} opacity-60 hover:opacity-100 transition-opacity ${i === colorIdx ? 'ring-1 ring-white/40 opacity-100' : ''}`}
                            />
                        ))}
                        <button
                            onClick={() => onDelete?.(id)}
                            className="ml-1 p-0.5 rounded hover:bg-white/10 text-white/30 hover:text-red-400 transition-colors"
                        >
                            <X className="w-3 h-3" />
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="px-3 pb-3 h-[calc(100%-36px)]">
                    {isEditing ? (
                        <textarea
                            autoFocus
                            value={content}
                            onChange={(e) => onUpdate?.(id, { content: e.target.value })}
                            onBlur={() => setIsEditing(false)}
                            className={`nodrag nopan nowheel w-full h-full bg-transparent border-0 outline-none resize-none text-xs leading-relaxed ${color.text} placeholder-white/20 font-medium`}
                            placeholder="Add your note..."
                            onMouseDown={(e) => e.stopPropagation()}
                        />
                    ) : (
                        <div
                            onClick={() => setIsEditing(true)}
                            className={`w-full h-full text-xs leading-relaxed ${color.text} font-medium cursor-text whitespace-pre-wrap ${!content ? 'opacity-30 italic' : ''}`}
                        >
                            {content || 'Click to add note...'}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}

export default memo(StickyNoteNode);
