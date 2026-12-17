import { describe, expect, it } from "vitest";
import { speedRange, workoutSteps } from "./workoutSteps";
import { generatePlan } from "./pace";

describe("workoutSteps", () => {
  it("merges an even plan into one step", () => {
    const plan = generatePlan({ totalUnits: 3.1, goalSeconds: 1860, strategy: "even", strength: 5, holdUnits: 2 });
    const steps = workoutSteps(plan);
    expect(steps).toHaveLength(1);
    expect(steps[0]?.endUnits).toBeCloseTo(3.1);
    expect(steps[0]?.elapsed).toBeCloseTo(1860);
  });

  it("keeps one step per split when the pace changes", () => {
    const plan = generatePlan({ totalUnits: 5, goalSeconds: 2500, strategy: "negative", strength: 6, holdUnits: 2 });
    expect(workoutSteps(plan)).toHaveLength(5);
  });
});

describe("speedRange", () => {
  it("matches the ±30 s window Garmin Connect writes for a 10:00 mile", () => {
    expect(speedRange(600, "mi", 30)).toEqual({ low: 2555, high: 2824 });
  });
});
