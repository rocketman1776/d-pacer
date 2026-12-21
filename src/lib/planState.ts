import { storageKey } from "./channel";
import {
  MAX_DISTANCE,
  MAX_STRENGTH,
  MIN_DISTANCE,
  MIN_STRENGTH,
  RACES,
  STRATEGIES,
  UNIT_LABELS,
  UNIT_METERS,
  segmentDistances,
  convertPace,
  maxHoldUnits,
  resamplePaces,
  resampleSources,
  toUnits,
  type RaceId,
  type Strategy,
  type Unit,
} from "./pace";

export type PlanMode = "generated" | "manual";
export type GoalType = "finish" | "pace";

export interface PlanState {
  race: RaceId | "custom" | "none";
  customDistance: number;
  customUnit: Unit;
  unit: Unit;
  planMode: PlanMode;
  goalType: GoalType;
  /**
   * True once the runner has chosen a finish time or an average pace (DPA-10). While false the sentence shows the
   * placeholder word "finishing" and neither Total time nor Average pace is pressed; `goalType` is then only a
   * "finish" stand-in (the ruler and a typed goal default to a finish time, and set this). Older saved data
   * without the field counts as chosen when it has a goal or a pace mode (see sanitizeState).
   */
  goalTypeSet: boolean;
  /** Goal finish time in seconds. */
  finishSeconds: number;
  /** Goal pace in seconds per display unit. */
  targetPace: number;
  strategy: Strategy;
  /**
   * True once the runner has picked a pacing (DPA-10). While false no pacing is chosen: the sentence shows a
   * placeholder and the plan waits, and `strategy` is only a stand-in that nothing shows. State saved before
   * this field has the pacing it was saved with and is read as picked (see sanitizeState).
   */
  strategySet: boolean;
  strength: number;
  holdUnits: number;
  /** Seconds per display unit; null means "use the goal pace". */
  manualPaces: (number | null)[];
  warmUpEnabled: boolean;
  /** Seconds for the first mile or kilometer when the warm-up is on. Only meaningful when warmUpSet. */
  warmUpSeconds: number;
  /**
   * True once the runner has typed a warm-up pace. While false the planner uses the default
   * (10% slower than goal pace, capped) and warmUpSeconds is ignored. Added for DPA-4: state
   * saved before it has no such field and is migrated on load (see legacyWarmUpSet).
   */
  warmUpSet: boolean;
  /**
   * Set by a unit switch: the paces before it and what they converted to. Switching back
   * without editing a pace restores it exactly (paces round to whole seconds each way, so
   * converting back could be 1 s off). Added for DPA-4; kept on this device only, never in
   * links or saved runs.
   */
  unitOrigin: UnitOrigin | null;
}

type ConvertedPaces = Pick<PlanState, "targetPace" | "warmUpSeconds" | "manualPaces">;
export interface UnitOrigin {
  unit: Unit;
  from: ConvertedPaces;
  out: ConvertedPaces;
}

export const DEFAULT_STATE: PlanState = {
  race: "none",
  customDistance: 15,
  customUnit: "mi",
  unit: "mi",
  planMode: "generated",
  goalType: "finish",
  goalTypeSet: false,
  finishSeconds: 0,
  targetPace: 0,
  strategy: "even",
  strategySet: false,
  strength: 5,
  holdUnits: 2,
  manualPaces: [],
  warmUpEnabled: false,
  warmUpSeconds: 10 * 60,
  warmUpSet: false,
  unitOrigin: null,
};

export const MAX_GOAL_SECONDS = 99 * 3600 + 59 * 60 + 59;
export const MAX_PACE_SECONDS = 99 * 60 + 59;

export function raceMeters(state: Pick<PlanState, "race" | "customDistance" | "customUnit">) {
  if (state.race === "none") return 0;
  if (state.race === "custom") return state.customDistance * UNIT_METERS[state.customUnit];
  return RACES.find((race) => race.id === state.race)!.meters;
}

/** A custom distance as typed, up to 3 decimals, so 1.005 never reads as "1" or "1.0". */
export function formatCustomDistance(distance: number) {
  return String(Math.round(distance * 1000) / 1000);
}

