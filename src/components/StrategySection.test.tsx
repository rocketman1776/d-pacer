import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { toUnits } from "../lib/pace";
import { DEFAULT_STATE, type PlanState } from "../lib/planState";
import { planFor } from "../lib/workouts";
import { withMinutes, withSeconds } from "./fields";
import StrategySection from "./StrategySection";

/** A 5K with a 20:00 goal in miles: goal pace 6:26, warm-up cap 6:50. */
const FIVE_K: PlanState = {
  ...DEFAULT_STATE,
  race: "5k",
  unit: "mi",
  planMode: "generated",
  goalType: "finish",
  finishSeconds: 1200,
  strategy: "even",
  warmUpEnabled: true,
  warmUpSeconds: 410,
  warmUpSet: true,
};

function render(state: PlanState) {
  const totalUnits = toUnits(5000, state.unit);
  const html = renderToStaticMarkup(
    <StrategySection goalSeconds={state.finishSeconds} maxHold={2} state={state} step={4} totalUnits={totalUnits} update={() => {}} />,
  );
  const value = (label: string) => html.match(new RegExp(`aria-label="Warm-up mile ${label}"[^>]*value="(\\d+)"`))?.[1];
  const note = html.match(/<p[^>]*class="warm-up-note"[^>]*>(.*?)<\/p>/)?.[1] ?? null;
  const label = html.match(/class="warm-up-entry[^"]*"><span[^>]*>([^<]*)<\/span>/)?.[1];
  return {
    field: `${value("minutes")}:${value("seconds")}`,
    note: note?.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'") ?? null,
    held: html.includes("warm-up-entry is-held"),
    label,
  };
}

/** The pace the warm-up boxes show for this state. */
function shown(state: PlanState) {
  const [m, s] = render(state).field.split(":").map(Number);
  return m * 60 + s;
}

/** Type into the warm-up minutes box, then the seconds box, the way the fields update the plan. */
function typeMinutesThenSeconds(state: PlanState, minutes: number, seconds: number) {
  const afterMinutes = { ...state, warmUpSeconds: withMinutes(shown(state), minutes), warmUpSet: true };
  return { ...afterMinutes, warmUpSeconds: withSeconds(shown(afterMinutes), seconds) };
}

describe("StrategySection warm-up field", () => {
  it("saves 7:30 typed as minutes then seconds, and notes the 6:50 cap", () => {
    const typed = typeMinutesThenSeconds(FIVE_K, 7, 30);
    expect(typed.warmUpSeconds).toBe(450);
    expect(render(typed)).toEqual({
      field: "07:30",
      note: "Capped at 6:50 /mi so the rest of your race stays close to goal pace.",
      held: true,
      label: "You typed",
    });
    expect(planFor(typed).plan[0].pace).toBe(410);
  });

  it("saves 99:59 typed as minutes then seconds", () => {
    const typed = typeMinutesThenSeconds(FIVE_K, 99, 59);
    expect(typed.warmUpSeconds).toBe(5999);
    expect(render(typed).note).toMatch(/^Capped at 6:50 \/mi/);
  });

  it("notes a pace faster than goal pace", () => {
    const typed = typeMinutesThenSeconds(FIVE_K, 5, 0);
    expect(typed.warmUpSeconds).toBe(300);
    expect(render(typed).note).toBe("A warm-up mile can't be faster than your goal pace (6:26 /mi).");
    expect(planFor(typed).plan[0].pace).toBeCloseTo(1200 / toUnits(5000, "mi"), 6);
  });

  it("shows no note inside the range", () => {
    expect(render({ ...FIVE_K, warmUpSeconds: 400 })).toEqual({ field: "06:40", note: "", held: false, label: "This mile" });
  });

  it("keeps a typed 10:00, even though it was the old default", () => {
    const marathon: PlanState = { ...FIVE_K, race: "marathon", finishSeconds: 14160, warmUpSeconds: 560 };
    const total = toUnits(42195, "mi");
    const typed = typeMinutesThenSeconds(marathon, 10, 0);
    expect(typed).toMatchObject({ warmUpSeconds: 600, warmUpSet: true });
    const html = renderToStaticMarkup(
      <StrategySection goalSeconds={14160} maxHold={2} state={typed} step={4} totalUnits={total} update={() => {}} />,
    );
    expect(html).toMatch(/aria-label="Warm-up mile minutes"[^>]*value="10"/);
    expect(planFor(typed).plan[0].pace).toBe(600);
  });

  it("uses the default for an unset warm-up", () => {
    const old = { ...FIVE_K, warmUpSeconds: 600, warmUpSet: false };
    expect(render(old)).toEqual({ field: "06:50", note: "", held: false, label: "This mile" });
    expect(planFor(old).plan[0].pace).toBe(410);
    const half = { ...FIVE_K, race: "half" as const, finishSeconds: 6300, warmUpSeconds: 600, warmUpSet: false };
    expect(planFor(half).plan[0].pace).toBe(529); // 8:49, not the 9:36 cap
  });
  it("ties both boxes to the label and the note, so tabbing back reads the cap", () => {
    const typed = typeMinutesThenSeconds(FIVE_K, 7, 30);
    const html = renderToStaticMarkup(
      <StrategySection goalSeconds={1200} maxHold={2} state={typed} step={4} totalUnits={toUnits(5000, "mi")} update={() => {}} />,
    );
    const labelId = html.match(/class="warm-up-entry[^"]*"><span id="([^"]+)"/)?.[1];
    const noteId = html.match(/class="warm-up-note" id="([^"]+)"/)?.[1];
    expect(labelId && noteId).toBeTruthy();
    for (const box of ["minutes", "seconds"]) {
      const input = html.match(new RegExp(`<input[^>]*aria-label="Warm-up mile ${box}"[^>]*>`))?.[0] ?? "";
      expect(input).toContain(`aria-describedby="${labelId} ${noteId}"`);
    }
  });
});
