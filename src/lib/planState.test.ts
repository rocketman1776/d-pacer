import { describe, expect, it } from "vitest";
import { planFor } from "./workouts";
import { DEFAULT_STATE, convertUnit, decodeState, encodeState, raceMeters, sanitizeState, syncGoal, type PlanState } from "./planState";
import { convertPace, formatTime, manualPlan, resampleSources, toUnits } from "./pace";

describe("sanitizeState", () => {
  it("falls back to defaults for garbage input", () => {
    expect(sanitizeState(null)).toEqual(DEFAULT_STATE);
    expect(sanitizeState({ race: "ultra", unit: "furlongs", strength: 99, finishSeconds: -5 })).toEqual(DEFAULT_STATE);
  });

  it("keeps valid values and drops invalid manual paces", () => {
    const state = sanitizeState({ ...DEFAULT_STATE, race: "10k", unit: "km", manualPaces: [300, "x", null, 310.4] });
    expect(state.race).toBe("10k");
    expect(state.unit).toBe("km");
    expect(state.manualPaces).toEqual([300, null, null, 310]);
  });

  it("keeps the split unit separate from a custom distance", () => {
    const state = sanitizeState({ ...DEFAULT_STATE, race: "custom", customUnit: "km", unit: "mi" });
    expect(state.customUnit).toBe("km");
    expect(state.unit).toBe("mi");
  });
});

describe("share links", () => {
  it("round-trips a generated plan", () => {
    const state: PlanState = { ...DEFAULT_STATE, race: "marathon", strategy: "progression", holdUnits: 4, strength: 7 };
    expect(decodeState(encodeState(state))).toEqual({ ...state, manualPaces: [] });
  });

  it("round-trips a custom manual plan with gaps", () => {
    const state: PlanState = {
      ...DEFAULT_STATE,
      race: "custom",
      customDistance: 7.5,
      customUnit: "km",
      unit: "km",
      planMode: "manual",
      goalType: "pace",
      targetPace: 330,
      manualPaces: [320, null, 340],
    };
    const decoded = decodeState(encodeState(state))!;
    expect(decoded.race).toBe("custom");
    expect(decoded.customDistance).toBe(7.5);
    expect(decoded.targetPace).toBe(330);
    expect(decoded.manualPaces).toEqual([320, null, 340]);
  });

  it("round-trips a warm-up mile without changing the goal", () => {
    const state: PlanState = { ...DEFAULT_STATE, warmUpEnabled: true, warmUpSeconds: 630, warmUpSet: true };
    const decoded = decodeState(encodeState(state))!;
    expect(decoded.warmUpEnabled).toBe(true);
    expect(decoded.warmUpSeconds).toBe(630);
    expect(decoded.finishSeconds).toBe(state.finishSeconds);
    expect(decoded.targetPace).toBe(state.targetPace);
  });

  it("ignores URLs that are not plans", () => {
    expect(decodeState("")).toBeNull();
    expect(decodeState("?utm_source=x")).toBeNull();
  });
});

describe("syncGoal", () => {
  it("turns the average pace into the matching finish time", () => {
    const state: PlanState = { ...DEFAULT_STATE, race: "half", goalType: "pace", targetPace: 8 * 60 };
    const synced = syncGoal(state, "finish");
    const units = toUnits(raceMeters(state), "mi");
    expect(synced.finishSeconds).toBe(Math.round(8 * 60 * units));
    expect(formatTime(synced.finishSeconds, true)).toBe(formatTime(state.targetPace * units, true));
    expect(synced.targetPace).toBe(state.targetPace);
  });

  it("turns the finish time into the matching average pace", () => {
    const state: PlanState = { ...DEFAULT_STATE, race: "half", goalType: "finish", finishSeconds: 1 * 3600 + 50 * 60 };
    const synced = syncGoal(state, "pace");
    const units = toUnits(raceMeters(state), "mi");
    expect(synced.targetPace).toBe(Math.round(state.finishSeconds / units));
    expect(formatTime(synced.targetPace)).toBe(formatTime(state.finishSeconds / units));
  });

  it("keeps the finish time when switching tabs without editing the pace", () => {
    const start: PlanState = { ...DEFAULT_STATE, race: "marathon", goalType: "finish", finishSeconds: 4 * 3600 };
    const onPace = { ...start, goalType: "pace" as const, ...syncGoal(start, "pace") };
    const back = syncGoal(onPace, "finish");
    expect(back.finishSeconds).toBe(4 * 3600);
  });

  it("keeps the pace when switching tabs without editing the finish time", () => {
    const start: PlanState = { ...DEFAULT_STATE, race: "half", goalType: "pace", targetPace: 9 * 60 + 9 };
    const onFinish = { ...start, goalType: "finish" as const, ...syncGoal(start, "finish") };
    expect(syncGoal(onFinish, "pace").targetPace).toBe(9 * 60 + 9);
  });
});

