'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, SignOutButton } from '@clerk/nextjs';
import { Sparkles, Clock, LogOut, Loader2, CheckCircle } from 'lucide-react';

export default function WaitlistPage() {
    const { user, isLoaded } = useUser();
    const router = useRouter();
    const [checking, setChecking] = useState(true);
    const [approved, setApproved] = useState(false);

    useEffect(() => {
        if (!isLoaded) return;
        if (!user) { router.push('/'); return; }

        const check = async () => {
            try {
                const res = await fetch('/api/waitlist');
                const data = await res.json();
                if (data.approved || !data.waitlist) {
                    setApproved(true);
                    setTimeout(() => router.push('/app'), 1500);
                }
            } catch (e) {
                console.error('Waitlist check failed:', e);
            } finally {
                setChecking(false);
            }
        };

        check();
        // Poll every 30s to check if approved
        const interval = setInterval(check, 30000);
        return () => clearInterval(interval);
    }, [isLoaded, user, router]);

    if (!isLoaded || checking) {
        return (
            <div className="min-h-screen bg-black flex items-center justify-center">
                <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (approved) {
        return (
            <div className="min-h-screen bg-black flex items-center justify-center">
                <div className="text-center space-y-4">
                    <div className="relative w-20 h-20 mx-auto rounded-2xl bg-gradient-to-br from-emerald-400 to-green-500 flex items-center justify-center shadow-[0_0_40px_-8px_rgba(52,211,153,0.4)]">
                        <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                        <CheckCircle className="w-10 h-10 text-white relative z-10" />
                    </div>
                    <h2 className="text-2xl font-bold text-white">You're In!</h2>
                    <p className="text-neutral-400">Redirecting to the studio...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-black flex items-center justify-center relative overflow-hidden">
            {/* Ambient */}
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/4 left-1/4 w-[600px] h-[600px] bg-violet-600/[0.06] rounded-full blur-[200px]" />
                <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-cyan-500/[0.04] rounded-full blur-[180px]" />
            </div>

            <div className="relative max-w-md w-full mx-4">
                {/* Glass card */}
                <div className="relative rounded-3xl overflow-hidden border border-white/[0.08] p-8 text-center" style={{ background: 'linear-gradient(to bottom, rgba(14,14,20,0.95), rgba(8,8,12,0.95))' }}>
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/30 to-transparent" />
                    <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-violet-500/15 to-transparent" />
                    <div className="absolute right-0 top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-white/[0.04] to-transparent" />

                    {/* Logo */}
                    <div className="flex justify-center mb-6">
                        <img src="https://i.ibb.co/ch8zNPYR/logo2-transparent2.png" alt="FlyPic" className="w-20 h-20 object-contain" />
                    </div>

                    {/* Icon */}
                    <div className="relative w-16 h-16 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-[0_0_30px_-6px_rgba(139,92,246,0.4)]">
                        <div className="absolute inset-0 rounded-2xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                        <Clock className="w-8 h-8 text-white relative z-10" />
                    </div>

                    <h1 className="text-2xl font-bold text-white mb-2 tracking-tight">You're on the Waitlist</h1>
                    <p className="text-neutral-400 text-sm mb-6 leading-relaxed">
                        Thanks for signing up! We're letting people in gradually to ensure the best experience.
                        You'll get access soon — we'll notify you when it's your turn.
                    </p>

                    {/* User info */}
                    {user && (
                        <div className="relative rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.04] to-white/[0.01] p-4 mb-6">
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
                            <div className="flex items-center gap-3">
                                {user.imageUrl ? (
                                    <img src={user.imageUrl} alt="" className="w-10 h-10 rounded-full border border-white/[0.1]" />
                                ) : (
                                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white font-bold">
                                        {(user.firstName || user.emailAddresses[0]?.emailAddress || '?')[0].toUpperCase()}
                                    </div>
                                )}
                                <div className="text-left">
                                    <p className="text-sm font-medium text-white">{user.firstName} {user.lastName}</p>
                                    <p className="text-[11px] text-neutral-500">{user.emailAddresses[0]?.emailAddress}</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Status */}
                    <div className="flex items-center justify-center gap-2 mb-6 px-4 py-2.5 rounded-xl border border-amber-500/20 bg-amber-500/5">
                        <div className="relative">
                            <div className="w-2 h-2 rounded-full bg-amber-400" />
                            <div className="absolute inset-0 w-2 h-2 rounded-full bg-amber-400 animate-ping opacity-40" />
                        </div>
                        <span className="text-xs text-amber-400 font-medium">Waiting for approval — checking every 30s</span>
                    </div>

                    {/* What to expect */}
                    <div className="space-y-3 mb-6 text-left">
                        {[
                            { icon: Sparkles, text: 'AI image generation with 15+ models' },
                            { icon: Sparkles, text: 'Design Agent with reverse-engineering' },
                            { icon: Sparkles, text: 'Prompt library & template system' },
                        ].map((item, i) => (
                            <div key={i} className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                                <item.icon className="w-3.5 h-3.5 text-violet-400/60 flex-shrink-0" />
                                <span className="text-xs text-neutral-400">{item.text}</span>
                            </div>
                        ))}
                    </div>

                    {/* Sign out */}
                    <SignOutButton>
                        <button className="flex items-center justify-center gap-2 mx-auto px-4 py-2 rounded-xl text-xs text-neutral-600 hover:text-neutral-400 transition-colors bg-white/[0.02] border border-white/[0.04] hover:border-white/[0.08]">
                            <LogOut className="w-3 h-3" /> Sign out
                        </button>
                    </SignOutButton>
                </div>
            </div>
        </div>
    );
}
