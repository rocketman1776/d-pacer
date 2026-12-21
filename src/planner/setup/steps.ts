// The sentence's steps, one panel open at a time (DPA-10). No React, no DOM: tested in steps.test.ts.

/** The panels under the sentence, in the order a new plan fills them in. */
export type Step = "distance" | "mode" | "time" | "pace";
export const STEPS: readonly Step[] = ["distance", "mode", "time", "pace"];

/** Which steps already have an answer. */
export type StepsDone = Record<Step, boolean>;

/**
 * The step to open next: the first one after `after` that has no answer yet, or the first unset one when
 * `after` is null (a fresh visit, a link, a saved run, a reload). Null when every later step is set: editing
 * a word never sends the runner back to an earlier one.
 */
export function nextStep(done: StepsDone, after: Step | null): Step | null {
  const from = after === null ? 0 : STEPS.indexOf(after) + 1;
  return STEPS.slice(from).find((step) => !done[step]) ?? null;
}

/** What the polite live region says when the page moves the runner on to a step. */
export const NEXT_MESSAGE: Record<Step, string> = {
  distance: "Next: pick a distance",
  mode: "Next: pick a finishing type",
  time: "Next: set your goal time",
  pace: "Next: pick a pacing",
};
