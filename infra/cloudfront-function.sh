#!/usr/bin/env bash
# Read-only check of the CloudFront Function dpacer-rewrite against the repo snapshot.
# AWS is the source of truth; infra/cloudfront/dpacer-rewrite.js is a byte-for-byte copy of its LIVE stage.
#
#   infra/cloudfront-function.sh          # diff: exit 0 if the snapshot matches LIVE, else print a diff and exit 1
#   infra/cloudfront-function.sh show     # print the LIVE code
#
# Never updates, publishes or associates anything.
set -euo pipefail

FUNCTION=dpacer-rewrite
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SNAPSHOT="$ROOT/infra/cloudfront/$FUNCTION.js"
export AWS_PAGER=""

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fetch_live() {
  aws cloudfront get-function --name "$FUNCTION" --stage LIVE "$tmp/live.js" >/dev/null
}

case "${1:-diff}" in
  show)
    fetch_live
    cat "$tmp/live.js"
    ;;
  diff)
    fetch_live
    if cmp -s "$SNAPSHOT" "$tmp/live.js"; then
      echo "$FUNCTION: repo snapshot matches LIVE."
    else
      echo "$FUNCTION: repo snapshot differs from LIVE (- repo, + live):" >&2
      diff -u "$SNAPSHOT" "$tmp/live.js" >&2 || true
      exit 1
    fi
    ;;
  *)
    echo "usage: $0 [diff|show]" >&2
    exit 2
    ;;
esac
