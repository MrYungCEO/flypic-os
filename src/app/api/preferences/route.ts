import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * GET /api/preferences - Get user preferences
 */
export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let preferences = await prisma.userPreference.findUnique({
      where: { userId },
    });

    // Return default empty preferences if none exist
    if (!preferences) {
      preferences = {
        id: '',
        userId,
        styles: [],
        colors: [],
        moods: [],
        platforms: [],
        notes: null,
        updatedAt: new Date(),
      };
    }

    return NextResponse.json({ preferences });
  } catch (error) {
    console.error('Get preferences error:', error);
    return NextResponse.json({ error: 'Failed to get preferences' }, { status: 500 });
  }
}

/**
 * PATCH /api/preferences - Update user preferences (upsert)
 * 
 * Body (all optional):
 * - styles: string[] - add to existing
 * - colors: string[] - add to existing
 * - moods: string[] - add to existing
 * - platforms: string[] - add to existing
 * - notes: string - append or replace
 * - replace: boolean - if true, replace arrays instead of merging
 */
export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { styles, colors, moods, platforms, notes, replace } = body;

    // Get existing preferences
    const existing = await prisma.userPreference.findUnique({
      where: { userId },
    });

    // Build update data - merge or replace arrays
    const mergeArray = (existing: string[] | null | undefined, incoming: string[] | undefined): string[] => {
      if (!incoming) return existing || [];
      if (replace) return incoming;
      const existingSet = new Set(existing || []);
      incoming.forEach(item => existingSet.add(item));
      return Array.from(existingSet);
    };

    const data = {
      styles: mergeArray(existing?.styles, styles),
      colors: mergeArray(existing?.colors, colors),
      moods: mergeArray(existing?.moods, moods),
      platforms: mergeArray(existing?.platforms, platforms),
      notes: notes !== undefined ? notes : existing?.notes,
    };

    const preferences = await prisma.userPreference.upsert({
      where: { userId },
      create: {
        userId,
        ...data,
      },
      update: data,
    });

    return NextResponse.json({ preferences });
  } catch (error) {
    console.error('Update preferences error:', error);
    return NextResponse.json({ error: 'Failed to update preferences' }, { status: 500 });
  }
}

/**
 * POST /api/preferences/learn - Analyze message for preference signals
 * 
 * This endpoint analyzes a user message for preference indicators
 * like "I love minimalist designs" or "perfect!" after a generation
 * 
 * Body:
 * - message: string - the user's message
 * - context?: object - optional context like last generated style
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { message, context } = await req.json();

    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    const lowerMessage = message.toLowerCase();
    const learned: { styles: string[]; colors: string[]; moods: string[] } = {
      styles: [],
      colors: [],
      moods: [],
    };

    // Style detection patterns
    const stylePatterns: Record<string, string[]> = {
      minimalist: ['minimalist', 'minimal', 'simple', 'clean', 'less is more'],
      bold: ['bold', 'vibrant', 'striking', 'eye-catching', 'dramatic'],
      modern: ['modern', 'contemporary', 'sleek', 'futuristic'],
      vintage: ['vintage', 'retro', 'nostalgic', 'classic', 'old school'],
      elegant: ['elegant', 'sophisticated', 'luxurious', 'refined', 'classy'],
      playful: ['playful', 'fun', 'whimsical', 'colorful', 'quirky'],
      professional: ['professional', 'corporate', 'business', 'formal'],
      artistic: ['artistic', 'creative', 'abstract', 'experimental'],
    };

    // Check for style preferences
    for (const [style, patterns] of Object.entries(stylePatterns)) {
      if (patterns.some(p => lowerMessage.includes(p))) {
        // Check for positive sentiment
        if (
          lowerMessage.includes('i like') ||
          lowerMessage.includes('i love') ||
          lowerMessage.includes('i prefer') ||
          lowerMessage.includes('perfect') ||
          lowerMessage.includes('great') ||
          lowerMessage.includes('amazing')
        ) {
          learned.styles.push(style);
        }
      }
    }

    // Color preferences
    const colorPatterns = [
      'blue', 'red', 'green', 'purple', 'pink', 'orange', 'yellow',
      'black', 'white', 'gold', 'silver', 'teal', 'coral', 'navy',
      'pastel', 'neon', 'earth tones', 'warm colors', 'cool colors',
    ];

    for (const color of colorPatterns) {
      if (lowerMessage.includes(color) && 
          (lowerMessage.includes('like') || lowerMessage.includes('love') || lowerMessage.includes('prefer'))) {
        learned.colors.push(color);
      }
    }

    // Mood preferences
    const moodPatterns: Record<string, string[]> = {
      professional: ['professional', 'business', 'corporate'],
      playful: ['playful', 'fun', 'cheerful'],
      serious: ['serious', 'formal', 'solemn'],
      energetic: ['energetic', 'dynamic', 'lively'],
      calm: ['calm', 'peaceful', 'serene', 'relaxing'],
      luxurious: ['luxury', 'luxurious', 'premium', 'high-end'],
    };

    for (const [mood, patterns] of Object.entries(moodPatterns)) {
      if (patterns.some(p => lowerMessage.includes(p))) {
        learned.moods.push(mood);
      }
    }

    // Positive feedback detection - learn from context
    const positiveFeedback = [
      'perfect', 'love it', 'amazing', 'exactly what i wanted',
      'this is great', 'beautiful', 'awesome', '👍', '❤️', '🔥',
    ];

    const isPositive = positiveFeedback.some(p => lowerMessage.includes(p));

    // If positive and we have context about what was generated
    if (isPositive && context?.style && !learned.styles.includes(context.style)) {
      learned.styles.push(context.style);
    }

    // Save learned preferences if any
    if (learned.styles.length > 0 || learned.colors.length > 0 || learned.moods.length > 0) {
      const existing = await prisma.userPreference.findUnique({
        where: { userId },
      });

      const mergeUnique = (a: string[] = [], b: string[] = []) => 
        Array.from(new Set([...a, ...b]));

      await prisma.userPreference.upsert({
        where: { userId },
        create: {
          userId,
          styles: learned.styles,
          colors: learned.colors,
          moods: learned.moods,
          platforms: [],
        },
        update: {
          styles: mergeUnique(existing?.styles, learned.styles),
          colors: mergeUnique(existing?.colors, learned.colors),
          moods: mergeUnique(existing?.moods, learned.moods),
        },
      });
    }

    return NextResponse.json({
      learned,
      isPositive,
      preferencesUpdated: learned.styles.length > 0 || learned.colors.length > 0 || learned.moods.length > 0,
    });
  } catch (error) {
    console.error('Learn preferences error:', error);
    return NextResponse.json({ error: 'Failed to learn preferences' }, { status: 500 });
  }
}