/** The race's short name: "Marathon", "Half marathon", "1.005 mi". Empty with no distance. */
export function raceLabel(state: Pick<PlanState, "race" | "customDistance" | "customUnit">) {
  if (state.race === "none") return "";
  if (state.race === "custom") return `${formatCustomDistance(state.customDistance)} ${UNIT_LABELS[state.customUnit].short}`;
  return RACES.find((race) => race.id === state.race)!.name;
}

/**
 * The goal finish time the plan is built for. In pace mode a finish time the pace was made
 * from still counts while the pace is unchanged, so "in 3:30:00" → "at 8:01" keeps the
 * plan at 3:30:00 instead of 8:01 × 26.22 miles.
 */
export function goalSecondsOf(state: PlanState) {
  const units = toUnits(raceMeters(state), state.unit);
  if (state.goalType === "finish") return state.finishSeconds;
  return paceMatchesFinish(state, units) ? state.finishSeconds : finishForPace(state.targetPace, units);
}

/**
 * The finish time a whole-second pace stands for (DPA-10). A pace like 9:39/mi covers every finish whose average
 * rounds to 9:39, here 29:57.3 to 30:00.4 on a 5K. When a whole-minute finish is among them, the pace means that
 * one: 30:00, not 579 × 3.107 = 29:58.9, so the default paces give the default times back. Otherwise it is the
 * exact pace × distance, as before. Either way the finish's average rounds to the pace, so switching finishing
 * types never drifts.
 */
export function finishForPace(pace: number, units: number) {
  if (!(pace > 0) || !(units > 0)) return 0;
  const exact = pace * units;
  let best = 0;
  for (let finish = Math.ceil(((pace - 0.5) * units) / 60) * 60; finish < (pace + 0.5) * units; finish += 60)
    if (Math.round(finish / units) === pace && (!best || Math.abs(finish - exact) < Math.abs(best - exact))) best = finish;
  return Math.min(MAX_GOAL_SECONDS, best || exact);
}

function paceMatchesFinish(state: Pick<PlanState, "finishSeconds" | "targetPace">, units: number) {
  return state.finishSeconds > 0 && units > 0 && Math.round(state.finishSeconds / units) === state.targetPace;
}

/** Keep finish time and average pace describing the same goal when the tab changes. */
export function syncGoal(state: PlanState, goalType: GoalType): Pick<PlanState, "finishSeconds" | "targetPace"> {
  const units = toUnits(raceMeters(state), state.unit);
  const unchanged = { finishSeconds: state.finishSeconds, targetPace: state.targetPace };
  if (!(units > 0)) return unchanged;
  const paceFromFinish = Math.min(MAX_PACE_SECONDS, Math.max(0, Math.round(state.finishSeconds / units)));
  const finishFromPace = Math.min(MAX_GOAL_SECONDS, Math.round(finishForPace(state.targetPace, units)));
  if (goalType === "finish") {
    // Pace is whole seconds, so converting it back would drift the finish time unless the pace was edited.
    return paceFromFinish === state.targetPace ? unchanged : { ...unchanged, finishSeconds: finishFromPace };
  }
  return finishFromPace === state.finishSeconds ? unchanged : { ...unchanged, targetPace: paceFromFinish };
}

/**
 * Manual splits on the way back to the unit you came from, split by split: each split whose
 * source split here is unedited gets its exact old value; only splits fed by an edited one
 * are converted. Falls back to converting all of them if the race changed in between.
 */
function restoreSplits(state: PlanState, unit: Unit, origin: UnitOrigin, converted: (number | null)[]) {
  const here = state.manualPaces;
  const from = origin.from.manualPaces;
  const out = origin.out.manualPaces;
  if (JSON.stringify(here) === JSON.stringify(out)) return from;
  // The same race both ways: as many splits here as the switch made, and as many there as before (or none set).
  // A list shorter than the race's splits is fine: the missing ones are blank.
  if (here.length !== out.length || from.length > converted.length) return converted;
  const sources = resampleSources(here.length, state.unit, unit, raceMeters(state));
  const restored = converted.map((pace, index) => {
    const source = sources[index];
    const untouched = source == null || here[source] === out[source];
    return untouched ? (from[index] ?? null) : pace;
  });
  // Keep a short list short: blanks past its end mean the same as no entry.
  let end = restored.length;
  while (end > from.length && restored[end - 1] == null) end--;
  return restored.slice(0, end);
}

