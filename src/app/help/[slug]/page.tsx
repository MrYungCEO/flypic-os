import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { ChevronLeft, Calendar, ThumbsUp } from 'lucide-react';
import HelpfulVote from './HelpfulVote';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const article = await prisma.kbArticle.findUnique({ where: { slug }, select: { title: true, excerpt: true } });
    if (!article) return { title: 'Article not found' };
    return {
        title: `${article.title} — FlyPic Help`,
        description: article.excerpt || undefined,
    };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const article = await prisma.kbArticle.findUnique({
        where: { slug },
        include: { category: true },
    });
    if (!article || !article.isPublished) notFound();

    // Increment view count (best-effort)
    prisma.kbArticle.update({ where: { id: article.id }, data: { viewCount: { increment: 1 } } }).catch(() => { });

    const related = await prisma.kbArticle.findMany({
        where: { isPublished: true, categoryId: article.categoryId, id: { not: article.id } },
        orderBy: { sortOrder: 'asc' },
        take: 5,
        select: { id: true, slug: true, title: true },
    });

    return (
        <div className="min-h-screen bg-gradient-to-b from-[#050510] via-[#080814] to-[#050505] text-white">
            <div className="border-b border-white/5">
                <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
                    <Link href="/help" className="inline-flex items-center gap-2 text-white/70 hover:text-white text-sm">
                        <ChevronLeft size={16} /> Help Center
                    </Link>
                    <Link href="/app" className="text-sm text-purple-300 hover:text-purple-200">Open Studio →</Link>
                </div>
            </div>

            <div className="max-w-3xl mx-auto px-6 py-12">
                <div className="text-[11px] uppercase tracking-wide text-purple-300 mb-3">{article.category.name}</div>
                <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight mb-4">{article.title}</h1>
                {article.excerpt && <p className="text-lg text-white/70 mb-6">{article.excerpt}</p>}
                <div className="flex items-center gap-4 text-xs text-white/50 mb-10 pb-6 border-b border-white/10">
                    <span className="inline-flex items-center gap-1"><Calendar size={12} /> Updated {new Date(article.updatedAt).toLocaleDateString()}</span>
                    <span className="inline-flex items-center gap-1"><ThumbsUp size={12} /> {article.helpfulCount} helpful</span>
                </div>

                <article className="prose prose-invert prose-sm max-w-none text-white/85 leading-relaxed whitespace-pre-wrap">
                    {article.body}
                </article>

                <HelpfulVote slug={article.slug} />

                {related.length > 0 && (
                    <div className="mt-12 pt-8 border-t border-white/10">
                        <h3 className="text-sm uppercase tracking-wide text-white/50 font-medium mb-4">Related articles</h3>
                        <div className="space-y-2">
                            {related.map(a => (
                                <Link key={a.id} href={`/help/${a.slug}`} className="block p-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 hover:border-white/10 text-sm text-white">
                                    {a.title}
                                </Link>
                            ))}
                        </div>
                    </div>
                )}

                <div className="mt-12 p-6 rounded-2xl bg-gradient-to-br from-purple-600/15 to-blue-600/15 border border-white/10 text-center">
                    <p className="text-white/80 mb-3">Didn&apos;t find what you needed?</p>
                    <Link href="/app" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0a0a10] text-sm font-medium hover:bg-white/90">
                        Contact support
                    </Link>
                </div>
            </div>
        </div>
    );
}
