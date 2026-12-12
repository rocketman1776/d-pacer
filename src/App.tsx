import { Show, SignInButton, SignUpButton, UserButton, useUser } from "@clerk/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import dpacerLogo from "./assets/dpacer-logo.webp";
import dpacerLogoDark from "./assets/dpacer-logo-dark.webp";
import DistanceSection from "./components/DistanceSection";
import GoalSection from "./components/GoalSection";
import { MoonIcon, SunIcon } from "./components/icons";
import PaceBand from "./components/PaceBand";
import GarminConnect from "./components/GarminConnect";
import GarminLinkProvider from "./components/GarminLinkProvider";
import ForbiddenPage, { isForbiddenPath } from "./components/ForbiddenPage";
import NotFoundPage, { isPlannerPath } from "./components/NotFoundPage";
import PrivacyPage, { isPrivacyPath } from "./components/PrivacyPage";
import TermsPage, { isTermsPath } from "./components/TermsPage";
import SectionTitle from "./components/SectionTitle";
import SavedWorkouts from "./components/SavedWorkouts";
import SplitsSection from "./components/SplitsSection";
import StrategySection from "./components/StrategySection";
import {
  RACES,
  STRATEGIES,
  UNIT_LABELS,
  checkpoints,
  convertPace,
  formatDistance,
  formatTime,
  generatePlan,
  manualPlan,
  maxHoldUnits,
  maxWarmUpSeconds,
  resamplePaces,
  segmentDistances,
  toUnits,
} from "./lib/pace";
import {
  DEFAULT_STATE,
  decodeState,
  encodeState,
  loadStoredState,
  raceMeters,
  storeState,
  syncGoal,
  type PlanMode,
  type PlanState,
} from "./lib/planState";
import { isBeta } from "./lib/channel";
import { downloadWorkoutFit } from "./lib/downloadFit";
import { MAX_SAVED_WORKOUTS, readWorkouts, replaceWorkout, withWorkouts, type SavedWorkout } from "./lib/workouts";
import useTheme from "./lib/useTheme";

const clerkEnabled = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

function initialState(): { state: PlanState; fromLink: boolean } {
  const shared = decodeState(window.location.search);
  if (shared) {
    window.history.replaceState(null, "", window.location.pathname);
    return { state: shared, fromLink: true };
  }
  return { state: loadStoredState() ?? DEFAULT_STATE, fromLink: false };
}

