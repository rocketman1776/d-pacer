import { describe, expect, it } from "vitest";
import { formatPace, formatTime } from "./pace";
import { DEFAULT_STATE, finishForPace, raceMeters, type PlanState } from "./planState";
import { toUnits } from "./pace";
import { TYPICAL_FINISH, nearestRace, typicalGoal } from "./typicalGoal";

const at = (patch: Partial<PlanState>) => typicalGoal({ ...DEFAULT_STATE, ...patch });
const finish = (patch: Partial<PlanState>) => formatTime(at({ ...patch, goalType: "finish" }), true);
const pace = (patch: Partial<PlanState>) => formatPace(at({ ...patch, goalType: "pace" }));

describe("typicalGoal: standard races", () => {
  it.each([
    ["5k", "0:30:00", "9:39", "6:00"],
    ["10k", "1:00:00", "9:39", "6:00"],
    ["half", "2:00:00", "9:09", "5:41"],
    ["marathon", "4:15:00", "9:44", "6:03"],
  ] as const)("%s: finish %s, %s/mi, %s/km", (race, time, mi, km) => {
    expect(finish({ race, unit: "mi" })).toBe(time);
    expect(finish({ race, unit: "km" })).toBe(time);
    expect(pace({ race, unit: "mi" })).toBe(mi);
    expect(pace({ race, unit: "km" })).toBe(km);
  });

  it("is 0 with no distance", () => {
    expect(at({ race: "none" })).toBe(0);
  });
});

describe("typicalGoal: custom distances use the nearest race's pace", () => {
  it("15 mi runs at the half's pace, about 2:17", () => {
    expect(finish({ race: "custom", customDistance: 15, customUnit: "mi", unit: "mi" })).toBe("2:17:20");
    expect(pace({ race: "custom", customDistance: 15, customUnit: "mi", unit: "mi" })).toBe("9:09");
    expect(pace({ race: "custom", customDistance: 15, customUnit: "mi", unit: "km" })).toBe("5:41");
  });

  it("rounds a finish to the ruler's 5-second step", () => {
    const seconds = at({ race: "custom", customDistance: 7.3, customUnit: "km", goalType: "finish" });
    expect(seconds % 5).toBe(0);
  });

  it.each([
    // Boundaries in miles: 5K|10K at 4.660, 10K|half at 9.661, half|marathon at 19.664.
    [4.65, "mi", "5k"],
    [4.67, "mi", "10k"],
    [9.65, "mi", "10k"],
    [9.67, "mi", "half"],
    [19.66, "mi", "half"],
    [19.67, "mi", "marathon"],
    [31.6, "km", "half"],
    [31.7, "km", "marathon"],
    [50, "mi", "marathon"],
    [1, "mi", "5k"],
  ] as const)("%s %s → %s", (distance, unit, race) => {
    expect(nearestRace(distance * (unit === "mi" ? 1609.344 : 1000)).id).toBe(race);
  });

  it("uses that race's pace on both sides of a boundary, in both units", () => {
    expect(pace({ race: "custom", customDistance: 4.65, customUnit: "mi", unit: "mi" })).toBe("9:39");
    expect(pace({ race: "custom", customDistance: 9.67, customUnit: "mi", unit: "mi" })).toBe("9:09");
    expect(pace({ race: "custom", customDistance: 19.67, customUnit: "mi", unit: "km" })).toBe("6:03");
    // 30 km is nearer the half (21.1 km) than the marathon (42.2 km): 5:41/km for 30 km.
    expect(finish({ race: "custom", customDistance: 30, customUnit: "km", unit: "km" })).toBe("2:50:40");
  });
});

describe("typicalGoal: the suggested pace and time are the same goal (DPA-10)", () => {
  // The four defaults in both units: the suggested pace stands for exactly the suggested time.
  it.each([
    ["5k", "mi", "9:39", 1800],
    ["5k", "km", "6:00", 1800],
    ["10k", "mi", "9:39", 3600],
    ["10k", "km", "6:00", 3600],
    ["half", "mi", "9:09", 7200],
    ["half", "km", "5:41", 7200],
    ["marathon", "mi", "9:44", 15300],
    ["marathon", "km", "6:03", 15300],
  ] as const)("%s in %s: %s means %i seconds", (race, unit, paceText, seconds) => {
    expect(TYPICAL_FINISH[race]).toBe(seconds);
    const state = { ...DEFAULT_STATE, race, unit };
    const suggested = at({ race, unit, goalType: "pace" });
    expect(formatPace(suggested)).toBe(paceText);
    expect(at({ race, unit, goalType: "finish" })).toBe(seconds);
    expect(finishForPace(suggested, toUnits(raceMeters(state), unit))).toBe(seconds);
  });

  it("does the same for a custom distance, at the nearest race's pace", () => {
    for (const customDistance of [7, 15, 30, 50])
      for (const unit of ["mi", "km"] as const) {
        const state = { race: "custom" as const, customDistance, customUnit: "km" as const, unit };
        const units = toUnits(raceMeters({ ...DEFAULT_STATE, ...state }), unit);
        const time = at({ ...state, goalType: "finish" });
        // The suggested pace stands for the suggested time, to the second (whole-minute times snap exactly).
        expect(Math.abs(finishForPace(at({ ...state, goalType: "pace" }), units) - time), `${customDistance} km in ${unit}`).toBeLessThan(units / 2 + 2.5);
        if (time % 60 === 0) expect(finishForPace(at({ ...state, goalType: "pace" }), units)).toBe(time);
      }
  });
});
