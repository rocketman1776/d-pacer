import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GarminLinkContext } from "../lib/garminLink";
import { DEFAULT_STATE, type PlanState } from "../lib/planState";
import { planView } from "../lib/planView";
import Plan, { type PlanProps } from "./Plan";
import { splitPacePatch } from "./plan/editPace";
import type { PlannerUi } from "./types";

/** Most plans here have a pacing and a mode (finish time / average pace) picked; DEFAULT_STATE has neither (DPA-10). */
const PICKED: PlanState = { ...DEFAULT_STATE, strategySet: true, goalTypeSet: true };

const MARATHON: PlanState = { ...PICKED, race: "marathon", finishSeconds: 12600 };

const UI: PlannerUi = { adjustOpen: false, planView: "table", showAll: false, activeRunId: "", status: "", statusUrl: "" };

function render(state: PlanState, options: { ui?: Partial<PlannerUi>; props?: Partial<PlanProps>; connected?: boolean } = {}) {
  const ui = { ...UI, ...options.ui };
  const props: PlanProps = {
    state,
    view: planView(state, ui.showAll),
    ui,
    update: () => {},
    setUi: () => {},
    signedIn: false,
    savedCount: 3,
    maxSaved: 12,
    saving: { open: false, asNew: false, name: "", error: "", busy: false },
    onOpenSave: () => {},
    onSaveName: () => {},
    onConfirmSave: () => {},
    onCancelSave: () => {},
    onUpdateRun: () => {},
    onShare: () => {},
    onPrint: () => {},
    ...options.props,
  };
  const plan = <Plan {...props} />;
  if (options.connected == null) return renderToStaticMarkup(plan);
  const link = { connected: options.connected, setConnected: () => {}, getToken: async () => "token" };
  return renderToStaticMarkup(<GarminLinkContext.Provider value={link}>{plan}</GarminLinkContext.Provider>);
}

const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
/** Clock column, top to bottom: split rows and checkpoint rows. */
const clocks = (html: string) =>
  [...html.matchAll(/class="(?:num )?clock">(?:<span class="num">)?([\d:]+)/g)].map((m) => {
    const parts = m[1].split(":").map(Number);
    return parts.reduce((total, part) => total * 60 + part, 0);
  });

