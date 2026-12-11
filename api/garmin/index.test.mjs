import { generateKeyPairSync, createSign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createApp, generateVerifier, normalizeReturnTo, permissionList, pkceChallenge, safeEqual } from "./index.mjs";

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
    env: ENV,
    store,
    fetch,
    now: () => NOW,
    logger,
    getSecret: async () => ({ client_id: "cid", client_secret: "csecret" }),
  });
  return { app, store, fetch, logger };
}

function event(method, rawPath, { headers = {}, query, body } = {}) {
  return {
    rawPath,
    requestContext: { http: { method } },
    headers: { "x-origin-verify": ENV.ORIGIN_VERIFY, ...headers },
    queryStringParameters: query,
    body,
    isBase64Encoded: false,
  };
}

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
    const res = await app.handler(event("GET", "/api/garmin/callback", { query: { code: "abc", state: "nope" } }));
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("https://dpacer.app/?garmin=error");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an expired state and uses its returnTo", async () => {
    const { app, store } = makeApp();
    store.items.set("state#old", { pk: "state#old", clerkUserId: "u", verifier: "v", returnTo: "/beta/", ttl: NOW_SEC - 1 });
    const res = await app.handler(event("GET", "/api/garmin/callback", { query: { code: "abc", state: "old" } }));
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
    const res = await app.handler(event("GET", "/api/garmin/callback", { query: { code: "CODE", state: "s1" } }));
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

    const replay = await app.handler(event("GET", "/api/garmin/callback", { query: { code: "CODE", state: "s1" } }));
    expect(replay.headers.location).toBe("https://dpacer.app/?garmin=error");

    const auth = { authorization: `Bearer ${signJwt(goodClaims())}` };
    const st = await app.handler(event("GET", "/api/garmin/status", { headers: auth }));
    expect(JSON.parse(st.body)).toEqual({ connected: true, permissions: ["ACTIVITY_EXPORT"], connectedAt: new Date(NOW).toISOString() });
    expect(st.body).not.toContain("AT1");
  });

  it("redirects with error when Garmin reports an error", async () => {
    const { app, store } = makeApp();
    store.items.set("state#s2", { pk: "state#s2", clerkUserId: "u", verifier: "v", returnTo: "/", ttl: NOW_SEC + 100 });
    const res = await app.handler(
      event("GET", "/api/garmin/callback", { query: { error: "access_denied", error_description: "secret", state: "s2" } }),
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

  it("accepts localhost azp and tokens without azp", async () => {
    expect((await statusWith(signJwt(goodClaims({ azp: "http://localhost:8443" })))).statusCode).toBe(200);
    expect((await statusWith(signJwt(goodClaims({ azp: undefined })))).statusCode).toBe(200);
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
