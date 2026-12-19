import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { RaceId, Unit } from "../lib/pace";
import type { GoalType } from "../lib/planState";
import type { PlannerApi } from "./types";
import DistancePanel from "./setup/DistancePanel";
import Readout from "./setup/Readout";
import { holdTile, liftAllowed } from "./setup/hold";
import Tuner, { reducedMotion } from "./setup/Tuner";
import {
  articleFor,
  distanceWord,
  fp,
  goalFieldText,
  goalKey,
  goalParse,
  goalTime,
  planGoalKey,
  strategyPhrase,
} from "./setup/words";

export interface StartOverProps {
  /** Something to clear: a distance, a goal, pacing off its defaults or an open run. */
  canStartOver: boolean;
  onStartOver: () => void;
  /** "Plan cleared." with Undo shows where the hint was. */
  undo: boolean;
  onUndo: () => void;
  /** True while the pointer is on the Undo box, or keyboard focus is in it. Planner runs the timer. */
  onUndoHold: (held: boolean) => void;
  /** Text for the polite #sr-status live region. */
  announce: string;
}

export type SetupProps = PlannerApi & {
  /** The notices, after the sr-only h1 and before the sentence. */
  before?: ReactNode;
  /** The Adjust panel, last inside the section. */
  after?: ReactNode;
  startOver: StartOverProps;
};

/** The goal field's text, and the plan goal key it was last synced to (see planGoalKey). */
interface GoalField {
  text: string;
  key: string;
  /** Synced from the plan (reads as exactly the plan's goal), not typed. */
  fromPlan: boolean;
}

/** Selectors tried in order; the first match gets focus. */
type Pending = { targets: string[]; select?: boolean } | null;

/** Tap or focus here and the ruler stays open. The in/averaging word keeps it open too. */
const IN_TUNER = "#goal-wrap, #tuner, #w-mode";
const isTouch = (ptr: string) => ptr === "touch" || ptr === "pen";

