import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STRATEGIES } from "../../lib/pace";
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

  describe("checkpoints on the bars (DPA-10)", () => {
    const MARATHON: PlanState = { ...DEFAULT_STATE, race: "marathon", unit: "mi", finishSeconds: 12600, strategy: "even", strategySet: true, goalTypeSet: true };
    /** The rows (0-based) that carry a flag. */
    const flaggedRows = (html: string) =>
      [...html.matchAll(/data-row="(\d+)"[^>]*>(?:(?!<\/button>).)*?class="bar-flag"/g)].map((m) => Number(m[1]));

    it("flags the bar whose split holds each checkpoint, one flag a bar, and no list under the bars", () => {
      const html = bars(MARATHON);
      // 5K, 10K, 15K, 20K, Half marathon, 25K, 30K, 35K, 40K fall in miles 4, 7, 10, 13, 14, 16, 19, 22, 25.
      expect(flaggedRows(html)).toEqual([3, 6, 9, 12, 13, 15, 18, 21, 24]);
      expect(html).not.toContain('class="cps');
      expect(html).not.toContain("Checkpoints</h3>");
      expect(html).not.toContain("cps-all");
    });

    it("keeps the flag decorative and names the checkpoints with their times on the bar", () => {
      const html = bars(MARATHON);
      expect(html).toMatch(/<span aria-hidden="true" class="bar-flag" style="bottom:calc\([\d.]+% \+ 3px\)"><svg/);
      expect(html).toContain('aria-label="Mile 4, 8:01 per mile, on goal pace, elapsed 0:32:02, checkpoint 5K at 0:24:53"');
      expect(html).toContain("checkpoint Half marathon (halfway) at 1:45:00");
      expect(html).toContain("Flags mark checkpoints. Use the arrow keys");
    });

    it("hints at the flags until a bar with a checkpoint is picked", () => {
      expect(bars(MARATHON)).toContain('<p class="detail-cp is-hint" id="detail-cp">Tap a flagged bar to see its checkpoint.</p>');
    });

    it("puts two checkpoints in one split on one flag, and in the bar's label together", () => {
      // A 10K in miles: 5K (3.11) and Halfway (3.11) fall in mile 4.
      const html = bars({ ...MARATHON, race: "10k", finishSeconds: 3000 });
      expect(flaggedRows(html).length).toBe(new Set(flaggedRows(html)).size);
      expect(html.match(/class="bar-flag"/g)?.length).toBe(flaggedRows(html).length);
    });

    it("sits every flag snug on its bar, or just over the goal line when snug it would touch the line", () => {
      // Only the browser knows where the sticky tag sits, so the page draws each flag 3px over its bar, unless the bar's
      // top is just under the dashed line: then the flag stands 3px over the line instead, never on it.
      const races: Partial<PlanState>[] = [
        { race: "5k", unit: "mi", finishSeconds: 1500 },
        { race: "half", unit: "mi", finishSeconds: 6300 },
        { race: "half", unit: "km", finishSeconds: 7200 },
        { race: "marathon", unit: "mi", finishSeconds: 12600 },
        { race: "marathon", unit: "km", finishSeconds: 12600 },
        { race: "marathon", unit: "mi", finishSeconds: 15300 },
        { race: "custom", customDistance: 100, customUnit: "km", unit: "km", finishSeconds: 36000 },
        { race: "custom", customDistance: 100, customUnit: "km", unit: "mi", finishSeconds: 43200 },
      ];
      const TRACK = 174;
      let snug = 0;
      let over = 0;
      for (const race of races)
        for (const { id } of STRATEGIES) {
          const html = bars({ ...MARATHON, ...race, strategy: id });
          const line = Number(html.match(/data-goal-line="true" style="height:([\d.]+)%/)![1]);
          const linePx = (line / 100) * TRACK;
          for (const m of html.matchAll(/class="bar-fill [a-z]+" style="height:([\d.]+)%[^"]*"><\/span><span aria-hidden="true" class="bar-flag( is-hop)?" style="bottom:calc\(([\d.]+)% \+ 3px\)"/g)) {
            const [h, hopped, base] = [Number(m[1]), !!m[2], Number(m[3])];
            const flagBottom = (base / 100) * TRACK + 3;
            const where = `${race.race} ${race.unit} ${id} bar ${h}%`;
            if (hopped) {
              // Over the line: 3px clear of its top, never on it.
              expect(base, where).toBe(Math.max(h, line));
              expect(flagBottom - linePx, where).toBeGreaterThanOrEqual(3 - 0.01);
              over++;
            } else {
              // Snug: 3px over its bar, and at least 3px clear of the 1.5px line, above or below.
              expect(base, where).toBe(h);
              const clear = flagBottom >= linePx + 3 - 0.01 || flagBottom + 14 <= linePx - 1.5 - 3 + 0.01;
              expect(clear, where).toBe(true);
              snug++;
            }
          }
        }
      expect(snug).toBeGreaterThan(100);
      expect(over).toBeGreaterThan(0);
    });

  });
});
