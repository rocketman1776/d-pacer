import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GarminApiError,
  disconnectGarmin,
  fetchGarminStatus,
  readGarminReturn,
  startGarminConnect,
  withoutGarminParam,
} from "./garminApi";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function mockFetch(response: Response | Error) {
  const fn = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function errorKind(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error instanceof GarminApiError ? error.kind : "other";
  }
  return "none";
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchGarminStatus", () => {
  it("sends the Clerk token to the root API path", async () => {
    const fetch = mockFetch(json({ connected: false }));
    await expect(fetchGarminStatus("tok")).resolves.toEqual({ connected: false });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/garmin/status");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("reads a connected status", async () => {
    mockFetch(json({ connected: true, permissions: ["WORKOUT_IMPORT", 3], connectedAt: "2026-12-01T00:00:00Z" }));
    await expect(fetchGarminStatus("tok")).resolves.toEqual({
      connected: true,
      permissions: ["WORKOUT_IMPORT"],
      connectedAt: "2026-12-01T00:00:00Z",
    });
  });

  it("treats 401 as unauthorized", async () => {
    mockFetch(json({ error: "nope" }, 401));
    expect(await errorKind(fetchGarminStatus("tok"))).toBe("unauthorized");
  });

  it("does not call the API without a token", async () => {
    const fetch = mockFetch(json({ connected: false }));
    expect(await errorKind(fetchGarminStatus(null))).toBe("unauthorized");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("treats 404 and HTML pages as unavailable (local dev)", async () => {
    mockFetch(new Response("Not found", { status: 404 }));
    expect(await errorKind(fetchGarminStatus("tok"))).toBe("unavailable");
    mockFetch(new Response("<!doctype html><html></html>", { status: 200, headers: { "content-type": "text/html" } }));
    expect(await errorKind(fetchGarminStatus("tok"))).toBe("unavailable");
  });

  it("treats other failures as server or network errors", async () => {
    mockFetch(json({ error: "boom" }, 500));
    expect(await errorKind(fetchGarminStatus("tok"))).toBe("server");
    mockFetch(json({ hello: "world" }));
    expect(await errorKind(fetchGarminStatus("tok"))).toBe("server");
    mockFetch(new TypeError("Failed to fetch"));
    expect(await errorKind(fetchGarminStatus("tok"))).toBe("network");
  });
});

describe("startGarminConnect", () => {
  it("posts returnTo and returns the Garmin URL", async () => {
    const fetch = mockFetch(json({ url: "https://connect.garmin.com/oauth2Confirm?x=1" }));
    await expect(startGarminConnect("tok", "/beta/")).resolves.toBe("https://connect.garmin.com/oauth2Confirm?x=1");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/garmin/start");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ returnTo: "/beta/" });
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });

  it("rejects a missing or non-https URL", async () => {
    mockFetch(json({}));
    expect(await errorKind(startGarminConnect("tok", "/"))).toBe("server");
    mockFetch(json({ url: "javascript:alert(1)" }));
    expect(await errorKind(startGarminConnect("tok", "/"))).toBe("server");
  });
});

describe("disconnectGarmin", () => {
  it("sends DELETE to the connection path", async () => {
    const fetch = mockFetch(json({ connected: false }));
    await expect(disconnectGarmin("tok")).resolves.toEqual({ connected: false });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/garmin/connection");
    expect(init.method).toBe("DELETE");
  });
});

describe("Garmin return param", () => {
  it("reads only known results", () => {
    expect(readGarminReturn("?garmin=connected")).toBe("connected");
    expect(readGarminReturn("?r=half&garmin=error")).toBe("error");
    expect(readGarminReturn("?garmin=maybe")).toBeNull();
    expect(readGarminReturn("")).toBeNull();
  });

  it("removes garmin but keeps other params and the hash", () => {
    expect(withoutGarminParam("/beta/", "?r=half&garmin=connected&u=mi", "#splits")).toBe("/beta/?r=half&u=mi#splits");
    expect(withoutGarminParam("/", "?garmin=error", "")).toBe("/");
  });
});
