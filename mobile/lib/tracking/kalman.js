// Standard GPS point shape used throughout the tracking pipeline:
// { lat: number, lng: number, accuracy: number|null, speed: number|null, heading: number|null, timestamp: number (ms) }
//
// 2D Kalman filter (hand-written — no npm package).
// Implementation: two independent 1D constant-velocity filters (one for lat, one for lng).
// State per channel: [position, velocity] in degrees.
//
// Kalman equations (H = [1, 0]):
//   Predict:  x_p = F·x,  P_p = F·P·F' + Q
//   Update:   y = z - x_p[0],  S = P_p[0,0] + R,  K = P_p·H'/S,
//             x = x_p + K·y,  P = (I-KH)·P_p·(I-KH)' + K·R·K'  (Joseph form)

// ── Tunable constants ─────────────────────────────────────────────────────────
// Process noise spectral density (degrees²/s⁴).
// Governs how much the filter trusts its velocity model vs new GPS readings.
// Low Q → smoother but laggier; high Q → more responsive but noisier.
// Tune after recording real walk traces and comparing against ground truth.
const PROCESS_NOISE_Q = 1e-10

// Fallback measurement noise (degrees²) when accuracy field is null.
// (10 m / 111111 m·deg⁻¹)² ≈ 8.1e-9
const MEASUREMENT_NOISE_R_FALLBACK = 8.1e-9

// Metres per degree (approximate equatorial value used for unit conversion).
const METRES_PER_DEGREE = 111111

// ── 1D constant-velocity Kalman filter ───────────────────────────────────────

function createKalmanFilter1D() {
  // State
  let pos = 0
  let vel = 0
  // Error covariance (2×2 symmetric, stored as scalars)
  let pp = 1e-8   // position variance (≈ (1 m in deg)²)
  let pv = 0      // position-velocity covariance
  let vv = 1e-12  // velocity variance

  return {
    /**
     * Seed the filter with an initial position.
     * @param {number} initialPos - Initial position in degrees
     */
    init(initialPos) {
      pos = initialPos
      vel = 0
      pp  = 1e-8
      pv  = 0
      vv  = 1e-12
    },

    /**
     * Ingest a new measurement and return the smoothed position.
     *
     * @param {number} z         - Measured position in degrees
     * @param {number} dtSec     - Time elapsed since last update (seconds)
     * @param {number} accuracyM - GPS accuracy in metres (used as measurement noise)
     * @returns {number} Smoothed position in degrees
     */
    update(z, dtSec, accuracyM) {
      const dt  = dtSec
      const dt2 = dt * dt
      const dt3 = dt2 * dt
      const dt4 = dt3 * dt
      const q   = PROCESS_NOISE_Q

      // Measurement noise R from GPS accuracy field (accuracy in metres → degrees)
      const accuracyDeg = (accuracyM > 0 ? accuracyM : Math.sqrt(MEASUREMENT_NOISE_R_FALLBACK) * METRES_PER_DEGREE) / METRES_PER_DEGREE
      const R = accuracyDeg * accuracyDeg

      // ── Predict ──────────────────────────────────────────────────────────────
      const pos_p = pos + vel * dt
      const vel_p = vel

      // Process noise matrix (Wiener process acceleration model)
      const Qpp = (dt4 / 4) * q
      const Qpv = (dt3 / 2) * q
      const Qvv = dt2 * q

      const pp_p = pp + 2 * pv * dt + vv * dt2 + Qpp
      const pv_p = pv + vv * dt + Qpv
      const vv_p = vv + Qvv

      // ── Update ───────────────────────────────────────────────────────────────
      const S  = pp_p + R                 // innovation covariance
      const Kp = pp_p / S                 // Kalman gain — position channel
      const Kv = pv_p / S                 // Kalman gain — velocity channel
      const y  = z - pos_p               // innovation

      pos = pos_p + Kp * y
      vel = vel_p + Kv * y

      // Joseph stabilised covariance update (guarantees symmetry and positivity)
      const okp = 1 - Kp                  // (1 - Kp)
      pp = okp * okp * pp_p + Kp * Kp * R
      pv = okp * (pv_p - Kv * pp_p) + Kp * Kv * R
      vv = Kv * Kv * pp_p - 2 * Kv * pv_p + vv_p + Kv * Kv * R

      // Clamp against numerical underflow / negative variances
      pp = Math.max(pp, 1e-20)
      vv = Math.max(vv, 1e-25)

      return pos
    },

    get value() { return pos },
  }
}

// ── Public factory ────────────────────────────────────────────────────────────

/**
 * Create a 2D Kalman filter for GPS position smoothing.
 *
 * Usage:
 *   const kf = createKalmanFilter()
 *   kf.init(firstPoint)
 *   const smoothed = kf.update(nextPoint)   // returns { lat, lng }
 *
 * `predict(dt)` is a no-op here (prediction is folded into update).
 */
export function createKalmanFilter() {
  const latFilter = createKalmanFilter1D()
  const lngFilter = createKalmanFilter1D()
  let lastTimestamp = null

  return {
    /**
     * Seed the filter with the first accepted GPS point.
     * @param {{ lat: number, lng: number, timestamp: number }} firstPoint
     */
    init(firstPoint) {
      latFilter.init(firstPoint.lat)
      lngFilter.init(firstPoint.lng)
      lastTimestamp = firstPoint.timestamp
    },

    /**
     * No-op — prediction is performed inside update().
     * Exposed for API completeness.
     */
    predict(_dt) {},

    /**
     * Blend a new GPS measurement and return the smoothed position.
     *
     * @param {{ lat: number, lng: number, accuracy: number|null, timestamp: number }} point
     * @returns {{ lat: number, lng: number }}
     */
    update(point) {
      const dtSec     = lastTimestamp !== null ? (point.timestamp - lastTimestamp) / 1000 : 1
      const accuracyM = point.accuracy > 0 ? point.accuracy : 10  // fallback 10 m

      const smoothLat = latFilter.update(point.lat, dtSec, accuracyM)
      const smoothLng = lngFilter.update(point.lng, dtSec, accuracyM)

      lastTimestamp = point.timestamp

      // Guard against NaN escaping the filter
      if (!Number.isFinite(smoothLat) || !Number.isFinite(smoothLng)) {
        console.warn('[kalman] NaN detected — returning raw point', point)
        return { lat: point.lat, lng: point.lng }
      }

      return { lat: smoothLat, lng: smoothLng }
    },
  }
}
