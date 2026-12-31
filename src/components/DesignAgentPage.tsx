'use client';

import { useState, useRef, useEffect, useCallback } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useProviderReadiness, handleProviderSetupError } from '@/hooks/useProviderReadiness';
import { openProviderSetup } from '@/components/byok/providerSetupBus';
import { dispatchOnboardingComplete } from '@/lib/onboarding-events';
import { 
    Bot, Mic, MicOff, Send, ImageIcon, Volume2, VolumeX, Sparkles, Settings, Wand2, 
    Palette, Layout, Type, Layers, Upload, Check, ChevronRight, Building2, 
    MessageCircle, Link2, Unlink, Trash2, Plus, X, Loader2, Camera, FileImage,
    Briefcase, Globe, Zap, Heart, Crown, Coffee, Rocket, Target, Edit3, Save,
    RefreshCw, BarChart3, Clock, Calendar, Search, ChevronDown, Download, Grid3X3,
    TrendingUp, Activity, Image as LucideImage, Filter, Crop, Eye, BookOpen, Copy
} from "lucide-react";
import Image from "next/image";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CropperPage } from "./CropperPage";
import StarBorder from "./StarBorder";

// Types
interface UserBrand {
    id: string;
    brandName: string | null;
    brandColors: {
        primary: string;
        secondary: string;
        accent: string;
        background: string;
    } | null;
    brandVoice: string | null;
    brandContext: string | null;
    industry: string | null;
    logoUrl: string | null;
    fontPrimary: string | null;
    fontSecondary: string | null;
    onboardingComplete: boolean;
    designPreferences: any | null;
    commonUseCases: string[];
    stylePreferences: string[];
}

interface BrandAsset {
    id: string;
    type: string;
    name: string;
    url: string;
    thumbnailUrl: string | null;
    tags: string[];
}

interface TelegramConnection {
    id: string;
    chatId: string;
    username: string | null;
    firstName: string | null;
    isActive: boolean;
    connectedAt: string;
    lastMessageAt: string | null;
}

type ViewMode = 'chat' | 'onboarding' | 'conversational-onboarding' | 'settings' | 'assets' | 'telegram' | 'dashboard' | 'history' | 'crop';

interface HistoryInteraction {
    id: string;
    type: 'user' | 'agent';
    content: string;
    timestamp: string;
    images: { id: string; url: string; prompt: string }[];
    toolsUsed: string[];
}

interface DashboardStats {
    totalGenerations: number;
    imagesGenerated: number;
    creditsUsed: number;
    activeDays: number;
    recentInteractions: {
        id: string;
        prompt: string;
        thumbnail: string | null;
        timestamp: string;
        imagesCount: number;
    }[];
}
type OnboardingStep = 'welcome' | 'business' | 'colors' | 'assets' | 'complete';

const INDUSTRIES = [
    { id: 'tech', label: 'Technology', icon: <Zap className="w-4 h-4" /> },
    { id: 'ecommerce', label: 'E-Commerce', icon: <Briefcase className="w-4 h-4" /> },
    { id: 'health', label: 'Health & Wellness', icon: <Heart className="w-4 h-4" /> },
    { id: 'finance', label: 'Finance', icon: <Crown className="w-4 h-4" /> },
    { id: 'food', label: 'Food & Beverage', icon: <Coffee className="w-4 h-4" /> },
    { id: 'creative', label: 'Creative Agency', icon: <Palette className="w-4 h-4" /> },
    { id: 'saas', label: 'SaaS', icon: <Rocket className="w-4 h-4" /> },
    { id: 'other', label: 'Other', icon: <Globe className="w-4 h-4" /> },
];

const BRAND_VOICES = [
    { id: 'professional', label: 'Professional', desc: 'Formal, authoritative, trustworthy' },
    { id: 'casual', label: 'Casual', desc: 'Friendly, approachable, conversational' },
    { id: 'playful', label: 'Playful', desc: 'Fun, energetic, creative' },
    { id: 'luxury', label: 'Luxury', desc: 'Elegant, sophisticated, exclusive' },
    { id: 'bold', label: 'Bold', desc: 'Confident, direct, impactful' },
];

const DEFAULT_COLORS = {
    primary: '#8B5CF6',
    secondary: '#EC4899',
    accent: '#06B6D4',
    background: '#0A0A0A'
};

