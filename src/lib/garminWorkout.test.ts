import { describe, expect, it } from "vitest";
import { speedRange, workoutSteps } from "./workoutSteps";
import { garminWorkoutPayload } from "./garminWorkout";
import { DEFAULT_STATE, type PlanState } from "./planState";
import { planFor } from "./workouts";

const km5: PlanState = {
  ...DEFAULT_STATE,
  race: "5k",
  unit: "km",
  finishSeconds: 25 * 60,
  strategy: "negative",
};

describe("garminWorkoutPayload", () => {
  it("has one step per merged pace step", () => {
    const payload = garminWorkoutPayload("Park 5K", km5);
    expect(payload.steps).toHaveLength(workoutSteps(planFor(km5).plan).length);
    expect(payload.steps).toHaveLength(5);
  });

  it("converts km steps to meters", () => {
    const payload = garminWorkoutPayload("Park 5K", km5);
    for (const step of payload.steps) expect(step.distanceMeters).toBeCloseTo(1000);
    const total = payload.steps.reduce((sum, step) => sum + step.distanceMeters, 0);
    expect(total).toBeCloseTo(5000);
  });

  it("converts mile steps to meters", () => {
    const state: PlanState = { ...km5, unit: "mi", strategy: "negative" };
    const payload = garminWorkoutPayload("Park 5K", state);
    const steps = workoutSteps(planFor(state).plan);
    expect(payload.steps).toHaveLength(steps.length);
    expect(payload.steps[0]?.distanceMeters).toBeCloseTo(1609.34, 1);
    const total = payload.steps.reduce((sum, step) => sum + step.distanceMeters, 0);
    expect(total).toBeCloseTo(5000, 0);
  });

  it("sends speeds in m/s, slow end first, matching speedRange", () => {
    const payload = garminWorkoutPayload("Park 5K", km5);
    const steps = workoutSteps(planFor(km5).plan);
    payload.steps.forEach((step, index) => {
      const range = speedRange(steps[index]!.pace, "km");
      expect(step.speedLow).toBeCloseTo(range.low / 1000, 6);
      expect(step.speedHigh).toBeCloseTo(range.high / 1000, 6);
      expect(step.speedLow).toBeLessThanOrEqual(step.speedHigh);
      expect(step.speedLow).toBeGreaterThan(1);
      expect(step.speedHigh).toBeLessThan(10);
    });
  });

  it("builds the step text from the shared workout steps", () => {
    const state: PlanState = { ...km5, strategy: "even" };
    const payload = garminWorkoutPayload("  Park 5K  ", state);
    expect(payload.name).toBe("Park 5K");
    expect(payload.description).toBe("Even pace · finish 25:00");
    expect(payload.steps).toHaveLength(1);
    expect(payload.steps[0]?.description).toBe("0-5 km · 5:00/km, finish 25:00");
  });

  it("falls back to a default name", () => {
    expect(garminWorkoutPayload("   ", km5).name).toBe("dpacer run");
  });

  it("rejects a run with no splits", () => {
    const state: PlanState = { ...km5, race: "none" };
    expect(() => garminWorkoutPayload("Empty", state)).toThrow(/no splits/);
  });
});
