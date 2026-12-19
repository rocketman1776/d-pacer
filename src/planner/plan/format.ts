import { formatPace, formatTime, type Unit } from "../../lib/pace";
import type { PlanRow, PlanView } from "../../lib/planView";

/** A pace as m:ss, up to 99:59 (never h:mm:ss). */
export const paceText = formatPace;

/** Clock times for a plan: a race of an hour or more shows hours on every row (0:25:30), shorter ones read 25:30. */
export function clockFor(view: Pick<PlanView, "finalTime" | "goalSeconds">) {
  const longRace = Math.max(view.finalTime || 0, view.goalSeconds || 0) >= 3600;
  return (seconds: number) => formatTime(seconds, longRace);
}

/** "Mile" or "Km", for column heads and row names. */
export function unitTitle(unit: Unit) {
  return unit === "mi" ? "Mile" : "Km";
}

/** A row's name for screen readers and the bar detail: "Mile 3", "Last 0.22 mi", "First half". */
export function splitName(row: PlanRow, unit: Unit) {
  if (row.isPartial) return `Last ${row.distance.toFixed(2)} ${unit}`;
  if (row.isHalf) return row.index === 0 ? "First half" : "Second half";
  return `${unitTitle(unit)} ${row.index + 1}`;
}

/** A row's short number under its bar: "3", "0.22", "1st ½". */
export function splitNum(row: PlanRow) {
  if (row.isPartial) return row.distance.toFixed(2);
  if (row.isHalf) return row.index === 0 ? "1st ½" : "2nd ½";
  return String(row.index + 1);
}

export type PaceClass = "even" | "faster" | "slower";

/** Within 1.5 s of the goal average reads as on goal pace. */
export function classify(pace: number, average: number): PaceClass {
  const d = pace - average;
  return Math.abs(d) < 1.5 ? "even" : d < 0 ? "faster" : "slower";
}

export const WORD: Record<PaceClass, string> = {
  even: "on goal pace",
  faster: "faster than goal pace",
  slower: "slower than goal pace",
};

/** Bar heights run from 28% to 88% of the track: the fastest pace is the tallest, and the top leaves room for the goal tag. */
const BAR_MIN = 28;
const BAR_MAX = 88;
const BAR_FLAT = 62;

/**
 * Heights for the bar graph, as percent of the track. The scale covers every pace and the goal pace, so the
 * goal line is always inside the chart (also when every bar equals goal). `goal` is null when there is none.
 */
export function barScale(paces: number[], goal: number) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of paces) {
    lo = Math.min(lo, p);
    hi = Math.max(hi, p);
  }
  if (goal > 0) {
    lo = Math.min(lo, goal);
    hi = Math.max(hi, goal);
  }
  const span = hi - lo;
  const height = (pace: number) => (span < 1 ? BAR_FLAT : BAR_MIN + ((hi - pace) / span) * (BAR_MAX - BAR_MIN));
  const goalLine = goal > 0 ? height(goal) : null;
  // A bar read as "on goal pace" (within 1.5 s) is drawn on the goal line, so it never looks a few pixels off.
  // Faster and slower bars keep their true heights, which are always strictly above or below the line.
  const bar = (pace: number) => (goalLine !== null && classify(pace, goal) === "even" ? goalLine : height(pace));
  return { height, bar, goalLine };
}

/** The word under a bar's number. */
export function unitWord(unit: Unit) {
  return unit === "mi" ? "mile" : "km";
}