/**
 * The paces that change when the display unit does. Converting never makes a typed warm-up
 * "unset": warmUpSet travels with the pace, whatever the pace converts to.
 * Nothing passes 99:59 per unit: a pace that would is held there, and so is a finish time whose
 * average would (99:59 per km is 160:54 per mile). A held value changed the goal, so switching
 * back converts it rather than restoring the old one. `meters` is the race after the switch,
 * when the switch also changes it (a custom distance's own unit).
 */
export function convertUnit(
  state: PlanState,
  unit: Unit,
  meters = raceMeters(state),
): ConvertedPaces & Pick<PlanState, "finishSeconds" | "warmUpSet" | "unitOrigin"> {
  let capped = false;
  const cap = (pace: number) => {
    if (pace <= MAX_PACE_SECONDS) return pace;
    capped = true;
    return MAX_PACE_SECONDS;
  };
  const converted: ConvertedPaces = {
    targetPace: cap(Math.round(convertPace(state.targetPace, state.unit, unit))),
    warmUpSeconds: cap(Math.round(convertPace(state.warmUpSeconds, state.unit, unit))),
    manualPaces: resamplePaces(state.manualPaces, state.unit, unit, raceMeters(state)).map((pace) =>
      pace == null ? null : cap(pace),
    ),
  };
  const origin = state.unitOrigin;
  const back = origin != null && origin.unit === unit;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // Back to the unit you came from: each pace you didn't edit since gets its exact old value.
  const pick = <K extends keyof ConvertedPaces>(key: K): ConvertedPaces[K] =>
    back && same(state[key], origin.out[key]) ? origin.from[key] : converted[key];
  // A finish time is kept as typed, unless its average would pass 99:59 in the new unit.
  let finishSeconds = state.finishSeconds;
  const units = toUnits(meters, unit);
  if (state.goalType === "finish" && finishSeconds > 0 && units > 0) {
    const longest = Math.floor(MAX_PACE_SECONDS * units);
    if (finishSeconds > longest) {
      finishSeconds = longest;
      capped = true;
    }
  }
  return {
    targetPace: pick("targetPace"),
    warmUpSeconds: pick("warmUpSeconds"),
    manualPaces: back ? restoreSplits(state, unit, origin, converted.manualPaces) : converted.manualPaces,
    finishSeconds,
    warmUpSet: state.warmUpSet,
    unitOrigin:
      back || capped
        ? null
        : {
            unit: state.unit,
            from: { targetPace: state.targetPace, warmUpSeconds: state.warmUpSeconds, manualPaces: state.manualPaces },
            out: converted,
          },
  };
}

/** What a distance switch remembers, so Marathon → 5K → Marathon lands on the typed time. */
export interface GoalMemo {
  seconds: number;
  meters: number;
  result: number;
}

/**
 * Switching distance with a finish time keeps the average pace: a 3:30:00 marathon becomes a
 * 24:53 5K, not a 3:30:00 one. It converts from the time you typed, not the last rounded one,
 * so going back is exact. Returns null when the goal stays as it is (pace mode, no goal yet,
 * no distance before or after, or the same race).
 */
export function keepPaceOnRaceSwitch(prev: PlanState, next: PlanState, memo: GoalMemo | null) {
  const before = raceMeters(prev);
  const after = raceMeters(next);
  if (prev.goalType !== "finish" || !(before > 0) || !(after > 0) || !(prev.finishSeconds > 0)) return null;
  if (prev.race === next.race && before === after) return null;
  const source = memo && memo.result === prev.finishSeconds ? memo : { seconds: prev.finishSeconds, meters: before };
  const result = Math.min(
    MAX_GOAL_SECONDS,
    Math.round(MAX_PACE_SECONDS * toUnits(after, next.unit)),
    Math.round((source.seconds * after) / source.meters),
  );
  return { finishSeconds: result, memo: { seconds: source.seconds, meters: source.meters, result } };
}

/** Start over: a blank plan that keeps the units. */
export function blankState(unit: Unit): PlanState {
  return { ...DEFAULT_STATE, unit, customUnit: unit, warmUpSeconds: Math.round(convertPace(600, "mi", unit)) };
}

