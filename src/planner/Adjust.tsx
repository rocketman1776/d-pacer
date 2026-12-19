import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { parsePace } from "../lib/goalInput";
import {
  MAX_STRENGTH,
  MIN_STRENGTH,
  STRATEGIES,
  WALK_LIMIT,
  formatDelta,
  formatPace,
  fasterPercent,
  formatTime,
  warmUpBlock,
  type Strategy,
} from "../lib/pace";
import { MAX_PACE_SECONDS, goalSecondsOf } from "../lib/planState";
import type { PlannerApi } from "./types";
import { adjustTakesFocus, warmDraftKey } from "./uiState";
import "./runs.css";

const CURVES: Record<Strategy, string> = {
  even: "2,14 38,14",
  positive: "2,6 38,22",
  negative: "2,22 38,6",
  progression: "2,22 12,22 12,16 22,16 22,10 32,10 32,6 38,6",
};

function Curve({ id }: { id: Strategy }) {
  return (
    <svg aria-hidden="true" className="mini" height="28" viewBox="0 0 40 28" width="40">
      <polyline
        fill="none"
        points={CURVES[id]}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.4"
      />
    </svg>
  );
}

function StepIcon({ plus }: { plus?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      focusable="false"
      height="20"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      width="20"
    >
      <path d={plus ? "M5 12h14M12 5v14" : "M5 12h14"} />
    </svg>
  );
}

/** "first mile +0:23, last mile −0:25" for "How big a change". Empty when nothing changes. */
function changeText({ state, view }: Pick<PlannerApi, "state" | "view">) {
  if (!view.change) return "";
  const { singular } = view.labels;
  const steps = state.strategy === "progression";
  const first = view.oneUnitHalves ? "first half" : steps ? "first step" : `first ${singular}`;
  const last = view.oneUnitHalves ? "second half" : steps ? "last step" : `last ${singular}`;
  const delta = (seconds: number) => formatDelta(seconds).replace("On goal", "0:00");
  return `${first} ${delta(view.change.first)}, ${last} ${delta(view.change.last)}`;
}

const focusWordPace = () => document.getElementById("w-pace")?.focus();

/**
 * Adjust: pacing, how big a change, the progression hold, the easy first mile and splits by hand.
 * Every control stays mounted across changes, so keyboard focus stays where it was.
 */
