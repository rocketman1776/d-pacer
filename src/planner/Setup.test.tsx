import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "../lib/planState";
import { planView } from "../lib/planView";
import Setup, { type StartOverProps } from "./Setup";
import type { PlannerUi } from "./types";

const UI: PlannerUi = { adjustOpen: false, planView: "table", showAll: false, activeRunId: "", status: "", statusUrl: "" };
const NO_UNDO: StartOverProps = {
  canStartOver: true,
  onStartOver: () => {},
  undo: false,
  onUndo: () => {},
  onUndoHold: () => {},
  announce: "",
};

const MARATHON: PlanState = { ...DEFAULT_STATE, race: "marathon", unit: "mi", goalType: "finish", finishSeconds: 12600 };

function render(state: PlanState, extra: { ui?: Partial<PlannerUi>; startOver?: Partial<StartOverProps> } = {}) {
  return renderToStaticMarkup(
    <Setup
      state={state}
      view={planView(state)}
      ui={{ ...UI, ...extra.ui }}
      update={() => {}}
      setUi={() => {}}
      startOver={{ ...NO_UNDO, ...extra.startOver }}
    />,
  );
}

/** The sentence as a runner reads it: tags dropped, the goal field's value put in its place. */
function sentence(html: string) {
  const p = html.match(/<p class="sentence" id="sentence">([\s\S]*?)<\/p>/)![1];
  return p
    .replace(/<label[\s\S]*?<\/label>/, "")
    .replace(/<input[^>]*value="([^"]*)"[^>]*\/>/, "$1")
    .replace(/<span id="warm-tail" hidden="">[\s\S]*?<\/button>\.<\/span><\/span>/, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");
}

/** One element's opening tag, by id. */
const tag = (html: string, id: string) => html.match(new RegExp(`<[a-z]+[^>]*id="${id}"[^>]*>`))?.[0] ?? "";

/** The chips' second lines ("26.2 mi"). */
const chipLengths = (html: string) =>
  [...html.matchAll(/<span class="chip-len num">([^<]*(?:<!-- -->[^<]*)*)<\/span>/g)].map((m) => m[1].replace(/<!-- -->/g, ""));

describe("Setup with no distance yet", () => {
  const html = render({ ...DEFAULT_STATE }, { startOver: { canStartOver: false } });

  it("asks for a distance first and disables the goal", () => {
    expect(html).toContain('<p class="hint">Pick a distance first.</p>');
    expect(tag(html, "goal")).toContain("disabled");
    expect(tag(html, "w-mode")).toContain("disabled");
    expect(html).toContain('class="goal-wrap is-empty is-disabled"');
  });

  it("shows a dashed distance word and opens the picker", () => {
    expect(tag(html, "w-distance")).toContain('class="word is-empty is-open"');
    expect(tag(html, "w-distance")).toContain('aria-label="distance: pick one"');
    expect(tag(html, "distance-panel")).not.toContain("hidden");
    expect(sentence(html)).toBe("I'm running a distance in , at a steady pace.");
  });

  it("hides Start over, out of the tab order, when there is nothing to clear", () => {
    const button = tag(html, "start-over");
    expect(button).toContain('class="link start-over is-off"');
    expect(button).toContain('tabindex="-1"');
    expect(button).toContain('aria-hidden="true"');
  });
});

