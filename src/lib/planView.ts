import {
  STRATEGIES,
  UNIT_LABELS,
  UNIT_METERS,
  checkpoints,
  maxHoldUnits,
  segmentDistances,
  toUnits,
  fastestAfterWarmUp,
  warmUpField,
  type Checkpoint,
  type Split,
  type Unit,
} from "./pace";
import { goalSecondsOf, raceLabel, raceMeters, type PlanState } from "./planState";
import { planFor } from "./workouts";

const EPSILON = 1e-6;
/** Plans longer than this fold to the first FOLD_HEAD rows, the checkpoints and the last row. */
export const FOLD_AFTER = 12;
export const FOLD_HEAD = 10;

export interface PlanRow extends Split {
  /** Units covered at the end of this split. */
  covered: number;
  /** One of the two halves of a one-split race. */
  isHalf: boolean;
  /** A last split shorter than a whole unit ("0.22 mi to go"). */
  isPartial: boolean;
  /** The easy first mile or km. */
  warm: boolean;
  /** Seconds behind (+) or ahead (−) of an even goal pace at the end of this split. */
  delta: number;
  /** Seconds slower (+) or faster (−) than the goal's average pace. */
  vsAvg: number;
}

export type PlanItem =
  | { kind: "split"; row: PlanRow }
  | { kind: "checkpoint"; cp: Checkpoint }
  /** Rows `from` to `to` (1-based split numbers) folded away; `cps` checkpoints follow it. */
  | { kind: "gap"; from: number; to: number; cps: number };

export interface Warning {
  kind: "record" | "walk";
  text: string;
}

export interface PlanView {
  unit: Unit;
  labels: (typeof UNIT_LABELS)[Unit];
  /** "mile" or "miles" for the race length, for sentences. */
  plural: string;
  totalMeters: number;
  totalUnits: number;
  goalSeconds: number;
  /** The goal's average pace per unit; 0 without a distance and a goal. */
  averageGoal: number;
  splits: Split[];
  rows: PlanRow[];
  checkpoints: Checkpoint[];
  /** Rows and checkpoints in elapsed order. */
  merged: PlanItem[];
  /** `merged`, folded when the plan is long and not shown in full. */
  visible: PlanItem[];
  /** More than FOLD_AFTER rows. */
  long: boolean;
  finalTime: number;
  finalAverage: number;
  /** Finish against the goal, in seconds (manual plans drift from it). */
  delta: number;
  raceName: string;
  strategyName: string;
  /** "How big a change": first and last shaped split against the average, in seconds. */
  change: { first: number; last: number } | null;
  maxHold: number;
  warnings: Warning[];
  /** The warm-up field as shown (null when not offered: under 3 units, no goal). */
  warmUp: ReturnType<typeof warmUpField>;
  /** The plan's first split is the easy one. */
  warmUpActive: boolean;
  /** With the easy first split on: the fastest pace after it, seconds per unit (null when off). */
  warmUpFastest: number | null;
  /** Adjust offers the easy first mile toggle. */
  showWarmUpToggle: boolean;
  /** A one-split race shaped as two halves. */
  oneUnitHalves: boolean;
  hasDistance: boolean;
  hasPlan: boolean;
  /** A pacing is picked, or the splits are set by hand. */
  pacingSet: boolean;
}

