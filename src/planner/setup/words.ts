// The words and numbers the One line setup shows, from the plan. No React, no DOM: tested in words.test.ts.
import { readout, parseGoalTime, parsePace, type GoalParse } from "../../lib/goalInput";
import { MAX_DISTANCE, MIN_DISTANCE, UNIT_METERS, formatPace, formatTime } from "../../lib/pace";
import { MAX_GOAL_SECONDS, MAX_PACE_SECONDS, formatCustomDistance, type PlanState } from "../../lib/planState";
import type { PlanView } from "../../lib/planView";
import { typicalGoal } from "../../lib/typicalGoal";

/** A pace (or any short time) as m:ss, up to 99:59. */
export const fp = formatPace;

/** A goal finish time: 25:30 under an hour, 3:30:00 over. */
export const goalTime = (seconds: number) => formatTime(seconds, seconds >= 3600);

/**
 * The word before the goal (DPA-10): "in" a finish time, "at" an average pace, or the placeholder "finishing"
 * while neither is chosen.
 */
export function modeWord(state: PlanState) {
  if (!state.goalTypeSet) return "finishing";
  return state.goalType === "pace" ? "at" : "in";
}

/** The words before and the underlined word for the pacing, at the end of the sentence. */
export function strategyPhrase(state: PlanState): [string, string] {
  if (state.planMode === "manual") return ["with", "splits set by hand"];
  // No pacing picked yet (DPA-10): a placeholder word, like "distance" and "h:mm:ss".
  if (!state.strategySet) return ["with a", "pacing"];
  const phrases: Record<PlanState["strategy"], [string, string]> = {
    even: ["at a", "steady pace"],
    positive: ["with a", "fast start, easing off"],
    negative: ["and I'll", "finish faster"],
    progression: ["and I'll", "speed up in steps"],
  };
  return phrases[state.strategy];
}

/** The distance word: "marathon", "10K", "15-mile race". Empty with no distance. */
export function distanceWord(state: PlanState) {
  if (state.race === "none") return "";
  if (state.race === "custom") {
    const d = state.customDistance;
    if (!(d >= MIN_DISTANCE && d <= MAX_DISTANCE)) return "";
    // The distance as typed (up to 3 decimals), so 1.005 doesn't read as "1.0".
    const shown = formatCustomDistance(d);
    return state.customUnit === "mi" ? `${shown}-mile race` : `${shown} km race`;
  }
  return { "5k": "5K", "10k": "10K", half: "half marathon", marathon: "marathon" }[state.race];
}

/** "a" or "an" before the distance word ("an 8-mile race", "an 80 km race"). */
export const articleFor = (word: string) => (/^(8|11|18|80|8\d)\b|^8/.test(word) ? "an" : "a");

/** The goal the plan holds, in the goal field's own format. Empty when there is none. */
export function goalFieldText(state: PlanState) {
  if (state.goalType === "pace") return state.targetPace ? fp(state.targetPace) : "";
  return state.finishSeconds ? goalTime(state.finishSeconds) : "";
}

/** The goal value the field edits: the pace in pace mode, the finish time otherwise. */
export const goalValueOf = (state: PlanState) => (state.goalType === "pace" ? state.targetPace : state.finishSeconds);

/** What the goal field was last synced to. When the plan's key moves away from it, the field shows the plan's goal. */
export const goalKey = (goalType: PlanState["goalType"], unit: PlanState["unit"], value: number) => `${goalType}|${unit}|${value}`;
export const planGoalKey = (state: PlanState) => goalKey(state.goalType, state.unit, goalValueOf(state));

/** The goal field's reading of its text. Text synced from the plan reads as exactly the plan's goal. */
export function goalParse(state: PlanState, view: PlanView, text: string, fromPlan: boolean): GoalParse | null {
  if (!text) return null;
  if (fromPlan) {
    const seconds = goalValueOf(state);
    return seconds ? { seconds, readout: readout(seconds) } : null;
  }
  return state.goalType === "pace" ? parsePace(text, state.unit) : parseGoalTime(text, view.totalMeters, state.unit);
}

