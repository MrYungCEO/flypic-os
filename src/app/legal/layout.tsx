import Link from 'next/link';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';

const LEGAL_NAV = [
    { href: '/legal/terms', label: 'Terms of Service' },
    { href: '/legal/privacy', label: 'Privacy Policy' },
    { href: '/legal/acceptable-use', label: 'Acceptable Use' },
    { href: '/legal/cookies', label: 'Cookie Policy' },
    { href: '/legal/dmca', label: 'DMCA' },
];

export default function LegalLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen bg-[#050508] text-neutral-200">
            <div className="absolute inset-x-0 top-0 h-[400px] bg-gradient-to-b from-violet-600/5 via-transparent to-transparent pointer-events-none" />

            <header className="relative z-10 border-b border-white/[0.06] bg-black/40 backdrop-blur-md">
                <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
                    <Link href="/" className="flex items-center gap-2">
                        <FlyPicLogo size={28} gradient="from-violet-500 to-purple-600" />
                        <span className="font-semibold text-white">FlyPic</span>
                    </Link>
                    <Link href="/" className="text-xs text-neutral-400 hover:text-white transition-colors">
                        &larr; Back to site
                    </Link>
                </div>
            </header>

            <main className="relative z-10 max-w-5xl mx-auto px-6 py-12 lg:py-16">
                <nav className="mb-10 flex flex-wrap gap-2">
                    {LEGAL_NAV.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="px-3 py-1.5 text-xs rounded-full border border-white/[0.06] bg-white/[0.02] text-neutral-400 hover:text-white hover:border-violet-500/30 hover:bg-violet-500/[0.06] transition-all"
                        >
                            {item.label}
                        </Link>
                    ))}
                </nav>

                <article className="legal-prose">
                    {children}
                </article>

                <footer className="mt-16 pt-8 border-t border-white/[0.06] text-xs text-neutral-500 flex flex-col sm:flex-row justify-between gap-2">
                    <span>&copy; {new Date().getFullYear()} FlyPic. All rights reserved.</span>
                    <span>
                        Questions? Contact{' '}
                        <a href="mailto:legal@flypic.ai" className="text-violet-400 hover:text-violet-300">
                            legal@flypic.ai
                        </a>
                    </span>
                </footer>
            </main>

            <style>{`
                .legal-prose h1 {
                    font-size: 2.25rem;
                    font-weight: 700;
                    color: #ffffff;
                    line-height: 1.2;
                    margin-bottom: 0.5rem;
                    background: linear-gradient(to right, #fff, #c4b5fd);
                    -webkit-background-clip: text;
                    background-clip: text;
                    -webkit-text-fill-color: transparent;
                }
                .legal-prose .effective {
                    font-size: 0.8rem;
                    color: #737373;
                    margin-bottom: 2.5rem;
                    display: block;
                }
                .legal-prose h2 {
                    font-size: 1.25rem;
                    font-weight: 600;
                    color: #ffffff;
                    margin-top: 2.5rem;
                    margin-bottom: 0.75rem;
                }
                .legal-prose h3 {
                    font-size: 1rem;
                    font-weight: 600;
                    color: #e5e5e5;
                    margin-top: 1.5rem;
                    margin-bottom: 0.5rem;
                }
                .legal-prose p {
                    color: #a3a3a3;
                    line-height: 1.7;
                    margin-bottom: 1rem;
                    font-size: 0.95rem;
                }
                .legal-prose ul, .legal-prose ol {
                    color: #a3a3a3;
                    padding-left: 1.5rem;
                    margin-bottom: 1rem;
                    font-size: 0.95rem;
                    line-height: 1.7;
                }
                .legal-prose ul { list-style-type: disc; }
                .legal-prose ol { list-style-type: decimal; }
                .legal-prose li { margin-bottom: 0.4rem; }
                .legal-prose li::marker { color: #6d28d9; }
                .legal-prose a { color: #a78bfa; text-decoration: underline; }
                .legal-prose a:hover { color: #c4b5fd; }
                .legal-prose strong { color: #e5e5e5; font-weight: 600; }
                .legal-prose .callout {
                    border: 1px solid rgba(139, 92, 246, 0.2);
                    background: rgba(139, 92, 246, 0.05);
                    border-radius: 0.75rem;
                    padding: 1rem 1.25rem;
                    margin: 1.5rem 0;
                    color: #d4d4d4;
                    font-size: 0.9rem;
                }
                .legal-prose table {
                    width: 100%;
                    border-collapse: collapse;
                    margin: 1.5rem 0;
                    font-size: 0.875rem;
                }
                .legal-prose th, .legal-prose td {
                    border: 1px solid rgba(255,255,255,0.08);
                    padding: 0.6rem 0.8rem;
                    text-align: left;
                    vertical-align: top;
                }
                .legal-prose th {
                    background: rgba(255,255,255,0.03);
                    color: #e5e5e5;
                    font-weight: 600;
                }
                .legal-prose td { color: #a3a3a3; }
            `}</style>
        </div>
    );
}
