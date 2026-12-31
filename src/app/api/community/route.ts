import { prisma } from "@/lib/db";
import { NextResponse } from "next/server";

export async function GET() {
    try {
        // Use prismaDirect to bypass Accelerate's 5MB response limit for base64 images
        const images = await prisma.generation.findMany({
            where: {
                isPublic: true,
            },
            orderBy: {
                createdAt: 'desc',
            },
            take: 20, // Reduced from 50 to stay under 5MB limit
            select: {
                id: true,
                prompt: true,
                imageUrl: true,
                type: true,
                createdAt: true,
            },
        });

        return NextResponse.json({ images });
    } catch (error) {
        console.error('Error fetching community images:', error);
        return NextResponse.json(
            { error: 'Failed to fetch community images' },
            { status: 500 }
        );
    }
}
