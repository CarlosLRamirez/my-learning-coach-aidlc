#!/usr/bin/env bash
# Step 9 of cicd-pipeline.md: moves the `live` alias and the root index.html back to a release.
# Usage:
#   scripts/rollback.sh previous   # automatic rollback, to /mlc/release/previous
#   scripts/rollback.sh <sha>      # manual rollback (rollback.yml) to the release of <sha>
# Needs: SITE_URL, WEB_BUCKET, DISTRIBUTION_ID, FUNCTION_NAME, FUNCTION_ALIAS and AWS credentials.
set -euo pipefail

TARGET="${1:?usage: rollback.sh previous|<sha>}"
: "${SITE_URL:?}" "${WEB_BUCKET:?}" "${DISTRIBUTION_ID:?}" "${FUNCTION_NAME:?}" "${FUNCTION_ALIAS:?}"

invalidate_index() {
  aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" \
    --paths /index.html >/dev/null
}

record_current() {
  aws ssm put-parameter --name /mlc/release/current --type String --overwrite \
    --value "{\"sha\":\"$1\",\"version\":\"$2\"}" >/dev/null
}

if [ "$TARGET" = "previous" ]; then
  previous="$(aws ssm get-parameter --name /mlc/release/previous --query Parameter.Value --output text)"
  sha="$(echo "$previous" | jq -r .sha)"
  version="$(echo "$previous" | jq -r .version)"
else
  sha="$TARGET"
  version="$(aws lambda list-versions-by-function --function-name "$FUNCTION_NAME" \
    --query "Versions[?Description=='sha:${sha}'].Version | [0]" --output text)"
  if [ -z "$version" ] || [ "$version" = "None" ]; then
    echo "::error::No function version was published for sha $sha."
    exit 1
  fi
fi

if [ "$sha" = "none" ]; then
  # First deploy: nothing was in service before. Do not serve a half-deployed app.
  echo "No previous release: removing the root index.html and keeping the alias on version 1."
  aws lambda update-alias --function-name "$FUNCTION_NAME" --name "$FUNCTION_ALIAS" \
    --function-version 1 >/dev/null
  aws s3 rm "s3://$WEB_BUCKET/index.html"
  invalidate_index
  record_current none 1
  exit 0
fi

echo "Rolling back to sha $sha (function version $version)."
aws lambda update-alias --function-name "$FUNCTION_NAME" --name "$FUNCTION_ALIAS" \
  --function-version "$version" >/dev/null
aws s3 cp "s3://$WEB_BUCKET/releases/$sha/index.html" "s3://$WEB_BUCKET/index.html" \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8" --metadata-directive REPLACE
invalidate_index
record_current "$sha" "$version"

bash "$(dirname "$0")/smoke-test.sh" "$SITE_URL"
