import { useEffect, useState } from "react";
import type { PlanState } from "../../lib/planState";
import { reducedMotion } from "./Tuner";

export interface GoalModesProps {
  goalType: PlanState["goalType"];
  /** A mode has been chosen; until then neither tile is pressed and the sentence says "finishing". */
  chosen: boolean;
  /** The runner has tapped the mode word or the time this visit: until then the tiles are not on the page at all. */
  shown: boolean;
  /** No distance (a custom distance cleared after they appeared): the tiles stay, dimmed and off. */
  disabled: boolean;
  /** The same switch as tapping "in" or "at" in the sentence; with no mode chosen, it chooses one. */
  onMode: (goalType: PlanState["goalType"]) => void;
}

/** How long the space takes to open and the tiles to wipe in: the One line timing. Closing is quicker, as the ruler's is. */
const OPEN_MS = 420;
const CLOSE_MS = 200;

/**
 * Average pace / Total time, under the sentence (DPA-10): the finishing step. They open after a distance is picked
 * with no finishing type yet, or when the mode word ("finishing", "in" or "at") is tapped, and close once one is
 * picked (the pressed one too) or another word is tapped. Opening, their space opens and they wipe in; closing,
 * it folds away (both instant with reduced motion). Only what is below them moves.
 */
export default function GoalModes({ goalType, chosen, shown, disabled, onMode }: GoalModesProps) {
  const on = (mode: PlanState["goalType"]) => !disabled && chosen && goalType === mode;
  const [opening, setOpening] = useState(false);
  const [closing, setClosing] = useState(false);
  const [wasShown, setWasShown] = useState(shown);
  // Set during render, so the class lands in the same commit as the change.
  if (shown !== wasShown) {
    setWasShown(shown);
    setOpening(shown && !reducedMotion());
    setClosing(!shown && !reducedMotion());
  }

  useEffect(() => {
    if (!opening) return;
    const timer = window.setTimeout(() => setOpening(false), OPEN_MS + 80);
    return () => window.clearTimeout(timer);
  }, [opening]);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => setClosing(false), CLOSE_MS + 40);
    return () => window.clearTimeout(timer);
  }, [closing]);

  if (!shown && !closing) return null;
  return (
    // Folding away, the tiles can't be tapped or focused.
    <div className={`goal-modes-slot${opening ? " is-opening" : ""}${closing ? " is-closing" : ""}`} inert={!shown}>
      <div className="goal-modes-clip">
        <div
          className="tuner-modes"
          id="goal-modes"
          role="group"
          aria-label={chosen ? "Set the goal as" : "Finishing: pick Average pace or Total time"}
        >
          {/* Average pace first, Total time second (DPA-10): DOM, Tab and reading order match what's seen. */}
          <button
            className="tuner-mode"
            id="mode-pace"
            type="button"
            disabled={disabled}
            aria-pressed={on("pace")}
            onClick={() => onMode("pace")}
          >
            Average pace
          </button>
          <button
            className="tuner-mode"
            id="mode-finish"
            type="button"
            disabled={disabled}
            aria-pressed={on("finish")}
            onClick={() => onMode("finish")}
          >
            Total time
          </button>
        </div>
      </div>
    </div>
  );
}
