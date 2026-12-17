#!/usr/bin/env bash
# Syncs the Content-Security-Policy in the CloudFront response headers policy dpacer-security-headers
# (default behavior and /api/* of E2AZNBHJD1TPJK) from csp.json, the same file the beta build puts in
# its <meta> CSP. The policy is updated in place (IfMatch); only the CSP text changes.
#
#   infra/cloudfront-csp.sh show       # print the live CSP, one directive per line
#   infra/cloudfront-csp.sh dry-run    # diff live CSP against csp.json; exit 0 if equal, 1 if apply would change it
#   infra/cloudfront-csp.sh apply      # save the live CSP to infra/cloudfront/csp-previous.txt, then set it from csp.json
#   infra/cloudfront-csp.sh rollback   # set the CSP back to infra/cloudfront/csp-previous.txt
set -euo pipefail

POLICY_ID=e1f6cc10-9cfa-4c37-9aab-9400b9d2733d # dpacer-security-headers
DIST=E2AZNBHJD1TPJK
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PREVIOUS="$ROOT/infra/cloudfront/csp-previous.txt"
export AWS_PAGER=""

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

aws cloudfront get-response-headers-policy-config --id "$POLICY_ID" --output json >"$tmp/full.json"
etag="$(jq -r .ETag "$tmp/full.json")"
live="$(jq -r '.ResponseHeadersPolicyConfig.SecurityHeadersConfig.ContentSecurityPolicy.ContentSecurityPolicy // ""' "$tmp/full.json")"
# Same join as vite.config.ts: "directive source source; directive ...".
wanted="$(jq -r 'to_entries | map(([.key] + .value) | join(" ")) | join("; ")' "$ROOT/csp.json")"

lines() { tr ';' '\n' <<<"$1" | sed 's/^ //'; }

update() {
  local csp="$1"
  # The API reports unset security headers as {}; drop those so only real settings are sent back.
  jq --arg csp "$csp" '.ResponseHeadersPolicyConfig
    | .SecurityHeadersConfig |= with_entries(select(.value != {}))
    | .SecurityHeadersConfig.ContentSecurityPolicy.ContentSecurityPolicy = $csp' "$tmp/full.json" >"$tmp/config.json"
  aws cloudfront update-response-headers-policy --id "$POLICY_ID" --if-match "$etag" \
    --response-headers-policy-config "file://$tmp/config.json" --query ResponseHeadersPolicy.Id --output text
  echo "Waiting for distribution $DIST to deploy the policy change (a few minutes)..."
  aws cloudfront wait distribution-deployed --id "$DIST"
  echo "Done. Check: curl -sI https://dpacer.app/ | grep -i content-security-policy"
}

case "${1:-dry-run}" in
  show)
    lines "$live" ;;
  dry-run)
    if [[ "$live" == "$wanted" ]]; then
      echo "CSP: live matches csp.json."
    else
      echo "CSP: apply would change it (- live, + csp.json):"
      diff -u <(lines "$live") <(lines "$wanted") || true
      exit 1
    fi ;;
  apply)
    if [[ "$live" == "$wanted" ]]; then echo "CSP: live already matches csp.json."; exit 0; fi
    printf '%s' "$live" >"$PREVIOUS"
    echo "Saved the live CSP to $PREVIOUS"
    update "$wanted" ;;
  rollback)
    [[ -s "$PREVIOUS" ]] || { echo "No saved CSP at $PREVIOUS" >&2; exit 1; }
    update "$(cat "$PREVIOUS")" ;;
  *) echo "usage: $0 [show|dry-run|apply|rollback]" >&2; exit 2 ;;
esac
