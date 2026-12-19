import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import type { PlanState } from "../../lib/planState";
import type { PlanView } from "../../lib/planView";
import { holdHeight } from "./hold";
import { blockedMove, rulerRest, rulerSpec, rulerStart, rulerTicks, rulerValueText, tunerHelp, type RulerSpec } from "./words";

export const reducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const Minus = () => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    aria-hidden="true"
    focusable="false"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 12h14" />
  </svg>
);
const Plus = () => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    aria-hidden="true"
    focusable="false"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M5 12h14M12 5v14" />
  </svg>
);

export interface TunerProps {
  state: PlanState;
  view: PlanView;
  /** The ruler is wanted on screen (Setup only asks with a distance). */
  open: boolean;
  /** Touch or pen: the help says "tap", and "Type it" shows. */
  touch: boolean;
  /** A new goal from the ruler, in seconds (a pace in pace mode). */
  onSet: (seconds: number) => void;
  /** A tile picked: the same switch as tapping "in" or "averaging" in the sentence. */
  onMode: (goalType: PlanState["goalType"]) => void;
  onDragChange: (dragging: boolean) => void;
  onType: () => void;
  onDone: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  boxRef: Ref<HTMLDivElement>;
}

type Phase = "hidden" | "entering" | "shown" | "leaving";

/** Dial's ruler, slid in under the sentence. Stays in the page (hidden) so #tuner-help can describe the goal. */
export default function Tuner({ state, view, open, touch, onSet, onMode, onDragChange, onType, onDone, onKeyDown, boxRef }: TunerProps) {
  const [phase, setPhase] = useState<Phase>(open ? "shown" : "hidden");
  const spec = useMemo(
    () => (view.hasDistance ? rulerSpec(state, view) : null),
    // The ruler's ends only move with the mode, the distance and the unit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.goalType, state.race, view.totalMeters, state.unit, view.hasDistance],
  );

  const phaseRef = useRef<Phase>(phase);
  // Slide in and out like the mock: is-entering for 320 ms, is-leaving for 200 ms, none with reduced motion.
  useLayoutEffect(() => {
    const go = (next: Phase) => {
      phaseRef.current = next;
      setPhase(next);
    };
    const now = phaseRef.current;
    let timer = 0;
    if (open && (now === "hidden" || now === "leaving")) {
      if (reducedMotion()) go("shown");
      else {
        go("entering");
        timer = window.setTimeout(() => go("shown"), 320);
      }
    } else if (!open && (now === "shown" || now === "entering")) {
      if (reducedMotion()) go("hidden");
      else {
        go("leaving");
        timer = window.setTimeout(() => go("hidden"), 200);
      }
    }
    return () => window.clearTimeout(timer);
  }, [open]);

  // The ruler is drawn while open, and while it slides away.
  const visible = (open || phase !== "hidden") && spec != null;

  // While the ruler is open the help text never gets shorter, so a line leaving it ("Suggested start…" after
  // the first move) doesn't move the tiles under it. A new window width measures afresh.
  const helpRef = useRef<HTMLParagraphElement>(null);
  const helpHold = useRef({ tallest: 0, width: 0 });
  useLayoutEffect(() => {
    const el = helpRef.current;
    if (!el) return;
    const h = helpHold.current;
    el.style.removeProperty("min-height");
    if (!open || !visible) {
      h.tallest = 0;
      return;
    }
    if (h.width !== window.innerWidth) {
      h.width = window.innerWidth;
      h.tallest = 0;
    }
    h.tallest = holdHeight(h.tallest, el.getBoundingClientRect().height);
    el.style.minHeight = `${h.tallest}px`;
  });
  const pace = state.goalType === "pace";
  const className = [
    "tuner",
    phase === "entering" ? "is-entering" : "",
    phase === "leaving" ? "is-leaving" : "",
    touch ? "is-touch" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={className}
      id="tuner"
      role="group"
      aria-labelledby="tuner-title"
      hidden={!visible}
      ref={boxRef}
      onKeyDown={onKeyDown}
    >
      <p className="tuner-title" id="tuner-title">
        {pace ? `Drag to set your average pace per ${view.labels.singular}` : "Drag to set your finish time"}
      </p>
      <div className="ruler" id="ruler">
        {visible && spec && <Ruler state={state} view={view} spec={spec} onSet={onSet} onDragChange={onDragChange} />}
      </div>
      <div className="tuner-foot">
        <p className="ruler-caption" id="tuner-help" ref={helpRef}>
          {spec ? tunerHelp(state, view, spec, touch) : ""}
        </p>
        <div className="tuner-btns">
          <button className="btn btn-quiet tuner-type" id="tuner-type" type="button" onClick={onType}>
            Type it
          </button>
          <button className="btn btn-line tuner-done" id="tuner-done" type="button" onClick={onDone}>
            Done
          </button>
        </div>
      </div>
      <div className="tuner-modes" role="group" aria-label="Set the goal as">
        <button
          className="tuner-mode"
          id="mode-finish"
          type="button"
          aria-pressed={!pace}
          onClick={() => pace && onMode("finish")}
        >
          Total time
        </button>
        <button
          className="tuner-mode"
          id="mode-pace"
          type="button"
          aria-pressed={pace}
          onClick={() => !pace && onMode("pace")}
        >
          Average pace
        </button>
      </div>
    </div>
  );
}

