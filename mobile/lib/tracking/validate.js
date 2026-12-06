// Standard GPS point shape used throughout the tracking pipeline:
// { lat: number, lng: number, accuracy: number|null, speed: number|null, heading: number|null, timestamp: number (ms) }

import { haversine, speedBetween } from './geo.js'

// ── Tunable thresholds (adjust after real-world testing) ──────────────────────
const MAX_ACCURACY_M  = 20    // reject fixes with accuracy worse than 20 m
const MAX_SPEED_MS    = 6.94  // reject if implied speed > 25 km/h (6.94 m/s)
const MIN_DISTANCE_M  = 3     // floor: reject if moved < 3 m from the previous accepted point
                               // (effective floor is max(MIN_DISTANCE_M, raw.accuracy) — see below)

/**
 * Decide whether to accept a raw GPS point into the path.
 * Checks run in order and short-circuit on the first failure.
 *
 * @param {object|null} prev  Last accepted point (null for the very first point)
 * @param {object}      raw   Incoming point in standard shape
 * @returns {{ accepted: boolean, reason: string }}
 */
export function validatePoint(prev, raw) {
  // First point of a session is always accepted — nothing to compare against.
  if (prev === null) {
    return { accepted: true, reason: 'first_point' }
  }

  // 1. Accuracy gate — GPS fix too imprecise
  if (raw.accuracy !== null && raw.accuracy > MAX_ACCURACY_M) {
    return {
      accepted: false,
      reason: `accuracy_gate: ${raw.accuracy}m > ${MAX_ACCURACY_M}m`,
    }
  }

  // 2. Timestamp order — clock regression or duplicate
  if (raw.timestamp <= prev.timestamp) {
    return {
      accepted: false,
      reason: `timestamp_order: ${raw.timestamp} <= ${prev.timestamp}`,
    }
  }

  // 3. Speed sanity — teleport or bad fix (hard cap 25 km/h)
  const speed = speedBetween(prev, raw)
  if (speed !== null && speed > MAX_SPEED_MS) {
    return {
      accepted: false,
      reason: `speed_sanity: ${speed.toFixed(2)} m/s > ${MAX_SPEED_MS} m/s`,
    }
  }

  // 4. Accuracy-aware distance floor — a fix must move farther than its own
  //    uncertainty radius to count.  This kills phantom distance that
  //    accumulates from GPS jitter while standing still.
  //    e.g. a 12 m-accurate fix must move > 12 m; a 5 m fix must move > 5 m.
  //    MIN_DISTANCE_M is the hard floor for high-accuracy fixes (≥ 3 m always).
  const dist      = haversine(prev, raw)
  const floorM    = Math.max(MIN_DISTANCE_M, raw.accuracy ?? MIN_DISTANCE_M)
  if (dist < floorM) {
    return {
      accepted: false,
      reason: `distance_floor: ${dist.toFixed(2)}m < ${floorM.toFixed(1)}m (accuracy ${(raw.accuracy ?? 0).toFixed(1)}m)`,
    }
  }

  return { accepted: true, reason: 'ok' }
}
