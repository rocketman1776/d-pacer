export type Unit = "mi" | "km";
export type Strategy = "even" | "negative" | "positive" | "progression";

export const UNIT_METERS: Record<Unit, number> = { mi: 1609.344, km: 1000 };

export const UNIT_LABELS: Record<Unit, { short: string; singular: string; plural: string }> = {
  mi: { short: "mi", singular: "mile", plural: "miles" },
  km: { short: "km", singular: "km", plural: "km" },
};

export const RACES = [
  { id: "5k", name: "5K", meters: 5000 },
  { id: "10k", name: "10K", meters: 10000 },
  { id: "half", name: "Half marathon", meters: 21097.5 },
  { id: "marathon", name: "Marathon", meters: 42195 },
] as const;

export type RaceId = (typeof RACES)[number]["id"];

/** The pacings in the order they are offered. Ids are saved in runs and links: never change them. */
export const STRATEGIES: { id: Strategy; name: string; description: string }[] = [
  { id: "even", name: "Steady pace", description: "One even effort the whole way" },
  { id: "negative", name: "Finish faster", description: "Start easy, run the second half quicker" },
  { id: "progression", name: "Speed up in steps", description: "Hold a pace, then step it up" },
  { id: "positive", name: "Fast start, ease off", description: "Bank a little early, ease later" },
];

export const MIN_DISTANCE = 1;
export const MAX_DISTANCE = 200;
export const MIN_STRENGTH = 1;
export const MAX_STRENGTH = 12;

// Floating-point unit conversions can leave e.g. 3.0000000000000004 miles,
// which would otherwise produce an extra near-zero segment.
const EPSILON = 1e-6;

export interface Split {
  index: number;
  /** Segment length in units; 1 except for a final partial segment. */
  distance: number;
  /** Seconds per unit. */
  pace: number;
  /** Cumulative seconds at the end of the segment. */
  elapsed: number;
  /** Rolling average seconds per unit. */
  average: number;
}

export function toUnits(meters: number, unit: Unit) {
  return meters / UNIT_METERS[unit];
}

export function convertPace(secondsPerUnit: number, from: Unit, to: Unit) {
  return (secondsPerUnit * UNIT_METERS[to]) / UNIT_METERS[from];
}

/** A last split this short (10.001 km) is not a row of its own: it joins the split before it. */
export const TINY_SPLIT = 0.01;

export function segmentDistances(totalUnits: number): number[] {
  if (!(totalUnits > EPSILON)) return [];
  const rows = Math.ceil(totalUnits - EPSILON);
  const distances = Array.from({ length: rows }, (_, index) => Math.min(1, totalUnits - index));
  if (distances.length > 1 && distances[distances.length - 1] < TINY_SPLIT + 1e-9) {
    distances[distances.length - 2] += distances.pop()!;
  }
  return distances;
}

/**
 * A race that is a single split (1 mile, 1.005 miles, 1 km shown in miles) is two halves,
 * so a non-even strategy has something to shape. Even pace stays one segment.
 */
function planDistances(totalUnits: number, strategy: Strategy): number[] {
  const distances = segmentDistances(totalUnits);
  if (strategy !== "even" && distances.length === 1) return [totalUnits / 2, totalUnits / 2];
  return distances;
}

export function maxHoldUnits(totalUnits: number) {
  return Math.max(1, Math.floor(totalUnits / 2));
}

function paceFactor(strategy: Strategy, index: number, rows: number, hold: number, intensity: number) {
  const progress = rows === 1 ? 0.5 : index / (rows - 1);
  if (strategy === "negative") return 1 + (0.5 - progress) * 2 * intensity;
  if (strategy === "positive") return 1 - (0.5 - progress) * 2 * intensity;
  if (strategy === "progression") {
    const group = Math.floor(index / hold);
    const groups = Math.max(1, Math.ceil(rows / hold) - 1);
    return 1 + (0.5 - group / groups) * 2 * intensity;
  }
  return 1;
}

