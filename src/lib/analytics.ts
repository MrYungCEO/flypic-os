/**
 * Frontend Analytics Tracking Library for FlyPic
 *
 * Usage:
 *   import { analytics } from '@/lib/analytics'
 *   analytics.track('image_generated', { model: 'flux-dev', tool: 'generate' })
 *   analytics.page('/app')
 *   analytics.identify(userId)
 */

let _userId: string | null = null
let _sessionId: string | null = null

function getSessionId(): string {
  if (_sessionId) return _sessionId
  if (typeof window === 'undefined') return 'server'
  let sid = sessionStorage.getItem('fly_session_id')
  if (!sid) {
    sid = `s_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
    sessionStorage.setItem('fly_session_id', sid)
  }
  _sessionId = sid
  return sid
}

const queue: Array<{
  event: string
  category: string
  properties?: Record<string, unknown>
  page?: string
}> = []

let flushTimer: ReturnType<typeof setTimeout> | null = null

function scheduleFlush() {
  if (flushTimer) return
  flushTimer = setTimeout(flush, 2000)
}

async function flush() {
  flushTimer = null
  if (queue.length === 0) return
  const batch = queue.splice(0, 50)
  try {
    await fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: batch.map((e) => ({
          ...e,
          userId: _userId,
          sessionId: getSessionId(),
        })),
      }),
      keepalive: true,
    })
  } catch {
    // Silently fail - analytics should never break the app
  }
}

export const analytics = {
  /** Associate future events with a user ID */
  identify(userId: string) {
    _userId = userId
  },

  /** Track a custom event */
  track(
    event: string,
    properties?: Record<string, unknown>,
    category: string = 'feature_usage'
  ) {
    queue.push({ event, category, properties })
    scheduleFlush()
  },

  /** Track a page view */
  page(path?: string) {
    const page = path || (typeof window !== 'undefined' ? window.location.pathname : '/')
    queue.push({ event: 'page_view', category: 'navigation', page })
    scheduleFlush()
  },

  /** Track a feature usage event */
  feature(name: string, properties?: Record<string, unknown>) {
    queue.push({
      event: name,
      category: 'feature_usage',
      properties,
    })
    scheduleFlush()
  },

  /** Track an error event */
  error(error: string, properties?: Record<string, unknown>) {
    queue.push({
      event: 'client_error',
      category: 'error',
      properties: { error, ...properties },
    })
    scheduleFlush()
  },

  /** Track a conversion event (signup, purchase, etc.) */
  conversion(event: string, properties?: Record<string, unknown>) {
    queue.push({ event, category: 'conversion', properties })
    // Flush conversions immediately
    flush()
  },

  /** Force flush pending events (call before page unload) */
  flush,
}

/**
 * Capture UTM parameters from URL and store for attribution.
 * Call once on landing page load. Persists to sessionStorage.
 */
export function captureUtmParams() {
  if (typeof window === 'undefined') return
  try {
    const params = new URLSearchParams(window.location.search)
    const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']
    const utm: Record<string, string> = {}
    let hasUtm = false
    for (const key of utmKeys) {
      const val = params.get(key)
      if (val) { utm[key] = val; hasUtm = true }
    }
    if (hasUtm) {
      sessionStorage.setItem('flypic_utm', JSON.stringify(utm))
      analytics.track('utm_captured', utm, 'attribution')
    }
  } catch {}
}

/** Get stored UTM params (for attaching to conversion events) */
export function getStoredUtm(): Record<string, string> | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem('flypic_utm')
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

// Flush on page hide
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flush()
    }
  })
}
