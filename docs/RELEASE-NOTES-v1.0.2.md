# GeoLoop v1.0.2

Android `com.geoloop.app`, versionName 1.0.2, versionCode 3. The backend is live on Render, and the database migration `sql/migration_reloop_v1.sql` has been applied.

Builds on v1.0.1 (IEEECS-VIT/geoloop-backend#1, agarwalsuyash07-cpu/GeoLoop#2).

## App

- **Tracking now records distance and the route.** Previously the timer ran but distance stayed at 0, because GPS fixes worse than 20 m were silently dropped and a coarse first fix (from "approximate location") became the anchor.
  - Precise location is checked at run start, with a prompt or a link to settings.
  - A **"Waiting for GPS (±X m)…"** banner shows the live accuracy.
  - The accuracy gate is 35 m while starting and tightens to 20 m after 3 good fixes, and it applies to the first fix too.
- **The result screen shows the real outcome** from the server: new territory, re-loop (n/3 today), re-loop at the daily limit, expanded, or captured from rivals. It shows the real room and loop points. If the upload fails, "See summary" shows the local estimate, marked as not saved.
- **Profile distance** is shown in m/km correctly. It's stored in metres; the profile used to show metres labelled as km.
- **New app icon:** a territory hexagon with a start point, on crimson `#c0092e`. This includes the adaptive and monochrome icons, the splash screen, the favicon and a 512 px Play Store icon. The SVG sources are in `mobile/assets/brand/`, rendered by `npm run icons`.
- **No hardcoded backend URL.** The build and the app fail clearly if `EXPO_PUBLIC_API_BASE_URL` is missing. Tracking thresholds and the request timeout live in `mobile/config/appConfig.js`.

## Backend

- **Territory scoring is working again,** using the room-territory model from girinath/feature. Runs without a `roomId` (which the app sends) count in all of the user's rooms (`TRACKING_ROOMLESS_MODE`).
- **Double looping** (`record_room_loop`):
  - **Re-loop:** a closed loop at least 90% inside one of your territories scores the walked loop's area, up to 3 times per territory per day. The day resets at midnight `RELOOP_CAP_TIMEZONE` (default Asia/Kolkata). After that the loop still counts towards `capture_count` but scores 0.
  - **Partial overlap:** your territories merge, and you score only the new area.
  - **Other users' territory:** the existing capture rules.
  - Room score = owned area + re-loop points.
- `/tracking/complete` never fails because of territory errors, credits distance and loop points once per run, and treats a retried run as already saved.
- **All tunables are env vars** with validated defaults (`src/config/settings.js`, listed in `.env.example` and `docs/BUILD.md`). Room codes use `crypto.randomInt`.

## Database

`sql/migration_reloop_v1.sql` was applied on 2026-12-07, after a backup of the territory, room and tracking tables plus the `public` schema. It adds `territory_reloops` (row-level security on) and `record_room_loop` / `geoloop_build_territory_geom`, and updates `sync_room_member_scores`. It left `complete_room_tracking` and all existing rows unchanged; row counts, room scores and total area were verified as identical before and after.

## Tests

- **Territory** (`npm run test:territory`, throwaway local PostGIS): 11/11 pass. Covers first loop, re-loop of the same loop, re-loop of a subset loop, re-loop points added to room score, past the daily cap, partial overlap, capture from another user, idempotent retry, an open path not counting as a re-loop, the cap resetting at midnight IST, and the same times with a UTC cutoff staying capped.
- **Live backend** (`tools/suite.sh`): health, login and refresh, auth checks (401/403), profile and stats, room create/details/members/leaderboard, tracking, wrong password, duplicate signup and bad refresh token all return the expected statuses.
- **Live territory:** a closed 120 m loop gave `first` (16,784 points); the same loop again gave `reloop` (1/3 today, Asia/Kolkata).
- **App:** simulated GPS validation (approximate first fix rejected, real movement accepted, jitter and teleports rejected). `expo lint`: 0 errors, 12 warnings (existing unused variables and hook dependencies). Two existing lint errors (unescaped apostrophes in JSX text) were fixed after the APK build; the displayed text is unchanged.

## APK

| Check | Result |
|---|---|
| Package / version | `com.geoloop.app`, versionName 1.0.2, versionCode 3; minSdk 24, targetSdk 36 |
| Size | 84,141,431 bytes (80.2 MB) |
| Backend URL in bundle | Render URL present; `localhost:5000` absent |
| Google Maps key | `com.google.android.geo.API_KEY` meta-data present |
| Signature | `apksigner verify` passes (v2), release key SHA-1 `4D:6A:E9:7A:CD:0A:8B:C1:9E:88:BA:EA:51:F4:A8:CF:CB:5F:3E:79` |
| Icons | Launcher foreground/monochrome and splash extracted from the APK match the new icon set; splash background `#c0092e` |
| Built with | `tools/build-apk.sh` (env-driven, first attempt) |

## Known issues

- **Render free-plan cold starts** can exceed the app's 20 s request timeout. The first request after about 15 minutes idle may fail; retrying works.
- **Login coin bonus** never applies (`user_stats.coins` doesn't exist).
- **Account enumeration:** reset requests for unknown emails return 404.
- **Render auto-deploy** didn't trigger on push. Check the service's GitHub connection; deploys were triggered through the API.
