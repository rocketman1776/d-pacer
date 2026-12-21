// The small rules for Planner's screen state. No React, no DOM: tested in uiState.test.ts.
import type { PlannerUi } from "./types";

/**
 * A screen-state change. Opening Adjust this way is the runner's own doing, so Adjust takes focus
 * (its pressed pacing), unless the patch says otherwise.
 */
export function patchUi(current: PlannerUi, patch: Partial<PlannerUi>): PlannerUi {
  const next = { ...current, ...patch };
  if (patch.adjustOpen && patch.adjustQuiet === undefined) next.adjustQuiet = false;
  return next;
}

/**
 * Undo after Start over puts the screen back as it was. Adjust reopens if it was open, but quietly:
 * focus goes to Start over, as in the mock, not into Adjust.
 */
export function restoreUi(current: PlannerUi, saved: Pick<PlannerUi, "activeRunId" | "adjustOpen" | "planView" | "showAll">): PlannerUi {
  return { ...current, ...saved, adjustQuiet: saved.adjustOpen, status: "", statusUrl: "" };
}

/** Whether Adjust, which was `wasOpen`, should move focus into itself now. */
export function adjustTakesFocus(wasOpen: boolean, ui: Pick<PlannerUi, "adjustOpen" | "adjustQuiet">) {
  return ui.adjustOpen && !wasOpen && !ui.adjustQuiet;
}

/**
 * When this changes, Adjust drops a warm-up pace still being typed, with its error (a typo or a refused
 * pace): it lives only while Adjust is open, for the warm-up the plan shows. So closing Adjust (Done,
 * Escape, a click outside, Start over), turning the easy first unit off, or a goal or unit change all
 * show the pace the plan uses again on the next look.
 */
export function warmDraftKey(
  adjustOpen: boolean,
  warmUpEnabled: boolean,
  shownSeconds: number | undefined,
  unit: string,
) {
  return `${adjustOpen}|${warmUpEnabled}|${shownSeconds ?? ""}|${unit}`;
}
