# Garmin API infrastructure

`https://dpacer.app/api/garmin/*` is served by the Lambda function `dpacer-garmin-api` (us-east-1). The code is in `api/garmin/index.mjs`.

## Pieces

| Piece | Name | Notes |
|---|---|---|
| Secret | `dpacer/garmin` (Secrets Manager) | JSON `{"client_id","client_secret"}` from the Garmin developer portal. Edit it in the console; never commit it. |
| Table | `dpacer-garmin` (DynamoDB) | Key `pk`: `state#…` (10-minute OAuth states, expired by `ttl`), `user#<clerk id>` (Garmin tokens), `garmin#<garmin id>` (back-mapping so one Garmin account belongs to one Clerk user). |
| Role | `dpacer-garmin-api` | Logs, get/put/delete on that table, read on that one secret. |
| Function | `dpacer-garmin-api` | Node 22, arm64. Public function URL, but it answers 403 unless the request carries CloudFront's `x-origin-verify` header. |
| CloudFront | distribution `E2AZNBHJD1TPJK` | Origin `garmin-api-lambda` (the function URL, custom header `x-origin-verify`) and behavior `/api/*`: all methods, managed `CachingDisabled` cache policy, managed `AllViewerExceptHostHeader` origin request policy, the site's response headers policy, no viewer function. |

`infra/garmin-api.sh` creates or updates everything except the CloudFront wiring, which was added by hand. The `x-origin-verify` value lives in the function's `ORIGIN_VERIFY` environment variable and in the CloudFront origin's custom header; if you change one, change the other.

The distribution's custom error pages replace 403 and 404 responses on every path, so API 403s and 404s reach the browser as HTML. The app treats those as "API unavailable".

## Missing pages

CloudFront reads the `d-pacer` bucket through OAC with `s3:GetObject` only, so S3 answers a missing key with 403, not 404. `infra/cloudfront-404.sh` maps that 403 to `/404.html` with status 404 (`rollback` restores `/403.html` with 403; `show` prints the current mapping).

## HSTS

Security headers come from the custom response headers policy `dpacer-security-headers` (`e1f6cc10-…`), attached to the default behavior and `/api/*` of `E2AZNBHJD1TPJK`; no other distribution uses it. It sets CSP, `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`. `infra/cloudfront-hsts.sh apply` adds `Strict-Transport-Security: max-age=63072000; includeSubDomains` (override on, no preload) to that policy in place; `rollback` removes it, `show` prints the current headers and `dry-run` prints what apply would send. Every dpacer.app subdomain that serves web traffic (www, aws, clerk, accounts) is HTTPS-only; `clkmail` and the `_domainkey` names serve none. Check that any new subdomain serves HTTPS before adding it. Adding `preload` is a separate decision: removal from the browser preload list takes months.

## CSP

`csp.json` is the one list of CSP sources. The beta build puts it in a `<meta>` tag (`vite.config.ts`); production gets it as a header from the `dpacer-security-headers` policy, which covers `/beta/` too. Both production and beta use the live Clerk instance (`clerk.dpacer.app`, `pk_live_`), so the Clerk dev hosts (`*.accounts.dev`) are not listed; local dev uses a `pk_test_` key but no CSP. After changing `csp.json`, run `infra/cloudfront-csp.sh dry-run` to see the header diff and `apply` to push it (`apply` saves the old value to `infra/cloudfront/csp-previous.txt` for `rollback`).

## Garmin connect cookie

`/api/garmin/start` sets `__Host-dpacer_garmin` (sha256 of the OAuth state, 10 minutes) and `/api/garmin/callback` refuses a state whose cookie doesn't match, so a consent link only completes in the browser that started it. `/api/*` uses the managed `AllViewerExceptHostHeader` origin request policy, which forwards all cookies, and `CachingDisabled`; keep both if that behavior changes. Optional Lambda env flags: `REQUIRE_AZP=1` rejects Clerk tokens without `azp`, `ALLOW_LOCALHOST_AZP=1` accepts `http://localhost:*` as `azp` (leave off in production).

## CloudFront Function `dpacer-rewrite`

`dpacer-rewrite` (runtime `cloudfront-js-2.0`, no comment, no key value store) runs on viewer request for the default behavior of distribution `E2AZNBHJD1TPJK`; the `/api/*` behavior has no function. It 301-redirects `www.dpacer.app` to `https://dpacer.app` with the path and query string kept, and maps paths to S3 keys: a path ending in `/` gets `index.html`, and a last segment with no `.` gets `/index.html` (so `/privacy` loads `/privacy/index.html`).

`infra/cloudfront/dpacer-rewrite.js` is a byte-for-byte snapshot of the LIVE stage. AWS is still the source: the deploy workflow does not publish it. To check the snapshot, run `infra/cloudfront-function.sh` (read-only; exits non-zero with a diff if LIVE changed). After any edit in the console, update the snapshot and commit it:

```bash
infra/cloudfront-function.sh show > infra/cloudfront/dpacer-rewrite.js
```

## Deploying code

```bash
infra/garmin-api.sh code
```

## Garmin portal

The app's redirect URL must be `https://dpacer.app/api/garmin/callback`.
