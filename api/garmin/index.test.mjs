import { generateKeyPairSync, createSign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  buildGarminWorkout,
  createApp,
  generateVerifier,
  normalizeReturnTo,
  permissionList,
  pkceChallenge,
  readCookie,
  safeEqual,
  stateCookieValue,
  validateWorkoutInput,
} from "./index.mjs";

const ENV = {
  TABLE_NAME: "t",
  SECRET_ID: "s",
  ORIGIN_VERIFY: "origin-secret-value",
  SITE_ORIGIN: "https://dpacer.app",
  CLERK_ISSUER: "https://clerk.dpacer.app",
  REDIRECT_URI: "https://dpacer.app/api/garmin/callback",
};

const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const NOW_SEC = Math.floor(NOW / 1000);

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KID = "test-kid";
const JWKS = { keys: [{ ...publicKey.export({ format: "jwk" }), kid: KID, use: "sig", alg: "RS256" }] };

function signJwt(payload, { key = privateKey, kid = KID } = {}) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${enc({ alg: "RS256", typ: "JWT", kid })}.${enc(payload)}`;
  const sig = createSign("RSA-SHA256").update(head).sign(key).toString("base64url");
  return `${head}.${sig}`;
}

function goodClaims(extra = {}) {
  return { iss: ENV.CLERK_ISSUER, sub: "user_123", exp: NOW_SEC + 300, nbf: NOW_SEC - 10, azp: ENV.SITE_ORIGIN, ...extra };
}

function memoryStore() {
  const items = new Map();
  return {
    items,
    async get(pk) {
      return items.has(pk) ? structuredClone(items.get(pk)) : null;
    },
    async put(item, opts = {}) {
      if (opts.ifRefreshToken !== undefined && items.get(item.pk)?.refreshToken !== opts.ifRefreshToken) return false;
      items.set(item.pk, structuredClone(item));
      return true;
    },
    async delete(pk) {
      const old = items.get(pk) ?? null;
      items.delete(pk);
      return old;
    },
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function makeApp(overrides = {}) {
  const store = memoryStore();
  const garmin = overrides.garmin || (() => jsonResponse({}, 500));
  const fetch = vi.fn(async (url, init = {}) => {
    if (String(url) === `${ENV.CLERK_ISSUER}/.well-known/jwks.json`) return jsonResponse(JWKS);
    return garmin(String(url), init);
  });
  const logger = { error: vi.fn() };
  const app = createApp({
    env: { ...ENV, ...overrides.env },
    store,
    fetch,
    now: () => NOW,
    logger,
    getSecret: async () => ({ client_id: "cid", client_secret: "csecret" }),
  });
  return { app, store, fetch, logger };
}

function event(method, rawPath, { headers = {}, query, body, cookies } = {}) {
  return {
    rawPath,
    cookies,
    requestContext: { http: { method } },
    headers: { "x-origin-verify": ENV.ORIGIN_VERIFY, ...headers },
    queryStringParameters: query,
    body,
    isBase64Encoded: false,
  };
}

/** The cookie /start sets for this state, as a Function URL event carries it. */
const stateCookie = (state) => [`__Host-dpacer_garmin=${stateCookieValue(state)}`];
const callbackEvent = (query, cookies = stateCookie(query.state)) =>
  event("GET", "/api/garmin/callback", { query, cookies });

describe("PKCE", () => {
  it("matches the RFC 7636 appendix B example", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("generates 64-char verifiers from the unreserved set", () => {
    const v = generateVerifier();
    expect(v).toHaveLength(64);
    expect(v).toMatch(/^[A-Za-z0-9\-._~]+$/);
  });
});

describe("origin verify", () => {
  it("rejects requests without the exact header value", async () => {
    const { app } = makeApp();
    const missing = event("GET", "/api/garmin/status");
    delete missing.headers["x-origin-verify"];
    expect((await app.handler(missing)).statusCode).toBe(403);
    const wrong = event("GET", "/api/garmin/status", { headers: { "x-origin-verify": "origin-secret-valuX" } });
    expect((await app.handler(wrong)).statusCode).toBe(403);
    const prefix = event("GET", "/api/garmin/status", { headers: { "x-origin-verify": "origin-secret" } });
    expect((await app.handler(prefix)).statusCode).toBe(403);
  });

  it("compares in constant time and fails closed on empty values", () => {
    expect(safeEqual("a", "a")).toBe(true);
    expect(safeEqual("", "")).toBe(false);
    expect(safeEqual(undefined, "a")).toBe(false);
  });

  it("lets a correct header through to routing", async () => {
    const { app } = makeApp();
    const res = await app.handler(event("GET", "/api/garmin/nope"));
    expect(res.statusCode).toBe(404);
    expect(res.headers["content-type"]).toBe("application/json");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect((await app.handler(event("GET", "/api/garmin/start"))).statusCode).toBe(405);
  });
});

describe("returnTo whitelist", () => {
  it("allows only / and /beta/", () => {
    expect(normalizeReturnTo("/")).toBe("/");
    expect(normalizeReturnTo("/beta/")).toBe("/beta/");
    expect(normalizeReturnTo("https://evil.example")).toBe("/");
    expect(normalizeReturnTo("//evil.example")).toBe("/");
    expect(normalizeReturnTo("/beta")).toBe("/");
    expect(normalizeReturnTo(undefined)).toBe("/");
  });

  it("start stores the state with a whitelisted returnTo and returns the authorize URL", async () => {
    const { app, store } = makeApp();
    const auth = { authorization: `Bearer ${signJwt(goodClaims())}` };
    const res = await app.handler(
      event("POST", "/api/garmin/start", { headers: auth, body: JSON.stringify({ returnTo: "https://evil.example" }) }),
    );
    expect(res.statusCode).toBe(200);
    const url = new URL(JSON.parse(res.body).url);
    expect(url.origin + url.pathname).toBe("https://connect.garmin.com/oauth2Confirm");
    expect(url.searchParams.get("client_id")).toBe("cid");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(ENV.REDIRECT_URI);
    const state = url.searchParams.get("state");
    const item = store.items.get(`state#${state}`);
    expect(item.returnTo).toBe("/");
    expect(item.clerkUserId).toBe("user_123");
    expect(item.ttl).toBe(NOW_SEC + 600);
    expect(url.searchParams.get("code_challenge")).toBe(pkceChallenge(item.verifier));
    expect(res.cookies).toEqual([
      `__Host-dpacer_garmin=${stateCookieValue(state)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`,
    ]);

    const beta = await app.handler(
      event("POST", "/api/garmin/start", { headers: auth, body: JSON.stringify({ returnTo: "/beta/" }) }),
    );
    const betaState = new URL(JSON.parse(beta.body).url).searchParams.get("state");
    expect(store.items.get(`state#${betaState}`).returnTo).toBe("/beta/");
  });
});

