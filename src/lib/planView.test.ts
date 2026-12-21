import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "./planState";
import { manualFromPlan, planView } from "./planView";

const marathon: PlanState = { ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600 };

describe("planView", () => {
  it("has no plan without a distance or a goal", () => {
    expect(planView(DEFAULT_STATE)).toMatchObject({ hasDistance: false, hasPlan: false, rows: [] });
    expect(planView({ ...DEFAULT_STATE, race: "5k" })).toMatchObject({ hasDistance: true, hasPlan: false });
  });

  it("lists a marathon's 27 rows ending at 0.22 mi, with checkpoints in elapsed order", () => {
    const view = planView(marathon, true);
    expect(view.rows).toHaveLength(27);
    expect(view.rows.at(-1)!.isPartial).toBe(true);
    expect(view.rows.at(-1)!.distance).toBeCloseTo(0.2188, 3);
    expect(Math.round(view.finalTime)).toBe(12600);
    const clock = view.merged.map((item) => (item.kind === "split" ? item.row.elapsed : item.kind === "checkpoint" ? item.cp.elapsed : 0));
    expect(clock).toEqual([...clock].sort((a, b) => a - b));
    expect(view.merged.filter((item) => item.kind === "checkpoint")).toHaveLength(9);
  });

  it("folds a long plan to 10 rows, one fold line, the checkpoints after them and the last row", () => {
    const view = planView(marathon);
    expect(view.long).toBe(true);
    const splits = view.visible.filter((item) => item.kind === "split");
    expect(splits.map((item) => item.kind === "split" && item.row.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 26]);
    const gaps = view.visible.filter((item) => item.kind === "gap");
    expect(gaps).toEqual([{ kind: "gap", from: 11, to: 26, cps: 6 }]);
    expect(view.visible.at(-1)).toMatchObject({ kind: "split" });
  });

  it("does not fold 12 rows or fewer", () => {
    const view = planView({ ...DEFAULT_STATE, race: "custom", customDistance: 12, finishSeconds: 6000 });
    expect(view.long).toBe(false);
    expect(view.visible).toEqual(view.merged);
  });

  it("marks the easy first mile and the change of a shaped plan", () => {
    const view = planView({ ...marathon, strategy: "negative", warmUpEnabled: true });
    expect(view.warmUpActive).toBe(true);
    expect(view.rows[0].warm).toBe(true);
    expect(view.change!.first).toBeGreaterThan(0);
    expect(view.change!.last).toBeLessThan(0);
  });

  it("names a 1.005 mile race as typed and splits it in halves", () => {
    const view = planView({ ...DEFAULT_STATE, race: "custom", customDistance: 1.005, finishSeconds: 480, strategy: "negative" });
    expect(view.raceName).toBe("1.005 mi");
    expect(view.oneUnitHalves).toBe(true);
    expect(view.rows.map((row) => row.isHalf)).toEqual([true, true]);
  });

  it("warns about a world-record or a walking goal", () => {
    expect(planView({ ...marathon, finishSeconds: 6000 }).warnings.map((w) => w.kind)).toEqual(["record"]);
    expect(planView({ ...marathon, finishSeconds: 60000 }).warnings.map((w) => w.kind)).toEqual(["walk"]);
    expect(planView(marathon).warnings).toEqual([]);
  });

  it("starts splits by hand from the plan on screen", () => {
    const paces = manualFromPlan({ ...marathon, strategy: "negative" });
    expect(paces).toHaveLength(27);
    expect(paces[0]).toBeGreaterThan(paces[26]!);
  });
});
