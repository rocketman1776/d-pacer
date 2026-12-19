import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GarminLinkContext } from "../lib/garminLink";
import { DEFAULT_STATE } from "../lib/planState";
import { savedRunPreview, type SavedWorkout } from "../lib/workouts";
import MyRuns from "./MyRuns";

const RUNS: SavedWorkout[] = [
  { id: "r1", name: "Chicago Marathon", savedAt: 1, state: { ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600, strategy: "negative" } },
  { id: "r2", name: "Turkey Trot", savedAt: 2, state: { ...DEFAULT_STATE, race: "5k", finishSeconds: 1500 } },
];

function render(workouts: SavedWorkout[], activeId = "", connected = false) {
  const list = (
    <MyRuns
      activeId={activeId}
      garmin={<div className="garmin" id="garmin" />}
      maxSaved={12}
      onEdit={() => {}}
      onOpen={() => {}}
      onUpdate={async () => {}}
      workouts={workouts}
    />
  );
  return renderToStaticMarkup(
    connected ? (
      <GarminLinkContext.Provider value={{ connected: true, setConnected: () => {}, getToken: async () => null }}>
        {list}
      </GarminLinkContext.Provider>
    ) : (
      list
    ),
  );
}

describe("MyRuns", () => {
  it("renders the mock's section with the count", () => {
    const html = render(RUNS);
    expect(html).toMatch(/^<section aria-labelledby="runs-title" class="runs" id="my-runs" tabindex="-1">/);
    expect(html).toContain('<h2 id="runs-title">My runs</h2>');
    expect(html).toContain('<span class="fine num">2 of 12 saved</span>');
  });

  it("lists each run with its preview and a menu", () => {
    const html = render(RUNS);
    expect(html.match(/<li class="run/g)).toHaveLength(2);
    for (const run of RUNS) {
      const p = savedRunPreview(run.state);
      expect(html).toContain(`<strong class="run-name">${run.name}</strong>`);
      expect(html).toContain(
        `<span class="run-meta"><span>${p.distance}</span><span>${p.strategy}</span><span class="num">${p.averagePace}</span><span class="num">${p.totalTime}</span></span>`,
      );
      expect(html).toContain(`aria-label="More for ${run.name}"`);
      expect(html).toMatch(new RegExp(`<div class="menu run-menu" hidden="" id="menu-${run.id}">`));
    }
    expect(html).toContain("<span>Marathon</span>");
  });

  it("highlights the open run", () => {
    const html = render(RUNS, "r2");
    expect(html).toContain('<li class="run" data-saved-run="r1">');
    expect(html).toContain('<li class="run is-active" data-saved-run="r2">');
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="true" class="run-open"[^>]*><strong class="run-name">Turkey Trot/);
  });

  it("shows the how-to and the Garmin box after the list", () => {
    const html = render(RUNS);
    expect(html).toMatch(/<p class="howto"><strong>Start it on the watch.<\/strong>.*<div class="garmin" id="garmin"><\/div><\/section>$/);
  });

  it("offers Send to Garmin per run only when Garmin is connected", () => {
    expect(render(RUNS)).not.toContain("Send to Garmin");
    const html = render(RUNS, "", true);
    expect(html.match(/<div class="run-send">/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Send to Garmin: Turkey Trot"');
  });

  it("says how to save a run when there are none", () => {
    const html = render([]);
    expect(html).toContain('<p class="fine">Save a run and it shows up here.</p>');
    expect(html).not.toContain("howto");
    expect(html).toContain('id="garmin"');
  });
});