describe("Plan", () => {
  it("shows the empty hint with no distance, and asks for the goal once there is one", () => {
    const none = render(DEFAULT_STATE);
    expect(none).toContain('<section aria-labelledby="plan-title" class="plan" id="plan" tabindex="-1">');
    expect(text(none)).toContain("Pick a distance and type your goal. Your plan shows up right here, no button to press.");
    expect(none).not.toContain('class="actions"');
    expect(text(render({ ...PICKED, race: "5k" }))).toContain("Type your goal time and the plan fills in.");
    expect(text(render({ ...PICKED, race: "5k", goalType: "pace" }))).toContain("Type your goal pace and the plan fills in.");
  });

  it("folds a marathon table to 10 rows, one fold line, the checkpoints and the last row", () => {
    const html = render(MARATHON);
    expect(text(html)).toContain("Miles 11 to 26 folded. Checkpoints below.");
    expect(html.match(/<tr class="split /g)).toHaveLength(11);
    expect(html).toContain('id="show-all" type="button">Show all 27 splits</button>');
    expect(html).toContain('aria-expanded="false"');
    expect(text(html)).toContain("Mile by mile");
    expect(text(html)).toContain("Marathon, 26.2 mi");
  });

  it("unfolds with Show all", () => {
    const html = render(MARATHON, { ui: { showAll: true } });
    expect(html).not.toContain('class="gap"');
    expect(html.match(/<tr class="split /g)).toHaveLength(27);
    expect(html).toContain(">Show fewer splits</button>");
  });

  it("lists checkpoint rows in elapsed order and marks the half marathon as halfway", () => {
    const html = render(MARATHON, { ui: { showAll: true } });
    const times = clocks(html);
    expect(times).toHaveLength(27 + 9);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    const names = [...html.matchAll(/<span class="cp-name">([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(names).toEqual(["5K", "10K", "15K", "20K", "Half marathon", "25K", "30K", "35K", "40K"]);
    expect(html).toContain('<span class="cp-name">Half marathon</span> <span class="tag tag-quiet">halfway</span>');
    expect(html).toMatch(/<small class="cp-at num">13\.11\u00a0mi<\/small>/);
  });

  it("marks the last 0.22 mi with a flag and 'mi to go'", () => {
    const html = render(MARATHON);
    expect(html).toMatch(/<span class="flag"><svg[^>]*>.*?<\/svg><span class="num">0\.22<\/span><\/span><small>mi to go<\/small>/);
    expect(html).toContain('aria-label="Last 0.22 mi target pace');
  });

  it("splits a one-mile race into halves", () => {
    const state: PlanState = { ...PICKED, race: "custom", customDistance: 1.005, finishSeconds: 480, strategy: "negative" };
    const html = render(state);
    expect(html).toContain('<span class="num">1</span><small class="num">0.5 mi</small>');
    expect(html).toContain('<span class="num">2</span><small class="num">0.5 mi</small>');
    expect(html).toContain('aria-label="First half target pace');
    expect(html).toContain('aria-label="Second half target pace');
  });

  it("tags the easy first mile", () => {
    const html = render({ ...MARATHON, warmUpEnabled: true });
    expect(html).toContain('<tr class="split is-warm"');
    expect(html).toContain('<span class="tag">easy</span>');
    expect(text(html)).toContain(", easy first mile");
  });

  it("signed out: Send to watch is the big tile and leads, Print pace band follows, and printing is free (DPA-10)", () => {
    const html = render(MARATHON);
    const print = html.indexOf('id="print-btn"');
    const watch = html.indexOf('id="send-watch"');
    expect(watch).toBeGreaterThan(-1);
    expect(print).toBeGreaterThan(watch);
    expect(html).toMatch(/class="btn btn-fill" data-action="watch-signin" id="send-watch"[^>]*>.*?Send to watch<\/button>/);
    expect(html).toMatch(/class="btn btn-line" data-action="print" id="print-btn"/);
    expect(text(html)).toContain("Free to print, no account needed.");
    expect(text(html)).not.toContain("Save run");
  });

  it("signed out with Clerk: Send to watch is wrapped in the sign-in opener", () => {
    const html = render(MARATHON, {
      props: { signIn: (button) => <span className="clerk-signin">{button}</span> },
    });
    expect(html).toMatch(/<span class="clerk-signin"><button class="btn btn-fill" data-action="watch-signin" id="send-watch"/);
    // No inline "Sign in to send…" prompt: the tap goes straight to sign-in.
    expect(text(html)).not.toContain("Sign in to send");
  });

  it("signed in: Send to watch is the big tile and comes first", () => {
    const html = render(MARATHON, { props: { signedIn: true }, connected: true });
    expect(html.indexOf('id="send-watch"')).toBeLessThan(html.indexOf('id="print-btn"'));
    expect(html).toMatch(/class="btn btn-fill" data-action="send-current" id="send-watch"[^>]*>.*?Send to watch<\/button>/);
    expect(html).toMatch(/class="btn btn-line" data-action="print" id="print-btn"/);
    expect(text(html)).not.toContain("Free to print");
    expect(text(html)).toContain("Save run");
  });

  it("signed in without Garmin linked points to the Garmin box", () => {
    const html = render(MARATHON, { props: { signedIn: true }, connected: false });
    expect(html).toMatch(/data-action="goto" data-target="garmin" id="send-watch"[^>]*>.*?Connect Garmin to send<\/button>/);
  });

  it("offers Update and Save as new for an open run, and the save prompt counts saved runs", () => {
    const html = render(MARATHON, {
      props: {
        signedIn: true,
        activeRunName: "Chicago Marathon",
        saving: { open: true, asNew: true, name: "Marathon", error: "", busy: false },
      },
    });
    expect(text(html)).toContain("Update Chicago Marathon");
    expect(text(html)).toContain("Save as new");
    expect(html).toContain('id="save-name" maxLength="80" value="Marathon"');
    expect(text(html)).toContain("3 of 12 saved. The oldest drops off past 12.");
  });

  it("shows the status and the copy-link field", () => {
    const html = render(MARATHON, { ui: { status: "Copy this link to share your plan:", statusUrl: "https://dpacer.app/?r=1" } });
    expect(html).toContain('Copy this link to share your plan: <input aria-label="Share link" class="url" readOnly="" value="https://dpacer.app/?r=1"/>');
  });

  it("splits by hand: a pace field per row, Reset to goal pace and the gap to the goal", () => {
    const state: PlanState = { ...MARATHON, planMode: "manual", manualPaces: Array.from({ length: 27 }, () => 480) };
    const html = render(state);
    expect(html).toContain('id="mp-0"');
    expect(html).toContain('<label class="sr-only" for="mp-0">Mile 1 target pace</label>');
    expect(text(html)).toContain("Reset to goal pace");
    expect(text(html)).toContain("Back to a generated plan");
    expect(html).toContain('<span class="th-unit">vs goal</span>');
    expect(text(html)).toContain("Estimated finish");
    expect(html).toContain("<dt>Pacing</dt><dd>Custom</dd>");
  });

  it("shows bars as one Tab stop with labelled buttons, and checkpoints as flags on them, not a list", () => {
    const html = render(MARATHON, { ui: { planView: "bars" } });
    expect(html.match(/class="bar[ "]/g)).toHaveLength(27);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Mile 1, 8:01 per mile, on goal pace, elapsed 0:08:01"');
    expect(html).toContain('aria-label="Mile by mile bars. Flags mark checkpoints. Use the arrow keys to move between miles." class="bars"');
    expect(html).toContain('id="bar-pace"');
    expect(text(html)).toContain("Change this pace to switch to splits set by hand.");
    expect(html).not.toContain('class="cps');
    expect(html.match(/class="bar-flag"/g)).toHaveLength(9);
  });
});

describe("splitPacePatch", () => {
  it("turns splits by hand on from a generated plan, starting from the plan on screen", () => {
    const view = planView(MARATHON);
    const patch = splitPacePatch(MARATHON, view.rows.length, 2, 450);
    expect(patch.planMode).toBe("manual");
    expect(patch.manualPaces).toHaveLength(27);
    expect(patch.manualPaces![2]).toBe(450);
    expect(patch.manualPaces![0]).toBe(Math.round(view.rows[0].pace));
  });

  it("keeps the other paces in a manual plan", () => {
    const state: PlanState = { ...MARATHON, planMode: "manual", manualPaces: [500, null, 470] };
    const patch = splitPacePatch(state, 27, 1, 455);
    expect(patch).toEqual({ manualPaces: [500, 455, 470, ...Array(24).fill(null)] });
  });
});

describe("Plan with no pacing picked (DPA-10)", () => {
  it("waits, asking for a pacing once the goal is there, and for both before", () => {
    const goal = render({ ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600 });
    expect(text(goal)).toContain("Pick a pacing and the plan fills in.");
    expect(goal).not.toContain('class="actions"');
    expect(text(render({ ...DEFAULT_STATE, race: "5k" }))).toContain("Type your goal time and pick a pacing. The plan fills in.");
    expect(text(render({ ...DEFAULT_STATE, race: "5k", goalType: "pace" }))).toContain("Type your goal pace and pick a pacing. The plan fills in.");
  });
});
