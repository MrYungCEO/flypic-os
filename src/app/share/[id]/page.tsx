import { Metadata } from 'next';
import { prisma } from '@/lib/db';
import { notFound } from 'next/navigation';
import SharePageClient from './SharePageClient';

interface Props {
    params: Promise<{ id: string }>;
}

async function getGeneration(id: string) {
    const generation = await prisma.generation.findUnique({
        where: { id },
        include: {
            user: { select: { displayName: true, avatarUrl: true, email: true } },
            tags: { select: { tag: true } },
        },
    });

    if (!generation || !generation.isPublic) return null;
    return generation;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { id } = await params;
    const generation = await getGeneration(id);
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://flypic.ai';

    if (!generation) {
        return { title: 'Not Found | Flypic' };
    }

    const creatorName = generation.user.displayName || generation.user.email?.split('@')[0] || 'a creator';
    const title = `${generation.type === 'video' ? 'Video' : 'Image'} by ${creatorName} | Flypic`;
    const description = generation.prompt.length > 160
        ? generation.prompt.substring(0, 157) + '...'
        : generation.prompt;

    return {
        title,
        description,
        openGraph: {
            title,
            description,
            url: `${siteUrl}/share/${id}`,
            siteName: 'Flypic',
            images: generation.type !== 'video' ? [
                {
                    url: generation.imageUrl,
                    width: generation.width || 1024,
                    height: generation.height || 1024,
                    alt: generation.prompt.substring(0, 100),
                },
            ] : undefined,
            videos: generation.type === 'video' ? [
                {
                    url: generation.imageUrl,
                    width: 1920,
                    height: 1080,
                    type: 'video/mp4',
                },
            ] : undefined,
            type: 'article',
        },
        twitter: {
            card: generation.type === 'video' ? 'player' : 'summary_large_image',
            title,
            description,
            images: generation.type !== 'video' ? [generation.imageUrl] : undefined,
        },
    };
}

export default async function SharePage({ params }: Props) {
    const { id } = await params;
    const generation = await getGeneration(id);

    if (!generation) notFound();

    const creatorName = generation.user.displayName || generation.user.email?.split('@')[0] || 'Creator';

    return (
        <SharePageClient
            id={generation.id}
            imageUrl={generation.imageUrl}
            prompt={generation.prompt}
            type={generation.type}
            model={generation.model}
            aspectRatio={generation.aspectRatio}
            createdAt={generation.createdAt.toISOString()}
            likeCount={generation.likeCount}
            creatorName={creatorName}
            creatorAvatar={generation.user.avatarUrl}
            tags={generation.tags.map(t => t.tag)}
        />
    );
}
