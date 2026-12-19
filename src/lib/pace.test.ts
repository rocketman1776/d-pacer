import { describe, expect, it } from "vitest";
import {
  checkpoints,
  clampWarmUp,
  convertPace,
  defaultWarmUp,
  warmUpField,
  warmUpForPlan,
  warmUpRange,
  elapsedAt,
  formatDelta,
  formatDistance,
  formatPace,
  formatTime,
  generatePlan,
  manualPlan,
  resamplePaces,
  segmentDistances,
  toUnits,
  type Strategy,
} from "./pace";

const HALF_MI = toUnits(21097.5, "mi");
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("segmentDistances", () => {
  it("splits a half marathon into 13 full miles and a partial", () => {
    const distances = segmentDistances(HALF_MI);
    expect(distances).toHaveLength(14);
    expect(distances.slice(0, 13).every((d) => d === 1)).toBe(true);
    expect(distances[13]).toBeCloseTo(0.1094, 3);
  });

  it("does not create a phantom segment from floating-point error", () => {
    expect(segmentDistances(toUnits(3 * 1609.344, "mi"))).toHaveLength(3);
    expect(segmentDistances(toUnits(5000, "km"))).toEqual([1, 1, 1, 1, 1]);
  });

  it("returns no segments for zero or invalid distances", () => {
    expect(segmentDistances(0)).toEqual([]);
    expect(segmentDistances(Number.NaN)).toEqual([]);
  });
});

