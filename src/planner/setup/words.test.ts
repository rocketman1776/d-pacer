import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "../../lib/planState";
import { planView } from "../../lib/planView";
import {
  articleFor,
  blockedMove,
  distanceWord,
  goalFieldText,
  goalParse,
  pastEnd,
  rulerRest,
  rulerSpec,
  rulerTicks,
  rulerValueText,
  spoken,
  spokenPace,
  tickLabel,
  tunerHelp,
} from "./words";

const MARATHON: PlanState = { ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600 };

describe("words", () => {
  it("names the distance", () => {
    expect(distanceWord(DEFAULT_STATE)).toBe("");
    expect(distanceWord({ ...DEFAULT_STATE, race: "half" })).toBe("half marathon");
    expect(distanceWord({ ...DEFAULT_STATE, race: "custom", customDistance: 1.005, customUnit: "km" })).toBe(
      "1.005 km race",
    );
    expect(distanceWord({ ...DEFAULT_STATE, race: "custom", customDistance: 15, customUnit: "mi" })).toBe("15-mile race");
  });

  it("picks a or an", () => {
    expect(articleFor("marathon")).toBe("a");
    expect(articleFor("8-mile race")).toBe("an");
    expect(articleFor("11 km race")).toBe("an");
    expect(articleFor("18-mile race")).toBe("an");
    expect(articleFor("80 km race")).toBe("an");
    expect(articleFor("10K")).toBe("a");
  });

  it("writes the goal as the field shows it", () => {
    expect(goalFieldText(MARATHON)).toBe("3:30:00");
    expect(goalFieldText({ ...MARATHON, finishSeconds: 1530 })).toBe("25:30");
    expect(goalFieldText({ ...MARATHON, goalType: "pace", targetPace: 481 })).toBe("8:01");
    expect(goalFieldText({ ...MARATHON, finishSeconds: 0 })).toBe("");
  });

  it("reads synced text as the plan's exact goal, and typed text by parsing it", () => {
    const view = planView(MARATHON);
    expect(goalParse(MARATHON, view, "3:30:00", true)).toEqual({ seconds: 12600, readout: "3 h 30 min" });
    expect(goalParse(MARATHON, view, "330", false)).toEqual({ seconds: 12600, readout: "3 h 30 min" });
    expect(goalParse(MARATHON, view, "abc", false)).toHaveProperty("error");
    expect(goalParse(MARATHON, view, "", false)).toBeNull();
  });

  it("uses one too-slow message for a typed time", () => {
    const state = { ...DEFAULT_STATE, race: "5k" as const };
    expect(goalParse(state, planView(state), "99:00:00", false)).toEqual({
      error: "That's slower than 99:59 per mile. Try a faster goal.",
    });
  });
});

describe("the ruler", () => {
  it("spans 2:30 to 15:00 per km for the distance", () => {
    const spec = rulerSpec(MARATHON, planView(MARATHON));
    expect(spec.mode).toBe("time");
    expect(spec.min).toBe(6300); // 42.195 × 150 s, down to the minute
    expect(spec.max).toBe(37980);
    expect(spec.px).toBe(11);
  });

  it("uses m:ss per unit in pace mode, never past 99:59", () => {
    const state: PlanState = { ...MARATHON, goalType: "pace", targetPace: 481 };
    const spec = rulerSpec(state, planView(state));
    expect(spec).toMatchObject({ mode: "pace", min: 240, max: 1470, step: 1, nudge: 5 });
  });

  it("labels the ticks", () => {
    expect(tickLabel(12600, "time")).toBe("3:30");
    expect(tickLabel(1530, "time")).toBe("25:30");
    expect(tickLabel(481, "pace")).toBe("8:01");
    const state: PlanState = { ...DEFAULT_STATE, race: "5k", finishSeconds: 1500 };
    const { ticks } = rulerTicks(rulerSpec(state, planView(state)), planView(state).totalUnits);
    expect(ticks.filter((tick) => tick.main).length).toBeGreaterThan(5);
    expect(ticks[0].x).toBe(0.5);
  });

  it("holds a goal outside the ruler at its end, and only moves it back the right way", () => {
    const spec = rulerSpec(MARATHON, planView(MARATHON));
    expect(rulerRest(spec, 40000)).toBe(spec.max);
    expect(pastEnd(spec, 40000)).toBe("slow");
    // Slower from the slow end would make the goal faster: blocked.
    expect(blockedMove(spec, 40000, spec.max, 1)).toBe(true);
    expect(blockedMove(spec, 40000, spec.max - 5, -1)).toBe(false);
    expect(blockedMove(spec, 5000, spec.min, -1)).toBe(true);
    expect(blockedMove(spec, 12600, spec.min, -1)).toBe(false);
  });

  it("speaks the value", () => {
    expect(spoken(12600)).toBe("3 hours 30 minutes");
    expect(spoken(1530)).toBe("25 minutes 30 seconds");
    expect(spokenPace(481)).toBe("8 minutes 1 second");
    const view = planView(MARATHON);
    expect(rulerValueText(MARATHON, view, rulerSpec(MARATHON, view))).toBe(
      "3 hours 30 minutes, 8 minutes 1 second per mile",
    );
    const none = { ...MARATHON, finishSeconds: 0 };
    expect(rulerValueText(none, planView(none), rulerSpec(none, planView(none)))).toBe("No goal yet");
  });

  it("explains the ruler for touch and keyboard", () => {
    const view = planView(MARATHON);
    const spec = rulerSpec(MARATHON, view);
    expect(tunerHelp(MARATHON, view, spec, false)).toBe(
      "Drag the ruler or use the arrow keys. Finish time on top, pace per mile underneath. You can also type in the time.",
    );
    const slow = { ...MARATHON, finishSeconds: 40000 };
    expect(tunerHelp(slow, planView(slow), spec, true)).toBe(
      "Your goal is past the slow end of the ruler, so only faster moves bring it back. Drag the ruler or tap minus and plus. Finish time on top, pace per mile underneath. Or tap Type it.",
    );
  });
});
