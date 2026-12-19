import { MAX_SENT_STEPS, centeredSpeedRange, stepName, stepNotes, workoutDescription, workoutSteps } from "./workoutSteps";
import { UNIT_METERS } from "./pace";
import type { PlanState } from "./planState";
import { planFor } from "./workouts";

export { MAX_SENT_STEPS };
const MAX_DESCRIPTION_LENGTH = 1023;

export interface GarminWorkoutStep {
  distanceMeters: number;
  /** Meters per second, slow end of the window. */
  speedLow: number;
  /** Meters per second, fast end of the window. */
  speedHigh: number;
  description?: string;
}

export interface GarminWorkoutPayload {
  name: string;
  description?: string;
  steps: GarminWorkoutStep[];
}

/** One distance step per pace with a speed window, as JSON for POST /api/garmin/workouts. */
export function garminWorkoutPayload(name: string, state: PlanState): GarminWorkoutPayload {
  const { plan } = planFor(state);
  if (!plan.length) throw new Error("This run has no splits to send.");

  const steps = workoutSteps(plan);
  if (steps.length > MAX_SENT_STEPS) {
    throw new Error(`This run has ${steps.length} different paces. Garmin workouts allow up to ${MAX_SENT_STEPS}.`);
  }

  const unit = state.unit;
  const meters = UNIT_METERS[unit];
  return {
    name: name.trim() || "dpacer run",
    description: workoutDescription(state, plan).slice(0, MAX_DESCRIPTION_LENGTH),
    steps: steps.map((step, index) => {
      const { low, high } = centeredSpeedRange(step.pace, unit);
      const description = `${stepName(step, unit)} · ${stepNotes(step, unit, index === steps.length - 1)}`;
      return {
        distanceMeters: Math.round((step.endUnits - step.startUnits) * meters * 100) / 100,
        speedLow: low,
        speedHigh: high,
        description: description.slice(0, MAX_DESCRIPTION_LENGTH),
      };
    }),
  };
}
