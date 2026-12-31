import Link from 'next/link';
import { prisma } from '@/lib/db';
import { BookOpen, Search, ArrowRight, LifeBuoy, MessageSquare } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Help Center — FlyPic',
    description: 'Guides, FAQs, and answers for FlyPic users.',
};

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
    const { q } = await searchParams;
    const query = (q || '').trim();

    const whereArticle: any = { isPublished: true };
    if (query) {
        whereArticle.OR = [
            { title: { contains: query, mode: 'insensitive' } },
            { excerpt: { contains: query, mode: 'insensitive' } },
            { body: { contains: query, mode: 'insensitive' } },
        ];
    }

    const [categories, featured, results] = await Promise.all([
        prisma.kbCategory.findMany({
            where: { isPublished: true },
            orderBy: { sortOrder: 'asc' },
            include: {
                articles: {
                    where: { isPublished: true },
                    orderBy: { sortOrder: 'asc' },
                    take: 6,
                    select: { id: true, slug: true, title: true },
                },
                _count: { select: { articles: { where: { isPublished: true } } } },
            },
        }),
        prisma.kbArticle.findMany({
            where: { isPublished: true, isFeatured: true },
            orderBy: { sortOrder: 'asc' },
            take: 6,
            include: { category: { select: { name: true, slug: true } } },
        }),
        query
            ? prisma.kbArticle.findMany({
                where: whereArticle,
                orderBy: { createdAt: 'desc' },
                take: 30,
                include: { category: { select: { name: true, slug: true } } },
            })
            : Promise.resolve([]),
    ]);

    return (
        <div className="min-h-screen bg-gradient-to-b from-[#050510] via-[#080814] to-[#050505] text-white">
            {/* Header */}
            <div className="border-b border-white/5">
                <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
                    <Link href="/" className="text-white/80 hover:text-white text-sm">← Back to FlyPic</Link>
                    <Link href="/app" className="text-sm text-purple-300 hover:text-purple-200">Open Studio →</Link>
                </div>
            </div>

            {/* Hero */}
            <div className="relative overflow-hidden border-b border-white/5">
                <div className="absolute inset-0 bg-gradient-to-br from-purple-600/10 via-transparent to-blue-600/10 pointer-events-none" />
                <div className="relative max-w-3xl mx-auto px-6 py-16 text-center">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs text-white/70 mb-5">
                        <LifeBuoy size={14} /> Help Center
                    </div>
                    <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mb-4">How can we help?</h1>
                    <p className="text-white/60 mb-8">Search our guides or browse by category.</p>
                    <form action="/help" method="get" className="max-w-xl mx-auto">
                        <div className="relative">
                            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40" />
                            <input
                                name="q"
                                defaultValue={query}
                                placeholder="Search for answers…"
                                className="w-full pl-11 pr-4 py-3 rounded-full bg-white/5 border border-white/10 text-white placeholder:text-white/40 focus:outline-none focus:border-purple-500"
                            />
                        </div>
                    </form>
                </div>
            </div>

            <div className="max-w-5xl mx-auto px-6 py-12 space-y-12">
                {/* Search results */}
                {query && (
                    <section>
                        <h2 className="text-lg font-semibold mb-4 text-white/90">
                            {results.length} result{results.length === 1 ? '' : 's'} for &ldquo;{query}&rdquo;
                        </h2>
                        {results.length === 0 ? (
                            <div className="p-8 rounded-2xl bg-white/5 border border-white/10 text-center">
                                <p className="text-white/60 mb-3">Nothing matched. Try a different query or contact us directly.</p>
                                <Link href="/app" className="inline-flex items-center gap-2 text-purple-300 hover:text-purple-200 text-sm">
                                    Open the help widget in the app <ArrowRight size={14} />
                                </Link>
                            </div>
                        ) : (
                            <div className="grid sm:grid-cols-2 gap-3">
                                {results.map(a => (
                                    <Link
                                        key={a.id}
                                        href={`/help/${a.slug}`}
                                        className="p-4 rounded-xl bg-white/5 border border-white/10 hover:border-purple-500/40 hover:bg-white/[0.07] transition"
                                    >
                                        <div className="text-[11px] uppercase tracking-wide text-purple-300 mb-1">{a.category.name}</div>
                                        <div className="text-white font-medium mb-1">{a.title}</div>
                                        {a.excerpt && <div className="text-sm text-white/60 line-clamp-2">{a.excerpt}</div>}
                                    </Link>
                                ))}
                            </div>
                        )}
                    </section>
                )}

                {/* Featured */}
                {!query && featured.length > 0 && (
                    <section>
                        <h2 className="text-lg font-semibold mb-4 text-white/90">Popular articles</h2>
                        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {featured.map(a => (
                                <Link
                                    key={a.id}
                                    href={`/help/${a.slug}`}
                                    className="p-5 rounded-xl bg-gradient-to-br from-purple-500/10 to-blue-500/10 border border-white/10 hover:border-purple-500/40 transition"
                                >
                                    <div className="text-[11px] uppercase tracking-wide text-purple-300 mb-2">{a.category.name}</div>
                                    <div className="text-white font-medium">{a.title}</div>
                                    {a.excerpt && <div className="text-sm text-white/60 mt-2 line-clamp-3">{a.excerpt}</div>}
                                </Link>
                            ))}
                        </div>
                    </section>
                )}

                {/* Categories */}
                {!query && (
                    <section>
                        <h2 className="text-lg font-semibold mb-4 text-white/90">Browse by category</h2>
                        {categories.length === 0 ? (
                            <div className="p-8 rounded-2xl bg-white/5 border border-white/10 text-center">
                                <BookOpen size={28} className="text-white/40 mx-auto mb-2" />
                                <p className="text-white/60">Articles are coming soon.</p>
                            </div>
                        ) : (
                            <div className="grid sm:grid-cols-2 gap-4">
                                {categories.map(cat => (
                                    <div key={cat.id} className="p-5 rounded-xl bg-white/5 border border-white/10">
                                        <div className="flex items-center gap-3 mb-3">
                                            <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-purple-500/30 to-blue-500/30 flex items-center justify-center">
                                                <BookOpen size={16} className="text-white/80" />
                                            </div>
                                            <div>
                                                <div className="font-medium text-white">{cat.name}</div>
                                                <div className="text-xs text-white/50">{cat._count.articles} article{cat._count.articles === 1 ? '' : 's'}</div>
                                            </div>
                                        </div>
                                        {cat.description && <p className="text-sm text-white/60 mb-3">{cat.description}</p>}
                                        <div className="space-y-1">
                                            {cat.articles.map(a => (
                                                <Link
                                                    key={a.id}
                                                    href={`/help/${a.slug}`}
                                                    className="block px-3 py-2 rounded-md hover:bg-white/5 text-sm text-white/80 hover:text-white"
                                                >
                                                    {a.title}
                                                </Link>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                )}

                {/* Contact CTA */}
                <section className="p-6 rounded-2xl bg-gradient-to-br from-purple-600/15 to-blue-600/15 border border-white/10 flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-4">
                        <div className="h-11 w-11 rounded-full bg-white/10 flex items-center justify-center">
                            <MessageSquare size={18} className="text-purple-300" />
                        </div>
                        <div>
                            <div className="font-medium text-white">Still need help?</div>
                            <div className="text-sm text-white/60">Open the help widget inside the app to talk to our team.</div>
                        </div>
                    </div>
                    <Link
                        href="/app"
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0a0a10] text-sm font-medium hover:bg-white/90"
                    >
                        Contact support <ArrowRight size={14} />
                    </Link>
                </section>
            </div>
        </div>
    );
}
