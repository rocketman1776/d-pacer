import {
  emptyExport,
  type Activity,
  type Daily,
  type ExportData,
  type SleepNight,
} from "./types"

const SPORT_NAMES: Record<string, { id: string; name: string }> = {
  running: { id: "running", name: "Running" },
  trail_running: { id: "running", name: "Running" },
  treadmill_running: { id: "running", name: "Running" },
  track_running: { id: "running", name: "Running" },
  ultra_run: { id: "running", name: "Running" },
  street_running: { id: "running", name: "Running" },
  cycling: { id: "cycling", name: "Cycling" },
  biking: { id: "cycling", name: "Cycling" },
  road_biking: { id: "cycling", name: "Cycling" },
  mountain_biking: { id: "cycling", name: "Cycling" },
  gravel_cycling: { id: "cycling", name: "Cycling" },
  virtual_ride: { id: "cycling", name: "Cycling" },
  indoor_cycling: { id: "cycling", name: "Cycling" },
  walking: { id: "walking", name: "Walking" },
  casual_walking: { id: "walking", name: "Walking" },
  speed_walking: { id: "walking", name: "Walking" },
  hiking: { id: "walking", name: "Walking" },
  strength_training: { id: "strength", name: "Strength" },
  yoga: { id: "yoga", name: "Yoga" },
}

export function ingestJson(
  text: string,
  into: ExportData = emptyExport(),
): ExportData {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return into
  }
  walk(parsed, into, 0, "api")
  dedupe(into)
  return into
}

/**
 * Garmin's account export ("summarizedActivitiesExport") stores durations in
 * milliseconds, distance and elevation in centimeters, calories in kilojoules,
 * and startTimeLocal as the local wall clock written as if it were UTC.
 * The Connect API shapes use seconds, meters, and kilocalories.
 */
type Units = "api" | "export"

const KJ_PER_KCAL = 4.184

function walk(value: unknown, into: ExportData, depth: number, units: Units) {
  if (depth > 12 || value == null) return
  if (Array.isArray(value)) {
    for (const item of value) walk(item, into, depth + 1, units)
    return
  }
  const obj = record(value)
  if (!obj) return
  if (Array.isArray(obj.summarizedActivitiesExport)) {
    walk(obj.summarizedActivitiesExport, into, depth + 1, "export")
    return
  }
  const activity = readActivity(obj, units)
  if (activity) {
    into.activities.push(activity)
    return
  }
  const sleep = readSleep(obj)
  const daily = readDaily(obj)
  if (sleep) into.sleeps.push(sleep)
  if (daily) into.dailies.push(daily)
  if (sleep || daily) return
  for (const child of Object.values(obj)) walk(child, into, depth + 1, units)
}

function readActivity(
  obj: Record<string, unknown>,
  units: Units = "api",
): Activity | null {
  const typeKey = activityTypeKey(obj)
  if (!typeKey) return null
  const exported = units === "export"
  const start =
    (exported ? wallClock(obj.startTimeLocal) : null) ??
    parseTime(
      obj.startTimeLocal ??
        obj.startTimeGMT ??
        obj.startTimeGmt ??
        obj.beginTimestamp ??
        obj.startTimestampLocal,
    )
  if (!start) return null
  const centi = exported ? 100 : 1
  const distanceMeters = (num(obj.distance) ?? 0) / centi
  const movingSeconds =
    (num(obj.movingDuration ?? obj.duration ?? obj.elapsedDuration) ?? 0) /
    (exported ? 1000 : 1)
  if (distanceMeters <= 0 && movingSeconds <= 0) return null
  const sport = sportOf(typeKey)
  const id = String(
    obj.activityId ??
      obj.activityUUID ??
      `${sport.id}|${start.toISOString()}|${distanceMeters}`,
  )
  return {
    id,
    sportId: sport.id,
    sportName: sport.name,
    start,
    distanceMeters,
    movingSeconds,
    elevationMeters: (num(obj.elevationGain) ?? 0) / centi,
    calories: (num(obj.calories) ?? 0) / (exported ? KJ_PER_KCAL : 1),
    maxHr: num(obj.maxHR ?? obj.maxHr),
    avgHr: num(obj.averageHR ?? obj.avgHr ?? obj.avgHR),
    liftedPounds: liftedPounds(obj.summarizedExerciseSets),
  }
}

function liftedPounds(value: unknown): number | null {
  if (!Array.isArray(value)) return null
  let pounds = 0
  for (const item of value) {
    const set = record(item)
    if (!set) continue
    // A summarized row covers several sets; its volume (grams × reps) is the true total.
    const volumeGrams = num(set.volume)
    if (volumeGrams != null && volumeGrams > 0) {
      pounds += (volumeGrams / 1000) * 2.2046226218
      continue
    }
    const weight = num(set.maxWeight ?? set.weight)
    const reps = num(set.reps ?? set.repetitions)
    if (weight == null || weight <= 0 || reps == null || reps <= 0) continue
    const kg = weight >= 500 ? weight / 1000 : weight
    pounds += kg * 2.2046226218 * reps
  }
  return pounds > 0 ? pounds : null
}