/** True when there is nothing to clear: no distance, no goal, and no pacing picked. */
export function isBlankState(state: PlanState) {
  const blank = blankState(state.unit);
  const keys = ["race", "goalType", "goalTypeSet", "finishSeconds", "targetPace", "strategy", "strategySet", "strength", "holdUnits", "warmUpEnabled", "planMode"] as const;
  return keys.every((key) => state[key] === blank[key]) && state.manualPaces.length === 0;
}

/**
 * The plan without the fields a unit switch or a typed warm-up moves on its own. Undo for
 * Start over stays offered while this is unchanged.
 */
export function planKey(state: PlanState) {
  const { unit: _unit, customUnit: _customUnit, warmUpSeconds: _warmUp, unitOrigin: _origin, ...rest } = state;
  return JSON.stringify(Object.keys(rest).sort().map((key) => [key, rest[key as keyof typeof rest]]));
}

const isUnit = (value: unknown): value is Unit => value === "mi" || value === "km";
const isRace = (value: unknown): value is PlanState["race"] =>
  value === "custom" || value === "none" || RACES.some((race) => race.id === value);
const isStrategy = (value: unknown): value is Strategy =>
  STRATEGIES.some((strategy) => strategy.id === value);

function clampDistance(value: unknown, fallback: number) {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof number !== "number" || !Number.isFinite(number)) return fallback;
  return Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, number));
}

function numberIn(value: unknown, min: number, max: number, fallback: number) {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number >= min && number <= max
    ? number
    : fallback;
}

/**
 * Before DPA-4 there was no "unset" warm-up: a pace the runner never touched was saved as the
 * old fixed default, 10:00 /mi (600), or 373 s/km once converted to km. Data from then is
 * read as unset only when it holds exactly that value; anything else was typed.
 */
export function legacyWarmUpSet(seconds: number, unit: Unit) {
  return !(seconds === 600 || (unit === "km" && seconds === Math.round(convertPace(600, "mi", "km"))));
}

function sanitizePaces(raw: unknown[]) {
  return raw.slice(0, Math.ceil(MAX_DISTANCE * (UNIT_METERS.mi / UNIT_METERS.km))).map((pace) => {
    const value = numberIn(pace, 1, MAX_PACE_SECONDS, NaN);
    return Number.isNaN(value) ? null : Math.round(value);
  });
}

function sanitizeOrigin(raw: unknown, unit: Unit): UnitOrigin | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, unknown>;
  if (!isUnit(input.unit) || input.unit === unit) return null;
  const side = (value: unknown): ConvertedPaces | null => {
    if (!value || typeof value !== "object") return null;
    const v = value as Record<string, unknown>;
    const targetPace = numberIn(v.targetPace, 0, MAX_PACE_SECONDS, NaN);
    const warmUpSeconds = numberIn(v.warmUpSeconds, 1, MAX_PACE_SECONDS, NaN);
    if (Number.isNaN(targetPace) || Number.isNaN(warmUpSeconds) || !Array.isArray(v.manualPaces)) return null;
    return { targetPace: Math.round(targetPace), warmUpSeconds: Math.round(warmUpSeconds), manualPaces: sanitizePaces(v.manualPaces) };
  };
  const from = side(input.from);
  const out = side(input.out);
  return from && out ? { unit: input.unit, from, out } : null;
}

