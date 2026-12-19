import { describe, expect, it } from "vitest";
import { clockFor, paceText } from "./format";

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
