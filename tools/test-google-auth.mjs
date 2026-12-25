// Tests for POST /auth/google, through the real Express app over HTTP.
//
//   npm run test:google-auth
//
// Needs no network, .env or database. ID tokens are signed with a local key
// that stands in for Google's, so signature, audience, issuer and expiry are
// really checked. Supabase is a small in-memory fake: it shows what our code
// does with Supabase's answers, not that Supabase itself links accounts.
import test, { before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import http from 'node:http'

const WEB_CLIENT_ID = 'test-web.apps.googleusercontent.com'
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const otherKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
const KID = 'local-test-key'

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
function idToken(claims = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'RS256', kid: KID, typ: 'JWT' })}.${b64({
    iss: 'https://accounts.google.com',
    aud: WEB_CLIENT_ID,
    sub: crypto.randomUUID(),
    email: 'riya@example.com',
    email_verified: true,
    name: 'Riya Jenson',
    iat: now - 10,
    exp: now + 3600,
    ...claims,
  })}`
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`
}

// ── Fake Supabase ────────────────────────────────────────────────────────────
let db
function resetDb() {
  db = { users: [], profiles: [], user_stats: [], refresh: new Map(), signIns: 0, stealUsername: null }
}
function addUser(email) {
  const user = { id: crypto.randomUUID(), email, aud: 'authenticated', created_at: new Date().toISOString() }
  db.users.push(user)
  return user
}
function session(user) {
  const refresh_token = crypto.randomUUID()
  db.refresh.set(refresh_token, user)
  return {
    access_token: `${b64({ alg: 'none' })}.${b64({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.x`,
    refresh_token, token_type: 'bearer', expires_in: 3600, user,
  }
}
const likeToRegex = (pattern) => new RegExp(`^${pattern
  .replace(/\\_/g, '\u0000').replace(/_/g, '.').replace(/[%*]/g, '.*').replace(/\u0000/g, '_')}$`, 'i')

function fakeSupabase(method, url, body, wantsObject) {
  if (url.pathname === '/auth/v1/token') {
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      const user = db.refresh.get(body.refresh_token)
      return user ? [200, session(user)] : [400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }]
    }
    db.signIns++
    const { email } = JSON.parse(Buffer.from(body.id_token.split('.')[1], 'base64url'))
    return [200, session(db.users.find((u) => u.email === email) || addUser(email))]
  }

  const table = url.pathname.replace('/rest/v1/', '')
  if (method === 'POST') {
    const row = Array.isArray(body) ? body[0] : body
    if (table === 'profiles') {
      if (db.stealUsername) {
        db.profiles.push({ id: crypto.randomUUID(), username: db.stealUsername, email: 'rival@example.com' })
        db.stealUsername = null
      }
      for (const column of ['id', 'username', 'email']) {
        if (db.profiles.some((p) => p[column] === row[column])) {
          return [409, { code: '23505', message: `duplicate key value violates unique constraint "profiles_${column}_key"` }]
        }
      }
    }
    db[table].push(row)
    return [201, wantsObject ? row : [row]]
  }

  if (/coins/.test(url.searchParams.get('select'))) {
    return [400, { code: '42703', message: 'column user_stats.coins does not exist' }]
  }
  let rows = db[table]
  for (const [column, filter] of url.searchParams) {
    if (filter.startsWith('eq.')) rows = rows.filter((r) => r[column] === filter.slice(3))
    if (filter.startsWith('ilike.')) rows = rows.filter((r) => likeToRegex(filter.slice(6)).test(r[column]))
  }
  if (!wantsObject) return [200, rows]
  return rows.length ? [200, rows[0]] : [406, { code: 'PGRST116', message: 'no rows', details: 'The result contains 0 rows' }]
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server.address().port
}

// ── App under test ───────────────────────────────────────────────────────────
let base
const logs = []
before(async () => {
  const supabase = http.createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const [status, json] = fakeSupabase(req.method, new URL(req.url, 'http://fake'),
      raw ? JSON.parse(raw) : null, /vnd\.pgrst\.object/.test(req.headers.accept || ''))
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json))
  })
  const spare = http.createServer()
  const port = await listen(spare)
  await new Promise((resolve) => spare.close(resolve))

  Object.assign(process.env, {
    PORT: String(port),
    SUPABASE_URL: `http://127.0.0.1:${await listen(supabase)}`,
    SUPABASE_ANON_KEY: 'test-anon',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service',
    FIREBASE_PROJECT_ID: 'test',
    FIREBASE_CLIENT_EMAIL: 'test@example.com',
    FIREBASE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    GOOGLE_WEB_CLIENT_ID: WEB_CLIENT_ID,
    GOOGLE_ANDROID_CLIENT_ID: '',
    GOOGLE_AUTH_MAX_PER_ACCOUNT: '3',
    GOOGLE_AUTH_MAX_FAILURES_PER_IP: '4',
  })
  for (const level of ['log', 'warn', 'error']) console[level] = (...args) => logs.push(args.map(String).join(' '))

  const { googleClient } = await import('../src/services/googleTokenService.js')
  googleClient.getFederatedSignonCertsAsync = async () => ({
    certs: { [KID]: publicKey.export({ type: 'spki', format: 'pem' }) },
  })
  await import('../src/server.js')
  base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 50; i++) {
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('server did not start')
})
beforeEach(resetDb)

let nextIp = 0
async function post(path, body, ip = `test-ip-${nextIp++}`) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}
const google = (token, ip) => post('/auth/google', { id_token: token }, ip)

