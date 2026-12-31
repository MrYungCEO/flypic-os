'use client';

import { useState } from 'react';
import { User, Bot, Image as ImageIcon, Wand2, Palette, Layers, Clock, X } from 'lucide-react';

interface GeneratedImage {
    id: string;
    url: string;
    prompt?: string;
}

interface InteractionMessageProps {
    id: string;
    type: 'user' | 'agent';
    content: string;
    timestamp: string;
    images?: GeneratedImage[];
    toolsUsed?: string[];
    onImageClick?: (imageUrl: string) => void;
}

const toolIcons: Record<string, any> = {
    'image_generation': Wand2,
    'color_palette': Palette,
    'style_transfer': Layers,
    'default': Wand2,
};

export function InteractionMessage({
    id,
    type,
    content,
    timestamp,
    images = [],
    toolsUsed = [],
    onImageClick,
}: InteractionMessageProps) {
    const [expandedImage, setExpandedImage] = useState<string | null>(null);

    const isUser = type === 'user';

    return (
        <>
            <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                {/* Avatar */}
                <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${
                    isUser 
                        ? 'bg-purple-500/20 text-purple-400' 
                        : 'bg-blue-500/20 text-blue-400'
                }`}>
                    {isUser ? <User className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
                </div>

                {/* Message Content */}
                <div className={`flex-1 max-w-[80%] ${isUser ? 'text-right' : 'text-left'}`}>
                    {/* Message Bubble */}
                    <div className={`inline-block p-4 rounded-2xl ${
                        isUser 
                            ? 'bg-purple-600/20 border border-purple-500/20 rounded-tr-sm' 
                            : 'bg-neutral-800/50 border border-white/10 rounded-tl-sm'
                    }`}>
                        <p className="text-white text-sm whitespace-pre-wrap">
                            {content}
                        </p>
                    </div>

                    {/* Generated Images */}
                    {images.length > 0 && (
                        <div className={`mt-3 grid gap-2 ${
                            images.length === 1 ? 'grid-cols-1' : 
                            images.length === 2 ? 'grid-cols-2' : 
                            'grid-cols-2 md:grid-cols-3'
                        }`}>
                            {images.map((image) => (
                                <div
                                    key={image.id}
                                    onClick={() => onImageClick?.(image.url)}
                                    className="relative aspect-square bg-neutral-900/50 rounded-xl overflow-hidden cursor-pointer group border border-white/5 hover:border-purple-500/30 transition-all"
                                >
                                    <img
                                        src={image.url}
                                        alt={image.prompt || 'Generated image'}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                        <ImageIcon className="w-6 h-6 text-white" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Tools Used & Timestamp */}
                    <div className={`mt-2 flex items-center gap-3 flex-wrap ${isUser ? 'justify-end' : 'justify-start'}`}>
                        {/* Tools badges */}
                        {toolsUsed.length > 0 && (
                            <div className="flex items-center gap-1.5">
                                {toolsUsed.map((tool) => {
                                    const ToolIcon = toolIcons[tool] || toolIcons.default;
                                    return (
                                        <span
                                            key={tool}
                                            className="flex items-center gap-1 px-2 py-0.5 bg-neutral-800/50 border border-white/5 rounded-full text-xs text-neutral-400"
                                        >
                                            <ToolIcon className="w-3 h-3" />
                                            {tool.replace('_', ' ')}
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                        
                        {/* Timestamp */}
                        <span className="flex items-center gap-1 text-xs text-neutral-500">
                            <Clock className="w-3 h-3" />
                            {new Date(timestamp).toLocaleTimeString([], { 
                                hour: '2-digit', 
                                minute: '2-digit' 
                            })}
                        </span>
                    </div>
                </div>
            </div>

            {/* Fullscreen Image Modal */}
            {expandedImage && (
                <div 
                    className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
                    onClick={() => setExpandedImage(null)}
                >
                    <button
                        onClick={() => setExpandedImage(null)}
                        className="absolute top-4 right-4 p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors"
                    >
                        <X className="w-6 h-6 text-white" />
                    </button>
                    <img
                        src={expandedImage}
                        alt="Expanded view"
                        className="max-w-full max-h-full object-contain rounded-lg"
                        onClick={(e) => e.stopPropagation()}
                    />
                </div>
            )}
        </>
    );
}

export default InteractionMessage;