function accumulate(distances: number[], paces: number[]): Split[] {
  let elapsed = 0;
  let covered = 0;
  return distances.map((distance, index) => {
    const pace = paces[index];
    elapsed += pace * distance;
    covered += distance;
    return { index, distance, pace, elapsed, average: elapsed / covered };
  });
}

/** The slowest an easy first unit can be, seconds per unit: a 30:00 mile, an 18:38 km. */
export const WALK_LIMIT: Record<Unit, number> = { mi: 1800, km: 1118 };

export type WarmUpRange = {
  /** Fastest allowed warm-up pace: the goal's average pace. */
  min: number;
  /** Slowest allowed warm-up pace, in whole seconds. */
  max: number;
  /** True when `max` is the walk limit rather than the rest-of-race limit. */
  walk: boolean;
  /** Slowest pace with no warning, in whole seconds: above it the rest averages over 5% faster than goal pace. */
  warn: number;
  /** The goal's average pace, seconds per unit. */
  goalPace: number;
};

/**
 * Pace range for the warm-up (easy first) unit, in seconds per display unit (DPA-8, Pace Designer).
 * Offered only for races of 3 units or more with a goal. With N units, R = N − 1 and goal pace P:
 * - fastest: P;
 * - slowest: min(floor(P × (1 + 0.2 × R)), the walk limit), so the rest of the race never has to
 *   average more than about 17% faster than goal pace;
 * - a warning above floor(P × (1 + 0.05 × R)), where the rest averages over 5% faster.
 * Without a unit there's no walk limit (only planFor's callers know it; it always passes one).
 */
export function warmUpRange(totalUnits: number, goalSeconds: number, unit?: Unit): WarmUpRange | null {
  if (!(totalUnits >= 3 - EPSILON) || !(goalSeconds > 0)) return null;
  const goalPace = goalSeconds / totalUnits;
  const rest = totalUnits - 1;
  const restLimit = Math.floor(goalPace * (1 + 0.2 * rest));
  const walkLimit = unit ? WALK_LIMIT[unit] : Infinity;
  return {
    min: goalPace,
    max: Math.min(restLimit, walkLimit),
    walk: walkLimit < restLimit,
    warn: Math.floor(goalPace * (1 + 0.05 * rest)),
    goalPace,
  };
}

/** The warm-up pace the plan uses: the saved pace held inside the range. */
export function clampWarmUp(seconds: number, range: WarmUpRange) {
  return Math.min(range.max, Math.max(range.min, seconds));
}

/** Warm-up pace when it's turned on with no value of its own: 10% slower than goal pace, capped. */
export function defaultWarmUp(range: WarmUpRange) {
  return Math.min(Math.round(range.goalPace * 1.1), range.max);
}

/** The average pace of the rest of the race, seconds per unit, after a warm-up unit at `warmUp`. */
export function restPace(warmUp: number, totalUnits: number, goalSeconds: number) {
  return (goalSeconds - warmUp) / (totalUnits - 1);
}

/**
 * How much faster than goal pace the rest of the race averages, as a whole percent rounded up
 * (Pace Designer, DPA-8): 4.98% says 5% and 5.01% says 6%. The 1e-6 keeps an exact whole number
 * from going up one.
 */
export function fasterPercent(rest: number, goalPace: number) {
  return Math.ceil((1 - rest / goalPace) * 100 - 1e-6);
}

/** The fastest pace after the warm-up split, seconds per unit, including a partial last split. */
export function fastestAfterWarmUp(plan: Split[]) {
  const rest = plan.slice(1);
  return rest.length ? Math.min(...rest.map((split) => split.pace)) : null;
}

/**
 * The warm-up as the planner shows and uses it, or null when it isn't offered.
 * `seconds` is the pace in the field: what the runner typed (`set`), or else the default.
 * `plan` is the pace the plan uses, and `limit` says why it's noted:
 * - "held": a saved pace now past the slowest (the goal, distance or unit changed), planned at the slowest;
 * - "floored": faster than goal pace, planned at goal pace;
 * - "warn": planned as typed, but the rest of the race averages over 5% faster than goal pace.
 */
