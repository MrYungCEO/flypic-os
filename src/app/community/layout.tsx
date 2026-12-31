import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Community Feed | Flypic',
    description: 'Discover and explore AI-generated images and videos from the community',
};

export default function CommunityLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return children;
}