describe("generatePlan", () => {
  const strategies: Strategy[] = ["even", "negative", "positive", "progression"];

  it.each(strategies)("%s plan finishes exactly on the goal time", (strategy) => {
    const plan = generatePlan({ totalUnits: HALF_MI, goalSeconds: 6600, strategy, strength: 8, holdUnits: 3 });
    expect(plan.at(-1)!.elapsed).toBeCloseTo(6600, 6);
    expect(sum(plan.map((s) => s.distance))).toBeCloseTo(HALF_MI, 9);
  });

  it("even pace holds the goal average on every segment", () => {
    const plan = generatePlan({ totalUnits: 10, goalSeconds: 5000, strategy: "even", strength: 5, holdUnits: 1 });
    expect(plan.every((s) => Math.abs(s.pace - 500) < 1e-9)).toBe(true);
  });

  it("negative split gets faster every mile; positive split gets slower", () => {
    const args = { totalUnits: 10, goalSeconds: 5000, strength: 6, holdUnits: 1 };
    const negative = generatePlan({ ...args, strategy: "negative" }).map((s) => s.pace);
    const positive = generatePlan({ ...args, strategy: "positive" }).map((s) => s.pace);
    for (let i = 1; i < 10; i++) {
      expect(negative[i]).toBeLessThan(negative[i - 1]);
      expect(positive[i]).toBeGreaterThan(positive[i - 1]);
    }
  });

  it("strength sets the spread between first and last segment", () => {
    const plan = generatePlan({ totalUnits: 10, goalSeconds: 5000, strategy: "negative", strength: 5, holdUnits: 1 });
    expect(plan[0].pace / 500).toBeCloseTo(1.05, 6);
    expect(plan[9].pace / 500).toBeCloseTo(0.95, 6);
  });

  it("allows a 1% spread for positive, negative, and progression", () => {
    const args = { totalUnits: 10, goalSeconds: 5000, strength: 1, holdUnits: 1 };
    expect(generatePlan({ ...args, strategy: "positive" })[0].pace / 500).toBeCloseTo(0.99, 6);
    expect(generatePlan({ ...args, strategy: "negative" })[0].pace / 500).toBeCloseTo(1.01, 6);
    expect(generatePlan({ ...args, strategy: "progression" })[0].pace / 500).toBeCloseTo(1.01, 6);
  });

  it("progression holds each pace for the chosen number of units", () => {
    const plan = generatePlan({ totalUnits: 9, goalSeconds: 4500, strategy: "progression", strength: 6, holdUnits: 3 });
    const paces = plan.map((s) => Math.round(s.pace * 1000));
    expect(new Set(paces.slice(0, 3)).size).toBe(1);
    expect(new Set(paces.slice(3, 6)).size).toBe(1);
    expect(paces[3]).toBeLessThan(paces[0]);
    expect(paces[6]).toBeLessThan(paces[3]);
  });

  it("splits one mile or kilometer in half for positive, negative, and progression", () => {
    for (const strategy of ["negative", "positive", "progression"] as Strategy[]) {
      const plan = generatePlan({ totalUnits: 1, goalSeconds: 600, strategy, strength: 6, holdUnits: 1 });
      expect(plan.map((split) => split.distance)).toEqual([0.5, 0.5]);
      expect(plan.at(-1)!.elapsed).toBeCloseTo(600, 6);
    }
    const negative = generatePlan({ totalUnits: 1, goalSeconds: 600, strategy: "negative", strength: 6, holdUnits: 1 });
    const positive = generatePlan({ totalUnits: 1, goalSeconds: 600, strategy: "positive", strength: 6, holdUnits: 1 });
    expect(negative[1].pace).toBeLessThan(negative[0].pace);
    expect(positive[1].pace).toBeGreaterThan(positive[0].pace);
    const even = generatePlan({ totalUnits: 1, goalSeconds: 600, strategy: "even", strength: 6, holdUnits: 1 });
    expect(even.map((split) => split.distance)).toEqual([1]);
  });

  it("returns an empty plan without a goal", () => {
    expect(generatePlan({ totalUnits: 10, goalSeconds: 0, strategy: "even", strength: 5, holdUnits: 1 })).toEqual([]);
  });

  it.each(strategies)("%s plan still finishes on the goal when the warm-up mile changes", (strategy) => {
    const easy = generatePlan({
      totalUnits: 10,
      goalSeconds: 5000,
      strategy,
      strength: 6,
      holdUnits: 2,
      warmUpSeconds: 560,
    });
    const long = generatePlan({
      totalUnits: 10,
      goalSeconds: 5000,
      strategy,
      strength: 6,
      holdUnits: 2,
      warmUpSeconds: 590,
    });
    expect(easy[0].pace).toBeCloseTo(560, 6);
    expect(long[0].pace).toBeCloseTo(590, 6);
    expect(easy.at(-1)!.elapsed).toBeCloseTo(5000, 6);
    expect(long.at(-1)!.elapsed).toBeCloseTo(5000, 6);
    expect(long[1].pace).toBeLessThan(easy[1].pace);
  });
});

describe("manualPlan", () => {
  it("weights the final partial segment by its length", () => {
    const plan = manualPlan(2.5, [480, 500, 400]);
    expect(plan.map((s) => s.elapsed)).toEqual([480, 980, 1180]);
    expect(plan[2].average).toBeCloseTo(1180 / 2.5, 9);
  });
});

