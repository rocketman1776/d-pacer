import { describe, expect, it } from "vitest";
import { parseGoalTime, parsePace, readout, tooSlowMessage } from "./goalInput";

const MARATHON = 42195;
const FIVE_K = 5000;
const ok = (result: ReturnType<typeof parseGoalTime>) => (result && "seconds" in result ? result.seconds : null);
const err = (result: ReturnType<typeof parseGoalTime>) => (result && "error" in result ? result.error : null);

describe("parseGoalTime", () => {
  it("reads the short forms the runnable way for each race", () => {
    expect(ok(parseGoalTime("330", MARATHON))).toBe(3 * 3600 + 30 * 60);
    expect(ok(parseGoalTime("3:30", MARATHON))).toBe(3 * 3600 + 30 * 60);
    expect(ok(parseGoalTime("2530", FIVE_K))).toBe(25 * 60 + 30);
    expect(ok(parseGoalTime("25", FIVE_K))).toBe(25 * 60);
    expect(ok(parseGoalTime("3:30:00", MARATHON))).toBe(12600);
    expect(ok(parseGoalTime("3h30", MARATHON))).toBe(12600);
    expect(ok(parseGoalTime("25m30s", FIVE_K))).toBe(1530);
  });

  it("explains what it can't read", () => {
    expect(parseGoalTime("", MARATHON)).toBeNull();
    expect(err(parseGoalTime("abc", MARATHON))).toBe("Try 3:30:00, 330 or 3h30");
    expect(err(parseGoalTime("3:75", MARATHON))).toBe("Minutes and seconds go up to 59");
    expect(err(parseGoalTime("0", MARATHON))).toBe("Enter a time above zero");
    expect(err(parseGoalTime("1000000", MARATHON))).toBe("Up to 99:59:59. Try a shorter time.");
  });

  it("caps the time at 99:59:59 and the average at 99:59", () => {
    expect(ok(parseGoalTime("99:59:59", 1_000_000))).toBe(359999);
    expect(err(parseGoalTime("100:00:00", 1_000_000))).toBe("Up to 99:59:59. Try a shorter time.");
    expect(err(parseGoalTime("99:00:00", FIVE_K, "mi"))).toBe(tooSlowMessage("mi"));
  });
});

describe("parsePace", () => {
  it("reads 801, 8:01 and 8m01", () => {
    expect(ok(parsePace("801"))).toBe(481);
    expect(ok(parsePace("8:01"))).toBe(481);
    expect(ok(parsePace("8m01"))).toBe(481);
    expect(ok(parsePace("8"))).toBe(480);
    expect(ok(parsePace("99:59"))).toBe(5999);
  });

  it("uses the same too-slow wording as the time", () => {
    expect(err(parsePace("100:00", "km"))).toBe(tooSlowMessage("km"));
    expect(err(parsePace("10000", "mi"))).toBe(tooSlowMessage("mi"));
    expect(tooSlowMessage("mi")).toBe("That's slower than 99:59 per mile. Try a faster goal.");
  });

  it("explains what it can't read", () => {
    expect(err(parsePace("8:75"))).toBe("Seconds go up to 59");
    expect(err(parsePace("x"))).toBe("Try 8:01 or 801");
    expect(err(parsePace("0"))).toBe("Enter a pace above zero");
  });
});

describe("readout", () => {
  it("says min for minutes, never m", () => {
    expect(readout(3000)).toBe("50 min");
    expect(readout(12600)).toBe("3 h 30 min");
    expect(readout(1530)).toBe("25 min 30 s");
    expect(readout(481)).toBe("8 min 1 s");
  });
});
