import { useCallback, useState } from "react";
import { GarminApiError, sendGarminWorkout, sendWorkoutErrorMessage } from "../lib/garminApi";
import { useGarminLink } from "../lib/garminLink";
import { UNIT_LABELS } from "../lib/pace";
import type { PlanState } from "../lib/planState";
import { planFor } from "../lib/workouts";
import { MAX_SENT_STEPS, workoutSteps } from "../lib/workoutSteps";

export type SendState =
  | { kind: "sending" }
  | { kind: "sent"; message: string }
  /** `retry` is false for the step cap; `fitsInMiles` offers "Show it in miles" when that would fit. */
  | { kind: "error"; message: string; retry: boolean; fitsInMiles: boolean };

/** Watch steps for a plan: one per pace (equal neighbours merge), as the payload sends them. */
export function stepCount(state: PlanState) {
  return workoutSteps(planFor(state).plan).length;
}

/**
 * Sending plans to the Garmin watch. Each send remembers the plan it was for, and `sendFor`
 * only returns the result while that plan is unchanged, so a reply for an older plan never shows.
 * `link` is null when signed out or Garmin is unavailable; `connected` says Send can be used.
 */
export default function useGarminSend() {
  const link = useGarminLink();
  const [sends, setSends] = useState<Record<string, SendState & { sig: string }>>({});

  const send = useCallback(
    async (key: string, name: string, state: PlanState) => {
      if (!link) return;
      const sig = JSON.stringify(state);
      const set = (value: SendState) =>
        setSends((current) => {
          // A newer send for the same key wins over a late reply.
          if (value.kind !== "sending" && current[key]?.sig !== sig) return current;
          return { ...current, [key]: { ...value, sig } };
        });
      const steps = stepCount(state);
      if (steps > MAX_SENT_STEPS) {
        const fitsInMiles = state.unit === "km" && stepCount({ ...state, unit: "mi" }) <= MAX_SENT_STEPS;
        setSends((current) => ({
          ...current,
          [key]: {
            kind: "error",
            sig,
            retry: false,
            fitsInMiles,
            message: `This plan has ${steps} steps, one per ${UNIT_LABELS[state.unit].singular}. A watch workout holds up to ${MAX_SENT_STEPS}.`,
          },
        }));
        return;
      }
      setSends((current) => ({ ...current, [key]: { kind: "sending", sig } }));
      try {
        const { garminWorkoutPayload } = await import("../lib/garminWorkout");
        const payload = garminWorkoutPayload(name, state);
        await sendGarminWorkout(await link.getToken(), payload);
        set({ kind: "sent", message: "Sent to Garmin. Sync your watch to load it." });
      } catch (error) {
        if (error instanceof GarminApiError && (error.code === "not_connected" || error.code === "reconnect_required")) {
          link.setConnected(false);
        }
        set({ kind: "error", message: sendWorkoutErrorMessage(error), retry: true, fitsInMiles: false });
      }
    },
    [link],
  );

  /** The send result for `key`, while `state` is still the plan it was sent for. */
  const sendFor = (key: string, state: PlanState): SendState | null => {
    const result = sends[key];
    return result && result.sig === JSON.stringify(state) ? result : null;
  };

  const clear = useCallback((key?: string) => {
    setSends((current) => {
      if (key == null) return {};
      const { [key]: _dropped, ...rest } = current;
      return rest;
    });
  }, []);

  return { link, connected: Boolean(link?.connected), send, sendFor, clear };
}
