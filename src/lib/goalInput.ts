import { MAX_GOAL_SECONDS, MAX_PACE_SECONDS } from "./planState";
import { UNIT_LABELS, toUnits, type Unit } from "./pace";

export type GoalParse = { seconds: number; readout: string } | { error: string };

/** A time read back in words: "3 h 30 min", "25 min 30 s". "min", not "m", which reads as meters. */
export function readout(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  return [h ? `${h} h` : "", m ? `${m} min` : "", s ? `${s} s` : ""].filter(Boolean).join(" ") || "0 s";
}

/** One wording for a goal that is too slow, whether it was typed as a time or a pace. */
export function tooSlowMessage(unit: Unit) {
  return `That's slower than 99:59 per ${UNIT_LABELS[unit].singular}. Try a faster goal.`;
}

const TRY_TIME = "Try 3:30:00, 330 or 3h30";
const OVER_59 = "Minutes and seconds go up to 59";
const TOO_LONG = "Up to 99:59:59. Try a shorter time.";

/** A reading is runnable when its pace is between 2:30 and 20:00 per km. */
function plausible(seconds: number, meters: number) {
  if (!meters) return true;
  const perKm = seconds / (meters / 1000);
  return perKm >= 150 && perKm <= 1200;
}

/**
 * A goal finish time from what the runner typed: 330, 3:30, 3:30:00, 3h30 or 25m30s.
 * Short forms could be minutes or hours; the reading with a runnable pace wins.
 * Returns null for an empty field. `unit` is the display unit, for the too-slow check.
 */
export function parseGoalTime(text: string, meters: number, unit: Unit = "mi"): GoalParse | null {
  const t = String(text || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!t) return null;
  let candidates: number[] = [];
  if (/[hms]/.test(t)) {
    const match = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (!match) return { error: TRY_TIME };
    const hasH = t.includes("h");
    const hasM = t.includes("m");
    const h = Number(match[1] || 0);
    let m = Number(match[2] || 0);
    let s = Number(match[3] || 0);
    // 3h30 means 3 h 30 min.
    if (hasH && !hasM && match[3]) {
      m = s;
      s = 0;
    }
    if (m > 59 || s > 59) return { error: OVER_59 };
    candidates = [h * 3600 + m * 60 + s];
  } else if (t.includes(":")) {
    const parts = t.split(":");
    if (parts.some((part) => !/^\d+$/.test(part)) || parts.length > 3) return { error: TRY_TIME };
    const n = parts.map(Number);
    if (parts.length === 3) {
      if (n[1] > 59 || n[2] > 59) return { error: OVER_59 };
      candidates = [n[0] * 3600 + n[1] * 60 + n[2]];
    } else {
      if (n[1] > 59) return { error: OVER_59 };
      candidates = [n[0] * 60 + n[1], n[0] * 3600 + n[1] * 60];
    }
  } else if (/^\d+$/.test(t)) {
    if (t.length <= 2) candidates = [Number(t) * 60, Number(t) * 3600];
    else if (t.length <= 4) {
      const a = Number(t.slice(0, -2));
      const b = Number(t.slice(-2));
      if (b > 59) return { error: OVER_59 };
      candidates = [a * 60 + b, a * 3600 + b * 60];
    } else if (t.length <= 6) {
      const a = Number(t.slice(0, -4));
      const b = Number(t.slice(-4, -2));
      const c = Number(t.slice(-2));
      if (b > 59 || c > 59) return { error: OVER_59 };
      candidates = [a * 3600 + b * 60 + c];
    } else return { error: TOO_LONG };
  } else return { error: TRY_TIME };
  const seconds = candidates.find((candidate) => plausible(candidate, meters)) ?? candidates[0];
  if (!(seconds > 0)) return { error: "Enter a time above zero" };
  if (seconds > MAX_GOAL_SECONDS) return { error: TOO_LONG };
  const units = toUnits(meters, unit);
  if (units > 0 && seconds / units > MAX_PACE_SECONDS + 0.5) return { error: tooSlowMessage(unit) };
  return { seconds, readout: readout(seconds) };
}

/** A goal pace, m:ss per mile or km, up to 99:59. Accepts 801, 8:01 and 8m01. */
export function parsePace(text: string, unit: Unit = "mi"): GoalParse | null {
  const t = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/m/, ":")
    .replace(/s$/, "");
  if (!t) return null;
  let m: number;
  let s: number;
  if (t.includes(":")) {
    const parts = t.split(":");
    if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^\d*$/.test(parts[1])) return { error: "Try 8:01 or 801" };
    m = Number(parts[0]);
    s = Number(parts[1] || 0);
  } else if (/^\d+$/.test(t)) {
    if (t.length <= 2) {
      m = Number(t);
      s = 0;
    } else if (t.length <= 4) {
      m = Number(t.slice(0, -2));
      s = Number(t.slice(-2));
    } else return { error: tooSlowMessage(unit) };
  } else return { error: "Try 8:01 or 801" };
  if (s > 59) return { error: "Seconds go up to 59" };
  if (m > 99) return { error: tooSlowMessage(unit) };
  const seconds = m * 60 + s;
  if (!(seconds > 0)) return { error: "Enter a pace above zero" };
  return { seconds, readout: readout(seconds) };
}
