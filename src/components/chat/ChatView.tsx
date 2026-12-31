'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useChat } from '@ai-sdk/react';
import {
  Bot,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Settings,
  ImageIcon,
  Loader2,
  AlertCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import Image from 'next/image';
import MessageBubble from './MessageBubble';
import TypingIndicator from './TypingIndicator';
import ChatSkeleton from './ChatSkeleton';
import ConnectionStatus, { ConnectionState } from './ConnectionStatus';
import ChatSessionSelector, { ChatSession } from './ChatSessionSelector';

// ==================== Types ====================

interface BrandContext {
  name?: string;
  industry?: string;
  voice?: string;
  colors?: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
  };
  context?: string;
}

interface ChatViewProps {
  brandContext?: BrandContext;
  isOnboarding?: boolean;
  onOnboardingComplete?: () => void;
  className?: string;
}

interface PendingMessage {
  id: string;
  content: string;
  retryCount: number;
  timestamp: Date;
}

// ==================== Chat View Component ====================

export default function ChatView({
  brandContext,
  isOnboarding = false,
  onOnboardingComplete,
  className = '',
}: ChatViewProps) {
  // Session State
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);

  // Chat State
  const [localInput, setLocalInput] = useState('');
  const [pendingMessages, setPendingMessages] = useState<Map<string, PendingMessage>>(new Map());
  const [connectionState, setConnectionState] = useState<ConnectionState>('online');

  // UI State
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [expandedImage, setExpandedImage] = useState<string | null>(null);

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Chat Hook
  const chatHelpers = useChat({
    api: '/api/design-agent/chat',
    body: {
      brandContext,
      isOnboarding,
      sessionId: currentSessionId,
    },
    onFinish: (message: any) => {
      // Remove from pending if it was a retry
      const lastPending = Array.from(pendingMessages.values()).pop();
      if (lastPending) {
        setPendingMessages((prev) => {
          const next = new Map(prev);
          next.delete(lastPending.id);
          return next;
        });
      }

      // TTS
      if (ttsEnabled && message.role === 'assistant' && !message.toolInvocations) {
        playTTS(getMessageContent(message));
      }
    },
    onError: (error: Error) => {
      console.error('[ChatView] Chat error:', error);
      setConnectionState('reconnecting');

      // Schedule retry
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
      }
      retryTimeoutRef.current = setTimeout(() => {
        setConnectionState('online');
      }, 3000);
    },
  } as any);

  // AI SDK v6: use append instead of sendMessage
  const { messages, append, status, setMessages, isLoading: sdkLoading } = chatHelpers as any;
  const isChatLoading = status === 'streaming' || status === 'submitted' || sdkLoading;

  // ==================== Helper Functions ====================

  const getMessageContent = (m: any): string => {
    if (m.parts && Array.isArray(m.parts)) {
      return m.parts
        .filter((p: any) => p.type === 'text')
        .map((p: any) => p.text)
        .join('');
    }
    return m.content || '';
  };

  const getMessageImages = (m: any): string[] => {
    // Check tool invocations for generated images
    if (m.toolInvocations) {
      for (const invocation of m.toolInvocations) {
        // Handle generate_image tool results
        if (invocation.toolName === 'generate_image' && invocation.result?.images) {
          return invocation.result.images;
        }
        // Handle query_history tool results
        if (invocation.toolName === 'query_history' && invocation.result?.images) {
          return invocation.result.images;
        }
        // Handle edit_image tool results
        if (invocation.toolName === 'edit_image' && invocation.result?.imageUrl) {
          return [invocation.result.imageUrl];
        }
      }
    }
    return [];
  };

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const playTTS = async (text: string) => {
    if (!text) return;
    try {
      const res = await fetch('/api/agent/speak', {
        method: 'POST',
        body: JSON.stringify({ text }),
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const blob = await res.blob();
        const audio = new Audio(URL.createObjectURL(blob));
        audio.play();
      }
    } catch (e) {
      console.error('TTS error:', e);
    }
  };

  // ==================== Session Management ====================

  const loadSessions = useCallback(async () => {
    try {
      const res = await fetch('/api/design-agent/sessions?limit=20');
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } catch (error) {
      console.error('Failed to load sessions:', error);
    }
  }, []);

  const loadSession = useCallback(
    async (sessionId: string) => {
      try {
        const res = await fetch(`/api/design-agent/sessions/${sessionId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.session?.messages) {
            // Convert session messages to chat format, filtering invalid ones
            const chatMessages = data.session.messages
              .filter((m: any) => m && m.role && (m.content || m.images?.length > 0))
              .map((m: any) => {
                const content = m.content || '';
                const baseMessage: any = {
                  id: m.id,
                  role: m.role,
                  content,
                };
                
                // Only add parts if we have actual content
                if (content) {
                  baseMessage.parts = [{ type: 'text', text: content }];
                }
                
                // Add tool invocations for images
                if (m.images?.length > 0) {
                  baseMessage.toolInvocations = [
                    {
                      toolName: 'generate_image',
                      state: 'result',
                      result: { images: m.images },
                    },
                  ];
                }
                
                return baseMessage;
              });
            setMessages(chatMessages);
          }
        }
      } catch (error) {
        console.error('Failed to load session:', error);
      }
    },
    [setMessages]
  );

  const createNewSession = useCallback(async () => {
    try {
      const res = await fetch('/api/design-agent/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const data = await res.json();
        setCurrentSessionId(data.session.id);
        setMessages([]);
        await loadSessions();
      }
    } catch (error) {
      console.error('Failed to create session:', error);
    }
  }, [setMessages, loadSessions]);

  const selectSession = useCallback(
    async (sessionId: string) => {
      setCurrentSessionId(sessionId);
      await loadSession(sessionId);
    },
    [loadSession]
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      try {
        await fetch(`/api/design-agent/sessions/${sessionId}`, {
          method: 'DELETE',
        });
        await loadSessions();
        if (sessionId === currentSessionId) {
          setCurrentSessionId(null);
          setMessages([]);
        }
      } catch (error) {
        console.error('Failed to delete session:', error);
      }
    },
    [currentSessionId, setMessages, loadSessions]
  );

  const renameSession = useCallback(
    async (sessionId: string, title: string) => {
      try {
        await fetch(`/api/design-agent/sessions/${sessionId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
        });
        await loadSessions();
      } catch (error) {
        console.error('Failed to rename session:', error);
      }
    },
    [loadSessions]
  );

  // ==================== Message Handling ====================

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localInput.trim() || isChatLoading) return;

    const content = localInput;
    const pendingId = `pending-${Date.now()}`;
    setLocalInput('');

    // Add to pending for optimistic UI
    setPendingMessages((prev) => {
      const next = new Map(prev);
      next.set(pendingId, {
        id: pendingId,
        content,
        retryCount: 0,
        timestamp: new Date(),
      });
      return next;
    });

    try {
      // AI SDK v6: append with role and content
      await append({ role: 'user', content });
      // Remove from pending on success
      setPendingMessages((prev) => {
        const next = new Map(prev);
        next.delete(pendingId);
        return next;
      });
    } catch (error) {
      console.error('Send error:', error);
      // Keep in pending for retry
    }
  };

  const retryMessage = async (pendingId: string) => {
    const pending = pendingMessages.get(pendingId);
    if (!pending) return;

    // Update retry count
    setPendingMessages((prev) => {
      const next = new Map(prev);
      const item = next.get(pendingId);
      if (item && item.retryCount < 3) {
        next.set(pendingId, { ...item, retryCount: item.retryCount + 1 });
      }
      return next;
    });

    try {
      // AI SDK v6: append with role and content
      await append({ role: 'user', content: pending.content });
      setPendingMessages((prev) => {
        const next = new Map(prev);
        next.delete(pendingId);
        return next;
      });
    } catch (error) {
      console.error('Retry error:', error);
    }
  };

  // ==================== Voice Input ====================

  const initSpeechRecognition = () => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'en-US';
        recognition.onresult = (event: any) => setLocalInput(event.results[0][0].transcript);
        recognition.onend = () => setIsRecording(false);
        recognitionRef.current = recognition;
      }
    }
  };

  const toggleRecording = () => {
    if (!recognitionRef.current) return;
    if (isRecording) {
      recognitionRef.current.stop();
    } else {
      setIsRecording(true);
      recognitionRef.current.start();
    }
  };

  // ==================== Effects ====================

  // Initialize
  useEffect(() => {
    initSpeechRecognition();
  }, []);

  // Load sessions and get active session
  useEffect(() => {
    const init = async () => {
      setSessionsLoading(true);
      try {
        // Get active session
        const activeRes = await fetch('/api/design-agent/sessions?active=true');
        if (activeRes.ok) {
          const activeData = await activeRes.json();
          if (activeData.session) {
            setCurrentSessionId(activeData.session.id);
            // Load messages for this session
            await loadSession(activeData.session.id);
          }
        }

        // Load all sessions for selector
        await loadSessions();
      } catch (error) {
        console.error('Init error:', error);
      } finally {
        setSessionsLoading(false);
        setInitialLoadComplete(true);
      }
    };

    init();
  }, [loadSession, loadSessions]);

  // Scroll on new messages
  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Connection state from browser
  useEffect(() => {
    const handleOnline = () => setConnectionState('online');
    const handleOffline = () => setConnectionState('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // ==================== Render ====================

  // Loading state
  if (sessionsLoading && !initialLoadComplete) {
    return (
      <div className={`h-full flex flex-col bg-gradient-to-b from-purple-900/5 to-transparent ${className}`}>
        <div className="p-4 border-b border-white/5 bg-black/20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/5 animate-pulse" />
            <div className="flex-1">
              <div className="w-32 h-4 bg-white/10 rounded animate-pulse" />
              <div className="w-20 h-3 bg-white/5 rounded mt-1 animate-pulse" />
            </div>
          </div>
        </div>
        <ChatSkeleton messageCount={3} />
      </div>
    );
  }

  return (
    <div className={`h-full flex flex-col bg-gradient-to-b from-purple-900/5 to-transparent ${className}`}>
      {/* Header */}
      <div className="p-4 border-b border-white/5 bg-black/20 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/30 flex items-center justify-center"
              style={{ boxShadow: '0 0 20px rgba(168, 85, 247, 0.2)' }}
            >
              <Bot className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h2 className="text-sm font-medium text-white">Design Agent</h2>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                <span className="text-[10px] text-neutral-500 uppercase tracking-wider">Online</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Connection Status */}
            <ConnectionStatus status={connectionState} />

            {/* Session Selector */}
            <ChatSessionSelector
              sessions={sessions}
              currentSessionId={currentSessionId}
              onSelectSession={selectSession}
              onNewSession={createNewSession}
              onDeleteSession={deleteSession}
              onRenameSession={renameSession}
              isLoading={sessionsLoading}
            />

            {/* TTS Toggle */}
            <button
              onClick={() => setTtsEnabled(!ttsEnabled)}
              className={`p-2 rounded-lg transition-all ${
                ttsEnabled
                  ? 'bg-green-500/10 text-green-400 border border-green-500/20'
                  : 'bg-white/5 text-neutral-500 hover:text-white'
              }`}
              title={ttsEnabled ? 'Mute TTS' : 'Enable TTS'}
            >
              {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-styled">
        {/* Empty State */}
        {messages.length === 0 && pendingMessages.size === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-white/5 flex items-center justify-center mb-6 animate-glow-pulse">
              <Sparkles className="w-10 h-10 text-purple-400/50" />
            </div>
            <h3 className="text-lg font-medium text-white mb-2">Start designing</h3>
            <p className="text-sm text-neutral-500 mb-6 max-w-md">
              Tell me what you want to create. I can generate images, suggest designs, and help bring your ideas to life.
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {[
                'Create a social media post',
                'Generate a product mockup',
                'Design a banner',
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => setLocalInput(suggestion)}
                  className="px-3 py-2 text-xs bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-neutral-400 hover:text-white transition-all"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Messages */}
        {messages.map((m: any) => (
          <MessageBubble
            key={m.id}
            id={m.id}
            role={m.role}
            content={getMessageContent(m)}
            images={getMessageImages(m)}
            toolsUsed={m.toolInvocations?.map((t: any) => t.toolName) || []}
            timestamp={m.createdAt ? new Date(m.createdAt) : undefined}
            status="sent"
            onImageClick={(url) => setExpandedImage(url)}
          />
        ))}

        {/* Pending Messages (Optimistic UI) */}
        {Array.from(pendingMessages.values()).map((pending) => (
          <MessageBubble
            key={pending.id}
            id={pending.id}
            role="user"
            content={pending.content}
            timestamp={pending.timestamp}
            status={pending.retryCount > 0 ? 'error' : 'sending'}
            onRetry={() => retryMessage(pending.id)}
          />
        ))}

        {/* Typing Indicator */}
        {isChatLoading && <TypingIndicator />}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="p-4 border-t border-white/5 bg-black/20 backdrop-blur-sm">
        {/* Offline Warning */}
        {connectionState === 'offline' && (
          <div className="mb-3 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            You're offline. Messages will be sent when you reconnect.
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex gap-3">
          {/* Voice Input */}
          <button
            type="button"
            onClick={toggleRecording}
            className={`p-3 rounded-xl transition-all ${
              isRecording
                ? 'bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse'
                : 'bg-white/5 text-neutral-500 hover:text-white hover:bg-white/10'
            }`}
          >
            {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* Text Input */}
          <input
            value={localInput}
            onChange={(e) => setLocalInput(e.target.value)}
            placeholder={isRecording ? 'Listening...' : 'Describe what you want to create...'}
            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-500/30 transition-all"
          />

          {/* Send Button */}
          <button
            type="submit"
            disabled={isChatLoading || !localInput.trim() || connectionState === 'offline'}
            className="p-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white disabled:opacity-50 disabled:cursor-not-allowed hover:brightness-110 transition-all shadow-lg shadow-purple-500/20"
          >
            {isChatLoading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send className="w-5 h-5" />
            )}
          </button>
        </form>
      </div>

      {/* Image Lightbox */}
      {expandedImage && (
        <div
          className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setExpandedImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90dvh] rounded-2xl overflow-hidden">
            <Image
              src={expandedImage}
              alt="Expanded"
              width={1024}
              height={1024}
              className="object-contain max-h-[90dvh]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
