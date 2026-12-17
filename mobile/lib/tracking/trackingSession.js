import { start as startSensors, stop as stopSensors } from './sensors.js'
import { validatePoint } from './validate.js'
import { createKalmanFilter } from './kalman.js'
import { haversine, bearingBetween } from './geo.js'
import { simplifyPath } from './simplify.js'
import {
  startElevationTracking,
  stopElevationTracking,
  getElevationGain,
} from './elevation.js'
import {
  startSplitTracking,
  recordPoint,
  stopSplitTracking,
  getSplits,
} from './splits.js'
import { TRACKING, devLog } from '../../config/appConfig.js'

// ── Auto-pause / auto-resume thresholds ───────────────────────────────────────
// (thresholds live in config/appConfig.js → TRACKING)

// ── Private session state ─────────────────────────────────────────────────────
let kalman               = null
let prevAccepted         = null
let smoothedPath         = []      // [{ lat, lng }] — internal format
let distanceM            = 0
let startedAt            = null
let localSessionId       = null

// Pause state
let isPaused             = false
let isAutoPaused         = false
let pausedAt             = null
let totalPausedMs        = 0

// Motion metrics
let heading              = 0
let currentSpeedMs       = 0
let currentPaceSecPerKm  = 0
let elevationGainM       = 0

// Auto-pause counters
let lowSpeedCount        = 0
let autoResumeCount      = 0

// Rolling pace buffer — each entry is { distanceM, timeMs }
let paceBuffer           = []

// Adaptive accuracy gate: loose while the run is starting, strict once GPS is good
let accuracyGateM        = TRACKING.startAccuracyM
let goodFixStreak        = 0
let hasAcceptedPoint     = false

// Callbacks
let onGpsStatusCallback  = null
let onPointCallback      = null
let onAutoPauseCallback  = null
let onAutoResumeCallback = null

// Last completed session — read by TerritoryResultScreen to avoid URL param limits
export let lastSessionResult = null

