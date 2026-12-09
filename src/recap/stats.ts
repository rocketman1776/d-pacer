import type { Activity, Daily, ExportData, SleepNight, StrengthSet } from "./types"

const MILE = 1609.344
const FOOT = 0.3048

export const PIZZA_KCAL = 2000
export const STEPS_PIE_KCAL = 2000
export const CAN_KCAL = 140
export const SLICE_KCAL = 285
export const ELEPHANT_LB = 13000
export const ESB_FEET = 1454
export const ESB_FLOORS = 102

export const CITIES: { name: string; miles: number }[] = [
  { name: "Philadelphia", miles: 97 },
  { name: "Baltimore", miles: 192 },
  { name: "Washington", miles: 226 },
  { name: "Richmond", miles: 343 },
  { name: "Raleigh", miles: 505 },
  { name: "Charlotte", miles: 630 },
  { name: "Atlanta", miles: 860 },
  { name: "Jacksonville", miles: 940 },
  { name: "Miami", miles: 1280 },
  { name: "Austin", miles: 1740 },
  { name: "Medellín", miles: 2380 },
  { name: "Los Angeles", miles: 2790 },
  { name: "Buenos Aires", miles: 5300 },
]

export type RouteStop = {
  city: string
  cityMiles: number
  waypoint: string | null
  passedDestination: boolean
}

export type SportStat = {
  id: string
  name: string
  hours: number
  miles: number
  elevationFeet: number
  calories: number
}

export type PersonaKey =
  | "iron"
  | "explorer"
  | "weekend"
  | "night"
  | "comeback"
  | "sleep"
  | "grinder"
  | "heart"
  | "mileage"
  | "dawn"
  | "afternoon"

/** A day on the calendar: its longest sport, and a second sport when the day had one. */
export type DayMark = { date: string; sportId: string; second?: string }

export type SleepExtreme = {
  date: string
  seconds: number
  score: number | null
  bedMinutes: number | null
  wakeMinutes: number | null
}

export type Recap = {
  year: number
  totalHours: number
  totalDays: number
  top: { id: string; name: string; hours: number }[]
  running: SportStat | null
  walking: SportStat | null
  cycling: SportStat | null
  strength: (SportStat & { liftedPounds: number | null }) | null
  steps: {
    count: number
    miles: number | null
    activeHours: number
    calories: number
    floors: number | null
    elevationFeet: number | null
    best: { date: string; count: number } | null
    lowest: { date: string; count: number } | null
  } | null
  habits: {
    streak: number
    streakStart: string
    streakEnd: string
    busiestMonth: string
    favoriteDay: string
    usualStartHour: number | null
    weekendShare: number
    beforeNoonShare: number
    afternoonShare: number
    earlyHours: number
    lateHours: number
    sportCount: number
    calendar: DayMark[]
  }
  sleep: {
    hours: number
    shutDays: number
    nights: number
    avgNightSeconds: number
    avgScore: number | null
    avgBed: string | null
    avgWake: string | null
    best: SleepExtreme | null
    worst: SleepExtreme | null
  } | null
  heart: {
    maxHr: number | null
    restingHr: number | null
    vo2Start: number | null
    vo2End: number | null
    estimatedBeats: number | null
    rateBpm: number | null
    rateFromDailies: boolean
    restingStart: number | null
    restingEnd: number | null
    maxStart: number | null
    maxEnd: number | null
    hrvStart: number | null
    hrvEnd: number | null
    monthlyResting: (number | null)[]
    monthlyMax: (number | null)[]
    monthlyVo2: (number | null)[]
    monthlyHrv: (number | null)[]
  } | null
  persona: PersonaKey
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]
const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]

export function routeFor(miles: number): RouteStop | null {
  if (miles <= 0) return null
  const next = CITIES.find((city) => city.miles >= miles)
  if (!next) {
    const last = CITIES[CITIES.length - 1]
    return {
      city: last.name,
      cityMiles: last.miles,
      waypoint: CITIES[CITIES.length - 2]?.name ?? null,
      passedDestination: true,
    }
  }
  const index = CITIES.indexOf(next)
  return {
    city: next.name,
    cityMiles: next.miles,
    waypoint: index > 0 ? CITIES[index - 1].name : null,
    passedDestination: false,
  }
}

