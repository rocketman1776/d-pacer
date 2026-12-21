import { describe, expect, it } from "vitest";
import { formatTime, toUnits } from "./pace";
import {
  DEFAULT_STATE,
  MAX_GOAL_SECONDS,
  MAX_PACE_SECONDS,
  blankState,
  convertUnit,
  decodeState,
  encodeState,
  goalSecondsOf,
  isBlankState,
  keepPaceOnRaceSwitch,
  planKey,
  raceMeters,
  sanitizeState,
  syncGoal,
  type GoalMemo,
  type PlanState,
} from "./planState";
import { planFor } from "./workouts";

const marathon: PlanState = { ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600 };
const finish = (state: PlanState) => planFor(state).plan.at(-1)!.elapsed;

describe("goal in time or pace (One line item 11)", () => {
  it("keeps 3:30:00 when the goal switches to pace and back", () => {
    const pace = { ...marathon, goalType: "pace" as const, ...syncGoal(marathon, "pace") };
    expect(formatTime(pace.targetPace)).toBe("8:01");
    expect(goalSecondsOf(pace)).toBe(12600);
    expect(Math.round(finish(pace))).toBe(12600);
    const back = { ...pace, goalType: "finish" as const, ...syncGoal(pace, "finish") };
    expect(back.finishSeconds).toBe(12600);
  });

  it("uses the typed pace once it no longer matches the finish", () => {
    const typed = { ...marathon, goalType: "pace" as const, targetPace: 450 };
    expect(goalSecondsOf(typed)).toBeCloseTo(450 * toUnits(42195, "mi"), 6);
  });

  it("shares the finish a pace came from, so the link opens at the same time", () => {
    const pace = { ...marathon, goalType: "pace" as const, targetPace: 481 };
    const opened = decodeState(encodeState(pace))!;
    expect(goalSecondsOf(opened)).toBe(12600);
    // A typed pace sends no finish time.
    expect(encodeState({ ...pace, targetPace: 450 })).not.toContain("t=");
  });
});

describe("99:59 and 99:59:59 caps", () => {
  it("holds converted paces at 99:59 and drops the trip back", () => {
    const slow = { ...DEFAULT_STATE, race: "5k" as const, unit: "km" as const, goalType: "pace" as const, targetPace: 5000, manualPaces: [5900] };
    const out = convertUnit(slow, "mi");
    expect(out.targetPace).toBe(MAX_PACE_SECONDS);
    expect(out.manualPaces.every((pace) => pace == null || pace <= MAX_PACE_SECONDS)).toBe(true);
    expect(out.unitOrigin).toBeNull();
  });

  it("holds a finish time whose average would pass 99:59 in the new unit", () => {
    const slow = { ...DEFAULT_STATE, race: "5k" as const, unit: "km" as const, finishSeconds: 5 * 5999 };
    const out = convertUnit(slow, "mi");
    expect(out.finishSeconds).toBe(Math.floor(MAX_PACE_SECONDS * toUnits(5000, "mi")));
    expect(out.unitOrigin).toBeNull();
  });

  it("keeps an ordinary finish time exactly and offers the trip back", () => {
    const out = convertUnit(marathon, "km");
    expect(out.finishSeconds).toBe(12600);
    expect(out.unitOrigin).not.toBeNull();
  });

  it("never switches distance past 99:59 per unit or 99:59:59", () => {
    const slow5k = { ...DEFAULT_STATE, race: "5k" as const, finishSeconds: 30000 };
    const next = { ...slow5k, race: "marathon" as const };
    const kept = keepPaceOnRaceSwitch(slow5k, next, null)!;
    expect(kept.finishSeconds).toBeLessThanOrEqual(MAX_GOAL_SECONDS);
    expect(kept.finishSeconds).toBeLessThanOrEqual(Math.round(MAX_PACE_SECONDS * toUnits(42195, "mi")));
  });
});

describe("switching distance keeps the average pace", () => {
  it("turns a 3:30:00 marathon into a 24:53 5K and back to 3:30:00", () => {
    const fiveK = { ...marathon, race: "5k" as const };
    const first = keepPaceOnRaceSwitch(marathon, fiveK, null)!;
    expect(formatTime(first.finishSeconds)).toBe("24:53");
    const shorter = { ...fiveK, finishSeconds: first.finishSeconds };
    const back = keepPaceOnRaceSwitch(shorter, { ...shorter, race: "marathon" }, first.memo)!;
    expect(back.finishSeconds).toBe(12600);
  });

  it("forgets the memo once the time is edited", () => {
    const memo: GoalMemo = { seconds: 12600, meters: 42195, result: 1493 };
    const edited = { ...marathon, race: "5k" as const, finishSeconds: 1500 };
    const back = keepPaceOnRaceSwitch(edited, { ...edited, race: "marathon" }, memo)!;
    expect(back.finishSeconds).toBe(Math.round((1500 * 42195) / 5000));
  });

  it("leaves the goal alone in pace mode, with no goal, or with no distance", () => {
    expect(keepPaceOnRaceSwitch({ ...marathon, goalType: "pace", targetPace: 481 }, { ...marathon, race: "5k" }, null)).toBeNull();
    expect(keepPaceOnRaceSwitch({ ...marathon, finishSeconds: 0 }, { ...marathon, race: "5k" }, null)).toBeNull();
    expect(keepPaceOnRaceSwitch({ ...marathon, race: "none" }, { ...marathon, race: "5k" }, null)).toBeNull();
  });
});

