import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "../lib/planState";
import { planView } from "../lib/planView";
import PaceBand from "./PaceBand";

/** Most plans here have a pacing and a mode (finish time / average pace) picked; DEFAULT_STATE has neither (DPA-10). */
const PICKED: PlanState = { ...DEFAULT_STATE, strategySet: true, goalTypeSet: true };

const MARATHON: PlanState = { ...PICKED, race: "marathon", finishSeconds: 12600 };

describe("PaceBand", () => {
  it("is empty without a plan", () => {
    expect(renderToStaticMarkup(<PaceBand view={planView(DEFAULT_STATE)} />)).toBe('<div aria-hidden="true" class="paceband"></div>');
  });

  it("prints the race, goal, pacing, every row and the checkpoints with halfway marked", () => {
    const html = renderToStaticMarkup(<PaceBand strategyName="Steady pace" view={planView(MARATHON)} />);
    expect(html).toContain('<div aria-hidden="true" class="paceband"><div class="band"><p class="band-title">Marathon</p><p>Goal 3:30:00</p><p>Steady pace</p>');
    expect(html.match(/<tr><td>/g)).toHaveLength(27);
    expect(html.match(/<tr class="cp">/g)).toHaveLength(9);
    expect(html).toContain("<td>Half marathon (halfway)</td>");
    expect(html).toContain("<td>0.22 mi</td>");
    expect(html).toContain("<p>dpacer.app</p>");
  });

  it("marks the easy first mile", () => {
    const html = renderToStaticMarkup(<PaceBand view={planView({ ...MARATHON, warmUpEnabled: true })} />);
    expect(html).toContain("<td>1 easy</td>");
    expect(html).toContain(", easy first mile</p>");
  });

  it("shows the finish for a plan set by hand, and halves for a one-mile race", () => {
    const manual = renderToStaticMarkup(<PaceBand view={planView({ ...MARATHON, planMode: "manual", manualPaces: [] })} />);
    expect(manual).toMatch(/<p>Finish [\d:]+<\/p><p>Custom<\/p>/);
    const halves = renderToStaticMarkup(
      <PaceBand view={planView({ ...PICKED, race: "custom", customDistance: 1.005, finishSeconds: 480, strategy: "negative" })} />,
    );
    expect(halves).toContain("<td>1st half</td>");
    expect(halves).toContain("<td>2nd half</td>");
  });

  it("prints elapsed times as h:mm:ss for a race of an hour or more and m:ss under an hour", () => {
    const long = renderToStaticMarkup(<PaceBand view={planView(MARATHON)} />);
    expect(long).toMatch(/<tr><td>1<\/td><td>8:01<\/td><td>0:08:01<\/td><\/tr>/);
    const short = renderToStaticMarkup(<PaceBand view={planView({ ...PICKED, race: "10k", finishSeconds: 3000 })} />);
    expect(short).toMatch(/<td>50:00<\/td><\/tr>/);
    expect(short).not.toContain("0:50:00");
  });
});
