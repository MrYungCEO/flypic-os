'use client';

import { useState, useEffect } from 'react';
import { 
    X, 
    MessageCircle, 
    QrCode, 
    Palette, 
    Check, 
    ArrowRight, 
    ChevronLeft,
    Upload,
    Sparkles,
    Loader2,
    ExternalLink
} from 'lucide-react';
import { BrandColorPicker } from './BrandColorPicker';

interface OnboardingWizardProps {
    isOpen: boolean;
    onClose: () => void;
    onComplete?: (data: OnboardingData) => void;
    qrCodeUrl?: string;
    isConnected?: boolean;
    telegramUsername?: string;
    botUsername?: string;
}

interface OnboardingData {
    brandName: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    voice: string;
    logoFile?: File;
}

const voiceOptions = [
    { id: 'professional', label: 'Professional', icon: '💼', description: 'Clean, corporate, trustworthy' },
    { id: 'casual', label: 'Casual', icon: '👋', description: 'Friendly, approachable, relaxed' },
    { id: 'playful', label: 'Playful', icon: '🎉', description: 'Fun, energetic, creative' },
    { id: 'luxury', label: 'Luxury', icon: '✨', description: 'Elegant, premium, sophisticated' },
    { id: 'bold', label: 'Bold', icon: '🔥', description: 'Strong, impactful, confident' },
];

