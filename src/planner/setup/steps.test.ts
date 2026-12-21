import { describe, expect, it } from "vitest";
import { NEXT_MESSAGE, nextStep, type StepsDone } from "./steps";

const none: StepsDone = { distance: false, mode: false, time: false, pace: false };
const all: StepsDone = { distance: true, mode: true, time: true, pace: true };

describe("nextStep (DPA-10)", () => {
  it("opens the first unset step on a load, or none", () => {
    expect(nextStep(none, null)).toBe("distance");
    expect(nextStep({ ...none, distance: true }, null)).toBe("mode");
    expect(nextStep({ ...all, time: false, pace: false }, null)).toBe("time");
    // A race link with a distance and a goal but no pacing opens the pacing.
    expect(nextStep({ ...all, pace: false }, null)).toBe("pace");
    expect(nextStep(all, null)).toBeNull();
  });

  it("walks a first visit one step at a time", () => {
    expect(nextStep({ ...none, distance: true }, "distance")).toBe("mode");
    expect(nextStep({ ...none, distance: true, mode: true }, "mode")).toBe("time");
    // Done or Enter on the time moves on even with no time typed.
    expect(nextStep({ ...none, distance: true, mode: true }, "time")).toBe("pace");
    expect(nextStep(all, "pace")).toBeNull();
  });

  it("opens only a later unset step after an edit, never an earlier one", () => {
    expect(nextStep(all, "distance")).toBeNull();
    expect(nextStep({ ...all, pace: false }, "distance")).toBe("pace");
    expect(nextStep({ ...all, time: false }, "mode")).toBe("time");
    expect(nextStep({ ...all, distance: false }, "time")).toBeNull();
  });

  it("says what comes next", () => {
    expect(NEXT_MESSAGE.mode).toBe("Next: pick a finishing type");
    expect(NEXT_MESSAGE.time).toBe("Next: set your goal time");
    expect(NEXT_MESSAGE.pace).toBe("Next: pick a pacing");
  });
});
