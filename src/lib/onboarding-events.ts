/**
 * Global onboarding event system.
 * Pages dispatch 'onboarding:complete' events when real actions happen.
 * OnboardingCourses listens and marks steps done + awards credits.
 */

export interface OnboardingCompleteDetail {
    courseId: string;
    stepId: string;
}

/** Dispatch from any page when a real onboarding-tracked action happens */
export function dispatchOnboardingComplete(courseId: string, stepId: string) {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
        new CustomEvent<OnboardingCompleteDetail>('onboarding:complete', {
            detail: { courseId, stepId },
        })
    );
}

/** Subscribe to onboarding completion events */
export function onOnboardingComplete(
    handler: (detail: OnboardingCompleteDetail) => void
): () => void {
    if (typeof window === 'undefined') return () => {};
    const listener = (e: Event) => {
        const detail = (e as CustomEvent<OnboardingCompleteDetail>).detail;
        handler(detail);
    };
    window.addEventListener('onboarding:complete', listener);
    return () => window.removeEventListener('onboarding:complete', listener);
}