describe("callback", () => {
  it("rejects an unknown state with ?garmin=error", async () => {
    const { app, fetch } = makeApp();
    const res = await app.handler(callbackEvent({ code: "abc", state: "nope" }));
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("https://dpacer.app/?garmin=error");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an expired state and uses its returnTo", async () => {
    const { app, store } = makeApp();
    store.items.set("state#old", { pk: "state#old", clerkUserId: "u", verifier: "v", returnTo: "/beta/", ttl: NOW_SEC - 1 });
    const res = await app.handler(callbackEvent({ code: "abc", state: "old" }));
    expect(res.headers.location).toBe("https://dpacer.app/beta/?garmin=error");
    expect(store.items.has("state#old")).toBe(false);
  });

  it("connects, stores tokens, and the state is single-use", async () => {
    const calls = [];
    const garmin = (url, init) => {
      calls.push({ url, init });
      if (url.endsWith("/oauth/token")) {
        return jsonResponse({
          access_token: "AT1",
          refresh_token: "RT1",
          expires_in: 86400,
          refresh_token_expires_in: 7776000,
          scope: "x",
        });
      }
      if (url.endsWith("/user/id")) return jsonResponse({ userId: "g-1" });
      if (url.endsWith("/user/permissions")) return jsonResponse({ permissions: ["ACTIVITY_EXPORT"] });
      return jsonResponse({}, 500);
    };
    const { app, store } = makeApp({ garmin });
    store.items.set("state#s1", { pk: "state#s1", clerkUserId: "user_123", verifier: "VER", returnTo: "/beta/", ttl: NOW_SEC + 100 });
    const res = await app.handler(callbackEvent({ code: "CODE", state: "s1" }));
    expect(res.headers.location).toBe("https://dpacer.app/beta/?garmin=connected");
    const tokenBody = new URLSearchParams(calls[0].init.body);
    expect(Object.fromEntries(tokenBody)).toEqual({
      grant_type: "authorization_code",
      code: "CODE",
      code_verifier: "VER",
      redirect_uri: ENV.REDIRECT_URI,
      client_id: "cid",
      client_secret: "csecret",
    });
    const user = store.items.get("user#user_123");
    expect(user).toMatchObject({
      garminUserId: "g-1",
      accessToken: "AT1",
      refreshToken: "RT1",
      accessTokenExpiresAt: NOW_SEC + 86400,
      permissions: ["ACTIVITY_EXPORT"],
    });
    expect(store.items.get("garmin#g-1")).toEqual({ pk: "garmin#g-1", clerkUserId: "user_123" });

    const replay = await app.handler(callbackEvent({ code: "CODE", state: "s1" }));
    expect(replay.headers.location).toBe("https://dpacer.app/?garmin=error");

    const auth = { authorization: `Bearer ${signJwt(goodClaims())}` };
    const st = await app.handler(event("GET", "/api/garmin/status", { headers: auth }));
    expect(JSON.parse(st.body)).toEqual({ connected: true, permissions: ["ACTIVITY_EXPORT"], connectedAt: new Date(NOW).toISOString() });
    expect(st.body).not.toContain("AT1");
  });

  describe("state cookie", () => {
    const tokenGarmin = (url) => {
      if (url.endsWith("/oauth/token")) return jsonResponse({ access_token: "AT1", refresh_token: "RT1", expires_in: 86400 });
      if (url.endsWith("/user/id")) return jsonResponse({ userId: "g-1" });
      if (url.endsWith("/user/permissions")) return jsonResponse({ permissions: ["WORKOUT_IMPORT"] });
      return jsonResponse({}, 500);
    };
    const seeded = () => {
      const made = makeApp({ garmin: tokenGarmin });
      made.store.items.set("state#s9", { pk: "state#s9", clerkUserId: "user_123", verifier: "V", returnTo: "/", ttl: NOW_SEC + 100 });
      return made;
    };
    const CLEARED = ["__Host-dpacer_garmin=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"];

    it("connects with the matching cookie and clears it", async () => {
      const { app, store } = seeded();
      const res = await app.handler(callbackEvent({ code: "C", state: "s9" }));
      expect(res.headers.location).toBe("https://dpacer.app/?garmin=connected");
      expect(res.cookies).toEqual(CLEARED);
      expect(store.items.has("user#user_123")).toBe(true);
    });

    it("also reads the cookie from a plain Cookie header", async () => {
      const { app } = seeded();
      const ev = event("GET", "/api/garmin/callback", {
        query: { code: "C", state: "s9" },
        headers: { cookie: `a=1; __Host-dpacer_garmin=${stateCookieValue("s9")}; b=2` },
      });
      expect((await app.handler(ev)).headers.location).toBe("https://dpacer.app/?garmin=connected");
    });

    it("fails without the cookie, leaves the state unused, calls nothing, and clears the cookie", async () => {
      const { app, store, fetch } = seeded();
      const res = await app.handler(callbackEvent({ code: "C", state: "s9" }, []));
      expect(res.headers.location).toBe("https://dpacer.app/?garmin=error");
      expect(res.cookies).toEqual(CLEARED);
      expect(store.items.has("state#s9")).toBe(true);
      expect(store.items.has("user#user_123")).toBe(false);
      expect(fetch).not.toHaveBeenCalled();
    });

    it("fails with a cookie for another state", async () => {
      const { app, store, fetch } = seeded();
      const res = await app.handler(callbackEvent({ code: "C", state: "s9" }, stateCookie("attacker-state")));
      expect(res.headers.location).toBe("https://dpacer.app/?garmin=error");
      expect(res.cookies).toEqual(CLEARED);
      expect(store.items.has("user#user_123")).toBe(false);
      expect(fetch).not.toHaveBeenCalled();
    });

    it("readCookie handles missing and odd input", () => {
      expect(readCookie({}, "x")).toBeUndefined();
      expect(readCookie({ cookies: ["x=1"], headers: {} }, "x")).toBe("1");
      expect(readCookie({ headers: { cookie: "xx=1; x = 2" } }, "x")).toBe("2");
    });
  });

  it("redirects with error when Garmin reports an error", async () => {
    const { app, store } = makeApp();
    store.items.set("state#s2", { pk: "state#s2", clerkUserId: "u", verifier: "v", returnTo: "/", ttl: NOW_SEC + 100 });
    const res = await app.handler(
      callbackEvent({ error: "access_denied", error_description: "secret", state: "s2" }),
    );
    expect(res.headers.location).toBe("https://dpacer.app/?garmin=error");
  });
});

