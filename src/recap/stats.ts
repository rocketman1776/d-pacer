import type { Activity, Daily, ExportData, SleepNight } from "./types"

const MILE = 1609.344
const FOOT = 0.3048

export const PIZZA_KCAL = 720
export const CAN_KCAL = 140
export const SLICE_KCAL = 285
export const SANDWICH_KCAL = 420
export const ELEPHANT_LB = 13000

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

export type PersonaKey = "iron" | "explorer" | "weekend" | "night" | "comeback" | "sleep" | "grinder" | "steady"

export type Recap = {
  year: number
  totalHours: number
  totalDays: number
  top: { name: string; hours: number }[]
  running: SportStat | null
  walking: SportStat | null
  cycling: SportStat | null
  strength: SportStat | null
  steps: {
    count: number
    miles: number | null
    activeHours: number
    calories: number
    quietest: { date: string; steps: number } | null
  } | null
  habits: {
    streak: number
    streakStart: string
    streakEnd: string
    busiestMonth: string
    favoriteDay: string
    usualStartHour: number | null
  }
  sleep: {
    hours: number
    shutDays: number
    nights: number
    avgScore: number | null
    avgBed: string | null
    avgWake: string | null
    worst: { date: string; seconds: number; score: number | null } | null
  } | null
  heart: {
    maxHr: number | null
    restingHr: number | null
    vo2Start: number | null
    vo2End: number | null
    estimatedBeats: number | null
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
  const sleeps = data.sleeps.filter((night) =>
    night.date.startsWith(String(year)),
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
  const habits = habitStat(activities)
  const sleep = sleepStat(sleeps)
  const heart = heartStat(year, activities, dailies)

  return {
    year,
    totalHours,
    totalDays: totalHours / 24,
    top: [...sports]
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 5)
      .map((sport) => ({ name: sport.name, hours: sport.hours })),
    running: byId.get("running") ?? null,
    walking: byId.get("walking") ?? null,
    cycling: byId.get("cycling") ?? null,
    strength: byId.get("strength") ?? null,
    steps,
    habits,
    sleep,
    heart,
    persona: personaKey({ sports, totalHours, activities, habits, sleep }),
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
  const quietest = dailies.reduce<{ date: string; steps: number } | null>(
    (best, daily) => {
      if (daily.steps <= 0) return best
      if (!best || daily.steps < best.steps)
        return { date: daily.date, steps: daily.steps }
      return best
    },
    null,
  )
  return {
    count,
    miles: meters > 0 ? meters / MILE : null,
    activeHours:
      dailies.reduce((sum, daily) => sum + daily.activeSeconds, 0) / 3600,
    calories: dailies.reduce((sum, daily) => sum + daily.calories, 0),
    quietest,
  }
}

function habitStat(activities: Activity[]): Recap["habits"] {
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
  return {
    streak,
    streakStart,
    streakEnd,
    busiestMonth: activities.length ? MONTHS[busiest] : "",
    favoriteDay: activities.length ? WEEKDAYS[favorite] : "",
    usualStartHour: median(startHours),
  }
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
  const worstNight = nights.reduce((worst, night) =>
    night.seconds < worst.seconds ? night : worst,
  )
  return {
    hours: seconds / 3600,
    shutDays: seconds / 86400,
    nights: nights.length,
    avgScore: scores.length ? average(scores) : null,
    avgBed: beds.length ? formatClock(circularMean(beds)) : null,
    avgWake: wakes.length ? formatClock(circularMean(wakes)) : null,
    worst: {
      date: worstNight.date,
      seconds: worstNight.seconds,
      score: worstNight.score,
    },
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
  const rate = restingHr ?? (avgs.length >= 3 ? average(avgs) : null)
  const estimatedBeats =
    rate != null ? Math.round(rate * 60 * 24 * daysInYear(year)) : null
  if (
    maxHr == null &&
    restingHr == null &&
    vo2Start == null &&
    estimatedBeats == null
  )
    return null
  return { maxHr, restingHr, vo2Start, vo2End, estimatedBeats }
}

function personaKey(input: {
  sports: SportStat[]
  totalHours: number
  activities: Activity[]
  habits: Recap["habits"]
  sleep: Recap["sleep"]
}): PersonaKey {
  const ranked = [...input.sports].sort((a, b) => b.hours - a.hours)
  const strength = input.sports.find((sport) => sport.id === "strength")
  const varied = input.sports.filter((sport) => sport.hours >= 1).length
  if (strength && ranked[0]?.id === "strength" && strength.hours >= 15)
    return "iron"
  if (varied >= 4) return "explorer"
  const weekendHours = hoursOnDays(input.activities, [0, 6])
  const weekdayHours = hoursOnDays(input.activities, [1, 2, 3, 4, 5])
  if (
    weekendHours >= 8 &&
    weekendHours + weekdayHours > 0 &&
    weekendHours / (weekendHours + weekdayHours) >= 0.55
  )
    return "weekend"
  if (
    input.activities.length >= 8 &&
    input.habits.usualStartHour != null &&
    input.habits.usualStartHour >= 19
  )
    return "night"
  const firstHalf = hoursBefore(input.activities, 6)
  const secondHalf = input.totalHours - firstHalf
  if (firstHalf >= 1 && secondHalf >= 15 && secondHalf > firstHalf * 1.5)
    return "comeback"
  if (
    input.sleep &&
    input.sleep.avgScore != null &&
    input.sleep.avgScore >= 85 &&
    input.sleep.nights >= 30
  )
    return "sleep"
  if (input.habits.streak >= 21 || input.totalHours >= 180) return "grinder"
  return "steady"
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
