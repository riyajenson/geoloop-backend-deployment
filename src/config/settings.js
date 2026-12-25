import dotenv from 'dotenv'
dotenv.config({ quiet: true })

// All behaviour tunables in one place. Each reads an env var and falls back to
// the default shown; invalid values stop the server at startup.
// Documented in .env.example and docs/BUILD.md.

function num(name, fallback, { min = -Infinity, max = Infinity, integer = false } = {}) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(
      `Invalid ${name}=${JSON.stringify(raw)}: expected ${integer ? 'an integer' : 'a number'}` +
      ` between ${min} and ${max}`
    )
  }
  return value
}

const int = (name, fallback, opts = {}) => num(name, fallback, { ...opts, integer: true })

function timeZone(name, fallback) {
  const value = process.env[name] || fallback
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
  } catch {
    throw new Error(`Invalid ${name}=${JSON.stringify(value)}: expected an IANA timezone such as Asia/Kolkata`)
  }
  return value
}

function oneOf(name, fallback, allowed) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  if (!allowed.includes(raw)) {
    throw new Error(`Invalid ${name}=${JSON.stringify(raw)}: expected one of ${allowed.join(', ')}`)
  }
  return raw
}

export const settings = Object.freeze({
  otp: Object.freeze({
    length: int('OTP_LENGTH', 4, { min: 4, max: 8 }),
    expiryMinutes: int('OTP_EXPIRY_MINUTES', 5, { min: 1, max: 60 }),
    maxAttempts: int('OTP_MAX_ATTEMPTS', 5, { min: 1, max: 20 }),
    cooldownSeconds: int('OTP_COOLDOWN_SECONDS', 60, { min: 0, max: 3600 }),
    rateWindowMinutes: int('OTP_RATE_WINDOW_MINUTES', 15, { min: 1, max: 1440 }),
    maxRequestsPerWindow: int('OTP_MAX_REQUESTS_PER_WINDOW', 5, { min: 1, max: 100 }),
    bcryptRounds: int('BCRYPT_ROUNDS', 10, { min: 8, max: 14 }),
  }),

  signup: Object.freeze({
    sessionExpiryMinutes: int('SIGNUP_SESSION_EXPIRY_MINUTES', 10, { min: 1, max: 120 }),
  }),

  passwordReset: Object.freeze({
    expiryMinutes: int('PASSWORD_RESET_EXPIRY_MINUTES', 15, { min: 1, max: 120 }),
    maxAttempts: int('PASSWORD_RESET_MAX_ATTEMPTS', 5, { min: 1, max: 20 }),
  }),

  googleAuth: Object.freeze({
    // Accepted ID token audiences. The Android app requests tokens for the web
    // client ID, so that one is required; the Android ID is optional.
    clientIds: Object.freeze(
      [process.env.GOOGLE_WEB_CLIENT_ID, process.env.GOOGLE_ANDROID_CLIENT_ID]
        .map((id) => id?.trim())
        .filter(Boolean)
    ),
    rateWindowMinutes: int('GOOGLE_AUTH_RATE_WINDOW_MINUTES', 15, { min: 1, max: 1440 }),
    // Sign-ins per Google account per window
    maxPerAccount: int('GOOGLE_AUTH_MAX_PER_ACCOUNT', 10, { min: 1, max: 1000 }),
    // Rejected tokens per IP per window. Only failures count, so many people
    // signing in from one campus network don't lock each other out.
    maxFailuresPerIp: int('GOOGLE_AUTH_MAX_FAILURES_PER_IP', 50, { min: 1, max: 10000 }),
  }),

  email: Object.freeze({
    timeoutMs: int('EMAIL_TIMEOUT_MS', 15000, { min: 1000, max: 120000 }),
  }),

  coins: Object.freeze({
    loginBonus: int('LOGIN_BONUS_COINS', 10, { min: 0 }),
  }),

  rooms: Object.freeze({
    maxRoomsPerUser: int('MAX_ROOMS_PER_USER', 5, { min: 1, max: 100 }),
    maxMembers: int('MAX_ROOM_MEMBERS', 20, { min: 2, max: 1000 }),
    codeLength: int('ROOM_CODE_LENGTH', 6, { min: 4, max: 10 }),
  }),

  territory: Object.freeze({
    // Buffer (metres) around the walked path when it becomes a polygon
    bufferMetres: num('TERRITORY_BUFFER_METRES', 5, { min: 1, max: 100 }),
    // A path is a closed loop when its end is within this distance of its
    // start and it is at least loopMinDistanceMetres long
    loopCloseMetres: num('LOOP_CLOSE_METRES', 25, { min: 1, max: 500 }),
    loopMinDistanceMetres: num('LOOP_MIN_DISTANCE_METRES', 100, { min: 0 }),
    // Capturing: overlap needed to take ground from another user, and the
    // smallest remainder kept as a territory
    captureMinOverlapSqm: num('CAPTURE_MIN_OVERLAP_SQM', 50, { min: 0 }),
    minTerritorySqm: num('MIN_TERRITORY_SQM', 25, { min: 0 }),
    // Re-loops: a closed loop at least this fraction inside one of your
    // territories counts as walking it again (full points, capped per day)
    reloopOverlapRatio: num('RELOOP_OVERLAP_RATIO', 0.9, { min: 0.5, max: 1 }),
    reloopDailyCap: int('RELOOP_DAILY_CAP', 3, { min: 0 }),
    // The daily cap resets at midnight in this IANA timezone
    reloopCapTimezone: timeZone('RELOOP_CAP_TIMEZONE', 'Asia/Kolkata'),
  }),

  // Profile loop points (user_stats.loop_points)
  loopPoints: Object.freeze({
    perMetre: num('LOOP_POINTS_PER_METRE', 0.1, { min: 0 }),
    loopBonus: int('LOOP_BONUS_POINTS', 50, { min: 0 }),
  }),

  tracking: Object.freeze({
    // What to do with a run that has no roomId (the app doesn't send one):
    // 'all_rooms' scores it in every room you're in; 'none' saves the run only
    roomlessMode: oneOf('TRACKING_ROOMLESS_MODE', 'all_rooms', ['all_rooms', 'none']),
  }),
})
