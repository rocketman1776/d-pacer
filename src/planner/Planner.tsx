import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import dpacerLogo from "../assets/dpacer-logo.webp";
import dpacerLogoDark from "../assets/dpacer-logo-dark.webp";
import { isBeta, storageKey } from "../lib/channel";
import { pageTitle } from "../lib/pageTitles";
import {
  DEFAULT_STATE,
  blankState,
  convertUnit,
  decodeState,
  encodeState,
  isBlankState,
  keepPaceOnRaceSwitch,
  loadStoredState,
  planKey,
  raceMeters,
  storeState,
  syncGoal,
  type GoalMemo,
  type PlanState,
} from "../lib/planState";
import ThemeToggle from "../components/ThemeToggle";
import { manualFromPlan, planView } from "../lib/planView";
import useTheme from "../lib/useTheme";
import { MAX_SAVED_WORKOUTS, replaceWorkout, type SavedWorkout } from "../lib/workouts";
import Account from "./Account";
import Adjust from "./Adjust";
import Footer from "./Footer";
import MyRuns from "./MyRuns";
import PaceBand from "./PaceBand";
import Plan from "./Plan";
import Setup from "./Setup";
import type { PlannerApi, PlannerUi, PlanViewMode } from "./types";
import { patchUi, restoreUi } from "./uiState";
import "./planner.css";

const VIEW_KEY = storageKey("plan-view");
const UNDO_MS = 6000;
const UNDO_HOLD_MS = 2000;

type Notice = "shared" | "restored" | null;

function initialState(): { state: PlanState; notice: Notice } {
  const shared = decodeState(window.location.search);
  if (shared) {
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    return { state: shared, notice: "shared" };
  }
  const stored = loadStoredState();
  if (!stored) return { state: DEFAULT_STATE, notice: null };
  // A cleared plan (Start over) stays blank, in the units it had.
  if (stored.race === "none") return { state: { ...blankState(stored.unit), unitOrigin: null }, notice: null };
  return { state: stored, notice: "restored" };
}

function readPlanView(): PlanViewMode {
  try {
    return localStorage.getItem(VIEW_KEY) === "bars" ? "bars" : "table";
  } catch {
    return "table";
  }
}

function storePlanView(view: PlanViewMode) {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage can be unavailable; the view still applies for this visit.
  }
}

interface UndoSnapshot {
  state: PlanState;
  ui: Pick<PlannerUi, "activeRunId" | "adjustOpen" | "planView" | "showAll">;
  notice: Notice;
  /** planKey of the cleared plan: Undo is offered while it is unchanged. */
  key: string;
}

