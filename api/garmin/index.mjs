// "Connect Garmin" backend: AWS Lambda (Node.js 22), Function URL payload 2.0, behind CloudFront at /api/garmin/.
// No npm dependencies: Node built-ins plus the AWS SDK v3 packages bundled with the Lambda runtime.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const GARMIN_AUTHORIZE_URL = "https://connect.garmin.com/oauth2Confirm";
const GARMIN_TOKEN_URL = "https://connectapi.garmin.com/di-oauth2-service/oauth/token";
const GARMIN_API = "https://apis.garmin.com/wellness-api/rest";
const GARMIN_WORKOUT_URL = "https://apis.garmin.com/workoutportal/workout/v2";

const STATE_TTL_SECONDS = 600;
const ACCESS_TOKEN_EARLY_EXPIRY_SECONDS = 600;
const JWT_LEEWAY_SECONDS = 60;
const JWKS_CACHE_MS = 60 * 60 * 1000;
const JWKS_MIN_REFETCH_MS = 30 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const RETURN_TO_ALLOWED = new Set(["/", "/beta/"]);
// Binds the OAuth state to the browser that started the connect, so a consent link can't be replayed in another browser.
const STATE_COOKIE = "__Host-dpacer_garmin";
const STATE_COOKIE_ATTRS = "HttpOnly; Secure; SameSite=Lax; Path=/";
const VERIFIER_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";

// ---------- small pure helpers (exported for tests) ----------

export function pkceChallenge(verifier) {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

/** 64 chars from the RFC 7636 unreserved set, without modulo bias (66 chars -> rejection sampling). */
export function generateVerifier(length = 64, rand = randomBytes) {
  let out = "";
  while (out.length < length) {
    for (const b of rand(length * 2)) {
      if (b < 198) out += VERIFIER_CHARS[b % 66]; // 198 = 3 * 66
      if (out.length === length) break;
    }
  }
  return out;
}

export function generateState(rand = randomBytes) {
  return Buffer.from(rand(32)).toString("base64url");
}

export function normalizeReturnTo(value) {
  return typeof value === "string" && RETURN_TO_ALLOWED.has(value) ? value : "/";
}

/** Constant-time string compare; hashing first hides length differences. */
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length === 0 || b.length === 0) return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** sha256 of the state, base64url: the value of the state cookie. */
export function stateCookieValue(state) {
  return createHash("sha256").update(state, "utf8").digest("base64url");
}

/** Reads a cookie from a Function URL event (payload 2.0 `cookies` array, or a plain Cookie header). */
export function readCookie(event, name) {
  const pairs = [];
  if (Array.isArray(event.cookies)) pairs.push(...event.cookies);
  const headers = event.headers || {};
  const raw = headers.cookie ?? headers.Cookie;
  if (typeof raw === "string") pairs.push(...raw.split(";"));
  for (const pair of pairs) {
    const i = String(pair).indexOf("=");
    if (i > 0 && String(pair).slice(0, i).trim() === name) return String(pair).slice(i + 1).trim();
  }
  return undefined;
}

function json(statusCode, body, extraHeaders = {}, cookies) {
  const res = {
    statusCode,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...extraHeaders },
    body: JSON.stringify(body),
  };
  if (cookies) res.cookies = cookies;
  return res;
}

/** Garmin answers {"permissions": [...]}; a bare array is accepted too. */
export function permissionList(body) {
  const list = Array.isArray(body) ? body : body?.permissions;
  return Array.isArray(list) ? list.filter((p) => typeof p === "string") : [];
}

