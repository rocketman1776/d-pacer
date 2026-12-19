import { describe, expect, it } from "vitest";
import type { PlannerUi } from "./types";
import { adjustTakesFocus, patchUi, restoreUi } from "./uiState";

const UI: PlannerUi = { adjustOpen: false, planView: "table", showAll: false, activeRunId: "", status: "", statusUrl: "" };

describe("Adjust focus on open (DPA-5 L5)", () => {
  it("takes focus when the runner opens Adjust", () => {
    const opened = patchUi(UI, { adjustOpen: true });
    expect(adjustTakesFocus(false, opened)).toBe(true);
  });

  it("does not take focus when Undo brings Adjust back after Start over", () => {
    const open = patchUi(UI, { adjustOpen: true });
    const cleared = { ...open, adjustOpen: false };
    const restored = restoreUi({ ...cleared, status: "x", statusUrl: "y" }, { activeRunId: "", adjustOpen: true, planView: "bars", showAll: true });
    expect(restored).toMatchObject({ adjustOpen: true, planView: "bars", showAll: true, status: "", statusUrl: "" });
    expect(adjustTakesFocus(false, restored)).toBe(false);
  });

  it("takes focus again the next time the runner opens it after an Undo", () => {
    const restored = restoreUi(UI, { activeRunId: "", adjustOpen: true, planView: "table", showAll: false });
    const closed = patchUi(restored, { adjustOpen: false });
    const reopened = patchUi(closed, { adjustOpen: true });
    expect(adjustTakesFocus(false, reopened)).toBe(true);
  });

  it("does nothing while Adjust stays open or stays closed", () => {
    const open = patchUi(UI, { adjustOpen: true });
    expect(adjustTakesFocus(true, open)).toBe(false);
    expect(adjustTakesFocus(false, UI)).toBe(false);
  });

  it("an Undo with Adjust closed leaves it closed", () => {
    const restored = restoreUi(UI, { activeRunId: "", adjustOpen: false, planView: "table", showAll: false });
    expect(restored.adjustOpen).toBe(false);
    expect(adjustTakesFocus(false, restored)).toBe(false);
  });
});