describe("disconnect and token refresh", () => {
  it("refreshes an expired token, deregisters, and deletes both items", async () => {
    const calls = [];
    const garmin = (url, init) => {
      calls.push({ url, init });
      if (url.endsWith("/oauth/token")) {
        return jsonResponse({ access_token: "AT2", refresh_token: "RT2", expires_in: 86400, refresh_token_expires_in: 1000 });
      }
      if (url.endsWith("/user/registration")) return new Response(null, { status: 404 });
      return jsonResponse({}, 500);
    };
    const { app, store } = makeApp({ garmin });
    store.items.set("user#user_123", {
      pk: "user#user_123",
      garminUserId: "g-1",
      accessToken: "AT1",
      accessTokenExpiresAt: NOW_SEC + 500, // inside the 600 s early-expiry window
      refreshToken: "RT1",
      refreshTokenExpiresAt: NOW_SEC + 10000,
    });
    store.items.set("garmin#g-1", { pk: "garmin#g-1", clerkUserId: "user_123" });
    const auth = { authorization: `Bearer ${signJwt(goodClaims())}` };
    const res = await app.handler(event("DELETE", "/api/garmin/connection", { headers: auth }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ connected: false });
    expect(new URLSearchParams(calls[0].init.body).get("refresh_token")).toBe("RT1");
    expect(calls[1].init.method).toBe("DELETE");
    expect(calls[1].init.headers.authorization).toBe("Bearer AT2");
    expect(store.items.size).toBe(0);
  });

  it("getValidAccessToken returns the stored token when fresh and saves rotated tokens on refresh", async () => {
    const garmin = () => jsonResponse({ access_token: "AT9", refresh_token: "RT9", expires_in: 86400 });
    const { app, store } = makeApp({ garmin });
    expect(await app.getValidAccessToken("nobody")).toBeNull();
    store.items.set("user#a", { pk: "user#a", accessToken: "FRESH", accessTokenExpiresAt: NOW_SEC + 5000, refreshToken: "R" });
    expect(await app.getValidAccessToken("a")).toBe("FRESH");
    store.items.set("user#b", { pk: "user#b", accessToken: "OLD", accessTokenExpiresAt: NOW_SEC - 1, refreshToken: "R" });
    expect(await app.getValidAccessToken("b")).toBe("AT9");
    expect(store.items.get("user#b")).toMatchObject({ accessToken: "AT9", refreshToken: "RT9" });
  });
});