export function warmUpField(saved: number, set: boolean, totalUnits: number, goalSeconds: number, unit?: Unit) {
  const range = warmUpRange(totalUnits, goalSeconds, unit);
  if (!range) return null;
  const seconds = set ? saved : defaultWarmUp(range);
  const plan = clampWarmUp(seconds, range);
  const limit: "held" | "floored" | "warn" | null =
    seconds > range.max ? "held" : seconds < range.min ? "floored" : plan > range.warn ? "warn" : null;
  return { range, seconds, plan, limit, rest: restPace(plan, totalUnits, goalSeconds) };
}

/**
 * Whether a typed warm-up pace is refused (it is never saved): past the walk limit, or so slow the
 * rest of the race couldn't keep up. "rest" is named first when both hold and the rest-of-race
 * limit is the tighter one, so the runner learns the slowest pace that works.
 */
export function warmUpBlock(seconds: number, range: WarmUpRange): "walk" | "rest" | null {
  if (!(seconds > range.max)) return null;
  return range.walk ? "walk" : "rest";
}

/** The warm-up pace to hand to generatePlan (which holds it inside the range). */
export function warmUpForPlan(saved: number, set: boolean, totalUnits: number, goalSeconds: number, unit?: Unit) {
  return warmUpField(saved, set, totalUnits, goalSeconds, unit)?.seconds ?? saved;
}

export function generatePlan({
  totalUnits,
  goalSeconds,
  strategy,
  strength,
  holdUnits,
  warmUpSeconds,
  unit,
}: {
  totalUnits: number;
  goalSeconds: number;
  strategy: Strategy;
  /** Percent difference between the first and last segment, e.g. 5. */
  strength: number;
  holdUnits: number;
  /** Seconds for the first full unit. Omitted when the warm-up mile is off. */
  warmUpSeconds?: number;
  /** The display unit, for the warm-up's walk limit. */
  unit?: Unit;
}): Split[] {
  const distances = planDistances(totalUnits, strategy);
  if (distances.length === 0 || !(goalSeconds > 0)) return [];

  const intensity = strength / 100;
  const hold = Math.max(1, Math.min(holdUnits, maxHoldUnits(totalUnits)));
  const warmUpDistance = distances[0];
  const range = warmUpRange(totalUnits, goalSeconds, unit);
  const useWarmUp =
    warmUpSeconds != null && warmUpSeconds > 0 && range != null && warmUpDistance >= 1 - EPSILON;

  // The saved pace is kept as typed; the plan holds it inside the allowed range.
  const lockedTime = useWarmUp ? clampWarmUp(warmUpSeconds, range) * warmUpDistance : 0;
  const freeDistances = useWarmUp ? distances.slice(1) : distances;
  const freeUnits = totalUnits - (useWarmUp ? warmUpDistance : 0);
  const freeGoal = goalSeconds - lockedTime;
  const factors = freeDistances.map((_, index) => paceFactor(strategy, index, freeDistances.length, hold, intensity));

  // Normalise so the distance-weighted average pace hits the goal exactly.
  const weightedAverage =
    factors.reduce((sum, factor, index) => sum + factor * freeDistances[index], 0) / freeUnits;
  const averagePace = freeGoal / freeUnits;
  const freePaces = factors.map((factor) => (averagePace * factor) / weightedAverage);
  const paces = useWarmUp ? [lockedTime / warmUpDistance, ...freePaces] : freePaces;

  return accumulate(distances, paces);
}

export function manualPlan(totalUnits: number, paces: number[]): Split[] {
  const distances = segmentDistances(totalUnits);
  return accumulate(
    distances,
    distances.map((_, index) => paces[index] ?? 0),
  );
}

/** Elapsed seconds at an arbitrary distance along the plan (linear within a segment). */
export function elapsedAt(plan: Split[], units: number) {
  let covered = 0;
  let elapsed = 0;
  for (const split of plan) {
    if (units <= covered + split.distance + EPSILON) {
      return elapsed + split.pace * Math.max(0, units - covered);
    }
    covered += split.distance;
    elapsed = split.elapsed;
  }
  return elapsed;
}

