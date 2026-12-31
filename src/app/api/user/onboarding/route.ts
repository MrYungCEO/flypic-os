import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@/lib/db';

/**
 * Onboarding Courses API
 *
 * GET  — returns the user's onboarding progress (JSON blob)
 * POST — completes a step in a course and awards credits atomically
 *
 * Progress shape:
 * {
 *   courses: {
 *     [courseId]: {
 *       completedSteps: string[],   // step IDs finished
 *       creditsAwarded: number,     // total credits given for this course
 *       completedAt?: string,       // ISO date when all steps done
 *     }
 *   }
 * }
 */

// Credit rewards per step — small enough to stay profitable
// Total across all courses: 18 credits (< $2 value at $0.10/credit)
const STEP_CREDITS: Record<string, Record<string, number>> = {
  'getting-started': {
    'explore-dashboard': 1,
    'first-generation': 2,
    'download-creation': 1,
    'explore-settings': 1,
  },
  'image-generation': {
    'choose-model': 1,
    'write-prompt': 1,
    'adjust-settings': 1,
    'use-enhance': 1,
  },
  'canvas-studio': {
    'open-canvas': 1,
    'add-element': 1,
    'use-layers': 1,
  },
  'design-agent': {
    'open-agent': 1,
    'send-message': 1,
    'apply-design': 1,
  },
  'workflows-builder': {
    'browse-templates': 1,
    'run-workflow': 1,
    'create-workflow': 1,
  },
  'video-creation': {
    'choose-video-model': 1,
    'generate-video': 2,
  },
};

interface CourseProgress {
  completedSteps: string[];
  creditsAwarded: number;
  completedAt?: string;
}

interface OnboardingProgress {
  courses: Record<string, CourseProgress>;
}

function getDefaultProgress(): OnboardingProgress {
  return { courses: {} };
}

function getCourseStepIds(courseId: string): string[] {
  return Object.keys(STEP_CREDITS[courseId] || {});
}

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { onboardingProgress: true },
    });

    const progress: OnboardingProgress = (user?.onboardingProgress as unknown as OnboardingProgress) || getDefaultProgress();

    // Enrich with metadata so the client knows totals
    const courseSummaries: Record<string, { completed: number; total: number; creditsEarned: number; totalCredits: number; done: boolean }> = {};
    for (const [courseId, steps] of Object.entries(STEP_CREDITS)) {
      const stepIds = Object.keys(steps);
      const cp = progress.courses[courseId];
      const completedSteps = cp?.completedSteps || [];
      const totalCredits = Object.values(steps).reduce((a, b) => a + b, 0);
      courseSummaries[courseId] = {
        completed: completedSteps.length,
        total: stepIds.length,
        creditsEarned: cp?.creditsAwarded || 0,
        totalCredits,
        done: !!cp?.completedAt,
      };
    }

    return NextResponse.json({ progress, courseSummaries });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { courseId, stepId } = await req.json();

    if (!courseId || !stepId) {
      return NextResponse.json({ error: 'courseId and stepId required' }, { status: 400 });
    }

    const courseSteps = STEP_CREDITS[courseId];
    if (!courseSteps) {
      return NextResponse.json({ error: 'Invalid courseId' }, { status: 400 });
    }

    const creditReward = courseSteps[stepId];
    if (creditReward === undefined) {
      return NextResponse.json({ error: 'Invalid stepId' }, { status: 400 });
    }

    // Fetch current progress
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { onboardingProgress: true, credits: true },
    });

    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    const progress: OnboardingProgress = (user.onboardingProgress as unknown as OnboardingProgress) || getDefaultProgress();

    // Initialize course if needed
    if (!progress.courses[courseId]) {
      progress.courses[courseId] = { completedSteps: [], creditsAwarded: 0 };
    }

    const course = progress.courses[courseId];

    // Idempotent — don't double-award
    if (course.completedSteps.includes(stepId)) {
      return NextResponse.json({ alreadyCompleted: true, progress, creditsAwarded: 0 });
    }

    // Mark step complete and add credits
    course.completedSteps.push(stepId);
    course.creditsAwarded += creditReward;

    // Check if course is fully complete
    const allSteps = getCourseStepIds(courseId);
    if (allSteps.every(s => course.completedSteps.includes(s))) {
      course.completedAt = new Date().toISOString();
    }

    // Save progress. Pure BYOK: courses no longer award credits.
    await prisma.user.update({
      where: { id: userId },
      data: {
        onboardingProgress: progress as any,
      },
    });

    return NextResponse.json({
      success: true,
      creditsAwarded: 0,
      newBalance: 0,
      courseComplete: !!course.completedAt,
      progress,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
