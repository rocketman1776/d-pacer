import { describe, expect, it } from "vitest";
import { barScale, clockFor, paceText, unitWord } from "./format";

// Elapsed times follow the One line mock (app.js `longRace`): a race of an hour or more shows hours on
// every row, so the column lines up (0:08:01 … 3:30:00); a shorter race reads 25:30, never 0:25:30.
describe("clockFor (the Elapsed column and the print band)", () => {
  it("shows h:mm:ss on every row of a race of an hour or more", () => {
    const clock = clockFor({ finalTime: 12600, goalSeconds: 12600 });
    expect(clock(481)).toBe("0:08:01");
    expect(clock(3000)).toBe("0:50:00");
    expect(clock(12600)).toBe("3:30:00");
  });

  it("goes by the slower of the finish and the goal", () => {
    expect(clockFor({ finalTime: 3700, goalSeconds: 3500 })(600)).toBe("0:10:00");
    expect(clockFor({ finalTime: 3500, goalSeconds: 3700 })(600)).toBe("0:10:00");
  });

  it("shows m:ss for a race under an hour", () => {
    const clock = clockFor({ finalTime: 3000, goalSeconds: 3000 });
    expect(clock(386)).toBe("6:26");
    expect(clock(3000)).toBe("50:00");
  });
});

describe("paceText", () => {
  it("never turns a slow pace into a clock time", () => {
    expect(paceText(5999)).toBe("99:59");
  });
});

describe("barScale (taller bar, faster pace)", () => {
  it("makes the fastest pace the tallest bar and the slowest the shortest", () => {
    const { height } = barScale([600, 570, 540], 570);
    expect(height(540)).toBeGreaterThan(height(570));
    expect(height(570)).toBeGreaterThan(height(600));
    expect(height(540)).toBe(88);
    expect(height(600)).toBe(28);
  });

  it("puts the goal line inside the scale, between faster and slower bars", () => {
    const { height, goalLine } = barScale([600, 570, 540], 579);
    expect(goalLine).not.toBeNull();
    expect(goalLine!).toBeGreaterThan(height(600));
    expect(goalLine!).toBeLessThan(height(540));
  });

  it("widens the scale when the goal is outside the paces", () => {
    const { height, goalLine } = barScale([600, 590], 540);
    expect(goalLine).toBe(88);
    expect(height(590)).toBeLessThan(88);
  });

  it("keeps the goal line inside the chart when every bar equals goal (Steady pace)", () => {
    const { height, goalLine } = barScale([579, 579, 579], 579);
    expect(goalLine).toBe(height(579));
    expect(goalLine!).toBeGreaterThan(0);
    expect(goalLine!).toBeLessThan(100);
  });

  it("has no goal line without a goal", () => {
    expect(barScale([600, 570], 0).goalLine).toBeNull();
  });
});

describe("barScale.bar (on-goal bars sit on the line)", () => {
  // A narrow range: the half in km with an easy first km. 1 s off goal is ~5 px off the line by true height.
  const goal = 299;
  const paces = [329, 298, 298.2, 299.9, 300.4, 297.6, 297.5, 301.6];
  const { bar, height, goalLine } = barScale(paces, goal);

  it("draws every bar within 1.5 s of goal exactly at the goal line", () => {
    for (const p of [298, 298.2, 299, 299.9, 300.4, 297.6]) expect(bar(p)).toBe(goalLine);
    expect(height(298)).not.toBe(goalLine);
  });

  it("keeps faster and slower bars at their true heights, strictly above or below the line", () => {
    for (const p of [297.5, 290]) {
      expect(bar(p)).toBe(height(p));
      expect(bar(p)).toBeGreaterThan(goalLine!);
    }
    for (const p of [301.6, 329]) {
      expect(bar(p)).toBe(height(p));
      expect(bar(p)).toBeLessThan(goalLine!);
    }
  });

  it("uses true heights when there is no goal line", () => {
    const s = barScale([600, 601, 570], 0);
    expect(s.bar(601)).toBe(s.height(601));
  });
});

describe("unitWord", () => {
  it("names the unit under a bar", () => {
    expect(unitWord("mi")).toBe("mile");
    expect(unitWord("km")).toBe("km");
  });
});