export function foodCount(calories: number, kcalEach: number): number {
  if (calories <= 0 || kcalEach <= 0) return 0
  return Math.round(calories / kcalEach)
}

export function buildRecap(data: ExportData): Recap | null {
  const year = pickYear(data)
  if (year == null) return null
  const activities = data.activities.filter(
    (activity) => activity.start.getFullYear() === year,
  )
  const dailies = data.dailies.filter((daily) =>
    daily.date.startsWith(String(year)),
  )
  const sleeps = localSleeps(
    data.sleeps.filter((night) => night.date.startsWith(String(year))),
    data.dailies,
  )
  if (
    !activities.length &&
    !dailies.some((daily) => daily.steps > 0) &&
    !sleeps.length
  )
    return null

  const sports = sportStats(activities)
  const byId = new Map(sports.map((sport) => [sport.id, sport]))
  const totalHours = sports.reduce((sum, sport) => sum + sport.hours, 0)
  const steps = stepStat(dailies)
  const habits = habitStat(activities, sports)
  const sleep = sleepStat(sleeps)
  const heart = heartStat(year, activities, dailies)
  const strength = strengthStat(byId.get("strength") ?? null, year, activities, data.strengthSets ?? [])
  const persona = personaKey({
    sports,
    totalHours,
    activities,
    habits,
    sleep,
    heart,
    runningMiles: byId.get("running")?.miles ?? 0,
  })

  return {
    year,
    totalHours,
    totalDays: totalHours / 24,
    top: [...sports]
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 5)
      .map((sport) => ({ id: sport.id, name: sport.name, hours: sport.hours })),
    running: byId.get("running") ?? null,
    walking: byId.get("walking") ?? null,
    cycling: byId.get("cycling") ?? null,
    strength,
    steps,
    habits,
    sleep,
    heart,
    persona,
  }
}

function pickYear(data: ExportData): number | null {
  const counts = new Map<number, number>()
  const add = (year: number, weight = 1) =>
    counts.set(year, (counts.get(year) ?? 0) + weight)
  for (const activity of data.activities) add(activity.start.getFullYear(), 3)
  for (const daily of data.dailies) add(Number(daily.date.slice(0, 4)))
  for (const night of data.sleeps) add(Number(night.date.slice(0, 4)))
  let best: number | null = null
  let bestCount = -1
  for (const [year, count] of counts) {
    if (!Number.isFinite(year) || year < 1990 || year > 2100) continue
    if (
      count > bestCount ||
      (count === bestCount && best != null && year > best)
    ) {
      best = year
      bestCount = count
    }
  }
  return best
}

function sportStats(activities: Activity[]): SportStat[] {
  const grouped = new Map<string, SportStat>()
  for (const activity of activities) {
    const current = grouped.get(activity.sportId) ?? {
      id: activity.sportId,
      name: activity.sportName,
      hours: 0,
      miles: 0,
      elevationFeet: 0,
      calories: 0,
    }
    current.hours += activity.movingSeconds / 3600
    current.miles += activity.distanceMeters / MILE
    current.elevationFeet += activity.elevationMeters / FOOT
    current.calories += activity.calories
    grouped.set(activity.sportId, current)
  }
  return [...grouped.values()].filter(
    (sport) => sport.hours > 0 || sport.miles > 0,
  )
}

function stepStat(dailies: Daily[]): Recap["steps"] {
  const count = dailies.reduce((sum, daily) => sum + daily.steps, 0)
  if (count <= 0) return null
  const meters = dailies.reduce(
    (sum, daily) => sum + (daily.steps > 0 ? daily.distanceMeters : 0),
    0,
  )
  const withSteps = dailies.filter((daily) => daily.steps > 0)
  const best = withSteps.reduce((top, daily) =>
    daily.steps > top.steps ? daily : top,
  )
  const lowest = withSteps.reduce((top, daily) =>
    daily.steps < top.steps ? daily : top,
  )
  const floors = dailies.reduce((sum, daily) => sum + (daily.floors ?? 0), 0)
  const floorMeters = dailies.reduce((sum, daily) => sum + (daily.floorsMeters ?? 0), 0)
  const floorFeet = floorMeters > 0 ? floorMeters / FOOT : 0
  return {
    count,
    miles: meters > 0 ? meters / MILE : null,
    activeHours:
      dailies.reduce((sum, daily) => sum + daily.activeSeconds, 0) / 3600,
    calories: dailies.reduce((sum, daily) => sum + daily.calories, 0),
    floors: floors > 0 ? floors : null,
    elevationFeet: floorFeet > 0 ? floorFeet : null,
    best: { date: best.date, count: best.steps },
    lowest:
      lowest.date !== best.date && lowest.steps !== best.steps
        ? { date: lowest.date, count: lowest.steps }
        : null,
  }
}

