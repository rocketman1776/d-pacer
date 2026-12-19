import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, syncGoal, type PlanState } from "../../lib/planState";
import { planView } from "../../lib/planView";
import Tuner from "./Tuner";

function render(state: PlanState) {
  return renderToStaticMarkup(
    <Tuner
      state={state}
      view={planView(state)}
      open
      touch={false}
      onSet={() => {}}
      onMode={() => {}}
      onDragChange={() => {}}
      onType={() => {}}
      onDone={() => {}}
      onKeyDown={() => {}}
      boxRef={null}
    />,
  );
}

const tag = (html: string, id: string) => html.match(new RegExp(`<[a-z]+[^>]*id="${id}"[^>]*>`))?.[0] ?? "";
const FIVE_K: PlanState = { ...DEFAULT_STATE, race: "5k", unit: "mi", goalType: "finish", finishSeconds: 0, targetPace: 0 };

describe("Tuner: the suggested start (DPA-7)", () => {
  it("opens a 5K with no goal at 30:00, marked as a suggestion", () => {
    const slider = tag(render(FIVE_K), "ruler-view");
    expect(slider).toContain('aria-valuenow="1800"');
    expect(slider).toContain('aria-valuetext="Suggested start 30 minutes, no goal set"');
    expect(slider).toContain("is-empty");
  });

  it("opens pace mode at the matching pace", () => {
    const slider = tag(render({ ...FIVE_K, goalType: "pace" }), "ruler-view");
    expect(slider).toContain('aria-valuenow="579"'); // 9:39 /mi
  });

  it("opens at the goal once there is one", () => {
    const slider = tag(render({ ...FIVE_K, finishSeconds: 1500 }), "ruler-view");
    expect(slider).toContain('aria-valuenow="1500"');
    expect(slider).not.toContain("Suggested");
  });
});

describe("Tuner: the Total time / Average pace tiles (DPA-7)", () => {
  it("presses the tile for the goal's mode", () => {
    const time = render(FIVE_K);
    expect(tag(time, "mode-finish")).toContain('aria-pressed="true"');
    expect(tag(time, "mode-pace")).toContain('aria-pressed="false"');
    const pace = render({ ...FIVE_K, goalType: "pace" });
    expect(tag(pace, "mode-finish")).toContain('aria-pressed="false"');
    expect(tag(pace, "mode-pace")).toContain('aria-pressed="true"');
    expect(time).toContain('role="group" aria-label="Set the goal as"');
    expect(time).toMatch(/>Total time<\/button>/);
    expect(time).toMatch(/>Average pace<\/button>/);
  });

  it("switches with the sentence's conversion: a 30:00 5K is 9:39/mi", () => {
    const set = { ...FIVE_K, finishSeconds: 1800 };
    const next = { ...set, goalType: "pace" as const, ...syncGoal(set, "pace") };
    expect(next.targetPace).toBe(579);
    expect(tag(render(next), "ruler-view")).toContain('aria-valuenow="579"');
  });

  it("with no goal, moves the needle to the other mode's suggested start", () => {
    const next = { ...FIVE_K, goalType: "pace" as const, ...syncGoal(FIVE_K, "pace") };
    expect(next.targetPace).toBe(0);
    expect(tag(render(next), "ruler-view")).toContain('aria-valuenow="579"');
    const back = { ...next, goalType: "finish" as const, ...syncGoal(next, "finish") };
    expect(tag(render(back), "ruler-view")).toContain('aria-valuenow="1800"');
  });
});