/** The One line planner page (DPA-5). Clerk pieces come in as props, so it also runs without Clerk. */
export default function Planner({
  clerkEnabled = false,
  signedIn = false,
  savedWorkouts = [],
  onPersist,
  garmin,
  signIn,
}: {
  clerkEnabled?: boolean;
  signedIn?: boolean;
  savedWorkouts?: SavedWorkout[];
  onPersist?: (workouts: SavedWorkout[]) => Promise<void>;
  /** The Garmin box; only the Clerk planner passes it, since it needs Clerk's useAuth. */
  garmin?: ReactNode;
  /** Wraps Send to watch in Clerk's SignInButton when signed out, so a tap opens sign-in. */
  signIn?: (button: ReactElement) => ReactNode;
}) {
  const [initial] = useState(initialState);
  const [state, setState] = useState(initial.state);
  const stateRef = useRef(state);
  const [notice, setNotice] = useState<Notice>(initial.notice);
  const [ui, setUiState] = useState<PlannerUi>(() => ({
    adjustOpen: false,
    planView: readPlanView(),
    showAll: false,
    activeRunId: "",
    status: "",
    statusUrl: "",
  }));
  const memoRef = useRef<GoalMemo | null>(null);
  const [undo, setUndo] = useState<UndoSnapshot | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const undoHeld = useRef(false);
  const [announce, setAnnounce] = useState("");
  /** Goes up when a saved run is put on screen, so the sentence opens its steps as on a load (DPA-10). */
  const [loadSeq, setLoadSeq] = useState(0);
  const { isDark, toggle: toggleTheme } = useTheme();

  // Saved runs: the server copy wins whenever it changes.
  const serverKey = savedWorkouts.map((workout) => `${workout.id}:${workout.savedAt}:${workout.name}`).join("|");
  const [workouts, setWorkouts] = useState(savedWorkouts);
  const [seenServerKey, setSeenServerKey] = useState(serverKey);
  if (serverKey !== seenServerKey) {
    setSeenServerKey(serverKey);
    setWorkouts(savedWorkouts);
  }
  const [saving, setSaving] = useState({ open: false, asNew: false, name: "", error: "", busy: false });

  const view = useMemo(() => planView(state, ui.showAll), [state, ui.showAll]);

  useEffect(() => storeState(state), [state]);
  useEffect(() => {
    document.title = pageTitle("home", isBeta);
  }, []);
  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const setUi = useCallback((patch: Partial<PlannerUi>) => {
    if (patch.planView) storePlanView(patch.planView);
    setUiState((current) => patchUi(current, patch));
  }, []);

  const dropUndo = useCallback(() => {
    window.clearTimeout(undoTimer.current);
    setUndo(null);
    setAnnounce("");
  }, []);

  const commit = useCallback(
    (next: PlanState) => {
      stateRef.current = next;
      setState(next);
      setUiState((current) => (current.status || current.statusUrl ? { ...current, status: "", statusUrl: "" } : current));
      setUndo((current) => {
        if (current && planKey(next) !== current.key) {
          window.clearTimeout(undoTimer.current);
          setAnnounce("");
          return null;
        }
        return current;
      });
    },
    [],
  );

  const update = useCallback(
    (patch: Partial<PlanState>) => {
      const prev = stateRef.current;
      const next: PlanState = { ...prev, ...patch };
      if (patch.unit && patch.unit !== prev.unit) Object.assign(next, convertUnit(prev, patch.unit, raceMeters(next)));
      if (patch.goalType && patch.goalType !== prev.goalType) Object.assign(next, syncGoal(next, patch.goalType));
      // Picking a mode, or setting a goal (which defaults to a finish time), chooses the mode (DPA-10).
      if (patch.goalType || (patch.finishSeconds ?? 0) > 0 || (patch.targetPace ?? 0) > 0) next.goalTypeSet = true;
      // Splits by hand start from the plan on screen.
      if (patch.planMode === "manual" && prev.planMode !== "manual" && patch.manualPaces === undefined) {
        next.manualPaces = manualFromPlan(prev);
      }
      // A new distance keeps the average pace of a finish-time goal.
      if ("race" in patch || "customDistance" in patch || "customUnit" in patch) {
        const kept = keepPaceOnRaceSwitch(prev, next, memoRef.current);
        if (kept) {
          next.finishSeconds = kept.finishSeconds;
          memoRef.current = kept.memo;
        }
      }
      // A new distance or goal is a new plan, so "restored" no longer describes it (as in the mock).
      if ("race" in patch || "finishSeconds" in patch || "targetPace" in patch) {
        setNotice((current) => (current === "restored" ? null : current));
      }
      commit(next);
    },
    [commit],
  );

  const api: PlannerApi = { state, view, ui, update, setUi };

  // ---------- Start over and Undo ----------
  const canStartOver = !undo && !(isBlankState(state) && !ui.activeRunId);

  const armUndo = useCallback(
    (ms: number) => {
      window.clearTimeout(undoTimer.current);
      undoTimer.current = window.setTimeout(() => {
        // Hovering Undo, or having tabbed to it, keeps it a little longer.
        if (undoHeld.current) armUndo(UNDO_HOLD_MS);
        else dropUndo();
      }, ms);
    },
    [dropUndo],
  );

  const startOver = () => {
    const before = stateRef.current;
    const blank = blankState(before.unit);
    const snapshot: UndoSnapshot = {
      state: before,
      ui: { activeRunId: ui.activeRunId, adjustOpen: ui.adjustOpen, planView: ui.planView, showAll: ui.showAll },
      notice,
      key: planKey(blank),
    };
    memoRef.current = null;
    stateRef.current = blank;
    setState(blank);
    setNotice(null);
    setSaving((current) => ({ ...current, open: false, error: "" }));
    storePlanView("table");
    setUiState((current) => ({ ...current, activeRunId: "", adjustOpen: false, planView: "table", showAll: false, status: "", statusUrl: "" }));
    setUndo(snapshot);
    undoHeld.current = false;
    setAnnounce("Plan cleared. Undo is just under the sentence.");
    armUndo(UNDO_MS);
  };

  const undoStartOver = () => {
    if (!undo) return;
    window.clearTimeout(undoTimer.current);
    stateRef.current = undo.state;
    setState(undo.state);
    setNotice(undo.notice);
    storePlanView(undo.ui.planView);
    setUiState((current) => restoreUi(current, undo.ui));
    setUndo(null);
    setAnnounce("Plan restored.");
  };

  // ---------- Saved runs ----------
  const activeRun = workouts.find((workout) => workout.id === ui.activeRunId);

  const openSave = (asNew: boolean) => {
    if (!view.hasPlan) {
      setUi({ status: "Pick a distance and a goal before saving.", statusUrl: "" });
      return;
    }
    setSaving({ open: true, asNew, name: view.raceName || "Run", error: "", busy: false });
  };

  const confirmSave = async () => {
    const name = saving.name.trim().slice(0, 80);
    if (!name) {
      setSaving((current) => ({ ...current, error: "Add a name for this run." }));
      return;
    }
    if (!onPersist) return;
    const run: SavedWorkout = { id: crypto.randomUUID(), name, savedAt: Date.now(), state: stateRef.current };
    const next = [run, ...workouts].slice(0, MAX_SAVED_WORKOUTS);
    setSaving((current) => ({ ...current, busy: true, error: "" }));
    try {
      await onPersist(next);
      setWorkouts(next);
      setSaving({ open: false, asNew: false, name: "", error: "", busy: false });
      setUi({ activeRunId: run.id, status: "Run saved to your account.", statusUrl: "" });
    } catch {
      setSaving((current) => ({ ...current, busy: false, error: "Could not save this run. Try again." }));
    }
  };

  const updateRun = async () => {
    if (!view.hasPlan) {
      setUi({ status: "Pick a distance and a goal before saving.", statusUrl: "" });
      return;
    }
    if (!onPersist || !activeRun) {
      openSave(false);
      return;
    }
    const next = replaceWorkout(workouts, activeRun.id, stateRef.current);
    setSaving((current) => ({ ...current, busy: true }));
    try {
      await onPersist(next);
      setWorkouts(next);
      setUi({ status: "Run updated.", statusUrl: "" });
    } catch {
      setUi({ status: "Could not update this run. Try again.", statusUrl: "" });
    } finally {
      setSaving((current) => ({ ...current, busy: false }));
    }
  };

  const openRun = (run: SavedWorkout) => {
    memoRef.current = null;
    commit(run.state);
    setLoadSeq((n) => n + 1);
    setNotice(null);
    setSaving((current) => ({ ...current, open: false, error: "" }));
    setUi({ activeRunId: run.id, showAll: false, status: "", statusUrl: "" });
  };

  const editRun = (run: SavedWorkout) => {
    openRun(run);
    setUi({ adjustOpen: true, status: `Editing ${run.name}. Update ${run.name} saves your changes.` });
    document.getElementById("sentence")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const updateRuns = async (next: SavedWorkout[]) => {
    if (!onPersist) return;
    await onPersist(next);
    setWorkouts(next);
    if (!next.some((workout) => workout.id === ui.activeRunId)) setUi({ activeRunId: "" });
  };

  // ---------- Share ----------
  const share = async () => {
    if (!view.hasPlan) {
      setUi({ status: "Pick a distance and a goal first.", statusUrl: "" });
      return;
    }
    const url = `${window.location.origin}${window.location.pathname}?${encodeState(stateRef.current)}`;
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: `dpacer plan for ${view.raceName}`, url });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setUi({ status: "Link copied. Anyone who opens it will see this plan.", statusUrl: "" });
    } catch {
      setUi({ status: "Copy this link to share your plan:", statusUrl: url });
    }
  };

  const notices = notice ? (
    <div id="notices">
      <p className="notice">
        {notice === "shared"
          ? "You're viewing a shared plan. Any changes you make are saved on this device."
          : "Your last plan, restored from this device."}
      </p>
    </div>
  ) : (
    <div id="notices" />
  );

  return (
    <div className="ol">
      <a className="skip" href="#plan">
        Skip to the plan
      </a>
      {isBeta && <p className="beta-banner">You're on the beta channel. New things land here first.</p>}
      <header className="top">
        <a className="logo" href={import.meta.env.BASE_URL}>
          <img alt="DPACER home" className="logo-img" height={51} src={isDark ? dpacerLogoDark : dpacerLogo} width={180} />
        </a>
        <div className="top-actions">
          <Account clerkEnabled={clerkEnabled} />
          <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
        </div>
      </header>
      <main className="layout">
        <Setup
          {...api}
          after={<Adjust {...api} />}
          before={notices}
          loadSeq={loadSeq}
          startOver={{
            canStartOver,
            onStartOver: startOver,
            undo: undo != null,
            onUndo: undoStartOver,
            onUndoHold: (held) => {
              undoHeld.current = held;
            },
            announce,
          }}
        />
        <Plan
          {...api}
          activeRunName={activeRun?.name}
          maxSaved={MAX_SAVED_WORKOUTS}
          onCancelSave={() => setSaving((current) => ({ ...current, open: false, error: "" }))}
          onConfirmSave={() => void confirmSave()}
          onOpenSave={openSave}
          onPrint={() => window.print()}
          onSaveName={(name) => setSaving((current) => ({ ...current, name, error: "" }))}
          onShare={() => void share()}
          onUpdateRun={() => void updateRun()}
          savedCount={workouts.length}
          saving={saving}
          signIn={signIn}
          signedIn={signedIn}
        />
        {signedIn && (
          <MyRuns
            activeId={ui.activeRunId}
            garmin={garmin}
            maxSaved={MAX_SAVED_WORKOUTS}
            onEdit={editRun}
            onOpen={openRun}
            onUpdate={updateRuns}
            workouts={workouts}
          />
        )}
      </main>
      <Footer />
      <PaceBand strategyName={view.strategyName} view={view} />
    </div>
  );
}
