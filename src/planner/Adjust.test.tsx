import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "../lib/planState";
import { planView } from "../lib/planView";
import Adjust from "./Adjust";
import type { PlannerUi } from "./types";

const UI: PlannerUi = { adjustOpen: true, planView: "table", showAll: false, activeRunId: "", status: "", statusUrl: "" };
const MARATHON: PlanState = { ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600 };
/** A 5K with a 20:00 goal in miles: goal pace 6:26, warm-up cap 6:50. */
const FIVE_K: PlanState = { ...DEFAULT_STATE, race: "5k", finishSeconds: 1200, warmUpEnabled: true };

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
    for (const name of ["Steady pace", "Fast start, ease off", "Finish faster", "Speed up in steps"]) {
      expect(html).toContain(`<strong>${name}</strong>`);
    }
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
    const state: PlanState = { ...DEFAULT_STATE, race: "custom", customDistance: 1, finishSeconds: 480, strategy: "negative" };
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
    expect(render({ ...DEFAULT_STATE, race: "custom", customDistance: 2, finishSeconds: 900 })).not.toContain("Easy first mile");
    expect(render({ ...MARATHON, warmUpEnabled: true, planMode: "manual" })).not.toContain("Easy first mile");
    // Off: no pace field.
    expect(render(MARATHON)).not.toContain('id="warm-pace"');
  });

  it("notes the cap for a typed warm-up past it, and keeps what was typed", () => {
    const html = render({ ...FIVE_K, warmUpSeconds: 450, warmUpSet: true });
    expect(html).toMatch(/<input aria-describedby="warm-note"[^>]*id="warm-pace"[^>]*value="7:30"/);
    expect(html).toContain('class="field field-inline is-held"><span>You typed</span>');
    const note = text(html.match(/<p class="control-note" id="warm-note" role="status">(.*?)<\/p>/)![1]);
    expect(note).toBe("Capped at 6:50 /mi so the rest of your race stays close to goal pace.");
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
    expect(html).toMatch(/id="warm-pace"[^>]*value="6:50"/);
    expect(html).toContain('<p class="control-note" id="warm-note" role="status"></p>');
    expect(html).toContain("<span>Easy mile pace</span>");
  });
});
