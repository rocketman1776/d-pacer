import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "../lib/planState";
import { planView } from "../lib/planView";
import Adjust from "./Adjust";
import type { PlannerUi } from "./types";

/** Most plans here have a pacing and a mode (finish time / average pace) picked; DEFAULT_STATE has neither (DPA-10). */
const PICKED: PlanState = { ...DEFAULT_STATE, strategySet: true, goalTypeSet: true };

const UI: PlannerUi = { adjustOpen: true, planView: "table", showAll: false, activeRunId: "", status: "", statusUrl: "" };
const MARATHON: PlanState = { ...PICKED, race: "marathon", finishSeconds: 12600 };
/** A 5K with a 20:00 goal in miles: goal pace 6:26, slowest warm-up 9:08. */
const FIVE_K: PlanState = { ...PICKED, race: "5k", finishSeconds: 1200, warmUpEnabled: true };

function render(state: PlanState, ui: Partial<PlannerUi> = {}) {
  return renderToStaticMarkup(
    <Adjust state={state} view={planView(state)} ui={{ ...UI, ...ui }} update={() => {}} setUi={() => {}} />,
  );
}
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
const pressed = (html: string) => [...html.matchAll(/aria-pressed="true"[^>]*data-strategy="(\w+)"/g)].map((m) => m[1]);

