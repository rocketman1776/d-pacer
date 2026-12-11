import { useAuth } from "@clerk/react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GarminApiError,
  disconnectGarmin,
  fetchGarminStatus,
  readGarminReturn,
  startGarminConnect,
  withoutGarminParam,
  type GarminReturn,
} from "../lib/garminApi";
import { useGarminLink } from "../lib/garminLink";

type View =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "disconnected" }
  | { kind: "connecting" }
  | { kind: "connected" }
  | { kind: "disconnecting" }
  | { kind: "error"; message: string };

function errorMessage(error: unknown) {
  return error instanceof GarminApiError ? error.message : "Something went wrong. Try again.";
}

/** Must render inside ClerkProvider, for signed-in users only. */
export default function GarminConnect() {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [view, setView] = useState<View>({ kind: "loading" });
  const [returned] = useState<GarminReturn | null>(() =>
    typeof window === "undefined" ? null : readGarminReturn(window.location.search),
  );
  const [notice, setNotice] = useState(() =>
    returned === "connected" ? "Garmin connected." : returned === "error" ? "Could not connect Garmin. Try again." : "",
  );

  // Show the result once, then drop ?garmin= so a reload does not repeat it.
  useEffect(() => {
    if (!returned) return;
    const { pathname, search, hash } = window.location;
    window.history.replaceState(window.history.state, "", withoutGarminParam(pathname, search, hash));
  }, [returned]);

  const connected = view.kind === "connected" || view.kind === "disconnecting";
  const setLinked = useGarminLink()?.setConnected;
  useEffect(() => {
    setLinked?.(connected);
  }, [connected, setLinked]);
  useEffect(() => () => setLinked?.(false), [setLinked]);

  const load = useCallback(async () => {
    setView({ kind: "loading" });
    try {
      const status = await fetchGarminStatus(await getTokenRef.current());
      setView({ kind: status.connected ? "connected" : "disconnected" });
    } catch (error) {
      if (error instanceof GarminApiError && error.kind === "unavailable") setView({ kind: "unavailable" });
      else setView({ kind: "error", message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const connect = async () => {
    setNotice("");
    setView({ kind: "connecting" });
    try {
      const url = await startGarminConnect(await getTokenRef.current(), import.meta.env.BASE_URL);
      window.location.assign(url);
    } catch (error) {
      setView({ kind: "error", message: errorMessage(error) });
    }
  };

  const disconnect = async () => {
    if (!window.confirm("Disconnect Garmin from DPACER?")) return;
    setNotice("");
    setView({ kind: "disconnecting" });
    try {
      await disconnectGarmin(await getTokenRef.current());
      setView({ kind: "disconnected" });
      setNotice("Garmin disconnected.");
    } catch (error) {
      setView({ kind: "error", message: errorMessage(error) });
    }
  };

  if (view.kind === "unavailable") {
    return notice ? (
      <p aria-live="polite" className="saved-run-status">
        {notice}
      </p>
    ) : null;
  }

  return (
    <div aria-busy={view.kind === "loading"} className="garmin-connect">
      <div className="garmin-connect-row">
        <div className="garmin-connect-text">
          <strong>{connected ? "Garmin connected" : "Garmin"}</strong>
          <span>
            {view.kind === "loading"
              ? "Checking your Garmin connection…"
              : view.kind === "error"
                ? view.message
                : connected
                  ? "Your DPACER account is linked to Garmin Connect."
                  : "Link your Garmin Connect account to DPACER."}
          </span>
        </div>
        {view.kind === "error" ? (
          <button className="auth-button" onClick={() => void load()} type="button">
            Retry
          </button>
        ) : connected ? (
          <button
            className="garmin-connect-disconnect"
            disabled={view.kind === "disconnecting"}
            onClick={() => void disconnect()}
            type="button"
          >
            {view.kind === "disconnecting" ? "Disconnecting…" : "Disconnect"}
          </button>
        ) : (
          <button
            className="auth-button auth-button-primary"
            disabled={view.kind !== "disconnected"}
            onClick={() => void connect()}
            type="button"
          >
            {view.kind === "connecting" ? "Connecting…" : "Connect Garmin"}
          </button>
        )}
      </div>
      {notice && (
        <p aria-live="polite" className="saved-run-status">
          {notice}
        </p>
      )}
    </div>
  );
}
