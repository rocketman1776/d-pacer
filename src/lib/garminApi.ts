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

export class GarminApiError extends Error {
  kind: GarminErrorKind;
  constructor(kind: GarminErrorKind, message: string) {
    super(message);
    this.name = "GarminApiError";
    this.kind = kind;
  }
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
  if (!response.ok) throw new GarminApiError("server", "Garmin is not responding right now. Try again.");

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
