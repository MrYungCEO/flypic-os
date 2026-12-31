'use client';

import { useState } from 'react';
import { MessageCircle, QrCode, Check, X, RefreshCw, ExternalLink, Copy, CheckCircle2 } from 'lucide-react';

interface TelegramConnectCardProps {
    isConnected?: boolean;
    username?: string;
    qrCodeUrl?: string;
    connectUrl?: string;
    connectCode?: string;
    botUsername?: string;
    onConnect?: () => Promise<{ connectUrl?: string } | void> | void;
    onDisconnect?: () => void;
    onRefreshQR?: () => void;
}

export function TelegramConnectCard({
    isConnected = false,
    username,
    qrCodeUrl,
    connectUrl,
    connectCode,
    botUsername = 'Flypic_bot',
    onConnect,
    onDisconnect,
    onRefreshQR,
}: TelegramConnectCardProps) {
    const [isLoading, setIsLoading] = useState(false);
    const [copied, setCopied] = useState(false);
    
    const handleCopyCode = async () => {
        if (connectCode) {
            await navigator.clipboard.writeText(`/connect ${connectCode}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    const handleConnect = async () => {
        setIsLoading(true);
        await onConnect?.();
        setIsLoading(false);
    };

    const handleDisconnect = async () => {
        setIsLoading(true);
        await onDisconnect?.();
        setIsLoading(false);
    };
    
    const telegramBotUrl = `https://t.me/${botUsername}`;

    return (
        <div className="bg-neutral-800/50 border border-white/10 rounded-2xl p-6 relative overflow-hidden">
            {/* Background gradient */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-blue-500/10 to-purple-500/10 rounded-full blur-3xl -mr-16 -mt-16" />
            
            <div className="relative z-10">
                {/* Header */}
                <div className="flex items-center gap-3 mb-6">
                    <div className="p-3 bg-blue-500/10 rounded-xl">
                        <MessageCircle className="w-6 h-6 text-blue-400" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold text-white">Telegram Connection</h3>
                        <p className="text-sm text-neutral-400">
                            {isConnected ? 'Connected and ready' : 'Connect your Telegram to get started'}
                        </p>
                    </div>
                </div>

                {/* Status indicator */}
                <div className="flex items-center gap-2 mb-6">
                    <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-neutral-600'}`} />
                    <span className={`text-sm font-medium ${isConnected ? 'text-green-400' : 'text-neutral-500'}`}>
                        {isConnected ? 'Connected' : 'Not connected'}
                    </span>
                    {isConnected && username && (
                        <span className="text-sm text-neutral-400">as @{username}</span>
                    )}
                </div>

                {/* QR Code or Connected State */}
                {isConnected ? (
                    <div className="flex items-center justify-between p-4 bg-green-500/5 border border-green-500/20 rounded-xl mb-6">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-green-500/10 rounded-lg">
                                <Check className="w-5 h-5 text-green-400" />
                            </div>
                            <div>
                                <p className="text-sm font-medium text-white">Connected to Telegram</p>
                                <p className="text-xs text-neutral-400">You can now chat with your design agent</p>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col items-center p-6 bg-neutral-900/50 rounded-xl mb-6">
                        {qrCodeUrl ? (
                            <>
                                <div className="w-48 h-48 bg-white rounded-xl p-2 mb-4 relative">
                                    <img 
                                        src={qrCodeUrl} 
                                        alt="Telegram QR Code" 
                                        className="w-full h-full"
                                    />
                                </div>
                                <p className="text-sm text-neutral-400 text-center mb-2">
                                    Scan this QR code with your Telegram app
                                </p>
                                {connectUrl && (
                                    <a
                                        href={connectUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-2 mb-3 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-medium transition-colors"
                                    >
                                        <ExternalLink className="w-4 h-4" />
                                        Or tap here to open Telegram
                                    </a>
                                )}
                                {connectCode && (
                                    <div className="w-full mt-3 p-3 bg-black/30 rounded-xl border border-white/10">
                                        <p className="text-xs text-neutral-400 mb-2">
                                            Already chatting with the bot? Paste this command:
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <code className="flex-1 text-sm text-purple-300 font-mono bg-black/50 px-3 py-2 rounded-lg overflow-x-auto">
                                                /connect {connectCode}
                                            </code>
                                            <button
                                                onClick={handleCopyCode}
                                                className="p-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors"
                                                title="Copy to clipboard"
                                            >
                                                {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>
                                )}
                                <button
                                    onClick={onRefreshQR}
                                    className="flex items-center gap-2 text-xs text-purple-400 hover:text-purple-300 transition-colors"
                                >
                                    <RefreshCw className="w-3 h-3" />
                                    Refresh QR Code
                                </button>
                            </>
                        ) : (
                            <div className="flex flex-col items-center">
                                <div className="p-4 bg-neutral-800/50 rounded-xl mb-4">
                                    <QrCode className="w-16 h-16 text-neutral-600" />
                                </div>
                                <p className="text-sm text-neutral-400 text-center">
                                    Click Connect to generate a QR code
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {/* Action Buttons */}
                <div className="flex gap-3">
                    {isConnected ? (
                        <>
                            <a
                                href={connectUrl || telegramBotUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 flex items-center justify-center gap-2 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-medium transition-colors"
                            >
                                <ExternalLink className="w-4 h-4" />
                                Open Telegram
                            </a>
                            <button
                                onClick={handleDisconnect}
                                disabled={isLoading}
                                className="flex items-center justify-center gap-2 py-3 px-4 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-xl font-medium transition-colors disabled:opacity-50"
                            >
                                <X className="w-4 h-4" />
                                Disconnect
                            </button>
                        </>
                    ) : (
                        <button
                            onClick={handleConnect}
                            disabled={isLoading}
                            className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-medium transition-colors disabled:opacity-50"
                        >
                            {isLoading ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                                <MessageCircle className="w-4 h-4" />
                            )}
                            {isLoading ? 'Connecting...' : 'Connect Telegram'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export default TelegramConnectCard;
