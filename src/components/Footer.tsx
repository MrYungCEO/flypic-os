'use client';

import Link from 'next/link';
import { Github, Twitter, Instagram } from 'lucide-react';
import { setCookiePreferences, readCookiePreferences } from '@/lib/cookies';
import { StatusBadge } from '@/components/status/StatusBadge';

export function Footer() {
    const openCookieSettings = () => {
        // Clearing the consent cookie will re-trigger the banner on next navigation.
        // For in-page control, we re-dispatch current prefs so any listeners refresh,
        // then send the user to the cookie policy page where they can toggle.
        try {
            setCookiePreferences(readCookiePreferences());
        } catch {}
    };

    return (
        <footer className="border-t border-white/10 bg-black/50 backdrop-blur-md">
            <div className="container mx-auto px-4 py-12">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
                    <div className="md:col-span-2">
                        <div className="flex items-center gap-2 mb-3">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-500 to-purple-500" />
                            <span className="font-bold text-xl">FlyPic</span>
                        </div>
                        <p className="text-sm text-gray-400 max-w-sm">
                            Generate anything on the fly. Professional-grade AI image and video creation.
                        </p>
                    </div>

                    <div>
                        <div className="text-xs font-semibold text-white uppercase tracking-wider mb-3">Product</div>
                        <ul className="space-y-2 text-sm text-gray-400">
                            <li><Link href="/app" className="hover:text-white transition-colors">Studio</Link></li>
                            <li><Link href="/workflows" className="hover:text-white transition-colors">Workflows</Link></li>
                            <li><Link href="/community" className="hover:text-white transition-colors">Community</Link></li>
                        </ul>
                    </div>

                    <div>
                        <div className="text-xs font-semibold text-white uppercase tracking-wider mb-3">Legal</div>
                        <ul className="space-y-2 text-sm text-gray-400">
                            <li><Link href="/legal/terms" className="hover:text-white transition-colors">Terms of Service</Link></li>
                            <li><Link href="/legal/privacy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
                            <li><Link href="/legal/acceptable-use" className="hover:text-white transition-colors">Acceptable Use</Link></li>
                            <li><Link href="/legal/cookies" onClick={openCookieSettings} className="hover:text-white transition-colors">Cookie Policy</Link></li>
                            <li><Link href="/legal/dmca" className="hover:text-white transition-colors">DMCA</Link></li>
                            <li><Link href="/status" className="hover:text-white transition-colors">System Status</Link></li>
                        </ul>
                    </div>
                </div>

                <div className="flex flex-col md:flex-row justify-between items-center gap-4 pt-6 border-t border-white/[0.06]">
                    <div className="text-xs text-gray-500 flex items-center gap-4">
                        <span>© {new Date().getFullYear()} FlyPic. All rights reserved.</span>
                        <StatusBadge />
                    </div>
                    <div className="flex items-center gap-4">
                        <a href="#" aria-label="Twitter" className="p-2 rounded-full hover:bg-white/5 transition-colors">
                            <Twitter className="w-4 h-4" />
                        </a>
                        <a href="#" aria-label="GitHub" className="p-2 rounded-full hover:bg-white/5 transition-colors">
                            <Github className="w-4 h-4" />
                        </a>
                        <a href="#" aria-label="Instagram" className="p-2 rounded-full hover:bg-white/5 transition-colors">
                            <Instagram className="w-4 h-4" />
                        </a>
                    </div>
                </div>
            </div>
        </footer>
    );
}
