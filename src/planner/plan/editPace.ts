import type { PlanState } from "../../lib/planState";
import { manualFromPlan } from "../../lib/planView";

/**
 * The plan change for one split's typed pace: a full-length list, one entry per row.
 * From a generated plan it also turns splits by hand on, starting from the plan on screen.
 */
export function splitPacePatch(state: PlanState, rowCount: number, index: number, seconds: number): Partial<PlanState> {
  const manual = state.planMode === "manual";
  const base = manual ? state.manualPaces : manualFromPlan(state);
  const manualPaces = Array.from({ length: rowCount }, (_, k) => (k === index ? seconds : (base[k] ?? null)));
  return manual ? { manualPaces } : { planMode: "manual", manualPaces };
}
