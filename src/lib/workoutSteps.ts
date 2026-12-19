import { STRATEGIES, UNIT_METERS, formatDistance, formatTime, type Split, type Unit } from "./pace";
import type { PlanState } from "./planState";

/** The most distinct-pace steps a watch workout takes (Garmin's limit). */
export const MAX_SENT_STEPS = 100;

/** Seconds per unit on either side of each split's pace for the watch's pace alert. */
export const PACE_WINDOW_SECONDS = 10;

export interface WorkoutStep {
  startUnits: number;
  endUnits: number;
  /** Seconds per unit. */
  pace: number;
  /** Cumulative seconds at the end of the step. */
  elapsed: number;
}

/** Back-to-back splits that round to the same pace become one step. */
export function workoutSteps(plan: Split[]): WorkoutStep[] {
  const steps: (WorkoutStep & { startElapsed: number })[] = [];
  let covered = 0;
  let elapsed = 0;
  for (const split of plan) {
    const end = covered + split.distance;
    const last = steps.at(-1);
    if (last && Math.round(last.pace) === Math.round(split.pace)) {
      last.endUnits = end;
      last.elapsed = split.elapsed;
      last.pace = (split.elapsed - last.startElapsed) / (end - last.startUnits);
    } else {
      steps.push({ startUnits: covered, endUnits: end, pace: split.pace, elapsed: split.elapsed, startElapsed: elapsed });
    }
    covered = end;
    elapsed = split.elapsed;
  }
  return steps.map(({ startElapsed: _, ...step }) => step);
}

/** Speed range in mm/s, slow end first, for a pace in seconds per unit. */
export function speedRange(pace: number, unit: Unit, windowSeconds = PACE_WINDOW_SECONDS) {
  const meters = UNIT_METERS[unit];
  const fastPace = Math.max(pace - windowSeconds, pace / 2);
  return {
    low: Math.ceil((meters / (pace + windowSeconds)) * 1000),
    high: Math.ceil((meters / fastPace) * 1000),
  };
}

/**
 * Speed range in m/s for a step sent to the watch, slow end first. The slow end is the pace
 * plus the window, and the fast end is set so the middle of the range is exactly the step's
 * speed: Garmin times a step at that middle speed, so the steps add up to the plan's finish.
 * (speedRange's pace-symmetric window puts the middle a little fast.)
 */
export function centeredSpeedRange(pace: number, unit: Unit, windowSeconds = PACE_WINDOW_SECONDS) {
  const meters = UNIT_METERS[unit];
  const speed = meters / pace;
  const halfWidth = Math.min(speed - meters / (pace + windowSeconds), speed / 2);
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return { low: round(speed - halfWidth), high: round(speed + halfWidth) };
}

export function stepName(step: WorkoutStep, unit: Unit) {
  return `${formatDistance(step.startUnits)}-${formatDistance(step.endUnits)} ${unit}`;
}

export function stepNotes(step: WorkoutStep, unit: Unit, isLast: boolean) {
  return `${formatTime(step.pace)}/${unit}, ${isLast ? "finish" : "through"} ${formatTime(step.elapsed)}`;
}

export function workoutDescription(state: PlanState, plan: Split[]) {
  const strategy =
    state.planMode === "manual" ? "Custom splits" : STRATEGIES.find((item) => item.id === state.strategy)!.name;
  return `${strategy} · finish ${formatTime(plan.at(-1)!.elapsed)}`;
}
