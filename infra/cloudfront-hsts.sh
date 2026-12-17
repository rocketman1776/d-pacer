#!/usr/bin/env bash
# Adds Strict-Transport-Security to every dpacer.app response through the custom response headers
# policy dpacer-security-headers, which distribution E2AZNBHJD1TPJK uses on its default behavior
# and on /api/*. The policy is updated in place (IfMatch); no behavior or attachment changes.
#
#   infra/cloudfront-hsts.sh show       # print the policy's security headers (CSP text shortened)
#   infra/cloudfront-hsts.sh dry-run    # print the policy config apply would send; sends nothing
#   infra/cloudfront-hsts.sh apply      # set HSTS: max-age=63072000; includeSubDomains (override on, no preload)
#   infra/cloudfront-hsts.sh rollback   # remove HSTS from the policy again (its state before apply)
#
# Only SecurityHeadersConfig.StrictTransportSecurity changes; CSP and every other header are sent back as read.
# Preload is deliberately off: getting off the browser preload list takes months.
set -euo pipefail

POLICY_ID=e1f6cc10-9cfa-4c37-9aab-9400b9d2733d # dpacer-security-headers
DIST=E2AZNBHJD1TPJK
MAX_AGE=63072000 # 2 years
export AWS_PAGER=""

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

aws cloudfront get-response-headers-policy-config --id "$POLICY_ID" --output json >"$tmp/full.json"
etag="$(jq -r .ETag "$tmp/full.json")"

# The API reports unset security headers as {}; drop those so the config we send back only names real settings.
clean='.ResponseHeadersPolicyConfig | .SecurityHeadersConfig |= with_entries(select(.value != {}))'

build() {
  case "$1" in
    apply)
      jq --argjson age "$MAX_AGE" "$clean"' | .SecurityHeadersConfig.StrictTransportSecurity = {
        Override: true, IncludeSubdomains: true, Preload: false, AccessControlMaxAgeSec: $age }' "$tmp/full.json" ;;
    rollback)
      jq "$clean"' | del(.SecurityHeadersConfig.StrictTransportSecurity)' "$tmp/full.json" ;;
  esac
}

mode="${1:-show}"
case "$mode" in
  show)
    jq '.ResponseHeadersPolicyConfig | {Name, SecurityHeadersConfig}
      | .SecurityHeadersConfig.ContentSecurityPolicy.ContentSecurityPolicy |= (if . then .[0:60] + "..." else . end)' "$tmp/full.json"
    exit 0 ;;
  dry-run)
    build apply
    exit 0 ;;
  apply | rollback) ;;
  *) echo "usage: $0 [show|dry-run|apply|rollback]" >&2; exit 2 ;;
esac

build "$mode" >"$tmp/config.json"
echo "StrictTransportSecurity after $mode:"
jq '.SecurityHeadersConfig.StrictTransportSecurity // "not set"' "$tmp/config.json"

aws cloudfront update-response-headers-policy --id "$POLICY_ID" --if-match "$etag" \
  --response-headers-policy-config "file://$tmp/config.json" --query ResponseHeadersPolicy.Id --output text
echo "Waiting for distribution $DIST to deploy the policy change (a few minutes)..."
aws cloudfront wait distribution-deployed --id "$DIST"
echo "Done. Check: curl -sI https://dpacer.app/ | grep -i strict-transport-security"
