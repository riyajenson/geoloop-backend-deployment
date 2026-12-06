// Standard GPS point shape used throughout the tracking pipeline:
// { lat: number, lng: number, accuracy: number|null, speed: number|null, heading: number|null, timestamp: number (ms) }

const EARTH_DIAMETER_METRES = 12742000

function toRadians(deg) {
  return (deg * Math.PI) / 180
}

/**
 * Haversine distance in metres between two points.
 * Both arguments must have { lat, lng } fields.
 *
 * @param {{ lat: number, lng: number }} a
 * @param {{ lat: number, lng: number }} b
 * @returns {number} Distance in metres
 */
export function haversine(a, b) {
  const lat1 = toRadians(a.lat)
  const lat2 = toRadians(b.lat)
  const dLat = toRadians(b.lat - a.lat)
  const dLng = toRadians(b.lng - a.lng)

  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng

  return EARTH_DIAMETER_METRES * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

/**
 * Speed in m/s implied by travelling from prev to curr.
 * Returns null when the time delta is zero or negative (invalid pair).
 *
 * @param {{ lat: number, lng: number, timestamp: number }} prev
 * @param {{ lat: number, lng: number, timestamp: number }} curr
 * @returns {number|null} Speed in m/s, or null
 */
export function speedBetween(prev, curr) {
  const dtMs = curr.timestamp - prev.timestamp
  if (dtMs <= 0) return null
  return haversine(prev, curr) / (dtMs / 1000)
}

/**
 * Compass bearing in degrees (0–360) from point a to point b.
 * 0° = North, 90° = East.
 *
 * @param {{ lat: number, lng: number }} a
 * @param {{ lat: number, lng: number }} b
 * @returns {number} Bearing in degrees
 */
export function bearingBetween(a, b) {
  const lat1 = toRadians(a.lat)
  const lat2 = toRadians(b.lat)
  const dLng = toRadians(b.lng - a.lng)

  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)

  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360
}
