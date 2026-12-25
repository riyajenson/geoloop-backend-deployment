import { AuthAppError } from './authErrors.js'

const MAX_KEYS = 10_000

// Small fixed-window limiter, in memory (one Render instance; resets on restart).
export function createRateLimiter({ windowMs, max }) {
  const windows = new Map()

  function current(key) {
    const entry = windows.get(key)
    if (entry && Date.now() - entry.start < windowMs) return entry
    windows.delete(key)
    return null
  }

  return {
    // Throws once the key has used up its window
    check(key) {
      if ((current(key)?.count ?? 0) >= max) {
        throw new AuthAppError('Too many attempts. Please wait and try again.', 429, 'RATE_LIMIT')
      }
    },
    hit(key) {
      const entry = current(key)
      if (entry) {
        entry.count += 1
        return
      }
      if (windows.size >= MAX_KEYS) windows.delete(windows.keys().next().value)
      windows.set(key, { start: Date.now(), count: 1 })
    },
  }
}