export interface Checkpoint {
  label: string;
  /** True for the halfway point, whether it has its own row or shares one (10K, Half marathon). */
  halfway: boolean;
  /** Distance in the display unit. */
  units: number;
  elapsed: number;
}

const NAMED_CHECKPOINTS = [{ label: "Half marathon", meters: 21097.5 }];

export function checkpoints(
  plan: Split[],
  totalMeters: number,
  unit: Unit,
  options?: { every5k?: boolean },
): Checkpoint[] {
  if (plan.length === 0) return [];

  // A point within 50 m of the finish is the finish, not a checkpoint.
  const points: { label: string; meters: number; halfway: boolean }[] = [];
  for (let meters = 5000; meters < totalMeters - 50; meters += 5000) {
    points.push({ label: `${meters / 1000}K`, meters, halfway: false });
  }

  if (!options?.every5k) {
    for (const checkpoint of NAMED_CHECKPOINTS) {
      if (checkpoint.meters < totalMeters - 50) points.push({ ...checkpoint, halfway: false });
    }

    const halfway = totalMeters / 2;
    const sameAsHalfway = points.find(({ meters }) => Math.abs(meters - halfway) < 50);
    if (sameAsHalfway) sameAsHalfway.halfway = true;
    else points.push({ label: "Halfway", meters: halfway, halfway: true });
  }

  return points
    .sort((a, b) => a.meters - b.meters)
    .map(({ label, meters, halfway }) => {
      const units = toUnits(meters, unit);
      return { label, halfway, units, elapsed: elapsedAt(plan, units) };
    });
}

/**
 * Carry manual paces across a unit or distance change: each new segment takes the
 * pace of the old segment covering its midpoint, converted to the new unit.
 */
/**
 * For each split in `toUnit`, the index of the `fromUnit` split it takes its pace from
 * (the one under its midpoint). A split past the end of a short list (`count` splits)
 * has no source: it stays blank and uses the fallback pace, like the splits it lies under.
 */
export function resampleSources(count: number, fromUnit: Unit, toUnit: Unit, totalMeters: number): (number | null)[] {
  const distances = segmentDistances(toUnits(totalMeters, toUnit));
  const lastFromSplit = Math.max(0, segmentDistances(toUnits(totalMeters, fromUnit)).length - 1);
  return distances.map((distance, index) => {
    const midpointMeters = (index + distance / 2) * UNIT_METERS[toUnit];
    // The race's last split can end past its midpoint's unit when the units don't line up.
    const source = Math.min(Math.floor(midpointMeters / UNIT_METERS[fromUnit]), lastFromSplit);
    return source < count ? source : null;
  });
}

export function resamplePaces(
  paces: (number | null)[],
  fromUnit: Unit,
  toUnit: Unit,
  totalMeters: number,
): (number | null)[] {
  return resampleSources(paces.length, fromUnit, toUnit, totalMeters).map((source) => {
    const old = source == null ? null : paces[source];
    return old == null ? null : Math.round(convertPace(old, fromUnit, toUnit));
  });
}

export function formatTime(totalSeconds: number, forceHours = false) {
  const rounded = Number.isFinite(totalSeconds) ? Math.max(0, Math.round(totalSeconds)) : 0;
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  if (hours || forceHours) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** A pace as m:ss, never h:mm:ss: 99:59 stays 99:59 (formatTime would show 1:39:59). */
export function formatPace(seconds: number) {
  const rounded = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}

/** Signed difference against a goal, e.g. "+1:12" or "−0:30". */
export function formatDelta(seconds: number) {
  const rounded = Math.round(seconds);
  if (rounded === 0) return "On goal";
  return `${rounded > 0 ? "+" : "−"}${formatTime(Math.abs(rounded))}`;
}

export function formatDistance(units: number) {
  return Number.isInteger(Math.round(units * 100) / 100)
    ? String(Math.round(units))
    : (Math.round(units * 10) / 10).toFixed(1);
}
