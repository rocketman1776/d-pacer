#!/usr/bin/env bash
# Makes unknown paths on dpacer.app answer HTTP 404 with /404.html.
#
# Why: CloudFront reads S3 through OAC with s3:GetObject only (no s3:ListBucket), so S3 answers a
# missing key with 403, not 404. The distribution's custom error response then served /403.html
# with status 403. This maps S3's 403 to /404.html with status 404 instead.
#
#   infra/cloudfront-404.sh            # apply: 403 -> /404.html, status 404
#   infra/cloudfront-404.sh rollback   # restore: 403 -> /403.html, status 403
#   infra/cloudfront-404.sh show       # print the current custom error responses
#
# Custom error responses are distribution-wide, so /api/* errors are covered too (they were already
# replaced by HTML before this change; the app treats 403/404 HTML from /api the same way).
set -euo pipefail

DIST=E2AZNBHJD1TPJK
export AWS_PAGER=""

mode="${1:-apply}"
case "$mode" in
  apply) page=/404.html code=404 ;;
  rollback) page=/403.html code=403 ;;
  show)
    aws cloudfront get-distribution-config --id "$DIST" --query DistributionConfig.CustomErrorResponses --output json
    exit 0 ;;
  *) echo "usage: $0 [apply|rollback|show]" >&2; exit 2 ;;
esac

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

aws cloudfront get-distribution-config --id "$DIST" --output json >"$tmp/full.json"
etag="$(jq -r .ETag "$tmp/full.json")"
jq --arg page "$page" --arg code "$code" '
  .DistributionConfig
  | .CustomErrorResponses.Items |= map(
      if .ErrorCode == 403 then .ResponsePagePath = $page | .ResponseCode = $code else . end)
' "$tmp/full.json" >"$tmp/config.json"

echo "Custom error responses after this change:"
jq .CustomErrorResponses "$tmp/config.json"

aws cloudfront update-distribution --id "$DIST" --if-match "$etag" \
  --distribution-config "file://$tmp/config.json" --query Distribution.Status --output text
echo "Waiting for the distribution to deploy (a few minutes)..."
aws cloudfront wait distribution-deployed --id "$DIST"
# Error pages are cached for ErrorCachingMinTTL (10 s), so no invalidation is needed.
echo "Done."