// ---------- The ruler ----------

export interface RulerSpec {
  mode: "time" | "pace";
  min: number;
  max: number;
  /** Seconds per tick. */
  tick: number;
  /** Pixels per tick. */
  px: number;
  /** Seconds between labelled ticks. */
  label: number;
  /** Seconds per drag or arrow step. */
  step: number;
  /** Seconds per − or + press. */
  nudge: number;
  /** Seconds per Page Up or Page Down. */
  page: number;
}

/**
 * Fixed ends, whatever the goal: 2:30 to 15:00 per km for this distance, never past 99:59:59
 * (99:59 for a pace). A goal typed outside that range sits at the nearest end.
 */
export function rulerSpec(state: PlanState, view: PlanView): RulerSpec {
  const km = view.totalMeters / 1000;
  if (state.goalType === "pace") {
    const k = UNIT_METERS[state.unit] / 1000;
    const min = Math.floor((150 * k) / 30) * 30;
    const max = Math.min(MAX_PACE_SECONDS, Math.ceil((900 * k) / 30) * 30);
    return { mode: "pace", min, max, tick: 5, px: 9, label: 30, step: 1, nudge: 5, page: 30 };
  }
  // Dial's spacing for the presets: [px per tick, tick minutes, label minutes].
  const presets: Record<string, [number, number, number]> = {
    "5k": [26, 1, 5],
    "10k": [16, 1, 5],
    half: [13, 1, 10],
    marathon: [11, 1, 10],
  };
  const lo = km * 150;
  const hi = km * 900;
  let preset = presets[state.race];
  if (!preset) {
    const tick = [0.5, 1, 2, 5, 10, 15, 30, 60].find((t) => (hi - lo) / 60 / t <= 420) || 60;
    const ticks = (hi - lo) / 60 / tick;
    const labels: Record<number, number> = { 0.5: 5, 1: 10, 2: 10, 5: 30, 10: 60, 15: 60, 30: 120, 60: 300 };
    preset = [Math.max(11, Math.ceil(640 / ticks)), tick, labels[tick]];
  }
  const tick = preset[1] * 60;
  const min = Math.max(tick, Math.floor(lo / tick) * tick);
  const max = Math.min(MAX_GOAL_SECONDS, Math.ceil(hi / tick) * tick);
  return { mode: "time", min, max, tick, px: preset[0], label: 60 * preset[2], step: 5, nudge: 60, page: 600 };
}

