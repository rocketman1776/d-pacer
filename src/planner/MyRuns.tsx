import { useEffect, useRef, useState, type ReactNode } from "react";
import { MAX_SENT_STEPS } from "../lib/workoutSteps";
import { deleteWorkout, renameWorkout, savedRunPreview, type SavedWorkout } from "../lib/workouts";
import useGarminSend from "./useGarminSend";
import "./runs.css";

const ICON = {
  "aria-hidden": true,
  fill: "none",
  focusable: "false",
  height: 20,
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  strokeWidth: 1.8,
  viewBox: "0 0 24 24",
  width: 20,
} as const;

function WatchIcon() {
  return (
    <svg {...ICON}>
      <rect height="12" rx="3" width="12" x="6" y="6" />
      <path d="M9 6l.6-3h4.8L15 6M9 18l.6 3h4.8L15 18M12 9.5V12l1.6 1.2" />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg {...ICON}>
      <circle cx="12" cy="5.5" fill="currentColor" r="1.2" />
      <circle cx="12" cy="12" fill="currentColor" r="1.2" />
      <circle cx="12" cy="18.5" fill="currentColor" r="1.2" />
    </svg>
  );
}

export interface MyRunsProps {
  workouts: SavedWorkout[];
  /** The saved run that is open, "" for none. */
  activeId: string;
  onOpen: (workout: SavedWorkout) => void;
  onEdit: (workout: SavedWorkout) => void;
  /** Saves the new list to the account. Rejects when that fails. */
  onUpdate: (workouts: SavedWorkout[]) => Promise<void>;
  /** The Garmin box, shown at the end when Clerk is on. */
  garmin?: ReactNode;
  maxSaved: number;
}