function readSleep(obj: Record<string, unknown>): SleepNight | null {
  const date = dateKey(obj.calendarDate ?? obj.sleepDate ?? obj.date)
  const deep = num(obj.deepSleepSeconds)
  const light = num(obj.lightSleepSeconds)
  const rem = num(obj.remSleepSeconds)
  const direct = num(obj.sleepTimeSeconds ?? obj.sleepSeconds)
  const seconds =
    direct ??
    (deep != null || light != null || rem != null
      ? (deep ?? 0) + (light ?? 0) + (rem ?? 0)
      : null)
  const score = sleepScore(obj)
  if (!date || seconds == null || seconds <= 0) return null
  const localBed = parseTime(obj.sleepStartTimestampLocal)
  const localWake = parseTime(obj.sleepEndTimestampLocal)
  if (localBed || localWake) {
    return {
      date,
      seconds,
      score,
      bedMinutes: localBed ? clockMinutes(localBed) : null,
      wakeMinutes: localWake ? clockMinutes(localWake) : null,
    }
  }
  // Only GMT times: keep them as GMT minutes; buildRecap shifts them by that day's offset.
  const bed = gmtMinutes(obj.sleepStartTimestampGMT)
  const wake = gmtMinutes(obj.sleepEndTimestampGMT)
  return {
    date,
    seconds,
    score,
    bedMinutes: bed,
    wakeMinutes: wake,
    clock: bed != null || wake != null ? "gmt" : undefined,
  }
}

function readDaily(obj: Record<string, unknown>): Daily | null {
  if (activityTypeKey(obj)) return null
  const date = dateKey(obj.calendarDate ?? obj.date)
  if (!date) return null
  const healthHrv = healthMetric(obj.metrics, "HRV")
  const steps = num(obj.totalSteps ?? obj.steps ?? obj.stepCount)
  const restingHr = num(obj.restingHeartRate ?? obj.restingHr)
  const avgHr = num(obj.averageHeartRate ?? obj.avgHeartRate)
  const vo2 = num(obj.vo2Max ?? obj.vo2MaxValue ?? obj.vo2MaxPrecise)
  const calories = num(obj.activeKilocalories ?? obj.activeCalories) ?? 0
  const moderate = num(obj.moderateIntensityMinutes) ?? 0
  const vigorous = num(obj.vigorousIntensityMinutes) ?? 0
  const activeSeconds =
    num(obj.activeTime ?? obj.activeSeconds) ??
    (moderate + vigorous > 0 ? (moderate + vigorous) * 60 : 0)
  if (
    steps == null &&
    restingHr == null &&
    vo2 == null &&
    healthHrv == null &&
    calories <= 0 &&
    activeSeconds <= 0
  )
    return null
  return {
    date,
    steps: steps ?? 0,
    distanceMeters:
      num(obj.totalDistance ?? obj.totalDistanceMeters ?? obj.distance) ?? 0,
    activeSeconds,
    calories,
    restingHr,
    avgHr,
    vo2,
    floors: num(
      obj.floorsAscended ?? obj.floorsClimbed ?? obj.userFloorsAscended,
    ),
    floorsMeters: num(obj.floorsAscendedInMeters),
    hrv:
      healthHrv ??
      num(
        obj.hrvWeeklyAverage ??
          obj.lastNightAvg ??
          obj.avgOvernightHrv ??
          obj.hrv,
      ),
    utcOffsetMinutes: utcOffset(
      obj.wellnessStartTimeLocal,
      obj.wellnessStartTimeGmt,
    ),
  }
}

/** Garmin's health status rows list metrics like { type: "HRV", value: 57 }. */
function healthMetric(value: unknown, type: string): number | null {
  if (!Array.isArray(value)) return null
  for (const item of value) {
    const metric = record(item)
    if (metric?.type === type) {
      const reading = num(metric.value)
      if (reading != null && reading > 0) return reading
    }
  }
  return null
}

