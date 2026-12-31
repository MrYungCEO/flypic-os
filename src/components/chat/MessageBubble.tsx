'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Bot, User, Sparkles, Copy, Check, RefreshCw, AlertCircle, Clock, ImageIcon } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

export interface MessageBubbleProps {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
  toolsUsed?: string[];
  timestamp?: Date;
  status?: 'sending' | 'sent' | 'error';
  onRetry?: () => void;
  onImageClick?: (url: string) => void;
}

export default function MessageBubble({
  id,
  role,
  content,
  images = [],
  toolsUsed = [],
  timestamp,
  status = 'sent',
  onRetry,
  onImageClick,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = role === 'user';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Helper to extract text content from AI SDK message format
  const getTextContent = (content: any): string => {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .filter((p: any) => p.type === 'text')
        .map((p: any) => p.text)
        .join('');
    }
    return String(content || '');
  };

  const textContent = getTextContent(content);

  return (
    <div
      className={`flex ${isUser ? 'justify-end' : 'justify-start'} animate-in slide-in-from-bottom-2 fade-in duration-300`}
    >
      <div className={`max-w-[85%] md:max-w-[75%] flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
        {/* Avatar */}
        <div
          className={`flex-shrink-0 w-8 h-8 rounded-xl flex items-center justify-center shadow-lg ${
            isUser
              ? 'bg-gradient-to-br from-purple-500 to-pink-500'
              : 'bg-white/5 border border-white/10'
          }`}
          style={{
            boxShadow: isUser
              ? '0 0 20px rgba(168, 85, 247, 0.3)'
              : '0 0 20px rgba(255, 255, 255, 0.05)',
          }}
        >
          {isUser ? (
            <User className="w-4 h-4 text-white" />
          ) : (
            <Bot className="w-4 h-4 text-purple-400" />
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          {/* Message Bubble */}
          <div
            className={`relative rounded-2xl p-4 text-sm leading-relaxed ${
              isUser
                ? 'bg-gradient-to-r from-purple-600 via-purple-500 to-pink-500 text-white rounded-tr-sm shadow-lg shadow-purple-500/20'
                : 'bg-white/5 backdrop-blur-xl border border-white/10 text-neutral-200 rounded-tl-sm'
            }`}
          >
            {/* Status Indicator for User Messages */}
            {isUser && status === 'sending' && (
              <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-yellow-500/20 flex items-center justify-center">
                <Clock className="w-2.5 h-2.5 text-yellow-400 animate-pulse" />
              </div>
            )}

            {isUser && status === 'error' && (
              <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-red-500/20 flex items-center justify-center">
                <AlertCircle className="w-2.5 h-2.5 text-red-400" />
              </div>
            )}

            {/* Assistant Header */}
            {!isUser && (
              <div className="flex items-center gap-2 mb-2 pb-2 border-b border-white/5">
                <Sparkles className="w-3 h-3 text-purple-400" />
                <span className="text-[10px] uppercase tracking-wider text-purple-400/80 font-medium">
                  Design Agent
                </span>
              </div>
            )}

            {/* Content */}
            <div className="whitespace-pre-wrap break-words">{textContent}</div>

            {/* Generated Images */}
            {images.length > 0 && (
              <div className="mt-4 space-y-3">
                <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                  {images.map((img, idx) => (
                    <div
                      key={idx}
                      onClick={() => onImageClick?.(img)}
                      className="relative w-52 h-52 rounded-xl overflow-hidden border border-white/10 flex-shrink-0 cursor-pointer group hover:scale-[1.02] transition-transform"
                    >
                      <Image
                        src={img}
                        alt={`Generated image ${idx + 1}`}
                        fill
                        className="object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-center pb-3">
                        <span className="text-xs text-white/80">
                          <ImageIcon className="w-3 h-3 inline mr-1" />
                          View
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-green-400/80 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3" />
                  Generated {images.length} image{images.length > 1 ? 's' : ''} with your brand colors
                </p>
              </div>
            )}

            {/* Tools Used Badge */}
            {toolsUsed.length > 0 && images.length === 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {toolsUsed.map((tool, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 text-[10px] bg-purple-500/10 text-purple-400 rounded-full border border-purple-500/20"
                  >
                    {tool.replace(/_/g, ' ')}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Meta Row */}
          <div className={`flex items-center gap-2 px-1 ${isUser ? 'justify-end' : 'justify-start'}`}>
            {/* Timestamp */}
            {timestamp && (
              <span className="text-[10px] text-neutral-500">
                {formatDistanceToNow(timestamp, { addSuffix: true })}
              </span>
            )}

            {/* Actions */}
            {!isUser && status === 'sent' && (
              <button
                onClick={handleCopy}
                className="p-1 text-neutral-500 hover:text-white transition-colors"
                title="Copy"
              >
                {copied ? (
                  <Check className="w-3 h-3 text-green-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            )}

            {/* Error Retry */}
            {status === 'error' && onRetry && (
              <button
                onClick={onRetry}
                className="flex items-center gap-1 px-2 py-0.5 text-[10px] text-red-400 hover:text-red-300 bg-red-500/10 rounded-full transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