describe("raceMeters", () => {
  it("keeps a custom distance of at least 1", () => {
    expect(sanitizeState({ race: "custom", customDistance: 0.4 }).customDistance).toBe(1);
    expect(sanitizeState({ race: "custom", customDistance: 1 }).customDistance).toBe(1);
  });

  it("uses the custom unit for custom distances", () => {
    expect(raceMeters({ race: "custom", customDistance: 10, customUnit: "km" })).toBe(10000);
    expect(raceMeters({ race: "half", customDistance: 10, customUnit: "km" })).toBe(21097.5);
  });
});

describe("warm-up pace typed or unset (DPA-4)", () => {
  const halfLink = "d=half&u=mi&m=generated&g=finish&t=6300&s=even&k=5&w=1";

  it("migrates legacy links: only the old default 600 (373 in km) becomes unset", () => {
    expect(decodeState(`?${halfLink}&ws=600`)!.warmUpSet).toBe(false);
    expect(decodeState(`?${halfLink.replace("u=mi", "u=km")}&ws=373`)!.warmUpSet).toBe(false);
    expect(decodeState(`?${halfLink.replace("u=mi", "u=km")}&ws=600`)!.warmUpSet).toBe(false);
    expect(decodeState(`?${halfLink}&ws=560`)).toMatchObject({ warmUpSet: true, warmUpSeconds: 560 });
    expect(decodeState(`?${halfLink}&ws=abc`)!.warmUpSet).toBe(false);
    expect(decodeState(`?${halfLink}`)!.warmUpSet).toBe(false);
  });

  it("keeps a typed 10:00 /mi, 6:13 /km and 10:00 /km through a new link", () => {
    for (const [unit, seconds] of [["mi", 600], ["km", 373], ["km", 600]] as const) {
      const state: PlanState = { ...DEFAULT_STATE, race: "half", unit, finishSeconds: 6300, warmUpEnabled: true, warmUpSeconds: seconds, warmUpSet: true };
      const link = encodeState(state);
      expect(link).toContain(`ws=${seconds}`);
      expect(link).toContain("v=2");
      expect(decodeState(`?${link}`)).toEqual(state);
    }
  });

  it("writes no pace for an unset warm-up, and reads it back unset", () => {
    const state: PlanState = { ...DEFAULT_STATE, race: "half", finishSeconds: 6300, warmUpEnabled: true, warmUpSet: false };
    const link = encodeState(state);
    expect(link).not.toContain("ws=");
    expect(link).toContain("v=2");
    expect(decodeState(`?${link}`)).toEqual(state);
  });

  it("migrates stored and saved states without the flag, and keeps the flag once written", () => {
    const legacy = { ...DEFAULT_STATE, race: "half", finishSeconds: 6300, warmUpEnabled: true } as Record<string, unknown>;
    delete legacy.warmUpSet;
    expect(sanitizeState({ ...legacy, warmUpSeconds: 600 }).warmUpSet).toBe(false);
    expect(sanitizeState({ ...legacy, unit: "km", warmUpSeconds: 373 }).warmUpSet).toBe(false);
    expect(sanitizeState({ ...legacy, warmUpSeconds: 601 }).warmUpSet).toBe(true);
    // Written since DPA-4: the flag wins, even for 600.
    expect(sanitizeState({ ...legacy, warmUpSeconds: 600, warmUpSet: true }).warmUpSet).toBe(true);
    expect(sanitizeState({ ...legacy, warmUpSeconds: 450, warmUpSet: false }).warmUpSet).toBe(false);
    // JSON round trip, as localStorage and Clerk-saved runs store it.
    const typed = sanitizeState({ ...legacy, warmUpSeconds: 600, warmUpSet: true });
    expect(sanitizeState(JSON.parse(JSON.stringify(typed)))).toEqual(typed);
  });
  it("never turns a typed pace unset when the unit changes", () => {
    for (let seconds = 1; seconds <= 1200; seconds++) {
      const mi: PlanState = { ...DEFAULT_STATE, race: "half", finishSeconds: 6300, warmUpEnabled: true, warmUpSeconds: seconds, warmUpSet: true };
      const km = { ...mi, ...convertUnit(mi, "km"), unit: "km" as const };
      expect(km.warmUpSet).toBe(true);
      const back = { ...km, ...convertUnit(km, "mi"), unit: "mi" as const };
      expect(back.warmUpSet).toBe(true);
      // ...and it survives being saved and loaded in km (601 -> 373, 965 -> 600).
      expect(sanitizeState(JSON.parse(JSON.stringify(km))).warmUpSet).toBe(true);
      expect(decodeState(`?${encodeState(km)}`)!.warmUpSet).toBe(true);
    }
  });
});

