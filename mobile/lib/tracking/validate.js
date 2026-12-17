// Standard GPS point shape used throughout the tracking pipeline:
// { lat: number, lng: number, accuracy: number|null, speed: number|null, heading: number|null, timestamp: number (ms) }

import { haversine, speedBetween } from './geo.js'
import { TRACKING } from '../../config/appConfig.js'

/**
 * Decide whether to accept a raw GPS point into the path.
 * Checks run in order and short-circuit on the first failure.
 *
 * @param {object|null} prev           Last accepted point (null for the very first point)
 * @param {object}      raw            Incoming point in standard shape
 * @param {number}      maxAccuracyM   Current accuracy gate (looser while a run is starting)
 * @returns {{ accepted: boolean, reason: string }}
 */
export function validatePoint(prev, raw, maxAccuracyM = TRACKING.strictAccuracyM) {
  // 1. Accuracy gate — applies to the first point too, so a coarse fix
  //    (e.g. "approximate location") can never become the path's anchor.
  if (raw.accuracy !== null && raw.accuracy > maxAccuracyM) {
    return {
      accepted: false,
      reason: `accuracy_gate: ${raw.accuracy}m > ${maxAccuracyM}m`,
    }
  }

  if (prev === null) {
    return { accepted: true, reason: 'first_point' }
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
  if (speed !== null && speed > TRACKING.maxSpeedMs) {
    return {
      accepted: false,
      reason: `speed_sanity: ${speed.toFixed(2)} m/s > ${TRACKING.maxSpeedMs} m/s`,
    }
  }

  // 4. Accuracy-aware distance floor — a fix must move farther than its own
  //    uncertainty radius to count.  This kills phantom distance that
  //    accumulates from GPS jitter while standing still.
  //    e.g. a 12 m-accurate fix must move > 12 m; a 5 m fix must move > 5 m.
  //    TRACKING.minDistanceM is the hard floor for high-accuracy fixes.
  const dist      = haversine(prev, raw)
  const floorM    = Math.max(TRACKING.minDistanceM, raw.accuracy ?? TRACKING.minDistanceM)
  if (dist < floorM) {
    return {
      accepted: false,
      reason: `distance_floor: ${dist.toFixed(2)}m < ${floorM.toFixed(1)}m (accuracy ${(raw.accuracy ?? 0).toFixed(1)}m)`,
    }
  }

  return { accepted: true, reason: 'ok' }
}
