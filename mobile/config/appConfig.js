// Single source of app tunables. Colours live in constants/theme, copy in the
// screens; everything numeric that affects behaviour belongs here.

function requireEnv(name, value) {
  if (!value) {
    throw new Error(
      `${name} is not set. Add it to mobile/.env (see mobile/.env.example) and rebuild.`
    )
  }
  return value
}

// Expo inlines EXPO_PUBLIC_* at build time, so these must be referenced
// literally (no dynamic process.env[name] lookups).
export const API = {
  baseUrl: requireEnv('EXPO_PUBLIC_API_BASE_URL', process.env.EXPO_PUBLIC_API_BASE_URL)
    .replace(/\/+$/, ''),
  requestTimeoutMs: 20_000,
}

export const TRACKING = {
  // GPS subscription
  gpsTimeIntervalMs: 1000,
  gpsDistanceIntervalM: 0,          // 0 = let the validation pipeline decide

  // Accuracy gate. A run starts with the looser gate so the first fix arrives
  // quickly, and switches to the strict gate once `goodFixesToTighten`
  // consecutive fixes are at or under the strict value.
  startAccuracyM: 35,
  strictAccuracyM: 20,
  goodFixesToTighten: 3,

  // Point validation
  maxSpeedMs: 6.94,                 // 25 km/h; faster implied speed = bad fix
  minDistanceM: 3,                  // floor; effective floor is max(this, fix accuracy)

  // Auto-pause / auto-resume
  autoPauseSpeedMs: 0.5,
  autoResumeSpeedMs: 0.8,
  autoPauseCount: 3,
  autoResumeCount: 2,

  // Pace
  paceWindowSize: 10,
  paceMinDistanceM: 5,

  // Points shown on the result screen
  loopPointsPerMetres: 100,
}

// Rejected GPS readings are logged in development builds only.
export function devLog(...args) {
  if (__DEV__) console.log('[tracking]', ...args)
}