describe("elapsedAt and checkpoints", () => {
  it("interpolates inside a segment", () => {
    const plan = manualPlan(3, [400, 500, 600]);
    expect(elapsedAt(plan, 1.5)).toBe(650);
    expect(elapsedAt(plan, 3)).toBe(1500);
  });

  it("lists the standard checkpoints before the finish and merges halfway with the half", () => {
    const totalMeters = 42195;
    const plan = generatePlan({ totalUnits: toUnits(totalMeters, "mi"), goalSeconds: 14400, strategy: "even", strength: 5, holdUnits: 1 });
    const points = checkpoints(plan, totalMeters, "mi");
    expect(points.map((p) => p.label)).toEqual([
      "5K",
      "10K",
      "15K",
      "20K",
      "Half marathon",
      "25K",
      "30K",
      "35K",
      "40K",
    ]);
    expect(points[4].elapsed).toBeCloseTo(7200, 6);
    expect(points.filter((p) => p.halfway).map((p) => p.label)).toEqual(["Half marathon"]);
  });

  it("includes 20K before the finish of a half marathon", () => {
    const totalMeters = 21097.5;
    const plan = generatePlan({ totalUnits: toUnits(totalMeters, "mi"), goalSeconds: 7200, strategy: "even", strength: 5, holdUnits: 1 });
    expect(checkpoints(plan, totalMeters, "mi").map((point) => point.label)).toEqual(["5K", "10K", "Halfway", "15K", "20K"]);
  });

  it("lists a 5K checkpoint for each step of a custom distance", () => {
    const totalMeters = 15 * 1609.344;
    const plan = generatePlan({ totalUnits: toUnits(totalMeters, "mi"), goalSeconds: 7200, strategy: "even", strength: 5, holdUnits: 1 });
    expect(checkpoints(plan, totalMeters, "mi", { every5k: true }).map((point) => point.label)).toEqual([
      "5K",
      "10K",
      "15K",
      "20K",
    ]);
  });

  it("marks a standard point that is also halfway", () => {
    const plan = manualPlan(toUnits(10000, "km"), Array(10).fill(300));
    expect(checkpoints(plan, 10000, "km").map((p) => [p.label, p.halfway])).toEqual([["5K", true]]);
  });

  it("drops a checkpoint within 50 m of the finish", () => {
    // 10.04 km: the 10K mark is 40 m from the line, so it is the finish, not a checkpoint.
    const plan = manualPlan(10.04, Array(11).fill(300));
    expect(checkpoints(plan, 10040, "km", { every5k: true }).map((p) => p.label)).toEqual(["5K"]);
    // 10.06 km keeps it.
    const longer = manualPlan(10.06, Array(11).fill(300));
    expect(checkpoints(longer, 10060, "km", { every5k: true }).map((p) => p.label)).toEqual(["5K", "10K"]);
  });
});

describe("short last splits and one-split races", () => {
  it("joins a sliver last split to the split before it", () => {
    expect(segmentDistances(10.001)).toHaveLength(10);
    expect(segmentDistances(10.001).at(-1)).toBeCloseTo(1.001, 9);
    expect(segmentDistances(10.01)).toHaveLength(10);
    expect(segmentDistances(10.011)).toHaveLength(11);
  });

  it("splits a one-split race in halves for every strategy but even", () => {
    for (const units of [1, 1.001, 1.002, 1.005, 1.009, 1.01]) {
      const plan = generatePlan({ totalUnits: units, goalSeconds: 480 * units, strategy: "negative", strength: 5, holdUnits: 1 });
      expect(plan.map((s) => s.distance)).toEqual([units / 2, units / 2]);
      expect(plan.at(-1)!.elapsed).toBeCloseTo(480 * units, 6);
    }
    const past = generatePlan({ totalUnits: 1.011, goalSeconds: 485, strategy: "negative", strength: 5, holdUnits: 1 });
    expect(past).toHaveLength(2);
    expect(past[1].distance).toBeCloseTo(0.011, 9);
    const even = generatePlan({ totalUnits: 1.005, goalSeconds: 482, strategy: "even", strength: 5, holdUnits: 1 });
    expect(even.map((s) => s.distance)).toEqual([1.005]);
  });
});

describe("unit conversion", () => {
  it("converts pace between miles and kilometers", () => {
    expect(convertPace(480, "mi", "km")).toBeCloseTo(298.26, 2);
    expect(convertPace(convertPace(480, "mi", "km"), "km", "mi")).toBeCloseTo(480, 9);
  });

  it("resamples manual mile paces into kilometer paces", () => {
    const paces = resamplePaces([480, 540, 600, null], "mi", "km", 5000);
    expect(paces).toHaveLength(5);
    expect(paces[0]).toBe(Math.round(convertPace(480, "mi", "km")));
    expect(paces[2]).toBe(Math.round(convertPace(540, "mi", "km")));
    expect(paces[4]).toBe(Math.round(convertPace(600, "mi", "km")));
  });
});