describe("Adjust", () => {
  it("renders the mock's panel, hidden while closed", () => {
    expect(render(MARATHON)).toMatch(/^<div class="panel adjust" id="adjust">/);
    expect(render(MARATHON, { adjustOpen: false })).toMatch(/^<div class="panel adjust" hidden="" id="adjust">/);
  });

  it("lists the four pacings and presses the plan's", () => {
    const html = render({ ...MARATHON, strategy: "negative" });
    expect(html.match(/class="strat( is-on)?"/g)).toHaveLength(4);
    // In this order: steady, the two that speed up, then the one that slows down.
    expect([...html.matchAll(/<strong>([^<]+)<\/strong>/g)].map((m) => m[1]).slice(0, 4)).toEqual([
      "Steady pace",
      "Finish faster",
      "Speed up in steps",
      "Fast start, ease off",
    ]);
    expect([...html.matchAll(/data-strategy="(\w+)"/g)].map((m) => m[1])).toEqual([
      "even",
      "negative",
      "progression",
      "positive",
    ]);
    expect(pressed(html)).toEqual(["negative"]);
    expect(html).toContain('class="strat is-on"');
  });

  it("presses no pacing in splits by hand, and presses Edit splits by hand", () => {
    const html = render({ ...MARATHON, strategy: "negative", planMode: "manual" });
    expect(pressed(html)).toEqual([]);
    expect(html).toMatch(/aria-pressed="true" class="toggle" id="adjust-manual"/);
    expect(html).not.toContain('id="strength"');
  });

  it("says how big a change in seconds, and hides it for a steady pace", () => {
    const state: PlanState = { ...MARATHON, strategy: "negative", strength: 5 };
    const view = planView(state);
    const html = render(state);
    expect(html).toContain('<label for="strength">How big a change</label>');
    const readout = text(html.match(/<p class="control-note num" id="change-readout">(.*?)<\/p>/)![1]);
    expect(readout).toMatch(/^first mile \+\d+:\d\d, last mile −\d+:\d\d$/);
    expect(readout).toContain(`+0:${String(Math.round(view.change!.first)).padStart(2, "0")}`);
    expect(html).toContain(`aria-valuetext="5 percent, ${readout}"`);
    expect(render(MARATHON)).not.toContain("How big a change");
  });

  it("names the halves for a one-split race", () => {
    const state: PlanState = { ...PICKED, race: "custom", customDistance: 1, finishSeconds: 480, strategy: "negative" };
    const html = render(state);
    expect(text(html)).toMatch(/first half [+−]\d:\d\d, second half [+−]\d:\d\d/);
    expect(html).toContain("A race this short splits into two halves");
  });

  it("shows the hold stepper only for Speed up in steps", () => {
    expect(render({ ...MARATHON, strategy: "negative" })).not.toContain("Change pace every");
    const html = render({ ...MARATHON, strategy: "progression", holdUnits: 1 });
    expect(html).toContain("Change pace every");
    expect(text(html)).toContain("1 mile");
    expect(html).toMatch(/aria-label="Fewer miles" class="icon-btn" disabled=""/);
    expect(html).not.toMatch(/aria-label="More miles" class="icon-btn" disabled=""/);
    expect(text(html)).toContain("first step");
  });

  it("offers the easy first mile only for 3 units or more with a goal", () => {
    expect(render(MARATHON)).toContain("Easy first mile");
    expect(render({ ...MARATHON, finishSeconds: 0 })).not.toContain("Easy first mile");
    expect(render({ ...PICKED, race: "custom", customDistance: 2, finishSeconds: 900 })).not.toContain("Easy first mile");
    expect(render({ ...MARATHON, warmUpEnabled: true, planMode: "manual" })).not.toContain("Easy first mile");
    // Off: no pace field.
    expect(render(MARATHON)).not.toContain('id="warm-pace"');
  });

  it("warns when the rest of the race has to average over 5% faster, and plans the typed pace", () => {
    const html = render({ ...FIVE_K, warmUpSeconds: 450, warmUpSet: true });
    expect(html).toMatch(/<input aria-describedby="warm-note"[^>]*id="warm-pace"[^>]*value="7:30"/);
    expect(html).toContain("<span>Easy mile pace</span>");
    const note = text(html.match(/<p class="control-note" id="warm-note" role="status">(.*?)<\/p>/)![1]);
    expect(note).toBe("To still finish in 20:00, the rest of your race averages 5:56 /mi, 8% faster than goal pace.");
  });

  it("names the fastest split when the pacing shapes the rest of the race (DPA-8 round 1)", () => {
    const half: PlanState = { ...PICKED, race: "half", unit: "km", finishSeconds: 6300, warmUpEnabled: true, warmUpSet: true, warmUpSeconds: 1118 };
    const note = (state: PlanState) => text(render(state).match(/<p class="control-note" id="warm-note" role="status">(.*?)<\/p>/)![1]);
    expect(note({ ...half, strategy: "positive" })).toBe(
      "To still finish in 1:45:00, the rest of your race averages 4:18 /km, 14% faster than goal pace. Your fastest km is 4:06 /km.",
    );
    // Steady pace: the fastest split is the average, so the note stays one sentence.
    expect(note({ ...half, strategy: "even" })).toBe(
      "To still finish in 1:45:00, the rest of your race averages 4:18 /km, 14% faster than goal pace.",
    );
  });

  it("rounds the percent up: 10:41 on a 30:00 5K says 6%, 11:00 says 7%, 10:40 doesn't warn", () => {
    const fiveK: PlanState = { ...PICKED, race: "5k", unit: "mi", finishSeconds: 1800, strategy: "even", warmUpEnabled: true, warmUpSet: true };
    const note = (seconds: number) =>
      text(render({ ...fiveK, warmUpSeconds: seconds }).match(/<p class="control-note" id="warm-note" role="status">(.*?)<\/p>/)![1]);
    expect(note(641)).toBe("To still finish in 30:00, the rest of your race averages 9:10 /mi, 6% faster than goal pace.");
    expect(note(660)).toBe("To still finish in 30:00, the rest of your race averages 9:01 /mi, 7% faster than goal pace.");
    expect(note(640)).toBe("");
  });

  it("holds a saved warm-up past the slowest, and keeps what was saved", () => {
    const html = render({ ...FIVE_K, warmUpSeconds: 5999, warmUpSet: true });
    expect(html).toMatch(/id="warm-pace"[^>]*value="99:59"/);
    expect(html).toContain('class="field field-inline is-held"><span>You typed</span>');
    const note = text(html.match(/<p class="control-note" id="warm-note" role="status">(.*?)<\/p>/)![1]);
    expect(note).toBe("Held at 9:08 /mi so you can still finish in 20:00.");
  });

  it("shows a typed warm-up of an hour or more as a pace, not a clock time (L1)", () => {
    const html = render({ ...MARATHON, warmUpEnabled: true, warmUpSeconds: 5999, warmUpSet: true });
    expect(html).toMatch(/id="warm-pace"[^>]*value="99:59"/);
    expect(html).not.toContain("1:39:59");
  });

  it("notes a warm-up faster than goal pace", () => {
    const html = render({ ...FIVE_K, warmUpSeconds: 300, warmUpSet: true });
    expect(text(html)).toContain("An easy first mile can't be faster than your goal pace (6:26 /mi).");
  });

  it("shows no note inside the range, and the default for an unset warm-up", () => {
    const html = render({ ...FIVE_K, warmUpSeconds: 600, warmUpSet: false });
    expect(html).toMatch(/id="warm-pace"[^>]*value="7:05"/);
    expect(html).toContain('<p class="control-note" id="warm-note" role="status"></p>');
    expect(html).toContain("<span>Easy mile pace</span>");
  });
});

describe("Adjust with no pacing picked (DPA-10)", () => {
  const NONE: PlanState = { ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600 };

  it("presses no pacing, says none is picked, and offers nothing to tune", () => {
    const html = render(NONE);
    expect(html).toContain('aria-label="Pacing, none picked yet"');
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).not.toContain('id="strength"');
    expect(render({ ...NONE, strategy: "progression" })).not.toContain("hold");
  });
});
