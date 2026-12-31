'use client';

import { Bot, Sparkles, Wand2 } from 'lucide-react';

interface TypingIndicatorProps {
  variant?: 'default' | 'generating' | 'thinking';
  message?: string;
}

export default function TypingIndicator({
  variant = 'default',
  message,
}: TypingIndicatorProps) {
  return (
    <div className="flex justify-start animate-in slide-in-from-bottom-2 fade-in duration-300">
      <div className="flex gap-3">
        {/* Avatar */}
        <div
          className="flex-shrink-0 w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center"
          style={{
            boxShadow: '0 0 20px rgba(168, 85, 247, 0.2)',
          }}
        >
          <Bot className="w-4 h-4 text-purple-400" />
        </div>

        {/* Typing Bubble */}
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl rounded-tl-sm p-4">
          {/* Header */}
          <div className="flex items-center gap-2 mb-2.5 pb-2 border-b border-white/5">
            {variant === 'generating' ? (
              <>
                <Wand2 className="w-3 h-3 text-pink-400 animate-pulse" />
                <span className="text-[10px] uppercase tracking-wider text-pink-400/80 font-medium">
                  Generating Image
                </span>
              </>
            ) : variant === 'thinking' ? (
              <>
                <Sparkles className="w-3 h-3 text-purple-400" />
                <span className="text-[10px] uppercase tracking-wider text-purple-400/80 font-medium">
                  Thinking...
                </span>
              </>
            ) : (
              <>
                <Sparkles className="w-3 h-3 text-purple-400" />
                <span className="text-[10px] uppercase tracking-wider text-purple-400/80 font-medium">
                  Design Agent
                </span>
              </>
            )}
          </div>

          {/* Content */}
          {message ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-neutral-400">{message}</span>
              <div className="flex gap-1">
                <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                <span className="w-1.5 h-1.5 bg-purple-400 rounded-full animate-bounce" />
              </div>
            </div>
          ) : variant === 'generating' ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                {/* Shimmer Progress Bar */}
                <div className="flex-1 h-2 bg-white/5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 via-pink-500 to-purple-500 rounded-full animate-shimmer"
                    style={{
                      width: '60%',
                      backgroundSize: '200% 100%',
                    }}
                  />
                </div>
              </div>
              <span className="text-xs text-neutral-500">Creating your design...</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-h-[24px]">
              {/* Premium Typing Dots */}
              <div className="flex gap-1.5">
                <span
                  className="w-2 h-2 rounded-full animate-typing-dot"
                  style={{
                    background: 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)',
                    animationDelay: '0ms',
                  }}
                />
                <span
                  className="w-2 h-2 rounded-full animate-typing-dot"
                  style={{
                    background: 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)',
                    animationDelay: '150ms',
                  }}
                />
                <span
                  className="w-2 h-2 rounded-full animate-typing-dot"
                  style={{
                    background: 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)',
                    animationDelay: '300ms',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
