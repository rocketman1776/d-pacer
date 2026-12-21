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
import "./runs.css";

type View =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "disconnected" }
  | { kind: "connecting" }
  | { kind: "connected" }
  | { kind: "disconnecting" }
  | { kind: "error"; message: string };

type Notice = { text: string; error: boolean } | null;

function errorMessage(error: unknown) {
  return error instanceof GarminApiError ? error.message : "Something went wrong. Try again.";
}

/** The Garmin box at the end of My runs. Must render inside ClerkProvider and GarminLinkProvider, signed in only. */
export default function GarminBox() {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [view, setView] = useState<View>({ kind: "loading" });
  const [confirming, setConfirming] = useState(false);
  const [returned] = useState<GarminReturn | null>(() =>
    typeof window === "undefined" ? null : readGarminReturn(window.location.search),
  );
  const [notice, setNotice] = useState<Notice>(() =>
    returned === "connected"
      ? { text: "Garmin connected.", error: false }
      : returned === "error"
        ? { text: "Could not connect Garmin. Try again.", error: true }
        : null,
  );
  const box = useRef<HTMLDivElement>(null);
  /** A selector inside the box to focus after the next render; "box" for the box itself. */
  const focusNext = useRef("");

  useEffect(() => {
    const selector = focusNext.current;
    if (!selector || !box.current) return;
    focusNext.current = "";
    const el = selector === "box" ? box.current : box.current.querySelector<HTMLElement>(selector);
    (el && !(el as HTMLButtonElement).disabled ? el : box.current).focus();
  });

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
    setConfirming(false);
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

  const retry = () => {
    setNotice(null);
    focusNext.current = "[data-garmin-main]";
    void load();
  };

  const connect = async () => {
    setNotice(null);
    setView({ kind: "connecting" });
    try {
      const url = await startGarminConnect(await getTokenRef.current(), import.meta.env.BASE_URL);
      window.location.assign(url);
    } catch (error) {
      focusNext.current = "[data-garmin-main]";
      setView({ kind: "error", message: errorMessage(error) });
    }
  };

  const disconnect = async () => {
    setConfirming(false);
    setNotice(null);
    setView({ kind: "disconnecting" });
    focusNext.current = "box";
    try {
      await disconnectGarmin(await getTokenRef.current());
      setView({ kind: "disconnected" });
      setNotice({ text: "Garmin disconnected.", error: false });
    } catch (error) {
      setView({ kind: "error", message: errorMessage(error) });
    }
    focusNext.current = "[data-garmin-main]";
  };

  if (view.kind === "unavailable") {
    return notice ? (
      <p className={`status${notice.error ? " is-error" : ""}`} role="status">
        {notice.text}
      </p>
    ) : null;
  }

  const status: Notice = view.kind === "error" ? { text: view.message, error: true } : notice;

  let body;
  if (view.kind === "loading") {
    body = <p>Checking your Garmin connection…</p>;
  } else if (connected && confirming) {
    body = (
      <>
        <p>
          <strong>Disconnect Garmin from dpacer?</strong> Runs you already sent stay on your watch.
        </p>
        <div className="row">
          <button className="btn btn-line" data-garmin-confirm="" onClick={() => void disconnect()} type="button">
            Disconnect
          </button>
          <button
            className="btn btn-quiet"
            onClick={() => {
              setConfirming(false);
              focusNext.current = "[data-garmin-main]";
            }}
            type="button"
          >
            Keep it
          </button>
        </div>
      </>
    );
  } else if (connected) {
    body = (
      <>
        <p>
          <strong>Garmin connected.</strong> Your dpacer account is linked to Garmin Connect.
        </p>
        <button
          className="btn btn-quiet"
          data-garmin-main=""
          disabled={view.kind === "disconnecting"}
          onClick={() => {
            setNotice(null);
            setConfirming(true);
            focusNext.current = "[data-garmin-confirm]";
          }}
          type="button"
        >
          {view.kind === "disconnecting" ? "Disconnecting…" : "Disconnect"}
        </button>
      </>
    );
  } else {
    body = (
      <>
        <p>Link your Garmin Connect account to send runs to your watch.</p>
        <button
          className="btn btn-fill"
          data-garmin-main=""
          disabled={view.kind === "connecting"}
          onClick={() => (view.kind === "error" ? retry() : void connect())}
          type="button"
        >
          {view.kind === "connecting" ? "Connecting…" : view.kind === "error" ? "Retry" : "Connect Garmin"}
        </button>
      </>
    );
  }

  return (
    <div aria-busy={view.kind === "loading"} className="garmin" id="garmin" ref={box} tabIndex={-1}>
      <h3>Garmin</h3>
      {body}
      {status && (
        <p className={`status${status.error ? " is-error" : ""}`} role="status">
          {status.text}
        </p>
      )}
    </div>
  );
}