describe("formatting", () => {
  it("formats times with and without hours", () => {
    expect(formatTime(504)).toBe("8:24");
    expect(formatTime(6600, true)).toBe("1:50:00");
    expect(formatTime(59.6)).toBe("1:00");
    expect(formatTime(Number.NaN)).toBe("0:00");
  });

  it("formats signed deltas", () => {
    expect(formatDelta(72)).toBe("+1:12");
    expect(formatDelta(-30)).toBe("−0:30");
    expect(formatDelta(0.3)).toBe("On goal");
  });

  it("formats race distances", () => {
    expect(formatDistance(toUnits(21097.5, "mi"))).toBe("13.1");
    expect(formatDistance(5)).toBe("5");
  });
});

describe("warm-up mile (DPA-4)", () => {
  const strategies: Strategy[] = ["even", "negative", "positive", "progression"];
  const RACE_METERS = { "5K": 5000, Half: 21097.5, Marathon: 42195 } as const;
  const pace = (text: string) => {
    const [m, sec] = text.split(":").map(Number);
    return m * 60 + sec;
  };
  // Pace Designer's worked examples: goal pace, slowest warm-up, rest at that pace, default.
  const table: [keyof typeof RACE_METERS, number, "mi" | "km", string, string, string, string][] = [
    ["5K", 1200, "mi", "6:26", "6:50", "6:15", "6:50"],
    ["5K", 1530, "mi", "8:12", "8:43", "7:58", "8:43"],
    ["Half", 6300, "mi", "8:01", "9:36", "7:53", "8:49"],
    ["Marathon", 12600, "mi", "8:01", "9:36", "7:57", "8:49"],
    ["5K", 1200, "km", "4:00", "4:28", "3:53", "4:24"],
    ["5K", 1530, "km", "5:06", "5:42", "4:57", "5:37"],
    ["Half", 6300, "km", "4:59", "5:58", "4:56", "5:28"],
    ["Marathon", 12600, "km", "4:59", "5:58", "4:57", "5:28"],
  ];

  it.each(table)("%s in %i s (%s): P %s, max %s, rest %s, default %s", (race, goal, unit, p, max, rest, def) => {
    const units = toUnits(RACE_METERS[race], unit);
    const range = warmUpRange(units, goal)!;
    expect(formatTime(range.goalPace)).toBe(p);
    expect(formatTime(range.max)).toBe(max);
    expect(formatTime(defaultWarmUp(range))).toBe(def);

    // Typing 99:59 holds the warm-up at the cap.
    const plan = generatePlan({ totalUnits: units, goalSeconds: goal, strategy: "even", strength: 5, holdUnits: 1, warmUpSeconds: 5999 });
    expect(plan[0].pace).toBe(pace(max));
    const restPace = (goal - plan[0].pace) / (units - 1);
    expect(formatTime(restPace)).toBe(rest);
    expect(plan.at(-1)!.elapsed).toBeCloseTo(goal, 6);
    expect(restPace).toBeGreaterThanOrEqual(0.97 * range.goalPace);
    expect(plan[0].pace).toBeLessThanOrEqual(1.2 * range.goalPace);
  });

  it.each(table.flatMap(([race, goal, unit]) => strategies.map((s) => [race, goal, unit, s] as const)))(
    "%s in %i s (%s), %s: splits add up to the goal at every warm-up pace",
    (race, goal, unit, strategy) => {
      const units = toUnits(RACE_METERS[race], unit);
      const range = warmUpRange(units, goal)!;
      for (const warm of [1, range.goalPace, defaultWarmUp(range), range.max, 5999]) {
        const plan = generatePlan({ totalUnits: units, goalSeconds: goal, strategy, strength: 6, holdUnits: 2, warmUpSeconds: warm });
        expect(plan.at(-1)!.elapsed).toBeCloseTo(goal, 6);
        const restAverage = (goal - plan[0].pace) / (units - 1);
        expect(restAverage).toBeGreaterThanOrEqual(0.97 * range.goalPace - 1e-9);
        expect(plan[0].pace).toBeGreaterThanOrEqual(range.goalPace - 1e-9);
        expect(plan[0].pace).toBeLessThanOrEqual(1.2 * range.goalPace);
      }
    },
  );

  it("is not offered below 3 units or without a goal", () => {
    expect(warmUpRange(toUnits(1.5 * 1609.344, "mi"), 900)).toBeNull();
    expect(warmUpRange(toUnits(1.5 * 1609.344, "km"), 900)).toBeNull(); // 2.41 km
    expect(warmUpRange(2, 900)).toBeNull(); // a 2 mi race in miles...
    expect(warmUpRange(toUnits(2 * 1609.344, "km"), 900)).not.toBeNull(); // ...is 3.22 km
    expect(warmUpRange(3, 900)).not.toBeNull();
    expect(warmUpRange(10, 0)).toBeNull();
    // Below 3 units the saved warm-up pace is ignored by the plan.
    const plan = generatePlan({ totalUnits: 2, goalSeconds: 900, strategy: "even", strength: 5, holdUnits: 1, warmUpSeconds: 600 });
    expect(plan.map((split) => split.pace)).toEqual([450, 450]);
  });

  it("uses the typed pace again once the goal allows it", () => {
    const units = toUnits(5000, "km");
    const typed = 320; // capped at 4:28 for a 20:00 5K, inside the 5:36 cap for 25:00
    const tight = generatePlan({ totalUnits: units, goalSeconds: 1200, strategy: "even", strength: 5, holdUnits: 1, warmUpSeconds: typed });
    expect(tight[0].pace).toBe(warmUpRange(units, 1200)!.max);
    const loose = generatePlan({ totalUnits: units, goalSeconds: 1500, strategy: "even", strength: 5, holdUnits: 1, warmUpSeconds: typed });
    expect(loose[0].pace).toBe(typed);
    expect(loose.at(-1)!.elapsed).toBeCloseTo(1500, 6);
  });

  it("plans an unset warm-up at the default, and a typed one as typed", () => {
    const units = toUnits(21097.5, "mi");
    const unset = warmUpField(600, false, units, 6300)!;
    expect(formatTime(unset.seconds)).toBe("8:49");
    expect(unset.limit).toBeNull();
    expect(warmUpForPlan(373, false, toUnits(21097.5, "km"), 6300)).toBe(328); // 5:28
    // A typed 10:00 is a real pace, never "unset".
    expect(warmUpField(600, true, toUnits(42195, "mi"), 14160)!.plan).toBe(600);
    expect(warmUpField(5999, true, units, 6300)!.limit).toBe("capped");
    expect(warmUpField(60, true, units, 6300)!.limit).toBe("floored");
    expect(warmUpField(600, true, 2, 900)).toBeNull();
    expect(warmUpForPlan(600, true, 2, 900)).toBe(600);
  });

  it("clamps into the range", () => {
    const range = warmUpRange(toUnits(5000, "mi"), 1200)!;
    expect(clampWarmUp(5999, range)).toBe(range.max);
    expect(clampWarmUp(300, range)).toBe(range.goalPace);
    expect(clampWarmUp(400, range)).toBe(400);
  });
});

describe("formatPace", () => {
  it("keeps paces as m:ss, even past an hour", () => {
    expect(formatPace(481)).toBe("8:01");
    expect(formatPace(59)).toBe("0:59");
    expect(formatPace(3600)).toBe("60:00");
    expect(formatPace(5999)).toBe("99:59");
    expect(formatPace(5999.4)).toBe("99:59");
    expect(formatPace(Number.NaN)).toBe("0:00");
  });
});
