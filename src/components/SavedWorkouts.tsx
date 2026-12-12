import { useEffect, useState, type ReactNode } from "react";
import GarminHowTo from "./GarminHowTo";
import { DownloadIcon, GearIcon } from "./icons";
import { downloadWorkoutFit } from "../lib/downloadFit";
import { GarminApiError, sendGarminWorkout, sendWorkoutErrorMessage } from "../lib/garminApi";
import { useGarminLink } from "../lib/garminLink";
import { deleteWorkout, renameWorkout, savedRunPreview, type SavedWorkout } from "../lib/workouts";

type SendState = { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string };

export default function SavedWorkouts({
  workouts,
  activeId,
  onOpen,
  onEdit,
  onUpdate,
  garmin,
}: {
  workouts: SavedWorkout[];
  activeId: string;
  onOpen: (workout: SavedWorkout) => void;
  onEdit: (workout: SavedWorkout) => void;
  onUpdate: (workouts: SavedWorkout[]) => Promise<void>;
  /** Account-level Garmin control, shown under the list when Clerk is on. */
  garmin?: ReactNode;
}) {
  const [editingId, setEditingId] = useState("");
  const [draft, setDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [menuId, setMenuId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState("");
  const [sends, setSends] = useState<Record<string, SendState>>({});
  const garminLink = useGarminLink();
  const canSend = Boolean(garminLink?.connected);

  useEffect(() => {
    if (!menuId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const open = document.querySelector(`[data-saved-run="${menuId}"]`);
      if (target instanceof Node && open?.contains(target)) return;
      setMenuId("");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuId("");
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuId]);

  const downloadFit = async (workout: SavedWorkout) => {
    setMenuId("");
    setNotice("");
    setStatus("");
    try {
      const fileName = await downloadWorkoutFit(workout.name, workout.state);
      setStatus(`Downloaded ${fileName}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create the .fit file.");
    }
  };

  const sendToGarmin = async (workout: SavedWorkout) => {
    if (!garminLink) return;
    setMenuId("");
    setNotice("");
    setStatus("");
    const setSend = (state: SendState) => setSends((current) => ({ ...current, [workout.id]: state }));
    setSend({ kind: "sending" });
    let payload;
    try {
      const { garminWorkoutPayload } = await import("../lib/garminWorkout");
      payload = garminWorkoutPayload(workout.name, workout.state);
    } catch (error) {
      setSend({ kind: "error", message: error instanceof Error ? error.message : "Could not build this workout." });
      return;
    }
    try {
      await sendGarminWorkout(await garminLink.getToken(), payload);
      setSend({ kind: "sent" });
    } catch (error) {
      if (error instanceof GarminApiError && (error.code === "not_connected" || error.code === "reconnect_required")) {
        garminLink.setConnected(false);
      }
      setSend({ kind: "error", message: sendWorkoutErrorMessage(error) });
    }
  };

  const update = async (next: SavedWorkout[]) => {
    setBusy(true);
    setNotice("");
    try {
      await onUpdate(next);
      setEditingId("");
      setConfirmDeleteId("");
    } catch {
      setNotice("Could not update your saved runs. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="saved-workouts" aria-labelledby="saved-runs-heading">
      <h3 id="saved-runs-heading">Saved Runs</h3>
      {workouts.length === 0 ? (
        <p>Save a run and it will show up here.</p>
      ) : (
        <div className="saved-workout-list">
          {workouts.map((workout) => {
            const editing = editingId === workout.id;
            const confirming = confirmDeleteId === workout.id;
            const menuOpen = menuId === workout.id;
            const preview = savedRunPreview(workout.state);
            const send = sends[workout.id];
            return (
              <article
                className={[workout.id === activeId ? "active" : "", menuOpen ? "menu-open" : ""].filter(Boolean).join(" ")}
                data-saved-run={workout.id}
                key={workout.id}
              >
                {editing ? (
                  <form
                    className="saved-run-edit"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const next = renameWorkout(workouts, workout.id, draft);
                      if (next === workouts) {
                        setNotice("Add a name for this run.");
                        return;
                      }
                      void update(next);
                    }}
                  >
                    <input
                      aria-label={`New name for ${workout.name}`}
                      maxLength={80}
                      onChange={(event) => setDraft(event.target.value)}
                      value={draft}
                    />
                    <button disabled={busy} type="submit">
                      Save
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setEditingId("");
                        setNotice("");
                      }}
                      type="button"
                    >
                      Cancel
                    </button>
                  </form>
                ) : confirming ? (
                  <div className="saved-run-edit">
                    <span className="saved-run-confirm">Delete this run?</span>
                    <button className="saved-run-delete" disabled={busy} onClick={() => void update(deleteWorkout(workouts, workout.id))} type="button">
                      Delete
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setConfirmDeleteId("");
                        setNotice("");
                      }}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="saved-run-main">
                      <button
                        className="saved-run-open"
                        onClick={() => {
                          setMenuId("");
                          onOpen(workout);
                        }}
                        type="button"
                      >
                        <span className="saved-run-title">
                          <strong>{workout.name}</strong>
                          <span className="saved-run-strategy">· {preview.strategy}</span>
                        </span>
                        <span className="saved-run-meta">
                          {preview.distance} · {preview.averagePace} · {preview.totalTime}
                        </span>
                      </button>
                      <button
                        aria-label={`Download .fit for ${workout.name}`}
                        className="saved-run-icon"
                        onClick={() => void downloadFit(workout)}
                        type="button"
                      >
                        <DownloadIcon />
                      </button>
                      {canSend && (
                        <button
                          aria-label={`Send ${workout.name} to Garmin`}
                          className="saved-run-send"
                          disabled={send?.kind === "sending"}
                          onClick={() => void sendToGarmin(workout)}
                          type="button"
                        >
                          {send?.kind === "sending" ? "Sending…" : "Send to Garmin"}
                        </button>
                      )}
                      <button
                        aria-expanded={menuOpen}
                        aria-label={`Options for ${workout.name}`}
                        className="saved-run-icon"
                        onClick={() => {
                          setMenuId(menuOpen ? "" : workout.id);
                          setNotice("");
                          setStatus("");
                        }}
                        type="button"
                      >
                        <GearIcon />
                      </button>
                    </div>
                    {send && send.kind !== "sending" && (
                      <p
                        aria-live="polite"
                        className={send.kind === "error" ? "saved-run-send-status saved-run-send-error" : "saved-run-send-status"}
                      >
                        {send.kind === "sent" ? "Sent to Garmin. Sync your watch to load it." : send.message}
                      </p>
                    )}
                    {menuOpen && (
                      <div className="saved-run-actions">
                        <button
                          onClick={() => {
                            setMenuId("");
                            setNotice("");
                            onEdit(workout);
                          }}
                          type="button"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => {
                            setDraft(workout.name);
                            setEditingId(workout.id);
                            setMenuId("");
                            setConfirmDeleteId("");
                            setNotice("");
                          }}
                          type="button"
                        >
                          Rename
                        </button>
                        <button
                          className="saved-run-delete"
                          onClick={() => {
                            setConfirmDeleteId(workout.id);
                            setEditingId("");
                            setMenuId("");
                            setNotice("");
                          }}
                          type="button"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
      {workouts.length > 0 && <GarminHowTo />}
      {garmin}
      {status && (
        <p aria-live="polite" className="saved-run-status">
          {status}
        </p>
      )}
      {notice && <p className="field-error">{notice}</p>}
    </section>
  );
}
