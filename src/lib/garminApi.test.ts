import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GarminApiError,
  disconnectGarmin,
  fetchGarminStatus,
  readGarminReturn,
  sendGarminWorkout,
  sendWorkoutErrorMessage,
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

describe("sendGarminWorkout", () => {
  const payload = {
    name: "Park 5K",
    description: "Steady pace · finish 25:00",
    steps: [{ distanceMeters: 5000, speedLow: 3.226, speedHigh: 3.449, description: "0-5 km · 5:00/km, finish 25:00" }],
  };

  async function failure(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (error) {
      return error;
    }
    throw new Error("expected a failure");
  }

  it("posts the workout as JSON to the root API path", async () => {
    const fetch = mockFetch(json({ workoutId: 42 }));
    await expect(sendGarminWorkout("tok", payload)).resolves.toBe(42);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/garmin/workouts");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer tok");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual(payload);
  });

  it("accepts a null workout id", async () => {
    mockFetch(json({ workoutId: null }));
    await expect(sendGarminWorkout("tok", payload)).resolves.toBeNull();
  });

  it("needs a token", async () => {
    const fetch = mockFetch(json({ workoutId: 1 }));
    expect(await errorKind(sendGarminWorkout(null, payload))).toBe("unauthorized");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [403, "permission_missing", "Allow workout import for DPACER in Garmin Connect, then try again."],
    [409, "not_connected", "Reconnect Garmin, then try again."],
    [409, "reconnect_required", "Reconnect Garmin, then try again."],
    [429, "rate_limited", "Garmin is busy. Try again in a minute."],
    [502, "garmin_rejected", "Garmin did not accept this workout."],
    [502, "garmin_unavailable", "Could not reach Garmin. Try again."],
    [400, "invalid_workout", "Could not reach Garmin. Try again."],
  ])("reads a %i %s answer", async (status, code, message) => {
    mockFetch(json({ error: code }, status));
    const error = await failure(sendGarminWorkout("tok", payload));
    expect(error).toBeInstanceOf(GarminApiError);
    expect((error as GarminApiError).kind).toBe("server");
    expect((error as GarminApiError).code).toBe(code);
    expect(sendWorkoutErrorMessage(error)).toBe(message);
  });

  it("ignores unknown error codes", async () => {
    mockFetch(json({ error: "something_else" }, 500));
    const error = await failure(sendGarminWorkout("tok", payload));
    expect((error as GarminApiError).code).toBeUndefined();
    expect(sendWorkoutErrorMessage(error)).toBe("Could not reach Garmin. Try again.");
  });

  it("treats 404 and HTML as unavailable", async () => {
    mockFetch(new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html" } }));
    expect(await errorKind(sendGarminWorkout("tok", payload))).toBe("unavailable");
    mockFetch(new Response("nope", { status: 404 }));
    expect(await errorKind(sendGarminWorkout("tok", payload))).toBe("unavailable");
  });

  it("reports network failures", async () => {
    mockFetch(new TypeError("offline"));
    const error = await failure(sendGarminWorkout("tok", payload));
    expect((error as GarminApiError).kind).toBe("network");
    expect(sendWorkoutErrorMessage(error)).toBe("Could not reach Garmin. Try again.");
  });
});
