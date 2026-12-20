import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import type { SendState } from "../useGarminSend";
import { PrintIcon, SaveIcon, ShareIcon, WatchIcon } from "./icons";

export const HOW_TO_START =
  "Press START, choose Run, then UP, Training, Workouts. Open your run, choose START, Do Workout, then press START again to begin.";

export interface SavingState {
  open: boolean;
  asNew: boolean;
  name: string;
  error: string;
  busy: boolean;
}

export interface PlanActionsProps {
  status: string;
  statusUrl: string;
  signedIn: boolean;
  /** Wraps a button so a tap opens Clerk's sign-in (Clerk's SignInButton); undefined when Clerk is off. */
  signIn?: (button: ReactElement) => ReactNode;
  activeRunName?: string;
  savedCount: number;
  maxSaved: number;
  saving: SavingState;
  onOpenSave(asNew: boolean): void;
  onSaveName(name: string): void;
  onConfirmSave(): void;
  onCancelSave(): void;
  onUpdateRun(): void;
  onShare(): void | Promise<void>;
  onPrint(): void;
  /** Garmin: linked account, the send for the plan on screen (null once the plan changed) and the send itself. */
  connected: boolean;
  send: SendState | null;
  onSend(): void;
  /** "Show it in miles": the plan in miles fits the watch's step cap. */
  onShowInMiles(): void;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** A send's result line; a send for an older plan never gets here. */
function SendNote({ send, onRetry, onShowInMiles }: { send: SendState | null; onRetry(): void; onShowInMiles(): void }) {
  if (!send || send.kind === "sending") return null;
  const error = send.kind === "error" ? send : null;
  const message = error?.retry ? send.message.replace(/\s*Try again\.?$/, "") : send.message;
  let extra: ReactNode = null;
  if (error?.retry) {
    extra = (
      <>
        {" "}
        <button className="link" data-action="send-current" id="send-retry" onClick={onRetry} type="button">
          Try again
        </button>
      </>
    );
  } else if (error?.fitsInMiles) {
    extra = (
      <>
        {" "}
        <button className="link" data-action="unit" data-then="send-watch" data-unit="mi" onClick={onShowInMiles} type="button">
          Show it in miles
        </button>
        , which fits.
      </>
    );
  } else if (error) extra = " Print the pace band for this one instead.";
  return (
    <p className={`status ${error ? "is-error" : "is-ok"}`} role="status">
      {message}
      {extra}
    </p>
  );
}

export default function PlanActions(props: PlanActionsProps) {
  const { signedIn, signIn, activeRunName, saving, send, connected } = props;
  const [signinAsk, setSigninAsk] = useState(false);
  const opener = useRef<string>("");
  const sending = send?.kind === "sending";

  // The save form takes focus when it opens and gives it back when it closes.
  const wasOpen = useRef(saving.open);
  useEffect(() => {
    if (saving.open && !wasOpen.current) document.getElementById("save-name")?.focus();
    if (!saving.open && wasOpen.current) {
      const lost = !document.activeElement || document.activeElement === document.body;
      // After a save the run is open, so "Save run" has become "Update <name>".
      if (lost) (document.getElementById(opener.current) ?? document.getElementById("update-run"))?.focus();
    }
    wasOpen.current = saving.open;
  }, [saving.open]);

  // Signing in answers the ask.
  useEffect(() => {
    if (signedIn) setSigninAsk(false);
  }, [signedIn]);

  const sendCurrent = (retry: boolean) => {
    if (sending) return;
    props.onSend();
    if (retry) document.getElementById("send-watch")?.focus();
  };

  // Signed out, Send to watch opens Clerk's sign-in straight away (the plan is kept in this browser, so it is
  // still here after). Without Clerk there is nothing to open: the tap says why instead.
  const watchSignIn = (
    <button
      className="btn btn-fill"
      data-action="watch-signin"
      id="send-watch"
      onClick={signIn ? undefined : () => setSigninAsk(true)}
      type="button"
    >
      <WatchIcon />
      Send to watch
    </button>
  );
  const watch = !signedIn ? (
    <Fragment key="watch">{signIn ? signIn(watchSignIn) : watchSignIn}</Fragment>
  ) : connected ? (
    <button
      aria-disabled={sending ? "true" : undefined}
      className="btn btn-fill"
      data-action="send-current"
      id="send-watch"
      key="watch"
      onClick={() => sendCurrent(false)}
      type="button"
    >
      <WatchIcon />
      {sending ? "Sending to watch…" : "Send to watch"}
    </button>
  ) : (
    <button
      className="btn btn-fill"
      data-action="goto"
      data-target="garmin"
      id="send-watch"
      key="watch"
      onClick={() => {
        const target = document.getElementById("garmin");
        if (!target) return;
        target.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
        target.focus({ preventScroll: true });
      }}
      type="button"
    >
      <WatchIcon />
      Connect Garmin to send
    </button>
  );

  // Send to watch is the big tile, signed in or out (signed out it leads to sign-in); printing follows, free.
  const print = (
    <button className="btn btn-line" data-action="print" id="print-btn" key="print" onClick={props.onPrint} type="button">
      <PrintIcon />
      Print pace band
    </button>
  );

  const openSave = (asNew: boolean, id: string) => {
    opener.current = id;
    props.onOpenSave(asNew);
  };

  const save = !signedIn ? null : activeRunName ? (
    <>
      <button
        aria-disabled={saving.busy ? "true" : undefined}
        className="btn btn-line btn-update"
        data-action="update-run"
        id="update-run"
        onClick={() => {
          if (!saving.busy) props.onUpdateRun();
        }}
        type="button"
      >
        <SaveIcon />
        <span className="ell">{`Update ${activeRunName}`}</span>
      </button>
      <button className="btn btn-quiet" data-action="save-new" id="save-new" onClick={() => openSave(true, "save-new")} type="button">
        Save as new
      </button>
    </>
  ) : (
    <button className="btn btn-line" data-action="save" id="save-run" onClick={() => openSave(false, "save-run")} type="button">
      <SaveIcon />
      Save run
    </button>
  );

  return (
    <>
      <div className="actions">
        {[watch, print]}
        <button
          className="btn btn-line"
          data-action="share"
          id="share-btn"
          onClick={() => {
            void Promise.resolve(props.onShare()).then(() => {
              if (!document.activeElement || document.activeElement === document.body) document.getElementById("share-btn")?.focus();
            });
          }}
          type="button"
        >
          <ShareIcon />
          Share
        </button>
        {save}
      </div>
      {!signedIn && <p className="fine free-note">Free to print, no account needed.</p>}
      {!signedIn && signinAsk && (
        <div className="signin-ask" role="status">
          <p>Sign in to send this plan to your Garmin watch.</p>
        </div>
      )}
      <SendNote onRetry={() => sendCurrent(true)} onShowInMiles={props.onShowInMiles} send={send} />
      {send?.kind === "sent" && (
        <p className="howto">
          <strong>Start it on the watch.</strong> {HOW_TO_START}
        </p>
      )}
      {saving.open && (
        <form
          className="save-form"
          data-form="save"
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving.busy) props.onConfirmSave();
          }}
        >
          <label className="field">
            <span>Name this run</span>
            <input id="save-name" maxLength={80} onChange={(event) => props.onSaveName(event.target.value)} value={saving.name} />
          </label>
          {saving.error && <p className="hint is-error">{saving.error}</p>}
          <div className="row">
            <button aria-disabled={saving.busy ? "true" : undefined} className="btn btn-fill" type="submit">
              Save
            </button>
            <button className="btn btn-quiet" data-action="save-cancel" onClick={props.onCancelSave} type="button">
              Cancel
            </button>
          </div>
          <p className="fine">{`${props.savedCount} of ${props.maxSaved} saved. The oldest drops off past ${props.maxSaved}.`}</p>
        </form>
      )}
      <p aria-live="polite" className="status" role="status">
        {props.status}
        {props.statusUrl && (
          <>
            {" "}
            <input aria-label="Share link" className="url" readOnly value={props.statusUrl} />
          </>
        )}
      </p>
    </>
  );
}