function strengthStat(
  sport: SportStat | null,
  year: number,
  activities: Activity[],
  sets: StrengthSet[],
): Recap["strength"] {
  if (!sport) return null
  const strengthActivities = activities.filter((activity) => activity.sportId === "strength")
  const inYear = new Set(strengthActivities.map((activity) => activity.id))
  // A .fit set with no activity id is skipped on a day whose session summary already counted it.
  const summarizedDays = new Set(
    strengthActivities
      .filter((activity) => activity.liftedPounds)
      .map((activity) => dayKey(activity.start)),
  )
  const fromFit = new Map<string, number>()
  let loose = 0
  for (const set of sets) {
    if (set.at && set.at.getFullYear() !== year) continue
    if (set.activityId) {
      if (!inYear.has(set.activityId)) continue
      fromFit.set(set.activityId, (fromFit.get(set.activityId) ?? 0) + set.pounds)
    } else if (!set.at || !summarizedDays.has(dayKey(set.at))) loose += set.pounds
  }
  let pounds = loose
  for (const activity of strengthActivities) {
    const fitted = fromFit.get(activity.id)
    if (fitted != null && fitted > 0) pounds += fitted
    else if (activity.liftedPounds) pounds += activity.liftedPounds
  }
  return { ...sport, liftedPounds: pounds > 0 ? pounds : null }
}

function habitStat(activities: Activity[], sports: SportStat[]): Recap["habits"] {
  const days = [
    ...new Set(activities.map((activity) => dayKey(activity.start))),
  ].sort()
  let streak = 0
  let streakStart = ""
  let streakEnd = ""
  let run = days[0] ? 1 : 0
  let runStart = days[0] ?? ""
  for (let i = 1; i < days.length; i++) {
    if (days[i] === nextDay(days[i - 1])) run += 1
    else {
      run = 1
      runStart = days[i]
    }
    if (run >= streak) {
      streak = run
      streakStart = runStart
      streakEnd = days[i]
    }
  }
  if (days.length === 1) {
    streak = 1
    streakStart = days[0]
    streakEnd = days[0]
  }

  const monthSeconds = new Array(12).fill(0)
  const weekdayCounts = new Array(7).fill(0)
  const startHours: number[] = []
  for (const activity of activities) {
    monthSeconds[activity.start.getMonth()] += activity.movingSeconds
    weekdayCounts[activity.start.getDay()] += 1
    startHours.push(
      activity.start.getHours() + activity.start.getMinutes() / 60,
    )
  }
  const busiest = monthSeconds.indexOf(Math.max(...monthSeconds))
  const favorite = weekdayCounts.indexOf(Math.max(...weekdayCounts))
  const weekendHours = hoursOnDays(activities, [0, 6])
  const weekdayHours = hoursOnDays(activities, [1, 2, 3, 4, 5])
  const earlyHours = hoursBefore(activities, 6)
  let beforeNoon = 0
  let afternoon = 0
  for (const activity of activities) {
    const hour = activity.start.getHours() + activity.start.getMinutes() / 60
    if (hour < 12) beforeNoon += 1
    else if (hour < 17) afternoon += 1
  }
  const count = activities.length
  return {
    streak,
    streakStart,
    streakEnd,
    busiestMonth: activities.length ? MONTHS[busiest] : "",
    favoriteDay: activities.length ? WEEKDAYS[favorite] : "",
    usualStartHour: median(startHours),
    weekendShare:
      weekendHours + weekdayHours > 0
        ? weekendHours / (weekendHours + weekdayHours)
        : 0,
    beforeNoonShare: count ? beforeNoon / count : 0,
    afternoonShare: count ? afternoon / count : 0,
    earlyHours,
    lateHours: Math.max(0, sports.reduce((sum, sport) => sum + sport.hours, 0) - earlyHours),
    sportCount: sports.filter((sport) => sport.hours >= 1).length,
    calendar: calendarMarks(activities),
  }
}