describe("Clerk JWT verification", () => {
  const statusWith = async (token) => {
    const { app } = makeApp();
    return app.handler(event("GET", "/api/garmin/status", { headers: { authorization: `Bearer ${token}` } }));
  };

  it("accepts a token signed by the JWKS key", async () => {
    const res = await statusWith(signJwt(goodClaims()));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ connected: false });
  });

  it("accepts tokens without azp unless REQUIRE_AZP=1", async () => {
    expect((await statusWith(signJwt(goodClaims({ azp: undefined })))).statusCode).toBe(200);
    const { app } = makeApp({ env: { REQUIRE_AZP: "1" } });
    const noAzp = { authorization: `Bearer ${signJwt(goodClaims({ azp: undefined }))}` };
    expect((await app.handler(event("GET", "/api/garmin/status", { headers: noAzp }))).statusCode).toBe(401);
    const ok = { authorization: `Bearer ${signJwt(goodClaims())}` };
    expect((await app.handler(event("GET", "/api/garmin/status", { headers: ok }))).statusCode).toBe(200);
  });

  it("accepts localhost azp only with ALLOW_LOCALHOST_AZP=1", async () => {
    const localhost = signJwt(goodClaims({ azp: "http://localhost:8443" }));
    expect((await statusWith(localhost)).statusCode).toBe(401);
    const { app } = makeApp({ env: { ALLOW_LOCALHOST_AZP: "1" } });
    const res = await app.handler(event("GET", "/api/garmin/status", { headers: { authorization: `Bearer ${localhost}` } }));
    expect(res.statusCode).toBe(200);
  });

  it("allows 60 s of clock leeway", async () => {
    expect((await statusWith(signJwt(goodClaims({ exp: NOW_SEC - 30 })))).statusCode).toBe(200);
    expect((await statusWith(signJwt(goodClaims({ nbf: NOW_SEC + 30 })))).statusCode).toBe(200);
  });

  it("rejects wrong issuer", async () => {
    expect((await statusWith(signJwt(goodClaims({ iss: "https://evil.example" })))).statusCode).toBe(401);
  });

  it("rejects expired and not-yet-valid tokens", async () => {
    expect((await statusWith(signJwt(goodClaims({ exp: NOW_SEC - 120 })))).statusCode).toBe(401);
    expect((await statusWith(signJwt(goodClaims({ nbf: NOW_SEC + 120 })))).statusCode).toBe(401);
  });

  it("rejects a bad signature", async () => {
    expect((await statusWith(signJwt(goodClaims(), { key: other.privateKey }))).statusCode).toBe(401);
    const good = signJwt(goodClaims());
    const tampered = good.split(".");
    tampered[1] = Buffer.from(JSON.stringify(goodClaims({ sub: "someone_else" }))).toString("base64url");
    expect((await statusWith(tampered.join("."))).statusCode).toBe(401);
  });

  it("rejects bad azp, unknown kid, missing header, and alg none", async () => {
    expect((await statusWith(signJwt(goodClaims({ azp: "https://evil.example" })))).statusCode).toBe(401);
    expect((await statusWith(signJwt(goodClaims(), { kid: "other" }))).statusCode).toBe(401);
    const { app } = makeApp();
    expect((await app.handler(event("GET", "/api/garmin/status"))).statusCode).toBe(401);
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    expect((await statusWith(`${enc({ alg: "none", kid: KID })}.${enc(goodClaims())}.`)).statusCode).toBe(401);
  });
});

