import { describe, expect, it } from "vitest";
import { PACE_WINDOW_SECONDS, workoutSteps } from "./workoutSteps";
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

  it("sends speeds in m/s, slow end first, the slow end at pace + the window", () => {
    const payload = garminWorkoutPayload("Park 5K", km5);
    const steps = workoutSteps(planFor(km5).plan);
    payload.steps.forEach((step, index) => {
      const pace = steps[index]!.pace;
      expect(step.speedLow).toBeCloseTo(1000 / (pace + PACE_WINDOW_SECONDS), 5);
      // The middle of the range is the step's own speed.
      expect((step.speedLow + step.speedHigh) / 2).toBeCloseTo(1000 / pace, 5);
      // The fast end is within the window too.
      expect(1000 / step.speedHigh).toBeGreaterThan(pace - PACE_WINDOW_SECONDS);
      expect(step.speedLow).toBeLessThanOrEqual(step.speedHigh);
      expect(step.speedLow).toBeGreaterThan(1);
      expect(step.speedHigh).toBeLessThan(10);
    });
  });

  it("builds the step text from the shared workout steps", () => {
    const state: PlanState = { ...km5, strategy: "even" };
    const payload = garminWorkoutPayload("  Park 5K  ", state);
    expect(payload.name).toBe("Park 5K");
    expect(payload.description).toBe("Steady pace · finish 25:00");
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
  it("times every step at its own pace, so the steps add up to the finish (DPA-4)", () => {
    const states: PlanState[] = [
      { ...km5, planMode: "manual", race: "10k", unit: "mi", goalType: "finish", finishSeconds: 4081, manualPaces: [601, 965, 966, 605, 420, 430, 440] },
      { ...km5, race: "marathon", unit: "mi", finishSeconds: 14160, strategy: "negative" },
      { ...km5, race: "half", unit: "km", finishSeconds: 6300, strategy: "even", warmUpEnabled: true, warmUpSet: true, warmUpSeconds: 330 },
      { ...km5, race: "custom", customDistance: 7.3, customUnit: "mi", unit: "km", finishSeconds: 3600, strategy: "positive" },
    ];
    for (const state of states) {
      const payload = garminWorkoutPayload("Run", state);
      const watch = payload.steps.reduce((sum, step) => sum + step.distanceMeters / ((step.speedLow + step.speedHigh) / 2), 0);
      expect(Math.abs(watch - planFor(state).plan.at(-1)!.elapsed)).toBeLessThan(0.1);
      for (const step of payload.steps) {
        // Inside the server's checks (api/garmin/index.mjs).
        expect(step.speedLow).toBeGreaterThanOrEqual(0.5);
        expect(step.speedHigh).toBeLessThanOrEqual(12);
        expect(step.speedLow).toBeLessThanOrEqual(step.speedHigh);
      }
    }
  });
});