function utcOffset(local: unknown, gmt: unknown): number | null {
  if (typeof local !== "string" || typeof gmt !== "string") return null
  const a = Date.parse(`${local.slice(0, 19)}Z`)
  const b = Date.parse(`${gmt.slice(0, 19)}Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.round((a - b) / 60000)
}

/** A number written as the local wall clock in UTC fields, as a Date in this browser's clock. */
function wallClock(value: unknown): Date | null {
  const millis = num(value)
  if (millis == null || millis < 1e11) return null
  const utc = new Date(millis)
  if (Number.isNaN(utc.getTime())) return null
  return new Date(
    utc.getUTCFullYear(),
    utc.getUTCMonth(),
    utc.getUTCDate(),
    utc.getUTCHours(),
    utc.getUTCMinutes(),
    utc.getUTCSeconds(),
  )
}

function gmtMinutes(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null
  const millis = Date.parse(`${value.trim().replace(" ", "T").slice(0, 19)}Z`)
  if (Number.isNaN(millis)) return null
  const date = new Date(millis)
  return date.getUTCHours() * 60 + date.getUTCMinutes()
}

function clockMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes()
}

function dedupe(into: ExportData) {
  const activities = new Map<string, Activity>()
  for (const activity of into.activities) {
    const prev = activities.get(activity.id)
    if (!prev) {
      activities.set(activity.id, activity)
      continue
    }
    activities.set(activity.id, {
      ...prev,
      distanceMeters: Math.max(prev.distanceMeters, activity.distanceMeters),
      movingSeconds: Math.max(prev.movingSeconds, activity.movingSeconds),
      elevationMeters: Math.max(prev.elevationMeters, activity.elevationMeters),
      calories: Math.max(prev.calories, activity.calories),
      maxHr: activity.maxHr ?? prev.maxHr,
      avgHr: activity.avgHr ?? prev.avgHr,
      liftedPounds: Math.max(prev.liftedPounds ?? 0, activity.liftedPounds ?? 0) || null,
    })
  }
  into.activities = [...activities.values()]
  // VO2 max, HRV, and steps arrive in different files for the same day, so merge them.
  const dailies = new Map<string, Daily>()
  for (const daily of into.dailies) {
    const prev = dailies.get(daily.date)
    if (!prev) {
      dailies.set(daily.date, daily)
      continue
    }
    const [main, other] = daily.steps >= prev.steps ? [daily, prev] : [prev, daily]
    dailies.set(daily.date, {
      ...main,
      distanceMeters: main.distanceMeters || other.distanceMeters,
      activeSeconds: main.activeSeconds || other.activeSeconds,
      calories: main.calories || other.calories,
      floors: main.floors ?? other.floors ?? null,
      floorsMeters: main.floorsMeters ?? other.floorsMeters ?? null,
      hrv: main.hrv ?? other.hrv ?? null,
      restingHr: main.restingHr ?? other.restingHr ?? null,
      avgHr: main.avgHr ?? other.avgHr ?? null,
      vo2: main.vo2 ?? other.vo2 ?? null,
      utcOffsetMinutes: main.utcOffsetMinutes ?? other.utcOffsetMinutes ?? null,
    })
  }
  into.dailies = [...dailies.values()]
  const sleeps = new Map<string, SleepNight>()
  for (const night of into.sleeps) {
    const prev = sleeps.get(night.date)
    if (!prev || night.seconds >= prev.seconds) sleeps.set(night.date, night)
  }
  into.sleeps = [...sleeps.values()]
}

function activityTypeKey(obj: Record<string, unknown>): string | null {
  const direct = obj.activityType
  if (typeof direct === "string" && direct.trim())
    return direct.trim().toLowerCase()
  const typed = record(direct)
  const fromType = typed && (typed.typeKey ?? typed.type)
  if (typeof fromType === "string" && fromType.trim())
    return fromType.trim().toLowerCase()
  const sport = record(obj.sportType)
  const fromSport = sport && (sport.sportTypeKey ?? sport.sportType)
  if (typeof fromSport === "string" && fromSport.trim())
    return fromSport.trim().toLowerCase()
  return null
}

function sportOf(typeKey: string): { id: string; name: string } {
  const known = SPORT_NAMES[typeKey]
  if (known) return known
  const name = typeKey
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
  return { id: typeKey, name: name || "Activity" }
}

function sleepScore(obj: Record<string, unknown>): number | null {
  const scores = record(obj.sleepScores)
  const overall = scores && record(scores.overall)
  return num(
    overall?.value ??
      scores?.overallScore ??
      obj.overallScore ??
      obj.sleepScore,
  )
}

function dateKey(value: unknown): string | null {
  if (typeof value !== "string") return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  if (!match) return null
  return `${match[1]}-${match[2]}-${match[3]}`
}

export function parseTime(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const millis = value > 1e12 ? value : value > 1e9 ? value * 1000 : null
    if (millis == null) return null
    const date = new Date(millis)
    return Number.isNaN(date.getTime()) ? null : date
  }
  if (typeof value !== "string" || !value.trim()) return null
  const normalized = value.includes("T") ? value : value.replace(" ", "T")
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

function record(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>
  return null
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (
    typeof value === "string" &&
    value.trim() &&
    Number.isFinite(Number(value))
  )
    return Number(value)
  return null
}
