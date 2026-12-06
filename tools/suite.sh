#!/usr/bin/env bash
# End-to-end smoke test for the GeoLoop backend.
#
# Usage:
#   GEOLOOP_BASE_URL=https://your-backend.onrender.com \
#   GEOLOOP_TEST_EMAIL=you+test@example.com \
#   GEOLOOP_TEST_PASSWORD='...' \
#   tools/suite.sh
#
# The account must already exist (sign up through the app or
# /auth/signup-init + /auth/signup-complete). Tokens and emails are masked in
# the output. Creates one room and one tracking session for that account.
# Requires bash, curl and node.

set -u
B="${GEOLOOP_BASE_URL:?set GEOLOOP_BASE_URL}"
TE="${GEOLOOP_TEST_EMAIL:?set GEOLOOP_TEST_EMAIL}"
TP="${GEOLOOP_TEST_PASSWORD:?set GEOLOOP_TEST_PASSWORD}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

json() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);console.log(($1)??'')}catch{console.log('')}})"; }
mask() { sed -E 's/[A-Za-z0-9._%+-]+@/***@/g; s/"(access_token|refresh_token)":"[^"]*"/"\1":"<masked>"/g' | cut -c1-260; }
body() { node -e 'console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map(a=>a.split(/=(.*)/s).slice(0,2)))))' "$@"; }
r() { # method path [json-body] [auth]
  echo "== $1 $2 ${4:+(token)}"
  curl -s -w "\n[HTTP %{http_code}]\n" -X "$1" "$B$2" -H "content-type: application/json" \
    ${4:+-H "Authorization: Bearer $AT"} ${3:+-d "$3"} | mask
}

r GET /health
curl -s -X POST "$B/auth/login" -H "content-type: application/json" -d "$(body email="$TE" password="$TP")" > "$TMP/login.json"
AT=$(json 'j.session?.access_token' < "$TMP/login.json")
RT=$(json 'j.session?.refresh_token' < "$TMP/login.json")
UID_=$(json 'j.user?.id' < "$TMP/login.json")
[ -n "$AT" ] || { echo "login failed:"; mask < "$TMP/login.json"; exit 1; }
echo "== POST /auth/login: ok"

curl -s -X POST "$B/auth/refresh" -H "content-type: application/json" -d "$(body refresh_token="$RT")" > "$TMP/refresh.json"
NAT=$(json 'j.session?.access_token' < "$TMP/refresh.json")
echo "== POST /auth/refresh: $([ -n "$NAT" ] && echo ok || echo FAILED)"; [ -n "$NAT" ] && AT=$NAT

r GET "/profile/$UID_" "" 1
r GET "/profile/$UID_"
r GET /profile/00000000-0000-0000-0000-000000000000 "" 1
r GET "/stats/$UID_" "" 1
r POST /rooms/create '{"roomName":"smoke test room"}' 1
RID=$(curl -s "$B/rooms/my-rooms" -H "Authorization: Bearer $AT" | json '(j.rooms||j.data||[])[0]?.id')
r GET "/rooms/$RID" "" 1
r GET "/rooms/$RID/members" "" 1
r GET "/rooms/$RID/leaderboard" "" 1
r GET "/rooms/$RID/leaderboard"
r POST /tracking/complete "{\"localSessionId\":\"smoke-$(date +%s)\",\"startedAt\":\"2026-01-01T06:00:00Z\",\"endedAt\":\"2026-01-01T06:10:00Z\",\"durationSeconds\":600,\"distanceMetres\":420,\"points\":[{\"lat\":12.9716,\"lng\":79.1589},{\"lat\":12.9720,\"lng\":79.1595},{\"lat\":12.9725,\"lng\":79.1589},{\"lat\":12.9716,\"lng\":79.1589}]}" 1
r POST /tracking/complete '{}'
r POST /auth/login "$(body email="$TE" password="wrong-password")"
r POST /auth/signup-init "$(body email="$TE" password="$TP" username=duplicate)"
r POST /auth/refresh '{"refresh_token":"bogus"}'
