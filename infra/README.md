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

CloudFront reads the `d-pacer` bucket through OAC with `s3:GetObject` only, so S3 answers a missing key with 403, not 404. `infra/cloudfront-404.sh` maps that 403 to `/404.html` with status 404 (`rollback` restores `/403.html` with 403; `show` prints the current mapping). ## CloudFront Function `dpacer-rewrite`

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