describe("permissionList", () => {
  it("reads Garmin's object reply, a bare array, and junk", () => {
    expect(permissionList({ permissions: ["ACTIVITY_EXPORT", "HEALTH_EXPORT", 7] })).toEqual(["ACTIVITY_EXPORT", "HEALTH_EXPORT"]);
    expect(permissionList(["WORKOUT_IMPORT"])).toEqual(["WORKOUT_IMPORT"]);
    expect(permissionList(null)).toEqual([]);
    expect(permissionList({})).toEqual([]);
  });
});

const WORKOUT_URL = "https://apis.garmin.com/workoutportal/workout/v2";

function goodWorkout(extra = {}) {
  return {
    name: "  Tempo 5K  ",
    description: "Steady effort",
    steps: [
      { distanceMeters: 1000, speedLow: 3.2, speedHigh: 3.4, description: "Warm up" },
      { distanceMeters: 4000.456, speedLow: 3.9, speedHigh: 4.1 },
    ],
    ...extra,
  };
}

function goodStep(extra = {}) {
  return { distanceMeters: 1000, speedLow: 3, speedHigh: 3.5, ...extra };
}

describe("validateWorkoutInput", () => {
  it("accepts and cleans a good workout", () => {
    expect(validateWorkoutInput(goodWorkout())).toEqual({
      name: "Tempo 5K",
      description: "Steady effort",
      steps: [
        { distanceMeters: 1000, speedLow: 3.2, speedHigh: 3.4, description: "Warm up" },
        { distanceMeters: 4000.456, speedLow: 3.9, speedHigh: 4.1, description: null },
      ],
    });
  });

  it("treats missing descriptions as null and truncates long text", () => {
    const out = validateWorkoutInput({
      name: "n".repeat(150),
      description: "d".repeat(2000),
      steps: [goodStep({ description: "s".repeat(600) })],
    });
    expect(out.name).toHaveLength(100);
    expect(out.description).toHaveLength(1024);
    expect(out.steps[0].description).toHaveLength(512);
    expect(validateWorkoutInput({ name: "x", steps: [goodStep()] }).description).toBeNull();
    expect(validateWorkoutInput({ name: "x", description: null, steps: [goodStep()] }).description).toBeNull();
  });

  it("accepts boundary values and equal low/high speeds", () => {
    expect(validateWorkoutInput({ name: "x", steps: [{ distanceMeters: 1, speedLow: 0.5, speedHigh: 0.5 }] })).not.toBeNull();
    expect(validateWorkoutInput({ name: "x", steps: [{ distanceMeters: 100000, speedLow: 12, speedHigh: 12 }] })).not.toBeNull();
    expect(validateWorkoutInput({ name: "x", steps: Array.from({ length: 100 }, () => goodStep()) })).not.toBeNull();
  });

  it("rejects bad top-level values", () => {
    for (const body of [null, undefined, "x", 5, [], true]) expect(validateWorkoutInput(body)).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ name: undefined }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ name: "   " }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ name: 7 }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ description: 7 }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ description: {} }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ steps: undefined }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ steps: {} }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ steps: [] }))).toBeNull();
    expect(validateWorkoutInput(goodWorkout({ steps: Array.from({ length: 101 }, () => goodStep()) }))).toBeNull();
  });

  it("rejects bad steps", () => {
    const bad = [
      null,
      "step",
      [1000, 3, 4],
      goodStep({ distanceMeters: "1000" }),
      goodStep({ distanceMeters: 0.5 }),
      goodStep({ distanceMeters: 100001 }),
      goodStep({ distanceMeters: NaN }),
      goodStep({ distanceMeters: Infinity }),
      goodStep({ distanceMeters: undefined }),
      goodStep({ speedLow: "3" }),
      goodStep({ speedHigh: null }),
      goodStep({ speedLow: 0.4 }),
      goodStep({ speedHigh: 12.1 }),
      goodStep({ speedLow: 4, speedHigh: 3 }),
      goodStep({ description: 5 }),
    ];
    for (const step of bad) expect(validateWorkoutInput({ name: "x", steps: [goodStep(), step] })).toBeNull();
  });
});

