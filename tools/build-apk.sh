#!/usr/bin/env bash
# Build a signed release APK of the GeoLoop mobile app.
#
# Runs `expo prebuild --clean`, wires the release keystore into the generated
# android/app/build.gradle, and runs `gradlew assembleRelease` (retrying up to
# 3 times on network errors). See docs/BUILD.md for prerequisites.
#
# Required env vars:
#   GEOLOOP_KEYSTORE            path to the release keystore (.jks)
#   GEOLOOP_KEYSTORE_PASSWORD   store/key password (PKCS12: same for both)
#   GOOGLE_MAPS_ANDROID_API_KEY Maps SDK for Android key
#   ANDROID_HOME                Android SDK root
#   JAVA_HOME                   JDK 17
# Optional:
#   GEOLOOP_APP_DIR             app directory (default: <repo>/mobile)
#   GEOLOOP_KEY_ALIAS           key alias (default: geoloop)
#   GEOLOOP_BUILD_LOG           gradle log file (default: <app>/gradle-build.log)
#   GEOLOOP_WINDOWS_TRUSTSTORE  set to 1 on Windows behind TLS-scanning
#                               antivirus so Java/Gradle trust the Windows store
#
# The app's mobile/.env must define EXPO_PUBLIC_API_BASE_URL,
# EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (see .env.example).

set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${GEOLOOP_APP_DIR:-$REPO_ROOT/mobile}"
KEY_ALIAS="${GEOLOOP_KEY_ALIAS:-geoloop}"
LOG="${GEOLOOP_BUILD_LOG:-$APP_DIR/gradle-build.log}"

for v in GEOLOOP_KEYSTORE GEOLOOP_KEYSTORE_PASSWORD GOOGLE_MAPS_ANDROID_API_KEY ANDROID_HOME JAVA_HOME; do
  if [ -z "${!v:-}" ]; then echo "Missing required env var: $v" >&2; exit 1; fi
done
[ -f "$GEOLOOP_KEYSTORE" ] || { echo "Keystore not found: $GEOLOOP_KEYSTORE" >&2; exit 1; }
[ -f "$APP_DIR/.env" ] || { echo "Missing $APP_DIR/.env (copy .env.example)" >&2; exit 1; }

export PATH="$JAVA_HOME/bin:$PATH" CI=1 GEOLOOP_KEY_ALIAS="$KEY_ALIAS"
if [ "${GEOLOOP_WINDOWS_TRUSTSTORE:-0}" = "1" ]; then
  export JAVA_TOOL_OPTIONS="-Djavax.net.ssl.trustStoreType=Windows-ROOT"
  export NODE_OPTIONS="--use-system-ca"
fi

cd "$APP_DIR" || exit 1
[ -d node_modules ] || npm ci || exit 1

echo "== expo prebuild"
npx expo prebuild --platform android --clean --no-install || { echo "prebuild failed" >&2; exit 1; }

cd android || exit 1

echo "== wiring release signing"
node - <<'JS'
const fs = require('fs')
const p = 'app/build.gradle'
let s = fs.readFileSync(p, 'utf8')
s = s.replace(
  /signingConfigs \{\n(\s*)debug \{/,
  `signingConfigs {
$1release {
$1    storeFile file(System.getenv('GEOLOOP_KEYSTORE'))
$1    storePassword System.getenv('GEOLOOP_KEYSTORE_PASSWORD')
$1    keyAlias System.getenv('GEOLOOP_KEY_ALIAS')
$1    keyPassword System.getenv('GEOLOOP_KEYSTORE_PASSWORD')
$1}
$1debug {`
)
const i = s.indexOf('buildTypes {')
const j = s.indexOf('release {', i)
const k = s.indexOf('signingConfig signingConfigs.debug', j)
if (i < 0 || j < 0 || k < 0) { console.error('could not find release buildType'); process.exit(1) }
s = s.slice(0, k) + 'signingConfig signingConfigs.release' + s.slice(k + 'signingConfig signingConfigs.debug'.length)
fs.writeFileSync(p, s)
JS
grep -q "signingConfig signingConfigs.release" app/build.gradle || { echo "signing not wired" >&2; exit 1; }

# Forward slashes: backslashes are escapes in .properties files
echo "sdk.dir=$(echo "$ANDROID_HOME" | sed 's#\\#/#g')" > local.properties
if [ "${GEOLOOP_WINDOWS_TRUSTSTORE:-0}" = "1" ]; then
  echo 'org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m -Djavax.net.ssl.trustStoreType=Windows-ROOT' >> gradle.properties
fi

GRADLEW=./gradlew; [ -f gradlew.bat ] && [ "${OS:-}" = "Windows_NT" ] && GRADLEW=./gradlew.bat
for n in 1 2 3; do
  echo "== gradle assembleRelease (attempt $n)"
  if $GRADLEW assembleRelease > "$LOG" 2>&1; then
    echo "BUILD SUCCESSFUL: $APP_DIR/android/app/build/outputs/apk/release/app-release.apk"
    exit 0
  fi
  grep -qE "Could not (GET|resolve)|No route to host|UnknownHost|timed out|socket exception" "$LOG" || break
done
echo "BUILD FAILED (see $LOG)" >&2
grep -n -A10 "What went wrong" "$LOG" | head -25 >&2
exit 1
