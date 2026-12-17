import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_STATE, syncGoal, type GoalType, type PlanState } from "../lib/planState";
import GoalSection from "./GoalSection";

function fieldValues(state: PlanState) {
  const html = renderToStaticMarkup(
    <GoalSection averagePace={0} goalSeconds={state.finishSeconds} state={state} step={3} update={() => {}} />,
  );
  const fields = [...html.matchAll(/<input[^>]*aria-label="([^"]+)"[^>]*value="([^"]*)"/g)];
  return Object.fromEntries(fields.map((match) => [match[1], match[2]]));
}

/** What the planner does when a goal tab is clicked. */
function switchTo(state: PlanState, goalType: GoalType): PlanState {
  const next = { ...state, goalType };
  return { ...next, ...syncGoal(next, goalType) };
}

describe("GoalSection fields after switching goal mode", () => {
  const finish: PlanState = { ...DEFAULT_STATE, goalType: "finish", finishSeconds: 4 * 3600, targetPace: 9 * 60 + 9 };

  it("shows the finish time the plan uses", () => {
    expect(fieldValues(finish)).toEqual({ hours: "04", minutes: "00", seconds: "00" });
  });

  it("shows exactly the synced pace after switching to Average pace", () => {
    const pace = switchTo(finish, "pace");
    const shown = fieldValues(pace);
    expect(Object.keys(shown)).toEqual(["minutes", "seconds"]);
    expect(Number(shown.minutes) * 60 + Number(shown.seconds)).toBe(Math.round(pace.targetPace));
  });

  it("shows the finish time again after switching back", () => {
    const back = switchTo(switchTo(finish, "pace"), "finish");
    expect(fieldValues(back)).toEqual({ hours: "04", minutes: "00", seconds: "00" });
  });
});
