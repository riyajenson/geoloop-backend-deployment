# GeoLoop v1.0.1

Android `com.geoloop.app`, versionName 1.0.1, versionCode 2, minSdk 24, targetSdk 36. The backend is live on Render.

Related PRs:
- Backend fixes: IEEECS-VIT/geoloop-backend#1
- App crash fix: agarwalsuyash07-cpu/GeoLoop#2

## Fixed: backend

- **Email delivery on Render.** New `EMAIL_TRANSPORT=smtp|brevo` switch. Brevo uses its HTTPS API, because Render's free plan blocks SMTP. Gmail SMTP now forces IPv4 with a timeout and keeps certificate checks on. Failures return a generic `502 EMAIL_SEND_FAILED`, and OTPs and keys are never logged.
- **Password reset was broken on every request** (500). It used `otp_codes` columns that don't exist. Fixed. Codes now also come from `crypto.randomInt`, are rate-limited, allow at most 5 wrong guesses, and only the newest code is valid. Reset emails go through the same email service.
- **`POST /auth/refresh`** added, matching what the app already called. Bad tokens get 401.
- **Room privacy:** room details, members and leaderboard now require auth and room membership.
- **Tracking:** `duration_seconds` support. Missing NOT NULL fields fall back to sensible values instead of returning 500. Territory errors never fail the request.
- **Server:** `GET /health`, JSON 404, a global error handler, binding to `0.0.0.0`. Login routes are at `/auth/*`, which is what the app calls; the old `/api/auth/*` paths are gone.
- Removed the mock email transport and the `DEV_NOTE` response field from the deployment repo.

## Fixed: app

- **Crash when opening Live Tracking on Android** (`NoSuchKeyException: pitch` in `MapView.cameraPositionFromMap`). Fixed by adding `pitch: 0` to `initialCamera`.
- Release build reads the backend URL, the Supabase keys and the Google Maps key from env at build time.

## Test results

### Backend: local and live (Render)

| Test | Local | Live |
|---|---|---|
| `GET /health` | ✅ | ✅ |
| Signup: init → OTP email (Brevo) → complete | ✅ | ✅ |
| Login; refresh; bad refresh → 401 | ✅ | ✅ |
| Protected routes with and without a token (200 / 401); another user's profile → 403 | ✅ | ✅ |
| Profile, stats, stats increment | ✅ | ✅ |
| Room create, details, members, leaderboard; non-member → 403; join by code | ✅ | ✅ |
| `/tracking/complete` → 201 | ✅ | ✅ |
| Password reset (wrong code rejected, right code works once, old password rejected) | ✅ | ✅ |
| Wrong password ×5 → 401; duplicate signup → 400 | ✅ | ✅ |
| No OTPs, tokens or keys in the logs | ✅ | ✅ |

### APK

| Check | Result |
|---|---|
| Bundle points at the Render URL, with no localhost | ✅ |
| Maps key meta-data in the manifest | ✅ |
| `apksigner verify` (v2, release key) | ✅ |
| Emulator (Android 35, Play Services): installs, launches, login screen renders, no crash | ✅ |
| Phone: v1.0.0 crashed on Live Tracking; root cause found and fixed in v1.0.1 | ✅ |
| Phone: full manual run of v1.0.1 (signup, rooms, tracking, reopen) | ⏳ pending |

## Known issues

- **Cold starts:** on Render's free plan, the first request after about 15 minutes idle can take longer than the app's 20 s timeout. Signup then shows "Can't reach the server" even though the OTP email arrives; retrying works. Fix with a paid instance or an external `/health` ping.
- **Territory processing is not wired up** (see `docs/BUILD.md` → Known TODOs). Runs are saved with 0 territory.
- **Login coin bonus never applies** (`user_stats.coins` is missing).
- **Account enumeration:** reset requests for unknown emails return 404.
- **Emulator behind TLS-scanning antivirus:** API calls fail with "Network request failed". This is an environment issue only (see `docs/BUILD.md`).