describe("buildGarminWorkout", () => {
  it("builds a running workout with ordered distance steps and pace targets", () => {
    const payload = buildGarminWorkout(validateWorkoutInput(goodWorkout()));
    expect(payload).not.toHaveProperty("workoutId");
    expect(payload).not.toHaveProperty("ownerId");
    expect(payload).toMatchObject({
      workoutName: "Tempo 5K",
      description: "Steady effort",
      sport: "RUNNING",
      workoutProvider: "DPACER",
      workoutSourceId: "DPACER",
      isSessionTransitionEnabled: false,
      poolLength: null,
      poolLengthUnit: null,
    });
    expect(payload.segments).toHaveLength(1);
    const [segment] = payload.segments;
    expect(segment).toMatchObject({ segmentOrder: 1, sport: "RUNNING", poolLength: null, poolLengthUnit: null });
    expect(segment.steps).toEqual([
      {
        type: "WorkoutStep",
        stepOrder: 1,
        intensity: "ACTIVE",
        description: "Warm up",
        durationType: "DISTANCE",
        durationValue: 1000,
        durationValueType: "METER",
        targetType: "PACE",
        targetValue: null,
        targetValueLow: 3.2,
        targetValueHigh: 3.4,
        targetValueType: null,
      },
      {
        type: "WorkoutStep",
        stepOrder: 2,
        intensity: "ACTIVE",
        description: null,
        durationType: "DISTANCE",
        durationValue: 4000.46,
        durationValueType: "METER",
        targetType: "PACE",
        targetValue: null,
        targetValueLow: 3.9,
        targetValueHigh: 4.1,
        targetValueType: null,
      },
    ]);
  });

  it("uses null for a missing workout description", () => {
    expect(buildGarminWorkout({ name: "x", steps: [goodStep()] }).description).toBeNull();
  });
});

