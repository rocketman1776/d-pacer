// Where the ruler starts when there is no goal yet (DPA-7). A suggestion only: it never becomes the goal
// until the runner moves the ruler or types.
import { RACES, UNIT_METERS, type RaceId } from "./pace";
import { MAX_GOAL_SECONDS, MAX_PACE_SECONDS, raceMeters, type PlanState } from "./planState";

/** A typical finish time for each standard race. */
export const TYPICAL_FINISH: Record<RaceId, number> = {
  "5k": 30 * 60,
  "10k": 60 * 60,
  half: 2 * 3600,
  marathon: 4 * 3600 + 15 * 60,
};

/** The ruler's step: 5 seconds for a finish time, 1 second for a pace. */
const STEP = { finish: 5, pace: 1 } as const;

/** The standard race nearest to `meters` (ties go to the shorter race). */
export function nearestRace(meters: number) {
  let best: (typeof RACES)[number] = RACES[0];
  for (const race of RACES) if (Math.abs(race.meters - meters) < Math.abs(best.meters - meters)) best = race;
  return best;
}

/**
 * The suggested starting goal for this distance, in the plan's goal type: a finish time in seconds, or an
 * average pace in seconds per mile or km. A standard race uses its typical time; a custom distance runs at
 * the average pace of the nearest standard race. 0 with no distance.
 */
export function typicalGoal(state: Pick<PlanState, "race" | "customDistance" | "customUnit" | "unit" | "goalType">) {
  const meters = raceMeters(state);
  if (!(meters > 0)) return 0;
  const near = state.race === "custom" ? nearestRace(meters) : RACES.find((race) => race.id === state.race)!;
  const perMeter = TYPICAL_FINISH[near.id] / near.meters;
  if (state.goalType === "pace") {
    const pace = Math.round((perMeter * UNIT_METERS[state.unit]) / STEP.pace) * STEP.pace;
    return Math.min(MAX_PACE_SECONDS, pace);
  }
  const finish = state.race === "custom" ? Math.round((perMeter * meters) / STEP.finish) * STEP.finish : TYPICAL_FINISH[near.id];
  return Math.min(MAX_GOAL_SECONDS, Math.max(STEP.finish, finish));
}
