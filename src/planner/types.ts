import type { PlanState } from "../lib/planState";
import type { PlanView } from "../lib/planView";

/** Plan views, switched above the plan and kept across plan changes and reloads. */
export type PlanViewMode = "table" | "bars";

/** Screen state that is not part of the plan. Owned by Planner (src/planner/Planner.tsx). */
export interface PlannerUi {
  adjustOpen: boolean;
  /** Set when Undo reopens Adjust: it opens without taking focus (see uiState.ts). */
  adjustQuiet?: boolean;
  planView: PlanViewMode;
  /** Long plans unfolded ("Show all 26 miles"). */
  showAll: boolean;
  /** The saved run that is open, "" for none. */
  activeRunId: string;
  /** One-line result under the plan actions ("Link copied…", "Run saved…"). */
  status: string;
  /** The copy-link fallback: shown in a read-only field under `status`. */
  statusUrl: string;
}

/** What every One line component gets. Call `update` for plan changes and `setUi` for screen state. */
export interface PlannerApi {
  state: PlanState;
  view: PlanView;
  ui: PlannerUi;
  /**
   * Change the plan. Planner applies the rules (unit conversion with the 99:59 caps, time/pace sync,
   * keep-pace on a distance switch, splits by hand starting from the plan on screen), clears `status`,
   * saves to localStorage and drops Start over's Undo when the plan really changed.
   */
  update: (patch: Partial<PlanState>) => void;
  setUi: (patch: Partial<PlannerUi>) => void;
}
