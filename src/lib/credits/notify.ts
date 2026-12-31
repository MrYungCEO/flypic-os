/**
 * Fire a global event to notify the navbar credit display to refresh.
 * Call this after any action that costs credits.
 */
export function notifyCreditsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('flypic:credits-changed'));
  }
}
