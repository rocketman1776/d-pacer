import type { PlanView } from "../lib/planView";
import { clockFor, paceText, unitTitle } from "./plan/format";

/**
 * The print-only wristband: race, goal, pacing, every row and checkpoint, with halfway and
 * the easy first mile marked. Hidden on screen; printing shows only this (planner.css).
 */
export default function PaceBand({ view, strategyName }: { view: PlanView; strategyName?: string }) {
  if (!view.hasPlan) return <div aria-hidden="true" className="paceband" />;
  const T = clockFor(view);
  const unit = view.unit;
  const manual = view.strategyName === "Custom";
  const name = strategyName ?? view.strategyName;
  return (
    <div aria-hidden="true" className="paceband">
      <div className="band">
        <p className="band-title">{view.raceName}</p>
        <p>{manual || !view.goalSeconds ? `Finish ${T(view.finalTime)}` : `Goal ${T(view.goalSeconds)}`}</p>
        <p>{`${name}${view.warmUpActive ? `, easy first ${view.labels.singular}` : ""}`}</p>
        <table>
          <thead>
            <tr>
              <th>{unitTitle(unit)}</th>
              <th>{`Pace /${unit}`}</th>
              <th>Elapsed</th>
            </tr>
          </thead>
          <tbody>
            {view.merged.map((item) => {
              if (item.kind === "checkpoint") {
                const cp = item.cp;
                return (
                  <tr className="cp" key={`cp-${cp.label}-${cp.units}`}>
                    <td>{`${cp.label}${cp.halfway && cp.label !== "Halfway" ? " (halfway)" : ""}`}</td>
                    <td />
                    <td>{T(cp.elapsed)}</td>
                  </tr>
                );
              }
              if (item.kind !== "split") return null;
              const row = item.row;
              const label = row.isPartial
                ? `${row.distance.toFixed(2)} ${unit}`
                : row.isHalf
                  ? row.index === 0
                    ? "1st half"
                    : "2nd half"
                  : String(row.index + 1);
              return (
                <tr key={`split-${row.index}`}>
                  <td>{`${label}${row.warm ? " easy" : ""}`}</td>
                  <td>{paceText(row.pace)}</td>
                  <td>{T(row.elapsed)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>dpacer.app</p>
      </div>
    </div>
  );
}