/** Everything the One line planner shows, from the plan state. `showAll` unfolds a long plan. */
export function planView(state: PlanState, showAll = false): PlanView {
  const unit = state.unit;
  const labels = UNIT_LABELS[unit];
  const totalMeters = raceMeters(state);
  const totalUnits = toUnits(totalMeters, unit);
  const goalSeconds = goalSecondsOf(state);
  const averageGoal = totalUnits > 0 && goalSeconds > 0 ? goalSeconds / totalUnits : 0;
  const manual = state.planMode === "manual";
  const rowCount = segmentDistances(totalUnits).length;
  const { plan: splits } = planFor(state);
  const warmUp = manual ? null : warmUpField(state.warmUpSeconds, state.warmUpSet, totalUnits, goalSeconds, unit);
  const warmUpActive =
    state.warmUpEnabled && !manual && warmUp != null && splits.length > 0 && splits[0].distance >= 1 - EPSILON;
  const cps = checkpoints(splits, totalMeters, unit, { every5k: state.race === "custom" });
  const finalTime = splits.at(-1)?.elapsed ?? 0;
  const halves = splits.length === 2 && rowCount === 1;

  let covered = 0;
  const rows: PlanRow[] = splits.map((split) => {
    covered += split.distance;
    const isPartial = !halves && split.distance < 0.999;
    return {
      ...split,
      covered,
      isHalf: halves,
      isPartial,
      warm: warmUpActive && split.index === 0 && !halves && !isPartial,
      delta: averageGoal ? split.elapsed - averageGoal * covered : 0,
      vsAvg: averageGoal ? split.pace - averageGoal : 0,
    };
  });

  // Checkpoints inside a split go before it, so the clock column reads in order.
  const merged: PlanItem[] = [];
  let next = 0;
  for (const row of rows) {
    while (next < cps.length && cps[next].units < row.covered - EPSILON) merged.push({ kind: "checkpoint", cp: cps[next++] });
    merged.push({ kind: "split", row });
    while (next < cps.length && cps[next].units <= row.covered + EPSILON) merged.push({ kind: "checkpoint", cp: cps[next++] });
  }

  const long = rows.length > FOLD_AFTER;
  let visible = merged;
  if (long && !showAll) {
    // Folded: the first rows, one fold line, every checkpoint after them, then the last row.
    const last = rows.length - 1;
    const headEnd = rows[FOLD_HEAD - 1];
    let k = merged.findIndex((item) => item.kind === "split" && item.row.index === FOLD_HEAD - 1);
    while (merged[k + 1]?.kind === "checkpoint" && (merged[k + 1] as { cp: Checkpoint }).cp.units <= headEnd.covered + EPSILON) k++;
    const head = merged.slice(0, k + 1);
    const rest = merged.slice(k + 1);
    const cpsAfter = rest.filter((item) => item.kind === "checkpoint");
    const lastRow = rest.filter((item) => item.kind === "split" && item.row.index === last);
    const folded = rest.filter((item) => item.kind === "split" && item.row.index !== last) as { kind: "split"; row: PlanRow }[];
    const gap: PlanItem[] = folded.length
      ? [{ kind: "gap", from: folded[0].row.index + 1, to: folded.at(-1)!.row.index + 1, cps: cpsAfter.length }]
      : [];
    visible = [...head, ...gap, ...cpsAfter, ...lastRow];
  }

  let change: PlanView["change"] = null;
  if (!manual && state.strategy !== "even" && rows.length > 1 && averageGoal) {
    const free = rows.filter((row) => !row.warm);
    change = { first: free[0].pace - averageGoal, last: free.at(-1)!.pace - averageGoal };
  }

  const perKm = averageGoal ? averageGoal / (UNIT_METERS[unit] / 1000) : 0;
  const warnings: Warning[] = [];
  if (perKm && perKm < 170 && totalMeters >= 5000) {
    warnings.push({ kind: "record", text: "That's faster than the world record. Check the goal." });
  }
  if (perKm > 560) warnings.push({ kind: "walk", text: "That's a walking pace. The plan works for walkers too." });

  return {
    unit,
    labels,
    plural: totalUnits === 1 ? labels.singular : labels.plural,
    totalMeters,
    totalUnits,
    goalSeconds,
    averageGoal,
    splits,
    rows,
    checkpoints: cps,
    merged,
    visible,
    long,
    finalTime,
    finalAverage: totalUnits ? finalTime / totalUnits : 0,
    delta: finalTime - goalSeconds,
    raceName: raceLabel(state),
    strategyName: manual ? "Custom" : STRATEGIES.find((item) => item.id === state.strategy)!.name,
    change,
    maxHold: maxHoldUnits(totalUnits),
    warnings,
    warmUp,
    warmUpActive,
    warmUpFastest: warmUpActive ? fastestAfterWarmUp(splits) : null,
    showWarmUpToggle: warmUp != null,
    oneUnitHalves: !manual && halves,
    hasDistance: totalMeters > 0,
    // A generated plan waits for a pacing to be picked (DPA-10); splits set by hand need none.
    hasPlan: splits.length > 0 && (manual || (goalSeconds > 0 && state.strategySet)),
    pacingSet: manual || state.strategySet,
  };
}

/** Paces for "Edit splits by hand": it starts from the plan on screen, rounded to whole seconds. */
export function manualFromPlan(state: PlanState): (number | null)[] {
  const { rows } = planView({ ...state, planMode: "generated" });
  const count = segmentDistances(toUnits(raceMeters(state), state.unit)).length;
  return rows.length === count ? rows.map((row) => Math.round(row.pace)) : [];
}