function calendarMarks(activities: Activity[]): DayMark[] {
  const days = new Map<string, Map<string, number>>()
  for (const activity of activities) {
    const key = dayKey(activity.start)
    const sports = days.get(key) ?? new Map<string, number>()
    sports.set(activity.sportId, (sports.get(activity.sportId) ?? 0) + activity.movingSeconds)
    days.set(key, sports)
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, sports]) => {
      const ranked = [...sports.entries()].sort((a, b) => b[1] - a[1])
      return ranked[1]
        ? { date, sportId: ranked[0][0], second: ranked[1][0] }
        : { date, sportId: ranked[0][0] }
    })
}

/** Moves GMT bed and wake times onto the local clock, using the nearest day that knows its offset. */
export function localSleeps(nights: SleepNight[], dailies: Daily[]): SleepNight[] {
  if (!nights.some((night) => night.clock === "gmt")) return nights
  const offsets = dailies
    .filter((daily) => daily.utcOffsetMinutes != null)
    .map((daily) => ({ date: daily.date, minutes: daily.utcOffsetMinutes as number }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const fallback = -new Date().getTimezoneOffset()
  const offsetFor = (date: string): number => {
    let found: number | null = null
    for (const entry of offsets) {
      if (entry.date > date) return found ?? entry.minutes
      found = entry.minutes
    }
    return found ?? fallback
  }
  const shift = (minutes: number | null, offset: number) =>
    minutes == null ? null : (((minutes + offset) % 1440) + 1440) % 1440
  return nights.map((night) => {
    if (night.clock !== "gmt") return night
    const offset = offsetFor(night.date)
    return {
      date: night.date,
      seconds: night.seconds,
      score: night.score,
      bedMinutes: shift(night.bedMinutes, offset),
      wakeMinutes: shift(night.wakeMinutes, offset),
    }
  })
}

function sleepStat(nights: SleepNight[]): Recap["sleep"] {
  if (!nights.length) return null
  const seconds = nights.reduce((sum, night) => sum + night.seconds, 0)
  const scores = nights
    .map((night) => night.score)
    .filter((score): score is number => score != null)
  const beds = nights
    .map((night) => night.bedMinutes)
    .filter((minute): minute is number => minute != null)
  const wakes = nights
    .map((night) => night.wakeMinutes)
    .filter((minute): minute is number => minute != null)
  const ranked = [...nights].sort((a, b) => nightRank(b) - nightRank(a))
  const best = ranked[0] ?? null
  const worst = ranked.length > 1 ? ranked[ranked.length - 1] : null
  return {
    hours: seconds / 3600,
    shutDays: seconds / 86400,
    nights: nights.length,
    avgNightSeconds: seconds / nights.length,
    avgScore: scores.length ? average(scores) : null,
    avgBed: beds.length ? formatClock(circularMean(beds)) : null,
    avgWake: wakes.length ? formatClock(circularMean(wakes)) : null,
    best: best ? extreme(best) : null,
    worst: worst && worst.date !== best?.date ? extreme(worst) : null,
  }
}

function nightRank(night: SleepNight): number {
  if (night.score != null) return night.score * 1_000_000 + night.seconds
  return night.seconds
}

function extreme(night: SleepNight): SleepExtreme {
  return {
    date: night.date,
    seconds: night.seconds,
    score: night.score,
    bedMinutes: night.bedMinutes,
    wakeMinutes: night.wakeMinutes,
  }
}

function heartStat(
  year: number,
  activities: Activity[],
  dailies: Daily[],
): Recap["heart"] {
  const maxes = activities
    .map((activity) => activity.maxHr)
    .filter((hr): hr is number => hr != null && hr > 0)
  const avgs = activities
    .map((activity) => activity.avgHr)
    .filter((hr): hr is number => hr != null && hr > 0)
  const resting = dailies
    .map((daily) => daily.restingHr)
    .filter((hr): hr is number => hr != null && hr > 0)
  const vo2Days = dailies
    .filter((daily) => daily.vo2 != null && daily.vo2 > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  const maxHr = maxes.length ? Math.max(...maxes) : null
  const restingHr = resting.length ? average(resting) : null
  const vo2Start = vo2Days[0]?.vo2 ?? null
  const vo2End = vo2Days[vo2Days.length - 1]?.vo2 ?? null
  const allDay = dailies
    .map((daily) => daily.avgHr)
    .filter((hr): hr is number => hr != null && hr > 0)
  const allDayHr = allDay.length >= 30 ? average(allDay) : null
  const rateFromDailies = allDayHr != null || restingHr != null
  const rate = allDayHr ?? restingHr ?? (avgs.length >= 3 ? average(avgs) : null)
  const estimatedBeats =
    rate != null ? Math.round(rate * 60 * 24 * daysInYear(year)) : null
  const restingEnds = ends(
    dailies
      .filter((daily) => daily.restingHr != null && daily.restingHr > 0)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((daily) => daily.restingHr as number),
  )
  const vo2Ends = ends(vo2Days.map((daily) => daily.vo2 as number))
  const hrvDays = dailies
    .filter((daily) => daily.hrv != null && daily.hrv > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  const hrvEnds = ends(hrvDays.map((daily) => daily.hrv as number))
  const monthlyMax = monthlyMaxHr(activities)
  const maxEnds = ends(monthlyMax.filter((value): value is number => value != null))
  if (
    maxHr == null &&
    restingHr == null &&
    vo2Start == null &&
    estimatedBeats == null &&
    hrvEnds.start == null
  )
    return null
  return {
    maxHr,
    restingHr,
    vo2Start,
    vo2End,
    estimatedBeats,
    rateBpm: rate,
    rateFromDailies,
    restingStart: restingEnds.start,
    restingEnd: restingEnds.end,
    maxStart: maxEnds.start,
    maxEnd: maxEnds.end,
    hrvStart: hrvEnds.start,
    hrvEnd: hrvEnds.end,
    monthlyResting: monthlyAverage(
      dailies,
      (daily) => daily.restingHr,
    ),
    monthlyMax,
    monthlyVo2: monthlyAverage(dailies, (daily) => daily.vo2 ?? null),
    monthlyHrv: monthlyAverage(dailies, (daily) => daily.hrv ?? null),
  }
}

function ends(values: number[]): { start: number | null; end: number | null } {
  if (values.length < 6) return { start: null, end: null }
  const window = Math.max(3, Math.floor(values.length * 0.25))
  return {
    start: average(values.slice(0, window)),
    end: average(values.slice(-window)),
  }
}

function monthlyAverage(
  dailies: Daily[],
  read: (daily: Daily) => number | null | undefined,
): (number | null)[] {
  const buckets: number[][] = Array.from({ length: 12 }, () => [])
  for (const daily of dailies) {
    const value = read(daily)
    const month = Number(daily.date.slice(5, 7)) - 1
    if (value == null || !(value > 0) || month < 0 || month > 11) continue
    buckets[month].push(value)
  }
  return buckets.map((bucket) => (bucket.length ? average(bucket) : null))
}

function monthlyMaxHr(activities: Activity[]): (number | null)[] {
  const buckets: number[][] = Array.from({ length: 12 }, () => [])
  for (const activity of activities) {
    if (activity.maxHr == null || !(activity.maxHr > 0)) continue
    buckets[activity.start.getMonth()].push(activity.maxHr)
  }
  return buckets.map((bucket) => (bucket.length ? Math.max(...bucket) : null))
}

function personaKey(input: {
  sports: SportStat[]
  totalHours: number
  activities: Activity[]
  habits: Recap["habits"]
  sleep: Recap["sleep"]
  heart: Recap["heart"]
  runningMiles: number
}): PersonaKey {
  const ranked = [...input.sports].sort((a, b) => b.hours - a.hours)
  const strength = input.sports.find((sport) => sport.id === "strength")
  const varied = input.sports.filter((sport) => sport.hours >= 1).length
  if (strength && ranked[0]?.id === "strength" && strength.hours >= 15)
    return "iron"
  if (varied >= 4) return "explorer"
  if (input.habits.weekendShare >= 0.55 && input.habits.earlyHours >= 0) {
    const weekendHours = hoursOnDays(input.activities, [0, 6])
    if (weekendHours >= 8 && input.habits.weekendShare >= 0.55) return "weekend"
  }
  if (
    input.activities.length >= 8 &&
    input.habits.usualStartHour != null &&
    input.habits.usualStartHour >= 19
  )
    return "night"
  const firstHalf = input.habits.earlyHours
  const secondHalf = input.habits.lateHours
  if (firstHalf >= 1 && secondHalf >= 15 && secondHalf > firstHalf * 1.5)
    return "comeback"
  if (
    input.sleep &&
    input.sleep.avgScore != null &&
    input.sleep.avgScore >= 85 &&
    input.sleep.nights >= 30
  )
    return "sleep"
  if (heartImproved(input.heart)) return "heart"
  if (ranked[0]?.id === "running" && input.runningMiles >= 400) return "mileage"
  if (input.activities.length >= 8 && input.habits.beforeNoonShare >= 0.55)
    return "dawn"
  if (input.activities.length >= 8 && input.habits.afternoonShare >= 0.55)
    return "afternoon"
  if (input.habits.streak >= 21 || input.totalHours >= 180) return "grinder"
  if (input.habits.beforeNoonShare >= 0.5 && input.activities.length > 0)
    return "dawn"
  if (input.habits.afternoonShare >= input.habits.beforeNoonShare && input.activities.length > 0)
    return "afternoon"
  if (ranked[0]?.id === "running" && input.runningMiles > 0) return "mileage"
  if (input.sleep) return "sleep"
  return "grinder"
}

function heartImproved(heart: Recap["heart"]): boolean {
  if (!heart) return false
  const resting =
    heart.restingStart != null &&
    heart.restingEnd != null &&
    heart.restingEnd <= heart.restingStart - 2
  const vo2 =
    heart.vo2Start != null &&
    heart.vo2End != null &&
    heart.vo2End >= heart.vo2Start + 1
  return resting || vo2
}

function hoursOnDays(activities: Activity[], days: number[]): number {
  return (
    activities
      .filter((activity) => days.includes(activity.start.getDay()))
      .reduce((sum, activity) => sum + activity.movingSeconds, 0) / 3600
  )
}

function hoursBefore(activities: Activity[], month: number): number {
  return (
    activities
      .filter((activity) => activity.start.getMonth() < month)
      .reduce((sum, activity) => sum + activity.movingSeconds, 0) / 3600
  )
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function nextDay(key: string): string {
  const [year, month, day] = key.split("-").map(Number)
  return dayKey(new Date(year, month - 1, day + 1))
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function circularMean(minutes: number[]): number {
  const turn = 24 * 60
  let x = 0
  let y = 0
  for (const minute of minutes) {
    const angle = (minute / turn) * Math.PI * 2
    x += Math.cos(angle)
    y += Math.sin(angle)
  }
  let angle = Math.atan2(y / minutes.length, x / minutes.length)
  if (angle < 0) angle += Math.PI * 2
  return (angle / (Math.PI * 2)) * turn
}

function formatClock(minutes: number): string {
  const rounded = Math.round(minutes) % (24 * 60)
  const hour24 = Math.floor(rounded / 60)
  const minute = rounded % 60
  const suffix = hour24 >= 12 ? "PM" : "AM"
  const hour = hour24 % 12 || 12
  return `${hour}:${String(minute).padStart(2, "0")} ${suffix}`
}

function daysInYear(year: number): number {
  return year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0) ? 366 : 365
}

export function formatHour(hour: number): string {
  const rounded = ((Math.round(hour) % 24) + 24) % 24
  const suffix = rounded >= 12 ? "PM" : "AM"
  const clock = rounded % 12 || 12
  return `${clock} ${suffix}`
}