const WORKOUT_NAME_MAX = 100;
const WORKOUT_DESCRIPTION_MAX = 1024;
const STEP_DESCRIPTION_MAX = 512;
const MAX_STEPS = 100;
const MIN_DISTANCE_METERS = 1;
const MAX_DISTANCE_METERS = 100000;
const MIN_SPEED = 0.5;
const MAX_SPEED = 12;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNumberInRange(value, min, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

/** Optional text: undefined/null -> null, string -> trimmed and truncated (empty -> null), anything else -> undefined (invalid). */
function optionalText(value, max) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/** Returns the cleaned workout request, or null if anything is invalid. */
export function validateWorkoutInput(body) {
  if (!isPlainObject(body)) return null;
  if (typeof body.name !== "string") return null;
  const name = body.name.trim().slice(0, WORKOUT_NAME_MAX);
  if (!name) return null;
  const description = optionalText(body.description, WORKOUT_DESCRIPTION_MAX);
  if (description === undefined) return null;
  if (!Array.isArray(body.steps) || body.steps.length < 1 || body.steps.length > MAX_STEPS) return null;
  const steps = [];
  for (const step of body.steps) {
    if (!isPlainObject(step)) return null;
    const { distanceMeters, speedLow, speedHigh } = step;
    if (!isNumberInRange(distanceMeters, MIN_DISTANCE_METERS, MAX_DISTANCE_METERS)) return null;
    if (!isNumberInRange(speedLow, MIN_SPEED, MAX_SPEED)) return null;
    if (!isNumberInRange(speedHigh, MIN_SPEED, MAX_SPEED)) return null;
    if (speedLow > speedHigh) return null;
    const stepDescription = optionalText(step.description, STEP_DESCRIPTION_MAX);
    if (stepDescription === undefined) return null;
    steps.push({ distanceMeters, speedLow, speedHigh, description: stepDescription });
  }
  return { name, description, steps };
}

/** Builds the Garmin workout payload for a validated request (one running segment, one distance step per input step). */
export function buildGarminWorkout(input) {
  return {
    workoutName: input.name,
    description: input.description ?? null,
    sport: "RUNNING",
    workoutProvider: "DPACER",
    workoutSourceId: "DPACER",
    isSessionTransitionEnabled: false,
    poolLength: null,
    poolLengthUnit: null,
    segments: [
      {
        segmentOrder: 1,
        sport: "RUNNING",
        poolLength: null,
        poolLengthUnit: null,
        steps: input.steps.map((step, i) => ({
          type: "WorkoutStep",
          stepOrder: i + 1,
          intensity: "ACTIVE",
          description: step.description ?? null,
          durationType: "DISTANCE",
          durationValue: Math.round(step.distanceMeters * 100) / 100,
          durationValueType: "METER",
          targetType: "PACE",
          targetValue: null,
          targetValueLow: step.speedLow,
          targetValueHigh: step.speedHigh,
          targetValueType: null,
        })),
      },
    ],
  };
}

function redirect(location, cookies) {
  const res = { statusCode: 302, headers: { location, "cache-control": "no-store" }, body: "" };
  if (cookies) res.cookies = cookies;
  return res;
}

function header(event, name) {
  const headers = event.headers || {};
  return headers[name] ?? headers[name.toLowerCase()];
}

function readBody(event) {
  if (!event.body) return "";
  return event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- the app (all I/O injected) ----------

/**
 * deps:
 *   env: { ORIGIN_VERIFY, SITE_ORIGIN, CLERK_ISSUER, REDIRECT_URI, REQUIRE_AZP?, ALLOW_LOCALHOST_AZP? } ("1" = on)
 *   store: { get(pk) -> item|null, put(item, {ifRefreshToken?}) -> boolean, delete(pk) -> oldItem|null }
 *   getSecret: () -> Promise<{client_id, client_secret}>
 *   fetch: fetch-compatible function
 *   now: () -> epoch ms (optional)
 *   randomBytes: (n) -> Buffer (optional)
 *   logger: { error } (optional)
 */
export function createApp(deps) {
  const env = deps.env;
  const store = deps.store;
  const doFetch = deps.fetch;
  const now = deps.now || (() => Date.now());
  const rand = deps.randomBytes || randomBytes;
  const logger = deps.logger || console;
  const nowSec = () => Math.floor(now() / 1000);

  // ----- secret cache -----
  let secretPromise = null;
  function getSecret() {
    if (!secretPromise) {
      secretPromise = Promise.resolve(deps.getSecret()).catch((err) => {
        secretPromise = null;
        throw err;
      });
    }
    return secretPromise;
  }

  // ----- Clerk JWKS cache -----
  let jwks = { keys: new Map(), fetchedAt: 0 };
  let jwksInflight = null;

  async function fetchJwks() {
    if (!jwksInflight) {
      jwksInflight = (async () => {
        const res = await doFetch(`${env.CLERK_ISSUER}/.well-known/jwks.json`, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`JWKS fetch failed: ${res.status}`);
        const body = await res.json();
        const keys = new Map();
        for (const jwk of body.keys || []) {
          if (jwk.kty !== "RSA" || !jwk.kid) continue;
          if (jwk.use && jwk.use !== "sig") continue;
          if (jwk.alg && jwk.alg !== "RS256") continue;
          try {
            const key = await crypto.subtle.importKey(
              "jwk",
              { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
              { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
              false,
              ["verify"],
            );
            keys.set(jwk.kid, key);
          } catch (err) {
            logger.error("garmin: skipping unusable JWKS key", jwk.kid, err?.message);
          }
        }
        jwks = { keys, fetchedAt: now() };
      })().finally(() => {
        jwksInflight = null;
      });
    }
    return jwksInflight;
  }

  async function getSigningKey(kid) {
    if (!jwks.fetchedAt || now() - jwks.fetchedAt > JWKS_CACHE_MS) await fetchJwks();
    let key = jwks.keys.get(kid);
    if (!key && now() - jwks.fetchedAt > JWKS_MIN_REFETCH_MS) {
      // Unknown kid: Clerk may have rotated keys. Refetch once (throttled so random kids can't hammer Clerk).
      await fetchJwks();
      key = jwks.keys.get(kid);
    }
    return key || null;
  }

  function decodeJson(segment) {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
  }

  /** Returns the verified payload or throws HttpError(401). */
  async function verifyClerkJwt(token) {
    const fail = (why) => new HttpError(401, why);
    if (typeof token !== "string") throw fail("missing token");
    const parts = token.split(".");
    if (parts.length !== 3) throw fail("malformed token");
    let headerJson, payload;
    try {
      headerJson = decodeJson(parts[0]);
      payload = decodeJson(parts[1]);
    } catch {
      throw fail("malformed token");
    }
    if (headerJson.alg !== "RS256" || typeof headerJson.kid !== "string") throw fail("unsupported token");
    let key;
    try {
      key = await getSigningKey(headerJson.kid);
    } catch (err) {
      logger.error("garmin: JWKS unavailable", err?.message);
      throw fail("cannot verify token");
    }
    if (!key) throw fail("unknown signing key");
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      Buffer.from(parts[2], "base64url"),
      Buffer.from(`${parts[0]}.${parts[1]}`, "ascii"),
    );
    if (!ok) throw fail("bad signature");
    if (!payload || typeof payload !== "object") throw fail("bad payload");
    if (payload.iss !== env.CLERK_ISSUER) throw fail("bad issuer");
    const t = nowSec();
    if (typeof payload.exp !== "number" || payload.exp + JWT_LEEWAY_SECONDS < t) throw fail("expired");
    if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || payload.nbf - JWT_LEEWAY_SECONDS > t)) {
      throw fail("not yet valid");
    }
    // Clerk sets azp from the browser's Origin. Missing azp is rejected only with REQUIRE_AZP=1 until real
    // dpacer.app tokens are confirmed to carry it; localhost is accepted only with ALLOW_LOCALHOST_AZP=1.
    if (payload.azp === undefined) {
      if (env.REQUIRE_AZP === "1") throw fail("no azp");
    } else {
      const azpOk =
        payload.azp === env.SITE_ORIGIN ||
        (env.ALLOW_LOCALHOST_AZP === "1" && /^http:\/\/localhost(:\d{1,5})?$/.test(String(payload.azp)));
      if (!azpOk) throw fail("bad azp");
    }
    if (typeof payload.sub !== "string" || !payload.sub) throw fail("no subject");
    return payload;
  }

  async function requireUser(event) {
    const auth = header(event, "authorization");
    const m = typeof auth === "string" ? /^Bearer\s+(\S+)$/i.exec(auth) : null;
    if (!m) throw new HttpError(401, "missing bearer token");
    const payload = await verifyClerkJwt(m[1]);
    return payload.sub;
  }

  // ----- Garmin calls -----

  async function tokenRequest(params) {
    const secret = await getSecret();
    const body = new URLSearchParams({
      ...params,
      client_id: secret.client_id,
      client_secret: secret.client_secret,
    });
    const res = await doFetch(GARMIN_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: body.toString(),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      const err = new Error(`Garmin token endpoint returned ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const tok = await res.json();
    if (!tok || typeof tok.access_token !== "string" || typeof tok.refresh_token !== "string") {
      throw new Error("Garmin token response missing tokens");
    }
    return tok;
  }

  function tokenFields(tok) {
    const t = nowSec();
    const expiresIn = Number(tok.expires_in) || 86400;
    const refreshExpiresIn = Number(tok.refresh_token_expires_in) || 0;
    return {
      accessToken: tok.access_token,
      accessTokenExpiresAt: t + expiresIn,
      refreshToken: tok.refresh_token,
      // 0 = unknown; treat as "try it and see".
      refreshTokenExpiresAt: refreshExpiresIn ? t + refreshExpiresIn : 0,
    };
  }

  async function garminGet(path, accessToken) {
    const res = await doFetch(`${GARMIN_API}${path}`, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Garmin GET ${path} returned ${res.status}`);
    return res.json();
  }

  /**
   * Returns a usable Garmin access token for this Clerk user, refreshing (and saving the rotated
   * refresh token) when it is within 600 s of expiry. Returns null if the user is not connected.
   */
  async function getValidAccessToken(clerkUserId) {
    const item = await store.get(`user#${clerkUserId}`);
    return item ? accessTokenFor(item) : null;
  }

  /** Same as getValidAccessToken, for a user item the caller already read (saves a DynamoDB read). */
  async function accessTokenFor(item) {
    if (item.accessToken && Number(item.accessTokenExpiresAt) - ACCESS_TOKEN_EARLY_EXPIRY_SECONDS > nowSec()) {
      return item.accessToken;
    }
    if (item.refreshTokenExpiresAt && Number(item.refreshTokenExpiresAt) <= nowSec()) {
      const err = new Error("Garmin refresh token expired");
      err.code = "REFRESH_EXPIRED";
      throw err;
    }
    const tok = await tokenRequest({ grant_type: "refresh_token", refresh_token: item.refreshToken });
    const updated = { ...item, ...tokenFields(tok) };
    if (tok.scope !== undefined) updated.scope = tok.scope;
    // Conditional on the refresh token we used, so a concurrent refresh can't be overwritten with a stale one.
    const saved = await store.put(updated, { ifRefreshToken: item.refreshToken });
    if (!saved) {
      const latest = await store.get(item.pk);
      if (latest?.accessToken) return latest.accessToken;
    }
    return updated.accessToken;
  }

  // ----- routes -----

  async function start(event) {
    const clerkUserId = await requireUser(event);
    let body = {};
    const raw = readBody(event);
    if (raw.trim()) {
      try {
        body = JSON.parse(raw);
      } catch {
        return json(400, { error: "invalid_json" });
      }
    }
    const returnTo = normalizeReturnTo(body && typeof body === "object" ? body.returnTo : undefined);
    const state = generateState(rand);
    const verifier = generateVerifier(64, rand);
    const secret = await getSecret();
    await store.put({ pk: `state#${state}`, clerkUserId, verifier, returnTo, ttl: nowSec() + STATE_TTL_SECONDS });
    const url = new URL(GARMIN_AUTHORIZE_URL);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: secret.client_id,
      code_challenge: pkceChallenge(verifier),
      code_challenge_method: "S256",
      redirect_uri: env.REDIRECT_URI,
      state,
    }).toString();
    return json(200, { url: url.toString() }, {}, [
      `${STATE_COOKIE}=${stateCookieValue(state)}; ${STATE_COOKIE_ATTRS}; Max-Age=${STATE_TTL_SECONDS}`,
    ]);
  }

  async function callback(event) {
    const q = event.queryStringParameters || {};
    let returnTo = "/";
    // Every callback answer clears the state cookie, success or not.
    const clearCookie = [`${STATE_COOKIE}=; ${STATE_COOKIE_ATTRS}; Max-Age=0`];
    const fail = (reason) => {
      logger.error("garmin: callback failed:", reason);
      return redirect(`${env.SITE_ORIGIN}${returnTo}?garmin=error`, clearCookie);
    };
    try {
      const state = typeof q.state === "string" ? q.state : "";
      if (!state || state.length > 200) return fail("missing state");
      // Checked before the state is read or used: only the browser that called /start may finish it.
      if (!safeEqual(readCookie(event, STATE_COOKIE), stateCookieValue(state))) return fail("state cookie mismatch");
      // Atomic read-and-delete: each state works once.
      const stateItem = await store.delete(`state#${state}`);
      if (!stateItem) return fail("unknown state");
      returnTo = normalizeReturnTo(stateItem.returnTo);
      if (!(Number(stateItem.ttl) > nowSec())) return fail("expired state");
      if (q.error) return fail("authorization denied or failed at Garmin");
      if (typeof q.code !== "string" || !q.code) return fail("missing code");

      const tok = await tokenRequest({
        grant_type: "authorization_code",
        code: q.code,
        code_verifier: stateItem.verifier,
        redirect_uri: env.REDIRECT_URI,
      });
      const fields = tokenFields(tok);
      const [idBody, permissions] = await Promise.all([
        garminGet("/user/id", fields.accessToken),
        garminGet("/user/permissions", fields.accessToken),
      ]);
      const garminUserId = idBody?.userId != null ? String(idBody.userId) : "";
      if (!garminUserId) return fail("Garmin user id missing");
      const clerkUserId = stateItem.clerkUserId;

      // Clean up mappings that would otherwise go stale.
      const previous = await store.get(`user#${clerkUserId}`);
      if (previous?.garminUserId && previous.garminUserId !== garminUserId) {
        await store.delete(`garmin#${previous.garminUserId}`);
      }
      const previousOwner = await store.get(`garmin#${garminUserId}`);
      if (previousOwner?.clerkUserId && previousOwner.clerkUserId !== clerkUserId) {
        await store.delete(`user#${previousOwner.clerkUserId}`);
      }

      await store.put({
        pk: `user#${clerkUserId}`,
        garminUserId,
        ...fields,
        permissions: permissionList(permissions),
        connectedAt: new Date(now()).toISOString(),
      });
      await store.put({ pk: `garmin#${garminUserId}`, clerkUserId });
      return redirect(`${env.SITE_ORIGIN}${returnTo}?garmin=connected`, clearCookie);
    } catch (err) {
      return fail(err?.message || "unexpected error");
    }
  }

  async function status(event) {
    const clerkUserId = await requireUser(event);
    const item = await store.get(`user#${clerkUserId}`);
    if (!item) return json(200, { connected: false });
    return json(200, {
      connected: true,
      permissions: Array.isArray(item.permissions) ? item.permissions : [],
      connectedAt: item.connectedAt,
    });
  }

  async function disconnect(event) {
    const clerkUserId = await requireUser(event);
    const item = await store.get(`user#${clerkUserId}`);
    if (!item) return json(200, { connected: false });

    let accessToken = null;
    try {
      accessToken = await accessTokenFor(item);
    } catch (err) {
      // Refresh token dead/revoked: nothing left to deregister with; still remove our copy.
      logger.error("garmin: could not get access token for deregistration:", err?.message);
    }
    if (accessToken) {
      let res;
      try {
        res = await doFetch(`${GARMIN_API}/user/registration`, {
          method: "DELETE",
          headers: { authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      } catch (err) {
        logger.error("garmin: deregistration request failed:", err?.message);
        return json(502, { error: "garmin_unavailable" });
      }
      if (!res.ok && res.status !== 401 && res.status !== 404) {
        logger.error("garmin: deregistration returned", res.status);
        return json(502, { error: "garmin_unavailable" });
      }
    }
    await store.delete(`user#${clerkUserId}`);
    if (item.garminUserId) {
      const mapping = await store.get(`garmin#${item.garminUserId}`);
      if (!mapping || mapping.clerkUserId === clerkUserId) await store.delete(`garmin#${item.garminUserId}`);
    }
    return json(200, { connected: false });
  }

  async function sendWorkout(event) {
    const clerkUserId = await requireUser(event);
    let body;
    try {
      body = JSON.parse(readBody(event));
    } catch {
      return json(400, { error: "invalid_json" });
    }
    const input = validateWorkoutInput(body);
    if (!input) return json(400, { error: "invalid_workout" });

    const item = await store.get(`user#${clerkUserId}`);
    if (!item) return json(409, { error: "not_connected" });
    if (Array.isArray(item.permissions) && !item.permissions.includes("WORKOUT_IMPORT")) {
      return json(403, { error: "permission_missing" });
    }

    let accessToken;
    try {
      accessToken = await accessTokenFor(item);
    } catch (err) {
      if (err?.code === "REFRESH_EXPIRED" || err?.status === 400 || err?.status === 401) {
        return json(409, { error: "reconnect_required" });
      }
      logger.error("garmin: could not get access token for workout:", err?.message);
      return json(502, { error: "garmin_unavailable" });
    }
    if (!accessToken) return json(409, { error: "not_connected" });

    let res;
    try {
      res = await doFetch(GARMIN_WORKOUT_URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(buildGarminWorkout(input)),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (err) {
      logger.error("garmin: workout request failed:", err?.message);
      return json(502, { error: "garmin_unavailable" });
    }

    if (res.status === 200 || res.status === 204) {
      let workoutId = null;
      try {
        const text = await res.text();
        const created = text.trim() ? JSON.parse(text) : null;
        const id = created?.workoutId;
        if (typeof id === "number" && Number.isFinite(id)) workoutId = id;
        else if (typeof id === "string" && /^\d+$/.test(id)) workoutId = Number(id);
      } catch {
        workoutId = null;
      }
      return json(200, { workoutId });
    }
    if (res.status === 401) return json(409, { error: "reconnect_required" });
    if (res.status === 412) return json(403, { error: "permission_missing" });
    if (res.status === 429) return json(429, { error: "rate_limited" });
    if (res.status === 400) {
      let detail = "";
      try {
        detail = (await res.text()).slice(0, 500);
      } catch {
        detail = "";
      }
      logger.error("garmin: workout rejected", res.status, detail);
      return json(502, { error: "garmin_rejected" });
    }
    logger.error("garmin: workout request returned", res.status);
    return json(502, { error: "garmin_unavailable" });
  }

  const routes = {
    "/api/garmin/start": { POST: start },
    "/api/garmin/workouts": { POST: sendWorkout },
    "/api/garmin/callback": { GET: callback },
    "/api/garmin/status": { GET: status },
    "/api/garmin/connection": { DELETE: disconnect },
  };

  async function handler(event) {
    if (!safeEqual(header(event, "x-origin-verify"), env.ORIGIN_VERIFY)) {
      return json(403, { error: "forbidden" });
    }
    let path = event.rawPath || "/";
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    const route = routes[path];
    if (!route) return json(404, { error: "not_found" });
    const method = (event.requestContext?.http?.method || "GET").toUpperCase();
    const fn = route[method];
    if (!fn) return json(405, { error: "method_not_allowed" }, { allow: Object.keys(route).join(", ") });
    try {
      return await fn(event);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: "unauthorized" });
      logger.error("garmin: unhandled error on", path, err?.message);
      return json(500, { error: "internal_error" });
    }
  }

  return { handler, getValidAccessToken };
}

// ---------- default wiring for Lambda ----------

let defaultAppPromise = null;

async function createDefaultApp() {
  const [{ DynamoDBClient }, ddbLib, { SecretsManagerClient, GetSecretValueCommand }] = await Promise.all([
    import("@aws-sdk/client-dynamodb"),
    import("@aws-sdk/lib-dynamodb"),
    import("@aws-sdk/client-secrets-manager"),
  ]);
  const { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand } = ddbLib;
  const env = process.env;
  const TableName = env.TABLE_NAME;
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });
  const sm = new SecretsManagerClient({});

  const store = {
    async get(pk) {
      const out = await ddb.send(new GetCommand({ TableName, Key: { pk }, ConsistentRead: true }));
      return out.Item || null;
    },
    async put(item, opts = {}) {
      const input = { TableName, Item: item };
      if (opts.ifRefreshToken !== undefined) {
        input.ConditionExpression = "refreshToken = :rt";
        input.ExpressionAttributeValues = { ":rt": opts.ifRefreshToken };
      }
      try {
        await ddb.send(new PutCommand(input));
        return true;
      } catch (err) {
        if (err?.name === "ConditionalCheckFailedException") return false;
        throw err;
      }
    },
    async delete(pk) {
      const out = await ddb.send(new DeleteCommand({ TableName, Key: { pk }, ReturnValues: "ALL_OLD" }));
      return out.Attributes || null;
    },
  };

  return createApp({
    env: {
      ORIGIN_VERIFY: env.ORIGIN_VERIFY,
      SITE_ORIGIN: env.SITE_ORIGIN,
      CLERK_ISSUER: env.CLERK_ISSUER,
      REDIRECT_URI: env.REDIRECT_URI,
      REQUIRE_AZP: env.REQUIRE_AZP,
      ALLOW_LOCALHOST_AZP: env.ALLOW_LOCALHOST_AZP,
    },
    store,
    fetch: globalThis.fetch,
    async getSecret() {
      const out = await sm.send(new GetSecretValueCommand({ SecretId: env.SECRET_ID }));
      const parsed = JSON.parse(out.SecretString || "{}");
      if (!parsed.client_id || !parsed.client_secret) throw new Error("Garmin secret is missing client_id/client_secret");
      return { client_id: parsed.client_id, client_secret: parsed.client_secret };
    },
  });
}

function defaultApp() {
  if (!defaultAppPromise) {
    defaultAppPromise = createDefaultApp().catch((err) => {
      defaultAppPromise = null;
      throw err;
    });
  }
  return defaultAppPromise;
}

export async function handler(event) {
  return (await defaultApp()).handler(event);
}