describe("the sentence", () => {
  it("reads a marathon goal with steady pacing", () => {
    const html = render(MARATHON);
    expect(sentence(html)).toBe("I'm running a marathon in 3:30:00, at a steady pace.");
    expect(tag(html, "w-pace")).toContain('aria-label="steady pace: adjust pacing"');
    expect(tag(html, "w-pace")).toContain('aria-controls="adjust"');
    expect(tag(html, "w-pace")).toContain('aria-expanded="false"');
    expect(tag(html, "distance-panel")).toContain("hidden");
    expect(html).toContain("Goal finish time, 3:30:00</label>");
  });

  it.each([
    ["positive", "with a fast start, easing off"],
    ["negative", "and I'll finish faster"],
    ["progression", "and I'll speed up in steps"],
  ] as const)("names the %s strategy", (strategy, words) => {
    expect(sentence(render({ ...MARATHON, strategy }))).toBe(`I'm running a marathon in 3:30:00, ${words}.`);
  });

  it("says splits by hand in manual mode", () => {
    const html = render({ ...MARATHON, planMode: "manual", strategy: "negative" });
    expect(sentence(html)).toBe("I'm running a marathon in 3:30:00, with splits set by hand.");
  });

  it("adds the easy first mile when the warm-up is on", () => {
    const html = render({ ...MARATHON, warmUpEnabled: true }, { ui: { adjustOpen: true } });
    expect(tag(html, "warm-tail")).not.toContain("hidden");
    expect(html).toMatch(
      /,<\/span><span id="warm-tail"> after an <span class="stick"><button class="word word-sm" id="w-warm"[^>]*aria-expanded="true"[^>]*>easy first mile<\/button>\.<\/span><\/span>/,
    );
    expect(tag(html, "w-pace")).toContain('class="word is-open"');
  });

  it("keeps the punctuation after the pacing words on their line (DPA-8)", () => {
    // Warm-up off: the full stop sits with the pacing word; on: its comma does, and the stop sits with the tail.
    expect(render(MARATHON)).toMatch(/<span class="stick"><button[^>]*id="w-pace"[^>]*>[^<]*<\/button>\.<\/span>/);
    const warm = render({ ...MARATHON, warmUpEnabled: true });
    expect(warm).toMatch(/<span class="stick"><button[^>]*id="w-pace"[^>]*>[^<]*<\/button>,<\/span>/);
    expect(warm).toMatch(/<span class="stick"><button[^>]*id="w-warm"[^>]*>[^<]*<\/button>\.<\/span>/);
    expect(sentence(warm)).toBe("I'm running a marathon in 3:30:00, at a steady pace, after an easy first mile.");
    expect(sentence(render({ ...MARATHON, planMode: "manual" }))).toBe("I'm running a marathon in 3:30:00, with splits set by hand.");
  });

  it("hides the warm-up tail when it is off", () => {
    expect(tag(render(MARATHON), "warm-tail")).toContain("hidden");
  });

  it("reads a pace goal with its unit", () => {
    const html = render({ ...MARATHON, goalType: "pace", targetPace: 481, unit: "km", customUnit: "km" });
    expect(sentence(html)).toBe("I'm running a marathon averaging 8:01/km, at a steady pace.");
    expect(html).toContain("Goal average pace per km, 8:01</label>");
    expect(html).toContain('<span class="ro-label">Estimated finish</span>');
  });

  it("uses an for a custom 8-mile race", () => {
    const html = render({ ...DEFAULT_STATE, race: "custom", customDistance: 8, customUnit: "mi", finishSeconds: 3600 });
    expect(sentence(html)).toBe("I'm running an 8-mile race in 1:00:00, at a steady pace.");
  });

  it("asks for a goal when the time is empty", () => {
    const html = render({ ...DEFAULT_STATE, race: "5k" });
    expect(html).toContain("Type a goal finish time, like 3:30:00 or 330, or tap it to drag.");
    expect(tag(html, "goal")).not.toContain("disabled");
  });

  it("shows the average needed for a finish time", () => {
    const html = render(MARATHON);
    expect(html).toMatch(/Average needed<\/span> <strong class="ro-num num">8:01<span class="ro-unit">\/mi<\/span>/);
  });
});

describe("the distance picker", () => {
  it("shows each preset's length in miles", () => {
    const html = render({ ...DEFAULT_STATE });
    expect(chipLengths(html)).toEqual(["3.1 mi", "6.2 mi", "13.1 mi", "26.2 mi"]);
    expect(html).toContain('<span class="chip-name">Other</span><span class="chip-len">1 to 200</span>');
  });

  it("shows each preset's length in km", () => {
    const html = render({ ...DEFAULT_STATE, unit: "km", customUnit: "km" });
    expect(chipLengths(html)).toEqual(["5 km", "10 km", "21.1 km", "42.2 km"]);
  });

  it("marks the race picked and offers the Other distance", () => {
    const html = render({ ...DEFAULT_STATE, race: "custom", customDistance: 1.005, customUnit: "km", unit: "km" });
    expect(html).toContain(
      '<button class="chip is-on" type="button" aria-pressed="true"><span class="chip-name">Other</span>',
    );
    expect(tag(html, "custom-distance")).toContain('value="1.005"');
    expect(html).toContain("Decimals are fine.");
    expect(html).toMatch(/<button type="button" aria-pressed="true">km<\/button>/);
  });
});

describe("Start over and Undo", () => {
  it("offers Start over when there is a plan", () => {
    const button = tag(render(MARATHON), "start-over");
    expect(button).toContain('class="link start-over"');
    expect(button).toContain('tabindex="0"');
    expect(button).toContain('aria-hidden="false"');
  });

  it("shows Plan cleared with Undo in the hint's place", () => {
    const html = render(
      { ...DEFAULT_STATE },
      { startOver: { undo: true, canStartOver: false, announce: "Plan cleared. Undo is just under the sentence." } },
    );
    expect(html).toContain('<div class="how-row has-undo">');
    expect(html).toContain(
      '<span>Plan cleared.</span> <button class="link" type="button" aria-label="Undo start over">Undo</button>',
    );
    expect(html).toContain(
      'id="sr-status" role="status" aria-live="polite">Plan cleared. Undo is just under the sentence.</p>',
    );
  });

  it("leaves the Undo box empty otherwise", () => {
    expect(render(MARATHON)).toContain('<p class="undo" id="undo"></p>');
  });
});
