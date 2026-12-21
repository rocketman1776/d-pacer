import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { formatDelta, formatDistance, type Unit } from "../lib/pace";
import { splitPacePatch } from "./plan/editPace";
import { clockFor, paceText } from "./plan/format";
import PlanActions, { type SavingState } from "./plan/PlanActions";
import PlanBars from "./plan/PlanBars";
import PlanTable from "./plan/PlanTable";
import type { PlannerApi, PlanViewMode } from "./types";
import useGarminSend from "./useGarminSend";

export type PlanProps = PlannerApi & {
  signedIn: boolean;
  /** Wraps a button in Clerk's SignInButton; undefined when Clerk is off. */
  signIn?: (button: ReactElement) => ReactNode;
  /** Set when a saved run is open: "Update <name>" and "Save as new". */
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
  /** The pacing name in the summary ("Steady pace"); defaults to view.strategyName. */
  strategyName?: string;
};

const VIEWS: [PlanViewMode, string][] = [
  ["table", "Table"],
  ["bars", "Bars"],
];

/** How long the first plan's rows take to set down. */
const REVEAL_MS = 1400;

/** The plan area (#plan): finish, summary, actions, and the plan as a table or bars. */
export default function Plan(props: PlanProps) {
  const { state, view, ui, update, setUi } = props;
  const manual = state.planMode === "manual";
  const unit = view.unit;
  const garmin = useGarminSend();
  const send = garmin.sendFor("current", state);
  const [focusReq, setFocusReq] = useState<{ id: string; select: boolean } | null>(null);
  const showAllRef = useRef<HTMLButtonElement>(null);
  const keepShowAllInView = useRef(false);


  // The first time a plan shows, its rows set down in order (and the bars grow).
  const [hadPlan, setHadPlan] = useState(view.hasPlan);
  const [reveal, setReveal] = useState(false);
  // Finish and Average pace share a line, Average pace on the right. When they can't fit side by side (a long finish
  // time on a 320 phone), Average pace drops to its own line, still on the right.
  const finishRef = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    const row = finishRef.current;
    if (!row) return;
    const fit = () => {
      const [big, avg] = [row.querySelector<HTMLElement>(".fig-big strong"), row.querySelector<HTMLElement>(".fig:not(.fig-big) strong")];
      const label = row.querySelector<HTMLElement>(".fig:not(.fig-big) .fig-label");
      if (!big || !avg || !label) return;
      // Each figure keeps its own width either way, so this never flips back and forth.
      const need = big.offsetWidth + Math.max(avg.offsetWidth, label.offsetWidth) + parseFloat(getComputedStyle(row).columnGap || "0");
      setStacked(need > row.clientWidth);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(row);
    document.fonts?.ready.then(fit, () => {});
    return () => watch.disconnect();
  });
  if (hadPlan !== view.hasPlan) {
    setHadPlan(view.hasPlan);
    setReveal(view.hasPlan);
  }
  useEffect(() => {
    if (!reveal) return;
    const timer = window.setTimeout(() => setReveal(false), REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [reveal]);

  // Focus asked for by a click, once the next render has drawn it.
  useEffect(() => {
    if (!focusReq) return;
    const el = document.getElementById(focusReq.id) as HTMLInputElement | null;
    if (el) {
      el.focus();
      if (focusReq.select) el.select?.();
    }
    setFocusReq(null);
  }, [focusReq]);

  // "Show all" keeps focus (the button stays put) and stays in view as the table grows or shrinks.
  useEffect(() => {
    if (!keepShowAllInView.current) return;
    keepShowAllInView.current = false;
    showAllRef.current?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [ui.showAll]);

  const unitToggle = (
    <div aria-label="Units" className="seg" role="group">
      {(["mi", "km"] as Unit[]).map((option) => (
        <button
          aria-pressed={unit === option}
          data-action="unit"
          data-unit={option}
          id={`unit-${option}`}
          key={option}
          onClick={() => {
            if (option !== state.unit) update({ unit: option });
          }}
          type="button"
        >
          {option}
        </button>
      ))}
    </div>
  );
  const head = (
    <div className="plan-head">
      <h2 className="plan-title" id="plan-title">
        {unit === "mi" ? "Mile by mile" : "Km by km"}
      </h2>
      {unitToggle}
    </div>
  );

  if (!view.hasPlan) {
    return (
      <section aria-labelledby="plan-title" className="plan" id="plan" tabIndex={-1}>
        {head}
        <div className="empty">
          <p>
            {!view.hasDistance
              ? "Pick a distance and type your goal. Your plan shows up right here, no button to press."
              : view.goalSeconds > 0
                ? "Pick a pacing and the plan fills in."
                : view.pacingSet
                  ? `Type your goal ${state.goalType === "pace" ? "pace" : "time"} and the plan fills in.`
                  : `Type your goal ${state.goalType === "pace" ? "pace" : "time"} and pick a pacing. The plan fills in.`}
          </p>
          <div aria-hidden="true" className="ghost">
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <span key={k} />
            ))}
          </div>
        </div>
      </section>
    );
  }

  const T = clockFor(view);
  const finishLabel = state.goalType === "pace" || manual ? "Estimated finish" : "Finish";
  const showDelta = manual && view.goalSeconds > 0;
  const planView: PlanViewMode = ui.planView === "bars" ? "bars" : "table";
  const strategyName = props.strategyName ?? view.strategyName;

  const setPace = (index: number, seconds: number) => update(splitPacePatch(state, view.rows.length, index, seconds));

  return (
    <section aria-labelledby="plan-title" className={`plan${reveal ? " reveal" : ""}`} id="plan" tabIndex={-1}>
      {head}
      <div aria-live="polite" className={`finish${stacked ? " is-stacked" : ""}`} ref={finishRef}>
        <div className="fig fig-big">
          <span className="fig-label">{finishLabel}</span>
          <strong className="num">{T(view.finalTime)}</strong>
          {showDelta && (
            <small className={`delta ${Math.round(view.delta) > 0 ? "is-behind" : "is-ahead"} num`}>
              {`${formatDelta(view.delta)}${Math.round(view.delta) ? " vs goal" : ""}`}
            </small>
          )}
        </div>
        <div className="fig">
          <span className="fig-label">Average pace</span>
          <strong className="num">
            {paceText(view.finalAverage)}
            <span className="per">{` /${unit}`}</span>
          </strong>
        </div>
      </div>
      <dl className="summary is-dup">
        <div>
          <dt>Distance</dt>
          <dd className="num">{`${view.raceName}${state.race !== "custom" ? `, ${formatDistance(view.totalUnits)} ${unit}` : ""}`}</dd>
        </div>
        <div>
          <dt>Pacing</dt>
          <dd>{`${strategyName}${view.warmUpActive ? `, easy first ${view.labels.singular}` : ""}`}</dd>
        </div>
      </dl>
      <PlanActions
        activeRunName={props.activeRunName}
        connected={garmin.connected}
        maxSaved={props.maxSaved}
        onCancelSave={props.onCancelSave}
        onConfirmSave={props.onConfirmSave}
        onOpenSave={props.onOpenSave}
        onPrint={props.onPrint}
        onSaveName={props.onSaveName}
        onSend={() => void garmin.send("current", view.raceName || "Run", state)}
        onShare={props.onShare}
        onShowInMiles={() => {
          update({ unit: "mi" });
          document.getElementById("send-watch")?.focus();
        }}
        onUpdateRun={props.onUpdateRun}
        savedCount={props.savedCount}
        saving={props.saving}
        send={send}
        signIn={props.signIn}
        signedIn={props.signedIn}
        status={ui.status}
        statusUrl={ui.statusUrl}
      />
      {manual && (
        <div className="manual-tools">
          <p>
            {`Type any pace. ${planView === "table" ? "Under each elapsed time you'll see" : "Pick a bar to see"} how far ahead or behind your goal you are.`}
          </p>
          <div className="row">
            <button className="btn btn-line" data-action="reset-paces" onClick={() => update({ manualPaces: [] })} type="button">
              Reset to goal pace
            </button>
            <button className="btn btn-quiet" data-action="manual-off" onClick={() => update({ planMode: "generated" })} type="button">
              Back to a generated plan
            </button>
          </div>
        </div>
      )}
      <div className="table-tools">
        <div aria-label="Show the plan as" className="seg view-switch" role="group">
          {VIEWS.map(([id, name]) => (
            <button
              aria-pressed={planView === id}
              data-action="plan-view"
              data-view={id}
              key={id}
              onClick={() => {
                if (id === "bars") setReveal(false);
                setUi({ planView: id });
              }}
              type="button"
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className={`plan-body view-${planView}`}>
        {planView === "bars" ? (
          <PlanBars manual={manual} onPace={setPace} reveal={reveal} view={view} />
        ) : (
          <>
            <div className="table-wrap">
              <PlanTable
                even={state.strategy === "even"}
                manual={manual}
                onEditRow={(index) => {
                  setFocusReq({ id: `mp-${index}`, select: true });
                  update({ planMode: "manual" });
                }}
                onPace={setPace}
                reveal={reveal}
                view={view}
              />
            </div>
            {view.long && (
              <button
                aria-expanded={ui.showAll}
                className="btn btn-line show-all"
                data-action="show-all"
                id="show-all"
                onClick={() => {
                  keepShowAllInView.current = true;
                  setUi({ showAll: !ui.showAll });
                }}
                ref={showAllRef}
                type="button"
              >
                {ui.showAll ? "Show fewer splits" : `Show all ${view.rows.length} splits`}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
