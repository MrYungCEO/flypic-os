'use client';

interface ChatSkeletonProps {
  messageCount?: number;
}

export default function ChatSkeleton({ messageCount = 4 }: ChatSkeletonProps) {
  return (
    <div className="flex flex-col gap-6 p-6 animate-pulse">
      {Array.from({ length: messageCount }).map((_, i) => {
        const isUser = i % 2 === 0;

        return (
          <div
            key={i}
            className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
          >
            <div className={`flex gap-3 max-w-[75%] ${isUser ? 'flex-row-reverse' : ''}`}>
              {/* Avatar Skeleton */}
              <div className="flex-shrink-0 w-8 h-8 rounded-xl bg-white/5 shimmer" />

              {/* Message Skeleton */}
              <div className="flex flex-col gap-1.5">
                <div
                  className={`rounded-2xl p-4 ${
                    isUser
                      ? 'bg-gradient-to-r from-purple-600/30 to-pink-500/30 rounded-tr-sm'
                      : 'bg-white/5 border border-white/5 rounded-tl-sm'
                  }`}
                >
                  {/* Header for assistant */}
                  {!isUser && (
                    <div className="flex items-center gap-2 mb-3 pb-2 border-b border-white/5">
                      <div className="w-3 h-3 rounded bg-purple-500/20 shimmer" />
                      <div className="w-20 h-3 rounded bg-white/10 shimmer" />
                    </div>
                  )}

                  {/* Content Lines */}
                  <div className="space-y-2">
                    <div
                      className="h-4 rounded bg-white/10 shimmer"
                      style={{ width: `${60 + Math.random() * 40}%` }}
                    />
                    {!isUser && (
                      <>
                        <div
                          className="h-4 rounded bg-white/10 shimmer"
                          style={{ width: `${70 + Math.random() * 30}%` }}
                        />
                        <div
                          className="h-4 rounded bg-white/10 shimmer"
                          style={{ width: `${40 + Math.random() * 30}%` }}
                        />
                      </>
                    )}
                  </div>

                  {/* Image Placeholder (for some assistant messages) */}
                  {!isUser && i === messageCount - 1 && (
                    <div className="mt-4 flex gap-3">
                      <div className="w-40 h-40 rounded-xl bg-white/5 shimmer" />
                      <div className="w-40 h-40 rounded-xl bg-white/5 shimmer" />
                    </div>
                  )}
                </div>

                {/* Timestamp Skeleton */}
                <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} px-1`}>
                  <div className="w-16 h-3 rounded bg-white/5 shimmer" />
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Shimmer animation styles */}
      <style jsx global>{`
        .shimmer {
          background: linear-gradient(
            90deg,
            rgba(255, 255, 255, 0.03) 0%,
            rgba(255, 255, 255, 0.08) 50%,
            rgba(255, 255, 255, 0.03) 100%
          );
          background-size: 200% 100%;
          animation: shimmer 1.5s infinite;
        }

        @keyframes shimmer {
          0% {
            background-position: 200% 0;
          }
          100% {
            background-position: -200% 0;
          }
        }
      `}</style>
    </div>
  );
}