export function OnboardingWizard({
    isOpen,
    onClose,
    onComplete,
    qrCodeUrl,
    isConnected = false,
    telegramUsername,
    botUsername = 'Flypic_bot',
}: OnboardingWizardProps) {
    const [step, setStep] = useState(1);
    const [isWaitingForConnection, setIsWaitingForConnection] = useState(false);
    const telegramBotUrl = `https://t.me/${botUsername}`;
    const [data, setData] = useState<OnboardingData>({
        brandName: '',
        primaryColor: '#6366F1',
        secondaryColor: '#EC4899',
        accentColor: '#F59E0B',
        voice: 'professional',
    });
    const [logoPreview, setLogoPreview] = useState<string | null>(null);

    // Auto-advance when Telegram connects
    useEffect(() => {
        if (isConnected && step === 1) {
            setTimeout(() => setStep(2), 500);
        }
    }, [isConnected, step]);

    const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setData({ ...data, logoFile: file });
            const reader = new FileReader();
            reader.onloadend = () => {
                setLogoPreview(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleComplete = () => {
        onComplete?.(data);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="relative w-full max-w-xl bg-neutral-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
                {/* Close button */}
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors z-10"
                >
                    <X className="w-5 h-5" />
                </button>

                {/* Progress indicator */}
                <div className="absolute top-4 left-4 flex items-center gap-2 z-10">
                    {[1, 2, 3].map((s) => (
                        <div
                            key={s}
                            className={`h-1.5 rounded-full transition-all duration-300 ${
                                s === step ? 'w-8 bg-purple-500' : 
                                s < step ? 'w-4 bg-purple-500/50' : 'w-4 bg-white/10'
                            }`}
                        />
                    ))}
                </div>

                {/* Step 1: Connect Telegram */}
                {step === 1 && (
                    <div className="p-8 pt-14">
                        <div className="text-center mb-8">
                            <div className="w-16 h-16 mx-auto mb-4 bg-blue-500/10 rounded-2xl flex items-center justify-center">
                                <MessageCircle className="w-8 h-8 text-blue-400" />
                            </div>
                            <h2 className="text-2xl font-bold text-white mb-2">Connect Telegram</h2>
                            <p className="text-neutral-400">
                                Scan the QR code or click the link to connect your Telegram
                            </p>
                        </div>

                        <div className="flex flex-col items-center mb-8">
                            {qrCodeUrl ? (
                                <>
                                    <div className="w-56 h-56 bg-white rounded-2xl p-3 mb-4 shadow-lg">
                                        <img 
                                            src={qrCodeUrl} 
                                            alt="Telegram QR Code" 
                                            className="w-full h-full"
                                        />
                                    </div>
                                    {isWaitingForConnection && (
                                        <div className="flex items-center gap-2 text-neutral-400 mb-4">
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span className="text-sm">Waiting for connection...</span>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <div className="w-56 h-56 bg-neutral-800/50 rounded-2xl flex items-center justify-center mb-4">
                                    <QrCode className="w-20 h-20 text-neutral-600" />
                                </div>
                            )}
                            
                            <a
                                href={telegramBotUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-medium transition-colors"
                                onClick={() => setIsWaitingForConnection(true)}
                            >
                                <ExternalLink className="w-4 h-4" />
                                Open in Telegram
                            </a>
                        </div>

                        <button
                            onClick={() => setStep(2)}
                            className="w-full py-3 text-neutral-400 hover:text-white text-sm transition-colors"
                        >
                            Skip for now
                        </button>
                    </div>
                )}

                {/* Step 2: Brand Setup */}
                {step === 2 && (
                    <div className="p-8 pt-14 max-h-[80vh] overflow-y-auto">
                        <div className="text-center mb-8">
                            <div className="w-16 h-16 mx-auto mb-4 bg-purple-500/10 rounded-2xl flex items-center justify-center">
                                <Palette className="w-8 h-8 text-purple-400" />
                            </div>
                            <h2 className="text-2xl font-bold text-white mb-2">Brand Setup</h2>
                            <p className="text-neutral-400">
                                Quick setup your brand identity for personalized designs
                            </p>
                        </div>

                        <div className="space-y-6">
                            {/* Brand Name */}
                            <div>
                                <label className="block text-sm font-medium text-neutral-400 mb-2">
                                    Brand Name
                                </label>
                                <input
                                    type="text"
                                    value={data.brandName}
                                    onChange={(e) => setData({ ...data, brandName: e.target.value })}
                                    placeholder="Your brand or company name"
                                    className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/20 transition-all"
                                />
                            </div>

                            {/* Colors */}
                            <div className="space-y-4">
                                <BrandColorPicker
                                    label="Primary Color"
                                    value={data.primaryColor}
                                    onChange={(color) => setData({ ...data, primaryColor: color })}
                                />
                                <BrandColorPicker
                                    label="Secondary Color"
                                    value={data.secondaryColor}
                                    onChange={(color) => setData({ ...data, secondaryColor: color })}
                                />
                                <BrandColorPicker
                                    label="Accent Color"
                                    value={data.accentColor}
                                    onChange={(color) => setData({ ...data, accentColor: color })}
                                />
                            </div>

                            {/* Voice Selection */}
                            <div>
                                <label className="block text-sm font-medium text-neutral-400 mb-3">
                                    Brand Voice
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {voiceOptions.map((voice) => (
                                        <button
                                            key={voice.id}
                                            onClick={() => setData({ ...data, voice: voice.id })}
                                            className={`p-3 rounded-xl border transition-all text-left ${
                                                data.voice === voice.id
                                                    ? 'bg-purple-500/10 border-purple-500/50 text-white'
                                                    : 'bg-black/30 border-white/5 text-neutral-400 hover:border-white/20'
                                            }`}
                                        >
                                            <span className="text-xl mb-1 block">{voice.icon}</span>
                                            <span className="text-sm font-medium block">{voice.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Logo Upload */}
                            <div>
                                <label className="block text-sm font-medium text-neutral-400 mb-2">
                                    Logo (Optional)
                                </label>
                                <div className="flex items-center gap-4">
                                    {logoPreview ? (
                                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-neutral-800">
                                            <img src={logoPreview} alt="Logo preview" className="w-full h-full object-cover" />
                                        </div>
                                    ) : (
                                        <div className="w-16 h-16 rounded-xl bg-neutral-800/50 border border-dashed border-white/10 flex items-center justify-center">
                                            <Upload className="w-6 h-6 text-neutral-500" />
                                        </div>
                                    )}
                                    <label className="flex-1">
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleLogoUpload}
                                            className="hidden"
                                        />
                                        <div className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 border border-white/10 rounded-xl text-sm text-white cursor-pointer transition-colors text-center">
                                            {logoPreview ? 'Change logo' : 'Upload logo'}
                                        </div>
                                    </label>
                                </div>
                            </div>
                        </div>

                        {/* Navigation */}
                        <div className="flex items-center justify-between mt-8 pt-6 border-t border-white/5">
                            <button
                                onClick={() => setStep(1)}
                                className="flex items-center gap-2 px-4 py-2 text-neutral-400 hover:text-white transition-colors"
                            >
                                <ChevronLeft className="w-4 h-4" />
                                Back
                            </button>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setStep(3)}
                                    className="px-4 py-2 text-neutral-400 hover:text-white transition-colors"
                                >
                                    Skip
                                </button>
                                <button
                                    onClick={() => setStep(3)}
                                    className="flex items-center gap-2 px-6 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-medium transition-colors"
                                >
                                    Continue
                                    <ArrowRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Step 3: Success */}
                {step === 3 && (
                    <div className="p-8 pt-14 text-center">
                        {/* Success Animation */}
                        <div className="w-20 h-20 mx-auto mb-6 bg-green-500/10 rounded-full flex items-center justify-center animate-bounce">
                            <Check className="w-10 h-10 text-green-400" />
                        </div>
                        
                        <h2 className="text-2xl font-bold text-white mb-2">You're All Set! 🎉</h2>
                        <p className="text-neutral-400 mb-8">
                            Your design agent is ready to create amazing graphics for you
                        </p>

                        {/* Example Prompts */}
                        <div className="bg-neutral-800/50 border border-white/10 rounded-xl p-6 mb-8 text-left">
                            <h3 className="text-sm font-medium text-neutral-400 mb-3 flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-purple-400" />
                                Try these prompts
                            </h3>
                            <div className="space-y-2">
                                {[
                                    'Create an Instagram post for my summer sale',
                                    'Design a professional LinkedIn banner',
                                    'Make a story announcement for new product launch',
                                ].map((prompt, i) => (
                                    <div
                                        key={i}
                                        className="px-4 py-2.5 bg-black/30 border border-white/5 rounded-lg text-sm text-white"
                                    >
                                        "{prompt}"
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-col sm:flex-row gap-3">
                            <a
                                href={telegramBotUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 flex items-center justify-center gap-2 py-3 px-6 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-medium transition-colors"
                            >
                                <MessageCircle className="w-4 h-4" />
                                Open Telegram
                            </a>
                            <button
                                onClick={handleComplete}
                                className="flex-1 py-3 px-6 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-medium transition-colors"
                            >
                                Go to Dashboard
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default OnboardingWizard;
