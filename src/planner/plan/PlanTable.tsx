import type { CSSProperties } from "react";
import { formatDelta, formatDistance } from "../../lib/pace";
import type { PlanItem, PlanRow, PlanView } from "../../lib/planView";
import { clockFor, paceText, splitName, unitTitle } from "./format";
import { FlagIcon } from "./icons";
import PaceInput from "./PaceInput";

/** The small bar beside a target pace: how far from the goal average, faster to the left. */
function DevBar({ row, view, manual, even }: { row: PlanRow; view: PlanView; manual: boolean; even: boolean }) {
  if (!view.averageGoal || (even && !manual && !row.warm)) return null;
  const pct = Math.max(-1, Math.min(1, row.vsAvg / (view.averageGoal * 0.05)));
  return (
    <span
      aria-hidden="true"
      className={`dev ${pct < 0 ? "is-fast" : "is-slow"}`}
      style={{ "--d": Math.abs(pct).toFixed(3) } as CSSProperties}
    />
  );
}

function gapText(item: Extract<PlanItem, { kind: "gap" }>, title: string) {
  const rows = item.from === item.to ? `${title} ${item.from}` : `${title === "Km" ? "Km" : `${title}s`} ${item.from} to ${item.to}`;
  return `${rows} folded${item.cps ? ". Checkpoints below." : ""}`;
}

export default function PlanTable({
  view,
  manual,
  even,
  reveal,
  onEditRow,
  onPace,
}: {
  view: PlanView;
  manual: boolean;
  /** Steady pace: no deviation bars, except on the easy first mile. */
  even: boolean;
  /** The first time a plan shows, rows set down in order. */
  reveal: boolean;
  /** A target pace was tapped: splits by hand, with focus on that row's field. */
  onEditRow: (index: number) => void;
  onPace: (index: number, seconds: number) => void;
}) {
  const unit = view.unit;
  const title = unitTitle(unit);
  const T = clockFor(view);
  const showDelta = manual && view.goalSeconds > 0;
  let order = 0;

  const body = view.visible.map((item) => {
    if (item.kind === "gap") {
      return (
        <tr className="gap" key="gap">
          <td colSpan={4}>
            <span>{gapText(item, title)}</span>
          </td>
        </tr>
      );
    }
    if (item.kind === "checkpoint") {
      const cp = item.cp;
      return (
        <tr className="cp" key={`cp-${cp.label}-${cp.units}`}>
          <th colSpan={3} scope="row">
            <span className="cp-name">{cp.label}</span>
            {cp.halfway && cp.label !== "Halfway" && (
              <>
                {" "}
                <span className="tag tag-quiet">halfway</span>
              </>
            )}{" "}
            <small className="cp-at num">
              {`${cp.units.toFixed(2)}\u00a0${unit}`}
            </small>
          </th>
          <td className="num clock">{T(cp.elapsed)}</td>
        </tr>
      );
    }
    const row = item.row;
    const name = splitName(row, unit);
    const label = row.isPartial ? (
      <span className="flag">
        <FlagIcon />
        <span className="num">{row.distance.toFixed(2)}</span>
      </span>
    ) : (
      <span className="num">{row.index + 1}</span>
    );
    const sub = row.warm ? (
      <span className="tag">easy</span>
    ) : row.isHalf ? (
      <small className="num">{`${formatDistance(row.distance)} ${unit}`}</small>
    ) : row.isPartial ? (
      <small>{`${unit} to go`}</small>
    ) : null;
    const style = reveal ? ({ "--i": order++ } as CSSProperties) : undefined;
    return (
      <tr className={`split ${row.warm ? "is-warm" : ""}`} key={`split-${row.index}`} style={style}>
        <th scope="row">
          {label}
          {sub}
        </th>
        <td className="col-pace">
          {manual ? (
            <>
              <label className="sr-only" htmlFor={`mp-${row.index}`}>
                {`${name} target pace`}
              </label>
              <PaceInput
                className="mp num"
                data-row={row.index}
                id={`mp-${row.index}`}
                onCommit={(seconds) => onPace(row.index, seconds)}
                pace={row.pace}
                unit={unit}
              />
            </>
          ) : (
            <>
              <button
                aria-label={`${name} target pace ${paceText(row.pace)}. Edit by hand`}
                className="pace-btn num"
                data-action="edit-row"
                data-row={row.index}
                onClick={() => onEditRow(row.index)}
                type="button"
              >
                {paceText(row.pace)}
              </button>
              <DevBar even={even} manual={manual} row={row} view={view} />
            </>
          )}
        </td>
        <td className="col-avg num">{paceText(row.average)}</td>
        <td className="clock">
          <span className="num">{T(row.elapsed)}</span>
          {showDelta && (
            <small className={`delta ${Math.round(row.delta) > 0 ? "is-behind" : "is-ahead"} num`}>{formatDelta(row.delta)}</small>
          )}
        </td>
      </tr>
    );
  });

  return (
    <table className={`splits${manual ? " is-manual" : ""}`}>
      <caption className="sr-only">
        {`${unit === "mi" ? "Mile by mile" : "Kilometer by kilometer"} plan with checkpoints. Paces are per ${view.labels.singular}.`}
      </caption>
      <thead>
        <tr>
          <th scope="col">{title}</th>
          <th scope="col">
            Target pace <span className="th-unit">/{unit}</span>
          </th>
          <th className="col-avg" scope="col">
            Average pace <span className="th-unit">/{unit}</span>
          </th>
          <th scope="col">
            Elapsed
            {showDelta && (
              <>
                {" "}
                <span className="th-unit">vs goal</span>
              </>
            )}
          </th>
        </tr>
      </thead>
      <tbody>{body}</tbody>
    </table>
  );
}
