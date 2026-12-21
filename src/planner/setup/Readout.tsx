import type { GoalParse } from "../../lib/goalInput";
import { formatTime } from "../../lib/pace";
import type { PlanView } from "../../lib/planView";
import { fp, goalTime } from "./words";

export interface ReadoutProps {
  view: PlanView;
  goalType: "finish" | "pace";
  /** What the goal field holds right now, typed or synced from the plan. */
  goalText: string;
  parse: GoalParse | null;
  /** While the ruler is dragged the readout stops announcing every step. */
  quiet: boolean;
}

/** The figure under the sentence: "Average needed" or "Estimated finish", plus hints, errors and warnings. */
export default function Readout({ view, goalType, goalText, parse, quiet }: ReadoutProps) {
  const pace = goalType === "pace";
  const longRace = Math.max(view.finalTime || 0, view.goalSeconds || 0) >= 3600;
  const error = parse && "error" in parse ? parse.error : "";
  const typed = goalText.trim();
  const shown = parse && !("error" in parse) ? (pace ? fp(parse.seconds) : goalTime(parse.seconds)) : "";
  const dup = view.hasPlan ? " is-dup" : "";

  return (
    <div className="readout" id="readout" aria-live={quiet ? "off" : "polite"}>
      {/* No distance: nothing here; the dashed distance word asks for one, and an empty readout takes no space. */}
      {!view.hasDistance ? null : !goalText ? (
        <p className="hint">
          {pace
            ? "Type a goal pace, like 8:01 or 801, or tap it to drag."
            : "Type a goal finish time, like 3:30:00 or 330, or tap it to drag."}
        </p>
      ) : error ? (
        <p className="hint is-error">{error}</p>
      ) : parse && !("error" in parse) ? (
        <>
          {pace ? (
            <p className={`ro-fig${dup}`}>
              <span className="ro-label">Estimated finish</span>{" "}
              <strong className="ro-num num">{formatTime(view.goalSeconds, longRace)}</strong>
            </p>
          ) : (
            <p className={`ro-fig${dup}`}>
              <span className="ro-label">Average needed</span>{" "}
              <strong className="ro-num num">
                {fp(view.averageGoal)}
                <span className="ro-unit">/{view.labels.short}</span>
              </strong>
            </p>
          )}
          {typed && typed !== shown && (
            <p className="hint">
              Read as {parse.readout}
              {pace ? ` per ${view.labels.singular}` : ""}
            </p>
          )}
        </>
      ) : null}
      {!error &&
        view.warnings.map((warning) => (
          <p className="hint is-warn" key={warning.kind}>
            {warning.text}
          </p>
        ))}
    </div>
  );
}