describe("unit switch round trip (DPA-4)", () => {
  const base: PlanState = { ...DEFAULT_STATE, race: "half", finishSeconds: 6300, warmUpEnabled: true, warmUpSet: true };
  const switchTo = (state: PlanState, unit: "mi" | "km"): PlanState => ({ ...state, ...convertUnit(state, unit), unit });
  /** Save and load in between, as a reload does. */
  const reload = (state: PlanState) => sanitizeState(JSON.parse(JSON.stringify(state)));
  const fields = (state: PlanState) => [state.targetPace, state.warmUpSeconds, state.manualPaces];

  it.each(["mi", "km"] as const)("returns every pace from 1 to 1200 s exactly, starting in %s", (start) => {
    const other = start === "mi" ? "km" : "mi";
    for (let seconds = 1; seconds <= 1200; seconds++) {
      const rows = start === "mi" ? 14 : 22; // a half marathon's splits
      const state: PlanState = {
        ...base,
        unit: start,
        goalType: "pace",
        targetPace: seconds,
        warmUpSeconds: seconds,
        manualPaces: Array.from({ length: rows }, (_, i) => (i % 3 === 2 ? null : seconds + (i % 3))),
      };
      const back = switchTo(switchTo(state, other), start);
      expect(fields(back)).toEqual(fields(state));
      expect(back.unitOrigin).toBeNull();
      expect(fields(switchTo(reload(switchTo(state, other)), start))).toEqual(fields(state));
    }
  });

  it("converts a pace edited in the other unit, and keeps the rest exact", () => {
    const state: PlanState = { ...base, goalType: "pace", targetPace: 601, warmUpSeconds: 965 };
    const km = switchTo(state, "km");
    const edited = { ...km, warmUpSeconds: 400 };
    const back = switchTo(edited, "mi");
    expect(back.targetPace).toBe(601);
    expect(back.warmUpSeconds).toBe(Math.round(400 * 1.609344));
  });

  it("goes mi > km > mi > km with the same km values each time", () => {
    const state: PlanState = { ...base, warmUpSeconds: 601 };
    const km1 = switchTo(state, "km");
    const km2 = switchTo(switchTo(km1, "mi"), "km");
    expect(km2.warmUpSeconds).toBe(km1.warmUpSeconds);
    expect(switchTo(km2, "mi").warmUpSeconds).toBe(601);
  });

  it("ignores a broken or same-unit origin", () => {
    expect(sanitizeState({ ...base, unitOrigin: { unit: "km", from: { targetPace: "x" } } }).unitOrigin).toBeNull();
    expect(sanitizeState({ ...base, unit: "mi", unitOrigin: { unit: "mi", from: {}, out: {} } }).unitOrigin).toBeNull();
    const km = switchTo(base, "km");
    expect(sanitizeState(JSON.parse(JSON.stringify(km))).unitOrigin).toEqual(km.unitOrigin);
  });

  it("keeps the origin out of links", () => {
    const km = switchTo({ ...base, warmUpSeconds: 601 }, "km");
    expect(decodeState(`?${encodeState(km)}`)!.unitOrigin).toBeNull();
  });
  describe("manual splits edited in the other unit", () => {
    // A small seeded generator, so the random cases are the same on every run.
    const random = (seed: number) => () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };

    it("brings Debug's 10K back exactly except the mile fed by the edited km", () => {
      const mi: PlanState = { ...base, race: "10k", planMode: "manual", manualPaces: [601, 965, 966, 605, 420, 430, 440] };
      const km = switchTo(mi, "km");
      const edited = { ...km, manualPaces: km.manualPaces.map((pace, i) => (i === 9 ? 250 : pace)) };
      const back = switchTo(edited, "mi");
      expect(back.manualPaces).toEqual([601, 965, 966, 605, 420, 430, Math.round(convertPace(250, "km", "mi"))]);
    });

    const races: [string, Partial<PlanState>][] = [
      ["5K", { race: "5k" }],
      ["10K", { race: "10k" }],
      ["half", { race: "half" }],
      ["marathon", { race: "marathon" }],
      ["7.3 mi", { race: "custom", customDistance: 7.3, customUnit: "mi" }],
      ["13 km", { race: "custom", customDistance: 13, customUnit: "km" }],
    ];
    it.each(races.flatMap(([name, race]) => (["mi", "km"] as const).map((start) => [name, start, race] as const)))(
      "%s starting in %s: untouched splits come back exact after random edits",
      (_name, start, race) => {
        const other = start === "mi" ? "km" : "mi";
        const next = random(start === "mi" ? 7 : 11);
        for (let round = 0; round < 60; round++) {
          const rows = resampleSources(1, other, start, raceMeters({ ...base, ...race })).length;
          const original = Array.from({ length: rows }, () => (next() < 0.1 ? null : 180 + Math.floor(next() * 1000)));
          const state: PlanState = { ...base, ...race, unit: start, planMode: "manual", manualPaces: original };
          const there = switchTo(state, other);
          // One to three edited splits over there.
          const edits = new Set(Array.from({ length: 1 + Math.floor(next() * 3) }, () => Math.floor(next() * there.manualPaces.length)));
          const editedPaces = there.manualPaces.map((pace, i) => (edits.has(i) ? 150 + Math.floor(next() * 900) : pace));
          const back = switchTo({ ...there, manualPaces: editedPaces }, start);

          const sources = resampleSources(editedPaces.length, other, start, raceMeters(state));
          const expected = original.map((pace, i) => {
            const source = sources[i]!; // a full list: every split has a source
            if (!edits.has(source) || editedPaces[source] === there.manualPaces[source]) return pace;
            return Math.round(convertPace(editedPaces[source]!, other, start));
          });
          expect(back.manualPaces).toEqual(expected);

          // The plan from the restored splits finishes where the expected splits do.
          const units = toUnits(raceMeters(state), start);
          const finish = (paces: (number | null)[]) => manualPlan(units, paces.map((p) => p ?? 600)).at(-1)!.elapsed;
          expect(finish(back.manualPaces)).toBeCloseTo(finish(expected), 6);
        }
      },
    );
  });
  describe("short manual split lists", () => {
    const short = (unit: "mi" | "km", race: Partial<PlanState>, paces: (number | null)[]): PlanState => ({
      ...base,
      ...race,
      unit,
      planMode: "manual",
      goalType: "finish",
      manualPaces: paces,
    });
    const finish = (state: PlanState) => planFor(state).plan.at(-1)!.elapsed;

    it("leaves splits past the end blank, so they keep the fallback pace (Debug's 5K to 10K)", () => {
      const mi = short("mi", { race: "10k", finishSeconds: 1500 }, [480, 480, 480, 420]);
      const km = switchTo(mi, "km");
      // Km 1 to 6 sit under miles 1 to 4; km 7 to 10 sit under the blank miles 5 to 7.
      expect(km.manualPaces).toEqual([298, 298, 298, 298, 298, 261, null, null, null, null]);
      expect(planFor(km).plan.slice(6).every((split) => split.pace === 150)).toBe(true); // 1500 s / 10 km
      // 39:54 in miles. Km 5 and 6 straddle mile boundaries, so km gives 39:11 (it was 46:35).
      expect(Math.round(finish(mi))).toBe(2394); // 39:54
      expect(Math.abs(finish(km) - finish(mi))).toBeLessThan(60);
    });

    it("brings Debug's 10K mp=601.965.966 back exactly", () => {
      const mi = short("mi", { race: "10k" }, [601, 965, 966]);
      const back = switchTo(switchTo(mi, "km"), "mi");
      expect(back.manualPaces).toEqual([601, 965, 966]);
    });

    const races: Partial<PlanState>[] = [{ race: "5k" }, { race: "10k" }, { race: "half" }, { race: "marathon" }];
    it.each(races.flatMap((race) => (["mi", "km"] as const).map((unit) => [race.race, unit, race] as const)))(
      "%s in %s: every short list matches its blank-padded list and round-trips exactly",
      (_name, unit, race) => {
        const other = unit === "mi" ? "km" : "mi";
        const rows = planFor(short(unit, race, [])).plan.length;
        for (let length = 0; length <= rows; length++) {
          const paces = Array.from({ length }, (_, i) => 300 + 37 * i);
          const state = short(unit, race, paces);
          const padded = short(unit, race, [...paces, ...Array(rows - length).fill(null)]);
          const there = switchTo(state, other);
          // Same splits over there as for the same list written out with blanks, so the same finish.
          expect(there.manualPaces).toEqual(switchTo(padded, other).manualPaces);
          expect(finish(there)).toBeCloseTo(finish(switchTo(padded, other)), 6);
          // And back unchanged, short list and all.
          const back = switchTo(there, unit);
          expect(back.manualPaces).toEqual(paces);
          expect(finish(back)).toBeCloseTo(finish(state), 6);
          // An edit over there keeps the untouched splits exact and the list as long as needed.
          // An edit over there converts only the splits it feeds; the rest come back exact.
          const edited = switchTo({ ...there, manualPaces: there.manualPaces.map((p, i) => (i === 0 ? 200 : p)) }, unit);
          const sources = resampleSources(there.manualPaces.length, other, unit, raceMeters(state));
          const fed = Math.round(convertPace(200, other, unit));
          const pad = (list: (number | null)[]) => Array.from({ length: rows }, (_, i) => list[i] ?? null);
          expect(pad(edited.manualPaces)).toEqual(pad(pad(paces).map((pace, i) => (sources[i] === 0 ? fed : pace))));
        }
      },
    );
  });
});
