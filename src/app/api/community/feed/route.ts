import { prisma } from "@/lib/db";
import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

interface FeedItem {
    id: string;
    prompt: string;
    imageUrl: string;
    type: string;
    createdAt: Date;
    likeCount: number;
    userId: string;
    width: number | null;
    height: number | null;
    aspectRatio: string | null;
    user: {
        displayName: string | null;
        avatarUrl: string | null;
    };
    tags: { tag: string }[];
    score?: number;
}

// Simple interest-based scoring algorithm
function calculateScore(
    item: FeedItem,
    userInterests: Map<string, number>,
    now: Date
): number {
    let score = 0;

    // 1. Like-based popularity (0-40 points)
    // Logarithmic scaling to prevent viral posts from dominating
    score += Math.min(40, Math.log10(item.likeCount + 1) * 20);

    // 2. Recency boost (0-30 points)
    // Newer content gets higher scores, decays over 7 days
    const ageHours = (now.getTime() - new Date(item.createdAt).getTime()) / (1000 * 60 * 60);
    const recencyScore = Math.max(0, 30 - (ageHours / 168) * 30); // 168 hours = 7 days
    score += recencyScore;

    // 3. Interest matching (0-30 points)
    // Match generation tags to user interests
    if (item.tags.length > 0 && userInterests.size > 0) {
        let interestMatch = 0;
        for (const { tag } of item.tags) {
            const weight = userInterests.get(tag.toLowerCase()) || 0;
            interestMatch += weight;
        }
        // Normalize to max 30 points
        score += Math.min(30, interestMatch * 5);
    }

    // 4. Content type variety bonus
    // Slightly boost videos to encourage diverse content
    if (item.type === "video") {
        score += 5;
    }

    return score;
}

export async function GET(req: NextRequest) {
    try {
        const { userId } = await auth();
        const url = new URL(req.url);
        
        const cursor = url.searchParams.get("cursor");
        const limit = Math.min(parseInt(url.searchParams.get("limit") || "20"), 50);
        const sort = url.searchParams.get("sort") || "recommended"; // recommended | latest | popular

        // Get user interests if logged in
        let userInterests = new Map<string, number>();
        if (userId) {
            const interests = await prisma.userInterest.findMany({
                where: { userId },
                select: { tag: true, weight: true },
            });
            interests.forEach((i) => userInterests.set(i.tag.toLowerCase(), i.weight));
        }

        // Build query based on sort type
        let orderBy: any = { createdAt: "desc" };
        if (sort === "popular") {
            orderBy = { likeCount: "desc" };
        }

        // Fetch generations with pagination
        const generations = await prisma.generation.findMany({
            where: {
                isPublic: true,
                ...(cursor ? { createdAt: { lt: new Date(cursor) } } : {}),
            },
            orderBy,
            take: sort === "recommended" ? limit * 2 : limit, // Fetch more for ranking
            select: {
                id: true,
                prompt: true,
                imageUrl: true,
                type: true,
                createdAt: true,
                likeCount: true,
                userId: true,
                width: true,
                height: true,
                aspectRatio: true,
                user: {
                    select: {
                        displayName: true,
                        avatarUrl: true,
                    },
                },
                tags: {
                    select: { tag: true },
                },
            },
        });

        let feedItems = generations as FeedItem[];
        const now = new Date();

        // Apply recommendation algorithm if sort is "recommended"
        if (sort === "recommended" && feedItems.length > 0) {
            // Calculate scores
            feedItems = feedItems.map((item) => ({
                ...item,
                score: calculateScore(item, userInterests, now),
            }));

            // Sort by score
            feedItems.sort((a, b) => (b.score || 0) - (a.score || 0));

            // Add some randomness to prevent staleness (shuffle top items slightly)
            const topHalf = feedItems.slice(0, Math.floor(feedItems.length / 2));
            for (let i = topHalf.length - 1; i > 0; i--) {
                // Only swap adjacent items occasionally
                if (Math.random() > 0.7 && i > 0) {
                    [topHalf[i], topHalf[i - 1]] = [topHalf[i - 1], topHalf[i]];
                }
            }
            feedItems = [...topHalf, ...feedItems.slice(Math.floor(feedItems.length / 2))];

            // Take only the limit we need
            feedItems = feedItems.slice(0, limit);
        }

        // Get next cursor
        const nextCursor =
            feedItems.length === limit
                ? feedItems[feedItems.length - 1].createdAt.toISOString()
                : null;

        return NextResponse.json({
            items: feedItems.map(({ score, ...item }) => item), // Remove score from response
            nextCursor,
            hasMore: feedItems.length === limit,
        });
    } catch (error) {
        console.error("Error fetching feed:", error);
        return NextResponse.json(
            { error: "Failed to fetch feed", items: [], nextCursor: null, hasMore: false },
            { status: 500 }
        );
    }
}
