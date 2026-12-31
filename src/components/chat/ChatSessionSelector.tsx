'use client';

import { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Plus,
  MessageSquare,
  Clock,
  ImageIcon,
  Trash2,
  Edit3,
  Check,
  X,
  Archive,
  MoreHorizontal,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

export interface ChatSession {
  id: string;
  title: string | null;
  status: string;
  messageCount: number;
  imageCount: number;
  creditsUsed: number;
  lastMessage: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface ChatSessionSelectorProps {
  sessions: ChatSession[];
  currentSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onDeleteSession?: (sessionId: string) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onArchiveSession?: (sessionId: string) => void;
  isLoading?: boolean;
}

export default function ChatSessionSelector({
  sessions,
  currentSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onRenameSession,
  onArchiveSession,
  isLoading,
}: ChatSessionSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentSession = sessions.find((s) => s.id === currentSessionId);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setMenuOpenId(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleRename = (session: ChatSession) => {
    setEditingId(session.id);
    setEditTitle(session.title || '');
    setMenuOpenId(null);
  };

  const saveRename = () => {
    if (editingId && editTitle.trim()) {
      onRenameSession?.(editingId, editTitle.trim());
    }
    setEditingId(null);
    setEditTitle('');
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditTitle('');
  };

  const getSessionTitle = (session: ChatSession) => {
    return session.title || `Chat ${formatDistanceToNow(new Date(session.createdAt), { addSuffix: true })}`;
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        disabled={isLoading}
        className="flex items-center gap-2 px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm text-neutral-300 hover:text-white transition-all group min-w-[200px]"
      >
        <MessageSquare className="w-4 h-4 text-purple-400" />
        <span className="flex-1 text-left truncate">
          {isLoading
            ? 'Loading...'
            : currentSession
            ? getSessionTitle(currentSession)
            : 'New Chat'}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-neutral-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute top-full left-0 mt-2 w-80 bg-neutral-900/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-2xl shadow-black/50 z-50 animate-in fade-in slide-in-from-top-2 duration-200 overflow-hidden">
          {/* Header */}
          <div className="p-3 border-b border-white/5 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-neutral-500 font-bold">
              Chat Sessions
            </span>
            <button
              onClick={() => {
                onNewSession();
                setIsOpen(false);
              }}
              className="flex items-center gap-1.5 px-2 py-1 text-xs bg-gradient-to-r from-purple-500/20 to-pink-500/20 text-purple-400 rounded-lg hover:from-purple-500/30 hover:to-pink-500/30 transition-all"
            >
              <Plus className="w-3 h-3" />
              New Chat
            </button>
          </div>

          {/* Sessions List */}
          <div className="max-h-80 overflow-y-auto scrollbar-styled">
            {sessions.length === 0 ? (
              <div className="p-6 text-center text-neutral-500 text-sm">
                <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
                No chat sessions yet
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    className={`group relative rounded-lg transition-all ${
                      session.id === currentSessionId
                        ? 'bg-purple-500/10 border border-purple-500/20'
                        : 'hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    {editingId === session.id ? (
                      /* Editing Mode */
                      <div className="p-2 flex items-center gap-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveRename();
                            if (e.key === 'Escape') cancelRename();
                          }}
                          autoFocus
                          className="flex-1 bg-white/10 border border-white/20 rounded px-2 py-1 text-sm text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                        />
                        <button
                          onClick={saveRename}
                          className="p-1 text-green-400 hover:bg-green-500/20 rounded"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={cancelRename}
                          className="p-1 text-red-400 hover:bg-red-500/20 rounded"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      /* Normal Mode */
                      <div
                        onClick={() => {
                          onSelectSession(session.id);
                          setIsOpen(false);
                        }}
                        className="p-2 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <h4 className="text-sm text-white truncate">
                              {getSessionTitle(session)}
                            </h4>
                            {session.lastMessage && (
                              <p className="text-xs text-neutral-500 truncate mt-0.5">
                                {session.lastMessage}
                              </p>
                            )}
                          </div>

                          {/* Action Menu */}
                          <div className="relative">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setMenuOpenId(menuOpenId === session.id ? null : session.id);
                              }}
                              className="p-1 text-neutral-500 hover:text-white opacity-0 group-hover:opacity-100 transition-all"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {menuOpenId === session.id && (
                              <div className="absolute right-0 top-full mt-1 w-32 bg-neutral-800 border border-white/10 rounded-lg shadow-xl z-10 py-1 animate-in fade-in zoom-in-95">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRename(session);
                                  }}
                                  className="w-full px-3 py-1.5 text-left text-xs text-neutral-300 hover:bg-white/5 flex items-center gap-2"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Rename
                                </button>
                                {onArchiveSession && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onArchiveSession(session.id);
                                      setMenuOpenId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-xs text-neutral-300 hover:bg-white/5 flex items-center gap-2"
                                  >
                                    <Archive className="w-3 h-3" />
                                    Archive
                                  </button>
                                )}
                                {onDeleteSession && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteSession(session.id);
                                      setMenuOpenId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-xs text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Meta */}
                        <div className="flex items-center gap-3 mt-1.5">
                          <span className="text-[10px] text-neutral-500 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDistanceToNow(new Date(session.updatedAt), { addSuffix: true })}
                          </span>
                          <span className="text-[10px] text-neutral-500 flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />
                            {session.messageCount}
                          </span>
                          {session.imageCount > 0 && (
                            <span className="text-[10px] text-purple-400 flex items-center gap-1">
                              <ImageIcon className="w-3 h-3" />
                              {session.imageCount}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
