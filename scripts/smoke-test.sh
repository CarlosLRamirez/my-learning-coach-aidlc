#!/usr/bin/env bash
# Smoke test after each deploy (NFR9.1): under 2 minutes, never signs in and never writes data.
# Each check is retried up to 3 times, 10 s apart, to give the CDN invalidation time.
# Usage: scripts/smoke-test.sh https://<app-address> [<function-version>]
# U3: with a function version (deploy-app.sh passes the one it just published), GET /api/health
# must answer that version, because the 401 of a protected route comes from the authorizer and
# never proves which function version is live.
set -euo pipefail

SITE_URL="${1:?usage: smoke-test.sh <site-url> [<function-version>]}"
SITE_URL="${SITE_URL%/}"
EXPECTED_VERSION="${2:-}"
ATTEMPTS=3
WAIT_SECONDS=10
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

# fetch <path> [<method>]: writes headers and body to $WORK_DIR and prints the HTTP status.
fetch() {
  curl --silent --show-error --max-time 10 --proto '=https' --request "${2:-GET}" \
    --dump-header "$WORK_DIR/headers" --output "$WORK_DIR/body" \
    --write-out '%{http_code}' "$SITE_URL$1"
}

has_header() { grep -qi "^$1:" "$WORK_DIR/headers"; }
is_json() { grep -qi '^content-type: *application/json' "$WORK_DIR/headers"; }
is_index_html() { grep -q '<div id="root">' "$WORK_DIR/body"; }

check_site() {
  [ "$(fetch /)" = "200" ] && has_header strict-transport-security &&
    has_header x-content-type-options && has_header content-security-policy &&
    has_header referrer-policy
}

check_health() {
  [ "$(fetch /api/health)" = "200" ] && grep -q '"status":"ok"' "$WORK_DIR/body"
}

check_protected_route() {
  [ "$(fetch /api/sessions/active)" = "401" ] && is_json && ! is_index_html
}

# U2: the new routes exist and are protected (NFR1.13).
check_u2_route_protected() {
  [ "$(fetch /api/waitlist)" = "401" ] && is_json && ! is_index_html
}

# U3 (pending item 3): the function that answers is the version just published.
check_health_version() {
  [ "$(fetch /api/health)" = "200" ] && grep -q "\"version\":\"$EXPECTED_VERSION\"" "$WORK_DIR/body"
}

# U3 (pending item 5): the phase sound is the real file, not an index.html fallback.
check_phase_sound() {
  [ "$(fetch /sounds/phase.ogg)" = "200" ] && grep -qi '^content-type: *audio/ogg' "$WORK_DIR/headers"
}

# U3: the autosave route is protected; without a token it answers 401 JSON and writes nothing.
check_autosave_protected() {
  [ "$(fetch /api/sessions/x PATCH)" = "401" ] && is_json && ! is_index_html
}

# U4 (cicd-pipeline.md): the 3 new routes exist and are protected; without a token the authorizer
# answers 401 JSON, so nothing is read or written. The discard route is the one U3 missed.
check_progress_protected() {
  [ "$(fetch "/api/progress?today=$(date -u +%F)")" = "401" ] && is_json && ! is_index_html
}

check_discard_protected() {
  [ "$(fetch /api/sessions/x/discard POST)" = "401" ] && is_json && ! is_index_html
}

check_goal_by_id_protected() {
  [ "$(fetch /api/goals/x)" = "401" ] && is_json && ! is_index_html
}

check_spa_route() {
  [ "$(fetch /sesion)" = "200" ] && is_index_html
}

check_api_not_found() {
  [ "$(fetch /api/does-not-exist)" = "404" ] && is_json && ! is_index_html
}

run_check() {
  local name="$1" description="$2"
  for attempt in $(seq 1 "$ATTEMPTS"); do
    if "$name"; then
      echo "ok   - $description"
      return 0
    fi
    echo "wait - $description (attempt $attempt of $ATTEMPTS failed)"
    [ "$attempt" -lt "$ATTEMPTS" ] && sleep "$WAIT_SECONDS"
  done
  echo "FAIL - $description"
  return 1
}

failures=0
run_check check_site "the site answers 200 over HTTPS with the security headers" || failures=$((failures + 1))
run_check check_health "GET /api/health answers 200 {\"status\":\"ok\"} through the CDN" || failures=$((failures + 1))
run_check check_protected_route "a protected route without token answers 401 JSON, not index.html" || failures=$((failures + 1))
run_check check_u2_route_protected "GET /api/waitlist without token answers 401 JSON (U2 routes deployed)" || failures=$((failures + 1))
if [ -n "$EXPECTED_VERSION" ]; then
  run_check check_health_version "GET /api/health answers the published version $EXPECTED_VERSION (U3)" || failures=$((failures + 1))
fi
run_check check_phase_sound "GET /sounds/phase.ogg answers 200 with Content-Type audio/ogg (U3)" || failures=$((failures + 1))
run_check check_autosave_protected "PATCH /api/sessions/x without token answers 401 JSON (U3)" || failures=$((failures + 1))
run_check check_progress_protected "GET /api/progress without token answers 401 JSON (U4)" || failures=$((failures + 1))
run_check check_discard_protected "POST /api/sessions/x/discard without token answers 401 JSON (U3 route, declared in U4)" || failures=$((failures + 1))
run_check check_goal_by_id_protected "GET /api/goals/x without token answers 401 JSON (U4)" || failures=$((failures + 1))
run_check check_spa_route "an SPA route (/sesion) answers 200 with index.html" || failures=$((failures + 1))
run_check check_api_not_found "an unknown API route answers 404 JSON, not index.html" || failures=$((failures + 1))

if [ "$failures" -gt 0 ]; then
  echo "Smoke test failed: $failures check(s)."
  exit 1
fi
echo "Smoke test passed."
