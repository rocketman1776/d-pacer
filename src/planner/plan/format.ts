import { formatPace, formatTime, type Checkpoint, type Unit } from "../../lib/pace";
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

/** Bar heights run from 28% to 88% of the track: the fastest pace is the tallest. The goal tag hangs under the
    line (DPA-10), and at 28% of the 174px track the line still leaves room under it for the 16px tag and its gap. */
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

/**
 * The checkpoints each split holds, by row: one falls in the first split that reaches it (one right at a split's
 * end belongs to that split), as the table lists it after that row.
 */
export function checkpointsByRow(rows: Pick<PlanView["rows"][number], "covered">[], cps: Checkpoint[]): Checkpoint[][] {
  const byRow: Checkpoint[][] = rows.map(() => []);
  let r = 0;
  for (const cp of cps) {
    while (r < rows.length - 1 && cp.units > rows[r].covered + 1e-6) r++;
    if (rows.length) byRow[r].push(cp);
  }
  return byRow;
}

/** "5K at 24:31", "Half marathon (halfway) at 1:45:00": the pace band's words for a checkpoint. */
export function checkpointText(cp: Checkpoint, clock: (seconds: number) => string) {
  return `${cp.label}${cp.halfway && cp.label !== "Halfway" ? " (halfway)" : ""} at ${clock(cp.elapsed)}`;
}

/** A box on screen, in px, as getBoundingClientRect gives it. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A checkpoint flag's size and its lift over its bar, in px (DPA-10). */
export const FLAG_SIZE = 14;
export const FLAG_LIFT = 3;
/** The least room, in px, between a flag and the sticky goal tag. */
export const FLAG_TAG_GAP = 6;

/** Where a bar's flag sits snug on its bar: centred over it, 3px above a bar h% tall in this track. */
export function snugFlagBox(track: Box, h: number): Box {
  const mid = (track.left + track.right) / 2;
  const bottom = track.bottom - (h / 100) * (track.bottom - track.top) - FLAG_LIFT;
  return { left: mid - FLAG_SIZE / 2, right: mid + FLAG_SIZE / 2, top: bottom - FLAG_SIZE, bottom };
}

/** The bar track's height in px (the 236px bars less the pace label, number and unit rows): fixed at every width. */
export const TRACK_PX = 174;
/** The dashed goal line's thickness, in px: it is the top border of a box `goalLine`% tall, so it lies just under that. */
export const LINE_PX = 1.5;
/** The least room, in px, between a flag and the dashed goal line. */
export const FLAG_LINE_GAP = 3;

/**
 * Whether a bar's snug flag would touch or cross the dashed goal line (DPA-10): its top sits a little under the line,
 * so the flag 3px above it would straddle the line. Such a flag stands just over the line instead, as a hop does.
 * Both heights are % of the track, as drawn (to 0.1%). It depends on heights only, never on scroll.
 */
export function flagMeetsLine(h: number, goalLine: number | null, track = TRACK_PX) {
  if (goalLine == null) return false;
  const top = (Number(h.toFixed(1)) / 100) * track;
  const line = (Number(goalLine.toFixed(1)) / 100) * track;
  const flagBottom = top + FLAG_LIFT;
  return flagBottom < line + FLAG_LINE_GAP && flagBottom + FLAG_SIZE > line - LINE_PX - FLAG_LINE_GAP;
}

/** The rows whose snug flag comes within `gap` px of the goal tag, as it sits now: only these hop over the line. */
export function flagsNearTag(flags: { row: number; box: Box }[], tag: Box, gap = FLAG_TAG_GAP): number[] {
  return flags
    .filter(({ box }) => box.left < tag.right + gap && box.right > tag.left - gap && box.top < tag.bottom + gap && box.bottom > tag.top - gap)
    .map((flag) => flag.row);
}
