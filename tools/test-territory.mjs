// Tests for sql/migration_reloop_v1.sql (record_room_loop).
//
// Runs against a THROWAWAY local PostGIS, never Supabase:
//   docker run -d --name geoloop-pg -e POSTGRES_PASSWORD=localtest \
//     -p 127.0.0.1:55432:5432 postgis/postgis:15-3.4
//   TEST_DATABASE_URL=postgres://postgres:localtest@127.0.0.1:55432/postgres \
//     node tools/test-territory.mjs
//
// Each run recreates a scratch database, loads sql/tests/reloop_test_schema.sql
// and the migration, then checks first loop, re-loop, re-loop past the daily
// cap, partial overlap and capture from another user.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pg from 'pg'

const url = process.env.TEST_DATABASE_URL
if (!url || /supabase|pooler/i.test(url)) {
  console.error('Set TEST_DATABASE_URL to a local throwaway PostGIS (not Supabase).')
  process.exit(2)
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

// Recreate scratch DB
const admin = new pg.Client({ connectionString: url }); await admin.connect()
await admin.query('DROP DATABASE IF EXISTS geoloop_territory_test')
await admin.query('CREATE DATABASE geoloop_territory_test')
await admin.end()
const db = new pg.Client({ connectionString: url.replace(/\/[^/?]+(\?|$)/, '/geoloop_territory_test$1') })
await db.connect()
await db.query(read('sql/tests/reloop_test_schema.sql'))
await db.query(read('sql/migration_reloop_v1.sql'))

const one = async (sql, p) => (await db.query(sql, p)).rows[0]
const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'
await db.query(`INSERT INTO profiles (id, username) VALUES ($1,'alice'),($2,'bob')`, [A, B])
const { id: room } = await one(`INSERT INTO rooms (code, name, creator_id) VALUES ('123456','test',$1) RETURNING id`, [A])
await db.query(`INSERT INTO room_members (room_id, user_id) VALUES ($1,$2),($1,$3)`, [room, A, B])

// Square loop of side `side` metres, south-west corner offset (dx, dy) metres
const ORIGIN = { lat: 12.9700, lng: 79.1500 }
const M_LAT = 1 / 111320
const M_LNG = 1 / (111320 * Math.cos(ORIGIN.lat * Math.PI / 180))
function square(side, dx = 0, dy = 0, step = 10) {
  const pts = []
  const add = (x, y) => pts.push({ lat: ORIGIN.lat + (dy + y) * M_LAT, lng: ORIGIN.lng + (dx + x) * M_LNG })
  for (let x = 0; x < side; x += step) add(x, 0)
  for (let y = 0; y < side; y += step) add(side, y)
  for (let x = side; x > 0; x -= step) add(x, side)
  for (let y = side; y >= 0; y -= step) add(0, y)
  return pts
}

let n = 0
async function run(user, points) {
  n++
  return (await one(
    `SELECT record_room_loop($1,$2,$3,now(),now(),600,$4,$5::jsonb,5,25,100,0.9,3,50,25) AS r`,
    [user, room, `test-${n}`, 400, JSON.stringify(points)]
  )).r
}
const own = async (user) => one(
  `SELECT COUNT(*)::int AS n, COALESCE(SUM(area_sqm),0) AS area, MAX(capture_count) AS cc
   FROM territories WHERE room_id=$1 AND owner_id=$2`, [room, user])
const score = async (user) => (await one(`SELECT score FROM room_members WHERE room_id=$1 AND user_id=$2`, [room, user])).score

let failures = 0
function check(name, cond, detail) {
  if (!cond) failures++
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

// 1. First loop
const r1 = await run(A, square(100))
const t1 = await own(A)
check('first loop: new territory, points = its area',
  r1.outcome === 'first' && r1.isLoop && t1.n === 1 && r1.pointsEarned === Math.round(r1.loopAreaSqm),
  `outcome=${r1.outcome} points=${r1.pointsEarned} area=${r1.loopAreaSqm}`)

// 2. Re-loop: same loop again, and a smaller loop inside it (subset)
const scoreBefore = await score(A)
const r2 = await run(A, square(100))
const r3 = await run(A, square(60, 20, 20))
const t3 = await own(A)
check('re-loop (same loop): full points, capture_count +1, no new territory',
  r2.outcome === 'reloop' && r2.pointsEarned === Math.round(r2.loopAreaSqm) && t3.n === 1,
  `outcome=${r2.outcome} points=${r2.pointsEarned}`)
check('re-loop (subset loop inside): counts as a re-loop',
  r3.outcome === 'reloop' && r3.pointsEarned > 0 && t3.cc === 2,
  `outcome=${r3.outcome} capture_count=${t3.cc}`)
check('re-loop points added to room score (area does not double)',
  (await score(A)) === scoreBefore + r2.pointsEarned + r3.pointsEarned && Math.abs(t3.area - t1.area) < 1,
  `score ${scoreBefore} -> ${await score(A)}`)

// 3. Past the daily cap (3 scored per territory per user per day)
const r4 = await run(A, square(100))
const r5 = await run(A, square(100))
const t5 = await own(A)
check('re-loop #3 still scores; #4 is capped: 0 points, capture_count still increases',
  r4.outcome === 'reloop' && r4.pointsEarned > 0 && r5.outcome === 'reloop_capped' && r5.pointsEarned === 0 && t5.cc === 4,
  `#3=${r4.outcome}/${r4.pointsEarned} #4=${r5.outcome}/${r5.pointsEarned} capture_count=${t5.cc}`)

// 4. Partial overlap: square shifted 50 m east -> union, points for new area only
const areaBefore = (await own(A)).area
const r6 = await run(A, square(100, 50, 0))
const t6 = await own(A)
check('partial overlap: one merged territory, points = newly covered area',
  r6.outcome === 'expand' && t6.n === 1
    && Math.abs(t6.area - areaBefore - r6.newAreaSqm) < 2
    && r6.pointsEarned === Math.round(r6.newAreaSqm) && r6.newAreaSqm < r6.loopAreaSqm,
  `added=${r6.newAreaSqm} of loop ${r6.loopAreaSqm}, territory ${Math.round(areaBefore)} -> ${Math.round(t6.area)} m²`)

// 5. Capture: Bob walks a loop overlapping Alice's territory
const aliceArea = (await own(A)).area
const r7 = await run(B, square(80, 120, 10))
const aliceAfter = (await own(A)).area
const log = await one(`SELECT COUNT(*)::int AS n FROM territory_ownership_log WHERE new_owner_id=$1`, [B])
check('capture from another user: Bob gets his loop, Alice shrinks, capture logged',
  r7.outcome === 'first' && r7.captures.length >= 1 && aliceAfter < aliceArea - 50 && log.n >= 1,
  `alice ${Math.round(aliceArea)} -> ${Math.round(aliceAfter)} m², captures=${r7.captures.length}`)

// 6. Idempotent retry
n--
const again = await run(A, square(100, 50, 0))
check('retrying the same local_session_id is a no-op', again.alreadySaved === true)

// 7. Open path (not a loop) never counts as a re-loop
const line = [{ lat: ORIGIN.lat + 50 * M_LAT, lng: ORIGIN.lng + 10 * M_LNG }, { lat: ORIGIN.lat + 50 * M_LAT, lng: ORIGIN.lng + 90 * M_LNG }]
const r8 = await run(A, line)
check('open path inside own territory is not a re-loop', !r8.isLoop && r8.outcome === 'expand', `outcome=${r8.outcome}`)

// 8. The daily cap resets at midnight in the cap timezone.
// 23:40 IST on 6 Dec and 00:30 IST on 7 Dec are both 6 Dec in UTC.
async function runAt(user, points, now, tz) {
  n++
  return (await one(
    `SELECT record_room_loop($1,$2,$3,now(),now(),600,$4,$5::jsonb,5,25,100,0.9,3,50,25,$6,$7::timestamptz) AS r`,
    [user, room, `test-${n}`, 400, JSON.stringify(points), tz, now]
  )).r
}
async function capScenario(user, tz, dx) {
  await db.query(`INSERT INTO profiles (id, username) VALUES ($1,$2)`, [user, tz])
  await db.query(`INSERT INTO room_members (room_id, user_id) VALUES ($1,$2)`, [room, user])
  const loop = square(100, dx, 1000)            // far from everyone else
  const lateEvening = '2026-12-06T23:40:00+05:30'
  const afterMidnight = '2026-12-07T00:30:00+05:30'
  await runAt(user, loop, lateEvening, tz)      // first loop
  for (let i = 0; i < 3; i++) await runAt(user, loop, lateEvening, tz)  // 3 scored re-loops
  return runAt(user, loop, afterMidnight, tz)
}
const ist = await capScenario('00000000-0000-0000-0000-00000000000c', 'Asia/Kolkata', 0)
const utc = await capScenario('00000000-0000-0000-0000-00000000000d', 'UTC', 500)
check('cap resets at midnight Asia/Kolkata: re-loop at 00:30 IST scores again',
  ist.outcome === 'reloop' && ist.pointsEarned > 0 && ist.reloopsScoredToday === 1,
  `outcome=${ist.outcome} scoredToday=${ist.reloopsScoredToday}`)
check('same times with UTC cutoff: still the same day, so capped',
  utc.outcome === 'reloop_capped' && utc.pointsEarned === 0,
  `outcome=${utc.outcome}`)

await db.end()
console.log(failures ? `\n${failures} FAILED` : '\nall passed')
process.exit(failures ? 1 : 0)