export default function Adjust({ state, view, ui, update, setUi }: PlannerApi) {
  const panel = useRef<HTMLDivElement>(null);
  const fewer = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<HTMLButtonElement | null>(null);
  const [warmDraft, setWarmDraft] = useState<string | null>(null);
  const [warmError, setWarmError] = useState<ReactNode>("");

  const manual = state.planMode === "manual";
  const labels = view.labels;
  const change = changeText({ state, view });
  const showStrength = !manual && state.strategy !== "even";
  const showHold = !manual && state.strategy === "progression";
  const hold = Math.min(state.holdUnits, view.maxHold);
  const warmUp = view.warmUp;

  // Opening moves focus to the pressed pacing, as the mock's openAdjust does.
  const wasOpen = useRef(ui.adjustOpen);
  // Undo reopening it is not an opening: focus stays on Start over (DPA-5 L5).
  useEffect(() => {
    const opened = adjustTakesFocus(wasOpen.current, ui);
    wasOpen.current = ui.adjustOpen;
    if (!opened || !panel.current) return;
    const el = panel.current;
    const target =
      el.querySelector<HTMLElement>(".strat[aria-pressed=true]") ??
      el.querySelector<HTMLElement>("#adjust-manual[aria-pressed=true]") ??
      el.querySelector<HTMLElement>(".strat");
    target?.focus();
  }, [ui.adjustOpen]);

  // A stepper button that reached its end is disabled, so focus moves to the other one.
  useLayoutEffect(() => {
    const next = pendingFocus.current;
    pendingFocus.current = null;
    if (next && !next.disabled) next.focus();
  });

  // A click outside closes Adjust once the click has done its job (closing on pointerdown would
  // move the page under the pointer). Where it landed is read before any handler redraws the page.
  // The pace and warm-up words toggle Adjust themselves.
  // setUi is read through a ref so a new function from Planner never re-adds the listeners mid-click.
  const setUiRef = useRef(setUi);
  setUiRef.current = setUi;
  useEffect(() => {
    if (!ui.adjustOpen) return;
    let outside = false;
    const read = (event: MouseEvent) => {
      const target = event.target;
      outside = target instanceof Element && !target.closest("#adjust, #w-pace, #w-warm");
    };
    const close = () => {
      if (outside) setUiRef.current({ adjustOpen: false });
      outside = false;
    };
    document.addEventListener("click", read, true);
    document.addEventListener("click", close);
    return () => {
      document.removeEventListener("click", read, true);
      document.removeEventListener("click", close);
    };
  }, [ui.adjustOpen]);

  // Closing Adjust, turning the warm-up off, or a goal or unit change drops a draft and its error.
  const draftKey = warmDraftKey(ui.adjustOpen, state.warmUpEnabled, warmUp?.seconds, state.unit);
  useEffect(() => {
    setWarmDraft(null);
    setWarmError("");
  }, [draftKey]);

  const close = () => {
    setUi({ adjustOpen: false });
    focusWordPace();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    close();
  };

  const stepHold = (step: number) => {
    const next = Math.max(1, Math.min(view.maxHold, hold + step));
    if (next === hold) return;
    if (next <= 1) pendingFocus.current = more.current;
    else if (next >= view.maxHold) pendingFocus.current = fewer.current;
    update({ holdUnits: next });
  };

  const paceText = (seconds: number) => `${formatPace(seconds)} /${labels.short}`;
  const goalText = formatTime(goalSecondsOf(state));

  const commitWarm = () => {
    if (warmDraft == null) return;
    const parsed = parsePace(warmDraft, state.unit);
    if (!parsed) {
      // An empty field goes back to the pace the plan uses.
      setWarmDraft(null);
      setWarmError("");
      return;
    }
    if ("error" in parsed) {
      setWarmError(parsed.error);
      return;
    }
    const seconds = Math.min(MAX_PACE_SECONDS, Math.max(1, Math.round(parsed.seconds)));
    // Too slow is refused like a typo: the draft stays with the reason, and nothing is saved.
    const block = warmUp ? warmUpBlock(seconds, warmUp.range) : null;
    if (block === "walk") {
      setWarmError(
        <>
          An easy first {labels.singular} can be at most <strong>{paceText(WALK_LIMIT[state.unit])}</strong>.
        </>,
      );
      return;
    }
    if (block === "rest") {
      setWarmError(
        <>
          Too slow to still finish in <strong>{goalText}</strong>. The slowest that works is{" "}
          <strong>{paceText(warmUp!.range.max)}</strong>.
        </>,
      );
      return;
    }
    setWarmDraft(null);
    setWarmError("");
    update({ warmUpSeconds: seconds, warmUpSet: true });
  };

  const planPace = warmUp ? <strong>{paceText(warmUp.plan)}</strong> : null;
  // The warning names the fastest split too, when shaping makes it faster than the average (not Steady).
  const fastest =
    warmUp && view.warmUpFastest != null && Math.round(view.warmUpFastest) < Math.round(warmUp.rest)
      ? view.warmUpFastest
      : null;
  const warmNote = warmError ? (
    warmError
  ) : warmUp?.limit === "held" ? (
    <>
      Held at {planPace} so you can still finish in <strong>{goalText}</strong>.
    </>
  ) : warmUp?.limit === "warn" ? (
    <>
      To still finish in <strong>{goalText}</strong>, the rest of your race averages{" "}
      <strong>{paceText(warmUp.rest)}</strong>, {fasterPercent(warmUp.rest, warmUp.range.goalPace)}% faster than goal
      pace.
      {fastest != null && (
        <>
          {" "}
          Your fastest {labels.singular} is <strong>{paceText(fastest)}</strong>.
        </>
      )}
    </>
  ) : warmUp?.limit === "floored" ? (
    <>An easy first {labels.singular} can't be faster than your goal pace ({planPace}).</>
  ) : null;
  // When the plan holds the typed pace inside its limits, the field says it shows what you typed.
  const held = warmUp?.limit === "held" || warmUp?.limit === "floored";

  return (
    <div className="panel adjust" hidden={!ui.adjustOpen} id="adjust" onKeyDown={onKeyDown} ref={panel}>
      <div className="adjust-head">
        <h2>Adjust</h2>
        <button className="btn btn-quiet" onClick={close} type="button">
          Done
        </button>
      </div>
      <div aria-label="Pacing" className="strats" role="group">
        {STRATEGIES.map((item) => {
          const on = !manual && state.strategy === item.id;
          return (
            <button
              aria-pressed={on}
              className={`strat${on ? " is-on" : ""}`}
              data-strategy={item.id}
              key={item.id}
              onClick={() => update({ strategy: item.id, planMode: "generated" })}
              type="button"
            >
              <Curve id={item.id} />
              <span>
                <strong>{item.name}</strong>
                <small>{item.description}</small>
              </span>
            </button>
          );
        })}
      </div>

      {showStrength && (
        <div className="control">
          <label htmlFor="strength">How big a change</label>
          <div className="range-row">
            <span>Small</span>
            <input
              aria-valuetext={change ? `${state.strength} percent, ${change}` : `${state.strength} percent`}
              id="strength"
              max={MAX_STRENGTH}
              min={MIN_STRENGTH}
              onChange={(event) => update({ strength: Number(event.target.value) })}
              step={1}
              type="range"
              value={state.strength}
            />
            <span>Big</span>
          </div>
          <p className="control-note num" id="change-readout">
            {change}
          </p>
        </div>
      )}

      {showHold && (
        <div className="control control-inline">
          <span className="control-label" id="hold-label">
            Change pace every
          </span>
          <div aria-labelledby="hold-label" className="stepper" role="group">
            <button
              aria-label={`Fewer ${labels.plural}`}
              className="icon-btn"
              disabled={hold <= 1}
              onClick={() => stepHold(-1)}
              ref={fewer}
              type="button"
            >
              <StepIcon />
            </button>
            <output aria-live="polite" className="num">
              {hold} {hold === 1 ? labels.singular : labels.plural}
            </output>
            <button
              aria-label={`More ${labels.plural}`}
              className="icon-btn"
              disabled={hold >= view.maxHold}
              onClick={() => stepHold(1)}
              ref={more}
              type="button"
            >
              <StepIcon plus />
            </button>
          </div>
        </div>
      )}

      {view.oneUnitHalves && (
        <p className="control-note">A race this short splits into two halves so the change has room to show.</p>
      )}

      {view.showWarmUpToggle && (
        <div className="control">
          <button
            aria-pressed={state.warmUpEnabled}
            className="toggle"
            id="adjust-warmup"
            onClick={() => update({ warmUpEnabled: !state.warmUpEnabled })}
            type="button"
          >
            <span>
              <strong>Easy first {labels.singular}</strong>
              <small>Start easier so your legs warm up. Your goal time stays the same.</small>
            </span>
            <span aria-hidden="true" className="switch" />
          </button>
          {state.warmUpEnabled && warmUp && (
            <>
              <label className={`field field-inline${held ? " is-held" : ""}`}>
                <span>{held ? "You typed" : `Easy ${labels.singular} pace`}</span>
                <input
                  aria-describedby="warm-note"
                  aria-invalid={warmError ? true : undefined}
                  autoComplete="off"
                  id="warm-pace"
                  inputMode="numeric"
                  onBlur={commitWarm}
                  onChange={(event) => setWarmDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitWarm();
                    }
                  }}
                  spellCheck={false}
                  type="text"
                  value={warmDraft ?? formatPace(warmUp.seconds)}
                />
                <span className="unit">/{labels.short}</span>
              </label>
              <p className={`control-note${warmError ? " is-error" : ""}`} id="warm-note" role="status">
                {warmNote}
              </p>
            </>
          )}
        </div>
      )}

      <div className="control">
        <button
          aria-pressed={manual}
          className="toggle"
          id="adjust-manual"
          onClick={() => update({ planMode: manual ? "generated" : "manual" })}
          type="button"
        >
          <span>
            <strong>Edit splits by hand</strong>
            <small>Starts from the paces above. Type any {labels.singular} you like.</small>
          </span>
          <span aria-hidden="true" className="switch" />
        </button>
      </div>
    </div>
  );
}
