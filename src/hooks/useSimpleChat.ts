'use client';

import { useState, useCallback, useRef } from 'react';

export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    createdAt?: Date;
}

interface UseSimpleChatOptions {
    api: string;
    body?: Record<string, any>;
    onFinish?: (message: ChatMessage) => void;
    onError?: (error: Error) => void;
}

export function useSimpleChat({ api, body, onFinish, onError }: UseSimpleChatOptions) {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);
    const abortControllerRef = useRef<AbortController | null>(null);

    const sendMessage = useCallback(async (content: string) => {
        if (!content.trim() || isLoading) return;

        // Create user message
        const userMessage: ChatMessage = {
            id: `user-${Date.now()}`,
            role: 'user',
            content: content.trim(),
            createdAt: new Date(),
        };

        // Create placeholder for assistant message
        const assistantMessageId = `assistant-${Date.now()}`;
        const assistantMessage: ChatMessage = {
            id: assistantMessageId,
            role: 'assistant',
            content: '',
            createdAt: new Date(),
        };

        // Add both messages to state
        setMessages(prev => [...prev, userMessage, assistantMessage]);
        setIsLoading(true);
        setError(null);

        // Abort any previous request
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        abortControllerRef.current = new AbortController();

        try {
            // Build messages array for API (simple format)
            const allMessages = [...messages, userMessage].map(m => ({
                role: m.role,
                content: m.content,
            }));

            const response = await fetch(api, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: allMessages,
                    ...body,
                }),
                signal: abortControllerRef.current.signal,
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(errorText || `HTTP ${response.status}`);
            }

            // Handle streaming response
            const reader = response.body?.getReader();
            if (!reader) {
                throw new Error('No response body');
            }

            const decoder = new TextDecoder();
            let fullContent = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const chunk = decoder.decode(value, { stream: true });
                
                // Parse SSE chunks
                const lines = chunk.split('\n');
                for (const line of lines) {
                    if (line.startsWith('0:')) {
                        // Text chunk: 0:"text content"
                        try {
                            const text = JSON.parse(line.slice(2));
                            fullContent += text;
                            
                            // Update assistant message content
                            setMessages(prev => prev.map(m => 
                                m.id === assistantMessageId 
                                    ? { ...m, content: fullContent }
                                    : m
                            ));
                        } catch {
                            // Not valid JSON, might be partial
                        }
                    } else if (line.startsWith('d:')) {
                        // Done signal
                    } else if (line.startsWith('e:')) {
                        // Error signal
                        try {
                            const errorData = JSON.parse(line.slice(2));
                            throw new Error(errorData.message || 'Stream error');
                        } catch {
                            // Ignore parse errors
                        }
                    }
                }
            }

            // Call onFinish callback
            const finalMessage = { ...assistantMessage, content: fullContent };
            onFinish?.(finalMessage);

        } catch (err: any) {
            if (err.name === 'AbortError') {
                // Request was aborted, ignore
                return;
            }

            console.error('Chat error:', err);
            setError(err);
            onError?.(err);

            // Remove the empty assistant message on error
            setMessages(prev => prev.filter(m => m.id !== assistantMessageId));
        } finally {
            setIsLoading(false);
        }
    }, [api, body, messages, isLoading, onFinish, onError]);

    const stop = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
    }, []);

    const clearMessages = useCallback(() => {
        setMessages([]);
    }, []);

    return {
        messages,
        sendMessage,
        isLoading,
        error,
        stop,
        clearMessages,
        setMessages,
    };
}