/** The setup column: the editable sentence, the ruler, the readout, the distance picker and Start over. */
export default function Setup({ state, view, ui, update, setUi, before, after, startOver }: SetupProps) {
  const pace = state.goalType === "pace";
  const hasDistance = view.hasDistance;

  // ---------- The goal field ----------
  const planText = goalFieldText(state);
  const planKeyNow = planGoalKey(state);
  const [goal, setGoal] = useState<GoalField>({ text: planText, key: planKeyNow, fromPlan: true });
  let field = goal;
  if (goal.key !== planKeyNow) {
    // The plan's goal moved without the field (a distance switch kept the pace, the unit or in/averaging
    // changed, Start over, Undo, a shared link): show the plan's goal.
    field = { text: planText, key: planKeyNow, fromPlan: true };
    setGoal(field);
  }
  const parse = goalParse(state, view, field.text, field.fromPlan);
  const bad = !!parse && "error" in parse;

  // ---------- Screen state ----------
  const [tunerOpen, setTunerOpenState] = useState(false);
  const [distanceOpen, setDistanceOpenState] = useState(
    () => state.race === "none" || (state.race === "custom" && !hasDistance),
  );
  const [touch, setTouch] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [, force] = useReducer((n: number) => n + 1, 0);

  const goalRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const tunerRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const undoBoxRef = useRef<HTMLParagraphElement>(null);
  // Read by the document listeners and by focus handlers that run before React re-renders.
  const local = useRef({
    tunerOpen: false,
    distanceOpen: distanceOpen,
    ptr: "mouse",
    typing: false,
    pressOpen: false,
    focusSelect: false,
    skipFocusOpen: false,
    pointerDown: false,
    pdTimer: 0,
    outside: null as { tuner: boolean; picker: boolean } | null,
    /** The race just picked here, so the picker doesn't follow it like an outside change. */
    ownRace: "" as string,
    pending: null as Pending,
    undoHover: false,
    undoFocus: false,
    undoHeld: false,
    /** Focus is anywhere in the Undo box, by any pointer. */
    undoIn: false,
    /** Px the stuck desktop column is moved up to keep a tapped mode tile still (DPA-7). */
    stickyShift: 0,
    /** Px the desktop column is lifted (a transform) once the header has scrolled away (DPA-7). */
    colLift: 0,
    /** A scroll came while a press was under way: the lift is checked once the press ends. */
    liftPending: false,
  });
  const L = local.current;

  const setTunerOpen = (open: boolean) => {
    L.tunerOpen = open;
    // A closing ruler drops any hold at once, not on the next frame (which a background tab may never run).
    if (!open) hold.current = null;
    setTunerOpenState(open);
  };
  const setDistanceOpen = (open: boolean) => {
    L.distanceOpen = open;
    setDistanceOpenState(open);
  };
  /** Focus something once the next render is on screen (a field that is disabled until then, a panel that opens). */
  const focusAfterRender = (pending: Pending) => {
    L.pending = pending;
    force();
  };

  const focusGoal = () => {
    const input = goalRef.current;
    if (!input) return;
    L.skipFocusOpen = true;
    input.focus();
    L.skipFocusOpen = false;
  };

  const openTuner = () => {
    if (L.tunerOpen || !hasDistance) return;
    setTunerOpen(true);
    if (L.distanceOpen && hasDistance) setDistanceOpen(false);
    // On a phone, keep the whole ruler and Done on screen.
    if (L.ptr === "touch") {
      requestAnimationFrame(() => {
        const box = tunerRef.current;
        if (!box) return;
        const rect = box.getBoundingClientRect();
        if (rect.bottom > window.innerHeight) {
          window.scrollBy({
            top: rect.bottom - window.innerHeight + 12,
            behavior: reducedMotion() ? "auto" : "smooth",
          });
        }
      });
    }
  };

  const closeTuner = (refocus: boolean) => {
    if (!L.tunerOpen) return;
    setTunerOpen(false);
    if (refocus) {
      // On a phone the field stays read-only, so focus comes back without opening the keyboard.
      if (isTouch(L.ptr) && !L.typing && goalRef.current) goalRef.current.readOnly = true;
      focusGoal();
    }
  };

  /** What the runner typed. Text that can't be read keeps the last good plan; leaving the field puts that goal back. */
  const applyGoalText = (text: string) => {
    const next = goalParse(state, view, text, false);
    if (next && "error" in next) {
      setGoal({ text, key: planKeyNow, fromPlan: false });
      return;
    }
    const seconds = next ? next.seconds : 0;
    setGoal({ text, key: goalKey(state.goalType, state.unit, seconds), fromPlan: false });
    update(pace ? { targetPace: seconds } : { finishSeconds: seconds });
  };

  /** A goal from the ruler. */
  const setGoalValue = (seconds: number) => {
    const text = pace ? fp(seconds) : goalTime(seconds);
    setGoal({ text, key: goalKey(state.goalType, state.unit, seconds), fromPlan: true });
    update(pace ? { targetPace: seconds } : { finishSeconds: seconds });
  };

  // A typed goal is read again when the distance or unit changes under it (a time like "330" can mean
  // 3:30 or 3:30:00, and "too slow" depends on the distance). Switches that moved the goal resynced it above.
  const reread = useRef({ meters: view.totalMeters, unit: state.unit });
  useEffect(() => {
    const before = reread.current;
    if (before.meters === view.totalMeters && before.unit === state.unit) return;
    reread.current = { meters: view.totalMeters, unit: state.unit };
    if (field.fromPlan || !field.text || !parse || "error" in parse) return;
    const planValue = pace ? state.targetPace : state.finishSeconds;
    if (parse.seconds !== planValue) applyGoalText(field.text);
  });

  // ---------- The distance picker follows the plan ----------
  const raceSeen = useRef(state.race);
  useLayoutEffect(() => {
    if (raceSeen.current === state.race) return;
    raceSeen.current = state.race;
    const own = L.ownRace === state.race;
    L.ownRace = "";
    // A race picked here sets the picker itself. Anything else (Start over, Undo, a saved run, a shared link)
    // opens it when there is no distance and closes it otherwise.
    if (!own) setDistanceOpen(state.race === "none" || (state.race === "custom" && !hasDistance));
  });

  // ---------- Focus after a render ----------
  useLayoutEffect(() => {
    // A chip for the race already on screen changes nothing: forget it.
    if (L.ownRace === state.race) L.ownRace = "";
    const pending = L.pending;
    if (!pending) return;
    L.pending = null;
    const el = pending.targets.map((selector) => document.querySelector<HTMLElement>(selector)).find(Boolean);
    if (!el) return;
    el.focus();
    if (pending.select && el instanceof HTMLInputElement) el.select();
  });

  // ---------- The goal field's width ----------
  // While typing, the field is as wide as the finished time will be, so leaving it doesn't reflow the sentence.
  const sizeGoal = () => {
    const input = goalRef.current;
    const measure = measureRef.current;
    if (!input || !measure) return;
    const width = (text: string, placeholder = false) => {
      measure.style.fontWeight = placeholder ? "600" : "";
      measure.textContent = text;
      return measure.getBoundingClientRect().width;
    };
    let w = input.value ? width(input.value) : width(input.placeholder, true);
    if (input.value && document.activeElement === input && parse && !bad) w = Math.max(w, width(planText));
    // Emptied once measured: hidden text left in it still counts toward the page's width, and a goal
    // near the end of a line would let the page scroll sideways.
    measure.textContent = "";
    input.style.width = `${Math.ceil(w) + 2}px`;
  };
  const sizeGoalRef = useRef(sizeGoal);
  sizeGoalRef.current = sizeGoal;
  useLayoutEffect(() => sizeGoalRef.current());

  // Desktop: the column sticks, but a tall one (Adjust open) scrolls until its end is on screen.
  const fitSticky = () => {
    const section = sectionRef.current;
    if (section) section.style.top = `${Math.min(24, window.innerHeight - section.offsetHeight - 24) - L.stickyShift}px`;
  };
  useLayoutEffect(fitSticky);
  const fitStickyRef = useRef(fitSticky);
  fitStickyRef.current = fitSticky;

  // ---------- What was pressed stays under the finger (DPA-7) ----------
  // A move on the ruler or a mode tile rewrites the sentence ("in" / "averaging", h:mm:ss / m:ss /mi, a goal
  // in place of the placeholder), which can add or drop a line above the ruler. Whatever it does, the ruler
  // or the tapped tile ends up where it was: a shorter sentence keeps its old height, a longer one scrolls
  // the page (or, on a stuck desktop column, the column) by the same amount. All of it is let go when the
  // ruler closes.
  const hold = useRef<{ id: string; top: number; at: number; frame?: number } | null>(null);
  const holdStill = (id: string) => {
    const el = document.getElementById(id);
    const rect = el?.getBoundingClientRect();
    // Only something on screen in an open ruler is held.
    hold.current = L.tunerOpen && rect && rect.height > 0 ? { id, top: rect.top, at: performance.now() } : null;
    if (!hold.current) return;
    // The browser's own scroll anchoring would fight the hold's scroll: off until the ruler closes.
    document.documentElement.style.overflowAnchor = "none";
    // The sentence can't get shorter from here on: on a short page a shorter one would pull the scroll back
    // before the hold could act.
    const sentence = document.getElementById("sentence");
    if (sentence) sentence.style.minHeight = `${sentence.getBoundingClientRect().height}px`;
  };
  const onMode = (goalType: GoalType) => {
    holdStill(`mode-${goalType}`);
    update({ goalType });
  };
  const onRulerSet = (seconds: number) => {
    holdStill("ruler");
    setGoalValue(seconds);
  };
  // After the goal's width and the sticky column are set for this render.
  useLayoutEffect(() => {
    let held = hold.current;
    // A hold is for the press that made it: none once the ruler has closed, and none left from long ago
    // (a frame that never ran, in a background tab).
    if (held && (!L.tunerOpen || performance.now() - held.at > 1000)) held = hold.current = null;
    // Held until the next frame: the goal field resyncs in a render right after this one, and that one counts too.
    if (held && !held.frame) held.frame = requestAnimationFrame(() => hold.current === held && (hold.current = null));
    const el = held && document.getElementById(held.id);
    const sentence = document.getElementById("sentence");
    if (!held || !el || !sentence) return;
    const root = document.documentElement;
    const section = sectionRef.current;
    const sticky = section && getComputedStyle(section).position === "sticky";
    // Desktop, header scrolled away: the column itself moves (a transform works stuck or not), so the page
    // and the plan beside it stay put. A shorter sentence still keeps its height.
    const header = document.querySelector(".ol .top");
    if (sticky && section && (!header || header.getBoundingClientRect().bottom <= 0)) {
      const moved = el.getBoundingClientRect().top - held.top;
      if (moved <= -0.5) sentence.style.minHeight = `${sentence.getBoundingClientRect().height - moved}px`;
      else if (moved >= 0.5) {
        L.colLift += moved;
        section.style.transition = "none";
        section.style.transform = `translateY(${-L.colLift}px)`;
      }
      return;
    }
    // Desktop: how far the page can scroll before the sticky column sticks (0 once it is stuck).
    const toStick = sticky && section ? section.getBoundingClientRect().top - (parseFloat(section.style.top) || 0) : Infinity;
    const plan = holdTile(
      el.getBoundingClientRect().top - held.top,
      window.scrollY,
      root.scrollHeight - window.innerHeight,
      toStick,
    );
    if (plan.lock) sentence.style.minHeight = `${sentence.getBoundingClientRect().height + plan.lock}px`;
    if (plan.extra) document.body.style.paddingBottom = `${(parseFloat(document.body.style.paddingBottom) || 0) + plan.extra}px`;
    if (plan.scroll) window.scrollBy({ top: plan.scroll, behavior: "instant" });
    if (plan.shift && sticky) {
      L.stickyShift += plan.shift;
      fitSticky();
    }
    // A column only just at its sticking point isn't stuck yet, so a shift can fall short: scroll what's left.
    const left = el.getBoundingClientRect().top - held.top;
    if (left >= 0.5) {
      const room = window.scrollY + left - (root.scrollHeight - window.innerHeight);
      if (room > 0) document.body.style.paddingBottom = `${(parseFloat(document.body.style.paddingBottom) || 0) + room}px`;
      window.scrollBy({ top: left, behavior: "instant" });
    }
  });
  // A lifted column never sits above the header: scrolling back up gives the lift back as the header
  // comes down, so the column stops at the header's bottom and settles back in place at the top of the
  // page. Only on scroll or resize, and not while a press is under way (the tile stays under the pointer).
  const clampLift = () => {
    const section = sectionRef.current;
    if (!L.colLift || !section) return;
    if (L.pointerDown) {
      L.liftPending = true;
      return;
    }
    L.liftPending = false;
    const header = document.querySelector(".ol .top")?.getBoundingClientRect();
    const shown = new DOMMatrixReadOnly(getComputedStyle(section).transform).m42;
    const unlifted = section.getBoundingClientRect().top - shown;
    const lift = liftAllowed(L.colLift, unlifted, header ? header.bottom : -Infinity, header ? header.top : -Infinity);
    if (lift === L.colLift) return;
    // A big step eases while the header is still off screen; with the header showing, the column moves
    // in step with it, so it never passes the header's bottom even for a frame.
    const step = L.colLift - lift;
    L.colLift = lift;
    const ease = step > 8 && !reducedMotion() && !(header && header.bottom > 0);
    section.style.transition = ease ? "transform .18s ease-out" : "none";
    if (lift) section.style.transform = `translateY(${-lift}px)`;
    else section.style.removeProperty("transform");
  };
  const clampLiftRef = useRef(clampLift);
  clampLiftRef.current = clampLift;
  useEffect(() => {
    if (!tunerOpen) return;
    // A press that came during a scroll checks once it ends; a press alone never moves the column.
    const later = () => L.liftPending && window.setTimeout(() => clampLiftRef.current(), 0);
    const now = () => clampLiftRef.current();
    window.addEventListener("scroll", now, { passive: true });
    window.addEventListener("resize", now);
    document.addEventListener("click", later, true);
    document.addEventListener("pointercancel", later, true);
    return () => {
      window.removeEventListener("scroll", now);
      window.removeEventListener("resize", now);
      document.removeEventListener("click", later, true);
      document.removeEventListener("pointercancel", later, true);
    };
  }, [tunerOpen]);

  useEffect(() => {
    const release = () => {
      hold.current = null;
      if (L.colLift) {
        L.colLift = 0;
        sectionRef.current?.style.removeProperty("transform");
      }
      sectionRef.current?.style.removeProperty("transition");
      document.getElementById("sentence")?.style.removeProperty("min-height");
      document.body.style.removeProperty("padding-bottom");
      document.documentElement.style.removeProperty("overflow-anchor");
      if (L.stickyShift) {
        L.stickyShift = 0;
        fitStickyRef.current();
      }
    };
    if (!tunerOpen) release();
    return release;
  }, [tunerOpen]);


  // ---------- Document listeners ----------
  const live = useRef({
    closeTuner,
    closeDistance: () => {},
    escape: (_event: globalThis.KeyboardEvent) => {},
  });
  live.current.closeTuner = closeTuner;
  live.current.closeDistance = () => {
    if (L.distanceOpen && hasDistance) setDistanceOpen(false);
  };
  live.current.escape = (event) => {
    if (event.defaultPrevented) return;
    if (L.tunerOpen) {
      event.preventDefault();
      closeTuner(true);
    } else if (document.querySelector("#account-menu:not([hidden])")) {
      // The header's account menu closes first.
      return;
    } else if (ui.adjustOpen) {
      event.preventDefault();
      setUi({ adjustOpen: false });
      document.getElementById("w-pace")?.focus();
    } else if (L.distanceOpen && hasDistance) {
      event.preventDefault();
      setDistanceOpen(false);
      document.getElementById("w-distance")?.focus();
    }
  };

  useEffect(() => {
    const inTuner = (target: EventTarget | null) => target instanceof Element && !!target.closest(IN_TUNER);
    const onPointerDown = (event: PointerEvent) => {
      L.ptr = event.pointerType || "mouse";
      setTouch(isTouch(L.ptr));
      L.pointerDown = true;
      window.clearTimeout(L.pdTimer);
      L.pdTimer = window.setTimeout(() => (L.pointerDown = false), 1000);
    };
    const onPointerCancel = () => (L.pointerDown = false);
    const onKeyCapture = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Tab") {
        L.ptr = "keyboard";
        setTouch(false);
      }
    };
    // Keyboard focus leaving closes the ruler at once; a pointer closes it on its click, after the click has done its job.
    const onFocusIn = (event: FocusEvent) => {
      if (L.tunerOpen && !L.pointerDown && !inTuner(event.target)) live.current.closeTuner(false);
    };
    // Where the click landed is read before any handler re-renders the page.
    const onClickCapture = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        L.outside = null;
        return;
      }
      L.outside = {
        tuner: L.tunerOpen && !inTuner(target) && !target.closest("#distance-panel"),
        picker: L.distanceOpen && !target.closest("#distance-panel, #w-distance"),
      };
    };
    // A click outside the ruler or the distance picker closes it, after the click itself has run.
    const onClick = () => {
      const outside = L.outside;
      L.outside = null;
      L.pointerDown = false;
      if (!outside) return;
      if (outside.tuner) live.current.closeTuner(false);
      if (outside.picker) live.current.closeDistance();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") live.current.escape(event);
    };
    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        sizeGoalRef.current();
        fitStickyRef.current();
      }, 120);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointercancel", onPointerCancel, true);
    document.addEventListener("keydown", onKeyCapture, true);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(() => sizeGoalRef.current()).catch(() => {});
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => fitStickyRef.current()) : null;
    if (observer && sectionRef.current) observer.observe(sectionRef.current);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointercancel", onPointerCancel, true);
      document.removeEventListener("keydown", onKeyCapture, true);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("click", onClickCapture, true);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
      window.clearTimeout(resizeTimer);
      window.clearTimeout(L.pdTimer);
      observer?.disconnect();
    };
    // Listeners read the latest state through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Start over and Undo ----------
  const { canStartOver, onStartOver, undo, onUndo, onUndoHold, announce } = startOver;
  const startOverOff = undo || !canStartOver;

  const holdUndo = () => {
    const held = L.undoHover || L.undoFocus;
    if (held === L.undoHeld) return;
    L.undoHeld = held;
    onUndoHold(held);
  };

  // Undo went away on its own while focus was on it: focus goes to the distance word.
  const undoBefore = useRef(undo);
  useLayoutEffect(() => {
    const was = undoBefore.current;
    undoBefore.current = undo;
    if (!was || undo) return;
    const hadFocus = L.undoIn;
    L.undoIn = false;
    L.undoHover = false;
    L.undoFocus = false;
    L.undoHeld = false;
    const active = document.activeElement;
    if (hadFocus && (!active || active === document.body)) document.getElementById("w-distance")?.focus();
    // L is a stable ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo]);

  const handleStartOver = () => {
    if (startOverOff) return;
    onStartOver();
    L.typing = false;
    // Resync the goal field from the blank plan on the next render.
    setGoal({ text: "", key: "", fromPlan: true });
    setTunerOpen(false);
    setDistanceOpen(true);
    // Focus goes to the distance word, where a new plan starts. The message is announced, not focused.
    focusAfterRender({ targets: ["#w-distance"] });
  };

  const handleUndo = () => {
    L.undoIn = false;
    L.undoFocus = false;
    L.undoHover = false;
    L.undoHeld = false;
    onUndo();
    setGoal({ text: "", key: "", fromPlan: true });
    focusAfterRender({ targets: ["#start-over"] });
  };

  // ---------- Distance ----------
  const pickRace = (race: RaceId | "custom") => {
    L.ownRace = race;
    if (race === "custom") {
      update({ race: "custom", unit: state.customUnit });
      focusAfterRender({ targets: ["#custom-distance"], select: true });
      return;
    }
    // Planner keeps the average pace on a distance switch.
    update({ race });
    setDistanceOpen(false);
    // Picking a distance selects the whole time, so typing replaces it. On a phone, without the keyboard.
    if (isTouch(L.ptr) && !L.typing && goalRef.current) goalRef.current.readOnly = true;
    focusAfterRender({ targets: ["#goal"], select: true });
  };

  const toggleDistance = () => {
    const open = !L.distanceOpen;
    setDistanceOpen(open);
    if (open) focusAfterRender({ targets: ["#distance-panel button[aria-pressed=true]", "#distance-panel button"] });
  };

  // Adjust moves focus to the pressed pacing itself when it opens.
  const toggleAdjust = () => setUi({ adjustOpen: !ui.adjustOpen });

  // ---------- The goal field's events ----------
  const onGoalPointerDown = (event: ReactPointerEvent<HTMLInputElement>) => {
    L.ptr = event.pointerType || "mouse";
    L.pressOpen = L.tunerOpen;
    // On a phone the first tap opens the ruler without the keyboard: the field is read-only for that tap.
    event.currentTarget.readOnly = isTouch(L.ptr) && !L.typing;
  };
  // Focus selects the whole time, so typing replaces it. A mouse click would undo a select() made on focus, so the click selects.
  const onGoalFocus = (event: ReactFocusEvent<HTMLInputElement>) => {
    L.focusSelect = true;
    if (!event.currentTarget.readOnly) event.currentTarget.select();
    if (!L.skipFocusOpen && !L.typing) openTuner();
  };
  // Tap the time to open the ruler, tap it again to close it.
  const onGoalClick = (event: ReactMouseEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (L.focusSelect && !input.readOnly && input.selectionStart === input.selectionEnd) input.select();
    L.focusSelect = false;
    if (L.typing || event.detail > 1) return;
    if (L.pressOpen) closeTuner(false);
    else openTuner();
    L.pressOpen = false;
  };
  const onGoalKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // The ruler sits under the sentence, so Tab steps into it next.
    if (event.key === "Tab" && !event.shiftKey && L.tunerOpen) {
      const first = tunerRef.current?.querySelector<HTMLElement>("#ruler button");
      if (first) {
        event.preventDefault();
        first.focus();
      }
    }
    if (event.key === "Enter") {
      event.preventDefault();
      closeTuner(false);
      event.currentTarget.blur();
    }
  };
  // Leaving the field shows the goal the plan uses: reformatted, or the last good one if the text couldn't be read.
  const onGoalBlur = (event: ReactFocusEvent<HTMLInputElement>) => {
    L.typing = false;
    event.currentTarget.readOnly = false;
    setGoal({ text: planText, key: planKeyNow, fromPlan: true });
  };

  // "Type it": the ruler goes and the keyboard comes up.
  const onType = () => {
    const input = goalRef.current;
    L.typing = true;
    setTunerOpen(false);
    if (!input) return;
    L.skipFocusOpen = true;
    input.blur();
    input.readOnly = false;
    input.focus();
    input.select();
    L.skipFocusOpen = false;
    // The blur above cleared it.
    L.typing = true;
  };

  const onTunerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const first = tunerRef.current?.querySelector("#ruler button");
    const target = event.target as HTMLElement;
    if (event.shiftKey && target === first) {
      event.preventDefault();
      focusGoal();
    } else if (!event.shiftKey && target.id === "mode-pace") {
      // The tiles are the ruler's last stop; the sentence carries on with the pacing word.
      event.preventDefault();
      document.getElementById("w-pace")?.focus();
    }
  };

  // ---------- The sentence ----------
  const dWord = distanceWord(state);
  const [lead, word] = strategyPhrase(state);
  const goalName = pace ? `Goal average pace per ${view.labels.singular}` : "Goal finish time";
  const adjustOpen = ui.adjustOpen;

  return (
    <section className="setup" aria-labelledby="setup-title" ref={sectionRef}>
      <h1 className="sr-only" id="setup-title">
        Plan your race pace
      </h1>
      {before}

      <p className="sentence" id="sentence">
        {"I'm running "}
        <span id="article">{articleFor(dWord)}</span>{" "}
        <button
          className={`word${dWord ? "" : " is-empty"}${distanceOpen ? " is-open" : ""}`}
          id="w-distance"
          type="button"
          aria-expanded={distanceOpen}
          aria-controls="distance-panel"
          aria-label={dWord ? `${dWord}: change distance` : "distance: pick one"}
          onClick={toggleDistance}
        >
          {dWord || "distance"}
        </button>{" "}
        <button
          className="word word-mode"
          id="w-mode"
          type="button"
          disabled={!hasDistance}
          aria-label={pace ? "averaging: switch to a finish time" : "in: switch to an average pace"}
          onClick={() => update({ goalType: pace ? "finish" : "pace" })}
        >
          {pace ? "averaging" : "in"}
        </button>{" "}
        <span className={`goal-wrap${field.text ? "" : " is-empty"}${hasDistance ? "" : " is-disabled"}`} id="goal-wrap">
          <span className="measure" aria-hidden="true" ref={measureRef} />
          <label className="sr-only" htmlFor="goal" id="goal-label">
            {`${goalName}, ${planText || "not set"}`}
          </label>
          <input
            id="goal"
            ref={goalRef}
            className="goal num"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            placeholder={pace ? "m:ss" : "h:mm:ss"}
            aria-describedby="readout tuner-help"
            aria-invalid={bad}
            disabled={!hasDistance}
            value={field.text}
            onChange={(event) => {
              L.focusSelect = false;
              applyGoalText(event.target.value);
            }}
            onPointerDown={onGoalPointerDown}
            onFocus={onGoalFocus}
            onClick={onGoalClick}
            onKeyDown={onGoalKeyDown}
            onBlur={onGoalBlur}
          />
          <span className="goal-unit" id="goal-tail">
            {pace ? `/${view.labels.short}` : ""}
          </span>
          <span className="comma">,</span>
        </span>{" "}
        <span id="strat-lead">{lead}</span>{" "}
        {/* Punctuation stays on the line of the word before it (a button can wrap away from its comma). */}
        <span className="stick">
        <button
          className={`word${adjustOpen ? " is-open" : ""}`}
          id="w-pace"
          type="button"
          aria-expanded={adjustOpen}
          aria-controls="adjust"
          aria-label={`${word}: adjust pacing`}
          onClick={toggleAdjust}
          onKeyDown={(event) => {
            // Tab leaves the ruler's last tile for this word, so Shift+Tab goes back there (the ruler reopens).
            if (event.key !== "Tab" || !event.shiftKey || !hasDistance) return;
            event.preventDefault();
            openTuner();
            focusAfterRender({ targets: ["#mode-pace"] });
          }}
        >
          {word}
        </button>
        {view.warmUpActive ? "," : "."}
        </span>
        <span id="warm-tail" hidden={!view.warmUpActive}>
          {" after an "}
          <span className="stick">
            <button
              className="word word-sm"
              id="w-warm"
              type="button"
              aria-expanded={adjustOpen}
              aria-controls="adjust"
              onClick={toggleAdjust}
            >
              {`easy first ${view.labels.singular}`}
            </button>
            .
          </span>
        </span>
      </p>

      <div className={`how-row${undo ? " has-undo" : ""}`}>
        <div className="how-line">
          <p className="how" id="how">
            Tap an underlined word to change it.
          </p>
          {/* The link keeps its space when hidden, so the row never changes height. */}
          <button
            className={`link start-over${startOverOff ? " is-off" : ""}`}
            id="start-over"
            type="button"
            tabIndex={startOverOff ? -1 : 0}
            aria-hidden={startOverOff}
            onClick={handleStartOver}
          >
            Start over
          </button>
        </div>
        <p
          className="undo"
          id="undo"
          ref={undoBoxRef}
          onPointerEnter={() => {
            L.undoHover = typeof window.matchMedia !== "function" || window.matchMedia("(hover: hover)").matches;
            holdUndo();
          }}
          onPointerLeave={() => {
            L.undoHover = false;
            holdUndo();
          }}
          onFocus={() => {
            L.undoIn = true;
            // Having tabbed to Undo keeps it; a tap on it doesn't.
            L.undoFocus = L.ptr === "keyboard";
            holdUndo();
          }}
          onBlur={(event) => {
            if (undoBoxRef.current?.contains(event.relatedTarget as Node | null)) return;
            L.undoIn = false;
            L.undoFocus = false;
            holdUndo();
          }}
        >
          {undo && (
            <>
              <span>Plan cleared.</span>{" "}
              <button className="link" type="button" aria-label="Undo start over" onClick={handleUndo}>
                Undo
              </button>
            </>
          )}
        </p>
        <p className="sr-only" id="sr-status" role="status" aria-live="polite">
          {announce}
        </p>
      </div>

      <Tuner
        state={state}
        view={view}
        open={tunerOpen && hasDistance}
        touch={touch}
        onSet={onRulerSet}
        onMode={onMode}
        onDragChange={setDragging}
        onType={onType}
        onDone={() => closeTuner(true)}
        onKeyDown={onTunerKeyDown}
        boxRef={tunerRef}
      />

      <Readout view={view} goalType={state.goalType} goalText={field.text} parse={parse} quiet={dragging} />

      <DistancePanel
        state={state}
        open={distanceOpen}
        onRace={pickRace}
        onCustomDistance={(customDistance) => update({ customDistance })}
        onCustomUnit={(unit: Unit) => update({ customUnit: unit, unit })}
      />

      {after}
    </section>
  );
}
