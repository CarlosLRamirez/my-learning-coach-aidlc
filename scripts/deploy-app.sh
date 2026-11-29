#!/usr/bin/env bash
# Steps 5-9 of cicd-pipeline.md, run by deploy.yml after Terraform applied:
#   5. new function version and atomic move of the `live` alias;
#   6. web upload (hashed files kept, index.html at the root and under releases/<sha>/);
#   7. release record in /mlc/release/current;
#   8. smoke test;
#   9. automatic rollback when 5, 6 or 8 fails (the job is then marked as failed).
# Usage: scripts/deploy-app.sh <sha>
# Needs: SITE_URL, WEB_BUCKET, DISTRIBUTION_ID, FUNCTION_NAME, FUNCTION_ALIAS, AWS credentials,
#        dist/api.zip and web/dist (with config.json) from the same commit.
set -euo pipefail

SHA="${1:?usage: deploy-app.sh <sha>}"
: "${SITE_URL:?}" "${WEB_BUCKET:?}" "${DISTRIBUTION_ID:?}" "${FUNCTION_NAME:?}" "${FUNCTION_ALIAS:?}"
SCRIPTS="$(dirname "$0")"

roll_back() {
  echo "::error::$1. Rolling back to the previous release."
  bash "$SCRIPTS/rollback.sh" previous || echo "::error::Rollback failed: follow infra/README.md (manual rollback)."
  exit 1
}

for required in dist/api.zip web/dist/index.html web/dist/config.json web/dist/sounds/phase.ogg; do
  [ -f "$required" ] || { echo "::error::Missing $required"; exit 1; }
done

# 5. Function
aws lambda update-function-code --function-name "$FUNCTION_NAME" \
  --zip-file fileb://dist/api.zip >/dev/null || roll_back "update-function-code failed"
aws lambda wait function-updated --function-name "$FUNCTION_NAME" ||
  roll_back "the function did not finish updating"
VERSION="$(aws lambda publish-version --function-name "$FUNCTION_NAME" \
  --description "sha:$SHA" --query Version --output text)" || roll_back "publish-version failed"
aws lambda update-alias --function-name "$FUNCTION_NAME" --name "$FUNCTION_ALIAS" \
  --function-version "$VERSION" >/dev/null || roll_back "moving the live alias failed"
echo "Function version $VERSION is live."

# 6. Web: hashed assets are added, never deleted, so open pages keep working.
aws s3 cp web/dist/assets "s3://$WEB_BUCKET/assets" --recursive \
  --cache-control "public, max-age=31536000, immutable" >/dev/null || roll_back "uploading assets failed"
# U3: the phase sound, with its media type so the smoke test and Web Audio get audio/ogg.
aws s3 cp web/dist/sounds "s3://$WEB_BUCKET/sounds" --recursive \
  --cache-control "public, max-age=604800" --content-type "audio/ogg" >/dev/null || roll_back "uploading the sounds failed"
aws s3 cp web/dist/config.json "s3://$WEB_BUCKET/config.json" \
  --cache-control "no-cache" --content-type "application/json" >/dev/null || roll_back "uploading config.json failed"
aws s3 cp web/dist/index.html "s3://$WEB_BUCKET/releases/$SHA/index.html" \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8" >/dev/null || roll_back "saving the release copy failed"
aws s3 cp web/dist/index.html "s3://$WEB_BUCKET/index.html" \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8" >/dev/null || roll_back "uploading index.html failed"
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
  --paths /index.html /config.json "/sounds/*" >/dev/null || roll_back "the CDN invalidation failed"

# 7. Record the release
aws ssm put-parameter --name /mlc/release/current --type String --overwrite \
  --value "{\"sha\":\"$SHA\",\"version\":\"$VERSION\"}" >/dev/null

# 8. Smoke test
# U3: the smoke test also checks that GET /api/health answers this very version.
bash "$SCRIPTS/smoke-test.sh" "$SITE_URL" "$VERSION" || roll_back "the smoke test failed"
echo "Release $SHA (function version $VERSION) deployed."
