import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "../../lib/planState";
import { planView } from "../../lib/planView";
import PlanBars from "./PlanBars";

const FIVE_K: PlanState = { ...DEFAULT_STATE, race: "5k", unit: "mi", finishSeconds: 1800, strategy: "negative" };

function bars(state: PlanState, manual = false) {
  return renderToStaticMarkup(<PlanBars manual={manual} onPace={() => {}} reveal={false} view={planView(state)} />);
}
const heights = (html: string) => [...html.matchAll(/class="bar-fill [a-z]+" style="height:([\d.]+)%/g)].map((m) => Number(m[1]));

describe("PlanBars", () => {
  it("makes the fastest split the tallest bar (negative split: heights rise)", () => {
    const h = heights(bars(FIVE_K));
    expect(h.length).toBeGreaterThan(2);
    expect(h[0]).toBeLessThan(h[h.length - 2]);
  });

  it("says taller bar means faster, in miles and in km", () => {
    expect(bars(FIVE_K)).toContain("Taller bar, faster mile");
    expect(bars({ ...FIVE_K, unit: "km" })).toContain("Taller bar, faster km");
  });

  it("draws a decorative goal line with a tag", () => {
    const html = bars(FIVE_K);
    expect(html).toMatch(/<div aria-hidden="true" class="goal-line">/);
    expect(html).toMatch(/class="goal-tag num">Goal \d+:\d\d\/mi</);
    expect(html).toMatch(/data-goal-line="true" style="height:[\d.]+%"/);
  });

  it("keeps the goal line inside the chart on Steady pace", () => {
    const html = bars({ ...FIVE_K, strategy: "even" });
    const at = Number(html.match(/data-goal-line="true" style="height:([\d.]+)%/)![1]);
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(100);
  });

  it("labels each bar with the word mile or km, not the elapsed time", () => {
    const html = bars(FIVE_K);
    expect(html).toContain('class="bar-el">mile</span>');
    expect(html).not.toMatch(/class="bar-el[^"]*">\d+:\d\d/);
    expect(bars({ ...FIVE_K, unit: "km" })).toContain('class="bar-el">km</span>');
    expect(html).toContain("elapsed ");
  });

  it("hides the goal line when there is no goal", () => {
    const html = bars({ ...DEFAULT_STATE, race: "5k", finishSeconds: 0, planMode: "manual", manualPaces: [600, 590, 580, 570] }, true);
    expect(html).not.toContain("goal-line");
  });
});