function Planner({
  signedIn = false,
  signedOut = !signedIn,
  savedWorkouts = [],
  onPersist,
  garmin,
}: {
  signedIn?: boolean;
  /** False while Clerk is still loading, so signed-in users don't see the guest actions flash. */
  signedOut?: boolean;
  savedWorkouts?: SavedWorkout[];
  onPersist?: (workouts: SavedWorkout[]) => Promise<void>;
  /** Garmin account control; only ClerkPlanner passes it, since it needs Clerk's useAuth. */
  garmin?: ReactNode;
}) {
  const [{ state: initial, fromLink }] = useState(initialState);
  const [state, setState] = useState(initial);
  const [shareStatus, setShareStatus] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [activeWorkoutId, setActiveWorkoutId] = useState("");
  const serverKey = savedWorkouts.map((workout) => `${workout.id}:${workout.savedAt}:${workout.name}`).join("|");
  const [workouts, setWorkouts] = useState(savedWorkouts);
  const [seenServerKey, setSeenServerKey] = useState(serverKey);
  if (serverKey !== seenServerKey) {
    setSeenServerKey(serverKey);
    setWorkouts(savedWorkouts);
  }
  const { isDark, toggle: toggleTheme } = useTheme();

  useEffect(() => storeState(state), [state]);

  useEffect(() => {
    document.title = isBeta ? "DPACER Beta – Race pace planner" : "DPACER – Race Pace Calculator for 5K, 10K, Half Marathon & Marathon";
  }, []);

  const update = (patch: Partial<PlanState>) => {
    setShareStatus("");
    setState((prev) => {
      const next = { ...prev, ...patch };
      if (patch.unit && patch.unit !== prev.unit) {
        next.targetPace = Math.round(convertPace(prev.targetPace, prev.unit, patch.unit));
        next.warmUpSeconds = Math.round(convertPace(prev.warmUpSeconds, prev.unit, patch.unit));
        next.manualPaces = resamplePaces(prev.manualPaces, prev.unit, patch.unit, raceMeters(prev));
      }
      if (patch.goalType && patch.goalType !== prev.goalType) {
        Object.assign(next, syncGoal(next, patch.goalType));
      }
      return next;
    });
  };

  const { unit, planMode } = state;
  const unitLabel = UNIT_LABELS[unit];
  const totalMeters = raceMeters(state);
  const totalUnits = toUnits(totalMeters, unit);
  const rows = segmentDistances(totalUnits).length;
  const maxHold = maxHoldUnits(totalUnits);
  const goalSeconds = state.goalType === "finish" ? state.finishSeconds : state.targetPace * totalUnits;
  const averagePace = totalUnits > 0 ? goalSeconds / totalUnits : 0;
  const isManual = planMode === "manual";

  const raceName =
    state.race === "none"
      ? ""
      : state.race === "custom"
        ? `${formatDistance(state.customDistance)} ${UNIT_LABELS[state.customUnit].short}`
        : RACES.find((race) => race.id === state.race)!.name;
  const strategyName = isManual ? "Custom" : STRATEGIES.find((item) => item.id === state.strategy)!.name;

  // Unrounded so untouched splits add up exactly to the goal time.
  const fallbackPace = averagePace > 0 ? averagePace : state.targetPace;
  const manualPaces = useMemo(
    () => Array.from({ length: rows }, (_, index) => state.manualPaces[index] ?? fallbackPace),
    [rows, state.manualPaces, fallbackPace],
  );

  const plan = useMemo(
    () =>
      isManual
        ? manualPlan(totalUnits, manualPaces)
        : generatePlan({
            totalUnits,
            goalSeconds,
            strategy: state.strategy,
            strength: state.strength,
            holdUnits: state.holdUnits,
            warmUpSeconds: state.warmUpEnabled ? state.warmUpSeconds : undefined,
          }),
    [
      isManual,
      totalUnits,
      manualPaces,
      goalSeconds,
      state.strategy,
      state.strength,
      state.holdUnits,
      state.warmUpEnabled,
      state.warmUpSeconds,
    ],
  );
  const planCheckpoints = useMemo(
    () => checkpoints(plan, totalMeters, unit, { every5k: state.race === "custom" }),
    [plan, totalMeters, unit, state.race],
  );
  const finalTime = plan.at(-1)?.elapsed ?? 0;

  const setManualPace = (index: number, pace: number) =>
    update({
      manualPaces: Array.from({ length: rows }, (_, i) => (i === index ? pace : (state.manualPaces[i] ?? null))),
    });

  const warmUpActive = state.warmUpEnabled && !isManual && maxWarmUpSeconds(totalUnits, goalSeconds) > 0;

  const activeWorkout = workouts.find((workout) => workout.id === activeWorkoutId);

  const openSave = () => {
    if (!plan.length) {
      setShareStatus("Choose a race distance before saving.");
      return;
    }
    setSaveError("");
    setSaveName(raceName || "Run");
    setSaveOpen(true);
  };

  const openSaveAsNew = () => {
    if (!plan.length) {
      setShareStatus("Choose a race distance before saving.");
      return;
    }
    setSaveError("");
    setSaveName(activeWorkout?.name || raceName || "Run");
    setSaveOpen(true);
  };

  const confirmUpdate = async () => {
    if (!plan.length) {
      setShareStatus("Choose a race distance before saving.");
      return;
    }
    if (!onPersist || !activeWorkout) {
      openSave();
      return;
    }
    const next = replaceWorkout(workouts, activeWorkout.id, state);
    setSaveBusy(true);
    setShareStatus("");
    try {
      await onPersist(next);
      setWorkouts(next);
      setShareStatus("Run updated.");
    } catch {
      setShareStatus("Could not update this run. Try again.");
    } finally {
      setSaveBusy(false);
    }
  };

  const confirmSave = async () => {
    const name = saveName.trim();
    if (!name) {
      setSaveError("Add a name for this run.");
      return;
    }
    if (!onPersist) return;
    const next = [{ id: crypto.randomUUID(), name, savedAt: Date.now(), state }, ...workouts].slice(0, MAX_SAVED_WORKOUTS);
    setSaveBusy(true);
    try {
      await onPersist(next);
      setWorkouts(next);
      setActiveWorkoutId(next[0]?.id ?? "");
      setSaveOpen(false);
      setShareStatus("Run saved to your account.");
    } catch {
      setSaveError("Could not save this run. Try again.");
    } finally {
      setSaveBusy(false);
    }
  };

  const openWorkout = (workout: SavedWorkout) => {
    setActiveWorkoutId(workout.id);
    setSaveOpen(false);
    setShareStatus("");
    setState(workout.state);
  };

  const editWorkout = (workout: SavedWorkout) => {
    openWorkout(workout);
    setShareStatus(`Editing ${workout.name}. Save run updates this one.`);
    document.getElementById("race-distance")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const downloadPlan = async () => {
    if (!plan.length) {
      setShareStatus("Choose a race distance before downloading.");
      return;
    }
    try {
      await downloadWorkoutFit(`${raceName} ${strategyName}`, state);
      setShareStatus("");
    } catch (error) {
      setShareStatus(error instanceof Error ? error.message : "Could not create the .fit file.");
    }
  };

  const sharePlan = async () => {
    const url = `${window.location.origin}${window.location.pathname}?${encodeState(state)}`;
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: `DPACER plan · ${raceName}`, url });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("Link copied. Anyone who opens it will see this plan.");
    } catch {
      setShareStatus(`Copy this link to share your plan: ${url}`);
    }
  };

  return (
    <main className={`app-shell ${isDark ? "dark" : ""}`}>
      <div aria-hidden="true" className="ambient ambient-one" />
      <div aria-hidden="true" className="ambient ambient-two" />

      <section className="phone-frame">
        <header className="topbar">
          <div className="brand">
            <div className="header-logo-crop">
              <img alt="DPACER" className="header-logo" height={51} src={isDark ? dpacerLogoDark : dpacerLogo} width={180} />
            </div>
            {isBeta && <p className="beta-banner">Beta</p>}
          </div>
          <div className="top-actions">
            {clerkEnabled && (
              <div className="auth-controls">
                <Show when="signed-out">
                  <SignInButton>
                    <button className="auth-button" type="button">
                      Sign in
                    </button>
                  </SignInButton>
                  <SignUpButton>
                    <button className="auth-button auth-button-primary" type="button">
                      Sign up
                    </button>
                  </SignUpButton>
                </Show>
                <Show when="signed-in">
                  <UserButton />
                </Show>
              </div>
            )}
            <button
              aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
              className="theme-button"
              onClick={toggleTheme}
              type="button"
            >
              {isDark ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </header>

        <div className="intro">
          <p>
            {fromLink
              ? "You're viewing a shared plan. Any changes you make are saved on this device."
              : `Build a ${unitLabel.singular}-by-${unitLabel.singular} plan that matches how you want to pace your run.`}
          </p>
        </div>

        <DistanceSection state={state} update={update} />

        <section aria-labelledby="method-heading" className="flow-section">
          <SectionTitle eyebrow="Plan method" id="method-heading" step={2} title="How do you want to plan?" />
          <div aria-label="Plan method" className="choice-toggle" role="group">
            {(
              [
                ["generated", "Generate for me", "Choose a goal and strategy"],
                ["manual", `Set each ${unitLabel.singular}`, "Enter every split yourself"],
              ] as [PlanMode, string, string][]
            ).map(([id, title, description]) => (
              <button
                aria-pressed={planMode === id}
                className={planMode === id ? "active" : ""}
                key={id}
                onClick={() => update({ planMode: id })}
                type="button"
              >
                <strong>{title}</strong>
                <span>{description}</span>
              </button>
            ))}
          </div>
        </section>

        <GoalSection averagePace={averagePace} goalSeconds={goalSeconds} state={state} step={3} update={update} />

        {!isManual && (
          <StrategySection
            goalSeconds={goalSeconds}
            maxHold={maxHold}
            state={state}
            step={4}
            totalUnits={totalUnits}
            update={update}
          />
        )}

        <SplitsSection
          averageGoalPace={averagePace}
          checkpoints={planCheckpoints}
          emptyHint={
            state.race === "none"
              ? "Choose a race distance and your splits will appear here."
              : undefined
          }
          finalTime={finalTime}
          goalSeconds={goalSeconds}
          manual={isManual}
          onPaceChange={setManualPace}
          onPrint={() => window.print()}
          onResetPaces={() => update({ manualPaces: [] })}
          onSave={signedIn ? (activeWorkout ? () => void confirmUpdate() : openSave) : undefined}
          onSaveAsNew={signedIn && activeWorkout ? openSaveAsNew : undefined}
          onDownload={signedOut ? () => void downloadPlan() : undefined}
          garminHowTo={signedOut && plan.length > 0}
          saveBusy={saveBusy}
          onShare={sharePlan}
          onUnitChange={(nextUnit) => update({ unit: nextUnit })}
          plan={plan}
          saving={
            saveOpen
              ? {
                  busy: saveBusy,
                  error: saveError,
                  name: saveName,
                  onCancel: () => {
                    setSaveOpen(false);
                    setSaveError("");
                  },
                  onConfirm: () => {
                    void confirmSave();
                  },
                  onName: setSaveName,
                }
              : undefined
          }
          warmUp={warmUpActive}
          raceName={raceName}
          shareStatus={shareStatus}
          strategyName={strategyName}
          unit={unit}
        />

        {signedIn && (
          <SavedWorkouts
            activeId={activeWorkoutId}
            garmin={garmin}
            onEdit={editWorkout}
            onOpen={openWorkout}
            onUpdate={async (next) => {
              if (!onPersist) return;
              await onPersist(next);
              setWorkouts(next);
              setActiveWorkoutId((current) => (next.some((workout) => workout.id === current) ? current : ""));
            }}
            workouts={workouts}
          />
        )}

        <div className="bottom-summary">
          <div className="bottom-stats">
            <div>
              <span>Distance</span>
              <strong>{totalUnits > 0 ? `${formatDistance(totalUnits)} ${unitLabel.short}` : "–"}</strong>
            </div>
            <div>
              <span>Average pace</span>
              <strong>{plan.length ? `${formatTime(finalTime / totalUnits)} /${unitLabel.short}` : "–"}</strong>
            </div>
            <div>
              <span>Estimated finish</span>
              <strong>{plan.length ? formatTime(finalTime, true) : "–"}</strong>
            </div>
          </div>
          <div className="legal-links">
            {!isBeta && (
              <p className="legal-quick">
                Need a quick pace? Try the <a href="/5k-pace-calculator/">5K</a>,{" "}
                <a href="/10k-pace-calculator/">10K</a>, <a href="/half-marathon-pace-calculator/">half</a> or{" "}
                <a href="/marathon-pace-calculator/">marathon</a> calculators.
              </p>
            )}
            <div className="legal-right">
              <a href="/recap/">Yearly recap</a>
              <span aria-hidden="true" className="legal-sep">|</span>
              <a href={`${import.meta.env.BASE_URL}privacy`}>Privacy</a>
              <span aria-hidden="true" className="legal-sep">|</span>
              <a href={`${import.meta.env.BASE_URL}terms`}>Terms</a>
            </div>
          </div>
        </div>
      </section>

      <PaceBand finalTime={finalTime} plan={plan} raceName={raceName} strategyName={strategyName} unit={unit} />
    </main>
  );
}

function ClerkPlanner() {
  const { isLoaded, isSignedIn, user } = useUser();
  const savedWorkouts = useMemo(
    () => readWorkouts(user?.unsafeMetadata as Record<string, unknown> | undefined),
    [user],
  );

  const persist = async (workouts: SavedWorkout[]) => {
    if (!user) return;
    await user.update({
      unsafeMetadata: withWorkouts(user.unsafeMetadata as Record<string, unknown>, workouts),
    });
  };

  return (
    <GarminLinkProvider>
      <Planner
        garmin={isLoaded && isSignedIn ? <GarminConnect /> : undefined}
        onPersist={isSignedIn ? persist : undefined}
        savedWorkouts={savedWorkouts}
        signedIn={Boolean(isLoaded && isSignedIn)}
        signedOut={isLoaded && !isSignedIn}
      />
    </GarminLinkProvider>
  );
}

export default function App() {
  if (isPrivacyPath()) return <PrivacyPage />;
  if (isTermsPath()) return <TermsPage />;
  if (isForbiddenPath()) return <ForbiddenPage />;
  if (!isPlannerPath()) return <NotFoundPage />;
  if (!clerkEnabled) return <Planner />;
  return <ClerkPlanner />;
}
