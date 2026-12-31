import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/request-auth"; // Clerk session or FlyPic OAuth bearer (scoped)
import { NextRequest, NextResponse } from "next/server";
import { logPlatformEvent } from '@/lib/audit';

// POST - Like/Unlike a generation
export async function POST(req: NextRequest) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { generationId } = await req.json();
        if (!generationId) {
            return NextResponse.json({ error: "Generation ID required" }, { status: 400 });
        }

        // Check if already liked
        const existingLike = await prisma.like.findUnique({
            where: {
                userId_generationId: {
                    userId,
                    generationId,
                },
            },
        });

        if (existingLike) {
            // Unlike - delete the like
            await prisma.like.delete({
                where: { id: existingLike.id },
            });

            // Decrement like count
            await prisma.generation.update({
                where: { id: generationId },
                data: { likeCount: { decrement: 1 } },
            });

            logPlatformEvent({
                action: 'generation.unliked',
                entityType: 'generation',
                entityId: generationId,
                userId,
            }).catch(() => {});

            return NextResponse.json({ liked: false });
        } else {
            // Like - create new like
            await prisma.like.create({
                data: {
                    userId,
                    generationId,
                },
            });

            // Increment like count
            await prisma.generation.update({
                where: { id: generationId },
                data: { likeCount: { increment: 1 } },
            });

            // Update user interests based on the generation's tags
            const generation = await prisma.generation.findUnique({
                where: { id: generationId },
                include: { tags: true },
            });

            if (generation?.tags.length) {
                for (const tag of generation.tags) {
                    await prisma.userInterest.upsert({
                        where: {
                            userId_tag: { userId, tag: tag.tag },
                        },
                        update: {
                            weight: { increment: 0.5 },
                        },
                        create: {
                            userId,
                            tag: tag.tag,
                            weight: 1.0,
                        },
                    });
                }
            }

            logPlatformEvent({
                action: 'generation.liked',
                entityType: 'generation',
                entityId: generationId,
                userId,
            }).catch(() => {});

            return NextResponse.json({ liked: true });
        }
    } catch (error) {
        console.error("Error toggling like:", error);
        return NextResponse.json({ error: "Failed to toggle like" }, { status: 500 });
    }
}

// GET - Check if user has liked specific generations
export async function GET(req: NextRequest) {
    try {
        const { userId } = await auth();
        if (!userId) {
            return NextResponse.json({ likes: [] });
        }

        const url = new URL(req.url);
        const ids = url.searchParams.get("ids")?.split(",") || [];

        if (!ids.length) {
            return NextResponse.json({ likes: [] });
        }

        const likes = await prisma.like.findMany({
            where: {
                userId,
                generationId: { in: ids },
            },
            select: {
                generationId: true,
            },
        });

        return NextResponse.json({
            likes: likes.map((l) => l.generationId),
        });
    } catch (error) {
        console.error("Error fetching likes:", error);
        return NextResponse.json({ likes: [] });
    }
}
