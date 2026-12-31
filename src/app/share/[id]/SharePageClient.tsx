'use client';

import { useState } from 'react';
import { Heart, Download, Share2, Copy, Check, ExternalLink, Sparkles, ArrowRight } from 'lucide-react';
import Link from 'next/link';

interface Props {
    id: string;
    imageUrl: string;
    prompt: string;
    type: string;
    model?: string | null;
    aspectRatio?: string | null;
    createdAt: string;
    likeCount: number;
    creatorName: string;
    creatorAvatar?: string | null;
    tags: string[];
}

export default function SharePageClient({
    id, imageUrl, prompt, type, model, aspectRatio, createdAt, likeCount, creatorName, creatorAvatar, tags
}: Props) {
    const [copied, setCopied] = useState(false);
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';

    const handleCopy = async () => {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleDownload = async () => {
        try {
            const res = await fetch(imageUrl);
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `flypic-${id}.${type === 'video' ? 'mp4' : 'png'}`;
            a.click();
            URL.revokeObjectURL(url);
        } catch { /* ignore */ }
    };

    const shareToTwitter = () => {
        const text = `Check out this AI-generated ${type} on Flypic`;
        window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`, '_blank');
    };

    const shareToFacebook = () => {
        window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, '_blank');
    };

    const shareToReddit = () => {
        const title = `AI-generated ${type} on Flypic`;
        window.open(`https://reddit.com/submit?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(title)}`, '_blank');
    };

    const shareToWhatsApp = () => {
        const text = `Check out this AI-generated ${type} on Flypic: ${shareUrl}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    };

    const timeAgo = (date: string) => {
        const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
        if (seconds < 60) return 'just now';
        if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
        if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
        return `${Math.floor(seconds / 86400)}d ago`;
    };

    return (
        <div className="min-h-screen bg-[#0a0a0f] text-white">
            {/* Ambient glow */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute top-1/4 left-1/3 w-[600px] h-[600px] bg-violet-600/8 rounded-full blur-[200px]" />
                <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-cyan-500/6 rounded-full blur-[180px]" />
            </div>

            {/* Top Bar */}
            <header className="relative z-10 border-b border-white/[0.06] bg-black/40 backdrop-blur-xl">
                <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
                    <Link href="/" className="flex items-center gap-2 text-lg font-bold">
                        <Sparkles className="w-5 h-5 text-violet-400" />
                        <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">Flypic</span>
                    </Link>
                    <Link
                        href="/app"
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-semibold hover:opacity-90 transition-opacity"
                    >
                        Create Your Own
                        <ArrowRight className="w-4 h-4" />
                    </Link>
                </div>
            </header>

            {/* Main Content */}
            <main className="relative z-10 max-w-6xl mx-auto px-4 py-8">
                <div className="grid lg:grid-cols-[1fr_380px] gap-8">
                    {/* Media */}
                    <div className="relative rounded-2xl overflow-hidden border border-white/[0.06] bg-black/40 backdrop-blur-sm">
                        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                        {type === 'video' ? (
                            <video
                                src={imageUrl}
                                controls
                                autoPlay
                                loop
                                muted
                                playsInline
                                className="w-full max-h-[80vh] object-contain bg-black"
                            />
                        ) : (
                            <img
                                src={imageUrl}
                                alt={prompt}
                                className="w-full max-h-[80vh] object-contain"
                            />
                        )}
                    </div>

                    {/* Sidebar */}
                    <div className="space-y-5">
                        {/* Creator */}
                        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-sm p-5">
                            <div className="flex items-center gap-3 mb-4">
                                {creatorAvatar ? (
                                    <img src={creatorAvatar} alt="" className="w-10 h-10 rounded-full object-cover border border-white/10" />
                                ) : (
                                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-sm font-bold">
                                        {creatorName[0]?.toUpperCase()}
                                    </div>
                                )}
                                <div>
                                    <div className="font-semibold text-white text-sm">{creatorName}</div>
                                    <div className="text-xs text-neutral-500">{timeAgo(createdAt)}</div>
                                </div>
                            </div>

                            {/* Prompt */}
                            <div className="mb-4">
                                <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1.5">Prompt</div>
                                <p className="text-sm text-neutral-300 leading-relaxed">{prompt}</p>
                            </div>

                            {/* Meta */}
                            <div className="flex flex-wrap gap-2 mb-4">
                                {model && (
                                    <span className="px-2 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08] text-[10px] font-medium text-neutral-400">
                                        {model.split('/').pop()}
                                    </span>
                                )}
                                {aspectRatio && (
                                    <span className="px-2 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08] text-[10px] font-medium text-neutral-400">
                                        {aspectRatio}
                                    </span>
                                )}
                                <span className="px-2 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08] text-[10px] font-medium text-neutral-400 capitalize">
                                    {type}
                                </span>
                            </div>

                            {/* Tags */}
                            {tags.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mb-4">
                                    {tags.map(tag => (
                                        <span key={tag} className="px-2 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-[10px] text-violet-400">
                                            #{tag}
                                        </span>
                                    ))}
                                </div>
                            )}

                            {/* Stats */}
                            <div className="flex items-center gap-4 text-sm text-neutral-500">
                                <span className="flex items-center gap-1.5">
                                    <Heart className="w-4 h-4" />
                                    {likeCount}
                                </span>
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-sm p-5 space-y-3">
                            <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-3">Actions</div>

                            <button
                                onClick={handleDownload}
                                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors text-sm font-medium"
                            >
                                <Download className="w-4 h-4 text-emerald-400" />
                                Download {type === 'video' ? 'Video' : 'Image'}
                            </button>

                            <button
                                onClick={handleCopy}
                                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors text-sm font-medium"
                            >
                                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-violet-400" />}
                                {copied ? 'Copied!' : 'Copy Share Link'}
                            </button>
                        </div>

                        {/* Share to Social */}
                        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-sm p-5">
                            <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-3">Share to</div>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    onClick={shareToTwitter}
                                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-[#1DA1F2]/15 border border-white/[0.06] hover:border-[#1DA1F2]/30 transition-colors text-sm font-medium"
                                >
                                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                                    X / Twitter
                                </button>
                                <button
                                    onClick={shareToFacebook}
                                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-[#1877F2]/15 border border-white/[0.06] hover:border-[#1877F2]/30 transition-colors text-sm font-medium"
                                >
                                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                                    Facebook
                                </button>
                                <button
                                    onClick={shareToReddit}
                                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-[#FF4500]/15 border border-white/[0.06] hover:border-[#FF4500]/30 transition-colors text-sm font-medium"
                                >
                                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"/></svg>
                                    Reddit
                                </button>
                                <button
                                    onClick={shareToWhatsApp}
                                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-[#25D366]/15 border border-white/[0.06] hover:border-[#25D366]/30 transition-colors text-sm font-medium"
                                >
                                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                                    WhatsApp
                                </button>
                            </div>
                        </div>

                        {/* CTA */}
                        <div className="rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-500/10 to-purple-500/5 backdrop-blur-sm p-5 text-center">
                            <Sparkles className="w-6 h-6 text-violet-400 mx-auto mb-2" />
                            <h3 className="font-bold text-white mb-1">Create AI Art Like This</h3>
                            <p className="text-xs text-neutral-400 mb-4">Generate stunning images and videos with AI — free to start</p>
                            <Link
                                href="/sign-up"
                                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-sm font-bold hover:opacity-90 transition-opacity"
                            >
                                Get Started Free
                                <ArrowRight className="w-4 h-4" />
                            </Link>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}