export default function DesignAgentPage() {
    // Core State
    const [viewMode, setViewMode] = useState<ViewMode>('chat');
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    // Brand State
    const [brand, setBrand] = useState<UserBrand | null>(null);
    const [assets, setAssets] = useState<BrandAsset[]>([]);
    const [telegram, setTelegram] = useState<TelegramConnection | null>(null);
    const [telegramConnect, setTelegramConnect] = useState<{ token: string; connectUrl: string; qrCodeUrl?: string; botUsername: string; expiresAt: number } | null>(null);
    const [telegramConnectLoading, setTelegramConnectLoading] = useState(false);
    const [telegramConnectError, setTelegramConnectError] = useState<string | null>(null);
    const [telegramCopied, setTelegramCopied] = useState<'code' | 'command' | null>(null);
    const [needsOnboarding, setNeedsOnboarding] = useState(false);

    // Onboarding State
    const [onboardingStep, setOnboardingStep] = useState<OnboardingStep>('welcome');
    const [onboardingData, setOnboardingData] = useState({
        brandName: '',
        industry: '',
        brandVoice: 'professional',
        brandContext: '',
        colors: { ...DEFAULT_COLORS },
        logoFile: null as File | null,
        logoPreview: '',
    });
    const [conversationalOnboardingComplete, setConversationalOnboardingComplete] = useState(false);
    const [showFinishOnboarding, setShowFinishOnboarding] = useState(false);

    // Chat State
    const [ttsEnabled, setTtsEnabled] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [localInput, setLocalInput] = useState("");
    const [chatError, setChatError] = useState<string | null>(null);
    const [cropImageUrl, setCropImageUrl] = useState<string | undefined>(undefined);
    const [showSettings, setShowSettings] = useState(false);
    // Hardcoded text model - only using Gemma 4
    const selectedTextModel = 'deepseek';
    const { requireReady, sortByReadiness } = useProviderReadiness();
    const [selectedImageModel, setSelectedImageModel] = useState('');
const [imageModels, setImageModels] = useState<any[]>([]);

    // Save to project state
    const [saveMenuOpen, setSaveMenuOpen] = useState<string | null>(null); // toolCallId of open menu
    const [userProjects, setUserProjects] = useState<{ id: string; name: string }[]>([]);
    const [newProjectName, setNewProjectName] = useState('');
    const [savingImage, setSavingImage] = useState(false);
    const [quickGenLoading, setQuickGenLoading] = useState<string | null>(null);
    const [quickGenResult, setQuickGenResult] = useState<Record<string, { url: string } | null>>({});
    const [templateSaving, setTemplateSaving] = useState<string | null>(null);
    const [templateSaved, setTemplateSaved] = useState<Record<string, string>>({});
    const [editedPrompts, setEditedPrompts] = useState<Record<string, string>>({});

    // Generated image URLs tracking — URLs created during this session for agent context
    const [sessionImageUrls, setSessionImageUrls] = useState<string[]>([]);
    const sessionImageUrlsRef = useRef(sessionImageUrls);
    sessionImageUrlsRef.current = sessionImageUrls;

    // Extracted prompts tracking — prompts from reverse engineering for agent context
    const [sessionPrompts, setSessionPrompts] = useState<string[]>([]);
    const sessionPromptsRef = useRef(sessionPrompts);
    sessionPromptsRef.current = sessionPrompts;

    // Reply system
    const [replyTo, setReplyTo] = useState<{ id: string; content: string; role: string } | null>(null);
    const replyToRef = useRef(replyTo);
    replyToRef.current = replyTo;

    // Context menu
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; messageId: string; content: string; role: string; imageUrl?: string } | null>(null);

    // Prompt library suggestions
    const [librarySuggestions, setLibrarySuggestions] = useState<{ title: string; prompt: string; category: string; variables: string[]; recommendedModel: string | null }[]>([]);
    const [libraryLoading, setLibraryLoading] = useState(true);

    // Image upload state
    const [selectedImages, setSelectedImages] = useState<string[]>([]);
    const [isUploading, setIsUploading] = useState(false);

    // Dashboard & History State
    const [dashboardStats, setDashboardStats] = useState<DashboardStats>({
        totalGenerations: 0,
        imagesGenerated: 0,
        creditsUsed: 0,
        activeDays: 0,
        recentInteractions: []
    });
    const [historyInteractions, setHistoryInteractions] = useState<HistoryInteraction[]>([]);
    const [historySearchQuery, setHistorySearchQuery] = useState('');
    const [historyDateFilter, setHistoryDateFilter] = useState('all');
    const [historyPage, setHistoryPage] = useState(0);
    const [historyHasMore, setHistoryHasMore] = useState(true);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [generatedImages, setGeneratedImages] = useState<{ id: string; url: string; prompt: string; timestamp: string }[]>([]);
    const [expandedImage, setExpandedImage] = useState<string | null>(null);
    const [focusedHistoryImage, setFocusedHistoryImage] = useState<{
        url: string;
        prompt?: string;
        createdAt?: string;
        projectName?: string;
        isVideo?: boolean;
    } | null>(null);
    const [dashboardLoading, setDashboardLoading] = useState(false);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const recognitionRef = useRef<any>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const [recordingDuration, setRecordingDuration] = useState(0);
    const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
    const [isSendingAudio, setIsSendingAudio] = useState(false);

    // Image upload handler
    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Validate file type
        if (!file.type.startsWith('image/')) {
            setChatError('Please upload a valid image file');
            return;
        }

        // Validate file size (max 5MB)
        if (file.size > 5 * 1024 * 1024) {
            setChatError('Image must be less than 5MB');
            return;
        }

        setIsUploading(true);
        try {
            // Upload to Vercel Blob
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch('/api/upload', {
                method: 'POST',
                body: formData,
            });

            if (res.ok) {
                const { url } = await res.json();
                setSelectedImages(prev => [...prev, url]);
                setChatError(null);
            } else {
                const error = await res.json();
                throw new Error(error.error || 'Upload failed');
            }
        } catch (error) {
            console.error('Upload failed:', error);
            setChatError('Failed to upload image. Please try again.');
        } finally {
            setIsUploading(false);
        }
    };

    // Remove selected image
    const handleRemoveImage = (index: number) => {
        setSelectedImages(prev => prev.filter((_, i) => i !== index));
        if (selectedImages.length === 1) {
            if (imageInputRef.current) {
                imageInputRef.current.value = '';
            }
        }
    };

    // Load initial data (open-agent completes via guided tour, not page visit)
    useEffect(() => {
        loadUserData();
        loadModels();
        initSpeechRecognition();
        loadLibrarySuggestions();
    }, []);

    const loadLibrarySuggestions = async () => {
        setLibraryLoading(true);
        try {
            const res = await fetch('/api/prompt-templates?limit=8');
            if (res.ok) {
                const data = await res.json();
                const templates = (data.templates || []).slice(0, 4).map((t: any) => ({
                    title: t.title,
                    prompt: t.prompt,
                    category: t.category,
                    variables: t.variables || [],
                    recommendedModel: t.recommendedModel,
                }));
                if (templates.length > 0) setLibrarySuggestions(templates);
            }
        } catch (e) {
            console.error('Failed to load library suggestions:', e);
        } finally {
            setLibraryLoading(false);
        }
    };

    const loadUserData = async () => {
        setIsLoading(true);
        try {
            const res = await fetch('/api/design-agent/profile');
            if (res.ok) {
                const data = await res.json();
                setBrand(data.brand);
                setAssets(data.assets || []);
                setTelegram(data.telegram);
                setConversationalOnboardingComplete(data.brand?.onboardingComplete || false);
                
                if (!data.brand?.brandName) {
                    // No brand at all - start visual onboarding
                    setNeedsOnboarding(true);
                    setViewMode('onboarding');
                } else if (!data.brand?.onboardingComplete) {
                    // Brand exists but conversational onboarding not done
                    setViewMode('conversational-onboarding');
                } else {
                    // Fully onboarded
                    setViewMode('chat');
                }
            }
        } catch (error) {
            console.error('Failed to load profile:', error);
            setNeedsOnboarding(true);
            setViewMode('onboarding');
        } finally {
            setIsLoading(false);
        }
    };

    const loadModels = async () => {
        try {
            const res = await fetch('/api/design-agent/models');
            if (res.ok) {
                const { imageModels } = await res.json();
                setImageModels(imageModels || []);
                if (imageModels?.length) setSelectedImageModel(imageModels[0].modelId);
            }
        } catch (error) {
            console.error('Failed to load models:', error);
        }
    };

    const loadDashboardStats = async () => {
        setDashboardLoading(true);
        try {
            const res = await fetch('/api/design-agent/stats');
            if (res.ok) {
                const data = await res.json();
                setDashboardStats({
                    totalGenerations: data.stats?.totalGenerations || 0,
                    imagesGenerated: data.stats?.imagesGenerated || 0,
                    creditsUsed: data.stats?.creditsUsed || 0,
                    activeDays: data.stats?.activeDays || 0,
                    recentInteractions: data.recentInteractions || []
                });
                if (data.generatedImages) {
                    setGeneratedImages(data.generatedImages);
                }
            }
        } catch (error) {
            console.error('Failed to load dashboard:', error);
        } finally {
            setDashboardLoading(false);
        }
    };

    const loadHistory = async (reset = false) => {
        if (historyLoading || (!reset && !historyHasMore)) return;
        
        setHistoryLoading(true);
        try {
            const page = reset ? 0 : historyPage;
            const res = await fetch(`/api/design-agent/history?page=${page}&search=${encodeURIComponent(historySearchQuery)}&filter=${historyDateFilter}`);
            if (res.ok) {
                const data = await res.json();
                if (reset) {
                    setHistoryInteractions(data.interactions || []);
                    setHistoryPage(0);
                } else {
                    setHistoryInteractions(prev => [...prev, ...(data.interactions || [])]);
                }
                setHistoryHasMore(data.hasMore ?? false);
                if (!reset) setHistoryPage(prev => prev + 1);
            }
        } catch (error) {
            console.error('Failed to load history:', error);
        } finally {
            setHistoryLoading(false);
        }
    };

    // Load dashboard data when switching to dashboard view
    useEffect(() => {
        if (viewMode === 'dashboard') {
            loadDashboardStats();
        } else if (viewMode === 'history') {
            loadHistory(true);
        }
    }, [viewMode]);

    // Reload history when search or filter changes
    useEffect(() => {
        if (viewMode === 'history') {
            const timer = setTimeout(() => loadHistory(true), 300);
            return () => clearTimeout(timer);
        }
    }, [historySearchQuery, historyDateFilter]);

    // Auto-fetch the /connect token whenever the user lands on the Telegram tab and isn't already connected.
    // Re-fetches if the current token has expired so the code is always ready to paste.
    useEffect(() => {
        if (viewMode !== 'telegram') return;
        if (telegram?.isActive) return;
        if (telegramConnectLoading) return;
        if (telegramConnect && telegramConnect.expiresAt > Date.now()) return;
        loadTelegramConnectCode();
    }, [viewMode, telegram?.isActive]);

    const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);
    const pendingTextRef = useRef('');
    const streamActiveRef = useRef(false);
    // We need a ref to sendMessage so the recognition callbacks can call it
    const sendMessageRef = useRef<((data: any) => Promise<void>) | null>(null);

    const initSpeechRecognition = () => {
        if (typeof window !== 'undefined') {
            const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (SpeechRecognition) {
                const recognition = new SpeechRecognition();
                recognition.continuous = true;
                recognition.interimResults = true;
                recognition.lang = 'en-US';

                const doSend = (text: string) => {
                    if (!text.trim()) return;
                    setLocalInput('');
                    pendingTextRef.current = '';
                    // Call sendMessage directly via ref — bypasses form entirely
                    sendMessageRef.current?.({ text: text.trim() });
                };

                recognition.onresult = (event: any) => {
                    let interim = '';
                    let finalText = '';
                    for (let i = 0; i < event.results.length; i++) {
                        if (event.results[i].isFinal) {
                            finalText += event.results[i][0].transcript;
                        } else {
                            interim += event.results[i][0].transcript;
                        }
                    }

                    if (finalText) {
                        pendingTextRef.current = finalText;
                        setLocalInput(finalText);
                    } else if (interim) {
                        // Show interim text so user sees real-time transcription
                        setLocalInput((pendingTextRef.current + ' ' + interim).trim());
                    }

                    // Reset silence timer — auto-send after 1.5s of no new speech
                    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
                    silenceTimerRef.current = setTimeout(() => {
                        const text = pendingTextRef.current.trim();
                        if (text) {
                            doSend(text);
                            // Stop + restart cycle to reset the recognition buffer
                            // onend will handle the restart in stream mode
                            try { recognitionRef.current?.stop(); } catch {}
                        }
                    }, 1500);
                };

                recognition.onend = () => {
                    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }

                    // Flush any unsent text
                    const leftover = pendingTextRef.current.trim();
                    if (leftover) {
                        doSend(leftover);
                    }

                    // Stream mode: auto-restart after brief pause
                    if (streamActiveRef.current) {
                        setTimeout(() => {
                            if (!streamActiveRef.current) return;
                            try {
                                recognitionRef.current?.start();
                            } catch {
                                setTimeout(() => {
                                    if (!streamActiveRef.current) return;
                                    try { recognitionRef.current?.start(); } catch {
                                        streamActiveRef.current = false;
                                        setIsRecording(false);
                                    }
                                }, 500);
                            }
                        }, 250);
                    } else {
                        setIsRecording(false);
                    }
                };

                recognition.onerror = (event: any) => {
                    console.warn('[STT] onerror:', event.error);
                    if (event.error === 'no-speech') return; // normal idle — onend restarts
                    if (event.error === 'aborted') return;
                    if (event.error === 'not-allowed') {
                        console.error('[STT] Microphone permission denied');
                    }
                    streamActiveRef.current = false;
                    setIsRecording(false);
                    pendingTextRef.current = '';
                };

                recognition.onstart = () => {
                    console.log('[STT] Recognition started');
                };

                recognitionRef.current = recognition;
            }
        }
    };

    // Build brand context for system message
    const brandContextMessage = brand ? `
[BRAND CONTEXT]
Brand Name: ${brand.brandName || 'Not set'}
Industry: ${brand.industry || 'Not set'}
Brand Voice: ${brand.brandVoice || 'professional'}
Brand Colors: ${brand.brandColors ? JSON.stringify(brand.brandColors) : 'Not set'}
${brand.brandContext ? `Guidelines: ${brand.brandContext}` : ''}

When generating images or designs, incorporate these brand elements naturally.
[END BRAND CONTEXT]
` : '';

    // Chat setup - use design-agent chat endpoint with brand context
    // Use refs for dynamic values so the transport instance stays stable across renders
    const brandRef = useRef(brand);
    brandRef.current = brand;
    const viewModeRef = useRef(viewMode);
    viewModeRef.current = viewMode;
    // Hardcoded text model - no need for ref as it's constant
    const textModelRef = useRef(selectedTextModel);
    textModelRef.current = selectedTextModel;
    const imageModelRef = useRef(selectedImageModel);
    imageModelRef.current = selectedImageModel;
    const selectedImagesRef = useRef(selectedImages);
    selectedImagesRef.current = selectedImages;

    const [chatTransport] = useState(() => new DefaultChatTransport({
        api: "/api/design-agent/chat",
        body: () => ({
            brandContext: brandRef.current ? {
                name: brandRef.current.brandName,
                industry: brandRef.current.industry,
                voice: brandRef.current.brandVoice,
                colors: brandRef.current.brandColors,
                context: brandRef.current.brandContext,
            } : undefined,
            isOnboarding: viewModeRef.current === 'conversational-onboarding',
            textModel: textModelRef.current || undefined,
            imageModel: imageModelRef.current || undefined,
            imageUrls: selectedImagesRef.current.length > 0 ? selectedImagesRef.current : undefined,
            generatedImageUrls: sessionImageUrlsRef.current.length > 0 ? sessionImageUrlsRef.current : undefined,
            sessionPrompts: sessionPromptsRef.current.length > 0 ? sessionPromptsRef.current : undefined,
            replyTo: replyToRef.current ? replyToRef.current.content : undefined,
        }),
    }));

    const { messages, status, setMessages, sendMessage } = useChat({
        transport: chatTransport,
        onFinish: ({ message }: any) => {
            // Track generated images from tool results
            const parts = message.parts || [];
            for (const part of parts) {
                const result = part.output || part.result;
                if (result?.images) {
                    setSessionImageUrls(prev => [...prev, ...result.images]);
                } else if (result?.imageUrl) {
                    setSessionImageUrls(prev => [...prev, result.imageUrl]);
                }
                // Track extracted prompts for context
                if (result?.parsedPrompt) {
                    setSessionPrompts(prev => [...prev, result.parsedPrompt]);
                }
            }
            // Clear reply after sending
            setReplyTo(null);
            // TTS
            if (ttsEnabled && message.role === 'assistant' && !message.toolInvocations) {
                const content = message.content || (parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join(''));
                if (content) playTTS(content);
            }
        },
        onError: (error: Error) => {
            console.error('Chat error:', error);
            // Parse provider errors for user-friendly messages
            let msg = 'Something went wrong. Please try again.';
            try {
                const parsed = JSON.parse(error.message);
                if (handleProviderSetupError(parsed, 'Design Agent')) {
                    msg = parsed.error || 'Add your AI key to chat with the Design Agent.';
                } else if (parsed.code === 503) {
                    msg = 'The AI model is temporarily overloaded. Please wait a moment and try again.';
                } else if (parsed.message) {
                    msg = parsed.message;
                }
            } catch {}
            setChatError(msg);
        }
    });
    const isChatLoading = status === 'streaming' || status === 'submitted';

    // Keep sendMessage accessible to speech recognition callbacks
    sendMessageRef.current = sendMessage;

    // Helper to extract text content from AI SDK v6 message format
    const getMessageContent = (m: any): string => {
        // AI SDK v6: parts array
        if (m.parts && Array.isArray(m.parts)) {
            return m.parts
                .filter((p: any) => p.type === 'text')
                .map((p: any) => p.text)
                .join('');
        }
        // Legacy: direct content string
        return m.content || '';
    };

    // Initial greeting for conversational onboarding (displayed separately, not in chat history)
    const initialGreeting = brand?.brandName 
        ? `Hey! 👋 Great to meet you. I see you've set up ${brand.brandName} — love the ${brand.brandVoice || 'professional'} vibe you're going for.\n\nBefore we dive into creating, I'd love to learn a bit about your design needs. What kind of visuals do you typically need to create? Things like social media posts, website banners, product photos...?`
        : null;

    // Handlers
    const handleFormSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if ((!localInput.trim() && !selectedImages.length) || isChatLoading) return;
        if (!requireReady({ provider: 'openrouter', type: 'text', name: 'Design Agent' })) return;
        const content = localInput.trim();
        setLocalInput("");
        setChatError(null);

        // Build message with optional image URLs
        const messageData: any = { text: content };
        if (selectedImages.length > 0) {
            messageData.imageUrls = selectedImages;
        }

        try {
            await sendMessage(messageData);
            dispatchOnboardingComplete('design-agent', 'send-message');
        } catch (err) {
            console.error('Chat error:', err);
        }
        // Images stay persistent — user removes them manually
    };

    // Use browser STT stream mode by default. Gemma audio recording only if
    // the user explicitly selects a multimodal audio model in the future.
    const isGemma4Selected = false;

    const stopVoiceRecording = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
        }
        if (recordingTimerRef.current) {
            clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordingDuration(0);
    };

    // Convert AudioBuffer to WAV blob
    const audioBufferToWav = (buffer: AudioBuffer): Blob => {
        const numChannels = 1; // mono
        const sampleRate = buffer.sampleRate;
        const samples = buffer.getChannelData(0);
        const dataLength = samples.length * 2; // 16-bit
        const bufferLength = 44 + dataLength;
        const wav = new ArrayBuffer(bufferLength);
        const view = new DataView(wav);

        const writeString = (offset: number, str: string) => {
            for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
        };

        writeString(0, 'RIFF');
        view.setUint32(4, 36 + dataLength, true);
        writeString(8, 'WAVE');
        writeString(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true); // PCM
        view.setUint16(22, numChannels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * numChannels * 2, true);
        view.setUint16(32, numChannels * 2, true);
        view.setUint16(34, 16, true); // bits per sample
        writeString(36, 'data');
        view.setUint32(40, dataLength, true);

        let offset = 44;
        for (let i = 0; i < samples.length; i++, offset += 2) {
            const s = Math.max(-1, Math.min(1, samples[i]));
            view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }

        return new Blob([wav], { type: 'audio/wav' });
    };

    const startVoiceRecording = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
                ? 'audio/webm;codecs=opus'
                : MediaRecorder.isTypeSupported('audio/webm')
                ? 'audio/webm'
                : 'audio/mp4';
            const mediaRecorder = new MediaRecorder(stream, { mimeType });
            audioChunksRef.current = [];

            mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) audioChunksRef.current.push(e.data);
            };

            mediaRecorder.onstop = async () => {
                stream.getTracks().forEach(t => t.stop());

                const rawBlob = new Blob(audioChunksRef.current, { type: mimeType });
                if (rawBlob.size < 100) return;

                setIsSendingAudio(true);
                try {
                    // Convert to WAV for Whisper compatibility
                    const arrayBuffer = await rawBlob.arrayBuffer();
                    const audioCtx = new AudioContext();
                    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
                    const wavBlob = audioBufferToWav(audioBuffer);
                    await audioCtx.close();

                    // Transcribe via Whisper API
                    const formData = new FormData();
                    formData.append('file', wavBlob, 'recording.wav');

                    const res = await fetch('/api/transcribe', {
                        method: 'POST',
                        body: formData,
                    });

                    if (!res.ok) {
                        throw new Error('Transcription failed');
                    }

                    const { text } = await res.json();
                    const transcript = text?.trim();

                    if (transcript) {
                        setChatError(null);
                        await sendMessage({ text: transcript });
                    } else {
                        setChatError('Could not understand the audio. Please try again or type your message.');
                    }
                } catch (err) {
                    console.error('Failed to process voice message:', err);
                    setChatError('Voice processing failed. Please try again.');
                } finally {
                    setIsSendingAudio(false);
                }
            };

            mediaRecorderRef.current = mediaRecorder;
            mediaRecorder.start(250);
            setIsRecording(true);
            setRecordingDuration(0);

            recordingTimerRef.current = setInterval(() => {
                setRecordingDuration(prev => prev + 1);
            }, 1000);
        } catch (err) {
            console.error('Microphone access denied:', err);
        }
    };

    const toggleRecording = async () => {
        if (isGemma4Selected) {
            // Gemma 4: record audio → send directly as multimodal file part
            if (isRecording) {
                stopVoiceRecording();
            } else {
                startVoiceRecording();
            }
        } else {
            // Stream mode: continuous listening → auto-send on silence → keep listening
            if (isRecording) {
                // Stop stream mode
                streamActiveRef.current = false;
                pendingTextRef.current = '';
                if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
                try { recognitionRef.current?.stop(); } catch {}
                setIsRecording(false);
                setLocalInput('');
                return;
            }

            // Ensure mic permission before starting recognition
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                stream.getTracks().forEach(t => t.stop()); // release immediately, we just needed permission
            } catch {
                console.error('[STT] Microphone permission denied');
                setChatError('Microphone access is required for voice input. Please allow it in your browser settings.');
                return;
            }

            if (!recognitionRef.current) {
                initSpeechRecognition();
            }
            if (!recognitionRef.current) {
                setChatError('Speech recognition is not supported in this browser. Try Chrome or Edge.');
                return;
            }

            // Start stream mode
            streamActiveRef.current = true;
            pendingTextRef.current = '';
            setLocalInput('');
            setIsRecording(true);
            try { recognitionRef.current.start(); } catch (err) {
                console.error('[STT] Failed to start:', err);
                streamActiveRef.current = false;
                setIsRecording(false);
            }
        }
    };

    const playTTS = async (text: string) => {
        if (!text) return;
        try {
            const res = await fetch("/api/agent/speak", {
                method: "POST",
                body: JSON.stringify({ text }),
                headers: { "Content-Type": "application/json" }
            });
            if (res.ok) {
                const blob = await res.blob();
                const audio = new Audio(URL.createObjectURL(blob));
                audio.play();
            }
        } catch (e) {}
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    // Onboarding handlers
    const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setOnboardingData(prev => ({
                ...prev,
                logoFile: file,
                logoPreview: URL.createObjectURL(file)
            }));
        }
    };

    const completeOnboarding = async () => {
        setIsSaving(true);
        try {
            const formData = new FormData();
            formData.append('brandName', onboardingData.brandName);
            formData.append('industry', onboardingData.industry);
            formData.append('brandVoice', onboardingData.brandVoice);
            formData.append('brandContext', onboardingData.brandContext);
            formData.append('colors', JSON.stringify(onboardingData.colors));
            if (onboardingData.logoFile) {
                formData.append('logo', onboardingData.logoFile);
            }

            const res = await fetch('/api/design-agent/profile', {
                method: 'POST',
                body: formData
            });

            if (res.ok) {
                const data = await res.json();
                setBrand(data.brand);
                setNeedsOnboarding(false);
                // Go to conversational onboarding after visual setup
                setViewMode('conversational-onboarding');
            }
        } catch (error) {
            console.error('Failed to save profile:', error);
        } finally {
            setIsSaving(false);
        }
    };

    // Complete conversational onboarding
    const finishConversationalOnboarding = async () => {
        try {
            const res = await fetch('/api/design-agent/complete-onboarding', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    // Extract insights from conversation if needed
                    conversationComplete: true
                })
            });
            if (res.ok) {
                setConversationalOnboardingComplete(true);
                setViewMode('chat');
                setShowFinishOnboarding(false);
            }
        } catch (error) {
            console.error('Failed to complete onboarding:', error);
        }
    };

    // Telegram handlers
    const loadTelegramConnectCode = async (): Promise<{ connectUrl: string } | null> => {
        setTelegramConnectLoading(true);
        setTelegramConnectError(null);
        try {
            const res = await fetch('/api/telegram/design-agent/connect', { method: 'POST' });
            const data = await res.json();
            if (!res.ok) {
                setTelegramConnectError(data?.error || 'Failed to generate connect code');
                return null;
            }
            setTelegramConnect({
                token: data.token,
                connectUrl: data.connectUrl,
                qrCodeUrl: data.qrCodeUrl,
                botUsername: data.botUsername,
                expiresAt: Date.now() + (data.expiresIn ?? 600) * 1000,
            });
            return { connectUrl: data.connectUrl };
        } catch (e: any) {
            setTelegramConnectError(e?.message || 'Failed to generate connect code');
            return null;
        } finally {
            setTelegramConnectLoading(false);
        }
    };

    const connectTelegram = async () => {
        const existing = telegramConnect && telegramConnect.expiresAt > Date.now() ? telegramConnect : null;
        const target = existing ? { connectUrl: existing.connectUrl } : await loadTelegramConnectCode();
        if (target?.connectUrl) window.open(target.connectUrl, '_blank');
    };

    const copyTelegramValue = async (kind: 'code' | 'command', value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setTelegramCopied(kind);
            setTimeout(() => setTelegramCopied(null), 1500);
        } catch (e) {
            console.error('clipboard error', e);
        }
    };

    // Save image to project
    const loadProjects = async () => {
        try {
            const res = await fetch('/api/projects');
            if (res.ok) {
                const data = await res.json();
                setUserProjects((data.projects || data).map((p: any) => ({ id: p.id, name: p.name })));
            }
        } catch (e) { console.error('Failed to load projects:', e); }
    };

    const saveImageToProject = async (imageUrl: string, projectId: string) => {
        setSavingImage(true);
        try {
            // Find the generation by imageUrl and update its projectId
            const res = await fetch('/api/design-agent/projects/' + projectId, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ imageUrl }),
            });
            if (!res.ok) throw new Error('Failed to save');
            setSaveMenuOpen(null);
        } catch (e) {
            console.error('Failed to save to project:', e);
        } finally {
            setSavingImage(false);
        }
    };

    const createProjectAndSave = async (imageUrl: string, name: string) => {
        setSavingImage(true);
        try {
            // Create project
            const createRes = await fetch('/api/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
            });
            if (!createRes.ok) throw new Error('Failed to create project');
            const project = await createRes.json();
            // Save image to it
            await saveImageToProject(imageUrl, project.id);
            setNewProjectName('');
            await loadProjects();
        } catch (e) {
            console.error('Failed to create project and save:', e);
        } finally {
            setSavingImage(false);
        }
    };

    // Templatize a prompt: replace detected characters with {{SUBJECT}}, style with {{STYLE}}
    const templatizePrompt = (prompt: string, characters: string[]): { template: string; variables: string[] } => {
        let template = prompt;
        const variables: string[] = [];

        // Replace character names with {{SUBJECT}}
        if (characters.length > 0) {
            for (const char of characters) {
                if (char && char.length > 2) {
                    template = template.replace(new RegExp(char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '{{SUBJECT}}');
                }
            }
            if (template.includes('{{SUBJECT}}')) variables.push('SUBJECT');
        }

        // Replace common style descriptors at the end with {{STYLE}}
        const stylePatterns = ['photorealistic', 'hyperrealistic', 'cinematic', 'anime style', 'oil painting', 'watercolor', 'digital art', '3D render', 'illustration'];
        for (const style of stylePatterns) {
            if (template.toLowerCase().includes(style)) {
                template = template.replace(new RegExp(style, 'gi'), '{{STYLE}}');
                if (!variables.includes('STYLE')) variables.push('STYLE');
                break;
            }
        }

        return { template, variables };
    };

    // Save prompt as template to library
    const handleSaveTemplate = async (toolCallId: string, prompt: string, negativePrompt?: string | null, aspectRatio?: string | null, model?: string | null, characters?: string[]) => {
        setTemplateSaving(toolCallId);
        try {
            const { template, variables } = templatizePrompt(prompt, characters || []);
            const title = prompt.slice(0, 60).replace(/[^a-zA-Z0-9\s]/g, '').trim() + '...';

            const res = await fetch('/api/prompt-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title,
                    prompt: template,
                    negativePrompt: negativePrompt || null,
                    description: `Reverse-engineered template${characters?.length ? ` featuring ${characters.join(', ')}` : ''}`,
                    category: characters?.length ? 'portrait' : 'general',
                    tags: characters?.map(c => c.toLowerCase()) || [],
                    aspectRatio,
                    recommendedModel: model,
                    isPublic: false,
                }),
            });
            const data = await res.json();
            if (data.success) {
                setTemplateSaved(prev => ({ ...prev, [toolCallId]: data.template.id }));
            } else {
                setChatError(data.error || 'Failed to save template');
            }
        } catch (e: any) {
            setChatError(e.message || 'Failed to save template');
        } finally {
            setTemplateSaving(null);
        }
    };

    // Quick generate from reverse-engineered prompt
    const handleQuickGenerate = async (toolCallId: string, prompt: string, aspectRatio: string, modelHint?: string | null) => {
        if (!requireReady({ provider: 'openrouter', type: 'image', name: 'Image generation' })) return;
        setQuickGenLoading(toolCallId);
        setQuickGenResult(prev => ({ ...prev, [toolCallId]: null }));
        try {
            const res = await fetch('/api/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'generate',
                    prompt,
                    aspectRatio: aspectRatio || '1:1',
                    model: modelHint?.toLowerCase().includes('nano banana') ? 'google/gemini-3-pro-image-preview' : undefined,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                handleProviderSetupError(data, 'Image generation');
                throw new Error(data.error || 'Generation failed');
            }
            const imageUrl = data.imageUrl || data.images?.[0]?.url || data.images?.[0] || data.url;
            if (imageUrl) {
                setQuickGenResult(prev => ({ ...prev, [toolCallId]: { url: imageUrl } }));
            } else {
                throw new Error('No image returned');
            }
        } catch (e: any) {
            console.error('Quick generate error:', e);
            setChatError(e.message || 'Quick generation failed');
        } finally {
            setQuickGenLoading(null);
        }
    };

    const downloadImage = async (url: string, filename?: string) => {
        try {
            const res = await fetch(url);
            const blob = await res.blob();
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename || `design-${Date.now()}.png`;
            a.click();
            URL.revokeObjectURL(a.href);
            dispatchOnboardingComplete('design-agent', 'apply-design');
        } catch (e) {
            // Fallback: try direct download via anchor (works for same-origin, may trigger browser download dialog for cross-origin)
            const a = document.createElement('a');
            a.href = url;
            a.download = filename || `design-${Date.now()}.png`;
            a.target = '_blank';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            dispatchOnboardingComplete('design-agent', 'apply-design');
        }
    };

    const disconnectTelegram = async () => {
        try {
            await fetch('/api/design-agent/telegram', { method: 'DELETE' });
            setTelegram(null);
        } catch (error) {
            console.error('Failed to disconnect:', error);
        }
    };

    // Render tool invocations
    const renderToolInvocation = (toolInvocation: any) => {
        const { toolName, toolCallId, state, result } = toolInvocation;

        // Still running / pending
        if (state !== 'result') {
            const labels: Record<string, string> = {
                generate_image: 'Generating image...',
                enhance_prompt: 'Enhancing prompt...',
                check_credits: 'Checking your AI keys...',
                get_brand_colors: 'Loading brand colors...',
                list_projects: 'Loading projects...',
                create_project: 'Creating project...',
                suggest_designs: 'Getting design ideas...',
                edit_image: 'Editing image...',
                query_history: 'Searching history...',
                analyze_image: 'Analyzing image...',
                reverse_engineer_image: 'Reverse-engineering image...',
            };
            return (
                <div key={toolCallId} className="mt-3 relative inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl overflow-hidden border border-violet-500/15 bg-gradient-to-r from-violet-500/8 via-violet-500/4 to-transparent animate-pulse">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/20 to-transparent" />
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                    <span className="text-xs text-violet-300 font-medium">{labels[toolName] || `Running ${toolName}...`}</span>
                </div>
            );
        }

        // Error result
        if (result?.error || result?.success === false) {
            return (
                <div key={toolCallId} className="mt-3 relative p-3 rounded-xl overflow-hidden bg-gradient-to-r from-red-500/10 via-red-500/5 to-transparent border border-red-500/15">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-400/20 to-transparent" />
                    <p className="text-xs text-red-400">{result.error || `${toolName} failed`}</p>
                </div>
            );
        }

        // Image generation result
        if (toolName === 'generate_image' && (result?.images || result?.imageUrl)) {
            const images: string[] = result.images || [result.imageUrl];
            const menuId = toolCallId;
            return (
                <div key={toolCallId} className="mt-4 space-y-3">
                    {result.model && (
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5">
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-[10px] text-neutral-400 font-medium">{result.model}</span>
                        </div>
                    )}
                    {/* Image preview - preserves natural aspect ratio */}
                    <div className="flex gap-3 overflow-x-auto pb-2">
                        {images.map((img: string, idx: number) => (
                            <a key={idx} href={img} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 max-w-[500px] max-h-[500px]">
                                <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] hover:border-violet-500/30 transition-all duration-300 hover:shadow-[0_0_25px_-6px_rgba(139,92,246,0.2)]">
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />
                                    <img
                                        src={img}
                                        alt="Generated design"
                                        className="max-w-[500px] max-h-[500px] h-auto object-contain"
                                        loading="lazy"
                                    />
                                </div>
                            </a>
                        ))}
                    </div>
                    {/* Action bar */}
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                            {/* Download */}
                            <button
                                onClick={() => downloadImage(images[0])}
                                className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg overflow-hidden text-[10px] text-neutral-400 hover:text-white transition-all duration-300 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] hover:border-white/[0.12]"
                            >
                                <Download className="w-3 h-3" /> Download
                            </button>
                            {/* Crop */}
                            <button
                                onClick={() => { setCropImageUrl(images[0]); setViewMode('crop'); }}
                                className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg overflow-hidden text-[10px] text-neutral-400 hover:text-white transition-all duration-300 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] hover:border-white/[0.12]"
                            >
                                <Crop className="w-3 h-3" /> Crop
                            </button>
                            {/* Save to Project */}
                            <div className="relative">
                                <button
                                    onClick={async () => {
                                        if (saveMenuOpen === menuId) {
                                            setSaveMenuOpen(null);
                                        } else {
                                            setSaveMenuOpen(menuId);
                                            await loadProjects();
                                        }
                                    }}
                                    className="flex items-center gap-1 px-2 py-1 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 rounded-lg text-[10px] text-purple-400 hover:text-purple-300 transition-all"
                                >
                                    <Briefcase className="w-3 h-3" /> Save to Project
                                </button>
                                {saveMenuOpen === menuId && (
                                    <div className="absolute bottom-full right-0 mb-1 w-56 bg-[#141414] border border-white/10 rounded-xl shadow-xl z-50 p-2 space-y-1">
                                        <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium px-2 py-1">Choose Project</p>
                                        {userProjects.length > 0 ? (
                                            userProjects.map(p => (
                                                <button
                                                    key={p.id}
                                                    disabled={savingImage}
                                                    onClick={() => saveImageToProject(images[0], p.id)}
                                                    className="w-full text-left px-2 py-1.5 text-xs text-neutral-300 hover:bg-white/10 rounded-lg transition-all disabled:opacity-50"
                                                >
                                                    {p.name}
                                                </button>
                                            ))
                                        ) : (
                                            <p className="text-xs text-neutral-600 px-2 py-1">No projects yet</p>
                                        )}
                                        <div className="border-t border-white/5 pt-1 mt-1">
                                            <div className="flex gap-1">
                                                <input
                                                    value={newProjectName}
                                                    onChange={e => setNewProjectName(e.target.value)}
                                                    onKeyDown={e => e.key === 'Enter' && newProjectName.trim() && createProjectAndSave(images[0], newProjectName.trim())}
                                                    placeholder="New project name..."
                                                    className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                                                />
                                                <button
                                                    disabled={!newProjectName.trim() || savingImage}
                                                    onClick={() => createProjectAndSave(images[0], newProjectName.trim())}
                                                    className="px-2 py-1 bg-purple-500/20 text-purple-400 rounded-lg text-xs disabled:opacity-50 hover:bg-purple-500/30 transition-all"
                                                >
                                                    <Plus className="w-3 h-3" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            );
        }

        {/* Image edit result */}
        if (toolName === 'edit_image' && result?.imageUrl) {
            const menuId = toolCallId;
            return (
                <div key={toolCallId} className="mt-4 space-y-3">
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-cyan-500/20 bg-cyan-500/5">
                        <Wand2 className="w-3 h-3 text-cyan-400" />
                        <span className="text-[10px] text-cyan-400/80 uppercase tracking-wider font-medium">Edit</span>
                        <div className="w-px h-4 bg-white/[0.06]" />
                        <span className="text-[10px] text-neutral-500 font-medium">{result.modelUsed || 'nanobanana'}</span>
                    </div>
                    <div className="flex gap-3 overflow-x-auto pb-2">
                        <a href={result.imageUrl} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 max-w-[500px] max-h-[500px]">
                            <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] hover:border-violet-500/30 transition-all duration-300 hover:shadow-[0_0_25px_-6px_rgba(139,92,246,0.2)]">
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />
                                <img
                                    src={result.imageUrl}
                                    alt="Edited design"
                                    className="max-w-[500px] max-h-[500px] h-auto object-contain"
                                    loading="lazy"
                                />
                            </div>
                        </a>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="ml-auto flex items-center gap-1.5">
                            <button
                                onClick={() => downloadImage(result.imageUrl)}
                                className="flex items-center gap-1 px-2 py-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-[10px] text-neutral-400 hover:text-white transition-all"
                            >
                                <Download className="w-3 h-3" /> Download
                            </button>
                            <button
                                onClick={() => { setCropImageUrl(result.imageUrl); setViewMode('crop'); }}
                                className="flex items-center gap-1 px-2 py-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-[10px] text-neutral-400 hover:text-white transition-all"
                            >
                                <Crop className="w-3 h-3" /> Crop
                            </button>
                            <div className="relative">
                                <button
                                    onClick={async () => {
                                        if (saveMenuOpen === menuId) {
                                            setSaveMenuOpen(null);
                                        } else {
                                            setSaveMenuOpen(menuId);
                                            await loadProjects();
                                        }
                                    }}
                                    className="flex items-center gap-1 px-2 py-1 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 rounded-lg text-[10px] text-purple-400 hover:text-purple-300 transition-all"
                                >
                                    <Briefcase className="w-3 h-3" /> Save
                                </button>
                                {saveMenuOpen === menuId && (
                                    <div className="absolute bottom-full right-0 mb-1 w-56 bg-[#141414] border border-white/10 rounded-xl shadow-xl z-50 p-2 space-y-1">
                                        <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-medium px-2 py-1">Choose Project</p>
                                        {userProjects.length > 0 ? (
                                            userProjects.map(p => (
                                                <button
                                                    key={p.id}
                                                    disabled={savingImage}
                                                    onClick={() => saveImageToProject(result.imageUrl, p.id)}
                                                    className="w-full text-left px-2 py-1.5 text-xs text-neutral-300 hover:bg-white/10 rounded-lg transition-all disabled:opacity-50"
                                                >
                                                    {p.name}
                                                </button>
                                            ))
                                        ) : (
                                            <p className="text-xs text-neutral-600 px-2 py-1">No projects yet</p>
                                        )}
                                        <div className="border-t border-white/5 pt-1 mt-1">
                                            <div className="flex gap-1">
                                                <input
                                                    value={newProjectName}
                                                    onChange={e => setNewProjectName(e.target.value)}
                                                    onKeyDown={e => e.key === 'Enter' && newProjectName.trim() && createProjectAndSave(result.imageUrl, newProjectName.trim())}
                                                    placeholder="New project name..."
                                                    className="flex-1 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                                                />
                                                <button
                                                    disabled={!newProjectName.trim() || savingImage}
                                                    onClick={() => createProjectAndSave(result.imageUrl, newProjectName.trim())}
                                                    className="px-2 py-1 bg-purple-500/20 text-purple-400 rounded-lg text-xs disabled:opacity-50 hover:bg-purple-500/30 transition-all"
                                                >
                                                    <Plus className="w-3 h-3" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            );
        }

        // Enhance prompt result
        if (toolName === 'enhance_prompt' && result?.enhancedPrompt) {
            return (
                <div key={toolCallId} className="mt-3 p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-purple-400 font-medium">Enhanced Prompt</p>
                    <p className="text-xs text-neutral-200 leading-relaxed">{result.enhancedPrompt}</p>
                </div>
            );
        }

        // Legacy balance tool — there are no credits anymore; point at AI keys instead
        if (toolName === 'check_credits' && result && !result.error) {
            return (
                <button
                    key={toolCallId}
                    type="button"
                    onClick={() => openProviderSetup()}
                    className="mt-3 w-full p-3 bg-white/5 border border-white/10 rounded-lg flex items-center justify-between text-left hover:bg-white/10 transition-colors"
                >
                    <span className="text-xs text-neutral-400">Unlimited with your own AI keys</span>
                    <span className="text-xs font-medium text-emerald-400">Manage AI keys</span>
                </button>
            );
        }

        // Brand colors
        if (toolName === 'get_brand_colors' && result && !result.error) {
            const colors = result.primary ? result : result.colors;
            if (colors?.primary) {
                return (
                    <div key={toolCallId} className="mt-3 flex gap-2">
                        {['primary', 'secondary', 'accent', 'background'].map(k => colors[k] && (
                            <div key={k} className="flex items-center gap-1.5 text-[10px] text-neutral-400">
                                <div className="w-4 h-4 rounded-full border border-white/20" style={{ backgroundColor: colors[k] }} />
                                {colors[k]}
                            </div>
                        ))}
                    </div>
                );
            }
        }

        // Projects list
        if (toolName === 'list_projects' && result?.projects) {
            return (
                <div key={toolCallId} className="mt-3 space-y-1">
                    {result.projects.map((p: any, i: number) => (
                        <div key={i} className="flex items-center justify-between p-2 bg-white/5 rounded-lg text-xs">
                            <span className="text-neutral-200">{p.name}</span>
                            <span className="text-neutral-500">{p.imageCount} images</span>
                        </div>
                    ))}
                </div>
            );
        }

        // Design suggestions
        if (toolName === 'suggest_designs' && result?.suggestions) {
            return (
                <div key={toolCallId} className="mt-3 space-y-1">
                    {result.suggestions.map((s: string, i: number) => (
                        <button key={i} onClick={() => setLocalInput(s)} className="block w-full text-left p-2 bg-white/5 hover:bg-white/10 rounded-lg text-xs text-neutral-300 transition-all">
                            {s}
                        </button>
                    ))}
                </div>
            );
        }

        // Generic result with message
        if (result?.message) {
            return (
                <div key={toolCallId} className="mt-2 text-xs text-neutral-400">
                    {/* If this is a query_history result with images, show them in masonry grid */}
                    {toolName === 'query_history' && result?.images && result.images.length > 0 && (
                        <div className="mt-4">
                            <div className="columns-1 sm:columns-2 md:columns-3 gap-4 space-y-4">
                                {result.images.map((img: string, idx: number) => {
                                    // Find matching result data
                                    const resultData = result.results?.find((r: any) => r.imageUrl === img);
                                    // Detect if video
                                    const isVideo = img.endsWith('.mp4') || img.endsWith('.mov') || img.endsWith('.webm') || img.includes('video');
                                    return (
                                        <button
                                            key={idx}
                                            onClick={() => setFocusedHistoryImage({
                                                url: img,
                                                prompt: resultData?.prompt,
                                                createdAt: resultData?.createdAt,
                                                projectName: resultData?.projectName,
                                                isVideo,
                                            })}
                                            className="block w-full rounded-xl overflow-hidden border border-white/10 hover:border-purple-500/50 transition-all group bg-neutral-900 break-inside-avoid"
                                        >
                                            <div className="relative">
                                                {isVideo ? (
                                                    <>
                                                        <video 
                                                            src={img}
                                                            className="w-full h-auto object-cover"
                                                            preload="metadata"
                                                        />
                                                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                                                            <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                                                                <div className="w-0 h-0 border-t-8 border-t-transparent border-l-12 border-l-white border-b-8 border-b-transparent ml-1" />
                                                            </div>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <img 
                                                        src={img} 
                                                        alt={resultData?.prompt || `History ${idx + 1}`}
                                                        className="w-full h-auto object-cover group-hover:scale-[1.02] transition-transform duration-300" 
                                                        loading="lazy"
                                                    />
                                                )}
                                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                    <div className="flex items-center gap-2 px-4 py-2 bg-black/50 backdrop-blur-sm rounded-full">
                                                        <Eye className="w-5 h-5 text-white" />
                                                        <span className="text-sm text-white font-medium">{isVideo ? 'Play' : 'View'}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    <div className="text-xs text-neutral-400 flex items-center gap-2 mt-2">
                        {result.message}
                        {toolName === 'query_history' && result?.count && (
                            <span className="text-neutral-500">({result.count} total)</span>
                        )}
                    </div>
                </div>
            );
        }

        // Image analysis result
        if (toolName === 'analyze_image' && result?.success && result?.analyses) {
            return (
                <div key={toolCallId} className="mt-4 space-y-3">
                    {/* Analysis header */}
                    <div className="relative inline-flex items-center gap-2.5 px-4 py-2 rounded-xl overflow-hidden border border-cyan-500/20 bg-gradient-to-r from-cyan-500/10 via-cyan-500/5 to-transparent">
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/25 to-transparent" />
                        <div className="relative p-1 rounded-md bg-gradient-to-br from-cyan-400 to-blue-500 shadow-[0_0_10px_-2px_rgba(6,182,212,0.4)]">
                            <div className="absolute inset-0 rounded-md bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                            <Eye className="w-3 h-3 text-white relative z-10" />
                        </div>
                        <span className="text-[10px] text-cyan-400/80 uppercase tracking-wider font-semibold">
                            Analyzed {result.analyzedCount} of {result.totalImages} image{result.totalImages !== 1 ? 's' : ''}
                        </span>
                    </div>
                    {/* Per-image analyses */}
                    {result.analyses.map((a: any, idx: number) => (
                        <div key={idx} className="relative rounded-xl overflow-hidden border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] p-4">
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                            <div className="flex items-start gap-3">
                                <div className="flex-shrink-0 w-12 h-12 rounded-lg overflow-hidden border border-white/[0.08]">
                                    <img src={a.imageUrl} alt={`Image ${a.index}`} className="w-full h-full object-cover" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[10px] text-neutral-500 font-medium mb-1">Image {a.index}</p>
                                    <div className="prose prose-sm prose-invert max-w-none prose-p:my-1 text-sm text-neutral-200 leading-relaxed">
                                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{a.analysis}</ReactMarkdown>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            );
        }

        // Reverse-engineer image result
        if (toolName === 'reverse_engineer_image' && result?.success && result?.analysis) {
            const focusLabels: Record<string, string> = {
                full: 'Full Breakdown',
                style: 'Style Extraction',
                characters: 'Character Identification',
                prompt: 'Prompt Reverse-Engineering',
            };
            const focusColors: Record<string, { border: string; bg: string; text: string; icon: string }> = {
                full: { border: 'border-amber-500/20', bg: 'from-amber-500/10 via-amber-500/5', text: 'text-amber-400', icon: 'from-amber-400 to-orange-500' },
                style: { border: 'border-violet-500/20', bg: 'from-violet-500/10 via-violet-500/5', text: 'text-violet-400', icon: 'from-violet-400 to-purple-500' },
                characters: { border: 'border-pink-500/20', bg: 'from-pink-500/10 via-pink-500/5', text: 'text-pink-400', icon: 'from-pink-400 to-rose-500' },
                prompt: { border: 'border-cyan-500/20', bg: 'from-cyan-500/10 via-cyan-500/5', text: 'text-cyan-400', icon: 'from-cyan-400 to-blue-500' },
            };
            const fc = focusColors[result.focus] || focusColors.full;
            const qgLoading = quickGenLoading === toolCallId;
            const qgResult = quickGenResult[toolCallId];
            const hasPrompt = !!result.parsedPrompt;
            return (
                <div key={toolCallId} className="mt-4 space-y-3">
                    {/* Header badge */}
                    <div className="flex items-center gap-3 flex-wrap">
                        <div className={`relative inline-flex items-center gap-2.5 px-4 py-2 rounded-xl overflow-hidden border ${fc.border} bg-gradient-to-r ${fc.bg} to-transparent`}>
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                            <div className={`relative p-1 rounded-md bg-gradient-to-br ${fc.icon} shadow-[0_0_10px_-2px_rgba(139,92,246,0.3)]`}>
                                <div className="absolute inset-0 rounded-md bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                <Sparkles className="w-3 h-3 text-white relative z-10" />
                            </div>
                            <span className={`text-[10px] ${fc.text} uppercase tracking-wider font-semibold`}>
                                {focusLabels[result.focus] || 'Image Analysis'}
                            </span>
                        </div>
                        {/* Famous characters badge */}
                        {result.hasFamousCharacters && result.detectedCharacters?.length > 0 && (
                            <div className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-lg overflow-hidden border border-pink-500/20 bg-gradient-to-r from-pink-500/10 to-transparent">
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-pink-400/20 to-transparent" />
                                <Crown className="w-3 h-3 text-pink-400" />
                                <span className="text-[10px] text-pink-300 font-medium">{result.detectedCharacters.join(', ')}</span>
                            </div>
                        )}
                    </div>

                    {/* Image reference + analysis */}
                    <div className="relative rounded-xl overflow-hidden border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01]">
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                        {/* Image reference bar */}
                        <div className="flex items-center gap-3 p-3 border-b border-white/[0.04]">
                            <div className="flex-shrink-0 w-10 h-10 rounded-lg overflow-hidden border border-white/[0.08]">
                                <img src={result.imageUrl} alt="Source" className="w-full h-full object-cover" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-[10px] text-neutral-500 font-medium">Source Image {result.imageIndex}</p>
                                <p className={`text-xs font-semibold ${fc.text}`}>{focusLabels[result.focus]}</p>
                            </div>
                            {result.parsedModel && (
                                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                                    result.parsedModel.toLowerCase().includes('nano banana')
                                        ? 'bg-gradient-to-r from-violet-500/15 to-purple-500/10 text-violet-300 border border-violet-500/20'
                                        : 'bg-white/[0.04] text-neutral-400 border border-white/[0.06]'
                                }`}>
                                    <Zap className="w-3 h-3" />
                                    {result.parsedModel}
                                </div>
                            )}
                        </div>
                        {/* Analysis content */}
                        <div className="p-4">
                            <div className="prose prose-sm prose-invert max-w-none prose-p:my-1.5 prose-headings:my-2 prose-headings:text-white prose-strong:text-white prose-code:text-violet-300 prose-code:bg-white/10 prose-code:px-1.5 prose-code:rounded prose-pre:bg-white/5 prose-pre:border prose-pre:border-white/10 prose-ul:my-1 prose-li:my-0.5 text-sm text-neutral-200 leading-relaxed">
                                <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.analysis}</ReactMarkdown>
                            </div>
                        </div>

                        {/* Editable Prompt + Quick Generate Section */}
                        {hasPrompt && (
                            <div className="relative p-4 border-t border-white/[0.04]">
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-500/10 to-transparent" />

                                {/* Interactive Prompt Card */}
                                <div className="relative rounded-xl border border-amber-500/20 bg-gradient-to-b from-amber-500/[0.06] to-transparent overflow-hidden mb-3">
                                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/30 to-transparent" />
                                    {/* Card header */}
                                    <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.04]">
                                        <div className="flex items-center gap-2">
                                            <div className="p-1 rounded-md bg-gradient-to-br from-amber-400 to-orange-500">
                                                <Wand2 className="w-3 h-3 text-white" />
                                            </div>
                                            <span className="text-[10px] text-amber-400 uppercase tracking-widest font-semibold">Extracted Prompt</span>
                                            {editedPrompts[toolCallId] && editedPrompts[toolCallId] !== result.parsedPrompt && (
                                                <span className="px-1.5 py-0.5 rounded text-[8px] font-bold bg-amber-500/20 text-amber-300 uppercase">Edited</span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            {editedPrompts[toolCallId] && editedPrompts[toolCallId] !== result.parsedPrompt && (
                                                <button
                                                    onClick={() => setEditedPrompts(prev => { const n = { ...prev }; delete n[toolCallId]; return n; })}
                                                    className="px-2 py-1 rounded-md text-[9px] text-white/40 hover:text-white/80 hover:bg-white/5 transition-all"
                                                >
                                                    Reset
                                                </button>
                                            )}
                                            <button
                                                onClick={() => { navigator.clipboard.writeText(editedPrompts[toolCallId] ?? result.parsedPrompt); }}
                                                className="px-2 py-1 rounded-md text-[9px] text-white/40 hover:text-white/80 hover:bg-white/5 transition-all flex items-center gap-1"
                                            >
                                                <Copy className="w-3 h-3" /> Copy
                                            </button>
                                            <button
                                                onClick={() => {
                                                    const text = editedPrompts[toolCallId] ?? result.parsedPrompt;
                                                    const blob = new Blob([text], { type: 'text/plain' });
                                                    const url = URL.createObjectURL(blob);
                                                    const a = document.createElement('a');
                                                    a.href = url; a.download = `prompt-${Date.now()}.txt`;
                                                    document.body.appendChild(a); a.click();
                                                    document.body.removeChild(a); URL.revokeObjectURL(url);
                                                }}
                                                className="px-2 py-1 rounded-md text-[9px] text-white/40 hover:text-white/80 hover:bg-white/5 transition-all flex items-center gap-1"
                                            >
                                                <Download className="w-3 h-3" /> .txt
                                            </button>
                                        </div>
                                    </div>
                                    {/* Editable prompt body */}
                                    <textarea
                                        value={editedPrompts[toolCallId] ?? result.parsedPrompt}
                                        onChange={(e) => setEditedPrompts(prev => ({ ...prev, [toolCallId]: e.target.value }))}
                                        className="w-full text-xs text-neutral-300 leading-relaxed bg-transparent px-3 py-3 font-mono resize-y min-h-[80px] max-h-[300px] focus:outline-none transition-colors border-0"
                                        rows={4}
                                    />
                                </div>

                                {/* Quick Generate button / Loading / Result */}
                                {qgResult ? (
                                    // Generated image preview
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-2">
                                            <div className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-lg overflow-hidden border border-emerald-500/20 bg-gradient-to-r from-emerald-500/10 to-transparent">
                                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/20 to-transparent" />
                                                <Check className="w-3 h-3 text-emerald-400" />
                                                <span className="text-[10px] text-emerald-400 font-semibold uppercase tracking-wider">Generated</span>
                                            </div>
                                        </div>
                                        <a href={qgResult.url} target="_blank" rel="noopener noreferrer" className="block max-w-[500px]">
                                            <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] hover:border-violet-500/30 transition-all duration-300 hover:shadow-[0_0_25px_-6px_rgba(139,92,246,0.2)]">
                                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent z-10" />
                                                <img src={qgResult.url} alt="Generated recreation" className="w-full h-auto object-contain" loading="lazy" />
                                            </div>
                                        </a>
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => downloadImage(qgResult.url)}
                                                className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] text-neutral-400 hover:text-white transition-all duration-300 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] hover:border-white/[0.12]"
                                            >
                                                <Download className="w-3 h-3" /> Download
                                            </button>
                                            <button
                                                onClick={() => { setCropImageUrl(qgResult.url); setViewMode('crop'); }}
                                                className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] text-neutral-400 hover:text-white transition-all duration-300 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] hover:border-white/[0.12]"
                                            >
                                                <Crop className="w-3 h-3" /> Crop
                                            </button>
                                        </div>
                                    </div>
                                ) : qgLoading ? (
                                    // Loading state
                                    <div className="flex items-center gap-3 py-3">
                                        <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-[0_0_15px_-3px_rgba(139,92,246,0.4)]">
                                            <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                            <Loader2 className="w-5 h-5 text-white animate-spin relative z-10" />
                                        </div>
                                        <div>
                                            <p className="text-sm text-white font-medium">Generating recreation...</p>
                                            <p className="text-[10px] text-neutral-500">Using {result.parsedModel || 'default model'} · {result.parsedAspectRatio || '1:1'}</p>
                                        </div>
                                    </div>
                                ) : (
                                    // Quick generate button
                                    <button
                                        onClick={() => handleQuickGenerate(toolCallId, editedPrompts[toolCallId] ?? result.parsedPrompt!, result.parsedAspectRatio || '1:1', result.parsedModel)}
                                        className="group/qg relative w-full flex items-center justify-center gap-3 py-3.5 rounded-xl overflow-hidden text-white font-bold text-sm transition-all duration-300 hover:scale-[1.01] active:scale-[0.99]"
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600 opacity-80 group-hover/qg:opacity-100 transition-opacity" />
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent translate-x-[-100%] group-hover/qg:translate-x-[100%] transition-transform duration-700" />
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                        <Sparkles className="w-4 h-4 relative z-10" />
                                        <span className="relative z-10">Generate Recreation</span>
                                        {result.parsedAspectRatio && (
                                            <span className="relative z-10 text-[10px] text-white/60">{result.parsedAspectRatio}</span>
                                        )}
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Template Version + Save to Library */}
                        {hasPrompt && (
                            <div className="relative p-4 border-t border-white/[0.04]">
                                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-500/10 to-transparent" />

                                {/* Template preview */}
                                <div className="mb-3">
                                    <div className="flex items-center gap-2 mb-2">
                                        <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                                        <span className="text-[10px] text-amber-400 uppercase tracking-widest font-semibold">Template Version</span>
                                        <span className="text-[9px] text-neutral-600">— with dynamic variables</span>
                                    </div>
                                    <div className="relative rounded-lg bg-black/30 border border-white/[0.04] p-3 text-xs text-neutral-300 leading-relaxed font-mono overflow-x-auto max-h-32 overflow-y-auto">
                                        {(() => {
                                            const { template } = templatizePrompt(result.parsedPrompt, result.detectedCharacters || []);
                                            // Highlight {{VARIABLES}}
                                            return template.split(/(\{\{\w+\}\})/).map((part: string, i: number) =>
                                                part.match(/^\{\{\w+\}\}$/)
                                                    ? <span key={i} className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">{part}</span>
                                                    : <span key={i}>{part}</span>
                                            );
                                        })()}
                                    </div>
                                </div>

                                {/* Save to Library button */}
                                {templateSaved[toolCallId] ? (
                                    <div className="relative inline-flex items-center gap-2 px-4 py-2 rounded-xl overflow-hidden border border-emerald-500/20 bg-gradient-to-r from-emerald-500/10 to-transparent">
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/20 to-transparent" />
                                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                                        <span className="text-[10px] text-emerald-400 font-semibold uppercase tracking-wider">Saved to Library</span>
                                    </div>
                                ) : (
                                    <button
                                        onClick={() => handleSaveTemplate(toolCallId, editedPrompts[toolCallId] ?? result.parsedPrompt, result.parsedNegative, result.parsedAspectRatio, result.parsedModel, result.detectedCharacters)}
                                        disabled={templateSaving === toolCallId}
                                        className="group/save relative inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl overflow-hidden text-white text-xs font-semibold transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-r from-amber-600 to-orange-600 opacity-80 group-hover/save:opacity-100 transition-opacity" />
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent translate-x-[-100%] group-hover/save:translate-x-[100%] transition-transform duration-700" />
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                        {templateSaving === toolCallId ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin relative z-10" />
                                        ) : (
                                            <BookOpen className="w-3.5 h-3.5 relative z-10" />
                                        )}
                                        <span className="relative z-10">Save to Library</span>
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            );
        }

        // Generic tool result with message
        if (result?.message && typeof result.message === 'string') {
            return (
                <div key={toolCallId} className="mt-3 text-xs text-neutral-400">
                    {result.message}
                </div>
            );
        }

        return null;
    };

    // Loading state
    if (isLoading) {
        return (
            <div className="h-full flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
                    <span className="text-sm text-neutral-400">Loading your workspace...</span>
                </div>
            </div>
        );
    }

    // ============================================
    // ONBOARDING VIEW
    // ============================================
    if (viewMode === 'onboarding') {
        return (
            <div className="h-full flex flex-col items-center justify-center p-6 overflow-y-auto">
                <div className="w-full max-w-2xl">
                    {/* Progress */}
                    <div className="flex items-center justify-center gap-2 mb-8">
                        {['welcome', 'business', 'colors', 'assets', 'complete'].map((step, idx) => (
                            <div key={step} className="flex items-center">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                                    onboardingStep === step ? 'bg-purple-500 text-white scale-110' :
                                    ['welcome', 'business', 'colors', 'assets', 'complete'].indexOf(onboardingStep) > idx
                                        ? 'bg-green-500 text-white' : 'bg-white/10 text-neutral-500'
                                }`}>
                                    {['welcome', 'business', 'colors', 'assets', 'complete'].indexOf(onboardingStep) > idx
                                        ? <Check className="w-4 h-4" /> : idx + 1}
                                </div>
                                {idx < 4 && <div className={`w-12 h-0.5 ${
                                    ['welcome', 'business', 'colors', 'assets', 'complete'].indexOf(onboardingStep) > idx
                                        ? 'bg-green-500' : 'bg-white/10'
                                }`} />}
                            </div>
                        ))}
                    </div>

                    {/* Welcome Step */}
                    {onboardingStep === 'welcome' && (
                        <div className="text-center animate-in fade-in slide-in-from-bottom-4">
                            <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-white/10 flex items-center justify-center">
                                <Bot className="w-10 h-10 text-purple-400" />
                            </div>
                            <h1 className="text-3xl font-light text-white mb-3">Welcome to Design Agent</h1>
                            <p className="text-neutral-400 mb-8 max-w-md mx-auto">
                                Let's set up your brand profile so I can create designs that match your identity perfectly.
                            </p>
                            <button
                                onClick={() => setOnboardingStep('business')}
                                className="px-8 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:brightness-110 transition-all"
                            >
                                Get Started <ChevronRight className="w-4 h-4 inline ml-1" />
                            </button>
                            <button
                                onClick={() => { setViewMode('chat'); setNeedsOnboarding(false); }}
                                className="block mx-auto mt-4 text-sm text-neutral-500 hover:text-white transition-colors"
                            >
                                Skip for now
                            </button>
                        </div>
                    )}

                    {/* Business Step */}
                    {onboardingStep === 'business' && (
                        <div className="animate-in fade-in slide-in-from-right-4">
                            <h2 className="text-2xl font-light text-white mb-6 text-center">Tell me about your brand</h2>
                            
                            <div className="space-y-6">
                                <div>
                                    <label className="text-xs uppercase tracking-wider text-neutral-500 font-bold mb-2 block">Brand Name</label>
                                    <input
                                        type="text"
                                        value={onboardingData.brandName}
                                        onChange={(e) => setOnboardingData(prev => ({ ...prev, brandName: e.target.value }))}
                                        placeholder="e.g., Acme Inc"
                                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                                    />
                                </div>

                                <div>
                                    <label className="text-xs uppercase tracking-wider text-neutral-500 font-bold mb-3 block">Industry</label>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                        {INDUSTRIES.map(ind => (
                                            <button
                                                key={ind.id}
                                                onClick={() => setOnboardingData(prev => ({ ...prev, industry: ind.id }))}
                                                className={`p-3 rounded-xl border text-left transition-all ${
                                                    onboardingData.industry === ind.id
                                                        ? 'bg-purple-500/20 border-purple-500/50 text-white'
                                                        : 'bg-white/5 border-white/10 text-neutral-400 hover:border-white/30'
                                                }`}
                                            >
                                                <div className="flex items-center gap-2">
                                                    {ind.icon}
                                                    <span className="text-xs font-medium">{ind.label}</span>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="text-xs uppercase tracking-wider text-neutral-500 font-bold mb-3 block">Brand Voice</label>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {BRAND_VOICES.map(voice => (
                                            <button
                                                key={voice.id}
                                                onClick={() => setOnboardingData(prev => ({ ...prev, brandVoice: voice.id }))}
                                                className={`p-3 rounded-xl border text-left transition-all ${
                                                    onboardingData.brandVoice === voice.id
                                                        ? 'bg-purple-500/20 border-purple-500/50'
                                                        : 'bg-white/5 border-white/10 hover:border-white/30'
                                                }`}
                                            >
                                                <span className={`text-sm font-medium ${onboardingData.brandVoice === voice.id ? 'text-white' : 'text-neutral-300'}`}>
                                                    {voice.label}
                                                </span>
                                                <p className="text-xs text-neutral-500 mt-0.5">{voice.desc}</p>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="text-xs uppercase tracking-wider text-neutral-500 font-bold mb-2 block">Brand Context (Optional)</label>
                                    <textarea
                                        value={onboardingData.brandContext}
                                        onChange={(e) => setOnboardingData(prev => ({ ...prev, brandContext: e.target.value }))}
                                        placeholder="Describe your brand's mission, values, target audience, or any design guidelines..."
                                        rows={3}
                                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:ring-purple-500/50 resize-none"
                                    />
                                </div>
                            </div>

                            <div className="flex gap-3 mt-8">
                                <button
                                    onClick={() => setOnboardingStep('welcome')}
                                    className="px-6 py-3 bg-white/5 border border-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors"
                                >
                                    Back
                                </button>
                                <button
                                    onClick={() => setOnboardingStep('colors')}
                                    disabled={!onboardingData.brandName}
                                    className="flex-1 px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:brightness-110 transition-all disabled:opacity-50"
                                >
                                    Continue
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Colors Step */}
                    {onboardingStep === 'colors' && (
                        <div className="animate-in fade-in slide-in-from-right-4">
                            <h2 className="text-2xl font-light text-white mb-6 text-center">Choose your brand colors</h2>
                            
                            <div className="grid grid-cols-2 gap-4 mb-6">
                                {Object.entries(onboardingData.colors).map(([key, value]) => (
                                    <div key={key} className="space-y-2">
                                        <label className="text-xs uppercase tracking-wider text-neutral-500 font-bold capitalize">{key}</label>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="color"
                                                value={value}
                                                onChange={(e) => setOnboardingData(prev => ({
                                                    ...prev,
                                                    colors: { ...prev.colors, [key]: e.target.value }
                                                }))}
                                                className="w-12 h-12 rounded-lg cursor-pointer border-2 border-white/10"
                                            />
                                            <input
                                                type="text"
                                                value={value}
                                                onChange={(e) => setOnboardingData(prev => ({
                                                    ...prev,
                                                    colors: { ...prev.colors, [key]: e.target.value }
                                                }))}
                                                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-mono"
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Preview */}
                            <div className="p-6 rounded-2xl border border-white/10 mb-6" style={{ background: onboardingData.colors.background }}>
                                <h3 className="text-lg font-bold mb-2" style={{ color: onboardingData.colors.primary }}>{onboardingData.brandName || 'Your Brand'}</h3>
                                <p className="text-sm mb-4" style={{ color: onboardingData.colors.secondary }}>This is how your brand colors will look together.</p>
                                <button className="px-4 py-2 rounded-lg text-white text-sm font-medium" style={{ background: onboardingData.colors.accent }}>
                                    Sample Button
                                </button>
                            </div>

                            <div className="flex gap-3">
                                <button onClick={() => setOnboardingStep('business')} className="px-6 py-3 bg-white/5 border border-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors">
                                    Back
                                </button>
                                <button onClick={() => setOnboardingStep('assets')} className="flex-1 px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:brightness-110 transition-all">
                                    Continue
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Assets Step */}
                    {onboardingStep === 'assets' && (
                        <div className="animate-in fade-in slide-in-from-right-4">
                            <h2 className="text-2xl font-light text-white mb-6 text-center">Upload your logo</h2>
                            
                            <div 
                                onClick={() => fileInputRef.current?.click()}
                                className="border-2 border-dashed border-white/20 rounded-2xl p-12 text-center cursor-pointer hover:border-purple-500/50 transition-all group"
                            >
                                {onboardingData.logoPreview ? (
                                    <div className="relative w-32 h-32 mx-auto">
                                        <Image src={onboardingData.logoPreview} alt="Logo" fill className="object-contain" />
                                    </div>
                                ) : (
                                    <>
                                        <Upload className="w-12 h-12 text-neutral-600 mx-auto mb-4 group-hover:text-purple-400 transition-colors" />
                                        <p className="text-neutral-400">Click to upload your logo</p>
                                        <p className="text-xs text-neutral-600 mt-1">PNG, JPG, SVG up to 5MB</p>
                                    </>
                                )}
                            </div>
                            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />

                            <div className="flex gap-3 mt-8">
                                <button onClick={() => setOnboardingStep('colors')} className="px-6 py-3 bg-white/5 border border-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors">
                                    Back
                                </button>
                                <button onClick={() => setOnboardingStep('complete')} className="flex-1 px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:brightness-110 transition-all">
                                    {onboardingData.logoPreview ? 'Continue' : 'Skip for now'}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Complete Step */}
                    {onboardingStep === 'complete' && (
                        <div className="text-center animate-in fade-in slide-in-from-right-4">
                            <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-green-500/20 to-emerald-500/20 border border-green-500/30 flex items-center justify-center">
                                <Check className="w-10 h-10 text-green-400" />
                            </div>
                            <h2 className="text-2xl font-light text-white mb-3">You're all set!</h2>
                            <p className="text-neutral-400 mb-8">Your brand profile is ready. I'll use this context to create designs that match your identity.</p>
                            
                            <div className="bg-white/5 rounded-2xl p-6 mb-8 text-left">
                                <h3 className="font-medium text-white mb-4">Your Brand Summary</h3>
                                <div className="space-y-2 text-sm">
                                    <div className="flex justify-between"><span className="text-neutral-500">Name:</span><span className="text-white">{onboardingData.brandName}</span></div>
                                    <div className="flex justify-between"><span className="text-neutral-500">Industry:</span><span className="text-white capitalize">{onboardingData.industry}</span></div>
                                    <div className="flex justify-between"><span className="text-neutral-500">Voice:</span><span className="text-white capitalize">{onboardingData.brandVoice}</span></div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-neutral-500">Colors:</span>
                                        <div className="flex gap-1">
                                            {Object.values(onboardingData.colors).map((c, i) => (
                                                <div key={i} className="w-5 h-5 rounded-full border border-white/20" style={{ background: c }} />
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <button
                                onClick={completeOnboarding}
                                disabled={isSaving}
                                className="px-8 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:brightness-110 transition-all disabled:opacity-50"
                            >
                                {isSaving ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Start Creating'}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // ============================================
    // CONVERSATIONAL ONBOARDING VIEW
    // ============================================
    if (viewMode === 'conversational-onboarding') {
        const conversationalSystemPrompt = `You are the Design Agent, a friendly AI design assistant. The user just set up their brand profile and this is your first conversation with them.

Their brand info:
- Name: ${brand?.brandName || 'Not set'}
- Industry: ${brand?.industry || 'Not set'}
- Voice: ${brand?.brandVoice || 'professional'}

Your goal is to have a natural, warm conversation to learn more about their design needs. You want to understand:
1. What kind of designs they typically need (social media, web banners, product photos, etc.)
2. Any specific styles they're drawn to (minimalist, bold, vintage, modern, etc.)
3. Their biggest design challenges or pain points
4. What they're hoping to create first

Keep it conversational and friendly - don't make it feel like an interview. Ask one or two questions at a time. Be genuinely curious and helpful.

Start by warmly greeting them, acknowledging their brand, and asking what kind of designs they usually need to create.`;

        return (
            <div className="h-full flex flex-col bg-gradient-to-b from-purple-900/10 to-transparent">
                {/* Header */}
                <div className="p-6 border-b border-white/5 bg-black/20">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/30 flex items-center justify-center">
                            <Bot className="w-6 h-6 text-purple-400" />
                        </div>
                        <div>
                            <h2 className="text-lg font-medium text-white">Let's get to know each other</h2>
                            <p className="text-sm text-neutral-500">A quick chat to understand your design needs</p>
                        </div>
                        <button
                            onClick={() => setShowFinishOnboarding(true)}
                            className="ml-auto px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm text-neutral-400 hover:text-white transition-all flex items-center gap-2"
                        >
                            <Check className="w-4 h-4" />
                            Finish Setup
                        </button>
                    </div>
                </div>

                {/* Chat Area */}
                <div className="flex-1 overflow-y-auto p-6 space-y-4 scrollbar-styled">
                    {/* Show initial greeting when no messages yet */}
                    {messages.length === 0 && initialGreeting && (
                        <div className="flex justify-start">
                            <div className="max-w-2xl rounded-2xl p-4 text-sm leading-relaxed bg-white/5 text-neutral-200 rounded-tl-sm border border-white/5">
                                <div className="flex items-center gap-2 mb-2 pb-2 border-b border-white/5">
                                    <Bot className="w-4 h-4 text-purple-400" />
                                    <span className="text-[10px] uppercase tracking-wider text-purple-400 font-medium">Design Agent</span>
                                </div>
                                <div className="whitespace-pre-wrap">{initialGreeting}</div>
                            </div>
                        </div>
                    )}

                    {messages.map((m: any) => (
                        <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-2xl rounded-2xl p-4 text-sm leading-relaxed ${
                                m.role === 'user'
                                    ? 'relative overflow-hidden text-white rounded-tr-sm shadow-[0_0_20px_-6px_rgba(139,92,246,0.25)] bg-gradient-to-r from-violet-600 to-purple-600'
                                    : 'bg-gradient-to-b from-white/[0.05] to-white/[0.02] text-neutral-200 rounded-tl-sm border border-white/[0.06]'
                            }`}>
                                {m.role === 'assistant' && (
                                    <div className="flex items-center gap-2 mb-2 pb-2 border-b border-white/5">
                                        <Bot className="w-4 h-4 text-purple-400" />
                                        <span className="text-[10px] uppercase tracking-wider text-purple-400 font-medium">Design Agent</span>
                                    </div>
                                )}
                                {/* Show attached images in message */}
                                {(m.imageUrl || m.imageUrls?.length > 0) && (
                                    <div className="flex flex-wrap gap-2 mb-3">
                                        {(m.imageUrls || [m.imageUrl]).filter(Boolean).map((img: string, idx: number) => (
                                            <a key={idx} href={img} target="_blank" rel="noopener noreferrer" className="block">
                                                <img 
                                                    src={img} 
                                                    alt={`Attached ${idx + 1}`}
                                                    className="max-w-[200px] max-h-[150px] rounded-lg object-cover border border-white/10 hover:border-purple-500/50 transition-all"
                                                />
                                            </a>
                                        ))}
                                    </div>
                                )}
                                {m.role === 'assistant' ? (
                                    <div className="prose prose-sm prose-invert max-w-none prose-p:my-1 prose-headings:my-2 prose-strong:text-white prose-code:text-purple-300 prose-a:text-purple-400">
                                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{getMessageContent(m)}</ReactMarkdown>
                                    </div>
                                ) : (
                                    <div className="whitespace-pre-wrap">{getMessageContent(m)}</div>
                                )}
                            </div>
                        </div>
                    ))}

                    {isChatLoading && (
                        <div className="flex justify-start">
                            <div className="bg-white/5 rounded-2xl p-4 rounded-tl-sm border border-white/5">
                                <div className="flex gap-1.5">
                                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" />
                                </div>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                {/* Input */}
                <div className="relative p-4">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                    {/* Selected image preview */}
                    {selectedImages.length > 0 && (
                        <div className="flex flex-wrap items-center gap-3 mb-3">
                            {selectedImages.map((img, idx) => (
                                <div key={idx} className="flex items-center gap-2 p-2 bg-white/5 border border-white/10 rounded-xl">
                                    <div className="relative w-12 h-12 rounded-lg overflow-hidden">
                                        <img src={img} alt={`Attached ${idx + 1}`} className="w-full h-full object-cover" />
                                    </div>
                                    <button 
                                        type="button"
                                        onClick={() => handleRemoveImage(idx)}
                                        className="p-1.5 hover:bg-white/10 rounded-lg text-neutral-400"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            ))}
                            <span className="text-xs text-neutral-400">{selectedImages.length} image{selectedImages.length !== 1 ? 's' : ''} attached</span>
                        </div>
                    )}
                    <form onSubmit={handleFormSubmit} className="flex gap-2">
                        <div className="flex gap-1">
                            <button 
                                type="button" 
                                onClick={toggleRecording} 
                                className={`p-3 rounded-xl transition-all ${isRecording ? 'bg-red-500/20 text-red-400' : 'bg-white/5 text-neutral-400 hover:text-white'}`}
                            >
                                {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                            </button>
                            <button
                                type="button"
                                onClick={() => imageInputRef.current?.click()}
                                disabled={isUploading}
                                className={`p-3 rounded-xl transition-all ${selectedImages.length > 0 ? 'bg-purple-500/20 text-purple-400' : 'bg-white/5 text-neutral-400 hover:text-white'}`}
                            >
                                {isUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImageIcon className="w-5 h-5" />}
                            </button>
                            <input
                                ref={imageInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleImageUpload}
                            />
                        </div>
                        
                        <input
                            value={localInput}
                            onChange={(e) => setLocalInput(e.target.value)}
                            placeholder={selectedImages.length > 0 ? "Ask me to analyze these images..." : "Tell me about your design needs..."}
                            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                        />
                        <button 
                            type="submit" 
                            disabled={isChatLoading || (!localInput.trim() && selectedImages.length === 0)} 
                            className="p-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white disabled:opacity-50"
                        >
                            <Send className="w-5 h-5" />
                        </button>
                    </form>
                </div>

                {/* Finish Onboarding Modal */}
                {showFinishOnboarding && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <div className="bg-[#0a0a0a] border border-white/10 rounded-2xl max-w-md w-full p-6 animate-in zoom-in-95 fade-in">
                            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-green-500/20 to-emerald-500/20 border border-green-500/30 flex items-center justify-center">
                                <Check className="w-8 h-8 text-green-400" />
                            </div>
                            <h3 className="text-xl font-medium text-white text-center mb-2">Ready to start creating?</h3>
                            <p className="text-neutral-400 text-sm text-center mb-6">
                                You can always come back and chat more. I'll use everything we've discussed to create better designs for you.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowFinishOnboarding(false)}
                                    className="flex-1 px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-neutral-400 hover:text-white transition-colors"
                                >
                                    Keep Chatting
                                </button>
                                <button
                                    onClick={finishConversationalOnboarding}
                                    className="flex-1 px-4 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:brightness-110 transition-all"
                                >
                                    Start Creating
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    // ============================================
    // MAIN CHAT VIEW
    // ============================================
    return (
        <div className="h-full flex relative">
            {/* Ambient background */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[10%] left-[5%] w-[400px] h-[400px] bg-violet-600/[0.03] rounded-full blur-[180px]" />
                <div className="absolute bottom-[15%] right-[10%] w-[350px] h-[350px] bg-cyan-500/[0.02] rounded-full blur-[150px]" />
            </div>

            {/* Sidebar — Glassmorphism */}
            <div className="relative w-64 flex flex-col" style={{ background: 'linear-gradient(to bottom, rgba(8,8,14,0.9), rgba(6,6,10,0.95))' }}>
                <div className="absolute right-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/10 to-transparent" />

                {/* Brand Card */}
                <div className="relative p-4">
                    <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                    <div className="flex items-center gap-3 mb-3">
                        {brand?.logoUrl ? (
                            <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-white/[0.06] border border-white/[0.08]">
                                <Image src={brand.logoUrl} alt="Logo" width={40} height={40} className="object-contain" />
                            </div>
                        ) : (
                            <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-[0_0_15px_-3px_rgba(139,92,246,0.4)]">
                                <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                                <Building2 className="w-5 h-5 text-white relative z-10" />
                            </div>
                        )}
                        <div className="flex-1 min-w-0">
                            <h3 className="font-semibold text-white text-sm truncate">{brand?.brandName || 'Your Brand'}</h3>
                            <p className="text-[10px] text-neutral-600 capitalize tracking-wide">{brand?.industry || 'Not set'}</p>
                        </div>
                    </div>
                    {brand?.brandColors && (
                        <div className="flex gap-1">
                            {Object.values(brand.brandColors).map((c, i) => (
                                <div key={i} className="flex-1 h-2 rounded-full shadow-sm" style={{ background: c as string }} />
                            ))}
                        </div>
                    )}
                </div>

                {/* Nav */}
                <nav className="flex-1 p-2 space-y-0.5">
                    <div className="text-[9px] uppercase tracking-[0.2em] text-neutral-600 font-semibold px-3 pt-2 pb-1">Overview</div>
                    <button
                        onClick={() => setViewMode('dashboard')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 text-left ${viewMode === 'dashboard' ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-200 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'}`}
                    >
                        <BarChart3 className="w-4 h-4" />
                        <span className="text-sm">Dashboard</span>
                    </button>
                    <button
                        onClick={() => setViewMode('history')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 text-left ${viewMode === 'history' ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-200 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'}`}
                    >
                        <Clock className="w-4 h-4" />
                        <span className="text-sm">History</span>
                    </button>

                    {/* Chat Section */}
                    <div className="text-[9px] uppercase tracking-[0.2em] text-neutral-600 font-semibold px-3 pt-4 pb-1">Create</div>
                    <button
                        onClick={() => setViewMode('chat')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 text-left ${viewMode === 'chat' ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-200 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'}`}
                    >
                        <MessageCircle className="w-4 h-4" />
                        <span className="text-sm">Chat</span>
                    </button>
                    <button
                        onClick={() => setViewMode('crop')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 text-left ${viewMode === 'crop' ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-200 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'}`}
                    >
                        <Crop className="w-4 h-4" />
                        <span className="text-sm">Crop</span>
                    </button>

                    {/* Settings Section */}
                    <div className="text-[9px] uppercase tracking-[0.2em] text-neutral-600 font-semibold px-3 pt-4 pb-1">Settings</div>
                    <button
                        onClick={() => setViewMode('settings')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 text-left ${viewMode === 'settings' ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-200 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'}`}
                    >
                        <Settings className="w-4 h-4" />
                        <span className="text-sm">Brand Settings</span>
                    </button>
                    <button
                        onClick={() => setViewMode('assets')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 text-left ${viewMode === 'assets' ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-200 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'}`}
                    >
                        <FileImage className="w-4 h-4" />
                        <span className="text-sm">Assets</span>
                        <span className="ml-auto text-[10px] text-neutral-600">{assets.length}</span>
                    </button>
                    <button
                        onClick={() => setViewMode('telegram')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-300 text-left ${viewMode === 'telegram' ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.03] border border-white/[0.1] text-white shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)]' : 'text-neutral-500 hover:text-neutral-200 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06]'}`}
                    >
                        <MessageCircle className="w-4 h-4" />
                        <span className="text-sm">Telegram</span>
                        {telegram?.isActive && <span className="ml-auto w-2 h-2 rounded-full bg-green-500" />}
                    </button>
                </nav>

                {/* Restart Onboarding */}
                <div className="relative p-4">
                    <div className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                    <button
                        onClick={() => { setViewMode('onboarding'); setOnboardingStep('welcome'); }}
                        className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs text-neutral-600 hover:text-neutral-300 border border-transparent hover:bg-gradient-to-b hover:from-white/[0.04] hover:to-white/[0.01] hover:border-white/[0.06] transition-all duration-300"
                    >
                        <RefreshCw className="w-3 h-3" />
                        Restart Setup
                    </button>
                </div>
            </div>

            {/* Main Content */}
            <div className="relative flex-1 flex flex-col">
                {viewMode === 'chat' && (
                    <>
                        {/* Chat Messages */}
                        <div data-tour="agent-chat" className="flex-1 overflow-y-auto p-6 space-y-5 scrollbar-styled">
                            {messages.length === 0 && (
                                <div className="h-full flex flex-col items-center justify-center text-center p-6">
                                    {/* Glass icon */}
                                    <div className="relative w-20 h-20 rounded-2xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.06] flex items-center justify-center mb-5 shadow-[0_0_30px_-8px_rgba(139,92,246,0.15)]">
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/20 to-transparent" />
                                        <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-violet-500/5 to-transparent pointer-events-none" />
                                        <Bot className="w-10 h-10 text-violet-400/50 relative z-10" />
                                    </div>
                                    <h2 className="text-xl font-semibold text-white mb-2 tracking-tight">How can I help you today?</h2>
                                    <p className="text-neutral-500 text-sm max-w-md mb-8">
                                        I know your brand: <span className="text-violet-400 font-medium">{brand?.brandName}</span>.
                                        Ask me to generate images, create designs, or brainstorm ideas.
                                    </p>
                                    {/* Prompt suggestions — from library or fallback */}
                                    <div className="w-full max-w-xl">
                                        {!libraryLoading && librarySuggestions.length > 0 && (
                                            <div className="flex items-center gap-2 mb-3">
                                                <BookOpen className="w-3.5 h-3.5 text-amber-400/60" />
                                                <span className="text-[10px] text-amber-400/60 uppercase tracking-widest font-semibold">From Your Library</span>
                                                <div className="flex-1 h-px bg-gradient-to-r from-amber-500/10 to-transparent" />
                                            </div>
                                        )}
                                        <div className="grid grid-cols-2 gap-3">
                                            {(librarySuggestions.length > 0 ? librarySuggestions : [
                                                { title: "Generate a hero banner for my website", prompt: "Generate a hero banner for my website", category: "general", variables: [], recommendedModel: null },
                                                { title: "Create social media post designs", prompt: "Create social media post designs", category: "social_media", variables: [], recommendedModel: null },
                                                { title: "Design a product mockup", prompt: "Design a product mockup", category: "product", variables: [], recommendedModel: null },
                                                { title: "Make an email header image", prompt: "Make an email header image", category: "general", variables: [], recommendedModel: null },
                                            ]).map((item, i) => {
                                                const catIcons: Record<string, string> = { general: '🎨', portrait: '👤', product: '📦', social_media: '📱', landscape: '🌄', anime: '🎌', editorial: '📰', branding: '🏷️', abstract: '🌀' };
                                                const icon = catIcons[item.category] || '✨';
                                                const hasVars = item.variables.length > 0;
                                                return (
                                                    <button
                                                        key={i}
                                                        onClick={() => setLocalInput(hasVars ? item.prompt : item.title)}
                                                        className="group/sug relative text-left p-4 rounded-xl text-xs transition-all duration-300 overflow-hidden bg-gradient-to-b from-white/[0.04] to-white/[0.01] border border-white/[0.06] hover:border-white/[0.12] hover:shadow-[0_0_20px_-6px_rgba(139,92,246,0.2)]"
                                                    >
                                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/0 group-hover/sug:via-white/10 to-transparent transition-all duration-500" />
                                                        {/* Title row */}
                                                        <div className="flex items-start gap-2">
                                                            <span className="text-base flex-shrink-0">{icon}</span>
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-neutral-300 group-hover/sug:text-white font-medium truncate transition-colors">{item.title}</p>
                                                                {hasVars && (
                                                                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                                                        {item.variables.slice(0, 3).map((v: string, vi: number) => (
                                                                            <span key={vi} className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400/70 text-[9px] font-bold border border-amber-500/15">{`{{${v}}}`}</span>
                                                                        ))}
                                                                        {item.variables.length > 3 && (
                                                                            <span className="text-[9px] text-neutral-600">+{item.variables.length - 3}</span>
                                                                        )}
                                                                    </div>
                                                                )}
                                                                {item.recommendedModel && (
                                                                    <div className="flex items-center gap-1 mt-1.5">
                                                                        <Zap className="w-2.5 h-2.5 text-violet-500/50" />
                                                                        <span className="text-[9px] text-neutral-600">{item.recommendedModel}</span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {messages.map((m: any) => {
                                const content = getMessageContent(m);
                                // AI SDK v6: tool parts have type "tool-{toolName}", result in "output" field
                                const toolParts = m.parts?.filter((p: any) => {
                                    const t = p.type || '';
                                    return (t.startsWith('tool-') && t !== 'tool-invocation') || t === 'dynamic-tool' || p.toolName;
                                }) || [];
                                // File/image/video/audio parts
                                const fileParts = m.parts?.filter((p: any) => p.type === 'file') || [];
                                const hasTools = toolParts.length > 0;
                                const hasFiles = fileParts.length > 0;
                                // Skip step-start only messages and truly empty ones
                                if (m.role === 'assistant' && !content && !hasTools && !hasFiles) return null;
                                return (
                                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                                    onContextMenu={(e) => {
                                        e.preventDefault();
                                        // Extract first image URL from tool parts if any
                                        const imgPart = toolParts.find((tp: any) => {
                                            const r = tp.output || tp.result;
                                            return r?.images?.[0] || r?.imageUrl;
                                        });
                                        const imgResult = imgPart ? (imgPart.output || imgPart.result) : null;
                                        const imgUrl = imgResult?.images?.[0] || imgResult?.imageUrl;
                                        setContextMenu({ x: e.clientX, y: e.clientY, messageId: m.id, content: content || '', role: m.role, imageUrl: imgUrl });
                                    }}
                                >
                                    <div className={`max-w-2xl rounded-2xl p-4 text-sm ${
                                        m.role === 'user'
                                            ? 'relative overflow-hidden text-white rounded-tr-sm shadow-[0_0_20px_-6px_rgba(139,92,246,0.25)] bg-gradient-to-r from-violet-600 to-purple-600'
                                            : 'relative bg-gradient-to-b from-white/[0.05] to-white/[0.02] text-neutral-200 rounded-tl-sm border border-white/[0.06]'
                                    }`}>
                                        {/* Reply indicator */}
                                        {m.role === 'user' && replyTo?.id === m.id && (
                                            <div className="text-[10px] text-white/50 mb-1 italic">Replying to...</div>
                                        )}
                                        {/* Markdown rendered text */}
                                        {content && (
                                            m.role === 'assistant' ? (
                                                <div className="prose prose-sm prose-invert max-w-none prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0 prose-strong:text-white prose-code:text-purple-300 prose-code:bg-white/10 prose-code:px-1 prose-code:rounded prose-pre:bg-white/5 prose-pre:border prose-pre:border-white/10 prose-a:text-purple-400 prose-a:no-underline hover:prose-a:underline">
                                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
                                                </div>
                                            ) : (
                                                <div className="whitespace-pre-wrap">{content}</div>
                                            )
                                        )}
                                        {/* Inline file/image parts */}
                                        {fileParts.map((fp: any, i: number) => {
                                            if (fp.mediaType?.startsWith('image/')) {
                                                return (
                                                    <div key={i} className="mt-3">
                                                        <div className="relative w-72 h-72 rounded-xl overflow-hidden border border-white/10">
                                                            <Image src={fp.url || `data:${fp.mediaType};base64,${fp.data}`} alt="Image" fill className="object-cover" />
                                                        </div>
                                                    </div>
                                                );
                                            }
                                            if (fp.mediaType?.startsWith('video/')) {
                                                return (
                                                    <div key={i} className="mt-3">
                                                        <video src={fp.url} controls className="w-72 rounded-xl border border-white/10" />
                                                    </div>
                                                );
                                            }
                                            if (fp.mediaType?.startsWith('audio/')) {
                                                return (
                                                    <div key={i} className="mt-3">
                                                        <audio src={fp.url} controls className="w-full" />
                                                    </div>
                                                );
                                            }
                                            return null;
                                        })}
                                        {/* Tool invocations — AI SDK v6 format */}
                                        {toolParts.map((tp: any) => {
                                            // v6: type is "tool-{name}", result is in "output", state is direct
                                            const toolName = tp.toolName || tp.type?.replace(/^tool-/, '');
                                            const state = tp.state === 'result' ? 'result' : (tp.output !== undefined ? 'result' : 'call');
                                            const result = tp.output || tp.result;
                                            return renderToolInvocation({
                                                toolName,
                                                toolCallId: tp.toolCallId || tp.type,
                                                state,
                                                result,
                                            });
                                        })}
                                    </div>
                                </div>
                                );
                            })}

                            {isChatLoading && messages[messages.length - 1]?.role !== 'assistant' && (
                                <div className="flex justify-start">
                                    <div className="relative bg-gradient-to-b from-white/[0.05] to-white/[0.02] rounded-2xl p-4 rounded-tl-sm border border-white/[0.06] overflow-hidden">
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/8 to-transparent" />
                                        <div className="flex gap-2">
                                            <span className="w-2 h-2 bg-violet-400/60 rounded-full animate-bounce [animation-delay:-0.3s]" />
                                            <span className="w-2 h-2 bg-violet-400/60 rounded-full animate-bounce [animation-delay:-0.15s]" />
                                            <span className="w-2 h-2 bg-violet-400/60 rounded-full animate-bounce" />
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Error banner */}
                            {chatError && (
                                <div className="flex justify-start">
                                    <div className="relative max-w-2xl rounded-2xl p-3 bg-gradient-to-b from-red-500/10 to-red-600/5 border border-red-500/20 rounded-tl-sm overflow-hidden">
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-400/15 to-transparent" />
                                        <p className="text-xs text-red-400">{chatError}</p>
                                        <button
                                            onClick={() => setChatError(null)}
                                            className="mt-1 text-[10px] text-red-400/60 hover:text-red-400 transition-colors"
                                        >
                                            Dismiss
                                        </button>
                                    </div>
                                </div>
                            )}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Reply Bar */}
                        {replyTo && (
                            <div className="relative px-4 pt-3 pb-0">
                                <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-violet-500/20 bg-gradient-to-r from-violet-500/10 via-violet-500/5 to-transparent">
                                    <div className="w-1 h-8 rounded-full bg-gradient-to-b from-violet-400 to-purple-500 flex-shrink-0" />
                                    <div className="flex-1 min-w-0">
                                        <p className="text-[9px] text-violet-400 uppercase tracking-widest font-semibold mb-0.5">Replying to {replyTo.role}</p>
                                        <p className="text-xs text-neutral-400 truncate">{replyTo.content.slice(0, 100)}{replyTo.content.length > 100 ? '...' : ''}</p>
                                    </div>
                                    <button onClick={() => setReplyTo(null)} className="p-1 rounded-lg text-neutral-600 hover:text-white hover:bg-white/[0.06] transition-all">
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Input */}
                        <div className="relative p-4">
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />
                        {/* Model Selector - Image Model Only */}
                            {imageModels.length > 1 && (
                                <div className="flex gap-2 mb-2">
                                    <select
                                        value={selectedImageModel}
                                        onChange={(e) => setSelectedImageModel(e.target.value)}
                                        className="bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-3 py-2 text-xs text-neutral-400 focus:outline-none focus:border-violet-500/30 focus:shadow-[0_0_12px_-4px_rgba(139,92,246,0.2)] transition-all duration-300"
                                    >
                                        {sortByReadiness(imageModels, 'image').map((m: any) => (
                                            <option key={m.modelId} value={m.modelId}>{m.name}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {/* Recording indicator bar */}
                            {isRecording && !isGemma4Selected && (
                                <div className="flex items-center gap-3 mb-2 px-3 py-2 bg-violet-500/10 border border-violet-500/20 rounded-xl">
                                    <span className="relative flex h-3 w-3">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75" />
                                        <span className="relative inline-flex rounded-full h-3 w-3 bg-violet-500" />
                                    </span>
                                    <span className="text-xs text-violet-400 font-medium">Listening — speak now</span>
                                    <span className="text-[10px] text-neutral-600 ml-auto">Auto-sends after pause · Tap mic to stop</span>
                                </div>
                            )}
                            {isRecording && isGemma4Selected && (
                                <div className="flex items-center gap-3 mb-2 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-xl">
                                    <span className="relative flex h-3 w-3">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                                        <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500" />
                                    </span>
                                    <span className="text-xs text-red-400 font-medium">Recording... {recordingDuration}s</span>
                                    <span className="text-[10px] text-neutral-600 ml-auto">Tap mic to stop & send</span>
                                </div>
                            )}
                            {isSendingAudio && (
                                <div className="flex items-center gap-2 mb-2 px-3 py-2 bg-purple-500/10 border border-purple-500/20 rounded-xl">
                                    <Loader2 className="w-3 h-3 animate-spin text-purple-400" />
                                    <span className="text-xs text-purple-400 font-medium">Transcribing voice...</span>
                                </div>
                            )}
                            <form data-tour="agent-input" data-agent-form onSubmit={handleFormSubmit} className="flex flex-col gap-2">
                                {/* Selected image preview */}
                                {selectedImages.length > 0 && (
                                    <div className="relative rounded-xl overflow-hidden border border-violet-500/15 bg-gradient-to-r from-violet-500/[0.06] via-violet-500/[0.03] to-transparent p-3">
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/20 to-transparent" />
                                        <div className="flex items-center gap-2 mb-2">
                                            <ImageIcon className="w-3.5 h-3.5 text-violet-400" />
                                            <span className="text-[10px] text-violet-300 uppercase tracking-widest font-semibold">{selectedImages.length} image{selectedImages.length !== 1 ? 's' : ''} attached</span>
                                            <span className="text-[9px] text-neutral-600 ml-1">— persistent until removed</span>
                                            <button
                                                type="button"
                                                onClick={() => { setSelectedImages([]); if (imageInputRef.current) imageInputRef.current.value = ''; }}
                                                className="ml-auto text-[10px] text-red-400/60 hover:text-red-400 transition-colors px-2 py-0.5 rounded border border-red-500/10 hover:border-red-500/20 hover:bg-red-500/5"
                                            >
                                                Clear all
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {selectedImages.map((img, idx) => (
                                                <div key={idx} className="group/img relative w-14 h-14 rounded-lg overflow-hidden border border-white/[0.08] hover:border-violet-500/30 transition-all duration-300">
                                                    <img src={img} alt={`Attached ${idx + 1}`} className="w-full h-full object-cover" />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveImage(idx)}
                                                        className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover/img:opacity-100 transition-opacity duration-200"
                                                    >
                                                        <X className="w-4 h-4 text-white" />
                                                    </button>
                                                    <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-[8px] text-white text-center py-0.5">{idx + 1}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                {/* Uploading indicator */}
                                {isUploading && (
                                    <div className="flex items-center gap-2 px-3 py-2 bg-purple-500/10 border border-purple-500/20 rounded-xl">
                                        <Loader2 className="w-3 h-3 animate-spin text-purple-400" />
                                        <span className="text-xs text-purple-400 font-medium">Uploading image...</span>
                                    </div>
                                )}
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={toggleRecording}
                                        disabled={isSendingAudio || isUploading}
                                        className={`relative p-3 rounded-xl overflow-hidden transition-all duration-300 ${
                                            isRecording
                                                ? 'bg-gradient-to-b from-red-500/20 to-red-600/10 text-red-400 border border-red-500/30 shadow-[0_0_15px_-4px_rgba(239,68,68,0.3)] animate-pulse'
                                                : isGemma4Selected
                                                ? 'bg-gradient-to-b from-violet-500/15 to-violet-600/5 text-violet-400 hover:text-violet-300 border border-violet-500/20 hover:border-violet-400/30'
                                                : 'bg-gradient-to-b from-white/[0.05] to-white/[0.02] text-neutral-500 hover:text-white border border-white/[0.06] hover:border-white/[0.1]'
                                        } disabled:opacity-50`}
                                        title={isGemma4Selected ? 'Voice record (Gemma 4)' : 'Speech-to-text'}
                                    >
                                        {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                                        {isRecording && !isGemma4Selected && (
                                            <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                                                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500" />
                                            </span>
                                        )}
                                    </button>
                                    {/* Image upload button */}
                                    <button
                                        type="button"
                                        onClick={() => imageInputRef.current?.click()}
                                        disabled={isUploading}
                                        className={`relative p-3 rounded-xl overflow-hidden transition-all duration-300 ${
                                            selectedImages.length > 0
                                                ? 'bg-gradient-to-b from-violet-500/15 to-violet-600/5 text-violet-400 border border-violet-500/20'
                                                : 'bg-gradient-to-b from-white/[0.05] to-white/[0.02] text-neutral-500 hover:text-white border border-white/[0.06] hover:border-white/[0.1]'
                                        } disabled:opacity-50`}
                                        title="Upload image"
                                    >
                                        <LucideImage className="w-5 h-5" />
                                    </button>
                                    <input
                                        ref={imageInputRef}
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={handleImageUpload}
                                    />
                                    <input
                                        value={localInput}
                                        onChange={(e) => setLocalInput(e.target.value)}
                                        placeholder={isRecording && !isGemma4Selected ? "Listening... speak now" : isGemma4Selected ? "Type or tap mic to speak..." : "Describe what you want to create..."}
                                        className="flex-1 bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/[0.06] rounded-xl px-5 py-3 text-sm text-white placeholder:text-neutral-700 focus:outline-none focus:border-violet-500/30 focus:shadow-[0_0_15px_-4px_rgba(139,92,246,0.2)] transition-all duration-300 font-light tracking-wide"
                                    />
                                    <button
                                        type="submit"
                                        disabled={isChatLoading || (!localInput.trim() && selectedImages.length === 0) || isUploading}
                                        className="group/send relative p-3.5 rounded-xl overflow-hidden text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-300 hover:scale-105 hover:shadow-[0_0_20px_-4px_rgba(139,92,246,0.4)]"
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-r from-violet-600 to-purple-600" />
                                        <div className="absolute inset-0 bg-gradient-to-b from-white/15 to-transparent" />
                                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                                        <Send className="w-5 h-5 relative z-10" />
                                    </button>
                                </div>
                            </form>
                        </div>
                    </>
                )}

                {viewMode === 'crop' && (
                    <div className="flex-1 overflow-hidden">
                        <CropperPage
                            initialImage={cropImageUrl}
                            onCropComplete={(url) => {
                                setCropImageUrl(undefined);
                                setViewMode('chat');
                            }}
                        />
                    </div>
                )}

                {viewMode === 'settings' && (
                    <div className="flex-1 overflow-y-auto p-6">
                        <h2 className="text-xl font-light text-white mb-6">Brand Settings</h2>
                        <p className="text-neutral-500 text-sm">Edit your brand profile to update how designs are generated.</p>
                        <button onClick={() => { setViewMode('onboarding'); setOnboardingStep('business'); }} className="mt-4 px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg text-sm">
                            Edit Brand Profile
                        </button>
                    </div>
                )}

                {viewMode === 'assets' && (
                    <div className="flex-1 overflow-y-auto p-6">
                        <div className="flex items-center justify-between mb-6">
                            <h2 className="text-xl font-light text-white">Brand Assets</h2>
                            <button className="flex items-center gap-2 px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg text-sm">
                                <Plus className="w-4 h-4" /> Upload
                            </button>
                        </div>
                        {assets.length === 0 ? (
                            <div className="text-center py-12 text-neutral-500">
                                <FileImage className="w-12 h-12 mx-auto mb-3 opacity-50" />
                                <p>No assets uploaded yet</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                                {assets.map(asset => (
                                    <div key={asset.id} className="aspect-square rounded-xl overflow-hidden bg-white/5 border border-white/10 relative group">
                                        <Image src={asset.url} alt={asset.name} fill className="object-cover" />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {viewMode === 'telegram' && (
                    <div className="flex-1 overflow-y-auto p-6">
                        <h2 className="text-xl font-light text-white mb-6">Telegram Connection</h2>
                        
                        {telegram?.isActive ? (
                            <div className="bg-green-500/10 border border-green-500/30 rounded-2xl p-6">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="w-12 h-12 rounded-full bg-green-500/20 flex items-center justify-center">
                                        <Check className="w-6 h-6 text-green-400" />
                                    </div>
                                    <div>
                                        <h3 className="text-white font-medium">Connected</h3>
                                        <p className="text-sm text-green-400">@{telegram.username || telegram.firstName}</p>
                                    </div>
                                </div>
                                <p className="text-sm text-neutral-400 mb-4">
                                    You can now chat with Design Agent directly in Telegram. Send images for editing or request new designs on the go.
                                </p>
                                <button onClick={disconnectTelegram} className="flex items-center gap-2 px-4 py-2 bg-red-500/20 text-red-400 rounded-lg text-sm hover:bg-red-500/30 transition-colors">
                                    <Unlink className="w-4 h-4" /> Disconnect
                                </button>
                            </div>
                        ) : (
                            <div className="bg-white/5 border border-white/10 rounded-2xl p-6 text-center">
                                <MessageCircle className="w-12 h-12 text-purple-400 mx-auto mb-4" />
                                <h3 className="text-white font-medium mb-2">Connect Telegram</h3>
                                <p className="text-sm text-neutral-400 mb-6 max-w-md mx-auto">
                                    Get Design Agent in your pocket. Generate images, manage your brand, and chat with AI directly from Telegram.
                                </p>
                                <button
                                    onClick={connectTelegram}
                                    disabled={telegramConnectLoading && !telegramConnect}
                                    className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:brightness-110 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    {telegramConnectLoading && !telegramConnect ? (
                                        <><Loader2 className="w-4 h-4 animate-spin" /> Preparing code…</>
                                    ) : (
                                        <><Link2 className="w-4 h-4" /> {telegramConnect ? 'Open Telegram to Connect' : 'Connect Telegram Bot'}</>
                                    )}
                                </button>

                                {telegramConnectError && (
                                    <div className="mt-4 text-sm text-red-400">
                                        {telegramConnectError}
                                        <button onClick={() => loadTelegramConnectCode()} className="ml-2 underline hover:text-red-300">Retry</button>
                                    </div>
                                )}

                                {telegramConnectLoading && !telegramConnect && !telegramConnectError && (
                                    <div className="mt-6 text-xs text-neutral-500 flex items-center justify-center gap-2">
                                        <Loader2 className="w-3 h-3 animate-spin" /> Preparing your /connect command…
                                    </div>
                                )}

                                {telegramConnect && (
                                    <div className="mt-6 max-w-md mx-auto text-left space-y-4">
                                        <div className="text-xs text-neutral-400 text-center">
                                            Already in Telegram? Paste this command to <span className="text-white">@{telegramConnect.botUsername}</span>:
                                        </div>

                                        {/* Full /connect command - one-click copy */}
                                        <div>
                                            <div className="flex items-center justify-between mb-1.5">
                                                <span className="text-[11px] uppercase tracking-wider text-neutral-500">Command</span>
                                                <button
                                                    onClick={() => copyTelegramValue('command', `/connect ${telegramConnect.token}`)}
                                                    className="inline-flex items-center gap-1.5 text-xs text-purple-300 hover:text-white transition-colors"
                                                >
                                                    {telegramCopied === 'command' ? (
                                                        <><Check className="w-3 h-3" /> Copied</>
                                                    ) : (
                                                        <><Copy className="w-3 h-3" /> Copy command</>
                                                    )}
                                                </button>
                                            </div>
                                            <button
                                                onClick={() => copyTelegramValue('command', `/connect ${telegramConnect.token}`)}
                                                className="w-full text-left font-mono text-xs sm:text-sm bg-black/40 border border-white/10 rounded-lg px-3 py-2.5 text-purple-200 break-all hover:border-purple-500/50 transition-colors"
                                                title="Click to copy"
                                            >
                                                /connect {telegramConnect.token}
                                            </button>
                                        </div>

                                        {/* Just the code - in case they already typed /connect */}
                                        <div>
                                            <div className="flex items-center justify-between mb-1.5">
                                                <span className="text-[11px] uppercase tracking-wider text-neutral-500">Code only</span>
                                                <button
                                                    onClick={() => copyTelegramValue('code', telegramConnect.token)}
                                                    className="inline-flex items-center gap-1.5 text-xs text-purple-300 hover:text-white transition-colors"
                                                >
                                                    {telegramCopied === 'code' ? (
                                                        <><Check className="w-3 h-3" /> Copied</>
                                                    ) : (
                                                        <><Copy className="w-3 h-3" /> Copy code</>
                                                    )}
                                                </button>
                                            </div>
                                            <button
                                                onClick={() => copyTelegramValue('code', telegramConnect.token)}
                                                className="w-full text-left font-mono text-xs bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-neutral-300 break-all hover:border-purple-500/50 transition-colors"
                                                title="Click to copy"
                                            >
                                                {telegramConnect.token}
                                            </button>
                                        </div>

                                        <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1">
                                            <a href={telegramConnect.connectUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-purple-300 hover:text-white transition-colors">
                                                <Link2 className="w-3 h-3" /> Open @{telegramConnect.botUsername}
                                            </a>
                                            <span>Expires in 10 minutes</span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* ============================================ */}
                {/* DASHBOARD VIEW */}
                {/* ============================================ */}
                {viewMode === 'dashboard' && (
                    <div className="flex-1 overflow-y-auto p-6 space-y-6">
                        {dashboardLoading ? (
                            <div className="flex items-center justify-center h-64">
                                <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
                            </div>
                        ) : (
                            <>
                                {/* Header */}
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-2xl font-light text-white">Dashboard</h2>
                                        <p className="text-sm text-neutral-500">Your design activity at a glance</p>
                                    </div>
                                    <button
                                        onClick={loadDashboardStats}
                                        className="p-2 text-neutral-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
                                    >
                                        <RefreshCw className="w-4 h-4" />
                                    </button>
                                </div>

                                {/* Quick Stats */}
                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-purple-500/30 transition-colors">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="p-2 bg-purple-500/10 rounded-lg">
                                                <LucideImage className="w-5 h-5 text-purple-400" />
                                            </div>
                                        </div>
                                        <p className="text-2xl font-bold text-white">{dashboardStats.imagesGenerated}</p>
                                        <p className="text-xs text-neutral-500">Images Generated</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openProviderSetup()}
                                        className="text-left bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-yellow-500/30 transition-colors"
                                    >
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="p-2 bg-yellow-500/10 rounded-lg">
                                                <Zap className="w-5 h-5 text-yellow-400" />
                                            </div>
                                        </div>
                                        <p className="text-2xl font-bold text-white">Unlimited</p>
                                        <p className="text-xs text-neutral-500">With your own AI keys</p>
                                    </button>
                                    <div className="bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-blue-500/30 transition-colors">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="p-2 bg-blue-500/10 rounded-lg">
                                                <Calendar className="w-5 h-5 text-blue-400" />
                                            </div>
                                        </div>
                                        <p className="text-2xl font-bold text-white">{dashboardStats.activeDays}</p>
                                        <p className="text-xs text-neutral-500">Active Days</p>
                                    </div>
                                    <div className="bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-green-500/30 transition-colors">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="p-2 bg-green-500/10 rounded-lg">
                                                <MessageCircle className="w-5 h-5 text-green-400" />
                                            </div>
                                        </div>
                                        <p className="text-2xl font-bold text-white">{dashboardStats.totalGenerations}</p>
                                        <p className="text-xs text-neutral-500">Conversations</p>
                                    </div>
                                </div>

                                {/* Recent Activity */}
                                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                                    <div className="flex items-center justify-between mb-6">
                                        <h3 className="text-lg font-medium text-white flex items-center gap-2">
                                            <Activity className="w-5 h-5 text-green-400" />
                                            Recent Activity
                                        </h3>
                                        <button
                                            onClick={() => setViewMode('history')}
                                            className="text-sm text-purple-400 hover:text-purple-300 flex items-center gap-1"
                                        >
                                            View all <ChevronRight className="w-3 h-3" />
                                        </button>
                                    </div>

                                    {dashboardStats.recentInteractions.length > 0 ? (
                                        <div className="space-y-3">
                                            {dashboardStats.recentInteractions.slice(0, 5).map((interaction) => (
                                                <div
                                                    key={interaction.id}
                                                    className="flex items-center gap-4 p-3 bg-black/30 border border-white/5 rounded-xl hover:border-white/10 transition-colors cursor-pointer"
                                                    onClick={() => setViewMode('history')}
                                                >
                                                    <div className="w-12 h-12 rounded-lg bg-neutral-800 overflow-hidden flex-shrink-0">
                                                        {interaction.thumbnail ? (
                                                            <Image 
                                                                src={interaction.thumbnail} 
                                                                alt="" 
                                                                width={48}
                                                                height={48}
                                                                className="w-full h-full object-cover"
                                                            />
                                                        ) : (
                                                            <div className="w-full h-full bg-gradient-to-br from-purple-500/20 to-pink-500/20 flex items-center justify-center">
                                                                <LucideImage className="w-5 h-5 text-neutral-500" />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm text-white truncate">
                                                            {interaction.prompt}
                                                        </p>
                                                        <p className="text-xs text-neutral-500 flex items-center gap-2">
                                                            <span>{new Date(interaction.timestamp).toLocaleDateString()}</span>
                                                            <span>•</span>
                                                            <span>{interaction.imagesCount} images</span>
                                                        </p>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="text-center py-8">
                                            <MessageCircle className="w-12 h-12 mx-auto text-neutral-600 mb-3" />
                                            <p className="text-neutral-500 mb-2">No activity yet</p>
                                            <p className="text-sm text-neutral-600">
                                                Start chatting to see your activity here
                                            </p>
                                            <button
                                                onClick={() => setViewMode('chat')}
                                                className="mt-4 px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg text-sm hover:bg-purple-500/30 transition-colors"
                                            >
                                                Start Creating
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {/* Generated Images Gallery */}
                                {generatedImages.length > 0 && (
                                    <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                                        <div className="flex items-center justify-between mb-6">
                                            <h3 className="text-lg font-medium text-white flex items-center gap-2">
                                                <Grid3X3 className="w-5 h-5 text-purple-400" />
                                                Generated Images
                                            </h3>
                                            <span className="text-xs text-neutral-500">{generatedImages.length} images</span>
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                            {generatedImages.slice(0, 8).map((img) => (
                                                <div
                                                    key={img.id}
                                                    className="aspect-square rounded-xl overflow-hidden bg-neutral-800 border border-white/5 hover:border-purple-500/50 transition-all cursor-pointer group relative"
                                                    onClick={() => setExpandedImage(img.url)}
                                                >
                                                    <Image src={img.url} alt={img.prompt} fill className="object-cover group-hover:scale-105 transition-transform" />
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2">
                                                        <p className="text-[10px] text-white line-clamp-2">{img.prompt}</p>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Quick Actions */}
                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        onClick={() => setViewMode('chat')}
                                        className="bg-gradient-to-r from-purple-500/10 to-pink-500/10 border border-purple-500/20 rounded-2xl p-6 hover:border-purple-500/40 transition-all group text-left"
                                    >
                                        <Bot className="w-8 h-8 text-purple-400 mb-3 group-hover:scale-110 transition-transform" />
                                        <h3 className="text-white font-medium mb-1">New Design</h3>
                                        <p className="text-xs text-neutral-500">Start a new conversation</p>
                                    </button>
                                    <button
                                        onClick={() => setViewMode('history')}
                                        className="bg-white/5 border border-white/10 rounded-2xl p-6 hover:border-white/20 transition-all group text-left"
                                    >
                                        <Clock className="w-8 h-8 text-neutral-400 mb-3 group-hover:text-white transition-colors" />
                                        <h3 className="text-white font-medium mb-1">View History</h3>
                                        <p className="text-xs text-neutral-500">Browse past interactions</p>
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {/* ============================================ */}
                {/* HISTORY VIEW */}
                {/* ============================================ */}
                {viewMode === 'history' && (
                    <div className="flex-1 flex flex-col overflow-hidden">
                        {/* Header & Filters */}
                        <div className="p-6 border-b border-white/5 space-y-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h2 className="text-2xl font-light text-white flex items-center gap-3">
                                        <Clock className="w-6 h-6 text-purple-400" />
                                        Interaction History
                                    </h2>
                                    <p className="text-sm text-neutral-500 mt-1">View your past conversations with the design agent</p>
                                </div>
                            </div>

                            {/* Search & Filter */}
                            <div className="flex flex-col sm:flex-row gap-4">
                                <div className="flex-1 relative">
                                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                                    <input
                                        type="text"
                                        value={historySearchQuery}
                                        onChange={(e) => setHistorySearchQuery(e.target.value)}
                                        placeholder="Search conversations..."
                                        className="w-full bg-black/30 border border-white/10 rounded-xl pl-11 pr-4 py-2.5 text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/20 transition-all"
                                    />
                                </div>
                                <div className="relative">
                                    <select
                                        value={historyDateFilter}
                                        onChange={(e) => setHistoryDateFilter(e.target.value)}
                                        className="appearance-none bg-black/30 border border-white/10 rounded-xl pl-11 pr-10 py-2.5 text-white focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/20 transition-all cursor-pointer"
                                    >
                                        <option value="all" className="bg-neutral-900">All time</option>
                                        <option value="today" className="bg-neutral-900">Today</option>
                                        <option value="week" className="bg-neutral-900">This week</option>
                                        <option value="month" className="bg-neutral-900">This month</option>
                                    </select>
                                    <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500 pointer-events-none" />
                                    <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500 pointer-events-none" />
                                </div>
                            </div>
                        </div>

                        {/* History Content */}
                        <div className="flex-1 overflow-y-auto p-6 space-y-6">
                            {historyInteractions.length > 0 ? (
                                <>
                                    {/* Group by date */}
                                    {Object.entries(
                                        historyInteractions.reduce((groups: Record<string, HistoryInteraction[]>, interaction) => {
                                            const dateKey = new Date(interaction.timestamp).toLocaleDateString('en-US', {
                                                weekday: 'long',
                                                year: 'numeric',
                                                month: 'long',
                                                day: 'numeric',
                                            });
                                            if (!groups[dateKey]) groups[dateKey] = [];
                                            groups[dateKey].push(interaction);
                                            return groups;
                                        }, {})
                                    ).map(([date, interactions]) => (
                                        <div key={date}>
                                            {/* Date separator */}
                                            <div className="flex items-center gap-4 mb-4">
                                                <div className="h-px flex-1 bg-white/5" />
                                                <span className="text-xs text-neutral-500 font-medium">{date}</span>
                                                <div className="h-px flex-1 bg-white/5" />
                                            </div>

                                            {/* Messages */}
                                            <div className="space-y-4">
                                                {interactions.map((interaction) => (
                                                    <div 
                                                        key={interaction.id} 
                                                        className={`flex ${interaction.type === 'user' ? 'justify-end' : 'justify-start'}`}
                                                    >
                                                        <div className={`max-w-2xl rounded-2xl p-4 ${
                                                            interaction.type === 'user'
                                                                ? 'bg-gradient-to-r from-purple-600/50 to-pink-600/50 text-white rounded-tr-sm'
                                                                : 'bg-white/5 text-neutral-200 rounded-tl-sm border border-white/5'
                                                        }`}>
                                                            {interaction.type === 'agent' && (
                                                                <div className="flex items-center gap-2 mb-2 pb-2 border-b border-white/5">
                                                                    <Bot className="w-4 h-4 text-purple-400" />
                                                                    <span className="text-[10px] uppercase tracking-wider text-purple-400 font-medium">Design Agent</span>
                                                                    <span className="text-[10px] text-neutral-600 ml-auto">
                                                                        {new Date(interaction.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                    </span>
                                                                </div>
                                                            )}
                                                            <p className="text-sm whitespace-pre-wrap">{interaction.content}</p>
                                                            
                                                            {/* Images */}
                                                            {interaction.images.length > 0 && (
                                                                <div className="mt-3 flex gap-2 flex-wrap">
                                                                    {interaction.images.map((img) => (
                                                                        <div 
                                                                            key={img.id} 
                                                                            className="relative w-32 h-32 rounded-lg overflow-hidden border border-white/10 cursor-pointer hover:border-purple-500/50 transition-colors"
                                                                            onClick={() => setExpandedImage(img.url)}
                                                                        >
                                                                            <Image src={img.url} alt={img.prompt} fill className="object-cover" />
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {/* Tools used */}
                                                            {interaction.toolsUsed.length > 0 && (
                                                                <div className="mt-2 flex gap-1 flex-wrap">
                                                                    {interaction.toolsUsed.map((tool) => (
                                                                        <span key={tool} className="text-[10px] px-2 py-0.5 bg-purple-500/20 text-purple-400 rounded-full">
                                                                            {tool.replace(/_/g, ' ')}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))}

                                    {/* Load more */}
                                    {historyHasMore && (
                                        <div className="flex justify-center py-4">
                                            <button
                                                onClick={() => loadHistory()}
                                                disabled={historyLoading}
                                                className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm text-neutral-400 hover:text-white transition-all disabled:opacity-50"
                                            >
                                                {historyLoading ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    <ChevronDown className="w-4 h-4" />
                                                )}
                                                Load more
                                            </button>
                                        </div>
                                    )}
                                </>
                            ) : historyLoading ? (
                                <div className="flex items-center justify-center h-64">
                                    <Loader2 className="w-8 h-8 text-purple-400 animate-spin" />
                                </div>
                            ) : (
                                <div className="text-center py-16">
                                    <Clock className="w-16 h-16 mx-auto text-neutral-600 mb-4" />
                                    <p className="text-neutral-400 mb-2">No interactions found</p>
                                    <p className="text-sm text-neutral-500">
                                        {historySearchQuery || historyDateFilter !== 'all'
                                            ? 'Try adjusting your filters'
                                            : 'Start chatting with your design agent to see history here'}
                                    </p>
                                    <button
                                        onClick={() => setViewMode('chat')}
                                        className="mt-4 px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg text-sm hover:bg-purple-500/30 transition-colors"
                                    >
                                        Start Creating
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Fullscreen Image Modal */}
                {expandedImage && (
                    <div
                        className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
                        onClick={() => setExpandedImage(null)}
                    >
                        <button
                            onClick={() => setExpandedImage(null)}
                            className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white transition-colors"
                        >
                            <X className="w-6 h-6" />
                        </button>
                        <Image
                            src={expandedImage}
                            alt="Expanded view"
                            width={1200}
                            height={800}
                            className="max-w-full max-h-full object-contain rounded-lg"
                            onClick={(e) => e.stopPropagation()}
                        />
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                // Trigger download
                                const link = document.createElement('a');
                                link.href = expandedImage;
                                link.download = `design-${Date.now()}.png`;
                                link.click();
                            }}
                            className="absolute bottom-4 right-4 flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors"
                        >
                            <Download className="w-4 h-4" />
                            Download
                        </button>
                    </div>
                )}
                {/* History Image Focus Modal */}
                {focusedHistoryImage && (
                    <div
                        className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4 md:p-8"
                        onClick={() => setFocusedHistoryImage(null)}
                    >
                        <button
                            onClick={() => setFocusedHistoryImage(null)}
                            className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white transition-colors z-10"
                        >
                            <X className="w-6 h-6" />
                        </button>
                        
                        <div 
                            className="w-full max-w-6xl max-h-[90vh] bg-[#0a0a0a] rounded-2xl overflow-hidden flex flex-col md:flex-row"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Media Section */}
                            <div className="flex-1 min-h-[300px] md:min-h-0 bg-black flex items-center justify-center p-4">
                                {focusedHistoryImage.isVideo ? (
                                    <video
                                        src={focusedHistoryImage.url}
                                        controls
                                        autoPlay
                                        className="max-w-full max-h-[60vh] md:max-h-[80vh] rounded-lg"
                                    />
                                ) : (
                                    <Image
                                        src={focusedHistoryImage.url}
                                        alt="Focused image"
                                        width={800}
                                        height={600}
                                        className="max-w-full max-h-[60vh] md:max-h-[80vh] object-contain rounded-lg"
                                    />
                                )}
                            </div>
                            
                            {/* Details Sidebar */}
                            <div className="w-full md:w-80 bg-[#0a0a0a] border-t md:border-t-0 md:border-l border-white/10 p-6 flex flex-col">
                                <div className="flex-1 overflow-y-auto space-y-6">
                                    {/* Prompt */}
                                    {focusedHistoryImage.prompt && (
                                        <div>
                                            <h4 className="text-xs uppercase tracking-wider text-neutral-500 font-semibold mb-2">Prompt</h4>
                                            <p className="text-sm text-neutral-200 leading-relaxed">{focusedHistoryImage.prompt}</p>
                                        </div>
                                    )}
                                    
                                    {/* Metadata */}
                                    <div className="space-y-3">
                                        {focusedHistoryImage.createdAt && (
                                            <div>
                                                <h4 className="text-xs uppercase tracking-wider text-neutral-500 font-semibold mb-1">Created</h4>
                                                <p className="text-sm text-neutral-300">
                                                    {new Date(focusedHistoryImage.createdAt).toLocaleDateString('en-US', {
                                                        month: 'short',
                                                        day: 'numeric',
                                                        year: 'numeric',
                                                        hour: '2-digit',
                                                        minute: '2-digit'
                                                    })}
                                                </p>
                                            </div>
                                        )}
                                        {focusedHistoryImage.projectName && (
                                            <div>
                                                <h4 className="text-xs uppercase tracking-wider text-neutral-500 font-semibold mb-1">Project</h4>
                                                <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-purple-500/10 border border-purple-500/20 rounded-full text-xs text-purple-400">
                                                    <Briefcase className="w-3 h-3" />
                                                    {focusedHistoryImage.projectName}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                
                                {/* Action Buttons */}
                                <div className="mt-6 pt-6 border-t border-white/10 space-y-2">
                                    <button
                                        onClick={() => {
                                            const link = document.createElement('a');
                                            link.href = focusedHistoryImage.url;
                                            link.download = `flypic-${Date.now()}.${focusedHistoryImage.isVideo ? 'mp4' : 'png'}`;
                                            link.click();
                                        }}
                                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors text-sm"
                                    >
                                        <Download className="w-4 h-4" />
                                        {focusedHistoryImage.isVideo ? 'Download Video' : 'Download Image'}
                                    </button>
                                    
                                    {!focusedHistoryImage.isVideo && (
                                        <button
                                            onClick={() => {
                                                setCropImageUrl(focusedHistoryImage.url);
                                                setFocusedHistoryImage(null);
                                                setViewMode('crop');
                                            }}
                                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-white/5 hover:bg-white/10 text-white border border-white/20 rounded-lg transition-colors text-sm"
                                        >
                                            <Crop className="w-4 h-4" />
                                            Crop
                                        </button>
                                    )}
                                    
                                    <button
                                        onClick={() => {
                                            setLocalInput(`Generate similar: ${focusedHistoryImage.prompt || 'similar style'}`);
                                            setFocusedHistoryImage(null);
                                        }}
                                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 border border-purple-500/30 rounded-lg transition-colors text-sm"
                                    >
                                        <Sparkles className="w-4 h-4" />
                                        Generate Similar
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Context Menu Overlay */}
            {contextMenu && (
                <>
                    <div className="fixed inset-0 z-[200]" onClick={() => setContextMenu(null)} />
                    <div
                        className="fixed z-[201] py-2 px-1.5 min-w-[180px] rounded-xl border border-white/[0.08] backdrop-blur-3xl shadow-[0_8px_40px_-8px_rgba(0,0,0,0.7),0_0_30px_-10px_rgba(139,92,246,0.15)]"
                        style={{
                            top: Math.min(contextMenu.y, window.innerHeight - 200),
                            left: Math.min(contextMenu.x, window.innerWidth - 200),
                            background: 'linear-gradient(to bottom, rgba(14,14,20,0.97), rgba(8,8,12,0.97))',
                        }}
                    >
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent rounded-t-xl" />

                        {/* Reply */}
                        <button
                            onClick={() => {
                                setReplyTo({ id: contextMenu.messageId, content: contextMenu.content, role: contextMenu.role });
                                setContextMenu(null);
                            }}
                            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-all"
                        >
                            <MessageCircle className="w-3.5 h-3.5" /> Reply
                        </button>

                        {/* Copy text */}
                        {contextMenu.content && (
                            <button
                                onClick={() => {
                                    navigator.clipboard.writeText(contextMenu.content);
                                    setContextMenu(null);
                                }}
                                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-all"
                            >
                                <Copy className="w-3.5 h-3.5" /> Copy Text
                            </button>
                        )}

                        {/* Pull image into context */}
                        {contextMenu.imageUrl && (
                            <>
                                <div className="h-px bg-white/[0.04] my-1 mx-2" />
                                <button
                                    onClick={() => {
                                        setSelectedImages(prev => [...prev, contextMenu.imageUrl!]);
                                        setContextMenu(null);
                                    }}
                                    className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs text-violet-400 hover:text-violet-300 hover:bg-violet-500/10 transition-all"
                                >
                                    <ImageIcon className="w-3.5 h-3.5" /> Attach to Context
                                </button>
                                <button
                                    onClick={() => {
                                        downloadImage(contextMenu.imageUrl!);
                                        setContextMenu(null);
                                    }}
                                    className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-all"
                                >
                                    <Download className="w-3.5 h-3.5" /> Download Image
                                </button>
                            </>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

