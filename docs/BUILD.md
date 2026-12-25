# Building and deploying GeoLoop

This repo has the backend (`src/`, `sql/`) and the mobile app (`mobile/`, Expo SDK 54 / React Native 0.81).

## Prerequisites

| Tool | Version |
|---|---|
| Node.js | 20 or newer (24 tested) |
| JDK | 17 (Temurin 17 tested) |
| Android SDK | platform `android-36`, `build-tools;36.0.0`, `platform-tools`, `ndk;27.1.12297006` |

Install the Android pieces with the command-line tools:

```sh
sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006"
```

## Environment variables

### Backend (`.env` in the repo root; see `.env.example`)

| Variable | Notes |
|---|---|
| `PORT` | Leave unset on Render (it sets its own) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | From Supabase → Project Settings → API. The service-role key is server-only. |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Firebase service account. Keep the `\n` escapes in the private key. |
| `GOOGLE_WEB_CLIENT_ID` | Web client ID for [Google sign-in](#google-sign-in). Unset: `POST /auth/google` returns 503 and everything else works. |
| `GOOGLE_ANDROID_CLIENT_ID` | Optional second accepted audience. Not needed by our app. |
| `EMAIL_TRANSPORT` | `smtp` (Gmail, default) or `brevo` (HTTPS API) |
| `EMAIL_USER`, `EMAIL_PASS` | Gmail address and a Gmail **app password** (used by `smtp`) |
| `BREVO_API_KEY` | Brevo API key (used by `brevo`). Turn off Brevo's "authorised IPs" blocking, because Render has no fixed outbound IP. |
| `EMAIL_FROM` | Sender address. For `brevo` it must be a sender verified in Brevo. Avoid `@yahoo.com` senders: Yahoo's DMARC policy makes them bounce. |

### Mobile app (`mobile/.env`; see `mobile/.env.example`)

| Variable | Notes |
|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | Backend URL, built into the APK. If unset, the app falls back to `localhost:5000`. |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Public anon key only |
| `GOOGLE_MAPS_ANDROID_API_KEY` | Read by `mobile/app.config.js` at prebuild time and written into the AndroidManifest |

### Build script (`tools/build-apk.sh`)

| Variable | Notes |
|---|---|
| `GEOLOOP_KEYSTORE`, `GEOLOOP_KEYSTORE_PASSWORD` | Release keystore and its password. Keep both out of git. |
| `GEOLOOP_KEY_ALIAS` | Default `geoloop` |
| `ANDROID_HOME`, `JAVA_HOME` | SDK root and JDK 17 |
| `GEOLOOP_WINDOWS_TRUSTSTORE=1` | See [Antivirus HTTPS scanning](#antivirus-https-scanning) |

## Supabase

Run these in the Supabase SQL editor, in this order:

1. `sql/route_sessions.sql`
2. `sql/route_points.sql`
3. The room-territory schema (`territories`, `tracking_sessions`, `territory_ownership_log`, `sync_room_member_scores`), from `girinath/feature`: `sql/territory_tables.sql`, `sql/tracking_sessions.sql`, `sql/territory_functions.sql`, `sql/migration_room_territories.sql`, `sql/mvp_room_scoped_migration.sql`, `sql/fix_territory_module.sql`. It's already applied on the live project, so these are for new databases only. Never rerun any of them after step 4: `mvp_room_scoped_migration.sql` and `fix_territory_module.sql` put back an older `sync_room_member_scores` that drops re-loop points from room scores. Also never rerun `mvp_room_scoped_migration.sql` on a database with data: it deletes every territory, ownership log row and tracking session without a `room_id`.
4. `sql/migration_reloop_v1.sql`: re-loops and own-territory merging (`record_room_loop`). It's additive and runs in one transaction.

`sql/process_route_territory.sql` is obsolete. It conflicts with the room-territory schema, so don't run it.

### Territory rules (`record_room_loop`)

Each run is scored in each room it counts for. If the app sends no `roomId`, `TRACKING_ROOMLESS_MODE=all_rooms` scores it in all of your rooms.

| Case | Result | Room points |
|---|---|---|
| First loop | New territory | Its area (m²) |
| Re-loop: a closed loop at least `RELOOP_OVERLAP_RATIO` (90%) inside one of your territories | That territory's `capture_count` goes up by 1 | The walked loop's area, for up to `RELOOP_DAILY_CAP` (3) per territory per user per day (midnight in `RELOOP_CAP_TIMEZONE`, default Asia/Kolkata). After that, 0 points (the count still goes up). |
| Partial overlap with your own territories | Merged into one territory (union) | Newly covered area only |
| Overlap with someone else's territory | Their territory shrinks, splits or is deleted (overlap ≥ `CAPTURE_MIN_OVERLAP_SQM`) | Through your own new area |

Room score = owned area (m²) + re-loop points. Territory errors never fail `/tracking/complete`.

Tests run against a throwaway local PostGIS, never Supabase:

```sh
docker run -d --name geoloop-pg -e POSTGRES_PASSWORD=localtest -p 127.0.0.1:55432:5432 postgis/postgis:15-3.4
TEST_DATABASE_URL=postgres://postgres:localtest@127.0.0.1:55432/postgres npm run test:territory
```

## Backend tunables

All optional. The defaults live in `src/config/settings.js` and are listed in `.env.example`, and invalid values stop the server at startup. They cover Google sign-in rate limits, OTP length/expiry/attempts/rate limits, signup and password-reset expiry, the email timeout, the login coin bonus, room limits and code length, territory buffer and loop detection, capture thresholds, re-loop ratio and daily cap, profile loop points, and `TRACKING_ROOMLESS_MODE`. Keep `OTP_LENGTH=4`, because the app's OTP screens expect 4 digits.

## App tunables

`mobile/config/appConfig.js` holds the tracking thresholds (start/strict GPS accuracy gate, speed and distance filters, auto-pause), the request timeout and the result-screen points rate. The app has no default backend URL: prebuild and startup fail if `EXPO_PUBLIC_API_BASE_URL` is unset.

## Render (backend)

- Web service from this repo. Build: `npm install`. Start: `npm start`. Health check: `GET /health`.
- **Free plan: set `EMAIL_TRANSPORT=brevo`.** Render's free plan blocks outbound SMTP.
- The free plan also sleeps after about 15 minutes idle. The first request afterwards can take 30–60 s, which is longer than the app's 20 s request timeout. Use a paid instance or an external `/health` ping for production.
- If a push doesn't trigger a deploy, check the service's GitHub connection, or trigger a deploy manually.

## Google sign-in

`POST /auth/google` with `{ "id_token": "<Google ID token>" }` returns the same `{ success, user, session }` as `/auth/login`, so `/auth/refresh` works the same way.

1. The backend checks the token's signature, audience (`GOOGLE_WEB_CLIENT_ID`), issuer, expiry and `email_verified`.
2. Supabase `signInWithIdToken` creates the user, or links to the account with the same verified email.
3. On a first sign-in, a profile is created with a username made from the Google name (`riya_jenson`, then `riya_jenson2`). Users can change it with `PUT /profile/:id`. `POST /auth/social-complete` only creates a missing profile; it never renames an existing one.

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | No `id_token` |
| 401 | `INVALID_GOOGLE_TOKEN` | Bad signature, wrong audience or issuer, or expired |
| 401 | `GOOGLE_EMAIL_NOT_VERIFIED` | Google hasn't verified the email |
| 429 | `RATE_LIMIT` | More than `GOOGLE_AUTH_MAX_PER_ACCOUNT` sign-ins per account, or `GOOGLE_AUTH_MAX_FAILURES_PER_IP` rejected tokens per IP, in the window |
| 503 | `GOOGLE_AUTH_NOT_CONFIGURED` | `GOOGLE_WEB_CLIENT_ID` is unset |

The same **web** client ID goes in three places: the backend env, the Supabase Google provider, and the app. The client secret goes in Supabase only. The Google Cloud project also needs an **Android** client for package `com.geoloop.app` and the release SHA-1 (below), or sign-in fails on the phone with `DEVELOPER_ERROR`.

Tests need no network or database: `npm run test:google-auth`.

## Google Maps key

The app uses `react-native-maps` with Google as the provider, so Android needs a Maps SDK for Android key.

1. Google Cloud Console → enable **Maps SDK for Android** → create an API key.
2. Restrict it: **Android apps**, package `com.geoloop.app`, plus the SHA-1 of your release keystore:
   ```sh
   keytool -list -v -keystore "$GEOLOOP_KEYSTORE" -alias geoloop | grep SHA1
   ```
   (v1.0.1 release key SHA-1: `4D:6A:E9:7A:CD:0A:8B:C1:9E:88:BA:EA:51:F4:A8:CF:CB:5F:3E:79`)
3. API restrictions: Maps SDK for Android only.

Any APK contains the key in plain text, so the restriction is what protects it.

## App icons

The SVG sources in `mobile/assets/brand/` are the single source of truth: `icon.svg`, `adaptive-foreground.svg` and `adaptive-monochrome.svg`. After changing one, run `npm run icons` to re-render the PNGs in `mobile/assets/`. That produces the icon, adaptive foreground and monochrome, splash, favicon and `play-store-512.png`. The adaptive-icon and splash background colour is `#c0092e` (set in `mobile/app.json`).

## Building the release APK

Create a keystore once and keep it out of the repo. Back it up: without it you can't ship updates.

```sh
keytool -genkeypair -storetype PKCS12 -keystore geoloop-release.jks -alias geoloop \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=GeoLoop, O=GeoLoop, C=IN"
```

Then:

```sh
cp mobile/.env.example mobile/.env   # fill in real values
export GEOLOOP_KEYSTORE=/path/to/geoloop-release.jks
export GEOLOOP_KEYSTORE_PASSWORD=...           # from your password manager
export GOOGLE_MAPS_ANDROID_API_KEY=...
export ANDROID_HOME=... JAVA_HOME=...
tools/build-apk.sh
```

The APK is written to `mobile/android/app/build/outputs/apk/release/app-release.apk`. `android/` is generated by prebuild and is gitignored. Bump `expo.version` and `expo.android.versionCode` in `mobile/app.json` for every release.

### Verifying the APK

```sh
APK=mobile/android/app/build/outputs/apk/release/app-release.apk
BT=$ANDROID_HOME/build-tools/36.0.0
# 1. the backend URL is built in, and localhost isn't
unzip -p "$APK" assets/index.android.bundle | grep -ac "your-backend.onrender.com"
unzip -p "$APK" assets/index.android.bundle | grep -ac "localhost:5000"     # expect 0
# 2. package, versionCode, SDK levels
$BT/aapt dump badging "$APK" | grep -E "^package:|sdkVersion|targetSdkVersion"
# 3. the Maps key meta-data is present
$BT/aapt dump xmltree "$APK" AndroidManifest.xml | grep -c com.google.android.geo.API_KEY
# 4. signature
$BT/apksigner verify --print-certs "$APK"
```

## Backend smoke test

`tools/suite.sh` runs the main API flows against a deployed backend. It needs an existing account and masks tokens and emails in its output.

```sh
GEOLOOP_BASE_URL=https://your-backend.onrender.com \
GEOLOOP_TEST_EMAIL=you+test@example.com \
GEOLOOP_TEST_PASSWORD='...' \
tools/suite.sh
```

Each step prints its HTTP status. Expect 200/201 for authenticated calls, 401 without a token, 403 for another user's profile, and 400/401 for the bad-input checks at the end.

## Antivirus HTTPS scanning

Antivirus that intercepts TLS (for example Norton Web/Mail Shield) re-signs HTTPS and SMTP with its own root certificate. That breaks things in a few ways:

- Gmail SMTP from Node: `unable to verify the first certificate`
- `sdkmanager` and Gradle downloads: set `GEOLOOP_WINDOWS_TRUSTSTORE=1` so Java trusts the Windows certificate store
- The Android emulator's network: the app shows "Network request failed", because Android doesn't trust the antivirus root. Real phones on other networks aren't affected.

Either turn off the antivirus's SSL/TLS scanning while developing, or add exclusions for `node.exe`, `java.exe` and `qemu-system-x86_64.exe`. Don't turn off certificate checks in code.

## Known TODOs

- **Territory needs `sql/migration_reloop_v1.sql`** on the database. Until it's applied, runs are saved and territory scoring logs an error per room (the request still succeeds).
- **Login coin bonus never applies.** `coinService` selects `user_stats.coins`, which doesn't exist on the live database (`sql/coins.sql` isn't applied). Login itself is unaffected, and friend profiles report 0 coins.
- **Account enumeration.** `POST /auth/password-reset/request` returns 404 for unknown emails. It's kept because the app may rely on it; there's a TODO in `authService.js`.