/** My runs: the saved runs, their menus, Send to Garmin per run, and the Garmin box. */
export default function MyRuns({ workouts, activeId, onOpen, onEdit, onUpdate, garmin, maxSaved }: MyRunsProps) {
  const [menuId, setMenuId] = useState("");
  const [renamingId, setRenamingId] = useState("");
  const [draft, setDraft] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const { connected, send, sendFor } = useGarminSend();
  const section = useRef<HTMLElement>(null);
  /** A selector to focus once the next render is on screen. */
  const focusNext = useRef("");

  useEffect(() => {
    const selector = focusNext.current;
    if (!selector) return;
    focusNext.current = "";
    const el = section.current?.querySelector<HTMLElement>(selector) ?? section.current;
    el?.focus();
  });

  // The run menu closes on a press outside it, and on Escape (focus goes back to its button).
  useEffect(() => {
    if (!menuId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const open = section.current?.querySelector(`[data-saved-run="${CSS.escape(menuId)}"]`);
      if (target instanceof Node && open?.contains(target)) return;
      setMenuId("");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      focusNext.current = `[aria-controls="menu-${CSS.escape(menuId)}"]`;
      setMenuId("");
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuId]);

  const save = async (next: SavedWorkout[], after: string) => {
    setBusy(true);
    setNotice("");
    try {
      await onUpdate(next);
      setRenamingId("");
      setConfirmId("");
      focusNext.current = after;
    } catch {
      setNotice("Could not update your saved runs. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const menuButton = (id: string) => `[aria-controls="menu-${CSS.escape(id)}"]`;

  return (
    <section aria-labelledby="runs-title" className="runs" id="my-runs" ref={section} tabIndex={-1}>
      <div className="runs-head">
        <h2 id="runs-title">My runs</h2>
        <span className="fine num">
          {workouts.length} of {maxSaved} saved
        </span>
      </div>
      {workouts.length ? (
        <ul className="run-list">
          {workouts.map((run) => {
            const preview = savedRunPreview(run.state);
            const active = run.id === activeId;
            const menuOpen = menuId === run.id;
            const result = sendFor(run.id, run.state);
            const sending = result?.kind === "sending";
            const sendLabel = sending
              ? "Sending…"
              : result?.kind === "error" && result.retry
                ? "Retry"
                : "Send to Garmin";
            return (
              <li className={`run${active ? " is-active" : ""}`} data-saved-run={run.id} key={run.id}>
                <div className="run-row">
                  {renamingId === run.id ? (
                    <form
                      className="rename"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const next = renameWorkout(workouts, run.id, draft);
                        if (next === workouts) {
                          setNotice("Add a name for this run.");
                          return;
                        }
                        void save(next, menuButton(run.id));
                      }}
                    >
                      <label className="sr-only" htmlFor={`rn-${run.id}`}>
                        New name for {run.name}
                      </label>
                      <input
                        autoFocus
                        id={`rn-${run.id}`}
                        maxLength={80}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.stopPropagation();
                            setRenamingId("");
                            setNotice("");
                            focusNext.current = menuButton(run.id);
                          }
                        }}
                        value={draft}
                      />
                      <button className="btn btn-fill" disabled={busy} type="submit">
                        Rename
                      </button>
                      <button
                        className="btn btn-quiet"
                        disabled={busy}
                        onClick={() => {
                          setRenamingId("");
                          setNotice("");
                          focusNext.current = menuButton(run.id);
                        }}
                        type="button"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <button
                      aria-current={active ? "true" : undefined}
                      className="run-open"
                      onClick={() => {
                        setMenuId("");
                        onOpen(run);
                      }}
                      type="button"
                    >
                      <strong className="run-name">{run.name}</strong>
                      <span className="run-meta">
                        <span>{preview.distance}</span>
                        <span>{preview.strategy}</span>
                        <span className="num">{preview.averagePace}</span>
                        <span className="num">{preview.totalTime}</span>
                      </span>
                    </button>
                  )}
                  <button
                    aria-controls={`menu-${run.id}`}
                    aria-expanded={menuOpen}
                    aria-label={`More for ${run.name}`}
                    className="icon-btn"
                    onClick={() => {
                      setMenuId(menuOpen ? "" : run.id);
                      setConfirmId("");
                      setNotice("");
                    }}
                    type="button"
                  >
                    <DotsIcon />
                  </button>
                </div>
                <div className="menu run-menu" hidden={!menuOpen} id={`menu-${run.id}`}>
                  <button
                    onClick={() => {
                      setMenuId("");
                      setNotice("");
                      onEdit(run);
                    }}
                    type="button"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      setDraft(run.name);
                      setRenamingId(run.id);
                      setConfirmId("");
                      setMenuId("");
                      setNotice("");
                    }}
                    type="button"
                  >
                    Rename
                  </button>
                  <button
                    onClick={() => {
                      setConfirmId(run.id);
                      setRenamingId("");
                      setMenuId("");
                      setNotice("");
                      focusNext.current = `[data-confirm="${CSS.escape(run.id)}"] [data-keep]`;
                    }}
                    type="button"
                  >
                    Delete
                  </button>
                </div>
                {confirmId === run.id && (
                  <div aria-label={`Delete ${run.name}`} className="confirm" data-confirm={run.id} role="alertdialog">
                    <span>Delete {run.name}?</span>
                    <button
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={() => void save(deleteWorkout(workouts, run.id), "#my-runs")}
                      type="button"
                    >
                      Delete
                    </button>
                    <button
                      className="btn btn-quiet btn-sm"
                      data-keep=""
                      disabled={busy}
                      onClick={() => {
                        setConfirmId("");
                        setNotice("");
                        focusNext.current = menuButton(run.id);
                      }}
                      type="button"
                    >
                      Keep
                    </button>
                  </div>
                )}
                {connected && (
                  <div className="run-send">
                    <button
                      aria-label={`${sendLabel}: ${run.name}`}
                      className="btn btn-line btn-sm"
                      disabled={sending}
                      onClick={() => {
                        setMenuId("");
                        setNotice("");
                        void send(run.id, run.name, run.state);
                      }}
                      type="button"
                    >
                      <WatchIcon />
                      {sendLabel}
                    </button>
                    {result && result.kind !== "sending" && (
                      <span className={`status ${result.kind === "error" ? "is-error" : "is-ok"}`} role="status">
                        {result.message}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="fine">Save a run and it shows up here.</p>
      )}
      {notice && (
        <p className="status is-error" role="alert">
          {notice}
        </p>
      )}
      {workouts.length > 0 && (
        <p className="howto">
          <strong>Start it on the watch.</strong> Press START, choose Run, then UP, Training, Workouts. Open your run,
          choose START, Do Workout, then press START again. A watch workout holds up to {MAX_SENT_STEPS} steps.
        </p>
      )}
      {garmin}
    </section>
  );
}
