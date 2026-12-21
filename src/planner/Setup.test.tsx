import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, type PlanState } from "../lib/planState";
import { planView } from "../lib/planView";
import Setup, { type StartOverProps } from "./Setup";
import GoalModes, { type GoalModesProps } from "./setup/GoalModes";
import type { PlannerUi } from "./types";

/** Most plans here have a pacing and a mode (finish time / average pace) picked; DEFAULT_STATE has neither (DPA-10). */
const PICKED: PlanState = { ...DEFAULT_STATE, strategySet: true, goalTypeSet: true };

const UI: PlannerUi = { adjustOpen: false, planView: "table", showAll: false, activeRunId: "", status: "", statusUrl: "" };
const NO_UNDO: StartOverProps = {
  canStartOver: true,
  onStartOver: () => {},
  undo: false,
  onUndo: () => {},
  onUndoHold: () => {},
  announce: "",
};

const MARATHON: PlanState = { ...PICKED, race: "marathon", unit: "mi", goalType: "finish", finishSeconds: 12600 };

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
    // The grey distance word asks for it; the readout stays empty (DPA-10).
    expect(html).toContain('<div class="readout" id="readout" aria-live="polite"></div>');
    expect(tag(html, "goal")).toContain("disabled");
    expect(tag(html, "w-mode")).toContain("disabled");
    expect(html).toContain('class="goal-wrap is-empty is-disabled"');
  });

  it("shows a grey distance word and opens the picker", () => {
    expect(tag(html, "w-distance")).toContain('class="word is-empty is-open"');
    expect(tag(html, "w-distance")).toContain('aria-label="distance: pick one"');
    expect(tag(html, "distance-panel")).not.toContain("hidden");
    expect(sentence(html)).toBe("I'm running a distance finishing , with a pacing.");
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
    expect(sentence(html)).toBe("I'm running a marathon at 8:01/km, at a steady pace.");
    expect(html).toContain("Goal average pace per km, 8:01</label>");
    expect(html).toContain('<span class="ro-label">Estimated finish</span>');
  });

  it("uses an for a custom 8-mile race", () => {
    const html = render({ ...PICKED, race: "custom", customDistance: 8, customUnit: "mi", finishSeconds: 3600 });
    expect(sentence(html)).toBe("I'm running an 8-mile race in 1:00:00, at a steady pace.");
  });

  it("asks for a goal when the time is empty", () => {
    const html = render({ ...PICKED, race: "5k" });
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
    const html = render({ ...PICKED, unit: "km", customUnit: "km" });
    expect(chipLengths(html)).toEqual(["5 km", "10 km", "21.1 km", "42.2 km"]);
  });

  it("marks the race picked and offers the Other distance", () => {
    const html = render({ ...PICKED, race: "custom", customDistance: 1.005, customUnit: "km", unit: "km" });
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

describe("Setup: one step open at a time, the first unset one on load (DPA-10)", () => {
  const open = (html: string) => ({
    distance: !tag(html, "distance-panel").includes("hidden"),
    mode: html.includes('id="goal-modes"'),
    time: !tag(html, "tuner").includes("hidden"),
  });

  it("opens only the distance tiles on a fresh visit", () => {
    expect(open(render({ ...DEFAULT_STATE }))).toEqual({ distance: true, mode: false, time: false });
    expect(render({ ...DEFAULT_STATE })).not.toContain("Pick a distance first");
  });

  it("opens the finishing tiles when a distance has no finishing type yet", () => {
    const html = render({ ...PICKED, race: "marathon", goalTypeSet: false, finishSeconds: 0 });
    expect(open(html)).toEqual({ distance: false, mode: true, time: false });
    expect(tag(html, "w-mode")).toContain('class="word word-mode is-empty is-open"');
    expect(tag(html, "w-mode")).toContain('aria-expanded="true"');
  });

  it("opens the ruler when the goal time is the first thing missing", () => {
    for (const state of [{ ...MARATHON, finishSeconds: 0 }, { ...MARATHON, goalType: "pace" as const, targetPace: 0 }]) {
      expect(open(render(state))).toEqual({ distance: false, mode: false, time: true });
    }
  });

  it("opens none of these when only the pacing is missing (Adjust opens) or nothing is", () => {
    for (const state of [MARATHON, { ...MARATHON, strategySet: false }, { ...MARATHON, goalType: "pace" as const, targetPace: 481 }]) {
      expect(open(render(state))).toEqual({ distance: false, mode: false, time: false });
      expect(tag(render(state), "w-mode")).toContain('aria-expanded="false"');
    }
  });

  it("has a polite line for the next step, empty until the page moves the runner on", () => {
    expect(render(MARATHON)).toContain('<p class="sr-only" id="sr-next" role="status" aria-live="polite"></p>');
  });
});

describe("GoalModes", () => {
  const modes = (props: Partial<GoalModesProps> = {}) =>
    renderToStaticMarkup(<GoalModes goalType="finish" chosen shown disabled={false} onMode={() => {}} {...props} />);

  it("renders nothing while not shown", () => {
    expect(modes({ shown: false })).toBe("");
  });

  it("shows one labelled group in its opening slot, pressing the goal's mode", () => {
    const html = modes();
    expect(html).toMatch(
      /^<div class="goal-modes-slot"><div class="goal-modes-clip"><div class="tuner-modes" id="goal-modes" role="group" aria-label="Set the goal as">/,
    );
    expect(html).toMatch(/>Average pace<\/button>.*>Total time<\/button>/);
    expect(tag(html, "mode-finish")).toContain('aria-pressed="true"');
    expect(tag(html, "mode-pace")).toContain('aria-pressed="false"');
    const pace = modes({ goalType: "pace" });
    expect(tag(pace, "mode-finish")).toContain('aria-pressed="false"');
    expect(tag(pace, "mode-pace")).toContain('aria-pressed="true"');
  });

  it("dims and turns off both tiles if the distance goes away after they appeared", () => {
    const html = modes({ disabled: true });
    for (const id of ["mode-finish", "mode-pace"]) {
      expect(tag(html, id)).toContain('disabled=""');
      expect(tag(html, id)).toContain('aria-pressed="false"');
    }
    expect(html).not.toContain("aria-describedby");
  });
});

describe("planner.css: the Total time / Average pace tiles (DPA-10 fix 1)", () => {
  const css = readFileSync(new URL("./planner.css", import.meta.url), "utf8");

  it("tints only the unpressed tile on hover, and only on devices that hover", () => {
    const hovers = css.match(/[^\n{}]*\.tuner-mode[^\n{}]*:hover[^{]*\{/g) ?? [];
    expect(hovers).toEqual(['  .ol .tuner-mode[aria-pressed="false"]:not(:disabled):hover {']);
    const at = css.indexOf(hovers[0] ?? "");
    expect(css.lastIndexOf("@media (hover: hover) {", at)).toBeGreaterThan(css.lastIndexOf("}\n}", at));
  });
});

describe("Setup with no pacing picked (DPA-10)", () => {
  it("shows a grey pacing placeholder that says none is picked", () => {
    const html = render({ ...DEFAULT_STATE, race: "marathon", finishSeconds: 12600, goalTypeSet: true });
    expect(sentence(html)).toBe("I'm running a marathon in 3:30:00, with a pacing.");
    expect(tag(html, "w-pace")).toContain('class="word is-empty"');
    expect(tag(html, "w-pace")).toContain('aria-label="pacing: none picked yet, pick one"');
  });

  it("names the picked pacing as before", () => {
    const html = render(MARATHON);
    expect(sentence(html)).toBe("I'm running a marathon in 3:30:00, at a steady pace.");
    expect(tag(html, "w-pace")).toContain('aria-label="steady pace: adjust pacing"');
  });
});

describe("Setup: the mode word (DPA-10)", () => {
  it('shows a grey "finishing" with no mode chosen, saying what to pick', () => {
    const html = render({ ...PICKED, race: "marathon", goalTypeSet: false });
    expect(sentence(html)).toBe("I'm running a marathon finishing , at a steady pace.");
    // Its tiles are the open step, so the word carries the bold "your turn" cue.
    expect(tag(html, "w-mode")).toContain('class="word word-mode is-empty is-open"');
    expect(tag(html, "w-mode")).toContain('aria-label="finishing: pick average pace or total time"');
    expect(tag(html, "w-mode")).not.toContain("disabled");
  });

  it('says "in" a finish time and "at" a pace, and opens the tiles to change it', () => {
    expect(tag(render(MARATHON), "w-mode")).toContain('aria-label="in: change to average pace or total time"');
    expect(tag(render(MARATHON), "w-mode")).toContain('aria-controls="goal-modes"');
    const pace = render({ ...MARATHON, goalType: "pace", targetPace: 481 });
    expect(tag(pace, "w-mode")).toContain('aria-label="at: change to average pace or total time"');
    expect(tag(pace, "w-mode")).toContain('class="word word-mode"');
  });
});

describe("GoalModes with no mode chosen (DPA-10)", () => {
  it("presses neither tile", () => {
    const html = renderToStaticMarkup(<GoalModes goalType="finish" chosen={false} shown disabled={false} onMode={() => {}} />);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
  });
  it("puts Average pace first and Total time second, in DOM (so Tab and reading) order", () => {
    const html = renderToStaticMarkup(<GoalModes goalType="finish" chosen={false} shown disabled={false} onMode={() => {}} />);
    expect([...html.matchAll(/id="(mode-[a-z]+)"[^>]*>([^<]+)</g)].map((m) => `${m[1]}:${m[2]}`)).toEqual([
      "mode-pace:Average pace",
      "mode-finish:Total time",
    ]);
  });
  it("names the group as the runner's turn to pick the finishing type", () => {
    const html = renderToStaticMarkup(<GoalModes goalType="finish" chosen={false} shown disabled={false} onMode={() => {}} />);
    expect(html).toContain('aria-label="Finishing: pick Average pace or Total time"');
  });
});

describe("planner.css: one underline for the sentence (DPA-10)", () => {
  const css = readFileSync(new URL("./planner.css", import.meta.url), "utf8");
  it("sizes words, placeholders and the goal from the same tokens, with placeholders thin even when open", () => {
    expect(css).toContain("--ul: 0.085em; --ul-bold: 0.16em; --ul-gap: 0.16em;");
    expect(css).toMatch(/\.ol \.word:disabled, \.ol \.word\.is-empty \{[^}]*text-decoration-thickness: var\(--ul\);/);
    // The goal's line is the words' token in the goal's own (1.62x) em, rounded as browsers round a word's line.
    expect(css).toContain("--ul-goal: round(nearest, calc(var(--ul) / 1.62), 1px);");
    expect(css).toContain("--ul-goal-bold: round(nearest, calc(var(--ul-bold) / 1.62), 1px);");
    expect(css).toContain("box-shadow: inset 0 calc(-1 * var(--ul-goal)) 0 var(--ul-goal-color);");
    expect(css.match(/text-decoration-thickness: 0\.\d+em/g)).toBeNull();
  });
  it("draws every line solid and unbroken, grey until set", () => {
    expect(css).not.toMatch(/text-decoration-style: dashed|border-bottom-style: dashed|border-style: dashed/);
    expect(css).not.toMatch(/\.ol \.goal[^{]*\{[^}]*border-bottom/);
    expect(css).toMatch(/\.ol \.word \{[^}]*text-decoration-skip-ink: none;/);
    expect(css).toContain(".ol .goal-wrap.is-empty .goal { --ul-goal-color: var(--ul-empty); }");
  });
  it("cues \"finishing\" while its tiles wait by colour only, at the normal thickness", () => {
    expect(css).toContain(
      ".ol .word-mode.is-empty.is-open { text-decoration-color: var(--ul-color); text-decoration-thickness: var(--ul); }",
    );
  });
});

describe("the default pace reads as the default time (DPA-10)", () => {
  it.each([
    ["5k", "mi", 579, "30:00"],
    ["10k", "km", 360, "1:00:00"],
    ["half", "km", 341, "2:00:00"],
    ["marathon", "mi", 584, "4:15:00"],
  ] as const)("%s in %s at the suggested pace estimates %s", (race, unit, targetPace, time) => {
    const html = render({ ...DEFAULT_STATE, race, unit, goalType: "pace", goalTypeSet: true, targetPace, finishSeconds: 0 });
    expect(html).toMatch(new RegExp(`Estimated finish</span> <strong class="ro-num num">${time}</strong>`));
  });
});
