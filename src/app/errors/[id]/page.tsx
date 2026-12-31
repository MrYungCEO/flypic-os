import type { Metadata } from 'next';
import Link from 'next/link';
import { BugDetailClient } from '@/components/bugs/BugDetailClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Bug report · ${id.slice(0, 8)} · FlyPic`,
    description: 'Public bug report thread on FlyPic.',
  };
}

export default async function BugDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="min-h-screen bg-[#08080C] text-neutral-200">
      <nav className="border-b border-white/[0.06] bg-black/40 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-5 py-4 flex items-center justify-between">
          <Link href="/errors" className="text-xs font-semibold text-neutral-400 hover:text-white transition-colors">
            ← Back to all reports
          </Link>
          <Link href="/app" className="text-xs font-semibold text-violet-300 hover:text-violet-200 transition-colors">
            FlyPic studio →
          </Link>
        </div>
      </nav>
      <main className="max-w-4xl mx-auto px-5 py-8">
        <BugDetailClient bugId={id} />
      </main>
    </div>
  );
}