// ── Tests ────────────────────────────────────────────────────────────────────
test('valid token, first-time user: 200, login shape, profile and stats created', async () => {
  const { status, body } = await google(idToken())
  assert.equal(status, 200)
  assert.deepEqual(Object.keys(body).sort(), ['session', 'success', 'user'])
  assert.equal(body.success, true)
  assert.deepEqual(Object.keys(body.user).sort(), ['created_at', 'email', 'id'])
  assert.ok(body.session.access_token && body.session.refresh_token)
  assert.equal(db.profiles.length, 1)
  assert.equal(db.profiles[0].id, body.user.id)
  assert.equal(db.profiles[0].username, 'riya_jenson')
  assert.equal(db.user_stats[0].user_id, body.user.id)
})

test('the session works with /auth/refresh', async () => {
  const { body } = await google(idToken())
  const refreshed = await post('/auth/refresh', { refresh_token: body.session.refresh_token })
  assert.equal(refreshed.status, 200)
  assert.equal(refreshed.body.user.id, body.user.id)
  assert.ok(refreshed.body.session.access_token)
})

test('existing email account: same user id, profile and username untouched', async () => {
  const user = addUser('riya@example.com')
  db.profiles.push({ id: user.id, username: 'RiyaRuns', email: user.email })
  db.user_stats.push({ user_id: user.id })
  const { status, body } = await google(idToken())
  assert.equal(status, 200)
  assert.equal(body.user.id, user.id)
  assert.deepEqual(db.profiles.map((p) => p.username), ['RiyaRuns'])
  assert.equal(db.user_stats.length, 1)
})

test('signing in twice creates one profile', async () => {
  const sub = 'returning-user'
  await google(idToken({ sub }))
  assert.equal((await google(idToken({ sub }))).status, 200)
  assert.equal(db.profiles.length, 1)
})

for (const [name, make] of Object.entries({
  'wrong audience': () => idToken({ aud: 'someone-else.apps.googleusercontent.com' }),
  'expired token': () => idToken({ iat: Math.floor(Date.now() / 1000) - 7200, exp: Math.floor(Date.now() / 1000) - 3600 }),
  'wrong issuer': () => idToken({ iss: 'https://evil.example.com' }),
  'forged signature': () => idToken({}, otherKey),
  'not a token': () => 'garbage',
  'unverified email': () => idToken({ email_verified: false }),
})) {
  test(`${name}: 401 and Supabase is never called`, async () => {
    const { status, body } = await google(make())
    assert.equal(status, 401)
    assert.equal(body.success, false)
    assert.equal(body.code, name === 'unverified email' ? 'GOOGLE_EMAIL_NOT_VERIFIED' : 'INVALID_GOOGLE_TOKEN')
    assert.equal(db.signIns, 0)
  })
}

test('missing or non-string id_token: 400', async () => {
  assert.equal((await post('/auth/google', {})).status, 400)
  assert.equal((await post('/auth/google', { id_token: { a: 1 } })).status, 400)
})

test('taken usernames get a number, ignoring case', async () => {
  db.profiles.push({ id: 'x', username: 'Riya_Jenson', email: 'x@example.com' })
  await google(idToken())
  await google(idToken({ email: 'riya2@example.com' }))
  assert.deepEqual(db.profiles.map((p) => p.username), ['Riya_Jenson', 'riya_jenson2', 'riya_jenson3'])
})

test('username taken between the check and the insert: tries the next one', async () => {
  db.stealUsername = 'riya_jenson'
  assert.equal((await google(idToken())).status, 200)
  assert.equal(db.profiles.at(-1).username, 'riya_jenson2')
})

test('generated usernames always fit the username rules', async () => {
  const { usernameBase, nextFreeUsername } = await import('../src/utils/usernames.js')
  const { validateUsername } = await import('../src/utils/validators.js')
  assert.equal(usernameBase('José  Núñez-Å'), 'jose_nunez_a')
  for (const name of ['रिया', '', null, 'Al', '___', '李雷']) assert.equal(usernameBase(name), 'explorer')
  const long = usernameBase('Bartholomew Montgomery Fitzgerald')
  for (const candidate of [long, nextFreeUsername(long, [long]), usernameBase('A B C')]) {
    assert.ok(validateUsername(candidate).valid, candidate)
  }
  assert.notEqual(nextFreeUsername(long, [long]), long)
})

test('rate limit per Google account', async () => {
  const sub = 'busy-account'
  for (let i = 0; i < 3; i++) assert.equal((await google(idToken({ sub }))).status, 200)
  assert.equal((await google(idToken({ sub }))).status, 429)
  assert.equal((await google(idToken({ email: 'other@example.com' }))).status, 200)
})

test('rate limit on rejected tokens per IP; successful sign-ins do not count', async () => {
  for (let i = 0; i < 6; i++) {
    assert.equal((await google(idToken({ email: `campus${i}@example.com` }), 'campus')).status, 200)
  }
  for (let i = 0; i < 4; i++) assert.equal((await google('garbage', 'attacker')).status, 401)
  assert.equal((await google('garbage', 'attacker')).status, 429)
  assert.equal((await google('garbage', 'someone-else')).status, 401)
})

test('tokens never reach the logs', async () => {
  logs.length = 0
  const tokens = [idToken(), idToken({ aud: 'wrong' }), idToken({ exp: 1, iat: 0 })]
  for (const token of tokens) await google(token)
  for (const token of tokens) {
    for (const part of token.split('.').slice(1)) assert.ok(!logs.join('\n').includes(part))
  }
  assert.ok(!logs.join('\n').includes('riya@example.com'))
})