// Server's /tracking/complete response for that session (null if the upload
// failed, so the result screen falls back to the local estimate)
export let lastServerResult = null
export function setLastServerResult(result) {
  lastServerResult = result ?? null
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function createLocalSessionId() {
  return `track_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function netDurationSeconds() {
  const elapsed = Date.now() - new Date(startedAt).getTime()
  return Math.max(0, Math.round((elapsed - totalPausedMs) / 1000))
}

function buildCallback(smoothed, rawAccuracy) {
  const mapPath = smoothedPath.map(p => ({ latitude: p.lat, longitude: p.lng }))
  return {
    point: { lat: smoothed.lat, lng: smoothed.lng, accuracy: rawAccuracy },
    distanceM,
    durationSeconds: netDurationSeconds(),
    heading,
    currentPaceSecondsPerKm: currentPaceSecPerKm,
    elevationGainM,
    isPaused: false,
    smoothedPath: mapPath,
  }
}

// ── Pipeline handler ──────────────────────────────────────────────────────────

function updateAccuracyGate(accuracy) {
  if (accuracyGateM === TRACKING.strictAccuracyM) return
  if (accuracy !== null && accuracy <= TRACKING.strictAccuracyM) {
    goodFixStreak++
    if (goodFixStreak >= TRACKING.goodFixesToTighten) {
      accuracyGateM = TRACKING.strictAccuracyM
      devLog(`accuracy gate tightened to ${accuracyGateM} m`)
    }
  } else {
    goodFixStreak = 0
  }
}

function handleRawPoint(rawPoint) {
  updateAccuracyGate(rawPoint.accuracy)
  const { accepted, reason } = validatePoint(prevAccepted, rawPoint, accuracyGateM)

  // Report every reading so the UI can show "Waiting for GPS (±X m)…"
  // instead of looking frozen while fixes are being rejected.
  const waitingForAccuracy = !accepted && reason.startsWith('accuracy_gate')
  if (accepted) hasAcceptedPoint = true
  onGpsStatusCallback?.({
    accuracy: rawPoint.accuracy,
    gateM: accuracyGateM,
    accepted,
    acquiring: !hasAcceptedPoint || waitingForAccuracy,
  })

  if (!accepted) {
    devLog('rejected', reason)
    return
  }

  // Seed Kalman on very first accepted point
  if (prevAccepted === null) {
    kalman.init(rawPoint)
  }

  const smoothed = kalman.update(rawPoint)

  // Speed: prefer GPS-reported value, fall back to Haversine delta / time
  let speed = rawPoint.speed
  if (typeof speed !== 'number' || speed < 0) {
    if (prevAccepted !== null) {
      const dtMs = rawPoint.timestamp - prevAccepted.timestamp
      speed = dtMs > 0 ? haversine(prevAccepted, rawPoint) / (dtMs / 1000) : 0
    } else {
      speed = 0
    }
  }
  currentSpeedMs = speed
  prevAccepted   = rawPoint

  // ── Auto-paused: check for movement to resume ─────────────────────────────
  if (isAutoPaused) {
    if (speed >= TRACKING.autoResumeSpeedMs) {
      autoResumeCount++
      if (autoResumeCount >= TRACKING.autoResumeCount) {
        isAutoPaused    = false
        autoResumeCount = 0
        onAutoResumeCallback?.()
      }
    } else {
      autoResumeCount = 0
    }
    return  // Don't accumulate distance while auto-paused
  }

  // ── Check for auto-pause ──────────────────────────────────────────────────
  if (speed < TRACKING.autoPauseSpeedMs) {
    lowSpeedCount++
    if (lowSpeedCount >= TRACKING.autoPauseCount) {
      isAutoPaused  = true
      lowSpeedCount = 0
      onAutoPauseCallback?.()
      return
    }
  } else {
    lowSpeedCount = 0
  }

  // ── Accumulate distance and heading ───────────────────────────────────────
  let distanceDelta = 0
  if (smoothedPath.length > 0) {
    const last    = smoothedPath[smoothedPath.length - 1]
    distanceDelta = haversine(last, smoothed)
    distanceM    += distanceDelta
    heading       = bearingBetween(last, smoothed)
  }
  smoothedPath.push(smoothed)

  // Feed splits tracker (elevation comes from barometer via getElevationGain)
  recordPoint(distanceDelta, 0)

  // ── Rolling pace window ───────────────────────────────────────────────────
  const now = Date.now()
  paceBuffer.push({ distanceM, timeMs: now })
  if (paceBuffer.length > TRACKING.paceWindowSize) paceBuffer.shift()

  if (paceBuffer.length >= 2) {
    const oldest   = paceBuffer[0]
    const newest   = paceBuffer[paceBuffer.length - 1]
    const distDiff = newest.distanceM - oldest.distanceM
    const timeDiff = newest.timeMs - oldest.timeMs
    if (distDiff > TRACKING.paceMinDistanceM) {
      currentPaceSecPerKm = Math.round((timeDiff / 1000) / distDiff * 1000)
    }
  }

  // ── Elevation from barometer ──────────────────────────────────────────────
  elevationGainM = getElevationGain()

  onPointCallback?.(buildCallback(smoothed, rawPoint.accuracy))
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Begin a new tracking session.
 *
 * @param {{
 *   onGpsStatus:  function({ accuracy, gateM, accepted, acquiring }): void,
 *   onPoint:      function(payload): void,
 *   onAutoPause:  function(): void,
 *   onAutoResume: function(): void,
 *   onSplit:      function(split): void,
 * }} options
 * @returns {Promise<{ localSessionId: string, startedAt: string }>}
 */
export async function startSession({ onGpsStatus, onPoint, onAutoPause, onAutoResume, onSplit } = {}) {
  onGpsStatusCallback  = onGpsStatus  ?? null
  onPointCallback      = onPoint      ?? null
  onAutoPauseCallback  = onAutoPause  ?? null
  onAutoResumeCallback = onAutoResume ?? null

  kalman              = createKalmanFilter()
  prevAccepted        = null
  smoothedPath        = []
  distanceM           = 0
  startedAt           = new Date().toISOString()
  localSessionId      = createLocalSessionId()

  isPaused            = false
  isAutoPaused        = false
  pausedAt            = null
  totalPausedMs       = 0
  heading             = 0
  currentSpeedMs      = 0
  currentPaceSecPerKm = 0
  elevationGainM      = 0
  lowSpeedCount       = 0
  autoResumeCount     = 0
  paceBuffer          = []
  lastSessionResult   = null
  lastServerResult    = null
  accuracyGateM       = TRACKING.startAccuracyM
  goodFixStreak       = 0
  hasAcceptedPoint    = false

  startElevationTracking(({ gainM }) => { elevationGainM = gainM })
  startSplitTracking(onSplit ?? null)

  await startSensors(handleRawPoint)

  return { localSessionId, startedAt }
}

/**
 * Manually pause the session. Suspends GPS acquisition.
 */
export function pauseSession() {
  if (isPaused || !startedAt) return
  isPaused  = true
  pausedAt  = Date.now()
  stopSensors()
}

/**
 * Resume a manually paused session. Restarts GPS acquisition.
 * @returns {Promise<void>}
 */
export async function resumeSession() {
  if (!isPaused || !startedAt) return
  if (pausedAt !== null) {
    totalPausedMs += Date.now() - pausedAt
    pausedAt       = null
  }
  isPaused = false
  await startSensors(handleRawPoint)
}

/**
 * Return a live snapshot of all session metrics (for HUD polling).
 */
export function getSessionState() {
  return {
    distanceM,
    durationSeconds:         netDurationSeconds(),
    heading,
    currentSpeedMs,
    currentPaceSecondsPerKm: currentPaceSecPerKm,
    elevationGainM,
    isPaused:                isPaused || isAutoPaused,
    isManuallyPaused:        isPaused,
    isAutoPaused,
  }
}

/**
 * End the session. Stops all sensors and returns the full summary.
 * The result is also stored in `lastSessionResult` for TerritoryResultScreen.
 */
export function stopSession() {
  stopSensors()
  stopElevationTracking()
  stopSplitTracking()

  if (isPaused && pausedAt !== null) {
    totalPausedMs += Date.now() - pausedAt
    pausedAt       = null
  }
  isPaused     = false
  isAutoPaused = false

  const endedAt         = new Date().toISOString()
  const elapsed         = new Date(endedAt) - new Date(startedAt)
  const durationSeconds = Math.max(0, Math.round((elapsed - totalPausedMs) / 1000))

  const completedSplits = getSplits()
  const avgPaceSecPerKm = distanceM > 0
    ? Math.round(durationSeconds / distanceM * 1000)
    : 0

  const simplifiedPoints = simplifyPath(smoothedPath.slice())
  const mapPath          = smoothedPath.map(p => ({ latitude: p.lat, longitude: p.lng }))

  const result = {
    localSessionId,
    startedAt,
    endedAt,
    durationSeconds,
    distanceMetres:      distanceM,
    points:              simplifiedPoints,   // simplified { lat, lng }[], for upload
    elevationGainMetres: Math.round(elevationGainM * 100) / 100,
    splits:              completedSplits,
    avgPaceSecondsPerKm: avgPaceSecPerKm,
    smoothedPath:        mapPath,            // full { latitude, longitude }[], for display
    loopPointsEarned:    Math.floor(distanceM / TRACKING.loopPointsPerMetres),
  }

  lastSessionResult = result
  return result
}
