import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';

async function requireAdmin() {
    const { userId } = await auth();
    if (!userId) return null;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role === 'admin' ? userId : null;
}

// Known data-tour targets per page for AI context
const PAGE_TARGETS: Record<string, string[]> = {
    dashboard: ['dashboard-credits', 'dashboard-tools', 'dashboard-recent', 'onboarding-courses'],
    generate: ['prompt-input', 'generation-settings', 'generate-button', 'model-selector', 'enhance-toggle', 'upload-reference'],
    video: ['prompt-input', 'generation-settings', 'generate-button', 'model-selector'],
    history: ['history-search', 'history-gallery', 'history-filters'],
    settings: ['settings-profile', 'settings-preferences'],
    canvas: ['canvas-workspace', 'canvas-add-button', 'canvas-layers'],
    'design-agent': ['agent-chat', 'agent-input'],
    workflows: ['workflows-templates', 'workflows-create'],
    community: ['community-sort', 'community-gallery'],
};

/**
 * POST /api/admin/guided-tours/generate
 * Uses AI to generate tour steps given a page, feature name, and description.
 */
export async function POST(req: NextRequest) {
    const adminId = await requireAdmin();
    if (!adminId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { targetPage, featureName, featureDescription, stepCount } = await req.json();

    if (!targetPage || !featureName) {
        return NextResponse.json({ error: 'targetPage and featureName are required' }, { status: 400 });
    }

    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: 'AI service not configured' }, { status: 500 });
    }

    const openrouter = createOpenAI({ baseURL: 'https://openrouter.ai/api/v1', apiKey });
    const targets = PAGE_TARGETS[targetPage] || [];

    const prompt = `You are a UX tour designer for FlyPic, an AI image/video generation platform.

Generate a guided walkthrough tour for the feature: "${featureName}"
Page: ${targetPage}
${featureDescription ? `Description: ${featureDescription}` : ''}
Target steps: ${stepCount || 'auto (2-4 steps)'}

Available data-tour target elements on this page: ${targets.length > 0 ? targets.join(', ') : 'None known — suggest generic targets based on common UI patterns'}

Rules:
- Each step highlights ONE element and explains it clearly
- Use friendly, encouraging language for beginners
- Last step should have an action-oriented button text
- Placement should be contextual (bottom for top elements, top for bottom elements)
- Keep titles under 30 chars, content under 120 chars
- If no known targets exist, suggest reasonable target names (e.g., "main-content", "sidebar-nav")

Return ONLY a JSON array of step objects, no markdown:
[
  {
    "target": "data-tour-attribute",
    "title": "Step Title",
    "content": "Description of what this element does and why it matters.",
    "placement": "bottom",
    "action": null,
    "spotlightPadding": 8
  }
]

For the last step, set "action" to a short CTA like "Got it!" or "Let's go!" or "I'll try it!"`;

    try {
        const result = await generateText({
            model: openrouter('google/gemini-2.0-flash-001'),
            prompt,
            maxTokens: 1000,
        });

        // Parse the JSON from the response
        const text = result.text.trim();
        const jsonMatch = text.match(/\[[\s\S]*\]/);
        if (!jsonMatch) {
            return NextResponse.json({ error: 'AI returned invalid format', raw: text }, { status: 500 });
        }

        const steps = JSON.parse(jsonMatch[0]);
        return NextResponse.json({
            name: featureName,
            targetPage,
            steps,
        });
    } catch (error: any) {
        console.error('AI tour generation error:', error);
        return NextResponse.json({ error: 'AI generation failed', details: error.message }, { status: 500 });
    }
}
