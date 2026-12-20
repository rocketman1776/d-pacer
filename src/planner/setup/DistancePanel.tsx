import { useState } from "react";
import { MAX_DISTANCE, MIN_DISTANCE, RACES, formatDistance, toUnits, type RaceId, type Unit } from "../../lib/pace";
import { formatCustomDistance, type PlanState } from "../../lib/planState";

export interface DistancePanelProps {
  state: PlanState;
  open: boolean;
  /** A chip was picked: a preset or "custom" (Other). */
  onRace: (race: RaceId | "custom") => void;
  /** Enter in the Other field: the distance is set, as a chip pick sets it. */
  onCustomDone?: () => void;
  /** A distance from 1 to 200 was typed in the Other field. */
  onCustomDistance: (distance: number) => void;
  onCustomUnit: (unit: Unit) => void;
}

const validDistance = (d: number) => Number.isFinite(d) && d >= MIN_DISTANCE && d <= MAX_DISTANCE;

/** The distance picker under the sentence: the preset chips, Other, and the Other distance and unit. */
export default function DistancePanel({ state, open, onRace, onCustomDone, onCustomDistance, onCustomUnit }: DistancePanelProps) {
  const unit = state.unit;
  const other = state.race === "custom";
  return (
    <div className="panel distance-panel" id="distance-panel" hidden={!open}>
      <div className="chips" role="group" aria-label="Distance">
        {RACES.map((race) => {
          const on = state.race === race.id;
          return (
            <button
              key={race.id}
              className={`chip${on ? " is-on" : ""}`}
              type="button"
              aria-pressed={on}
              onClick={() => onRace(race.id)}
            >
              <span className="chip-name">{race.name}</span>
              <span className="chip-len num">
                {formatDistance(toUnits(race.meters, unit))} {unit}
              </span>
            </button>
          );
        })}
        <button
          key="custom"
          className={`chip${other ? " is-on" : ""}`}
          type="button"
          aria-pressed={other}
          onClick={() => onRace("custom")}
        >
          <span className="chip-name">Other</span>
          <span className="chip-len">1 to 200</span>
        </button>
      </div>
      {other && (
        <OtherRow state={state} onCustomDone={onCustomDone} onCustomDistance={onCustomDistance} onCustomUnit={onCustomUnit} />
      )}
    </div>
  );
}

function OtherRow({
  state,
  onCustomDone,
  onCustomDistance,
  onCustomUnit,
}: Pick<DistancePanelProps, "state" | "onCustomDone" | "onCustomDistance" | "onCustomUnit">) {
  // The field keeps what was typed; only a distance from 1 to 200 reaches the plan.
  const [text, setText] = useState(() => formatCustomDistance(state.customDistance));
  const [seen, setSeen] = useState(state.customDistance);
  let shown = text;
  if (seen !== state.customDistance) {
    // Changed elsewhere (a shared link, Undo): show the plan's distance unless the text already says it.
    setSeen(state.customDistance);
    if (parseFloat(text) !== state.customDistance) {
      shown = formatCustomDistance(state.customDistance);
      setText(shown);
    }
  }
  const valid = validDistance(parseFloat(shown));

  return (
    <div className="other-row">
      <label className="field">
        <span>Distance</span>
        <input
          id="custom-distance"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={shown}
          aria-describedby="custom-help"
          enterKeyHint="next"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !valid) return;
            event.preventDefault();
            onCustomDone?.();
          }}
          onChange={(event) => {
            const value = event.target.value;
            setText(value);
            const d = parseFloat(value);
            if (validDistance(d)) {
              setSeen(d);
              onCustomDistance(d);
            }
          }}
        />
      </label>
      <div className="seg" role="group" aria-label="Distance unit">
        {(["mi", "km"] as const).map((x) => (
          <button key={x} type="button" aria-pressed={state.customUnit === x} onClick={() => onCustomUnit(x)}>
            {x}
          </button>
        ))}
      </div>
      <p className="hint" id="custom-help">
        {valid ? "Decimals are fine. The unit also sets how the plan is shown." : "Enter a distance from 1 to 200."}
      </p>
    </div>
  );
}