/** "3 hours 30 minutes", "25 minutes 30 seconds". */
export function spoken(seconds: number) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  return [
    h ? `${h} hour${h === 1 ? "" : "s"}` : "",
    m || !h ? `${m} minute${m === 1 ? "" : "s"}` : "",
    x ? `${x} second${x === 1 ? "" : "s"}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** "8 minutes 1 second". */
export function spokenPace(seconds: number) {
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  const x = s % 60;
  return `${m} minute${m === 1 ? "" : "s"}${x ? ` ${x} second${x === 1 ? "" : "s"}` : ""}`;
}

/** A ruler label: 3:30 for a finish time over an hour, m:ss otherwise. */
export function tickLabel(seconds: number, mode: RulerSpec["mode"]) {
  return mode === "time" && seconds >= 3600
    ? `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}`
    : formatTime(seconds);
}

export interface Tick {
  x: number;
  major: boolean;
  height: number;
  /** Top and bottom labels, on major ticks and lone ends. */
  main?: string;
  sub?: string;
}

/** Every tick on the tape, left (fast) to right (slow). */
export function rulerTicks(spec: RulerSpec, totalUnits: number): { width: number; ticks: Tick[] } {
  const count = Math.floor((spec.max - spec.min) / spec.tick);
  const width = Math.round(count * spec.px);
  const ticks: Tick[] = [];
  for (let i = 0; i <= count; i++) {
    const sec = spec.min + i * spec.tick;
    const x = Math.round(i * spec.px) + 0.5;
    const major = sec % spec.label === 0;
    const mid = !major && sec % (spec.label / 2) === 0;
    // The two ends get a label too when no other label is close by (a 1 km ruler starts at 2:30).
    const gap = (Math.min(sec % spec.label, spec.label - (sec % spec.label)) / spec.tick) * spec.px;
    const end = !major && (i === 0 || i === count) && gap >= 56;
    const tick: Tick = { x, major: major || end, height: major || end ? 30 : mid ? 20 : 11 };
    if (major || end) {
      tick.main = tickLabel(sec, spec.mode);
      tick.sub = spec.mode === "pace" ? tickLabel(Math.round((sec * totalUnits) / 60) * 60, "time") : fp(sec / totalUnits);
    }
    ticks.push(tick);
  }
  return { width, ticks };
}

/**
 * Where the needle sits with no drag going on: the goal, held to the ruler's ends. With no goal, the
 * suggested start (`start`, see typicalGoal), or the middle of the ruler if there is none.
 */
export function rulerRest(spec: RulerSpec, current: number, start = 0) {
  const clamp = (value: number) => Math.max(spec.min, Math.min(spec.max, value));
  if (current > 0) return clamp(current);
  if (start > 0) return clamp(Math.round(start / spec.step) * spec.step);
  return Math.round((spec.min + spec.max) / 2 / spec.label) * spec.label;
}

/** The ruler's suggested start for this plan's mode and distance (DPA-7). Only the ruler shows it. */
export function rulerStart(state: PlanState) {
  return typicalGoal(state);
}

/** "slow" or "fast" when the goal is past that end of the ruler, else "". */
export function pastEnd(spec: RulerSpec, current: number): "" | "slow" | "fast" {
  if (!(current > 0)) return "";
  return current > spec.max ? "slow" : current < spec.min ? "fast" : "";
}

/**
 * A goal typed outside the ruler: "slower" never makes it faster, "faster" never slower.
 * True when a move to `value` in direction `dir` must be ignored.
 */
export function blockedMove(spec: RulerSpec, current: number, value: number, dir: number) {
  if (!dir || !(current > 0) || !pastEnd(spec, current)) return false;
  return dir > 0 ? value <= current : value >= current;
}

/** The slider's spoken value. */
export function rulerValueText(state: PlanState, view: PlanView, spec: RulerSpec) {
  const pace = spec.mode === "pace";
  const current = pace ? state.targetPace : view.goalSeconds;
  if (!(current > 0)) {
    const start = rulerRest(spec, 0, rulerStart(state));
    return `Suggested start ${pace ? `${spokenPace(start)} per ${view.labels.singular}` : spoken(start)}, no goal set`;
  }
  const end = pastEnd(spec, current);
  const past = end ? `, past the ${end} end of the ruler` : "";
  const unit = view.labels.singular;
  return pace
    ? `${spokenPace(current)} per ${unit}, finish ${spoken(view.goalSeconds)}${past}`
    : `${spoken(current)}, ${spokenPace(Math.round(view.averageGoal))} per ${unit}${past}`;
}

/** The line under the ruler. */
export function tunerHelp(state: PlanState, view: PlanView, spec: RulerSpec, touch: boolean) {
  const pace = spec.mode === "pace";
  const current = pace ? state.targetPace : view.goalSeconds;
  const end = pastEnd(spec, current);
  const past = end
    ? `Your goal is past the ${end} end of the ruler, so only ${end === "slow" ? "faster" : "slower"} moves bring it back. `
    : "";
  const start = current > 0 ? 0 : rulerRest(spec, 0, rulerStart(state));
  const suggested = start
    ? `Suggested start ${pace ? `${fp(start)} /${view.labels.short}` : goalTime(start)}, no goal set yet. `
    : "";
  const how = touch ? "Drag the ruler or tap minus and plus." : "Drag the ruler or use the arrow keys.";
  const order = pace ? "Pace on top, finish time underneath." : `Finish time on top, pace per ${view.labels.singular} underneath.`;
  const type = touch ? "Or tap Type it." : `You can also type in the ${pace ? "pace" : "time"}.`;
  return `${past}${suggested}${how} ${order} ${type}`;
}
