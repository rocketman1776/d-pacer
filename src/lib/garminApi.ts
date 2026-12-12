export type GarminStatus =
  | { connected: false }
  | { connected: true; permissions: string[]; connectedAt: string };

/**
 * unauthorized: the Clerk token was missing or rejected (401).
 * unavailable: there is no Garmin API here (local dev: 404 or an HTML page).
 * server: any other failed response.
 * network: the request never got an answer.
 */
export type GarminErrorKind = "unauthorized" | "unavailable" | "server" | "network";

/** The backend's own error code from a JSON {"error": ...} body, when it sent one. */
export type GarminErrorCode =
  | "invalid_workout"
  | "invalid_json"
  | "permission_missing"
  | "not_connected"
  | "reconnect_required"
  | "rate_limited"
  | "garmin_rejected"
  | "garmin_unavailable";

const ERROR_CODES: readonly string[] = [
  "invalid_workout",
  "invalid_json",
  "permission_missing",
  "not_connected",
  "reconnect_required",
  "rate_limited",
  "garmin_rejected",
  "garmin_unavailable",
];

export class GarminApiError extends Error {
  kind: GarminErrorKind;
  code?: GarminErrorCode;
  constructor(kind: GarminErrorKind, message: string, code?: GarminErrorCode) {
    super(message);
    this.name = "GarminApiError";
    this.kind = kind;
    this.code = code;
  }
}

async function errorCode(response: Response): Promise<GarminErrorCode | undefined> {
  if (!(response.headers.get("content-type") ?? "").includes("application/json")) return undefined;
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === "string" && ERROR_CODES.includes(body.error)) {
      return body.error as GarminErrorCode;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The API always lives at the site root, even when the app is served from /beta/. */
const API_ROOT = "/api/garmin";

async function request(path: string, token: string | null, init: RequestInit, fetchImpl: FetchLike): Promise<unknown> {
  if (!token) throw new GarminApiError("unauthorized", "Sign in again to manage Garmin.");
  const headers: Record<string, string> = { Accept: "application/json", Authorization: `Bearer ${token}` };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetchImpl(`${API_ROOT}${path}`, { ...init, headers });
  } catch {
    throw new GarminApiError("network", "Could not reach the server. Check your connection.");
  }

  if (response.status === 401) throw new GarminApiError("unauthorized", "Sign in again to manage Garmin.");
  if (response.status === 404 || response.status === 405) {
    throw new GarminApiError("unavailable", "Garmin is not available here.");
  }
  if (!response.ok) {
    throw new GarminApiError("server", "Garmin is not responding right now. Try again.", await errorCode(response));
  }

  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) throw new GarminApiError("unavailable", "Garmin is not available here.");
  try {
    return await response.json();
  } catch {
    throw new GarminApiError("unavailable", "Garmin is not available here.");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseGarminStatus(value: unknown): GarminStatus {
  if (!isRecord(value) || typeof value.connected !== "boolean") {
    throw new GarminApiError("server", "Garmin sent an unexpected answer. Try again.");
  }
  if (!value.connected) return { connected: false };
  const permissions = Array.isArray(value.permissions)
    ? value.permissions.filter((item): item is string => typeof item === "string")
    : [];
  const connectedAt = typeof value.connectedAt === "string" ? value.connectedAt : "";
  return { connected: true, permissions, connectedAt };
}

export async function fetchGarminStatus(token: string | null, fetchImpl: FetchLike = fetch): Promise<GarminStatus> {
  return parseGarminStatus(await request("/status", token, { method: "GET" }, fetchImpl));
}

/** Returns the Garmin URL to send the browser to. */
export async function startGarminConnect(
  token: string | null,
  returnTo: string,
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  const body = await request("/start", token, { method: "POST", body: JSON.stringify({ returnTo }) }, fetchImpl);
  if (!isRecord(body) || typeof body.url !== "string" || !/^https:\/\//i.test(body.url)) {
    throw new GarminApiError("server", "Garmin sent an unexpected answer. Try again.");
  }
  return body.url;
}

export async function disconnectGarmin(token: string | null, fetchImpl: FetchLike = fetch): Promise<GarminStatus> {
  const body = await request("/connection", token, { method: "DELETE" }, fetchImpl);
  return isRecord(body) && typeof body.connected === "boolean" ? parseGarminStatus(body) : { connected: false };
}

export interface GarminWorkoutRequest {
  name: string;
  description?: string;
  steps: { distanceMeters: number; speedLow: number; speedHigh: number; description?: string }[];
}

/** Sends a workout to the user's Garmin Connect account. Resolves to Garmin's workout id when it gives one. */
export async function sendGarminWorkout(
  token: string | null,
  payload: GarminWorkoutRequest,
  fetchImpl: FetchLike = fetch,
): Promise<number | null> {
  const body = await request("/workouts", token, { method: "POST", body: JSON.stringify(payload) }, fetchImpl);
  if (!isRecord(body)) throw new GarminApiError("server", "Garmin sent an unexpected answer. Try again.");
  return typeof body.workoutId === "number" ? body.workoutId : null;
}

/** A short message for a failed send, by backend error code. */
export function sendWorkoutErrorMessage(error: unknown): string {
  const code = error instanceof GarminApiError ? error.code : undefined;
  switch (code) {
    case "permission_missing":
      return "Allow workout import for DPACER in Garmin Connect, then try again.";
    case "reconnect_required":
    case "not_connected":
      return "Reconnect Garmin, then try again.";
    case "rate_limited":
      return "Garmin is busy. Try again in a minute.";
    case "garmin_rejected":
      return "Garmin did not accept this workout.";
    default:
      return "Could not reach Garmin. Try again.";
  }
}

export type GarminReturn = "connected" | "error";

/** Reads the ?garmin= result the backend adds when Garmin sends the user back. */
export function readGarminReturn(search: string): GarminReturn | null {
  const value = new URLSearchParams(search).get("garmin");
  return value === "connected" || value === "error" ? value : null;
}

/** The current path, query and hash with only the garmin param removed. */
export function withoutGarminParam(pathname: string, search: string, hash: string): string {
  const params = new URLSearchParams(search);
  params.delete("garmin");
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}