describe("POST /api/garmin/workouts", () => {
  const auth = () => ({ authorization: `Bearer ${signJwt(goodClaims())}` });
  const post = (app, body) =>
    app.handler(
      event("POST", "/api/garmin/workouts", {
        headers: auth(),
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  const connect = (store, extra = {}) =>
    store.items.set("user#user_123", {
      pk: "user#user_123",
      garminUserId: "g-1",
      accessToken: "AT1",
      accessTokenExpiresAt: NOW_SEC + 5000,
      refreshToken: "RT1",
      refreshTokenExpiresAt: NOW_SEC + 100000,
      permissions: ["ACTIVITY_EXPORT", "WORKOUT_IMPORT"],
      ...extra,
    });
  const workoutCalls = (fetch) => fetch.mock.calls.filter(([url]) => String(url) === WORKOUT_URL);

  it("sends the workout to Garmin and returns its id", async () => {
    const calls = [];
    const garmin = (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ workoutId: 98765, ownerId: 1 });
    };
    const { app, store } = makeApp({ garmin });
    connect(store);
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ workoutId: 98765 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(WORKOUT_URL);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.headers.authorization).toBe("Bearer AT1");
    expect(calls[0].init.headers["content-type"]).toBe("application/json");
    expect(calls[0].init.headers.accept).toBe("application/json");
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(calls[0].init.body)).toEqual(buildGarminWorkout(validateWorkoutInput(goodWorkout())));
    expect(res.body).not.toContain("AT1");
  });

  it("returns a null id when Garmin answers 204 with no body", async () => {
    const { app, store } = makeApp({ garmin: () => new Response(null, { status: 204 }) });
    connect(store);
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ workoutId: null });
  });

  it("requires a signed-in user", async () => {
    const { app, fetch } = makeApp();
    const res = await app.handler(event("POST", "/api/garmin/workouts", { body: JSON.stringify(goodWorkout()) }));
    expect(res.statusCode).toBe(401);
    expect(workoutCalls(fetch)).toHaveLength(0);
  });

  it("rejects other methods with 405", async () => {
    const { app } = makeApp();
    const res = await app.handler(event("GET", "/api/garmin/workouts", { headers: auth() }));
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toBe("POST");
  });

  it("returns 400 for bad JSON and invalid workouts", async () => {
    const { app, store, fetch } = makeApp();
    connect(store);
    const badJson = await post(app, "{nope");
    expect(badJson.statusCode).toBe(400);
    expect(JSON.parse(badJson.body)).toEqual({ error: "invalid_json" });
    const empty = await post(app, "");
    expect(JSON.parse(empty.body)).toEqual({ error: "invalid_json" });
    const invalid = await post(app, goodWorkout({ steps: [] }));
    expect(invalid.statusCode).toBe(400);
    expect(JSON.parse(invalid.body)).toEqual({ error: "invalid_workout" });
    expect(JSON.parse((await post(app, "[]")).body)).toEqual({ error: "invalid_workout" });
    expect(workoutCalls(fetch)).toHaveLength(0);
  });

  it("returns 409 not_connected when the user has no Garmin connection", async () => {
    const { app, fetch } = makeApp();
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body)).toEqual({ error: "not_connected" });
    expect(workoutCalls(fetch)).toHaveLength(0);
  });

  it("returns 403 without calling Garmin when WORKOUT_IMPORT is not granted", async () => {
    const { app, store, fetch } = makeApp();
    connect(store, { permissions: ["ACTIVITY_EXPORT"] });
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(403);
    expect(JSON.parse(res.body)).toEqual({ error: "permission_missing" });
    expect(workoutCalls(fetch)).toHaveLength(0);
  });

  it("tries Garmin when no permissions list is stored", async () => {
    const { app, store } = makeApp({ garmin: () => jsonResponse({ workoutId: 1 }) });
    connect(store, { permissions: undefined });
    expect((await post(app, goodWorkout())).statusCode).toBe(200);
  });

  it("returns 409 reconnect_required when the refresh token has expired", async () => {
    const { app, store, fetch } = makeApp();
    connect(store, { accessTokenExpiresAt: NOW_SEC - 1, refreshTokenExpiresAt: NOW_SEC - 1 });
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body)).toEqual({ error: "reconnect_required" });
    expect(workoutCalls(fetch)).toHaveLength(0);
  });

  it("refreshes an expired access token before sending", async () => {
    const calls = [];
    const garmin = (url, init) => {
      calls.push({ url, init });
      if (url.endsWith("/oauth/token")) {
        return jsonResponse({ access_token: "AT2", refresh_token: "RT2", expires_in: 86400 });
      }
      if (url === WORKOUT_URL) return jsonResponse({ workoutId: 5 });
      return jsonResponse({}, 500);
    };
    const { app, store } = makeApp({ garmin });
    connect(store, { accessTokenExpiresAt: NOW_SEC + 100 });
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ workoutId: 5 });
    expect(calls.map((c) => c.url)).toEqual(["https://connectapi.garmin.com/di-oauth2-service/oauth/token", WORKOUT_URL]);
    expect(new URLSearchParams(calls[0].init.body).get("refresh_token")).toBe("RT1");
    expect(calls[1].init.headers.authorization).toBe("Bearer AT2");
    expect(store.items.get("user#user_123")).toMatchObject({ accessToken: "AT2", refreshToken: "RT2" });
  });

  it.each([
    [401, 409, "reconnect_required"],
    [412, 403, "permission_missing"],
    [429, 429, "rate_limited"],
    [400, 502, "garmin_rejected"],
    [500, 502, "garmin_unavailable"],
    [503, 502, "garmin_unavailable"],
  ])("maps Garmin %i to %i %s", async (garminStatus, status, error) => {
    const { app, store } = makeApp({ garmin: () => jsonResponse({ message: "nope" }, garminStatus) });
    connect(store);
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(status);
    expect(JSON.parse(res.body)).toEqual({ error });
  });

  it("logs Garmin's 400 reply, capped at 500 characters, without the token", async () => {
    const longBody = "x".repeat(800);
    const { app, store, logger } = makeApp({ garmin: () => new Response(longBody, { status: 400 }) });
    connect(store);
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(502);
    const logged = logger.error.mock.calls.find((args) => args.includes(400));
    expect(logged).toBeDefined();
    expect(logged).toContain("x".repeat(500));
    expect(logged.join(" ")).not.toContain("x".repeat(501));
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("AT1");
  });

  it("returns 502 garmin_unavailable when the request fails", async () => {
    const { app, store } = makeApp({
      garmin: () => {
        throw new TypeError("fetch failed");
      },
    });
    connect(store);
    const res = await post(app, goodWorkout());
    expect(res.statusCode).toBe(502);
    expect(JSON.parse(res.body)).toEqual({ error: "garmin_unavailable" });
  });
});