interface RulerProps {
  state: PlanState;
  view: PlanView;
  spec: RulerSpec;
  onSet: (seconds: number) => void;
  onDragChange: (dragging: boolean) => void;
}

/** The − button, the draggable tape under a fixed needle, and the + button. */
function Ruler({ state, view, spec, onSet, onDragChange }: RulerProps) {
  const pace = spec.mode === "pace";
  const current = pace ? state.targetPace : view.goalSeconds;
  const has = current > 0;
  // With no goal the needle starts at a typical time for the distance; the goal stays empty until a move.
  const start = has ? 0 : rulerStart(state);
  const viewRef = useRef<HTMLDivElement>(null);
  const tapeRef = useRef<HTMLDivElement>(null);
  // Drag state lives here, not in React state: a drag moves the tape every frame without re-rendering.
  const R = useRef({ value: rulerRest(spec, current, start), dragging: false, start: 0, startVal: 0, raf: 0, fresh: true, spec });
  const [dragging, setDragging] = useState(false);
  const { width, ticks } = useMemo(() => rulerTicks(spec, view.totalUnits), [spec, view.totalUnits]);

  const placeTape = (animate: boolean) => {
    const box = viewRef.current;
    const tape = tapeRef.current;
    if (!box || !tape) return;
    const s = R.current.spec;
    const x = box.clientWidth / 2 - ((R.current.value - s.min) / s.tick) * s.px;
    tape.style.transition = animate && !reducedMotion() ? "transform 260ms cubic-bezier(.2,.7,.2,1)" : "none";
    tape.style.transform = `translateX(${x}px)`;
  };

  // After every render: the needle follows the goal, unless a drag holds it. A new ruler jumps there, the same one slides.
  useLayoutEffect(() => {
    const r = R.current;
    if (r.spec !== spec && !r.dragging) {
      r.spec = spec;
      r.fresh = true;
    }
    if (!r.dragging) r.value = rulerRest(r.spec, current, start);
    placeTape(!r.dragging && !r.fresh);
    r.fresh = false;
  });

  const setRuler = (target: number, animate: boolean, dir: number) => {
    const s = R.current.spec;
    const value = Math.max(s.min, Math.min(s.max, Math.round(target)));
    if (blockedMove(s, current, value, dir)) return;
    R.current.value = value;
    placeTape(animate);
    onSet(value);
  };
  // The wheel listener is attached once (it must not be passive), so it reads the latest setRuler.
  const setRulerRef = useRef(setRuler);
  setRulerRef.current = setRuler;

  useEffect(() => {
    const box = viewRef.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      // Sideways only: an up or down wheel scrolls the page.
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const r = R.current;
      const s = r.spec;
      const by = Math.round(((event.deltaX / s.px) * s.tick) / s.step) * s.step;
      setRulerRef.current(r.value + by, false, Math.sign(event.deltaX));
    };
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => placeTape(false), 120);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("resize", onResize);
    return () => {
      box.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
      cancelAnimationFrame(R.current.raf);
    };
    // placeTape and R only read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const endDrag = () => {
    const r = R.current;
    if (!r.dragging) return;
    r.dragging = false;
    cancelAnimationFrame(r.raf);
    // The last frame's goal may still be waiting: set it now so the plan matches the needle.
    if (r.value !== current) onSet(r.value);
    setDragging(false);
    onDragChange(false);
  };

  const shownValue = dragging ? R.current.value : rulerRest(spec, current, start);
  const viewClass = ["ruler-view", dragging ? "is-dragging" : "", has ? "" : "is-empty"].filter(Boolean).join(" ");

  return (
    <>
      <button
        className="ruler-step"
        type="button"
        aria-label={pace ? "5 seconds faster" : "1 minute faster"}
        onClick={() => setRuler(R.current.value - spec.nudge, true, -1)}
      >
        <Minus />
      </button>
      <div
        className={viewClass}
        id="ruler-view"
        ref={viewRef}
        role="slider"
        tabIndex={0}
        aria-label={pace ? `Goal average pace per ${view.labels.singular}` : "Goal finish time"}
        aria-valuemin={spec.min}
        aria-valuemax={spec.max}
        aria-valuenow={Math.round(shownValue)}
        aria-valuetext={rulerValueText(state, view, spec)}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          const r = R.current;
          r.dragging = true;
          r.start = event.clientX;
          r.startVal = r.value;
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          onDragChange(true);
        }}
        onPointerMove={(event) => {
          const r = R.current;
          if (!r.dragging) return;
          const s = r.spec;
          const dx = event.clientX - r.start;
          let value = r.startVal - (dx / s.px) * s.tick;
          value = Math.max(s.min, Math.min(s.max, Math.round(value / s.step) * s.step));
          if (value === r.value) return;
          r.value = value;
          placeTape(false);
          cancelAnimationFrame(r.raf);
          r.raf = requestAnimationFrame(() => onSet(value));
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={(event) => {
          const s = R.current.spec;
          if (event.key === "Home") {
            event.preventDefault();
            setRuler(s.min, true, -1);
            return;
          }
          if (event.key === "End") {
            event.preventDefault();
            setRuler(s.max, true, 1);
            return;
          }
          const steps: Record<string, number> = {
            ArrowLeft: -s.step,
            ArrowDown: -s.step,
            ArrowRight: s.step,
            ArrowUp: s.step,
            PageDown: -s.page,
            PageUp: s.page,
          };
          const by = steps[event.key];
          if (by) {
            event.preventDefault();
            setRuler(R.current.value + by * (event.shiftKey ? 10 : 1), true, Math.sign(by));
          }
        }}
      >
        <div className="tape" id="tape" ref={tapeRef}>
          <svg
            className="tape-svg"
            width={width}
            height="92"
            viewBox={`0 0 ${width} 92`}
            aria-hidden="true"
            focusable="false"
          >
            {ticks.map((tick) => (
              <g key={tick.x}>
                <line
                  x1={tick.x}
                  x2={tick.x}
                  y1="30"
                  y2={30 + tick.height}
                  className={tick.major ? "t-major" : "t-minor"}
                />
                {tick.main != null && (
                  <>
                    <text x={tick.x} y="22" className="t-main">
                      {tick.main}
                    </text>
                    <text x={tick.x} y="84" className="t-sub">
                      {tick.sub}
                    </text>
                  </>
                )}
              </g>
            ))}
          </svg>
        </div>
        <div className="needle" aria-hidden="true">
          <span className="needle-line" />
          <span className="thumb">
            <svg width="12" height="10" viewBox="0 0 12 10">
              <line x1="2" y1="1" x2="2" y2="9" />
              <line x1="6" y1="1" x2="6" y2="9" />
              <line x1="10" y1="1" x2="10" y2="9" />
            </svg>
          </span>
        </div>
        <span className="ruler-axis ruler-axis-top" aria-hidden="true">
          {pace ? `/${view.labels.short}` : "finish"}
        </span>
        <span className="ruler-axis ruler-axis-bottom" aria-hidden="true">
          {pace ? "finish" : `/${view.labels.short}`}
        </span>
      </div>
      <button
        className="ruler-step"
        type="button"
        aria-label={pace ? "5 seconds slower" : "1 minute slower"}
        onClick={() => setRuler(R.current.value + spec.nudge, true, 1)}
      >
        <Plus />
      </button>
    </>
  );
}