/** Coerce untrusted data (localStorage, URL) into a valid PlanState. */
export function sanitizeState(raw: unknown): PlanState {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_STATE;
  const race = isRace(input.race) ? input.race : d.race;
  const customUnit = isUnit(input.customUnit) ? input.customUnit : d.customUnit;
  const unit = isUnit(input.unit) ? input.unit : d.unit;
  const warmUpValue = numberIn(input.warmUpSeconds, 1, MAX_PACE_SECONDS, NaN);
  const warmUpSeconds = Number.isNaN(warmUpValue) ? d.warmUpSeconds : Math.round(warmUpValue);
  // New data says whether the pace was typed; older data (no warmUpSet field) is migrated here, once.
  const warmUpSet =
    !Number.isNaN(warmUpValue) &&
    (typeof input.warmUpSet === "boolean" ? input.warmUpSet : legacyWarmUpSet(warmUpSeconds, unit));
  return {
    race,
    customDistance: clampDistance(input.customDistance, d.customDistance),
    customUnit,
    unit,
    planMode: input.planMode === "manual" ? "manual" : "generated",
    goalType: input.goalType === "pace" ? "pace" : "finish",
    // New data says whether the mode was chosen; older data counts as chosen when it has a goal or a pace mode.
    goalTypeSet:
      typeof input.goalTypeSet === "boolean"
        ? input.goalTypeSet
        : input.goalType === "pace" || Number(input.finishSeconds) > 0 || Number(input.targetPace) > 0,
    finishSeconds: Math.round(numberIn(input.finishSeconds, 0, MAX_GOAL_SECONDS, d.finishSeconds)),
    targetPace: Math.round(numberIn(input.targetPace, 0, MAX_PACE_SECONDS, d.targetPace)),
    strategy: isStrategy(input.strategy) ? input.strategy : d.strategy,
    // New data says whether a pacing was picked; older data (no strategySet) keeps the pacing it was saved with.
    strategySet: typeof input.strategySet === "boolean" ? input.strategySet : isStrategy(input.strategy),
    strength: Math.round(numberIn(input.strength, MIN_STRENGTH, MAX_STRENGTH, d.strength)),
    holdUnits: Math.round(numberIn(input.holdUnits, 1, MAX_DISTANCE, d.holdUnits)),
    manualPaces: Array.isArray(input.manualPaces) ? sanitizePaces(input.manualPaces) : [],
    warmUpEnabled: input.warmUpEnabled === true || input.warmUpEnabled === "1" || input.warmUpEnabled === "true",
    warmUpSeconds,
    warmUpSet,
    unitOrigin: sanitizeOrigin(input.unitOrigin, unit),
  };
}

const STORAGE_KEY = storageKey("plan:v2");

export function loadStoredState(): PlanState | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? sanitizeState(JSON.parse(stored)) : null;
  } catch {
    return null;
  }
}

export function storeState(state: PlanState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable (private mode, quota); the plan still works in memory.
  }
}

/** Links made since DPA-4 carry v=2: their ws is always a typed pace, and an unset warm-up has no ws. */
const LINK_VERSION_KEY = "v";
const LINK_VERSION = 2;

const PARAM_KEYS = {
  race: "d",
  customDistance: "cd",
  customUnit: "cu",
  unit: "u",
  planMode: "m",
  goalType: "g",
  finishSeconds: "t",
  targetPace: "p",
  strategy: "s",
  strength: "k",
  holdUnits: "h",
  manualPaces: "mp",
  warmUpEnabled: "w",
  warmUpSeconds: "ws",
} as const satisfies Record<Exclude<keyof PlanState, "warmUpSet" | "strategySet" | "goalTypeSet" | "unitOrigin">, string>;

export function encodeState(state: PlanState) {
  const params = new URLSearchParams();
  params.set(PARAM_KEYS.race, state.race);
  if (state.race === "custom") {
    params.set(PARAM_KEYS.customDistance, String(state.customDistance));
    params.set(PARAM_KEYS.customUnit, state.customUnit);
  }
  params.set(PARAM_KEYS.unit, state.unit);
  params.set(PARAM_KEYS.planMode, state.planMode);
  // An empty g= means no mode chosen yet (DPA-10).
  params.set(PARAM_KEYS.goalType, state.goalTypeSet ? state.goalType : "");
  if (state.goalType === "finish") params.set(PARAM_KEYS.finishSeconds, String(state.finishSeconds));
  else {
    params.set(PARAM_KEYS.targetPace, String(state.targetPace));
    // The finish the pace was made from, so the plan opens at the same time it was shared at.
    if (paceMatchesFinish(state, toUnits(raceMeters(state), state.unit))) {
      params.set(PARAM_KEYS.finishSeconds, String(state.finishSeconds));
    }
  }
  if (state.planMode === "generated") {
    // An empty s= means no pacing picked yet (DPA-10). It is written so the link is not read as an old one
    // without s=, which keeps Steady pace (see linkHasPacing).
    params.set(PARAM_KEYS.strategy, "");
    if (state.strategySet) {
      params.set(PARAM_KEYS.strategy, state.strategy);
      params.set(PARAM_KEYS.strength, String(state.strength));
      if (state.strategy === "progression") params.set(PARAM_KEYS.holdUnits, String(state.holdUnits));
    }
    if (state.warmUpEnabled) {
      params.set(PARAM_KEYS.warmUpEnabled, "1");
      if (state.warmUpSet) params.set(PARAM_KEYS.warmUpSeconds, String(state.warmUpSeconds));
      params.set(LINK_VERSION_KEY, String(LINK_VERSION));
    }
  } else {
    params.set(PARAM_KEYS.manualPaces, state.manualPaces.map((pace) => pace ?? "").join("."));
  }
  return params.toString();
}