describe("Start over", () => {
  it("blanks the plan but keeps the units", () => {
    const blank = blankState("km");
    expect(blank.unit).toBe("km");
    expect(blank.customUnit).toBe("km");
    expect(raceMeters(blank)).toBe(0);
    expect(isBlankState(blank)).toBe(true);
    expect(isBlankState(blankState("mi"))).toBe(true);
  });

  it("sees something to clear in any plan choice", () => {
    expect(isBlankState(marathon)).toBe(false);
    expect(isBlankState({ ...blankState("mi"), strategy: "negative" })).toBe(false);
    expect(isBlankState({ ...blankState("mi"), warmUpEnabled: true })).toBe(false);
    expect(isBlankState({ ...blankState("mi"), planMode: "manual" })).toBe(false);
    expect(isBlankState({ ...blankState("mi"), manualPaces: [400] })).toBe(false);
    expect(isBlankState({ ...blankState("mi"), goalType: "pace" })).toBe(false);
  });

  it("stays blank through storage, as a reload would read it", () => {
    const blank = blankState("km");
    expect(isBlankState(sanitizeState(JSON.parse(JSON.stringify(blank))))).toBe(true);
  });

  it("keeps Undo through a unit switch, but not through a plan change", () => {
    const blank = blankState("mi");
    const switched = { ...blank, ...convertUnit(blank, "km"), unit: "km" as const };
    expect(planKey(switched)).toBe(planKey(blank));
    expect(planKey({ ...blank, race: "5k" })).not.toBe(planKey(blank));
    expect(planKey({ ...blank, finishSeconds: 1500 })).not.toBe(planKey(blank));
  });
});

describe("shared-link checks", () => {
  const open = (query: string) => decodeState(`?${query}`)!;

  it("holds values over a limit at the limit", () => {
    expect(open("d=5k&k=999").strength).toBe(12);
    expect(open("d=5k&k=0").strength).toBe(1);
    expect(open("d=5k&k=-4").strength).toBe(1);
    expect(open("d=marathon&s=progression&h=999").holdUnits).toBe(13);
    expect(open("d=5k&g=pace&p=999999").targetPace).toBe(MAX_PACE_SECONDS);
    expect(open("d=5k&t=99999999").finishSeconds).toBe(Math.floor(MAX_PACE_SECONDS * toUnits(5000, "mi")));
    expect(open("d=marathon&u=km&t=99999999").finishSeconds).toBe(Math.floor(MAX_PACE_SECONDS * 42.195));
    expect(open("d=custom&cd=100&cu=mi&t=99999999").finishSeconds).toBe(MAX_GOAL_SECONDS);
    expect(open("d=marathon&w=1&ws=999999&v=2").warmUpSeconds).toBe(MAX_PACE_SECONDS);
  });

  it("gives junk the default", () => {
    expect(open("d=5k&k=abc").strength).toBe(DEFAULT_STATE.strength);
    expect(open("d=5k&t=abc").finishSeconds).toBe(0);
    expect(open("d=ultra")).toEqual(DEFAULT_STATE);
    expect(decodeState("?foo=1")).toBeNull();
  });

  it("keeps at most one manual pace per split, each up to 99:59", () => {
    const state = open(`d=5k&m=manual&mp=${Array(10).fill(999999).join(".")}`);
    expect(state.manualPaces).toHaveLength(4);
    expect(state.manualPaces.every((pace) => pace === MAX_PACE_SECONDS)).toBe(true);
  });
});

describe("old links and saved plans still open the same plan", () => {
  const cases: [string, number][] = [
    // No v (before DPA-4): a 10:00 warm-up was the old default and reads as unset.
    ["d=marathon&u=mi&m=generated&g=finish&t=12600&s=negative&k=5&w=1&ws=600", 12600],
    // v=2 with a typed warm-up.
    ["d=marathon&u=mi&m=generated&g=finish&t=12600&s=even&k=5&w=1&ws=540&v=2", 12600],
    ["d=half&u=km&m=generated&g=pace&p=300&s=progression&k=6&h=3", 300 * 21.0975],
    ["d=10k&u=mi&m=manual&g=finish&t=2700&mp=420..440", 0],
  ];
  it.each(cases)("%s", (query, expected) => {
    const state = decodeState(`?${query}`)!;
    expect(state).not.toBeNull();
    const plan = planFor(state).plan;
    expect(plan.length).toBeGreaterThan(0);
    if (expected) expect(plan.at(-1)!.elapsed).toBeCloseTo(expected, 6);
    // Opening and sharing again gives the same plan.
    expect(planFor(decodeState(encodeState(state))!).plan).toEqual(plan);
  });

  it("reads saved localStorage from before DPA-5 unchanged", () => {
    const stored = {
      race: "marathon", customDistance: 15, customUnit: "mi", unit: "mi", planMode: "generated", goalType: "finish",
      finishSeconds: 12600, targetPace: 0, strategy: "negative", strength: 5, holdUnits: 2, manualPaces: [],
      warmUpEnabled: true, warmUpSeconds: 600,
    };
    const state = sanitizeState(stored);
    expect(state.warmUpSet).toBe(false);
    expect(state.race).toBe("marathon");
    expect(Math.round(finish(state))).toBe(12600);
  });
});
