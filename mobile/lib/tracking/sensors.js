// Standard GPS point shape produced by this module:
// { lat: number, lng: number, accuracy: number|null, speed: number|null, heading: number|null, timestamp: number (ms) }
//
// GPS acquisition layer. Delivers every OS fix straight to the pipeline so
// validate.js (accuracy-aware distance floor) can decide what to accept.
// The previous accelerometer-based stationary gate was removed — it was
// unreliable and its job is better done by the accuracy-aware floor in validate.js.

import * as Location from 'expo-location'
import { TRACKING } from '../../config/appConfig.js'

// ── GPS acquisition config ────────────────────────────────────────────────────
const GPS_ACCURACY          = Location.Accuracy.BestForNavigation
const GPS_TIME_INTERVAL_MS  = TRACKING.gpsTimeIntervalMs
const GPS_DISTANCE_INTERVAL = TRACKING.gpsDistanceIntervalM

// ── Module-level state (single tracking session at a time) ────────────────────
let locationSubscription = null
let pointCallback        = null

// ── Private helpers ───────────────────────────────────────────────────────────

/**
 * Normalise a raw expo-location object into the standard pipeline point shape.
 *
 * @param {object} raw  Raw location from watchPositionAsync
 * @returns {{ lat, lng, accuracy, speed, heading, timestamp }}
 */
function normalizeLocation(raw) {
  const { coords, timestamp } = raw
  return {
    lat:      coords.latitude,
    lng:      coords.longitude,
    accuracy: Number.isFinite(coords.accuracy)  ? coords.accuracy  : null,
    speed:    Number.isFinite(coords.speed) && coords.speed >= 0   ? coords.speed   : null,
    heading:  Number.isFinite(coords.heading) && coords.heading >= 0 ? coords.heading : null,
    timestamp: timestamp ?? Date.now(),
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Begin GPS acquisition.
 * Calls onPoint with every normalised fix; the validate.js pipeline decides
 * which fixes are accepted based on accuracy, speed, and distance floor.
 *
 * @param {function(point: object): void} onPoint
 */
export async function start(onPoint) {
  pointCallback = onPoint

  // GPS watch — distanceInterval: 0 so the pipeline filters, not the OS
  locationSubscription = await Location.watchPositionAsync(
    {
      accuracy:         GPS_ACCURACY,
      timeInterval:     GPS_TIME_INTERVAL_MS,
      distanceInterval: GPS_DISTANCE_INTERVAL,
    },
    (raw) => {
      pointCallback?.(normalizeLocation(raw))
    }
  )
}

/**
 * Stop GPS subscription. Safe to call if never started.
 */
export function stop() {
  locationSubscription?.remove()
  locationSubscription = null
  pointCallback        = null
}