/** Returns null when the query string does not describe a plan. */
export function decodeState(search: string): PlanState | null {
  const params = new URLSearchParams(search);
  if (!params.has(PARAM_KEYS.race)) return null;

  const raw: Record<string, unknown> = {};
  for (const [field, key] of Object.entries(PARAM_KEYS)) {
    const value = params.get(key);
    if (value !== null) raw[field] = value;
  }
  // A versioned link says outright whether the warm-up was typed; an old one gets the legacy rule.
  if (Number(params.get(LINK_VERSION_KEY)) >= LINK_VERSION) raw.warmUpSet = params.has(PARAM_KEYS.warmUpSeconds);
  raw.strategySet = linkHasPacing(params);
  // g= names the mode (every link the app makes has one); an empty g= means none chosen yet. An old or
  // hand-made link with no g= but a goal reads as chosen: a finish time (or the pace it names), so "in" / "at".
  const g = params.get(PARAM_KEYS.goalType);
  const hasGoal = (key: string) => Number(params.get(key)) > 0;
  raw.goalTypeSet =
    g === null ? hasGoal(PARAM_KEYS.finishSeconds) || hasGoal(PARAM_KEYS.targetPace) : g === "finish" || g === "pace";
  if (typeof raw.manualPaces === "string") {
    raw.manualPaces = raw.manualPaces === "" ? [] : raw.manualPaces.split(".");
  }
  return clampLink(sanitizeState(clampLinkInput(raw)));
}

/**
 * Whether a link carries a pacing (DPA-10). s= says so (empty: none picked). A link with no s= at all picks none, except one that
 * carries a goal: the race pages' "Build a plan" links (and any link made before DPA-10 without s=) send a
 * goal and relied on Steady pace being the default, so they keep it.
 */
function linkHasPacing(params: URLSearchParams) {
  // s= with a pacing id picks it; an empty s= picks none.
  if (params.has(PARAM_KEYS.strategy)) return isStrategy(params.get(PARAM_KEYS.strategy));
  if (params.get(PARAM_KEYS.planMode) === "manual") return false;
  const goal = (key: string) => Number(params.get(key)) > 0;
  return goal(PARAM_KEYS.finishSeconds) || goal(PARAM_KEYS.targetPace);
}

/** A link value over a limit is held at the limit (k=999 is 12); junk still gets the default. */
function clampLinkInput(raw: Record<string, unknown>) {
  const out = { ...raw };
  const hold = (key: string, min: number, max: number) => {
    const value = raw[key];
    if (typeof value !== "string" || value.trim() === "") return;
    const number = Math.round(Number(value));
    if (Number.isFinite(number)) out[key] = String(Math.min(max, Math.max(min, number)));
  };
  hold("strength", MIN_STRENGTH, MAX_STRENGTH);
  hold("holdUnits", 1, MAX_DISTANCE);
  hold("finishSeconds", 0, MAX_GOAL_SECONDS);
  hold("targetPace", 0, MAX_PACE_SECONDS);
  hold("warmUpSeconds", 1, MAX_PACE_SECONDS);
  if (Array.isArray(out.manualPaces)) {
    out.manualPaces = out.manualPaces.map((pace) => {
      const number = Math.round(Number(pace));
      return pace !== "" && Number.isFinite(number) && number > MAX_PACE_SECONDS ? String(MAX_PACE_SECONDS) : pace;
    });
  }
  return out;
}

/** Limits that depend on the race: an average over 99:59, a hold past half the race, more paces than splits. */
function clampLink(state: PlanState): PlanState {
  const units = toUnits(raceMeters(state), state.unit);
  if (!(units > 0)) return state;
  return {
    ...state,
    finishSeconds: Math.min(state.finishSeconds, Math.floor(MAX_PACE_SECONDS * units)),
    holdUnits: Math.min(state.holdUnits, maxHoldUnits(units)),
    manualPaces: state.manualPaces.slice(0, segmentDistances(units).length),
  };
}
