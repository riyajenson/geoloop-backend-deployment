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
    // Buffer (metres) applied to the route when turning it into a polygon
    bufferMetres: num('TERRITORY_BUFFER_METRES', 5, { min: 0, max: 100 }),
    // A route closes a loop when its end is within this distance of its start…
    loopCloseMetres: num('LOOP_CLOSE_METRES', 30, { min: 1, max: 500 }),
    // …and it is at least this long
    loopMinDistanceMetres: num('LOOP_MIN_DISTANCE_METRES', 100, { min: 0 }),
    // Points per square metre of new territory, and per metre walked
    pointsPerSqm: num('TERRITORY_POINTS_PER_SQM', 0.01, { min: 0 }),
    distancePointsPerMetre: num('DISTANCE_POINTS_PER_METRE', 0.01, { min: 0 }),
    loopBonusPoints: int('LOOP_BONUS_POINTS', 20, { min: 0 }),
    // Re-loops: a new loop at least this fraction inside one of your
    // territories counts as walking that territory again
    reloopOverlapRatio: num('RELOOP_OVERLAP_RATIO', 0.9, { min: 0.5, max: 1 }),
    reloopDailyCap: int('RELOOP_DAILY_CAP', 3, { min: 0 }),
  }),
})
