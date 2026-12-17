// Standard GPS point shape used throughout the tracking pipeline:
// { lat: number, lng: number, ... }
//
// Douglas-Peucker path simplification (hand-written).
// Run only at session end before upload — never on the live path.

// ── Tunable ───────────────────────────────────────────────────────────────────
// Minimum significant perpendicular deviation in metres.
// Lower → more points retained (higher fidelity, larger payload).
// Tune visually on real walk traces.
const EPSILON_M = 5

// Metres per degree (equatorial approximation, good enough for short paths).
const METRES_PER_DEGREE_LAT = 111111

/**
 * Perpendicular distance in metres from point p to the segment (a → b).
 * Uses a planar approximation valid over short (<10 km) distances.
 *
 * @param {{ lat: number, lng: number }} p
 * @param {{ lat: number, lng: number }} a  Segment start
 * @param {{ lat: number, lng: number }} b  Segment end
 * @returns {number} Distance in metres
 */
function perpendicularDistance(p, a, b) {
  const dx = b.lat - a.lat
  const dy = b.lng - a.lng
  const lenSq = dx * dx + dy * dy

  if (lenSq === 0) {
    // a and b are the same point — return Euclidean distance a → p
    const dLatM = (p.lat - a.lat) * METRES_PER_DEGREE_LAT
    const dLngM = (p.lng - a.lng) * METRES_PER_DEGREE_LAT * Math.cos((p.lat * Math.PI) / 180)
    return Math.sqrt(dLatM * dLatM + dLngM * dLngM)
  }

  // Project p onto line ab, clamped to [0, 1]
  const t = Math.max(0, Math.min(1, ((p.lat - a.lat) * dx + (p.lng - a.lng) * dy) / lenSq))
  const closestLat = a.lat + t * dx
  const closestLng = a.lng + t * dy

  const dLatM = (p.lat - closestLat) * METRES_PER_DEGREE_LAT
  const dLngM = (p.lng - closestLng) * METRES_PER_DEGREE_LAT * Math.cos((p.lat * Math.PI) / 180)
  return Math.sqrt(dLatM * dLatM + dLngM * dLngM)
}

/**
 * Recursive Douglas-Peucker simplification.
 *
 * @param {Array<{lat: number, lng: number}>} points
 * @param {number} epsilon  Tolerance in metres
 * @returns {Array<{lat: number, lng: number}>}
 */
function douglasPeucker(points, epsilon) {
  if (points.length <= 2) return points.slice()

  const first = points[0]
  const last  = points[points.length - 1]

  // Find the point with the maximum perpendicular distance from first → last
  let maxDist = 0
  let maxIdx  = 0

  for (let i = 1; i < points.length - 1; i++) {
    const dist = perpendicularDistance(points[i], first, last)
    if (dist > maxDist) {
      maxDist = dist
      maxIdx  = i
    }
  }

  if (maxDist > epsilon) {
    // Split and recurse; merge without duplicating the split point
    const left  = douglasPeucker(points.slice(0, maxIdx + 1), epsilon)
    const right = douglasPeucker(points.slice(maxIdx), epsilon)
    return [...left.slice(0, -1), ...right]
  }

  // All intermediate points are within tolerance — collapse to endpoints
  return [first, last]
}

/**
 * Simplify a GPS path using Douglas-Peucker.
 * Safe to call with 0 or 1 points; always returns a copy.
 *
 * @param {Array<{lat: number, lng: number}>} points  Full smoothed path
 * @param {number} [epsilon=EPSILON_M]               Tolerance in metres
 * @returns {Array<{lat: number, lng: number}>}
 */
export function simplifyPath(points, epsilon = EPSILON_M) {
  if (!points || points.length < 2) return points ? points.slice() : []
  return douglasPeucker(points, epsilon)
}
